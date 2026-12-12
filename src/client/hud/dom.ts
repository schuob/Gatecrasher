/** Tiny DOM helpers for the overlay. */

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function div(cls = '', ...children: (Node | string)[]): HTMLDivElement {
  const d = el('div', cls);
  d.append(...children);
  return d;
}

export function button(label: string | Node, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls);
  b.append(label);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export function stars(n: number, max = 3, cls = 'stars'): HTMLDivElement {
  const d = div(cls);
  for (let i = 0; i < max; i++) d.append(el('i', 'star' + (i < n ? ' on' : '')));
  return d;
}

export function coinIcon(sm = false): HTMLElement {
  return el('i', 'coin' + (sm ? ' sm' : ''));
}

export function brickIcon(sm = false): HTMLElement {
  return el('i', 'brick' + (sm ? ' sm' : ''));
}

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
