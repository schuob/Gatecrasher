import * as THREE from 'three';
import type { Battle } from '../../sim/battle';
import { CHAMP, KIND, KIND_COUNT, MAX_UNITS } from '../../sim/config';
import { F_CHAMP, F_CHILL, F_FLY, F_LEGEND, SIDE_BLUE } from '../../sim/units';
import { COLORS, glow } from './look';
import { type ModelSet, UNIT_MODELS } from './models';

/*
 * Units drawn as one InstancedMesh per kind. Per-instance colour tints the shape
 * and also drives its glow (patched into MeshStandardMaterial's emissive term).
 */

/** World height of each kind at size 1. */
/** Sized up for the Blender models so their silhouettes read on a phone (the sim's collision radii are separate). */
const HEIGHT: readonly number[] = [0.56, 0.6, 0.5, 0.64, 0.74, 1.0, 1.5, 1.25, 1.45, 1.4];
/** Champions get saturated colours (not near-white) so they stand out from the pale blue crowd. */
const CHAMP_COLOR: Record<number, number> = {
  [KIND.gus]: 0xc08a5a,
  [KIND.zaplynx]: COLORS.yellow,
  [KIND.frostmane]: 0x4dffd2,
  [KIND.echo]: 0xb36bff,
};

/** Ground-ring colour per champion: brighter, signature hues (the ring is what you spot first). */
const RING_COLOR: Record<number, number> = {
  [KIND.gus]: 0xff8a2a,
  [KIND.zaplynx]: 0xffee00,
  [KIND.frostmane]: 0x5ffcff,
  [KIND.echo]: 0xb46bff,
};
const RING_CAP = 16;

