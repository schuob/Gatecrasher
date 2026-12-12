import * as THREE from 'three';
import type { Battle } from '../../sim/battle';
import { CANNON_Y, DANGER_Y, HALF_W, LANE_LEN, TOWER_Y } from '../../sim/config';
import type { LevelDef } from '../../sim/levels';
import { LanesView } from './lanes-view';
import { COLORS, edges, glow, neon } from './look';
import type { ModelSet } from './models';

/*
 * The static and slowly animated parts of the battlefield: the synth-grid floor,
 * lane rails, danger band, cannon, enemy tower with its shield, gates and hazards.
 */

const FLOOR_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FLOOR_FRAG = /* glsl */ `
uniform float uTime;
uniform float uHalfW;
uniform float uLen;
uniform vec3 uGrid;
uniform vec3 uBase;
varying vec3 vWorld;
float gridLine(vec2 p, float width) {
  vec2 g = abs(fract(p - 0.5) - 0.5) / (fwidth(p) * width);
  return 1.0 - min(min(g.x, g.y), 1.0);
}
void main() {
  vec2 p = vec2(vWorld.x, vWorld.z);
  bool lane = abs(p.x) < uHalfW && p.y < 0.6 && p.y > -uLen;
  float fine = gridLine(p, 1.0);
  float coarse = gridLine(p / 3.0, 1.4);
  float dist = length(p - vec2(0.0, -8.0));
  float fade = clamp(1.0 - dist / 34.0, 0.0, 1.0);
  vec3 col = uBase;
  if (lane) {
    col += vec3(0.02, 0.01, 0.05);
    col += uGrid * (fine * 0.35 + coarse * 0.55);
    // Pulse travelling up the lane.
    float wave = smoothstep(0.0, 1.0, 1.0 - abs(fract((-p.y - uTime * 4.0) / 18.0) - 0.5) * 8.0);
    col += uGrid * fine * wave * 0.5;
  } else {
    float scroll = gridLine(vec2(p.x, p.y + uTime * 0.8), 1.0);
    col += uGrid * (scroll * 0.22 + coarse * 0.28) * fade;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DANGER_FRAG = /* glsl */ `
