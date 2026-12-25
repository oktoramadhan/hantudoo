// Pointer-driven drag-to-reorder for lists (vertical in the sidebar, horizontal in the tabs bar).
// Tracks the pointer 1:1 with direct transforms (no React renders per frame), slides siblings
// smoothly out of the way, rubber-bands past the edges, and settles into place on release.

import { flushSync } from 'react-dom';
import { EASE } from './flip';
import { isMac } from './platform';
import { act } from '../store';

export type Axis = 'y' | 'x';

interface Drag {
  id: string;
  el: HTMLElement;
  container: HTMLElement;
  scroller: HTMLElement | null;
  axis: Axis;
  els: HTMLElement[];
  from: number;
  to: number;
  startClient: number;
  client: number;
  scroll0: number;
  initOffset: number;
  starts: number[];
  sizes: number[];
  slotCenters: number[];
  dragStride: number;
  minDelta: number;
  maxDelta: number;
  raf: number;
}

const THRESHOLD = 5;
const ELASTIC = 0.2;

const settleAnims = new WeakMap<HTMLElement, Animation>();
let activeCancel: (() => void) | null = null;

export function isDraggingList(): boolean {
  return activeCancel !== null;
}

export function cancelListDrag() {
  activeCancel?.();
}

const coord = (r: DOMRect, axis: Axis) => (axis === 'y' ? r.top : r.left);
const sizeOf = (r: DOMRect, axis: Axis) => (axis === 'y' ? r.height : r.width);
const scrollOf = (el: HTMLElement, axis: Axis) => (axis === 'y' ? el.scrollTop : el.scrollLeft);
const translate = (axis: Axis, px: number) =>
  axis === 'y' ? `translate3d(0, ${px}px, 0)` : `translate3d(${px}px, 0, 0)`;

function motionScale(): number {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
}

export function pressList(e: React.PointerEvent<HTMLElement>, id: string, axis: Axis = 'y') {
  if (e.button !== 0 || (isMac && e.ctrlKey)) return;
  const el = e.currentTarget;
  const container = el.closest<HTMLElement>('[data-list-container]');
  if (!container || container.querySelectorAll('[data-list]').length <= 1) return;

  const pointerId = e.pointerId;
  const sx = e.clientX;
  const sy = e.clientY;
  let drag: Drag | null = null;
  let ended = false;

  const cleanup = () => {
    if (ended) return;
    ended = true;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    if (activeCancel === cancel) activeCancel = null;
  };

  const cancel = () => {
    const d = drag;
    cleanup();
    if (d) {
      finish(d, false);
      // If cancelled via Esc while the button is still held, swallow the click when released.
      const onRelease = () => {
        window.removeEventListener('pointerup', onRelease, true);
        window.removeEventListener('pointerdown', onAbort, true);
        swallowNextClick();
      };
      const onAbort = () => {
        window.removeEventListener('pointerup', onRelease, true);
        window.removeEventListener('pointerdown', onAbort, true);
      };
      window.addEventListener('pointerup', onRelease, true);
      window.addEventListener('pointerdown', onAbort, true);
    }
  };

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    if (!drag) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
      drag = begin(id, el, container, axis, axis === 'y' ? sy : sx);
      if (!drag) {
        cleanup();
        return;
      }
      activeCancel = cancel;
    }
    drag.client = axis === 'y' ? ev.clientY : ev.clientX;
    update(drag);
    if (!drag.raf) tickScroll(drag);
  };

  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const d = drag;
    cleanup();
    if (d) {
      finish(d, true);
      swallowNextClick();
    }
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
}

function begin(
  id: string,
  el: HTMLElement,
  container: HTMLElement,
  axis: Axis,
  startClient: number,
): Drag | null {
  const els = [...container.querySelectorAll<HTMLElement>('[data-list]')];
  const from = els.findIndex((n) => n.dataset.list === id);
  if (from < 0 || els.length <= 1) return null;

  const scroller = container.closest<HTMLElement>(axis === 'y' ? '.sidebar-inner' : '.tabs');
  const visualBefore = coord(el.getBoundingClientRect(), axis);

  // Interrupt any settle animation cleanly so re-grabbing mid-flight never jumps.
  for (const n of els) {
    settleAnims.get(n)?.cancel();
    settleAnims.delete(n);
    n.classList.remove('is-settling');
    n.style.transform = '';
  }

  const scroll0 = scroller ? scrollOf(scroller, axis) : 0;
  const rects = els.map((n) => n.getBoundingClientRect());
  const starts = rects.map((r) => coord(r, axis) + scroll0);
  const sizes = rects.map((r) => sizeOf(r, axis));
  const initOffset = visualBefore - coord(rects[from], axis);

  const gap = Math.max(0, starts[1] - (starts[0] + sizes[0]));
  const dragStride = sizes[from] + gap;

  const others: number[] = [];
  for (let i = 0; i < els.length; i++) if (i !== from) others.push(i);
  const slotCenters: number[] = [];
  let cursor = starts[0];
  for (let k = 0; k < els.length; k++) {
    slotCenters.push(cursor + sizes[from] / 2);
    if (k < others.length) cursor += sizes[others[k]] + gap;
  }

  const minDelta = starts[0] - starts[from];
  const maxDelta = starts[els.length - 1] + sizes[els.length - 1] - (starts[from] + sizes[from]);

  el.classList.add('is-dragging');
  container.classList.add('is-reordering');
  document.body.classList.add('dragging-lists');

  return {
    id,
    el,
    container,
    scroller,
    axis,
    els,
    from,
    to: from,
    startClient,
    client: startClient,
    scroll0,
    initOffset,
    starts,
    sizes,
    slotCenters,
    dragStride,
    minDelta,
    maxDelta,
    raf: 0,
  };
}

