import { useEffect, useMemo } from 'react';
import { allStats, listStats, listTags, siblingsOf } from '../model/doc';
import type { Doc, Filter } from '../model/types';
import { isMac, isNativeMac, isTauri, keyLabel } from '../lib/platform';
import { pressList } from '../lib/dragLists';
import { act, useApp } from '../store';
import { runMenu } from '../menu';
import { checkForUpdate, useUpdate } from '../lib/updater';
import { Gear } from './Icons';
import { Rolling } from './Rolling';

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

/** Right-click on a list (sidebar or tab) opens its menu at the pointer. */
const listContextMenu = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  act.openListMenu(id, e.clientX, e.clientY);
};

export function TitleBar() {
  const name = useApp((s) => s.doc.lists[s.ui.listId]?.name ?? '');
  const distraction = useApp((s) => s.ui.distraction);
  return (
    <header className={`titlebar${isNativeMac ? ' native' : ''}`} data-tauri-drag-region>
      <div className="title" data-tauri-drag-region>
        {!distraction && (
          <>
            {/* Windows and Linux already show "Hantudoo" in their own title bar. */}
            {(isMac || !isTauri) && (
              <span className="app-name" data-tauri-drag-region>
                Hantudoo —{' '}
              </span>
            )}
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
  listId,
  onClick,
  onDoubleClick,
  onContextMenu,
  onPointerDown,
}: {
  label: React.ReactNode;
  count?: number;
  active?: boolean;
  listId?: string;
  onClick: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
}) {
  return (
    <div
      className={`side-item${active ? ' is-active' : ''}`}
      data-list={listId}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      role="button"
    >
      <span className="side-label">{label}</span>
      {count !== undefined && <Rolling className="count" text={String(count)} />}
    </div>
  );
}

function ListItem({ id, count, active }: { id: string; count: number; active: boolean }) {
  const name = useApp((s) => s.doc.lists[id].name);
  const menuOpen = useApp((s) => s.ui.listMenu?.id === id);
  return (
    <SideItem
      listId={id}
      label={name}
      count={count}
      active={active || menuOpen}
      onPointerDown={(e) => pressList(e, id, 'y')}
      onClick={() => act.switchList(id)}
      onDoubleClick={() => act.startRename(id)}
      onContextMenu={listContextMenu(id)}
    />
  );
}

export function Sidebar({ hidden }: { hidden: boolean }) {
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const filter = useApp((s) => s.ui.filter);
  const tag = useApp((s) => s.ui.tag);
  const stats = useMemo(() => allStats(doc), [doc]);
  const tags = useMemo(() => listTags(doc, listId), [doc, listId]);
  const cur = stats[listId] ?? { all: 0, open: 0, done: 0, canceled: 0 };

  return (
    <aside className={`sidebar${hidden ? ' is-hidden' : ''}`} aria-hidden={hidden} inert={hidden}>
      <div className="sidebar-inner">
      {/* The strip behind the window buttons still drags the window. */}
      <div className="sidebar-drag" data-tauri-drag-region />
      <h3>Lists</h3>
      <div className="side-lists" data-list-container>
        {doc.listOrder.map((id) => (
          <ListItem key={id} id={id} count={stats[id].open} active={id === listId} />
        ))}
      </div>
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
      </div>
    </aside>
  );
}

export function TabsBar() {
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const filter = useApp((s) => s.ui.filter);
  const tag = useApp((s) => s.ui.tag);
  const menuFor = useApp((s) => s.ui.listMenu?.id);
  const distraction = useApp((s) => s.ui.distraction);
  const stats = useMemo(() => allStats(doc), [doc]);
  const tags = useMemo(() => listTags(doc, listId), [doc, listId]);
  const cur = stats[listId] ?? listStats(doc, listId);

  useEffect(() => {
    document.querySelector('.tabs .tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [listId]);

  return (
    <header className={`tabsbar${isNativeMac ? ' native' : ''}`} data-tauri-drag-region>
      <div className="tabs-top" data-tauri-drag-region>
        <span className="brand" data-tauri-drag-region>
          Hantudoo
        </span>
        {!distraction && (
          <nav className="tabs" data-list-container>
            {doc.listOrder.map((id) => (
              <button
                key={id}
                data-list={id}
                className={`tab${id === listId ? ' is-active' : ''}${menuFor === id ? ' is-menu' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => pressList(e, id, 'x')}
                onClick={() => act.switchList(id)}
                onDoubleClick={() => act.startRename(id)}
                onContextMenu={listContextMenu(id)}
              >
                {doc.lists[id].name}
                <span className="count">{stats[id].open}</span>
              </button>
            ))}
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
  return <kbd>{typeof children === 'string' ? keyLabel(children) : children}</kbd>;
}

/**
 * In a list or a framed task the hints follow the task you're on: "reopen" for a
 * finished one, indent only when there's a task above to tuck under, outdent only
 * when it has a parent, fold only when it has children.
 */
function taskHints(doc: Doc, ui: { cursor: string | null; level: string; frameId: string | null }): [string, string][] {
  const t = ui.cursor ? doc.tasks[ui.cursor] : undefined;
  if (!t) return [['↩', 'new task'], ['⌘↑', 'out'], ['⌘F', 'find']];
  const isFrame = ui.level === 'frame' && t.id === ui.frameId;
  const sibs = siblingsOf(doc, t.id);
  const out: [string, string][] = [['↩', 'new task'], ['⌘↩', t.status === 'open' ? 'done' : 'reopen']];
  if (sibs.indexOf(t.id) > 0) out.push(['Tab', 'indent']);
  if (t.parent) out.push(['⇧Tab', 'outdent']);
  if (t.children.length) out.push(['⌘.', 'fold']);
  if (!isFrame) out.push(['⌘↓', 'frame']);
  out.push(['⌘↑', 'out'], ['⇧↑↓', 'select'], ['⌘F', 'find']);
  return out;
}

const HINTS: Record<string, [string, string][]> = {
  outline: [
    ['↩', 'new task'],
    ['⌘↩', 'done'],
    ['Tab', 'indent'],
    ['⇧Tab', 'outdent'],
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

/** While the find bar is open. */
const FIND_HINTS: Record<'list' | 'all', [string, string][]> = {
  list: [
    ['↩', 'go to it'],
    ['↑↓', 'matches'],
    ['Esc', 'back'],
  ],
  all: [
    ['↩', 'go to it'],
    ['↑↓', 'matches'],
    ['Esc', 'back'],
  ],
};
const FIND_ACTIONS: Record<string, () => void> = {
  'first match': () => act.toEdge(false),
  'go to it': () => (useApp.getState().ui.findScope === 'all' ? act.findOpenHit() : act.findGo()),
  'every list': () => act.toggleFindScope(),
  'this list': () => act.toggleFindScope(),
  back: () => act.closeFind(),
};

/** Status-bar hints double as buttons for mouse users. */
const HINT_ACTIONS: Record<string, () => void> = {
  'new task': () => void runMenu('new_task'),
  done: () => void runMenu('done'),
  reopen: () => void runMenu('done'),
  indent: () => void runMenu('indent'),
  outdent: () => void runMenu('outdent'),
  fold: () => void runMenu('fold'),
  frame: () => act.zoomIn(),
  list: () => act.zoomIn(),
  out: () => act.zoomOut(),
  'every list': () => act.zoomOut(),
  find: () => act.openFind('list'),
  open: () => act.everyOpen(),
  back: () => act.everyBack(),
};

/** Shown when the quiet launch check found a newer version. */
function UpdatePill() {
  const version = useUpdate((s) => s.available);
  if (!version) return null;
  return (
    <button
      className="update-pill"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        act.toggleModal('update');
        void checkForUpdate();
      }}
    >
      Update to {version}
    </button>
  );
}

export function StatusBar({ hidden }: { hidden: boolean }) {
  const level = useApp((s) => s.ui.level);
  const cursor = useApp((s) => s.ui.cursor);
  const frameId = useApp((s) => s.ui.frameId);
  const finding = useApp((s) => (s.ui.findOpen && s.ui.level !== 'every' ? s.ui.findScope : null));
  const doc = useApp((s) => s.doc);
  const listId = useApp((s) => s.ui.listId);
  const st = useMemo(() => listStats(doc, listId), [doc, listId]);
  return (
    <footer className={`statusbar${hidden ? ' is-hidden' : ''}`} aria-hidden={hidden} inert={hidden}>
      <div className="hints">
        {(finding
          ? FIND_HINTS[finding]
          : level === 'list' || level === 'frame'
            ? taskHints(doc, { cursor, level, frameId })
            : HINTS[level]
        ).map(([k, label]) => {
          const run = (finding ? FIND_ACTIONS : HINT_ACTIONS)[label];
          return run ? (
            <button key={k + label} className="hint as-button" onMouseDown={(e) => e.preventDefault()} onClick={run}>
              <Kbd>{k}</Kbd>
              {label}
            </button>
          ) : (
            <span key={k + label} className="hint">
              <Kbd>{k}</Kbd>
              {label}
            </span>
          );
        })}
      </div>
      <span className="spacer" />
      <UpdatePill />
      <span className="totals">
        {st.open} open · {st.done} done
      </span>
      <button className="hint as-button" onMouseDown={(e) => e.preventDefault()} onClick={() => act.toggleModal('keys')}>
        <Kbd>⌘K</Kbd>all keys
      </button>
    </footer>
  );
}
