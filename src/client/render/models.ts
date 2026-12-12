import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * The model-loading seam. Every model has a procedural placeholder built here.
 * If public/models/manifest.json lists a name, models/<name>.glb is loaded instead:
 *
 * - Units, champions and pickups (instanced): all meshes in the file are merged
 *   into one geometry, centred, standing on y = 0 and scaled to 1 unit tall. Only
 *   the shape is used; colour comes from the per-instance team tint, so model
 *   them in white or light grey.
 * - tower and cannon: the whole scene is used as-is (materials included), scaled
 *   to the placeholder's height.
 */

export const UNIT_MODELS = ['pip', 'ninja', 'bat', 'knight', 'bear', 'brute', 'gus', 'zaplynx', 'frostmane', 'echo'] as const;
export const PROP_MODELS = ['coin', 'brick'] as const;
export const SCENE_MODELS = ['tower', 'cannon'] as const;
export type UnitModel = (typeof UNIT_MODELS)[number];
export type PropModel = (typeof PROP_MODELS)[number];
export type SceneModel = (typeof SCENE_MODELS)[number];
export type GeoModel = UnitModel | PropModel;

export interface ModelSet {
  geometry(name: GeoModel): THREE.BufferGeometry;
  /** A loaded glTF scene for the tower or cannon, or null to use the placeholder. */
  scene(name: SceneModel): THREE.Object3D | null;
  loaded: string[];
}

interface Manifest {
  models: string[];
}

function isManifest(v: unknown): v is Manifest {
  return typeof v === 'object' && v !== null && 'models' in v && Array.isArray(v.models) && v.models.every((m: unknown) => typeof m === 'string');
}

/** Loads the manifest and any listed models; never throws (falls back to placeholders). */
export async function loadModels(onProgress?: (f: number) => void): Promise<ModelSet> {
  const geos = new Map<GeoModel, THREE.BufferGeometry>();
  const scenes = new Map<SceneModel, THREE.Object3D>();
  const loaded: string[] = [];
  let names: string[] = [];
  try {
    const res = await fetch('models/manifest.json', { cache: 'no-cache' });
    if (res.ok) {
      const json: unknown = await res.json();
      if (isManifest(json)) names = json.models;
    }
  } catch {
    names = [];
  }
  const loader = new GLTFLoader();
  let done = 0;
  await Promise.all(
    names.map(async (name) => {
      try {
        const gltf = await loader.loadAsync('models/' + name + '.glb');
        const geoName = [...UNIT_MODELS, ...PROP_MODELS].find((n) => n === name);
        const sceneName = SCENE_MODELS.find((n) => n === name);
        if (geoName) {
          const g = mergeScene(gltf.scene);
          if (g) {
            geos.set(geoName, g);
            loaded.push(name);
          }
        } else if (sceneName) {
          scenes.set(sceneName, gltf.scene);
          loaded.push(name);
        }
      } catch (err) {
        console.warn('Gatecrasher: could not load model', name, err);
      }
      done++;
      onProgress?.(done / Math.max(1, names.length));
    }),
  );
  return {
    geometry: (name) => {
      let g = geos.get(name);
      if (!g) {
        g = placeholder(name);
        geos.set(name, g);
      }
      return g;
    },
    scene: (name) => scenes.get(name) ?? null,
    loaded,
  };
}

/** Merges every mesh of a glTF scene into one unit-height geometry (position + normal). */
function mergeScene(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src: THREE.BufferGeometry = o.geometry;
    const g = new THREE.BufferGeometry();
    const pos = src.getAttribute('position');
    if (!pos) return;
    g.setAttribute('position', pos.clone());
    const nor = src.getAttribute('normal');
    if (nor) g.setAttribute('normal', nor.clone());
    if (src.index) g.setIndex(src.index.clone());
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(o.matrixWorld);
    if (!flat.getAttribute('normal')) flat.computeVertexNormals();
    parts.push(flat);
  });
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  if (!merged) return null;
  return normalize(merged);
}

/** Centres on x/z, stands on y = 0 and scales to height 1. */
function normalize(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const b = g.boundingBox;
  if (!b) return g;
  const h = Math.max(1e-3, b.max.y - b.min.y);
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(1 / h, 1 / h, 1 / h);
  g.computeBoundingSphere();
  return g;
}

// ---- Placeholders: simple low-poly shapes, about 1 unit tall, facing -z ----

type Part = THREE.BufferGeometry;

function at(g: Part, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): Part {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const out = g.index ? g.toNonIndexed() : g;
  out.applyMatrix4(m);
  out.deleteAttribute('uv');
  return out;
}

