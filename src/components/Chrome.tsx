import { useEffect, useMemo, useState } from 'react';
import { allStats, listStats, listTags } from '../model/doc';
import type { Filter } from '../model/types';
import { isTauri } from '../lib/platform';
import { act, useApp } from '../store';
import { Gear } from './Icons';

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['open', 'Open'],
  ['done', 'Done'],
  ['canceled', 'Canceled'],
];

function GearButton() {
  return (
    <button className="icon-btn" aria-label="Settings" onMouseDown={(e) => e.preventDefault()} onClick={() => act.toggleModal('settings')}>
      <Gear />
    </button>
  );
}

function RenameInput({ id, name }: { id: string; name: string }) {
  return (
    <input
      className="rename"
      data-role="rename"
      autoFocus
      defaultValue={name}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => act.renameList(id, e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') act.renameList(id, e.currentTarget.value);
        if (e.key === 'Escape') act.startRename(null);
      }}
    />
  );
}

export function TitleBar() {
  const name = useApp((s) => s.doc.lists[s.ui.listId]?.name ?? '');
  const distraction = useApp((s) => s.ui.distraction);
  return (
    <header className={`titlebar${isTauri ? ' native' : ''}`} data-tauri-drag-region>
      <div className="title" data-tauri-drag-region>
        {!distraction && (
          <>
            <span className="app-name" data-tauri-drag-region>
              Hantudoo —{' '}
            </span>
            <span className="list-name" data-tauri-drag-region>
              {name}
            </span>
          </>
        )}
      </div>
      {!distraction && <GearButton />}
    </header>
  );
}

