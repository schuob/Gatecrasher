import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { HALF_W } from '../../sim/config';

/**
 * The visible width: the narrowest of the layout viewport, the root element and the
 * visual viewport. Phones can report a layout viewport wider than the screen (for
 * example while a page is zoomed out); sizing to that pushes the menus off the right edge.
 */
function viewportWidth(): number {
  const ws = [window.innerWidth, document.documentElement.clientWidth, window.visualViewport?.width ?? Infinity].filter((w) => w > 0);
  return Math.floor(Math.min(...ws));
}

function viewportHeight(): number {
  const hs = [window.innerHeight, window.visualViewport?.height ?? Infinity].filter((h) => h > 0);
  return Math.floor(Math.min(...hs));
}

/** Portrait play area; on wider screens the stage is letterboxed. */
export const ASPECT = 9 / 16;
export const BG = 0x0b0820;

const BLOOM = { strength: 0.95, radius: 0.55, threshold: 0.62 };
const BASE_FOV = 55;

/**
 * The renderer, camera and post-processing (bloom), sized to a portrait stage
 * element. Low effects skips the composer and caps the pixel ratio.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly el: HTMLElement;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private lowFx = false;
  width = 1;
  height = 1;
  /** Camera shake amount (decays). Ignored with reduced motion. */
  shake = 0;
  /** prefers-reduced-motion: no camera shake. */
  reducedMotion = false;
  /** High, steep camera: cannon near the bottom, tower near the top, whole lane width in view. */
  private readonly camBase = new THREE.Vector3(0, 18, 5);
  private readonly look = new THREE.Vector3(0, 0, -8.3);

  constructor(
    root: HTMLElement,
    /** Test mode: a fixed stage size pinned to the top-left corner. */
    private readonly forced: { w: number; h: number } | null = null,
  ) {
    this.el = document.createElement('div');
    this.el.id = 'stage';
    root.appendChild(this.el);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(BG);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.el.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(BG);
    this.scene.fog = new THREE.Fog(BG, 26, 46);
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, ASPECT, 0.1, 120);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.look);

    const hemi = new THREE.HemisphereLight(0x8a7cff, 0x1a0830, 1.1);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-4, 12, 6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff2bd6, 0.8);
    rim.position.set(3, 4, -20);
    this.scene.add(rim);

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    this.resize();
  }

  setLowFx(on: boolean): void {
    this.lowFx = on;
    this.resize();
  }

  get low(): boolean {
    return this.lowFx;
  }

  resize(): void {
    const vw = this.forced?.w ?? viewportWidth();
    const vh = this.forced?.h ?? viewportHeight();
    let w = vw;
    let h = vh;
    if (this.forced && this.el.parentElement) {
      // A forced size as wide as the window means "desktop, letterboxed": keep it centred.
      const centre = vw >= viewportWidth();
      this.el.parentElement.style.cssText = 'align-items:flex-start;justify-content:' + (centre ? 'center' : 'flex-start');
      this.el.style.margin = '0';
    }
    // Fill phones in portrait; letterbox anything wider than 10:16.
    if (w / h > 10 / 16) w = Math.round(h * ASPECT);
    else if (w / h < 0.42) h = Math.round(w / 0.42);
    this.width = w;
    this.height = h;
    this.el.style.width = w + 'px';
    this.el.style.height = h + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, this.lowFx ? 1.25 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    // Keep the whole lane width in view on narrow phones.
    const minHalfW = HALF_W + 0.4;
    const depth = this.camBase.distanceTo(new THREE.Vector3(0, 0, 0)) * 0.93;
    const needV = (2 * Math.atan(minHalfW / depth / this.camera.aspect) * 180) / Math.PI;
    this.camera.fov = Math.max(BASE_FOV, needV);
    this.camera.updateProjectionMatrix();
  }

  render(dt: number): void {
    if (this.reducedMotion) this.shake = 0;
    const s = this.shake;
    this.camera.position.copy(this.camBase);
    if (s > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
      this.shake = Math.max(0, s - dt * 2.4 * Math.max(0.4, s));
    }
    this.camera.lookAt(this.look);
    if (this.lowFx) this.renderer.render(this.scene, this.camera);
    else this.composer.render(dt);
  }

  /** Projects a sim point (x, height, y) to stage pixels. */
  project(x: number, h: number, y: number, out: { x: number; y: number }): void {
    const v = new THREE.Vector3(x, h, -y).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * this.width;
    out.y = (-v.y * 0.5 + 0.5) * this.height;
  }

  /** Sim x under a stage pixel column, measured along the cannon row. */
  aimFromPixel(px: number): number {
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    this.project(-HALF_W, 0, 0.35, a);
    this.project(HALF_W, 0, 0.35, b);
    const t = (px - a.x) / Math.max(1, b.x - a.x);
    return -HALF_W + t * HALF_W * 2;
  }
}
