// List text size by mouse and trackpad: pinch, or ⌘/Ctrl + scroll wheel.
//
// Zooming out past the smallest size keeps going, out to the list map (like ⌘P).
// In the map, zooming in opens the list under the highlight.

import { act, MAX_SCALE, MIN_SCALE, useApp } from '../store';

/** How far past the smallest size you have to push before the map opens. */
const OVERSHOOT = 0.18;
/** After switching views, ignore the rest of that gesture. */
const COOLDOWN_MS = 500;

let coolUntil = 0;
const cooling = () => performance.now() < coolUntil;
const cool = () => (coolUntil = performance.now() + COOLDOWN_MS);

const inMap = () => useApp.getState().ui.level === 'every';
const inContent = (t: EventTarget | null) => t instanceof Element && !!t.closest('.content');

function setScale(v: number) {
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));
  const rounded = Math.round(clamped * 20) / 20; // steps of 5%
  if (rounded !== useApp.getState().settings.fontScale) act.setSetting('fontScale', rounded);
}

/**
 * Zooming out to the map shrinks the text on the way. Put it back to what it was
 * when the zoom-out began, so the list isn't tiny when you return to it. (The map
 * itself always draws at normal size, so this is invisible while you're there.)
 */
function openMap(restoreTo: number) {
  cool();
  act.goToList();
  act.setSetting('fontScale', restoreTo);
}

function openFromMap() {
  cool();
  act.everyOpen();
}

/** Returns a function that removes the listeners. */
export function attachTextZoom(): () => void {
  // Chrome/Edge and Windows/Linux trackpads report a pinch as a wheel event with ctrlKey.
  let acc = 0;
  let pastLimit = 0;
  let pinching = false; // a WebKit pinch is in progress; its gesture events handle it
  // The size when this burst of scrolling began (a pause of IDLE_MS starts a new one).
  const IDLE_MS = 700;
  let lastWheel = 0;
  let burstStart = 1;
  const onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey) || !inContent(e.target)) return;
    e.preventDefault();
    if (cooling() || pinching) return;
    const now = performance.now();
    if (now - lastWheel > IDLE_MS) burstStart = useApp.getState().settings.fontScale;
    lastWheel = now;
    acc += e.deltaY;
    const step = e.ctrlKey && Math.abs(e.deltaY) < 20 ? 12 : 60; // pinch sends small deltas
    while (Math.abs(acc) >= step) {
      const out = acc > 0;
      acc -= Math.sign(acc) * step;
      if (inMap()) {
        if (!out) return openFromMap();
        continue;
      }
      const scale = useApp.getState().settings.fontScale;
      if (out && scale <= MIN_SCALE) {
        if (++pastLimit >= 3) {
          pastLimit = 0;
          acc = 0;
          return openMap(burstStart);
        }
        continue;
      }
      pastLimit = 0;
      setScale(scale + (out ? -0.05 : 0.05));
    }
  };

  // Safari / macOS WebKit report a pinch as gesture events with a running scale.
  let start = 1;
  let done = false;
  const onGestureStart = (e: Event) => {
    if (!inContent(e.target)) return;
    e.preventDefault();
    start = useApp.getState().settings.fontScale;
    done = cooling();
    pinching = true;
  };
  const onGestureEnd = () => {
    pinching = false;
  };
  const onGestureChange = (e: Event) => {
    if (!inContent(e.target)) return;
    e.preventDefault();
    if (done) return;
    const factor = (e as unknown as { scale: number }).scale ?? 1;
    if (inMap()) {
      if (factor > 1.15) {
        done = true;
        openFromMap();
      }
      return;
    }
    const want = start * factor;
    if (want < MIN_SCALE - OVERSHOOT) {
      done = true;
      openMap(start);
      return;
    }
    setScale(want);
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
  window.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);
  window.addEventListener('gestureend', onGestureEnd);
  return () => {
    window.removeEventListener('gestureend', onGestureEnd);
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('gesturestart', onGestureStart);
    window.removeEventListener('gesturechange', onGestureChange);
  };
}
