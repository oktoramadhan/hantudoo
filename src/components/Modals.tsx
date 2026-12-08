import { useEffect, useMemo, useState } from 'react';
import { dataLocation } from '../lib/platform';
import { exportList, importList } from '../keys';
import { confirmDelete } from '../menu';
import { act, type PaletteId, type Settings, useApp } from '../store';
import { Kbd } from './Chrome';

export const PALETTES: { id: PaletteId; name: string; light: string; dark: string; accent: string }[] = [
  { id: 'folio', name: 'Folio', light: '#f6f5f2', dark: '#18191c', accent: '#5b45d6' },
  { id: 'warm', name: 'Warm Paper', light: '#f7f1e6', dark: '#1d1914', accent: '#d9622b' },
  { id: 'ink', name: 'Fountain Ink', light: '#f3f5fa', dark: '#14161d', accent: '#3f5bd8' },
  { id: 'olive', name: 'Olive', light: '#f3f3ec', dark: '#191a14', accent: '#6d8a2c' },
  { id: 'graphite', name: 'Graphite', light: '#f8f8f8', dark: '#151515', accent: '#e0483e' },
];

function Modal({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && act.closeModal()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? 'is-on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="box" aria-hidden>
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path d="M3.5 8.3 6.5 11.2 12.5 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {label}
    </label>
  );
}

function PalettePick({ value, mode, onChange }: { value: PaletteId; mode: 'light' | 'dark'; onChange: (v: PaletteId) => void }) {
  return (
    <div className="palette-pick">
      {PALETTES.map((p) => (
        <button
          key={p.id}
          className={`swatch${p.id === value ? ' is-on' : ''}`}
          title={p.name}
          aria-label={p.name}
          onClick={() => onChange(p.id)}
          style={{ background: mode === 'light' ? p.light : p.dark }}
        >
          <span style={{ background: p.accent }} />
        </button>
      ))}
      <span className="palette-name">{PALETTES.find((p) => p.id === value)?.name}</span>
    </div>
  );
}

