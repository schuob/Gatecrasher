import * as THREE from 'three';

/*
 * Pooled, GPU-friendly effects. Everything is preallocated; spawning past a cap
 * overwrites a random live particle instead of allocating.
 *
 * - sparks: additive point sprites (one draw call)
 * - streaks: additive line segments drawn from each spark's velocity (tracers, clash streaks)
 * - smoke: soft, normally blended puffs (Big Bertha, flame, red puffs)
 * - debris: instanced tumbling cubes (breaker blocks, tower chunks)
 * - rings: expanding shockwave rings; bolts: lightning
 *
 * Positions are sim coordinates (x across, y up the lane) plus a height h.
 * `density` scales counts (low effects, reduced motion); `lifeMul` shortens lives.
 */

export const FX_CAPS = { sparks: 5000, streaks: 900, smoke: 320, debris: 360, rings: 20, bolts: 16 } as const;

const P_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
varying vec3 vColor;
uniform float uScale;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const P_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float core = smoothstep(0.5, 0.0, r);
  gl_FragColor = vec4(vColor * (core * core * 1.4 + smoothstep(0.18, 0.0, r) * 1.2), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const S_VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const S_FRAG = /* glsl */ `
varying vec4 vColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.1, r) * vColor.a;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const L_VERT = /* glsl */ `
attribute vec3 aColor;
varying vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const L_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Struct-of-arrays particle pool shared by sparks, streaks and smoke. */
class Pool {
  n = 0;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly base: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly grav: Float32Array;
  readonly drag: Float32Array;
  readonly size: Float32Array;
  readonly grow: Float32Array;
  /** Per-particle extra value (smoke: peak opacity). */
  readonly aux: Float32Array;

  constructor(readonly cap: number) {
    this.aux = new Float32Array(cap);
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.base = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.grow = new Float32Array(cap);
  }

  /** A slot: the next free one, or a random live one when full. */
  alloc(): number {
    return this.n < this.cap ? this.n++ : Math.floor(Math.random() * this.cap);
  }

  /** Steps physics; calls `out(i, f)` for each survivor (f = life fraction left). */
  step(dt: number, floorY: number, out: (i: number, f: number) => void): void {
    let i = 0;
    while (i < this.n) {
      const l = (this.life[i] ?? 0) - dt;
      if (l <= 0) {
        this.n--;
        this.move(this.n, i);
        continue;
      }
      this.life[i] = l;
      const o = i * 3;
      const dr = Math.max(0, 1 - dt * (this.drag[i] ?? 0));
      this.vel[o] = (this.vel[o] ?? 0) * dr;
      this.vel[o + 1] = ((this.vel[o + 1] ?? 0) + (this.grav[i] ?? 0) * dt) * dr;
      this.vel[o + 2] = (this.vel[o + 2] ?? 0) * dr;
      this.pos[o] = (this.pos[o] ?? 0) + (this.vel[o] ?? 0) * dt;
      let py = (this.pos[o + 1] ?? 0) + (this.vel[o + 1] ?? 0) * dt;
      if (py < floorY) {
        py = floorY;
        this.vel[o + 1] = -(this.vel[o + 1] ?? 0) * 0.35;
        this.vel[o] = (this.vel[o] ?? 0) * 0.7;
        this.vel[o + 2] = (this.vel[o + 2] ?? 0) * 0.7;
      }
      this.pos[o + 1] = py;
      this.pos[o + 2] = (this.pos[o + 2] ?? 0) + (this.vel[o + 2] ?? 0) * dt;
      this.size[i] = (this.size[i] ?? 0) + (this.grow[i] ?? 0) * dt;
      out(i, l / (this.maxLife[i] ?? 1));
      i++;
    }
  }

  private move(from: number, to: number): void {
    if (from === to) return;
    for (let k = 0; k < 3; k++) {
      this.pos[to * 3 + k] = this.pos[from * 3 + k] ?? 0;
      this.vel[to * 3 + k] = this.vel[from * 3 + k] ?? 0;
      this.base[to * 3 + k] = this.base[from * 3 + k] ?? 0;
    }
    this.life[to] = this.life[from] ?? 0;
    this.maxLife[to] = this.maxLife[from] ?? 1;
    this.grav[to] = this.grav[from] ?? 0;
    this.drag[to] = this.drag[from] ?? 0;
    this.size[to] = this.size[from] ?? 0;
    this.grow[to] = this.grow[from] ?? 0;
    this.aux[to] = this.aux[from] ?? 0;
  }
}

export interface SparkOpts {
  /** Speed (world units per second). */
  speed?: number;
  life?: number;
  size?: number;
  gravity?: number;
  /** 1 = hemisphere upward, 0 = flat ring, -1 = any direction. */
  up?: number;
  drag?: number;
  /** Streak copies (fraction of the count) drawn as lines. */
  streaks?: number;
}

export class Fx {
  readonly group = new THREE.Group();
  /** Count multiplier (low effects, reduced motion). */
  density = 1;
  /** Life multiplier (reduced motion). */
  lifeMul = 1;
  private readonly sparks = new Pool(FX_CAPS.sparks);
  private readonly streaks = new Pool(FX_CAPS.streaks);
  private readonly smoke = new Pool(FX_CAPS.smoke);
  private readonly sparkGeo = new THREE.BufferGeometry();
  private readonly sparkCol = new Float32Array(FX_CAPS.sparks * 3);
  private readonly streakGeo = new THREE.BufferGeometry();
  private readonly streakPos = new Float32Array(FX_CAPS.streaks * 6);
  private readonly streakCol = new Float32Array(FX_CAPS.streaks * 6);
  private readonly smokeGeo = new THREE.BufferGeometry();
  private readonly smokeCol = new Float32Array(FX_CAPS.smoke * 4);
  private readonly scaleU = { value: 600 };
  private readonly debris: THREE.InstancedMesh;
  private readonly dPos = new Float32Array(FX_CAPS.debris * 3);
  private readonly dVel = new Float32Array(FX_CAPS.debris * 3);
  private readonly dRot = new Float32Array(FX_CAPS.debris * 3);
  private readonly dSpin = new Float32Array(FX_CAPS.debris * 3);
  private readonly dLife = new Float32Array(FX_CAPS.debris);
  private readonly dSize = new Float32Array(FX_CAPS.debris);
  private dN = 0;
  private readonly rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; r: number }[] = [];
  private readonly bolts: { line: THREE.Line; mat: THREE.LineBasicMaterial; t: number }[] = [];
  private readonly tmp = new THREE.Color();
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    const sp = this.sparks;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(sp.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute('aColor', new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sp.size, 1).setUsage(THREE.DynamicDrawUsage));
    const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
    const points = new THREE.Points(this.sparkGeo, new THREE.ShaderMaterial({ vertexShader: P_VERT, fragmentShader: P_FRAG, uniforms: { uScale: this.scaleU }, ...additive }));
    points.frustumCulled = false;
    points.renderOrder = 3;

    this.streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.streakGeo.setAttribute('aColor', new THREE.BufferAttribute(this.streakCol, 3).setUsage(THREE.DynamicDrawUsage));
    const lines = new THREE.LineSegments(this.streakGeo, new THREE.ShaderMaterial({ vertexShader: L_VERT, fragmentShader: L_FRAG, ...additive }));
    lines.frustumCulled = false;
    lines.renderOrder = 3;

    const sm = this.smoke;
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(sm.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.smokeGeo.setAttribute('aColor', new THREE.BufferAttribute(this.smokeCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.smokeGeo.setAttribute('aSize', new THREE.BufferAttribute(sm.size, 1).setUsage(THREE.DynamicDrawUsage));
    const smoke = new THREE.Points(
      this.smokeGeo,
      new THREE.ShaderMaterial({ vertexShader: S_VERT, fragmentShader: S_FRAG, uniforms: { uScale: this.scaleU }, transparent: true, depthWrite: false }),
    );
    smoke.frustumCulled = false;
    smoke.renderOrder = 2;

    const dMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2, flatShading: true, emissive: 0x000000 });
    dMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance += vColor.rgb * 0.6;\n#endif',
      );
    };
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dMat, FX_CAPS.debris);
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FX_CAPS.debris * 3), 3);
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    this.group.add(smoke, points, lines, this.debris);

    for (let i = 0; i < FX_CAPS.rings; i++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 64), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, t: 1, dur: 1, r: 1 });
    }
    for (let i = 0; i < FX_CAPS.bolts; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
      const m = new THREE.LineBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(g, m);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.bolts.push({ line, mat: m, t: 1 });
    }
  }

  setViewportHeight(px: number): void {
    this.scaleU.value = px * 0.9;
  }

  /** Live particle counts (for the perf readout). */
  get counts(): { sparks: number; streaks: number; smoke: number; debris: number } {
    return { sparks: this.sparks.n, streaks: this.streaks.n, smoke: this.smoke.n, debris: this.dN };
  }

  private scaled(count: number): number {
    const c = count * this.density;
    return Math.floor(c) + (Math.random() < c - Math.floor(c) ? 1 : 0);
  }

  /** Throws `count` sparks from (x, h, y). */
  burst(x: number, y: number, h: number, count: number, color: number, o: SparkOpts = {}): void {
    const n = this.scaled(count);
    if (n <= 0) return;
    const speed = o.speed ?? 3;
    const life = (o.life ?? 0.5) * this.lifeMul;
    const size = o.size ?? 0.18;
    const up = o.up ?? 1;
    this.tmp.set(color);
    const nStreak = Math.round(n * (o.streaks ?? 0));
    for (let k = 0; k < n; k++) {
      const streak = k < nStreak;
      const p = streak ? this.streaks : this.sparks;
      const i = p.alloc();
      const a = Math.random() * Math.PI * 2;
      const e = up < 0 ? Math.random() * 2 - 1 : (Math.random() * 0.85 + 0.15) * up;
      const sp = speed * (0.35 + Math.random() * 0.75);
      const horiz = Math.sqrt(Math.max(0, 1 - e * e));
      const o3 = i * 3;
      p.pos[o3] = x;
      p.pos[o3 + 1] = h;
      p.pos[o3 + 2] = -y;
      p.vel[o3] = Math.cos(a) * sp * horiz;
      p.vel[o3 + 1] = e * sp;
      p.vel[o3 + 2] = Math.sin(a) * sp * horiz;
      const tint = 0.75 + Math.random() * 0.5;
      p.base[o3] = this.tmp.r * tint;
      p.base[o3 + 1] = this.tmp.g * tint;
      p.base[o3 + 2] = this.tmp.b * tint;
      p.size[i] = size * (0.6 + Math.random() * 0.8);
      p.grow[i] = 0;
      const l = life * (0.6 + Math.random() * 0.6);
      p.life[i] = l;
      p.maxLife[i] = l;
      p.grav[i] = o.gravity ?? -9;
      p.drag[i] = o.drag ?? 1.5;
    }
  }

  /** A directed cone of particles (muzzle flashes, flames, tracers). dir is the sim angle (0 = up the lane). */
  cone(x: number, y: number, h: number, dir: number, spread: number, count: number, color: number, speed: number, life: number, size: number, streaks = 0, gravity = 0): void {
    const n = this.scaled(count);
    this.tmp.set(color);
    const nStreak = Math.round(n * streaks);
    for (let k = 0; k < n; k++) {
      const p = k < nStreak ? this.streaks : this.sparks;
      const i = p.alloc();
      const o3 = i * 3;
      const a = dir + (Math.random() - 0.5) * 2 * spread;
      const sp = speed * (0.55 + Math.random() * 0.6);
      p.pos[o3] = x + (Math.random() - 0.5) * 0.12;
      p.pos[o3 + 1] = h + (Math.random() - 0.5) * 0.1;
      p.pos[o3 + 2] = -y;
      p.vel[o3] = Math.sin(a) * sp;
      p.vel[o3 + 1] = Math.random() * 0.6;
      p.vel[o3 + 2] = -Math.cos(a) * sp;
      const tint = 0.7 + Math.random() * 0.6;
      p.base[o3] = this.tmp.r * tint;
      p.base[o3 + 1] = this.tmp.g * tint * (0.7 + Math.random() * 0.5);
      p.base[o3 + 2] = this.tmp.b * tint;
      p.size[i] = size * (0.7 + Math.random() * 0.8);
      p.grow[i] = size * 0.8;
      const l = life * this.lifeMul * (0.6 + Math.random() * 0.5);
      p.life[i] = l;
      p.maxLife[i] = l;
      p.grav[i] = gravity;
      p.drag[i] = 2.2;
    }
  }

  /** Soft smoke puffs (normal blending). */
  puff(x: number, y: number, h: number, count: number, color: number, opacity = 0.5, size = 0.9, life = 1.1, speed = 0.8): void {
    const n = this.scaled(count);
    this.tmp.set(color);
    const sm = this.smoke;
    for (let k = 0; k < n; k++) {
      const i = sm.alloc();
      const o3 = i * 3;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.7);
      sm.pos[o3] = x + (Math.random() - 0.5) * 0.3;
      sm.pos[o3 + 1] = h;
      sm.pos[o3 + 2] = -y + (Math.random() - 0.5) * 0.3;
      sm.vel[o3] = Math.cos(a) * sp;
      sm.vel[o3 + 1] = 0.5 + Math.random() * 0.6;
      sm.vel[o3 + 2] = Math.sin(a) * sp;
      sm.base[o3] = this.tmp.r;
      sm.base[o3 + 1] = this.tmp.g;
      sm.base[o3 + 2] = this.tmp.b;
      sm.size[i] = size * (0.6 + Math.random() * 0.6);
      sm.grow[i] = size * 1.2;
      const l = life * this.lifeMul * (0.7 + Math.random() * 0.6);
      sm.life[i] = l;
      sm.maxLife[i] = l;
      sm.grav[i] = 0.4;
      sm.drag[i] = 1.8;
      sm.aux[i] = opacity;
    }
  }

  /** Tumbling cubes. */
  chunks(x: number, y: number, h: number, count: number, color: number, speed = 4, size = 0.14): void {
    const n = this.scaled(count);
    this.tmp.set(color);
    const ca = this.debris.instanceColor?.array;
    for (let k = 0; k < n; k++) {
      const i = this.dN < FX_CAPS.debris ? this.dN++ : Math.floor(Math.random() * FX_CAPS.debris);
      const o3 = i * 3;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.dPos[o3] = x + (Math.random() - 0.5) * 0.6;
      this.dPos[o3 + 1] = h + Math.random() * 0.4;
      this.dPos[o3 + 2] = -y + (Math.random() - 0.5) * 0.3;
      this.dVel[o3] = Math.cos(a) * sp * 0.8;
      this.dVel[o3 + 1] = 2 + Math.random() * speed;
      this.dVel[o3 + 2] = Math.sin(a) * sp * 0.8;
      for (let c = 0; c < 3; c++) {
        this.dRot[o3 + c] = Math.random() * 6;
        this.dSpin[o3 + c] = (Math.random() - 0.5) * 14;
      }
      this.dLife[i] = (0.9 + Math.random() * 0.7) * this.lifeMul;
      this.dSize[i] = size * (0.5 + Math.random() * 0.9);
      if (ca) {
        const tint = 0.7 + Math.random() * 0.5;
        ca[o3] = this.tmp.r * tint;
        ca[o3 + 1] = this.tmp.g * tint;
        ca[o3 + 2] = this.tmp.b * tint;
      }
    }
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }

  ring(x: number, y: number, color: number, radius: number, dur = 0.6, intensity = 2.5): void {
    const r = this.rings.find((q) => q.t >= q.dur) ?? this.rings[0];
    if (!r) return;
    r.t = 0;
    r.dur = dur * Math.max(0.6, this.lifeMul);
    r.r = radius;
    r.mat.color.set(color).multiplyScalar(intensity);
    r.mesh.position.set(x, 0.08, -y);
    r.mesh.visible = true;
  }

  /** A jagged bolt through sim points [x0, y0, x1, y1, ...]. */
  bolt(pts: readonly number[], color: number, h = 0.5): void {
    const b = this.bolts.find((q) => q.t >= 1) ?? this.bolts[0];
    if (!b) return;
    const attr = b.line.geometry.getAttribute('position');
    const arr = attr.array;
    let n = 0;
    for (let k = 0; k + 3 < pts.length && n < 90; k += 2) {
      const x0 = pts[k] ?? 0;
      const y0 = pts[k + 1] ?? 0;
      const x1 = pts[k + 2] ?? 0;
      const y1 = pts[k + 3] ?? 0;
      const segs = 6;
      for (let s = 0; s <= segs && n < 96; s++) {
        if (s === 0 && k > 0) continue;
        const t = s / segs;
        const j = s === 0 || s === segs ? 0 : 0.28;
        arr[n * 3] = x0 + (x1 - x0) * t + (Math.random() - 0.5) * j;
        arr[n * 3 + 1] = h + (Math.random() - 0.5) * j * 0.6 + Math.sin(t * Math.PI) * 0.6;
        arr[n * 3 + 2] = -(y0 + (y1 - y0) * t + (Math.random() - 0.5) * j);
        n++;
      }
    }
    b.line.geometry.setDrawRange(0, n);
    attr.needsUpdate = true;
    b.mat.color.set(color).multiplyScalar(3.5);
    b.mat.opacity = 1;
    b.t = 0;
    b.line.visible = true;
  }

  clear(): void {
    this.sparks.n = 0;
    this.streaks.n = 0;
    this.smoke.n = 0;
    this.dN = 0;
    for (const r of this.rings) {
      r.t = r.dur;
      r.mesh.visible = false;
    }
    for (const b of this.bolts) {
      b.t = 1;
      b.line.visible = false;
    }
  }

  update(dt: number): void {
    const sc = this.sparkCol;
    const sp = this.sparks;
    sp.step(dt, 0.02, (i, f) => {
      const o = i * 3;
      sc[o] = (sp.base[o] ?? 0) * f;
      sc[o + 1] = (sp.base[o + 1] ?? 0) * f;
      sc[o + 2] = (sp.base[o + 2] ?? 0) * f;
    });
    this.sparkGeo.setDrawRange(0, sp.n);
    for (const name of ['position', 'aColor', 'aSize']) this.sparkGeo.getAttribute(name).needsUpdate = true;

    const st = this.streaks;
    const lp = this.streakPos;
    const lc = this.streakCol;
    st.step(dt, 0.02, (i, f) => {
      const o = i * 3;
      const o6 = i * 6;
      const x = st.pos[o] ?? 0;
      const y = st.pos[o + 1] ?? 0;
      const z = st.pos[o + 2] ?? 0;
      const k = 0.045 + 0.02 * f;
      lp[o6] = x;
      lp[o6 + 1] = y;
      lp[o6 + 2] = z;
      lp[o6 + 3] = x - (st.vel[o] ?? 0) * k;
      lp[o6 + 4] = y - (st.vel[o + 1] ?? 0) * k;
      lp[o6 + 5] = z - (st.vel[o + 2] ?? 0) * k;
      const r = (st.base[o] ?? 0) * f * 1.6;
      const g = (st.base[o + 1] ?? 0) * f * 1.6;
      const b = (st.base[o + 2] ?? 0) * f * 1.6;
      lc[o6] = r;
      lc[o6 + 1] = g;
      lc[o6 + 2] = b;
      lc[o6 + 3] = r * 0.15;
      lc[o6 + 4] = g * 0.15;
      lc[o6 + 5] = b * 0.15;
    });
    this.streakGeo.setDrawRange(0, st.n * 2);
    this.streakGeo.getAttribute('position').needsUpdate = true;
    this.streakGeo.getAttribute('aColor').needsUpdate = true;

    const sm = this.smoke;
    const mc = this.smokeCol;
    sm.step(dt, 0.1, (i, f) => {
      const o = i * 3;
      const o4 = i * 4;
      mc[o4] = sm.base[o] ?? 0;
      mc[o4 + 1] = sm.base[o + 1] ?? 0;
      mc[o4 + 2] = sm.base[o + 2] ?? 0;
      // Fade in quickly, out slowly.
      mc[o4 + 3] = (sm.aux[i] ?? 0) * Math.min(1, (1 - f) * 10) * Math.min(1, f * 1.5);
    });
    this.smokeGeo.setDrawRange(0, sm.n);
    for (const name of ['position', 'aColor', 'aSize']) this.smokeGeo.getAttribute(name).needsUpdate = true;

    this.updateDebris(dt);

    for (const r of this.rings) {
      if (r.t >= r.dur) continue;
      r.t += dt;
      const f = Math.min(1, r.t / r.dur);
      const e = 1 - (1 - f) * (1 - f);
      r.mesh.scale.setScalar(0.2 + r.r * e);
      r.mat.opacity = 1 - f;
      if (r.t >= r.dur) r.mesh.visible = false;
    }
    for (const b of this.bolts) {
      if (b.t >= 1) continue;
      b.t += dt / 0.25;
      b.mat.opacity = Math.max(0, 1 - b.t);
      if (b.t >= 1) b.line.visible = false;
    }
  }

  private updateDebris(dt: number): void {
    const arr = this.debris.instanceMatrix.array;
    const ca = this.debris.instanceColor?.array;
    let i = 0;
    while (i < this.dN) {
      const l = (this.dLife[i] ?? 0) - dt;
      const o3 = i * 3;
      if (l <= 0) {
        const last = --this.dN;
        if (last !== i) {
          for (let c = 0; c < 3; c++) {
            this.dPos[o3 + c] = this.dPos[last * 3 + c] ?? 0;
            this.dVel[o3 + c] = this.dVel[last * 3 + c] ?? 0;
            this.dRot[o3 + c] = this.dRot[last * 3 + c] ?? 0;
            this.dSpin[o3 + c] = this.dSpin[last * 3 + c] ?? 0;
            if (ca) ca[o3 + c] = ca[last * 3 + c] ?? 0;
          }
          this.dLife[i] = this.dLife[last] ?? 0;
          this.dSize[i] = this.dSize[last] ?? 0;
        }
        continue;
      }
      this.dLife[i] = l;
      this.dVel[o3 + 1] = (this.dVel[o3 + 1] ?? 0) - 14 * dt;
      for (let c = 0; c < 3; c++) {
        this.dPos[o3 + c] = (this.dPos[o3 + c] ?? 0) + (this.dVel[o3 + c] ?? 0) * dt;
        this.dRot[o3 + c] = (this.dRot[o3 + c] ?? 0) + (this.dSpin[o3 + c] ?? 0) * dt;
      }
      const sz = this.dSize[i] ?? 0.1;
      if ((this.dPos[o3 + 1] ?? 0) < sz * 0.5) {
        this.dPos[o3 + 1] = sz * 0.5;
        this.dVel[o3 + 1] = -(this.dVel[o3 + 1] ?? 0) * 0.3;
        this.dVel[o3] = (this.dVel[o3] ?? 0) * 0.6;
        this.dVel[o3 + 2] = (this.dVel[o3 + 2] ?? 0) * 0.6;
        for (let c = 0; c < 3; c++) this.dSpin[o3 + c] = (this.dSpin[o3 + c] ?? 0) * 0.7;
      }
      const shrink = Math.min(1, l / 0.3);
      this.e.set(this.dRot[o3] ?? 0, this.dRot[o3 + 1] ?? 0, this.dRot[o3 + 2] ?? 0);
      this.q.setFromEuler(this.e);
      this.v.set(this.dPos[o3] ?? 0, this.dPos[o3 + 1] ?? 0, this.dPos[o3 + 2] ?? 0);
      this.s.setScalar(sz * shrink);
      this.m4.compose(this.v, this.q, this.s);
      this.m4.toArray(arr, i * 16);
      i++;
    }
    this.debris.count = this.dN;
    this.debris.instanceMatrix.needsUpdate = true;
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }
}
