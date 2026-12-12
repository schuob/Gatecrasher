import * as THREE from 'three';

/** The Neon Arcade palette. */
export const COLORS = {
  bg: 0x0b0820,
  grid: 0x6a2cff,
  magenta: 0xff2bd6,
  cyan: 0x00e5ff,
  red: 0xff3b6b,
  blue: 0x38b6ff,
  yellow: 0xffe600,
  gold: 0xffc93a,
  ice: 0xb8f4ff,
  grey: 0x5a5670,
} as const;

/** An unlit, glowing material: colour scaled past 1 so the bloom pass picks it up. */
export function glow(color: number, intensity = 2.2, opts: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ ...opts });
  m.color.set(color).multiplyScalar(intensity);
  return m;
}

/** Lit, flat-shaded material with an emissive glow. */
export function neon(color: number, emissive: number, emissiveIntensity = 1, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness: 0.45, metalness: 0.2, flatShading: true, ...opts });
}

/** Glowing edge lines for a geometry. */
export function edges(geo: THREE.BufferGeometry, color: number, intensity = 2.5, threshold = 20): THREE.LineSegments {
  const m = new THREE.LineBasicMaterial();
  m.color.set(color).multiplyScalar(intensity);
  return new THREE.LineSegments(new THREE.EdgesGeometry(geo, threshold), m);
}

/** Converts a sim position to world space (sim y runs up the lane, world -z). */
export function simToWorld(x: number, y: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, h, -y);
}

export function hexCss(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}
