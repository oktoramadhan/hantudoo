import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFlip } from '../lib/flip';
import { isMac } from '../lib/platform';
import { act, findEverywhere, rowsOf, selectedIds, useApp } from '../store';
import { Row, Strip, Trail } from './Row';

/** Two stacked pages: lit when the bar searches every list. */
function EveryIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <rect x="4.5" y="4.5" width="9" height="8" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2.5 10V4.1c0-.9.7-1.6 1.6-1.6H10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M6.8 7.6h4.4M6.8 9.8h3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function FindBar() {
  const find = useApp((s) => s.ui.find);
  const scope = useApp((s) => s.ui.findScope);
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const count = useMemo(() => {
    if (!find.trim()) return '';
    const hits = findEverywhere(doc, find);
    if (scope === 'all') {
      const lists = new Set(hits.map((h) => h.listId)).size;
      return `${hits.length} ${hits.length === 1 ? 'match' : 'matches'} in ${lists} ${lists === 1 ? 'list' : 'lists'}`;
    }
    const n = hits.filter((h) => h.listId === listId).length;
    return `${n} ${n === 1 ? 'match' : 'matches'}`;
  }, [doc, find, scope, listId]);
  return (
    <div className="findbar">
      <input
        data-role="find"
        autoFocus
        value={find}
        placeholder={scope === 'all' ? 'Type to find in every list' : 'Type to find in this list'}
        onChange={(e) => act.setFind(e.target.value)}
        spellCheck={false}
      />
      {count && <span className="find-count">{count}</span>}
      <button
        className={`find-scope${scope === 'all' ? ' is-on' : ''}`}
        title={scope === 'all' ? 'Finding in every list. Click (or Tab) for this list only' : 'Finding in this list. Click (or Tab) for every list'}
        aria-pressed={scope === 'all'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => act.toggleFindScope()}
      >
        <EveryIcon />
      </button>
    </div>
  );
}

/** Results of finding in every list, grouped by list; ↑↓ move, ↩ or a click goes there. */
function FindHits() {
  const doc = useApp((s) => s.doc);
  const find = useApp((s) => s.ui.find);
  const pick = useApp((s) => s.ui.findPick);
  const hits = useMemo(() => findEverywhere(doc, find), [doc, find]);
  useEffect(() => {
    document.querySelector('.find-hits .is-on')?.scrollIntoView({ block: 'nearest' });
  }, [pick]);
  if (!hits.length) return <p className="find-none">No task matches.</p>;
  return (
    <div className="find-hits">
      {hits.map((h, n) => (
        <Fragment key={h.id}>
          {(n === 0 || hits[n - 1].listId !== h.listId) && <h3 className="find-group">{h.list}</h3>}
          <button
            className={`find-hit${n === pick ? ' is-on' : ''} st-${h.status}`}
            style={{ '--depth': h.depth } as React.CSSProperties}
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => n !== pick && act.setFindPick(n)}
            onClick={() => act.findOpenHit(h.id)}
          >
            {h.text || 'Untitled task'}
          </button>
        </Fragment>
      ))}
    </div>
  );
}

/**
 * One highlight for the cursor row that glides to the new row, instead of each
 * row switching its own background on and off. When the page itself changes shape
 * (sidebar, text size, window width) it sticks to its row frame by frame instead
 * of easing behind it.
 */
