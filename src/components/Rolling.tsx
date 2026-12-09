import { useLayoutEffect, useRef } from 'react';
import { EASE } from '../lib/flip';

/**
 * A number that rolls like an odometer when it changes ("0/4" → "1/4"): the old
 * value slides up and out while the new one comes up from below.
 */
export function Rolling({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(text);
  useLayoutEffect(() => {
    const old = prev.current;
    prev.current = text;
    const el = ref.current;
    if (!el || old === text || !old || !text) return;
    const m = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
    if (!m) return;
    const opts = { duration: 260 * m, easing: EASE };
    const out = document.createElement('span');
    out.className = 'roll-out';
    out.setAttribute('aria-hidden', 'true');
    out.textContent = old;
    el.appendChild(out);
    out.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-75%)', opacity: 0 }], { ...opts, fill: 'forwards' }).onfinish = () =>
      out.remove();
    el.firstElementChild?.animate([{ transform: 'translateY(75%)', opacity: 0 }, { transform: 'none', opacity: 1 }], opts);
  }, [text]);
  return (
    <span ref={ref} className={`roll${className ? ` ${className}` : ''}`}>
      <span className="roll-now">{text}</span>
    </span>
  );
}