function update(d: Drag) {
  const scrollNow = d.scroller ? scrollOf(d.scroller, d.axis) : 0;
  const rawDelta = d.client - d.startClient + (scrollNow - d.scroll0) + d.initOffset;
  const delta =
    rawDelta < d.minDelta
      ? d.minDelta + (rawDelta - d.minDelta) * ELASTIC
      : rawDelta > d.maxDelta
        ? d.maxDelta + (rawDelta - d.maxDelta) * ELASTIC
        : rawDelta;

  d.el.style.transform = translate(d.axis, delta);

  const dragCenter = d.starts[d.from] + d.sizes[d.from] / 2 + delta;
  let to = d.from;
  let best = Infinity;
  for (let k = 0; k < d.slotCenters.length; k++) {
    const dist = Math.abs(dragCenter - d.slotCenters[k]);
    if (dist < best) {
      best = dist;
      to = k;
    }
  }

  if (to === d.to) return;
  d.to = to;

  for (let i = 0; i < d.els.length; i++) {
    if (i === d.from) continue;
    let shift = 0;
    if (d.from < to && i > d.from && i <= to) shift = -d.dragStride;
    else if (d.from > to && i >= to && i < d.from) shift = d.dragStride;
    d.els[i].style.transform = shift ? translate(d.axis, shift) : '';
  }
}

function tickScroll(d: Drag) {
  d.raf = 0;
  const sc = d.scroller;
  if (!sc) return;
  const r = sc.getBoundingClientRect();
  const edge = 32;
  const startEdge = d.axis === 'y' ? r.top : r.left;
  const endEdge = d.axis === 'y' ? r.bottom : r.right;
  let speed = 0;
  if (d.client < startEdge + edge) {
    speed = -Math.ceil(((startEdge + edge - d.client) / edge) * 8);
  } else if (d.client > endEdge - edge) {
    speed = Math.ceil(((d.client - (endEdge - edge)) / edge) * 8);
  }
  if (!speed) return;
  const before = scrollOf(sc, d.axis);
  if (d.axis === 'y') sc.scrollTop += speed;
  else sc.scrollLeft += speed;
  if (scrollOf(sc, d.axis) !== before) update(d);
  d.raf = requestAnimationFrame(() => tickScroll(d));
}

function finish(d: Drag, commitMove: boolean) {
  if (d.raf) cancelAnimationFrame(d.raf);
  d.raf = 0;

  const before = new Map<HTMLElement, number>();
  for (const n of d.els) before.set(n, coord(n.getBoundingClientRect(), d.axis));

  d.el.classList.remove('is-dragging');
  d.container.classList.remove('is-reordering');
  document.body.classList.remove('dragging-lists');
  for (const n of d.els) n.style.transform = '';

  if (commitMove && d.to !== d.from) {
    flushSync(() => act.moveList(d.id, d.to));
  }

  const m = motionScale();
  if (m > 0) {
    for (const n of d.els) {
      if (!n.isConnected) continue;
      const b = before.get(n);
      if (b === undefined) continue;
      const diff = b - coord(n.getBoundingClientRect(), d.axis);
      if (Math.abs(diff) < 0.5) continue;
      const isDragged = n === d.el;
      if (isDragged) n.classList.add('is-settling');
      const dur = (isDragged ? Math.max(120, Math.min(220, 120 + Math.abs(diff) * 0.5)) : 180) * m;
      const anim = n.animate(
        [{ transform: translate(d.axis, diff) }, { transform: 'translate3d(0, 0, 0)' }],
        { duration: dur, easing: EASE },
      );
      settleAnims.set(n, anim);
      const clear = () => {
        if (settleAnims.get(n) === anim) settleAnims.delete(n);
        if (isDragged) n.classList.remove('is-settling');
      };
      anim.onfinish = clear;
      anim.oncancel = clear;
    }
  }
}

/** Swallow the synthetic click the browser fires right after pointerup on a dragged item. */
function swallowNextClick() {
  const eatClick = (ev: MouseEvent) => {
    ev.stopPropagation();
    ev.preventDefault();
    window.removeEventListener('click', eatClick, true);
  };
  window.addEventListener('click', eatClick, true);
  setTimeout(() => window.removeEventListener('click', eatClick, true), 0);
}