function CursorGlide({
  cursor,
  version,
  selecting,
  follow,
}: {
  cursor: string | null;
  version: unknown;
  selecting: boolean;
  /** Changes when the whole view eases into a new shape; the highlight then tracks its row every frame. */
  follow: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const last = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const trackUntil = useRef(0);
  const raf = useRef(0);
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  const rowEl = () => {
    const parent = ref.current?.parentElement;
    const id = cursorRef.current;
    return parent && id ? parent.querySelector<HTMLElement>(`.row[data-row="${id}"]`) : null;
  };
  const boxOf = (row: HTMLElement) => ({ x: row.offsetLeft, y: row.offsetTop, w: row.offsetWidth, h: row.offsetHeight });
  const apply = (b: { x: number; y: number; w: number; h: number }) => {
    const hl = ref.current!;
    hl.style.transform = `translate3d(${b.x}px, ${b.y}px, 0)`;
    hl.style.width = `${b.w}px`;
    hl.style.height = `${b.h}px`;
    hl.style.opacity = '1';
    last.current = b;
  };
  /** Pin the highlight to its row, with no easing, now and for the next `ms`. */
  const track = (ms: number) => {
    const hl = ref.current;
    if (!hl) return;
    trackUntil.current = Math.max(trackUntil.current, performance.now() + ms);
    hl.classList.add('no-anim');
    const now = rowEl();
    if (now) apply(boxOf(now));
    if (raf.current) return;
    const tick = () => {
      const row = rowEl();
      if (row) apply(boxOf(row));
      if (performance.now() < trackUntil.current) raf.current = requestAnimationFrame(tick);
      else {
        raf.current = 0;
        hl.classList.remove('no-anim');
      }
    };
    raf.current = requestAnimationFrame(tick);
  };
  const motionMs = (ms: number) =>
    ms * Math.max(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0, 0.1);

  useLayoutEffect(() => {
    const hl = ref.current;
    if (!hl) return;
    const row = rowEl();
    if (!row) {
      hl.style.opacity = '0';
      return;
    }
    if (!placed.current) {
      // First placement (new list): jump there, don't slide in from the top.
      hl.classList.add('no-anim');
      apply(boxOf(row));
      void hl.offsetHeight;
      if (!raf.current) hl.classList.remove('no-anim');
      placed.current = true;
    } else if (!raf.current) apply(boxOf(row));
    // The row itself changed size (a line wrapped, the window narrowed): follow at once.
    const ro = new ResizeObserver(() => {
      const b = boxOf(row);
      const l = last.current;
      if (b.w !== l.w || b.h !== l.h || b.x !== l.x) track(80);
    });
    ro.observe(row);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, version]);

  // The page width changed (sidebar sliding, window resize): rows above may re-wrap
  // and push this one down without it changing size, so track every frame meanwhile.
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    let width = parent.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (parent.offsetWidth === width) return;
      width = parent.offsetWidth;
      track(120);
    });
    ro.observe(parent);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstFollow = useRef(true);
  useEffect(() => {
    if (firstFollow.current) {
      firstFollow.current = false;
      return;
    }
    track(motionMs(380));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow]);

  return <div ref={ref} className={`cursor-glide${selecting ? ' is-selecting' : ''}`} aria-hidden />;
}

export function Outline() {
  const listId = useApp((s) => s.ui.listId);
  return (
    <div className="outline-scroll">
      {/* A new list is a fresh view and fades in. Zooming in or out keeps the view:
          rows that stay glide to their new places, the rest fade away or unfold. */}
      <OutlineBody key={listId} />
    </div>
  );
}

const rowAt = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>('.outline .row[data-row]')?.dataset.row ?? null;