function merge(parts: Part[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('placeholder merge failed');
  g.computeVertexNormals();
  return normalize(g);
}

function placeholder(name: GeoModel): THREE.BufferGeometry {
  const S = THREE.SphereGeometry;
  const B = THREE.BoxGeometry;
  const C = THREE.ConeGeometry;
  const Cy = THREE.CylinderGeometry;
  switch (name) {
    case 'pip':
      return merge([
        at(new THREE.CapsuleGeometry(0.34, 0.32, 3, 8), 0, 0.5, 0),
        at(new C(0.12, 0.3, 5), -0.18, 1.0, 0, 0, 0, 0.35),
        at(new C(0.12, 0.3, 5), 0.18, 1.0, 0, 0, 0, -0.35),
        at(new S(0.08, 6, 4), -0.13, 0.62, -0.3),
        at(new S(0.08, 6, 4), 0.13, 0.62, -0.3),
      ]);
    case 'ninja':
      return merge([
        at(new C(0.34, 0.75, 6), 0, 0.38, 0),
        at(new S(0.25, 8, 6), 0, 0.88, 0),
        at(new B(0.56, 0.08, 0.1), 0, 0.92, -0.2),
        at(new B(0.08, 0.06, 0.4), 0.2, 0.92, 0.25, 0.4, 0, 0),
      ]);
    case 'bat':
      return merge([
        at(new THREE.OctahedronGeometry(0.3, 0), 0, 0.45, 0, 0, 0, 0, 1, 1.1, 1),
        at(new THREE.TetrahedronGeometry(0.42, 0), -0.42, 0.5, 0, 0, 0.6, 0.3, 1.4, 0.25, 0.9),
        at(new THREE.TetrahedronGeometry(0.42, 0), 0.42, 0.5, 0, 0, -0.6, -0.3, 1.4, 0.25, 0.9),
        at(new C(0.07, 0.2, 4), -0.12, 0.8, 0),
        at(new C(0.07, 0.2, 4), 0.12, 0.8, 0),
      ]);
    case 'knight':
      return merge([
        at(new B(0.5, 0.5, 0.36), 0, 0.3, 0),
        at(new Cy(0.22, 0.24, 0.3, 8), 0, 0.72, 0),
        at(new C(0.1, 0.26, 6), 0, 1.0, 0),
        at(new B(0.08, 0.46, 0.4), -0.32, 0.36, -0.04),
        at(new B(0.06, 0.6, 0.06), 0.32, 0.5, -0.1),
      ]);
    case 'bear':
      return merge([
        at(new S(0.45, 10, 8), 0, 0.45, 0, 0, 0, 0, 1, 0.95, 1.1),
        at(new S(0.27, 8, 6), 0, 0.9, -0.22),
        at(new S(0.1, 6, 4), -0.2, 1.1, -0.16),
        at(new S(0.1, 6, 4), 0.2, 1.1, -0.16),
        at(new S(0.1, 6, 4), 0, 0.84, -0.46),
      ]);
    case 'brute':
      return merge([
        at(new B(0.8, 0.62, 0.5), 0, 0.55, 0),
        at(new B(0.3, 0.26, 0.3), 0, 1.0, -0.06),
        at(new B(0.22, 0.6, 0.22), -0.52, 0.42, 0),
        at(new B(0.22, 0.6, 0.22), 0.52, 0.42, 0),
        at(new B(0.22, 0.3, 0.24), -0.2, 0.12, 0),
        at(new B(0.22, 0.3, 0.24), 0.2, 0.12, 0),
      ]);
    case 'gus':
      return merge([at(new THREE.IcosahedronGeometry(0.5, 0), 0, 0.5, 0), at(new THREE.DodecahedronGeometry(0.18, 0), 0.25, 0.85, -0.2), at(new THREE.DodecahedronGeometry(0.15, 0), -0.3, 0.75, 0.1)]);
    case 'zaplynx':
      return merge([
        at(new THREE.OctahedronGeometry(0.36, 0), 0, 0.45, 0, 0, 0, 0, 0.9, 0.9, 1.4),
        at(new S(0.22, 8, 6), 0, 0.72, -0.38),
        at(new C(0.07, 0.3, 4), -0.12, 0.98, -0.38),
        at(new C(0.07, 0.3, 4), 0.12, 0.98, -0.38),
        at(new C(0.06, 0.5, 4), 0, 0.6, 0.5, -1.0, 0, 0),
      ]);
    case 'frostmane': {
      const parts: Part[] = [at(new THREE.DodecahedronGeometry(0.38, 0), 0, 0.45, 0, 0, 0, 0, 1, 0.9, 1.2), at(new S(0.22, 8, 6), 0, 0.7, -0.42)];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        parts.push(at(new C(0.08, 0.42, 4), Math.cos(a) * 0.22, 0.8, Math.sin(a) * 0.2 - 0.1, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6));
      }
      return merge(parts);
    }
    case 'echo':
      return merge([
        at(new THREE.IcosahedronGeometry(0.32, 1), 0, 0.6, 0),
        at(new THREE.TorusGeometry(0.46, 0.05, 6, 24), 0, 0.6, 0, Math.PI / 2, 0, 0),
        at(new THREE.TorusGeometry(0.4, 0.04, 6, 24), 0, 0.6, 0, 0.4, 0, 0),
        at(new C(0.22, 0.4, 6), 0, 0.15, 0, Math.PI, 0, 0),
      ]);
    case 'coin':
      return merge([at(new Cy(0.5, 0.5, 0.12, 14), 0, 0.5, 0, Math.PI / 2, 0, 0)]);
    case 'brick':
      return merge([at(new B(0.9, 0.45, 0.45), 0, 0.22, 0), at(new B(0.3, 0.12, 0.3), -0.2, 0.5, 0), at(new B(0.3, 0.12, 0.3), 0.2, 0.5, 0)]);
  }
}
