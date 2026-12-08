// Smooth row motion with the FLIP technique: after each change, every element
// marked `data-flip` slides from where it was to where it is now, new ones fade
// in, and removed ones fade out in place (as "ghosts" in a layer of their own).

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
  el: HTMLElement;
}

/** One curve for every moving part (rows, the cursor highlight, new rows), so they travel together. */
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const MOVE_MS = 260;

function motion(): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
}

/**
 * Layout positions inside `root` (its offsetParent). offset* ignores transforms, so
 * rows caught mid-animation, or a view still fading in, are measured where they
 * really are.
 */
function measure(root: HTMLElement): Map<string, Box> {
  const out = new Map<string, Box>();
  root.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
    out.set(el.dataset.flip!, { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight, el });
  });
  return out;
}

/**
 * @param root      the element the rows live in (position: relative)
 * @param ghosts    an empty, absolutely positioned layer for rows on their way out
 * @param version   changes whenever the rows may have moved
 * @param quietKey  changes when everything moves for a reason that has its own
 *                  transition (text size, density): positions are re-read, not animated
 */
export function useFlip(
  root: RefObject<HTMLElement | null>,
  ghosts: RefObject<HTMLElement | null>,
  version: unknown,
  quietKey: string,
) {
  const prev = useRef<Map<string, Box> | null>(null);
  const lastQuiet = useRef(quietKey);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const next = measure(el);
    const old = prev.current;
    const m = motion();

    if (lastQuiet.current !== quietKey) {
      // Re-read once the size/density transition has settled.
      lastQuiet.current = quietKey;
      prev.current = next;
      const t = setTimeout(() => root.current && (prev.current = measure(root.current)), 260 * Math.max(m, 0.1));
      return () => clearTimeout(t);
    }
    prev.current = next;
    if (!old || m === 0) return;

    const duration = MOVE_MS * m;
    for (const [id, n] of next) {
      const o = old.get(id);
      if (!o) {
        // New rows unfold downward out of the row above, rather than popping in.
        n.el.animate(
          [
            { opacity: 0, transform: 'translateY(-10px)', clipPath: 'inset(0 0 100% 0)' },
            { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0 0)' },
          ],
          { duration: duration * 1.1, easing: EASE },
        );
        continue;
      }
      const dx = o.left - n.left;
      const dy = o.top - n.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        n.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing: EASE });
      }
    }

    const layer = ghosts.current;
    if (!layer) return;
    for (const [id, o] of old) {
      if (next.has(id) || o.el.isConnected) continue;
      // React has let go of this node; show it once more where it was and fade it out.
      const g = o.el;
      g.removeAttribute('data-flip');
      g.removeAttribute('data-row');
      g.classList.remove('is-cursor', 'is-selected');
      g.querySelectorAll('[data-id],[data-check]').forEach((c) => {
        c.removeAttribute('data-id');
        c.removeAttribute('data-check');
      });
      g.inert = true;
      g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, {
        position: 'absolute',
        top: `${o.top}px`,
        left: `${o.left}px`,
        width: `${o.width}px`,
        height: `${o.height}px`,
        margin: '0',
      });
      layer.appendChild(g);
      g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-8px) scale(0.98)' }], {
        duration: duration * 0.9,
        easing: EASE,
        fill: 'forwards',
      }).onfinish = () => g.remove();
    }
  }, [version, quietKey]);

  // Rows re-wrap when the window resizes; re-read so the next change starts from the truth.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => root.current && (prev.current = measure(root.current)), 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
  }, [root]);
}