/** Mouse on rows: shift-click and drag-across select rows; right-click opens the task menu. */
function useRowMouse() {
  // Whether you had text highlighted *before* this right-click. macOS selects the
  // word under the pointer as part of a right-click, so checking later would always
  // say "yes" and the task menu would never show.
  const keepSystemMenu = useRef(false);

  const onMouseDown = (e: React.MouseEvent) => {
    const secondary = e.button === 2 || (isMac && e.button === 0 && e.ctrlKey);
    if (secondary) {
      const ta = (e.target as HTMLElement).closest('.row')?.querySelector('textarea');
      keepSystemMenu.current = !!ta && document.activeElement === ta && ta.selectionStart !== ta.selectionEnd;
      // Stop WebKit from selecting the word under the pointer; the task menu opens instead.
      if (!keepSystemMenu.current) e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    const start = target.closest<HTMLElement>('.row[data-row]')?.dataset.row;
    if (!start) return;
    const { ui } = useApp.getState();

    if (e.shiftKey && ui.cursor) {
      e.preventDefault();
      act.selectRange(ui.anchor ?? ui.cursor, start);
      return;
    }

    // Dragging from one row into another turns the text selection into a row selection.
    let last = start;
    const move = (ev: MouseEvent) => {
      if (!(ev.buttons & 1)) return up();
      const over = rowAt(ev.clientX, ev.clientY);
      if (!over || over === last) return;
      last = over;
      if (over === start && !useApp.getState().ui.anchor) return;
      window.getSelection()?.removeAllRanges();
      document.body.classList.add('selecting-rows');
      act.selectRange(start, over);
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.classList.remove('selecting-rows');
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.row[data-row]')?.dataset.row;
    if (!id) return;
    // With text you highlighted yourself, keep the system menu (Copy, Paste, Look Up…).
    const keep = keepSystemMenu.current;
    keepSystemMenu.current = false;
    if (keep) return;
    e.preventDefault();
    act.openTaskMenu(id, e.clientX, e.clientY);
  };

  return { onMouseDown, onContextMenu };
}

function OutlineBody() {
  const doc = useApp((s) => s.doc);
  const ui = useApp((s) => s.ui);
  const scale = useApp((s) => s.settings.fontScale);
  const density = useApp((s) => s.settings.density);
  const chrome = useApp((s) => `${s.settings.showSidebar}:${s.settings.layout}:${s.settings.showStatus}`);
  const bodyRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () => rowsOf(doc, ui),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, ui.listId, ui.level, ui.frameId, ui.filter, ui.tag, ui.find, ui.findOpen, ui.findScope, ui.level === 'outline' ? ui.cursor : null],
  );
  const selected = useMemo(() => new Set(selectedIds(doc, ui)), [doc, ui.anchor, ui.head, rows]);
  const hitsMode = ui.findOpen && ui.findScope === 'all' && ui.find.trim() !== '';
  const filtered = ui.filter !== 'all' || ui.tag || (ui.findOpen && ui.find);
  const list = doc.lists[ui.listId];
  useFlip(bodyRef, ghostRef, rows, `${scale}:${density}`);
  // A framed task starts at the top of the page, with the strips above it in view.
  useLayoutEffect(() => {
    if (ui.level !== 'frame') return;
    const scroller = bodyRef.current?.closest('.outline-scroll');
    if (scroller && scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ui.level, ui.frameId]);
  const mouse = useRowMouse();

  return (
    <div ref={bodyRef} className={`outline level-${ui.level}`} {...mouse}>
        <div ref={ghostRef} className="flip-layer" aria-hidden />
        <CursorGlide
          cursor={ui.cursor}
          version={rows}
          selecting={selected.size > 0}
          follow={`${ui.distraction}:${scale}:${density}:${chrome}`}
        />
        {ui.findOpen && <FindBar />}
        {hitsMode && <FindHits />}
        {(ui.filter !== 'all' || ui.tag) && (
          <div className="filter-note">
            {ui.filter !== 'all' && <span>{ui.filter}</span>}
            {ui.tag && <span>{ui.tag}</span>}
            <button className="ghost-btn" onClick={() => act.escape()}>
              Clear
            </button>
          </div>
        )}
        {!hitsMode && rows.length === 0 && (
          <button className="empty" onClick={() => act.enterEmpty()}>
            {filtered ? 'Nothing matches.' : list?.children.length ? 'Nothing here.' : 'Press ↩ to add a task.'}
          </button>
        )}
        {!hitsMode && rows.map((r) =>
          r.kind === 'trail' ? (
            <Trail key={r.id} id={r.id} depth={r.depth} />
          ) : r.kind === 'strip' ? (
            <Strip key={r.id} id={r.id} depth={r.depth} onPick={() => act.openAt(r.id)} />
          ) : (
            <Row key={r.id} row={r} selected={selected.has(r.id)} />
          ),
        )}
        <div
          className="outline-tail"
          title="Double-click to add a task"
          onClick={() => act.refocus()}
          onDoubleClick={() => act.appendTask()}
        />
    </div>
  );
}
