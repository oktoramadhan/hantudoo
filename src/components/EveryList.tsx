import { useEffect, useRef } from 'react';
import { mapRows } from '../model/rows';
import { act, everyLists, useApp } from '../store';
import { Strip } from './Row';

/** Each list as a column of strips: a map you move around, not edit. */
export function EveryList() {
  const doc = useApp((s) => s.doc);
  const every = useApp((s) => s.ui.every);
  const current = useApp((s) => s.ui.listId);
  const lists = everyLists(doc, every.query);
  const inputRef = useRef<HTMLInputElement>(null);
  // Hovering moves the highlight but shouldn't scroll the map under the pointer.
  const byMouse = useRef(false);
  const pick = (li: number, ti: number) => {
    if (li === every.list && ti === every.task) return;
    byMouse.current = true;
    act.everyPick(li, ti);
  };

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    if (byMouse.current) {
      byMouse.current = false;
      return;
    }
    // Keyboard moves bring the focused list to the middle of the window.
    const col = document.querySelector('.every-col.is-focused');
    col?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    document.querySelector('.every .is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [every.list, every.task]);

  return (
    <div className="every zoom-out">
      <input
        ref={inputRef}
        className="every-find"
        placeholder="Type to find a list"
        value={every.query}
        onChange={(e) => act.everyQuery(e.target.value)}
        spellCheck={false}
      />
      <div className="every-columns">
        <div className="every-track">
        {lists.map((listId, li) => {
          const rows = mapRows(doc, listId);
          return (
            <section key={listId} className={`every-col${listId === current ? ' is-current' : ''}${li === every.list ? ' is-focused' : ''}`}>
              <h2
                onMouseEnter={() => pick(li, 0)}
                onClick={() => {
                  act.everyPick(li, 0);
                  act.everyOpen();
                }}
              >
                {doc.lists[listId].name}
              </h2>
              {rows.length === 0 && <p className="every-empty">Empty</p>}
              {rows.map((r, ti) => (
                <Strip
                  key={r.id}
                  id={r.id}
                  depth={r.depth}
                  active={li === every.list && ti === every.task}
                  onHover={() => pick(li, ti)}
                  onPick={() => {
                    act.everyPick(li, ti);
                    act.everyOpen();
                  }}
                />
              ))}
            </section>
          );
        })}
        {lists.length === 0 && <p className="every-empty">No list matches.</p>}
        </div>
      </div>
    </div>
  );
}
