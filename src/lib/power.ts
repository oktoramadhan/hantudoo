// Power mode: sparks at the caret while typing, a burst when a task is done.

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let particles: P[] = [];
let raf = 0;

export function attachCanvas(c: HTMLCanvasElement | null) {
  canvas = c;
  ctx = c?.getContext('2d') ?? null;
  resize();
}

export function resize() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function colors(): string[] {
  const css = getComputedStyle(document.documentElement);
  return [css.getPropertyValue('--accent').trim(), css.getPropertyValue('--ink').trim()];
}

function emit(x: number, y: number, n: number, speed: number, up: boolean) {
  const [accent, ink] = colors();
  for (let i = 0; i < n; i++) {
    const a = up ? -Math.PI / 2 + (Math.random() - 0.5) * 2.2 : Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random());
    const max = 26 + Math.random() * 22;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: max,
      max,
      size: 1.2 + Math.random() * 2,
      color: Math.random() < 0.75 ? accent : ink,
    });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}

export const spark = (x: number, y: number) => emit(x, y, 7, 2.6, true);
export const burst = (x: number, y: number) => emit(x, y, 46, 4.8, false);

function tick() {
  raf = 0;
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.life--;
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.16;
    p.vx *= 0.97;
    ctx.globalAlpha = p.life / p.max;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (particles.length) raf = requestAnimationFrame(tick);
}

/** Shakes one element (a task row). Typing calls this on every keystroke. */
export function shake(el: Element | null | undefined, strength: 'off' | 'normal' | 'strong', scale = 1) {
  if (strength === 'off' || !(el instanceof HTMLElement)) return;
  const d = (strength === 'strong' ? 6 : 2.5) * scale;
  const r = () => (Math.random() * 2 - 1) * d;
  for (const a of el.getAnimations()) if (a.id === 'shake') a.cancel();
  const anim = el.animate(
    [
      { transform: 'translate(0,0)' },
      { transform: `translate(${r()}px,${r() / 2}px)` },
      { transform: `translate(${r()}px,${r() / 2}px)` },
      { transform: `translate(${r() / 2}px,${r() / 4}px)` },
      { transform: 'translate(0,0)' },
    ],
    { duration: 140, easing: 'ease-out' },
  );
  anim.id = 'shake';
}

/** Screen position of character `index` inside a rendered mirror element. */
export function caretPoint(mirror: HTMLElement, index: number): { x: number; y: number } | null {
  const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  let remaining = index;
  let node: Node | null;
  let last: Text | null = null;
  while ((node = walker.nextNode())) {
    const t = node as Text;
    last = t;
    if (remaining <= t.length) {
      const r = document.createRange();
      r.setStart(t, remaining);
      r.setEnd(t, remaining);
      const rect = r.getClientRects()[0] ?? r.getBoundingClientRect();
      return { x: rect.left, y: rect.top + rect.height / 2 };
    }
    remaining -= t.length;
  }
  if (last) {
    const r = document.createRange();
    r.setStart(last, last.length);
    r.setEnd(last, last.length);
    const rect = r.getClientRects()[0] ?? r.getBoundingClientRect();
    return { x: rect.left, y: rect.top + rect.height / 2 };
  }
  return null;
}

/** Top of the caret's line relative to the mirror's own top, for wrapped rows. */
export function caretLine(mirror: HTMLElement, index: number): { top: number; lastTop: number } | null {
  const p = caretPoint(mirror, index);
  const end = caretPoint(mirror, Number.MAX_SAFE_INTEGER);
  const box = mirror.getBoundingClientRect();
  if (!p || !end) return null;
  return { top: p.y - box.top, lastTop: end.y - box.top };
}
