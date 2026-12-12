import * as THREE from 'three';
import { type Battle, type LaneItem, MAX_ITEMS } from '../../sim/battle';
import { HALF_W, LANE_LEN } from '../../sim/config';
import type { GateType } from '../../sim/gates';
import { BLADE_LEN, BREAKER_H, BREAKER_W, FIELD_H, GATE_W, LANE_COUNT, LANE_W, WALL_LEN } from '../../sim/lanes';
import { COLORS, glow, neon } from './look';

/*
 * The three lanes: glowing dividers on the grid, plus pooled visuals for the gates
 * and obstacles scrolling down each lane and the stationary breaker blocks.
 * Number labels are HTML (see hud/labels.ts) so they stay crisp under bloom.
 */

export const GATE_COLOR: Record<GateType, number> = { mul: COLORS.cyan, add: COLORS.blue, sub: COLORS.red, div: COLORS.red };

interface Uniform<T> {
  value: T;
}

const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const PANEL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uFlash;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float edge = smoothstep(0.0, 0.06, vUv.x) * smoothstep(0.0, 0.06, 1.0 - vUv.x);
  float scan = 0.55 + 0.45 * sin(vUv.y * 16.0 - uTime * 7.0);
  float grad = mix(0.25, 0.9, vUv.y);
  float a = (0.16 + 0.12 * scan) * grad * edge * uAlpha + uFlash * 0.55 * edge;
  gl_FragColor = vec4(uColor * (0.9 + uFlash * 1.6), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FIELD_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  float rings = 0.5 + 0.5 * sin((length(vUv - 0.5) * 26.0) - uTime * 5.0);
  float edge = step(0.92, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0);
  float a = 0.14 + 0.14 * rings + edge * 0.6;
  gl_FragColor = vec4(vec3(0.75, 0.35, 1.0) * (0.9 + edge * 1.2), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DIVIDER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  // Dashes flowing toward the player, brighter near the cannon.
  float dash = step(0.45, fract(vUv.y * 22.0 + uTime * 1.6));
  float near = mix(1.0, 0.45, vUv.y);
  float a = (0.35 + 0.65 * dash) * near;
  gl_FragColor = vec4(uColor * (1.2 + dash * 1.2), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const TIME: Uniform<number> = { value: 0 };

interface SlotView {
  id: number;
  root: THREE.Group;
  gate: THREE.Group;
  gateColor: Uniform<THREE.Color>;
  gateFlash: Uniform<number>;
  gateAlpha: Uniform<number>;
  posts: THREE.MeshBasicMaterial;
  flash: number;
  active: boolean;
  blade: THREE.Group;
  spinner: THREE.Group;
  wall: THREE.Group;
  field: THREE.Group;
}

interface BreakerView {
  id: number;
  root: THREE.Group;
  body: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  edge: THREE.LineSegments;
  edgeMat: THREE.LineBasicMaterial;
  cracks: THREE.LineSegments;
  hit: number;
  spawn: number;
}

/** Breaker colour by HP fraction: yellow when fresh, orange, then hot magenta when nearly broken. */
export function breakerColor(f: number, out = new THREE.Color()): THREE.Color {
  const a = new THREE.Color(0xff3b6b);
  const b = new THREE.Color(0xff9a1f);
  const c = new THREE.Color(0xffe600);
  if (f > 0.5) return out.copy(b).lerp(c, (f - 0.5) * 2);
  return out.copy(a).lerp(b, f * 2);
}

export class LanesView {
  readonly group = new THREE.Group();
  private readonly slots: SlotView[] = [];
  private readonly breakers: BreakerView[] = [];
  private readonly tmpColor = new THREE.Color();

  constructor() {
    // Lane dividers and lane floor tints.
    const divMat = new THREE.ShaderMaterial({
      vertexShader: UV_VERT,
      fragmentShader: DIVIDER_FRAG,
      uniforms: { uTime: TIME, uColor: { value: new THREE.Color(0x9a6bff) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const len = LANE_LEN - 1.6;
    for (let k = 1; k < LANE_COUNT; k++) {
      const x = -HALF_W + LANE_W * k;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.09, len), divMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.015, -len / 2 - 0.2);
      this.group.add(line);
    }
    for (let l = 0; l < LANE_COUNT; l++) {
      const tint = new THREE.Mesh(
        new THREE.PlaneGeometry(LANE_W - 0.12, len),
        new THREE.MeshBasicMaterial({ color: l === 1 ? 0x2a1460 : 0x1c0e48, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      tint.rotation.x = -Math.PI / 2;
      tint.position.set(-HALF_W + LANE_W * (l + 0.5), 0.005, -len / 2 - 0.2);
      this.group.add(tint);
    }

    // Shared geometry for pooled visuals.
    const postGeo = new THREE.BoxGeometry(0.13, 1.25, 0.13);
    const topGeo = new THREE.BoxGeometry(GATE_W + 0.13, 0.09, 0.13);
    const panelGeo = new THREE.PlaneGeometry(GATE_W, 1.2);
    const bladeBar = new THREE.BoxGeometry(BLADE_LEN * 2, 0.12, 0.14);
    const bladeTip = new THREE.ConeGeometry(0.1, 0.28, 4);
    const bladePost = new THREE.CylinderGeometry(0.16, 0.22, 0.7, 8);
    const bladeBarMat = glow(COLORS.red, 2.4);
    const bladeTipMat = glow(0xffffff, 1.6);
    const bladePostMat = neon(0x2a1030, 0x601040, 0.8);
    const wallShape = new THREE.Shape();
    wallShape.moveTo(0, 0);
    wallShape.lineTo(0.32, -WALL_LEN * 0.35);
    wallShape.lineTo(0.32, -WALL_LEN);
    wallShape.lineTo(-0.32, -WALL_LEN);
    wallShape.lineTo(-0.32, -WALL_LEN * 0.35);
    wallShape.closePath();
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.8, bevelEnabled: false });
    wallGeo.rotateX(Math.PI / 2);
    wallGeo.translate(0, 0.8, 0);
    const wallMat = neon(0x1c1340, 0x3a1580, 0.7);
    const wallEdges = new THREE.EdgesGeometry(wallGeo, 20);
    const wallEdgeMat = new THREE.LineBasicMaterial();
    wallEdgeMat.color.set(0xc070ff).multiplyScalar(2.2);
    const fieldMat = new THREE.ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: FIELD_FRAG, uniforms: { uTime: TIME }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const fieldGeo = new THREE.PlaneGeometry(GATE_W, FIELD_H);
    const emitGeo = new THREE.BoxGeometry(0.1, 0.35, FIELD_H);
    const emitMat = glow(0xb05cff, 2.2);

    for (let s = 0; s < MAX_ITEMS; s++) {
      const root = new THREE.Group();
      root.visible = false;
      // Gate.
      const gate = new THREE.Group();
      const posts = glow(COLORS.cyan, 2.2);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, posts);
        post.position.set((sx * GATE_W) / 2, 0.62, 0);
        gate.add(post);
      }
      const top = new THREE.Mesh(topGeo, posts);
      top.position.y = 1.25;
      gate.add(top);
      const gateColor = { value: new THREE.Color(COLORS.cyan) };
      const gateFlash = { value: 0 };
      const gateAlpha = { value: 1 };
      const panel = new THREE.Mesh(
        panelGeo,
        new THREE.ShaderMaterial({
          vertexShader: UV_VERT,
          fragmentShader: PANEL_FRAG,
          uniforms: { uColor: gateColor, uTime: TIME, uFlash: gateFlash, uAlpha: gateAlpha },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      panel.position.y = 0.62;
      gate.add(panel);
      // Blade bar.
      const blade = new THREE.Group();
      const post = new THREE.Mesh(bladePost, bladePostMat);
      post.position.y = 0.35;
      blade.add(post);
      const spinner = new THREE.Group();
      spinner.position.y = 0.42;
      spinner.add(new THREE.Mesh(bladeBar, bladeBarMat));
      for (const sx of [-1, 1]) {
        const tip = new THREE.Mesh(bladeTip, bladeTipMat);
        tip.rotation.z = (sx * -Math.PI) / 2;
        tip.position.x = sx * (BLADE_LEN + 0.12);
        spinner.add(tip);
      }
      blade.add(spinner);
      // Splitter wall.
      const wall = new THREE.Group();
      wall.add(new THREE.Mesh(wallGeo, wallMat), new THREE.LineSegments(wallEdges, wallEdgeMat));
      // Shrink field.
      const field = new THREE.Group();
      const fm = new THREE.Mesh(fieldGeo, fieldMat);
      fm.rotation.x = -Math.PI / 2;
      fm.position.y = 0.02;
      field.add(fm);
      for (const sx of [-1, 1]) {
        const emit = new THREE.Mesh(emitGeo, emitMat);
        emit.position.set((sx * GATE_W) / 2, 0.17, 0);
        field.add(emit);
      }
      root.add(gate, blade, wall, field);
      this.group.add(root);
      this.slots.push({ id: 0, root, gate, gateColor, gateFlash, gateAlpha, posts, flash: 0, active: true, blade, spinner, wall, field });
    }

    // Breaker blocks.
    const bGeo = new THREE.BoxGeometry(BREAKER_W, 0.9, BREAKER_H);
    const bEdges = new THREE.EdgesGeometry(bGeo);
    const crackGeo = crackLines();
    for (let k = 0; k < 4; k++) {
      const root = new THREE.Group();
      root.visible = false;
      const bodyMat = neon(0x3a2208, 0xff9a1f, 0.35, { roughness: 0.35, metalness: 0.3 });
      const body = new THREE.Mesh(bGeo, bodyMat);
      body.position.y = 0.45;
      const edgeMat = new THREE.LineBasicMaterial();
      const edge = new THREE.LineSegments(bEdges, edgeMat);
      edge.position.y = 0.45;
      const crackMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0 });
      crackMat.color.set(0xffffff).multiplyScalar(2);
      const cracks = new THREE.LineSegments(crackGeo, crackMat);
      cracks.position.set(0, 0.45, BREAKER_H / 2 + 0.005);
      root.add(body, edge, cracks);
      this.group.add(root);
      this.breakers.push({ id: 0, root, body, bodyMat, edge, edgeMat, cracks, hit: 0, spawn: 0 });
    }
  }

  onGate(itemId: number): void {
    const s = this.slots.find((v) => v.id === itemId);
    if (s) s.flash = 1;
  }

  onBreakerHit(id: number): void {
    const v = this.breakers.find((q) => q.id === id);
    if (v) v.hit = 1;
  }

  update(b: Battle | null, alpha: number, time: number, dt: number): void {
    TIME.value = time;
    for (let s = 0; s < MAX_ITEMS; s++) {
      const v = this.slots[s];
      if (!v) continue;
      const it = b?.items[s];
      if (!it || !it.alive) {
        v.root.visible = false;
        v.id = 0;
        continue;
      }
      if (v.id !== it.id) this.configure(v, it);
      const y = it.py + (it.y - it.py) * alpha;
      v.root.position.set(it.x, 0, -y);
      // Fade in at the top, out at the bottom.
      const sc = Math.min(1, (13.9 - y) * 2.5, (y - 1.6) * 3);
      v.root.scale.setScalar(Math.max(0.01, sc));
      if (it.c.k === 'gate' && it.gate) {
        v.flash = Math.max(0, v.flash - dt * 4);
        v.gateFlash.value = v.flash;
        if (it.gate.active !== v.active) {
          v.active = it.gate.active;
          const col = v.active ? GATE_COLOR[it.gate.type] : COLORS.grey;
          v.gateColor.value.set(col);
          v.gateAlpha.value = v.active ? 1 : 0.3;
          v.posts.color.set(col).multiplyScalar(v.active ? 2.2 : 0.7);
        }
      } else if (it.c.k === 'blade') {
        // Sim angle (x across, y up the lane) maps straight onto a rotation about world Y.
        v.spinner.rotation.y = it.angle + it.c.spin * (alpha - 1) * (1 / 30);
      }
    }
    // Breakers, matched by id.
    const live = b ? b.breakers.filter((x) => x.alive) : [];
    for (const v of this.breakers) {
      if (!live.some((x) => x.id === v.id)) {
        v.id = 0;
        v.root.visible = false;
      }
    }
    for (const br of live) {
      let v = this.breakers.find((q) => q.id === br.id);
      if (!v) {
        v = this.breakers.find((q) => q.id === 0);
        if (!v) continue;
        v.id = br.id;
        v.spawn = 0;
        v.hit = 0;
      }
      v.root.visible = true;
      v.spawn = Math.min(1, v.spawn + dt * 3);
      v.hit = Math.max(0, v.hit - dt * 6);
      const f = br.hp / Math.max(1, br.maxHp);
      const drop = (1 - v.spawn) * (1 - v.spawn) * 3;
      const jx = v.hit > 0 ? (Math.random() - 0.5) * 0.08 * v.hit : 0;
      v.root.position.set(br.x + jx, drop, -br.y);
      const pop = 1 + v.hit * 0.06;
      v.root.scale.set(pop, 1 + Math.sin(time * 3 + br.id) * 0.015, pop);
      breakerColor(f, this.tmpColor);
      v.bodyMat.emissive.copy(this.tmpColor);
      v.bodyMat.emissiveIntensity = 0.28 + v.hit * 0.9;
      v.edgeMat.color.copy(this.tmpColor).multiplyScalar(2.4 + v.hit * 2);
      const cm = v.cracks.material;
      if (cm instanceof THREE.LineBasicMaterial) cm.opacity = Math.min(1, (1 - f) * 1.3);
    }
  }

  private configure(v: SlotView, it: LaneItem): void {
    v.id = it.id;
    v.root.visible = true;
    v.flash = 0;
    v.gate.visible = it.c.k === 'gate';
    v.blade.visible = it.c.k === 'blade';
    v.wall.visible = it.c.k === 'wall';
    v.field.visible = it.c.k === 'field';
    if (it.c.k === 'gate') {
      const col = GATE_COLOR[it.c.type];
      v.active = true;
      v.gateColor.value.set(col);
      v.gateAlpha.value = 1;
      v.posts.color.set(col).multiplyScalar(2.2);
    }
  }
}

/** A few jagged crack lines across the block face (local coordinates). */
function crackLines(): THREE.BufferGeometry {
  const pts: number[] = [];
  const add = (path: [number, number][]): void => {
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i];
      const b = path[i + 1];
      if (a && b) pts.push(a[0], a[1], 0, b[0], b[1], 0);
    }
  };
  add([[-0.9, 0.42], [-0.6, 0.15], [-0.7, -0.1], [-0.35, -0.42]]);
  add([[-0.6, 0.15], [-0.2, 0.05], [0.1, 0.3], [0.25, 0.44]]);
  add([[0.1, 0.3], [0.35, -0.05], [0.7, -0.15], [1.0, -0.42]]);
  add([[0.35, -0.05], [0.25, -0.44]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

