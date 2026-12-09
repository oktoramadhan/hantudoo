// Zooming between a list and the map of every list (⌘↑ past the outline, ⌘P,
// and back) swaps one view for another. To keep it one continuous move, the
// tasks you can see are measured just before the swap, and each one that is
// also in the new view travels from where it was to where it now is. Everything
// else in the new view fades in around them.

import { useLayoutEffect, useRef } from 'react';
import { useApp } from '../store';
import { EASE } from './flip';

type Rects = Map<string, DOMRect>;
let before: Rects | null = null;

function motion(): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
}

function measure(): Rects {
  const out: Rects = new Map();
  const vh = window.innerHeight;
  document.querySelectorAll<HTMLElement>('.content [data-flip]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh && r.width > 0) out.set(el.dataset.flip!, r);
  });
  return out;
}

// The store tells us before React draws the new view, so the old one is still on screen.
useApp.subscribe((s, prev) => {
  if ((s.ui.level === 'every') !== (prev.ui.level === 'every') && motion() > 0) before = measure();
});

/** Call in the component that holds both views; `isMap` is true while the map shows. */
export function useMapMorph(isMap: boolean) {
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const old = before;
    before = null;
    const m = motion();
    if (!old || m === 0) return;
    const view = document.querySelector<HTMLElement>(isMap ? '.content .every' : '.content .outline');
    if (!view) return;
    // The view's own fade would hide the moving tasks; the morph replaces it.
    view.style.animation = 'none';
    const duration = 380 * m;

    const els = [...view.querySelectorAll<HTMLElement>('[data-flip]')];
    const vh = window.innerHeight;
    let moved = 0;
    for (const el of els) {
      const o = old.get(el.dataset.flip!);
      const n = el.getBoundingClientRect();
      if (n.bottom < 0 || n.top > vh) continue;
      if (o) {
        moved++;
        el.animate(
          [
            { transform: `translate(${o.left - n.left}px, ${o.top - n.top}px)`, opacity: 0.55 },
            { transform: 'none', opacity: 1 },
          ],
          { duration, easing: EASE },
        );
      } else {
        el.animate([{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], {
          duration: duration * 0.9,
          delay: duration * 0.15,
          easing: EASE,
          fill: 'backwards',
        });
      }
    }
    // Headings, the find field and other bits that aren't tasks come in softly.
    view.querySelectorAll<HTMLElement>('.every-col h2, .every-find, .every-empty, .findbar').forEach((el) =>
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.8, delay: duration * 0.2, easing: 'ease-out', fill: 'backwards' }),
    );
    if (!moved) view.animate([{ opacity: 0, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }], { duration, easing: EASE });
  }, [isMap]);
}