function SettingsModal() {
  const s = useApp((st) => st.settings);
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => act.setSetting(k, v);
  return (
    <Modal title="Settings">
      <div className="settings">
        <span>Appearance</span>
        <Segmented value={s.appearance} onChange={set('appearance')} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
        <span>Light palette</span>
        <PalettePick value={s.lightPalette} mode="light" onChange={set('lightPalette')} />
        <span>Dark palette</span>
        <PalettePick value={s.darkPalette} mode="dark" onChange={set('darkPalette')} />
        <span>Motion</span>
        <Segmented value={s.motion} onChange={set('motion')} options={[['off', 'Off'], ['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} />
        <span>Layout</span>
        <Segmented value={s.layout} onChange={set('layout')} options={[['zoom', 'Zoom'], ['tabs', 'Tabs']]} />
        <span>Density</span>
        <Segmented value={s.density} onChange={set('density')} options={[['normal', 'Normal'], ['compact', 'Compact']]} />
        <span>Distraction-free</span>
        <Toggle checked={s.keepCentered} onChange={set('keepCentered')} label="Keep current task centered" />
        <span>Power mode</span>
        <Toggle checked={s.powerMode} onChange={set('powerMode')} label="On" />
        <span>Shake</span>
        <Segmented value={s.shake} onChange={set('shake')} options={[['off', 'Off'], ['normal', 'Normal'], ['strong', 'Strong']]} />
        <span>Show</span>
        <div className="row-of">
          <Toggle checked={s.showSidebar} onChange={set('showSidebar')} label="Sidebar" />
          <Toggle checked={s.showStatus} onChange={set('showStatus')} label="Status bar" />
        </div>
        <span>Lists</span>
        <div className="row-of">
          <button className="btn" onClick={() => void importList()}>
            Import .todo
          </button>
          <button className="btn" onClick={() => void exportList()}>
            Export this list
          </button>
        </div>
      </div>
      <footer className="modal-foot">
        <button className="btn" onClick={() => act.toggleModal('about')}>
          About Hantudoo
        </button>
        <button className="btn" onClick={() => act.toggleModal('keys')}>
          All keys
        </button>
        <button className="btn primary" onClick={() => act.closeModal()}>
          Done
        </button>
      </footer>
    </Modal>
  );
}

type Group = [string, [string, string[]][]];
const KEYS_LEFT: Group[] = [
  ['Move around', [
    ['Row above, below', ['↑', '↓']],
    ['A screen up, down', ['PgUp', 'PgDn']],
    ['First, last row', ['⌘Home', '⌘End']],
    ['Skip deeper rows', ['⌥↑', '⌥↓']],
    ['Previous, next open task', ['⌥⌘↑', '⌥⌘↓']],
    ['Center the current task', ['⌘J']],
  ]],
  ['Select', [
    ['Select rows up, down', ['⇧↑', '⇧↓']],
    ['Task and its children', ['⇧⌘A']],
    ['Select every row', ['⌘A']],
    ['Drop selection or filter', ['Esc']],
  ]],
  ['Zoom', [
    ['A level nearer, further', ['⌘↓', '⌘↑']],
    ['Larger, smaller text', ['⇧⌘=', '⇧⌘-']],
    ['Back to list, actual size', ['⌘0']],
  ]],
  ['Lists', [
    ['Go to a list', ['⌘P']],
    ['Previous, next list', ['⌃⇧Tab', '⌃Tab']],
    ['New list', ['⌘N']],
    ['Import, export a list', ['⌘O', '⇧⌘E']],
  ]],
];
const KEYS_RIGHT: Group[] = [
  ['Add and finish tasks', [
    ['New task below', ['↩']],
    ['New task above', ['⇧↩']],
    ['New child task', ['⌃↩']],
    ['Done', ['⌘↩']],
    ['Canceled', ['⇧⌘↩']],
  ]],
  ['Arrange tasks', [
    ['Indent, outdent', ['Tab', '⇧Tab']],
    ['Move up, down', ['⇧⌘↑', '⇧⌘↓']],
    ['Fold or unfold', ['⌘.']],
    ['Duplicate', ['⌘D']],
    ['Delete tasks', ['⌘⌫']],
  ]],
  ['Copy and undo', [
    ['Copy, cut, paste', ['⌘C', '⌘X', '⌘V']],
    ['Undo, redo', ['⌘Z', '⇧⌘Z']],
  ]],
  ['Find and filter', [
    ['Find', ['⌘F']],
    ['Find in every list', ['⇧⌘F']],
    ['Show all, open tasks', ['⌘1', '⌘2']],
    ['Show done, canceled', ['⌘3', '⌘4']],
  ]],
  ['Window', [
    ['Show or hide the sidebar', ['⌘B']],
    ['Distraction-free mode', ['⇧⌘D']],
    ['Next layout', ['⇧⌘L']],
    ['Settings', ['⌘,']],
    ['Keyboard shortcuts', ['⌘K']],
  ]],
];

function KeyColumn({ groups }: { groups: Group[] }) {
  return (
    <div className="key-col">
      {groups.map(([title, rows]) => (
        <section key={title}>
          <h4>{title}</h4>
          {rows.map(([label, keys]) => (
            <div key={label} className="key-row">
              <span>{label}</span>
              <span className="keys">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function KeysModal() {
  return (
    <Modal title="Keyboard shortcuts" wide>
      <div className="keys-grid">
        <KeyColumn groups={KEYS_LEFT} />
        <KeyColumn groups={KEYS_RIGHT} />
      </div>
      <p className="modal-note">
        Tags are <code>#words</code>, links are <code>[text](url)</code> and open with ⌘-click.
      </p>
    </Modal>
  );
}

function PickerModal() {
  const doc = useApp((s) => s.doc);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const matches = useMemo(
    () => doc.listOrder.filter((id) => doc.lists[id].name.toLowerCase().includes(q.trim().toLowerCase())),
    [doc, q],
  );
  const pick = (id?: string) => {
    if (!id) return;
    act.closeModal();
    act.switchList(id);
  };
  return (
    <Modal title="Go to a list">
      <input
        className="picker-input"
        autoFocus
        value={q}
        placeholder="List name"
        onChange={(e) => {
          setQ(e.target.value);
          setI(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setI((v) => Math.min(matches.length - 1, v + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setI((v) => Math.max(0, v - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(matches[i]);
          }
        }}
      />
      <div className="picker-list">
        {matches.map((id, n) => (
          <button key={id} className={n === i ? 'is-on' : ''} onMouseEnter={() => setI(n)} onClick={() => pick(id)}>
            {doc.lists[id].name}
          </button>
        ))}
        {!matches.length && <p className="modal-note">No list by that name.</p>}
      </div>
    </Modal>
  );
}

const MAX_RESULTS = 60;

/** ⇧⌘F: search task text across every list; ↩ opens the list at that task. */
function FindAllModal() {
  const doc = useApp((s) => s.doc);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const out: { id: string; text: string; list: string; status: string }[] = [];
    const walk = (ids: string[], list: string) => {
      for (const id of ids) {
        if (out.length >= MAX_RESULTS) return;
        const t = doc.tasks[id];
        if (t.text.toLowerCase().includes(needle)) out.push({ id, text: t.text, list, status: t.status });
        walk(t.children, list);
      }
    };
    for (const listId of doc.listOrder) walk(doc.lists[listId].children, doc.lists[listId].name);
    return out;
  }, [doc, q]);
  const open = (id?: string) => {
    if (!id) return;
    act.closeModal();
    act.openAt(id);
  };
  useEffect(() => {
    document.querySelector('.find-all .is-on')?.scrollIntoView({ block: 'nearest' });
  }, [i]);
  return (
    <Modal title="Find in every list">
      <input
        className="picker-input"
        autoFocus
        value={q}
        placeholder="Task text"
        onChange={(e) => {
          setQ(e.target.value);
          setI(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setI((v) => Math.min(results.length - 1, v + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setI((v) => Math.max(0, v - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            open(results[i]?.id);
          }
        }}
      />
      <div className="picker-list find-all">
        {results.map((r, n) => (
          <button key={r.id} className={`${n === i ? 'is-on' : ''} st-${r.status}`} onMouseEnter={() => setI(n)} onClick={() => open(r.id)}>
            <span className="find-text">{r.text || 'Untitled task'}</span>
            <span className="find-list">{r.list}</span>
          </button>
        ))}
        {q.trim() && !results.length && <p className="modal-note">No task matches.</p>}
        {results.length === MAX_RESULTS && <p className="modal-note">Showing the first {MAX_RESULTS}. Type more to narrow it.</p>}
      </div>
    </Modal>
  );
}

/** The window that names a new list, or renames one. */
function ListNameModal() {
  const renaming = useApp((s) => s.ui.renaming);
  const current = useApp((s) => (s.ui.renaming ? (s.doc.lists[s.ui.renaming]?.name ?? '') : ''));
  const [name, setName] = useState(current);
  const ok = name.trim().length > 0;
  const submit = () => {
    if (!ok) return;
    if (renaming) act.renameList(renaming, name);
    else act.createList(name);
  };
  return (
    <Modal title={renaming ? 'Rename list' : 'New list'}>
      <input
        className="name-input"
        autoFocus
        value={name}
        placeholder="Name"
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
      />
      <footer className="modal-foot">
        <button className="btn" onClick={() => act.closeModal()}>
          Cancel
        </button>
        <button className="btn primary" disabled={!ok} onClick={submit}>
          {renaming ? 'Rename' : 'Create'}
        </button>
      </footer>
    </Modal>
  );
}

/** Right-click menu for a list: rename, export, delete. */
export function ListMenu() {
  const menu = useApp((s) => s.ui.listMenu);
  const name = useApp((s) => (s.ui.listMenu ? (s.doc.lists[s.ui.listMenu.id]?.name ?? '') : ''));
  if (!menu) return null;
  const run = (fn: () => void) => () => {
    act.closeListMenu();
    fn();
  };
  // Keep the menu inside the window.
  const x = Math.min(menu.x, window.innerWidth - 240);
  const y = Math.min(menu.y, window.innerHeight - 150);
  return (
    <div
      className="menu-layer"
      onMouseDown={(e) => e.target === e.currentTarget && act.closeListMenu()}
      onContextMenu={(e) => {
        e.preventDefault();
        act.closeListMenu();
      }}
    >
      <div className="context-menu" role="menu" style={{ left: x, top: y }}>
        <button role="menuitem" onClick={run(() => act.startRename(menu.id))}>
          Rename list…
        </button>
        <button role="menuitem" onClick={run(() => void exportList(menu.id))}>
          Export list…
        </button>
        <hr />
        <button
          role="menuitem"
          onClick={run(async () => {
            if (await confirmDelete(name)) act.deleteList(menu.id);
          })}
        >
          Delete list
        </button>
      </div>
    </div>
  );
}

function AboutModal() {
  const [where, setWhere] = useState('');
  useEffect(() => void dataLocation().then(setWhere), []);
  return (
    <Modal title="Hantudoo">
      <p className="about">
        A keyboard-first outliner for tasks. Every list lives in one SQLite database on your machine, written as you work and backed up daily. No
        account.
      </p>
      <p className="about dim">
        Stored at <code>{where}</code>
      </p>
      <p className="about dim">Lists export to .todo files, and import back.</p>
      <footer className="modal-foot">
        <button className="btn primary" onClick={() => act.closeModal()}>
          Done
        </button>
      </footer>
    </Modal>
  );
}

export function Modals() {
  const modal = useApp((s) => s.ui.modal);
  if (modal === 'settings') return <SettingsModal />;
  if (modal === 'keys') return <KeysModal />;
  if (modal === 'picker') return <PickerModal />;
  if (modal === 'about') return <AboutModal />;
  if (modal === 'findAll') return <FindAllModal />;
  if (modal === 'listName') return <ListNameModal />;
  return null;
}
