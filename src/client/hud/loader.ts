/**
 * The loading screen. Its markup lives in index.html so it shows while the script downloads;
 * this drives its progress bar from the real start-up steps, then fades it out.
 */
export class Loader {
  private bar: HTMLElement | null;
  private label: HTMLElement | null;

  constructor(private root: HTMLElement | null) {
    this.bar = root?.querySelector<HTMLElement>('.bar i') ?? null;
    this.label = root?.querySelector<HTMLElement>('.status') ?? null;
  }

  /** Shows progress (0 to 1) and what is happening, then lets the browser paint it. */
  async step(f: number, label: string): Promise<void> {
    if (this.bar) this.bar.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%';
    if (this.label) this.label.textContent = label;
    await nextPaint();
  }

  /** Fades the loading screen out and removes it. */
  done(): void {
    const r = this.root;
    if (!r) return;
    r.classList.add('done');
    setTimeout(() => r.remove(), 450);
  }

  /** Start-up failed: say so instead of leaving a frozen bar. */
  fail(err: unknown): void {
    this.root?.classList.add('failed');
    if (this.label) this.label.textContent = 'Could not start: ' + (err instanceof Error ? err.message : String(err));
  }
}

/** Resolves after the next paint; hidden tabs get no animation frames, so a timer backs it up. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    let fired = false;
    const go = (): void => {
      if (fired) return;
      fired = true;
      resolve();
    };
    requestAnimationFrame(() => setTimeout(go, 0));
    setTimeout(go, 100);
  });
}