uniform float uTime;
uniform float uHeat;
varying vec2 vUv;
void main() {
  float stripes = step(0.5, fract((vUv.x * 9.0 + vUv.y * 1.5) - uTime * 0.6));
  float fade = pow(1.0 - vUv.y, 1.6);
  float pulse = 0.55 + 0.45 * sin(uTime * (3.0 + uHeat * 6.0));
  float a = fade * (0.16 + 0.1 * stripes) * (0.6 + uHeat * 0.9 * pulse);
  gl_FragColor = vec4(vec3(1.0, 0.23, 0.42) * (1.0 + uHeat * 1.5), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SHIELD_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vP = position;
  gl_Position = projectionMatrix * mv;
}`;

const SHIELD_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAmount;
uniform float uHit;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
  float hex = 0.5 + 0.5 * sin(vP.x * 9.0 + uTime) * sin(vP.y * 9.0 - uTime * 1.3) * sin(vP.z * 9.0);
  float a = (f * 0.85 + hex * 0.08 + uHit * 0.35) * uAmount;
  gl_FragColor = vec4(mix(vec3(1.0, 0.17, 0.84), vec3(0.6, 0.4, 1.0), hex) * (1.4 + uHit * 2.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Uniform<T> {
  value: T;
}

/** One time uniform shared by every animated material. */
const TIME: Uniform<number> = { value: 0 };

export class Arena {
  readonly group = new THREE.Group();
  private readonly heatU: Uniform<number> = { value: 0 };
  private readonly shieldAmount: Uniform<number> = { value: 0 };
  private readonly shieldHitU: Uniform<number> = { value: 0 };
  private readonly cannon = new THREE.Group();
  private readonly barrel = new THREE.Group();
  private readonly tower = new THREE.Group();
  private readonly towerCore: THREE.Mesh;
  private readonly towerCoreMat: THREE.MeshBasicMaterial;
  private readonly shield: THREE.Mesh;
  private readonly ruins = new THREE.Group();
  readonly lanes = new LanesView();
  private recoil = 0;
  private towerFlash = 0;
  private shieldHit = 0;
  heat = 0;
  /** Cannon x shown on screen (smoothed between ticks). */
  cannonX = 0;

  constructor(models: ModelSet) {
    // Floor.
    const floorMat = new THREE.ShaderMaterial({
      vertexShader: FLOOR_VERT,
      fragmentShader: FLOOR_FRAG,
      uniforms: {
        uTime: TIME,
        uHalfW: { value: HALF_W },
        uLen: { value: LANE_LEN + 1.5 },
        uGrid: { value: new THREE.Color(COLORS.grid).multiplyScalar(1.4) },
        uBase: { value: new THREE.Color(COLORS.bg) },
      },
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 90), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.01, -20);
    this.group.add(floor);

    // Lane rails.
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, LANE_LEN + 1.6), glow(0x8b5cff, 2.6));
      rail.position.set(s * (HALF_W + 0.1), 0.08, -(LANE_LEN - 1.6) / 2);
      this.group.add(rail);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, LANE_LEN + 1.6), neon(0x1a1238, 0x2a0f5a, 0.6));
      wall.position.set(s * (HALF_W + 0.42), 0.2, -(LANE_LEN - 1.6) / 2);
      this.group.add(wall);
    }

    // Danger band and line.
    const dangerMat = new THREE.ShaderMaterial({
      vertexShader: UV_VERT,
      fragmentShader: DANGER_FRAG,
      uniforms: { uTime: TIME, uHeat: this.heatU },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const band = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, DANGER_Y + 0.4), dangerMat);
    band.rotation.x = -Math.PI / 2;
    band.position.set(0, 0.01, -(DANGER_Y - 0.4) / 2);
    this.group.add(band);
    const line = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2, 0.03, 0.06), glow(COLORS.red, 3));
    line.position.set(0, 0.03, -DANGER_Y);
    this.group.add(line);

    // Cannon rail and cannon.
    const rail = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 0.2, 0.08, 0.1), glow(COLORS.cyan, 2.4));
    rail.position.set(0, 0.05, 0.25);
    this.group.add(rail);
    const loaded = models.scene('cannon');
    if (loaded) {
      fitHeight(loaded, 1.1);
      this.cannon.add(loaded);
    } else {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.35, 10), neon(0x1d2a52, 0x0a3a6a, 0.8));
      base.position.y = 0.18;
      this.cannon.add(base);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 6, 24), glow(COLORS.cyan, 3));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.36;
      this.cannon.add(ring);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 1.0, 10), neon(0x2b3d78, 0x1060c0, 0.9));
      tube.rotation.x = Math.PI / 2;
      tube.position.z = -0.35;
      this.barrel.add(tube);
      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.05, 6, 16), glow(COLORS.blue, 3.2));
      muzzle.position.z = -0.86;
      this.barrel.add(muzzle);
      this.barrel.position.y = 0.55;
      this.barrel.rotation.x = 0.25;
      this.cannon.add(this.barrel);
    }
    this.cannon.position.set(0, 0, -CANNON_Y + 0.3);
    this.group.add(this.cannon);

    // Enemy tower.
    const towerScene = models.scene('tower');
    this.towerCoreMat = glow(COLORS.magenta, 3);
    this.towerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), this.towerCoreMat);
    if (towerScene) {
      fitHeight(towerScene, 4);
      this.tower.add(towerScene);
      this.towerCore.position.y = 4.4;
    } else {
      buildTower(this.tower);
      this.towerCore.position.y = 3.9;
    }
    this.tower.add(this.towerCore);
    this.tower.position.set(0, 0, -(TOWER_Y + 0.9));
    this.group.add(this.tower);

    const shieldMat = new THREE.ShaderMaterial({
      vertexShader: SHIELD_VERT,
      fragmentShader: SHIELD_FRAG,
      uniforms: { uTime: TIME, uAmount: this.shieldAmount, uHit: this.shieldHitU },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shieldMat);
    this.shield.scale.set(2.5, 4.6, 1.9);
    this.shield.position.set(0, 0, -(TOWER_Y + 0.9));
    this.group.add(this.shield);

    buildRuins(this.ruins);
    this.ruins.position.copy(this.tower.position);
    this.ruins.visible = false;
    this.group.add(this.ruins);
    this.group.add(this.lanes.group);
  }

  /** Resets the tower (and its shield) for a level. */
  setLevel(level: LevelDef | null): void {
    this.tower.visible = true;
    this.ruins.visible = false;
    this.shield.visible = !!level?.shield;
  }

  onTowerHit(shield: boolean): void {
    if (shield) this.shieldHit = 1;
    else this.towerFlash = 1;
  }

  onFire(): void {
    this.recoil = 1;
  }

  onGate(itemId: number): void {
    this.lanes.onGate(itemId);
  }

  /** The tower bursts into ruins. */
  onWin(): void {
    this.tower.visible = false;
    this.shield.visible = false;
    this.ruins.visible = true;
  }

  update(b: Battle | null, alpha: number, time: number, dt: number): void {
    TIME.value = time;
    this.heat += ((b ? this.dangerHeat(b) : 0) - this.heat) * Math.min(1, dt * 4);
    this.heatU.value = this.heat;

    // Cannon.
    this.cannon.position.x = this.cannonX;
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.barrel.position.z = this.recoil * 0.14;

    // Tower.
    this.towerFlash = Math.max(0, this.towerFlash - dt * 5);
    this.shieldHit = Math.max(0, this.shieldHit - dt * 4);
    const hpFrac = b ? b.tower.hp / Math.max(1, b.tower.maxHp) : 1;
    this.towerCore.rotation.y = time * (1.2 + (1 - hpFrac) * 3);
    this.towerCore.position.y = 3.9 + Math.sin(time * 2) * 0.12;
    const s = 1 + this.towerFlash * 0.35;
    this.towerCore.scale.setScalar(s);
    this.towerCoreMat.color.set(COLORS.magenta).multiplyScalar(2.6 + this.towerFlash * 4);
    this.tower.position.x = this.towerFlash > 0 ? (Math.random() - 0.5) * this.towerFlash * 0.12 : 0;
    if (b && b.tower.maxShield > 0) {
      this.shieldAmount.value = b.tower.shield / b.tower.maxShield;
      this.shieldHitU.value = this.shieldHit;
    }

    this.lanes.update(b, alpha, time, dt);

    // Ruins smoulder.
    if (this.ruins.visible) this.ruins.rotation.y = Math.sin(time * 0.5) * 0.02;
  }

  private dangerHeat(b: Battle): number {
    const u = b.units;
    let lowest = Infinity;
    for (let i = 0; i < u.n; i++) if (u.side[i] === 1) lowest = Math.min(lowest, u.y[i] ?? Infinity);
    return Math.max(0, Math.min(1, 1 - (lowest - DANGER_Y) / 4));
  }
}

function fitHeight(obj: THREE.Object3D, h: number): void {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const s = h / Math.max(1e-3, size.y);
  obj.scale.setScalar(s);
  obj.position.y = -box.min.y * s;
}

function buildTower(g: THREE.Group): void {
  const dark = neon(0x1d1030, 0x3a0a40, 0.5, { metalness: 0.5, roughness: 0.4 });
  const tiers: [number, number, number, number][] = [
    [3.4, 1.0, 1.7, 0.5],
    [2.6, 1.1, 1.3, 1.55],
    [1.8, 0.9, 1.0, 2.55],
  ];
  for (const [w, h, d, y] of tiers) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, dark);
    m.position.y = y;
    g.add(m);
    const e = edges(geo, COLORS.magenta, 3);
    e.position.y = y;
    g.add(e);
  }
  // Gate mouth facing the lane.
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), glow(COLORS.magenta, 2.2, { side: THREE.DoubleSide }));
  mouth.position.set(0, 0.42, 0.86);
  g.add(mouth);
  // Crown spikes and turrets.
  for (const [x, z] of [[-0.75, 0.4], [0.75, 0.4], [-0.75, -0.4], [0.75, -0.4]] as const) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 4), dark);
    spike.position.set(x, 3.35, z);
    g.add(spike);
    const tipGeo = new THREE.ConeGeometry(0.16, 0.7, 4);
    const tip = edges(tipGeo, COLORS.magenta, 2.5);
    tip.position.set(x, 3.35, z);
    g.add(tip);
  }
  for (const s of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.6, 6), dark);
    pylon.position.set(s * 1.95, 1.3, 0.3);
    g.add(pylon);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), glow(COLORS.magenta, 3));
    cap.position.set(s * 1.95, 2.7, 0.3);
    g.add(cap);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 0.06), glow(COLORS.magenta, 2.4));
    strip.position.set(s * 1.95, 1.3, 0.62);
    g.add(strip);
  }
}

function buildRuins(g: THREE.Group): void {
  const dark = neon(0x24142e, 0x3a0a30, 0.35);
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 16; i++) {
    const s = 0.25 + rnd() * 0.55;
    const geo = new THREE.BoxGeometry(s * (1 + rnd()), s, s);
    const m = new THREE.Mesh(geo, dark);
    m.position.set((rnd() - 0.5) * 3.6, s * 0.4, (rnd() - 0.5) * 1.8);
    m.rotation.set(rnd() * 0.6, rnd() * 3, rnd() * 0.6);
    g.add(m);
    if (i % 3 === 0) {
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), glow(COLORS.magenta, 3.5));
      ember.position.copy(m.position).add(new THREE.Vector3(0, s * 0.55, 0));
      g.add(ember);
    }
  }
}