function SideItem({
  label,
  count,
  active,
  onClick,
  onDoubleClick,
  extra,
}: {
  label: React.ReactNode;
  count?: number;
  active?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className={`side-item${active ? ' is-active' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      role="button"
    >
      <span className="side-label">{label}</span>
      {extra}
      {count !== undefined && <span className="count">{count}</span>}
    </div>
  );
}

function ListItem({ id, count, active }: { id: string; count: number; active: boolean }) {
  const name = useApp((s) => s.doc.lists[id].name);
  const renaming = useApp((s) => s.ui.renaming === id);
  const [confirm, setConfirm] = useState(false);
  if (renaming)
    return (
      <div className="side-item is-active">
        <RenameInput id={id} name={name} />
      </div>
    );
  if (confirm)
    return (
      <div className="side-item confirm">
        <span>Delete “{name}”?</span>
        <button className="ghost-btn danger" onClick={() => act.deleteList(id)}>
          Delete
        </button>
        <button className="ghost-btn" onClick={() => setConfirm(false)}>
          Keep
        </button>
      </div>
    );
  return (
    <SideItem
      label={name}
      count={count}
      active={active}
      onClick={() => act.switchList(id)}
      onDoubleClick={() => act.startRename(id)}
      extra={
        <button
          className="side-x"
          aria-label={`Delete ${name}`}
          onClick={(e) => {
            e.stopPropagation();
            setConfirm(true);
          }}
        >
          ×
        </button>
      }
    />
  );
}

export function Sidebar() {
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const filter = useApp((s) => s.ui.filter);
  const tag = useApp((s) => s.ui.tag);
  const stats = useMemo(() => allStats(doc), [doc]);
  const tags = useMemo(() => listTags(doc, listId), [doc, listId]);
  const cur = stats[listId] ?? { all: 0, open: 0, done: 0, canceled: 0 };

  return (
    <aside className="sidebar">
      <h3>Lists</h3>
      {doc.listOrder.map((id) => (
        <ListItem key={id} id={id} count={stats[id].open} active={id === listId} />
      ))}
      <button className="side-new" onMouseDown={(e) => e.preventDefault()} onClick={() => act.newList()}>
        <span>+</span> New list
      </button>
      <h3>Views</h3>
      {FILTERS.map(([f, label]) => (
        <SideItem key={f} label={label} count={cur[f]} active={filter === f} onClick={() => act.setFilter(f)} />
      ))}
      {tags.length > 0 && <h3>Tags</h3>}
      {tags.map(([t, n]) => (
        <SideItem key={t} label={t} count={n} active={tag === t} onClick={() => act.setTag(t)} />
      ))}
    </aside>
  );
}

export function TabsBar() {
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const filter = useApp((s) => s.ui.filter);
  const tag = useApp((s) => s.ui.tag);
  const renaming = useApp((s) => s.ui.renaming);
  const distraction = useApp((s) => s.ui.distraction);
  const stats = useMemo(() => allStats(doc), [doc]);
  const tags = useMemo(() => listTags(doc, listId), [doc, listId]);
  const cur = stats[listId] ?? listStats(doc, listId);

  useEffect(() => {
    document.querySelector('.tabs .tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [listId]);

  return (
    <header className={`tabsbar${isTauri ? ' native' : ''}`} data-tauri-drag-region>
      <div className="tabs-top" data-tauri-drag-region>
        <span className="brand" data-tauri-drag-region>
          Hantudoo
        </span>
        {!distraction && (
          <nav className="tabs">
            {doc.listOrder.map((id) =>
              renaming === id ? (
                <span key={id} className="tab is-active">
                  <RenameInput id={id} name={doc.lists[id].name} />
                </span>
              ) : (
                <button
                  key={id}
                  className={`tab${id === listId ? ' is-active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => act.switchList(id)}
                  onDoubleClick={() => act.startRename(id)}
                >
                  {doc.lists[id].name}
                  <span className="count">{stats[id].open}</span>
                </button>
              ),
            )}
          </nav>
        )}
        {!distraction && (
          <button className="tab tab-add" aria-label="New list" onMouseDown={(e) => e.preventDefault()} onClick={() => act.newList()}>
            +
          </button>
        )}
        <span className="spacer" data-tauri-drag-region />
        {!distraction && <GearButton />}
      </div>
      {!distraction && (
        <div className="tabs-sub">
          {FILTERS.map(([f, label]) => (
            <button
              key={f}
              className={`pill${filter === f ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => act.setFilter(f)}
            >
              {label} <span className="count">{cur[f]}</span>
            </button>
          ))}
          <span className="spacer" />
          {tags.map(([t, n]) => (
            <button
              key={t}
              className={`pill${tag === t ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => act.setTag(t)}
            >
              {t} <span className="count">{n}</span>
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd>{children}</kbd>;
}

const HINTS: Record<string, [string, string][]> = {
  list: [
    ['↩', 'new task'],
    ['⌘↩', 'done'],
    ['Tab', 'indent'],
    ['⇧Tab', 'outdent'],
    ['⌘↓', 'frame'],
    ['⌘↑', 'out'],
    ['⇧↑↓', 'select'],
    ['⌘F', 'find'],
  ],
  frame: [
    ['↩', 'new task'],
    ['⌘↩', 'done'],
    ['Tab', 'indent'],
    ['⇧Tab', 'outdent'],
    ['⌘↓', 'frame'],
    ['⌘↑', 'out'],
    ['⇧↑↓', 'select'],
    ['⌘F', 'find'],
  ],
  outline: [
    ['↩', 'new task'],
    ['⌘↩', 'done'],
    ['Tab', 'indent'],
    ['⌘.', 'fold'],
    ['⌘↓', 'list'],
    ['⌘↑', 'every list'],
    ['⇧↑↓', 'select'],
    ['⌘F', 'find'],
  ],
  every: [
    ['↩', 'open'],
    ['←→', 'lists'],
    ['↑↓', 'tasks'],
    ['Esc', 'back'],
  ],
};

export function StatusBar() {
  const level = useApp((s) => s.ui.level);
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const st = useMemo(() => listStats(doc, listId), [doc, listId]);
  return (
    <footer className="statusbar">
      <div className="hints">
        {HINTS[level].map(([k, label]) => (
          <span key={k + label} className="hint">
            <Kbd>{k}</Kbd>
            {label}
          </span>
        ))}
      </div>
      <span className="spacer" />
      <span className="totals">
        {st.open} open · {st.done} done
      </span>
      <button className="hint as-button" onMouseDown={(e) => e.preventDefault()} onClick={() => act.toggleModal('keys')}>
        <Kbd>⌘K</Kbd>all keys
      </button>
    </footer>
  );
}
