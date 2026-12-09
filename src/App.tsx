import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Sidebar, StatusBar, TabsBar, TitleBar } from './components/Chrome';
import { EveryList } from './components/EveryList';
import { ListMenu, Modals, TaskMenu } from './components/Modals';
import { Outline } from './components/Outline';
import { handleCopy, handleCut, handleKeyDown, handlePaste } from './keys';
import { listenToMenu } from './menu';
import { isNativeMac, keyLabel } from './lib/platform';
import { attachCanvas, resize } from './lib/power';
import { attachTextZoom } from './lib/zoomGesture';
import { checkQuietlySoon } from './lib/updater';
import { EASE, MOVE_MS } from './lib/flip';
import { act, init, useApp } from './store';
import { useMapMorph } from './lib/morph';

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (cb: () => void) => {
  darkQuery.addEventListener('change', cb);
  return () => darkQuery.removeEventListener('change', cb);
};

const MOTION = { off: 0, slow: 1.7, normal: 1, fast: 0.55 };

function useTheme() {
  const s = useApp((st) => st.settings);
  const systemDark = useSyncExternalStore(subscribeDark, () => darkQuery.matches);
  const dark = s.appearance === 'dark' || (s.appearance === 'system' && systemDark);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.mode = dark ? 'dark' : 'light';
    root.dataset.palette = dark ? s.darkPalette : s.lightPalette;
    root.dataset.density = s.density;
    root.dataset.scrollbar = s.showScrollbar ? 'shown' : 'hidden';
    root.style.setProperty('--scale', String(s.fontScale));
    root.style.setProperty('--motion', String(MOTION[s.motion]));
    root.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark, s.darkPalette, s.lightPalette, s.density, s.fontScale, s.motion, s.showScrollbar]);
}

function PowerCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    attachCanvas(ref.current);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return <canvas ref={ref} className="power" aria-hidden />;
}

export default function App() {
  const loaded = useApp((s) => s.loaded);
  const layout = useApp((s) => s.settings.layout);
  const showSidebar = useApp((s) => s.settings.showSidebar);
  const showStatus = useApp((s) => s.settings.showStatus);
  const level = useApp((s) => s.ui.level);
  const distraction = useApp((s) => s.ui.distraction);
  const goTo = useApp((s) => s.ui.level === 'every' && s.ui.every.picker);
  useTheme();

  useEffect(() => {
    void init();
    checkQuietlySoon();
    let stopMenu: (() => void) | undefined;
    let cancelled = false;
    void listenToMenu().then((un) => (cancelled ? un() : (stopMenu = un)));
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCut);
    document.addEventListener('paste', handlePaste);
    const stopZoom = attachTextZoom();
    return () => {
      stopZoom();
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('cut', handleCut);
      document.removeEventListener('paste', handlePaste);
      cancelled = true;
      stopMenu?.();
    };
  }, []);

  // Switching Zoom ↔ Tabs (or entering Go to List / distraction-free) changes the
  // header's height; the content slides from where it was instead of jumping.
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const m = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
    if (lastTop.current !== null && m > 0 && Math.abs(lastTop.current - top) > 1) {
      el.animate([{ transform: `translateY(${lastTop.current - top}px)` }, { transform: 'none' }], {
        duration: MOVE_MS * 1.15 * m,
        easing: EASE,
      });
    }
    lastTop.current = top;
  }, [loaded, layout, distraction, goTo]);

  useMapMorph(level === 'every');

  if (!loaded) return <div className="app" />;

  // Hidden panels stay mounted so they can slide away instead of vanishing.
  const sidebarHidden = layout !== 'zoom' || !showSidebar || distraction;
  const statusHidden = !showStatus || distraction;
  return (
    <div id="app-root" className={`app layout-${layout}${distraction ? ' distraction' : ''}${isNativeMac ? ' native' : ''}`}>
      {layout === 'zoom' ? <TitleBar /> : <TabsBar />}
      <div className="body" ref={bodyRef}>
        <Sidebar hidden={sidebarHidden} />
        <main className="content">{level === 'every' ? <EveryList /> : <Outline />}</main>
      </div>
      <StatusBar hidden={statusHidden} />
      <Modals />
      <ListMenu />
      <TaskMenu />
      {distraction && (
        <div className="exit-zone">
          <button className="exit-focus" onClick={() => act.toggleDistraction()}>
            Exit distraction-free <kbd>{keyLabel('⇧⌘D')}</kbd> <kbd>Esc</kbd>
          </button>
        </div>
      )}
      <PowerCanvas />
    </div>
  );
}
