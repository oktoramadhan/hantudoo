// List text size by mouse and trackpad: pinch, or ⌘/Ctrl + scroll wheel.

import { act, useApp } from '../store';

const MIN = 0.8;
const MAX = 1.6;

function setScale(v: number) {
  const clamped = Math.min(MAX, Math.max(MIN, v));
  const rounded = Math.round(clamped * 20) / 20; // steps of 5%
  if (rounded !== useApp.getState().settings.fontScale) act.setSetting('fontScale', rounded);
}

const inList = (t: EventTarget | null) => t instanceof Element && !!t.closest('.content');

/** Returns a function that removes the listeners. */
export function attachTextZoom(): () => void {
  // Chrome/Edge (and Windows/Linux trackpads) report a pinch as a wheel event with ctrlKey.
  let acc = 0;
  const onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey) || !inList(e.target)) return;
    e.preventDefault();
    acc += e.deltaY;
    const step = e.ctrlKey && Math.abs(e.deltaY) < 20 ? 12 : 60; // pinch sends small deltas
    while (Math.abs(acc) >= step) {
      setScale(useApp.getState().settings.fontScale + (acc > 0 ? -0.05 : 0.05));
      acc -= Math.sign(acc) * step;
    }
  };

  // Safari / macOS WebKit report a pinch as gesture events with a running scale.
  let start = 1;
  const onGestureStart = (e: Event) => {
    if (!inList(e.target)) return;
    e.preventDefault();
    start = useApp.getState().settings.fontScale;
  };
  const onGestureChange = (e: Event) => {
    if (!inList(e.target)) return;
    e.preventDefault();
    setScale(start * ((e as unknown as { scale: number }).scale ?? 1));
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
  window.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);
  return () => {
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('gesturestart', onGestureStart);
    window.removeEventListener('gesturechange', onGestureChange);
  };
}
