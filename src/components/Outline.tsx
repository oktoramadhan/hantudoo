import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFlip } from '../lib/flip';
import { isMac } from '../lib/platform';
import { ancestors } from '../model/doc';
import { act, rowsOf, selectedIds, useApp } from '../store';
import { Row, Strip } from './Row';

function FindBar() {
  const find = useApp((s) => s.ui.find);
  const name = useApp((s) => s.doc.lists[s.ui.listId]?.name ?? '');
  return (
    <div className="findbar">
      <input
        data-role="find"
        autoFocus
        value={find}
        placeholder={`Find in ${name}`}
        onChange={(e) => act.setFind(e.target.value)}
        spellCheck={false}
      />
      <button className="ghost-btn" onClick={() => act.closeFind()}>
        Esc
      </button>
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

/** In a framed task: the path back out, one click per level. */
function Crumbs({ frameId }: { frameId: string }) {
  const doc = useApp((s) => s.doc);
  const listName = useApp((s) => s.doc.lists[s.ui.listId]?.name ?? '');
  if (!doc.tasks[frameId]) return null;
  const path = ancestors(doc, frameId).reverse();
  return (
    <nav className="crumbs" aria-label="Zoom out to">
      <button onMouseDown={(e) => e.preventDefault()} onClick={() => act.frameAt(null)}>
        {listName}
      </button>
      {path.map((id) => (
        <span key={id}>
          <span className="crumb-sep">›</span>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => act.frameAt(id)}>
            {doc.tasks[id].text || 'Untitled'}
          </button>
        </span>
      ))}
    </nav>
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
    [doc, ui.listId, ui.level, ui.frameId, ui.filter, ui.tag, ui.find, ui.findOpen],
  );
  const selected = useMemo(() => new Set(selectedIds(doc, ui)), [doc, ui.anchor, ui.head, rows]);
  const filtered = ui.filter !== 'all' || ui.tag || (ui.findOpen && ui.find);
  const list = doc.lists[ui.listId];
  useFlip(bodyRef, ghostRef, rows, `${scale}:${density}`);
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
        {ui.level === 'frame' && ui.frameId && <Crumbs frameId={ui.frameId} />}
        {ui.findOpen && <FindBar />}
        {(ui.filter !== 'all' || ui.tag) && (
          <div className="filter-note">
            {ui.filter !== 'all' && <span>{ui.filter}</span>}
            {ui.tag && <span>{ui.tag}</span>}
            <button className="ghost-btn" onClick={() => act.escape()}>
              Clear
            </button>
          </div>
        )}
        {rows.length === 0 && (
          <button className="empty" onClick={() => act.enterEmpty()}>
            {filtered ? 'Nothing matches.' : list?.children.length ? 'Nothing here.' : 'Press ↩ to add a task.'}
          </button>
        )}
        {rows.map((r) =>
          r.kind === 'strip' ? (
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
