/*
 * Test-only frame capture (?capture=N): snapshots the WebGL canvas right after it
 * renders, draws the HTML overlay on top through an SVG foreignObject, and posts
 * a JPEG to /frame?i=<n> on the serving origin. Used to stitch battle clips.
 */

export class FrameCapture {
  private frame = 0;
  private sent = 0;
  private pending = 0;
  private hudOk = true;

  constructor(
    private readonly gl: HTMLCanvasElement,
    private readonly ui: HTMLElement,
    private readonly css: string,
    private readonly max: number,
    /** Grab one frame in this many: 2 at a fixed 60 Hz loop gives a 30 fps clip. */
    private readonly every = 2,
  ) {}

  get done(): boolean {
    return this.sent >= this.max && this.pending === 0;
  }

  /** Call right after rendering (the WebGL buffer is only valid in the same task). */
  grab(w: number, h: number): void {
    if (this.sent >= this.max) return;
    if (this.frame++ % this.every !== 0) return;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(this.gl, 0, 0, w, h);
    const i = this.sent++;
    this.pending++;
    void this.finish(c, ctx, i, w, h).finally(() => this.pending--);
  }

  private async finish(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D, i: number, w: number, h: number): Promise<void> {
    if (this.hudOk) {
      try {
        const img = await this.overlay(w, h);
        ctx.drawImage(img, 0, 0, w, h);
      } catch (err) {
        console.warn('capture: overlay failed, continuing without it', err);
        this.hudOk = false;
      }
    }
    let blob: Blob | null = null;
    try {
      blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    } catch (err) {
      // A tainted canvas: retry without the overlay from now on.
      console.warn('capture: toBlob failed', err);
      this.hudOk = false;
      return;
    }
    if (!blob) {
      console.warn('capture: empty blob');
      return;
    }
    await fetch('frame?i=' + i, { method: 'POST', body: blob }).catch((err: unknown) => console.warn('capture: post failed', err));
  }

  private overlay(w: number, h: number): Promise<HTMLImageElement> {
    const html = new XMLSerializer().serializeToString(this.ui);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">` +
      `<div xmlns="http://www.w3.org/1999/xhtml" id="stage" style="position:relative;width:${w}px;height:${h}px;box-shadow:none"><style>${escapeXml(this.css)}</style>${html}</div>` +
      `</foreignObject></svg>`;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('overlay failed'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