const RING_VERT = /* glsl */ `
attribute vec4 aRing;
varying vec2 vUv;
varying vec4 vRing;
void main() {
  vUv = uv;
  vRing = aRing;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

/*
 * A flat glowing disc: a bright band at r ~ 0.72 with rotating dashes, framed by
 * dark edges so it stands out even on top of the bright blue stream, plus a tinted
 * inner fill. Normal blending (not additive) is what lets the dark edges darken.
 * aRing = (r, g, b, phase). uMotion = 0 freezes it.
 */
const RING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uMotion;
uniform float uGain;
varying vec2 vUv;
varying vec4 vRing;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float t = uTime * uMotion + vRing.a;
  float pulse = 1.0 + 0.2 * sin(t * 5.0) * uMotion;
  float rr = 0.74 * (0.98 + 0.02 * pulse);
  float d = abs(r - rr);
  float band = smoothstep(0.13, 0.07, d);
  float edge = smoothstep(0.24, 0.15, d) * (1.0 - band);
  float a = atan(p.y, p.x);
  float dash = 0.6 + 0.4 * step(0.0, sin(a * 6.0 + t * 2.4));
  float fill = smoothstep(rr - 0.05, 0.0, r) * 0.22;
  vec3 col = vRing.rgb * (band * dash * 2.6 * pulse * uGain) + vRing.rgb * fill * uGain;
  float alpha = max(band, max(edge * 0.9, fill * 1.6));
  gl_FragColor = vec4(col / max(alpha, 0.001), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function crowdMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.1, flatShading: true });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance += vColor.rgb * 0.4;\n#endif',
    );
  };
  return m;
}

export class Crowd {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly coins: THREE.InstancedMesh;
  private readonly bricks: THREE.InstancedMesh;
  private readonly auras: THREE.Mesh[] = [];
  /** One instanced ground ring per champion (and Echo Prime clone). */
  private readonly rings: THREE.InstancedMesh;
  private readonly ringData: THREE.InstancedBufferAttribute;
  private readonly ringTime = { value: 0 };
  private readonly ringMotion = { value: 1 };
  private readonly ringGain = { value: 1 };
  private readonly color = new THREE.Color();
  private readonly blue = new THREE.Color(COLORS.blue);
  private readonly red = new THREE.Color(COLORS.red);
  private readonly gold = new THREE.Color(COLORS.gold);
  private readonly ice = new THREE.Color(COLORS.ice);

  constructor(models: ModelSet) {
    const mat = crowdMaterial();
    for (let k = 0; k < KIND_COUNT; k++) {
      const name = UNIT_MODELS[k] ?? 'pip';
      const cap = k >= KIND.gus ? 32 : MAX_UNITS;
      const mesh = new THREE.InstancedMesh(models.geometry(name), mat, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    const coinMat = crowdMaterial();
    this.coins = new THREE.InstancedMesh(models.geometry('coin'), coinMat, 160);
    this.bricks = new THREE.InstancedMesh(models.geometry('brick'), coinMat, 160);
    for (const m of [this.coins, this.bricks]) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(160 * 3), 3);
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringData = new THREE.InstancedBufferAttribute(new Float32Array(RING_CAP * 4), 4);
    this.ringData.setUsage(THREE.DynamicDrawUsage);
    ringGeo.setAttribute('aRing', this.ringData);
    this.rings = new THREE.InstancedMesh(
      ringGeo,
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: { uTime: this.ringTime, uMotion: this.ringMotion, uGain: this.ringGain },
        transparent: true,
        depthWrite: false,
        // Drawn over the crowd: under a dense stream the ring would otherwise be buried.
        depthTest: false,
      }),
      RING_CAP,
    );
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 5;
    this.group.add(this.rings);
    const auraMat = glow(COLORS.ice, 1.8, { transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 8; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(CHAMP.auraRadius - 0.08, CHAMP.auraRadius, 48), auraMat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.auras.push(ring);
      this.group.add(ring);
    }
  }

  /** Low effects: dimmer rings, no pulse. Reduced motion: no pulse or spin. */
  setRingStyle(lowFx: boolean, reducedMotion: boolean): void {
    this.ringGain.value = lowFx ? 0.6 : 1;
    this.ringMotion.value = lowFx || reducedMotion ? 0 : 1;
  }

  update(b: Battle | null, alpha: number, time: number): void {
    this.ringTime.value = time;
    this.rings.count = 0;
    for (const m of this.meshes) m.count = 0;
    for (const a of this.auras) a.visible = false;
    this.coins.count = 0;
    this.bricks.count = 0;
    if (!b) return;
    const u = b.units;
    let auras = 0;
    for (let i = 0; i < u.n; i++) {
      const k = u.kind[i] ?? 0;
      const mesh = this.meshes[k];
      if (!mesh) continue;
      const slot = mesh.count;
      if (slot >= mesh.instanceMatrix.count) continue;
      mesh.count++;
      const x = (u.px[i] ?? 0) + ((u.x[i] ?? 0) - (u.px[i] ?? 0)) * alpha;
      const y = (u.py[i] ?? 0) + ((u.y[i] ?? 0) - (u.py[i] ?? 0)) * alpha;
      const f = u.flags[i] ?? 0;
      const blue = u.side[i] === SIDE_BLUE;
      const c = u.count[i] ?? 1;
      const seed = u.seed[i] ?? 0;
      let s = (HEIGHT[k] ?? 0.4) * (u.size[i] ?? 1);
      if (c > 1) s *= 1 + Math.min(1.1, Math.log2(c) * 0.16);
      let h = Math.abs(Math.sin(time * 11 + seed)) * s * 0.18;
      if (f & F_FLY) h += 0.45 + Math.sin(time * 6 + seed) * 0.08;
      let rot = blue ? 0 : Math.PI;
      if (f & F_CHAMP) {
        if (this.rings.count < RING_CAP) {
          const ri = this.rings.count++;
          writeMatrix(this.rings.instanceMatrix.array, ri * 16, x, 0.035, -y, 0, Math.max(1.5, s * 1.9));
          this.color.set(RING_COLOR[k] ?? COLORS.yellow);
          const rd = this.ringData.array;
          rd[ri * 4] = this.color.r;
          rd[ri * 4 + 1] = this.color.g;
          rd[ri * 4 + 2] = this.color.b;
          rd[ri * 4 + 3] = seed;
        }
        if (k === KIND.echo) rot = time * 2;
        h = Math.sin(time * 4 + seed) * 0.06 + (k === KIND.zaplynx ? 0.15 : 0);
        if (k === KIND.frostmane && auras < this.auras.length) {
          const ring = this.auras[auras++];
          if (ring) {
            ring.visible = true;
            ring.position.set(x, 0.04, -y);
            ring.scale.setScalar(0.96 + Math.sin(time * 5) * 0.04);
          }
        }
      }
      writeMatrix(mesh.instanceMatrix.array, slot * 16, x, h, -y, rot, s);
      if (f & F_CHAMP) this.color.set(CHAMP_COLOR[k] ?? COLORS.blue);
      else if (!blue) this.color.copy((f & F_CHILL) !== 0 ? this.ice : this.red);
      else this.color.copy((f & F_LEGEND) !== 0 ? this.gold : this.blue);
      const ca = mesh.instanceColor?.array;
      if (ca) {
        ca[slot * 3] = this.color.r;
        ca[slot * 3 + 1] = this.color.g;
        ca[slot * 3 + 2] = this.color.b;
      }
    }
    if (this.rings.count > 0) {
      this.rings.instanceMatrix.needsUpdate = true;
      this.ringData.needsUpdate = true;
    }
    for (const m of this.meshes) {
      if (m.count === 0) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // Loot.
    const pk = b.pickups;
    for (let p = 0; p < pk.n; p++) {
      if (!pk.alive[p]) continue;
      const brick = pk.brick[p] === 1;
      const mesh = brick ? this.bricks : this.coins;
      const slot = mesh.count++;
      const hop = Math.abs(Math.sin(time * 5 + p)) * 0.15 + 0.12;
      writeMatrix(mesh.instanceMatrix.array, slot * 16, pk.x[p] ?? 0, hop, -(pk.y[p] ?? 0), time * 3 + p, brick ? 0.3 : 0.34);
      const col = brick ? 0x2f9bff : COLORS.gold;
      this.color.set(col).multiplyScalar(1.3);
      const ca = mesh.instanceColor?.array;
      if (ca) {
        ca[slot * 3] = this.color.r;
        ca[slot * 3 + 1] = this.color.g;
        ca[slot * 3 + 2] = this.color.b;
      }
    }
    for (const m of [this.coins, this.bricks]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/** Writes a Y-rotation + uniform scale + translation matrix (column-major). */
function writeMatrix(a: THREE.TypedArray, o: number, x: number, y: number, z: number, rot: number, s: number): void {
  const c = Math.cos(rot) * s;
  const sn = Math.sin(rot) * s;
  a[o] = c;
  a[o + 1] = 0;
  a[o + 2] = -sn;
  a[o + 3] = 0;
  a[o + 4] = 0;
  a[o + 5] = s;
  a[o + 6] = 0;
  a[o + 7] = 0;
  a[o + 8] = sn;
  a[o + 9] = 0;
  a[o + 10] = c;
  a[o + 11] = 0;
  a[o + 12] = x;
  a[o + 13] = y;
  a[o + 14] = z;
  a[o + 15] = 1;
}
