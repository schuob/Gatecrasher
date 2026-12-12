import * as THREE from 'three';

/*
 * Pooled effects: additive spark particles, expanding shock rings and lightning bolts.
 * All positions are sim coordinates (x across, y up the lane) plus a height h.
 */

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
  float a = smoothstep(0.5, 0.0, r);
  gl_FragColor = vec4(vColor * a * a * 1.6, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Fx {
  readonly group = new THREE.Group();
  private readonly cap: number;
  private n = 0;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly base: Float32Array;
  private readonly size: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly grav: Float32Array;
  private readonly geo = new THREE.BufferGeometry();
  private readonly scaleU = { value: 600 };
  private readonly rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; r: number }[] = [];
  private readonly bolts: { line: THREE.Line; mat: THREE.LineBasicMaterial; t: number }[] = [];
  private readonly tmp = new THREE.Color();
  /** Particle budget multiplier (low effects). */
  density = 1;

  constructor(cap = 6000) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.base = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      uniforms: { uScale: this.scaleU },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.geo, mat);
    points.frustumCulled = false;
    this.group.add(points);

    for (let i = 0; i < 14; i++) {
      const mat2 = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 56), mat2);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, mat: mat2, t: 1, dur: 1, r: 1 });
    }
    for (let i = 0; i < 16; i++) {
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

  /** Throws `count` sparks from (x, h, y). */
  burst(x: number, y: number, h: number, count: number, color: number, speed = 3, life = 0.5, size = 0.18, gravity = -9, up = 1): void {
    const n = Math.max(1, Math.round(count * this.density));
    this.tmp.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.n < this.cap ? this.n++ : Math.floor(Math.random() * this.cap);
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() * 0.9 + 0.1) * up;
      const sp = speed * (0.35 + Math.random() * 0.65);
      const o = i * 3;
      this.pos[o] = x;
      this.pos[o + 1] = h;
      this.pos[o + 2] = -y;
      this.vel[o] = Math.cos(a) * sp * Math.sqrt(1 - e * e);
      this.vel[o + 1] = e * sp + (up > 0 ? speed * 0.3 : 0);
      this.vel[o + 2] = Math.sin(a) * sp * Math.sqrt(1 - e * e);
      const tint = 0.75 + Math.random() * 0.5;
      this.base[o] = this.tmp.r * tint;
      this.base[o + 1] = this.tmp.g * tint;
      this.base[o + 2] = this.tmp.b * tint;
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      const l = life * (0.6 + Math.random() * 0.6);
      this.life[i] = l;
      this.maxLife[i] = l;
      this.grav[i] = gravity;
    }
  }

  /** A directed jet (flames). */
  jet(x: number, y: number, h: number, dirY: number, spread: number, count: number, color: number, speed: number, life: number, size: number): void {
    const n = Math.max(1, Math.round(count * this.density));
    this.tmp.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.n < this.cap ? this.n++ : Math.floor(Math.random() * this.cap);
      const o = i * 3;
      const a = (Math.random() - 0.5) * 2 * spread;
      const sp = speed * (0.6 + Math.random() * 0.5);
      this.pos[o] = x + (Math.random() - 0.5) * 0.2;
      this.pos[o + 1] = h;
      this.pos[o + 2] = -y;
      this.vel[o] = Math.sin(a) * sp;
      this.vel[o + 1] = Math.random() * 0.8;
      this.vel[o + 2] = -Math.cos(a) * sp * dirY;
      const tint = 0.7 + Math.random() * 0.6;
      this.base[o] = this.tmp.r * tint;
      this.base[o + 1] = this.tmp.g * tint * (0.6 + Math.random() * 0.6);
      this.base[o + 2] = this.tmp.b * tint;
      this.size[i] = size * (0.7 + Math.random() * 0.8);
      const l = life * (0.6 + Math.random() * 0.5);
      this.life[i] = l;
      this.maxLife[i] = l;
      this.grav[i] = 1.5;
    }
  }

  ring(x: number, y: number, color: number, radius: number, dur = 0.6, intensity = 2.5): void {
    const r = this.rings.find((q) => q.t >= q.dur) ?? this.rings[0];
    if (!r) return;
    r.t = 0;
    r.dur = dur;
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
    this.n = 0;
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
    let i = 0;
    while (i < this.n) {
      const l = (this.life[i] ?? 0) - dt;
      if (l <= 0) {
        this.n--;
        this.swap(i, this.n);
        continue;
      }
      this.life[i] = l;
      const o = i * 3;
      const g = this.grav[i] ?? 0;
      this.vel[o + 1] = (this.vel[o + 1] ?? 0) + g * dt;
      this.vel[o] = (this.vel[o] ?? 0) * (1 - dt * 1.5);
      this.vel[o + 2] = (this.vel[o + 2] ?? 0) * (1 - dt * 1.5);
      this.pos[o] = (this.pos[o] ?? 0) + (this.vel[o] ?? 0) * dt;
      let py = (this.pos[o + 1] ?? 0) + (this.vel[o + 1] ?? 0) * dt;
      if (py < 0.02) {
        py = 0.02;
        this.vel[o + 1] = -(this.vel[o + 1] ?? 0) * 0.35;
      }
      this.pos[o + 1] = py;
      this.pos[o + 2] = (this.pos[o + 2] ?? 0) + (this.vel[o + 2] ?? 0) * dt;
      const f = l / (this.maxLife[i] ?? 1);
      this.col[o] = (this.base[o] ?? 0) * f;
      this.col[o + 1] = (this.base[o + 1] ?? 0) * f;
      this.col[o + 2] = (this.base[o + 2] ?? 0) * f;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const name of ['position', 'aColor', 'aSize']) {
      const a = this.geo.getAttribute(name);
      a.needsUpdate = true;
    }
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

  private swap(a: number, b: number): void {
    if (a === b) return;
    for (let k = 0; k < 3; k++) {
      this.pos[a * 3 + k] = this.pos[b * 3 + k] ?? 0;
      this.vel[a * 3 + k] = this.vel[b * 3 + k] ?? 0;
      this.base[a * 3 + k] = this.base[b * 3 + k] ?? 0;
      this.col[a * 3 + k] = this.col[b * 3 + k] ?? 0;
    }
    this.size[a] = this.size[b] ?? 0;
    this.life[a] = this.life[b] ?? 0;
    this.maxLife[a] = this.maxLife[b] ?? 1;
    this.grav[a] = this.grav[b] ?? 0;
  }
}
