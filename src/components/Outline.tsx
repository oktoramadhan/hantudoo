import { useLayoutEffect, useMemo, useRef } from 'react';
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
 * row switching its own background on and off.
 */
function CursorGlide({ cursor, version, selecting }: { cursor: string | null; version: unknown; selecting: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const hl = ref.current;
    const parent = hl?.parentElement;
    if (!hl || !parent) return;
    const row = cursor ? parent.querySelector<HTMLElement>(`.row[data-row="${cursor}"]`) : null;
    if (!row) {
      hl.style.opacity = '0';
      return;
    }
    const place = () => {
      hl.style.transform = `translate3d(${row.offsetLeft}px, ${row.offsetTop}px, 0)`;
      hl.style.width = `${row.offsetWidth}px`;
      hl.style.height = `${row.offsetHeight}px`;
      hl.style.opacity = '1';
    };
    if (!placed.current) {
      // First placement (new list or zoom level): jump there, don't slide in from the top.
      hl.classList.add('no-anim');
      place();
      void hl.offsetHeight;
      hl.classList.remove('no-anim');
      placed.current = true;
    } else place();
    const ro = new ResizeObserver(place);
    ro.observe(row);
    return () => ro.disconnect();
  }, [cursor, version]);

  return <div ref={ref} className={`cursor-glide${selecting ? ' is-selecting' : ''}`} aria-hidden />;
}

export function Outline() {
  const doc = useApp((s) => s.doc);
  const ui = useApp((s) => s.ui);
  const rows = useMemo(
    () => rowsOf(doc, ui),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, ui.listId, ui.level, ui.frameId, ui.filter, ui.tag, ui.find, ui.findOpen],
  );
  const selected = useMemo(() => new Set(selectedIds(doc, ui)), [doc, ui.anchor, ui.head, rows]);
  const filtered = ui.filter !== 'all' || ui.tag || (ui.findOpen && ui.find);
  const list = doc.lists[ui.listId];

  return (
    <div className="outline-scroll">
      <div
        key={`${ui.listId}:${ui.level}:${ui.frameId ?? ''}`}
        className={`outline level-${ui.level} zoom-${ui.zoomDir}`}
      >
        <CursorGlide cursor={ui.cursor} version={rows} selecting={selected.size > 0} />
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
        <div className="outline-tail" onClick={() => act.refocus()} />
      </div>
    </div>
  );
}
