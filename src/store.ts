import { produce, type Draft } from 'immer';
import { create } from 'zustand';
import {
  ancestors,
  cloneSubtree,
  createList,
  createTask,
  descendants,
  detach,
  indent,
  moveDown,
  moveUp,
  outdent,
  place,
  removeTask,
  rootsOf,
  siblingsOf,
} from './model/doc';
import { buildRows, mapRows, navRows, type Query, type Row } from './model/rows';
import { addListFrom, seedDoc, WELCOME, WELCOME_NAME } from './model/seed';
import { insertNodes, parseTodo, serializeItems, serializeTodo, toNodes } from './model/todo';
import type { Doc, Filter, Level, Status } from './model/types';
import { loadDoc, saveDoc } from './lib/platform';

export const END = 1_000_000_000;
/** List text size limits (1 = 100%). */
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 1.6;

export type Modal = null | 'settings' | 'keys' | 'about' | 'findAll' | 'listName' | 'update';
export type PaletteId = 'folio' | 'warm' | 'ink' | 'olive' | 'graphite';

export interface Settings {
  appearance: 'system' | 'light' | 'dark';
  lightPalette: PaletteId;
  darkPalette: PaletteId;
  motion: 'off' | 'slow' | 'normal' | 'fast';
  layout: 'zoom' | 'tabs';
  density: 'normal' | 'compact';
  keepCentered: boolean;
  powerMode: boolean;
  shake: 'off' | 'normal' | 'strong';
  showSidebar: boolean;
  showStatus: boolean;
  showScrollbar: boolean;
  fontScale: number;
}

export const defaultSettings: Settings = {
  appearance: 'system',
  lightPalette: 'folio',
  darkPalette: 'folio',
  motion: 'normal',
  layout: 'zoom',
  density: 'normal',
  keepCentered: true,
  powerMode: false,
  shake: 'normal',
  showSidebar: true,
  showStatus: true,
  showScrollbar: true,
  fontScale: 1,
};

export interface UI {
  listId: string;
  cursor: string | null;
  /** Where to put the caret the next time the cursor row takes focus. */
  caret: number;
  /** Bumped whenever the app (not a click) moves focus, so the row re-focuses. */
  focusTick: number;
  anchor: string | null;
  head: string | null;
  level: Level;
  frameId: string | null;
  zoomDir: 'in' | 'out';
  filter: Filter;
  tag: string | null;
  findOpen: boolean;
  find: string;
  /** Find in the current list (filters its rows) or in every list (a result list). */
  findScope: 'list' | 'all';
  /** Highlighted result while finding in every list. */
  findPick: number;
  distraction: boolean;
  modal: Modal;
  /** The every-list map. `picker` is Go to List (⌘P): full window, back to where you were. */
  every: { list: number; task: number; query: string; from: Level; picker: boolean; mem?: Record<string, number> };
  /** The list the name window renames; null while it creates a new list. */
  renaming: string | null;
  /** The right-click menu for a list, at a point in the window. */
  listMenu: { id: string; x: number; y: number } | null;
  /** The right-click menu for a task row. */
  taskMenu: { id: string; x: number; y: number } | null;
  lastCursor: Record<string, string>;
}

interface Snap {
  doc: Doc;
  listId: string;
  cursor: string | null;
  level: Level;
  frameId: string | null;
}

interface AppState {
  loaded: boolean;
  doc: Doc;
  ui: UI;
  settings: Settings;
  past: Snap[];
  future: Snap[];
  co: { key: string; at: number } | null;
}

const initialUI: UI = {
  listId: '',
  cursor: null,
  caret: END,
  focusTick: 0,
  anchor: null,
  head: null,
  level: 'list',
  frameId: null,
  zoomDir: 'in',
  filter: 'all',
  tag: null,
  findOpen: false,
  find: '',
  findScope: 'list',
  findPick: 0,
  distraction: false,
  modal: null,
  every: { list: 0, task: 0, query: '', from: 'outline', picker: false },
  renaming: null,
  listMenu: null,
  taskMenu: null,
  lastCursor: {},
};

export const useApp = create<AppState>(() => ({
  loaded: false,
  doc: { lists: {}, listOrder: [], tasks: {} },
  ui: initialUI,
  settings: defaultSettings,
  past: [],
  future: [],
  co: null,
}));

const get = useApp.getState;
const set = useApp.setState;

// ───────────────────────── derived ─────────────────────────

export const queryOf = (ui: UI): Query => ({
  status: ui.filter,
  tag: ui.tag,
  find: ui.findOpen && ui.findScope === 'list' ? ui.find : '',
});

export interface FindHit {
  id: string;
  text: string;
  list: string;
  listId: string;
  status: string;
  /** Levels below the top of its list. */
  depth: number;
}
const MAX_HITS = 200;

/** Tasks in every list whose text contains `query`, in list order. */
export function findEverywhere(doc: Doc, query: string): FindHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const out: FindHit[] = [];
  const walk = (ids: string[], listId: string, depth: number) => {
    for (const id of ids) {
      if (out.length >= MAX_HITS) return;
      const t = doc.tasks[id];
      if (!t) continue;
      if (t.text.toLowerCase().includes(needle))
        out.push({ id, text: t.text, list: doc.lists[listId].name, listId, status: t.status, depth });
      walk(t.children, listId, depth + 1);
    }
  };
  // The list you're in comes first, then the rest in sidebar order.
  const cur = get().ui.listId;
  const order = [cur, ...doc.listOrder.filter((id) => id !== cur)].filter((id) => doc.lists[id]);
  for (const listId of order) walk(doc.lists[listId].children, listId, 0);
  return out;
}

export function rowsOf(doc: Doc, ui: UI): Row[] {
  return buildRows(doc, ui.listId, ui.level, ui.frameId, queryOf(ui), ui.level === 'outline' ? ui.cursor : null);
}

function navIds(doc: Doc, ui: UI): string[] {
  const rows = rowsOf(doc, ui);
  // In the outline every task can take the cursor, strips too: the one you land on
  // opens into a full row (Todool does the same).
  if (ui.level === 'outline') return rows.filter((r) => r.kind !== 'trail').map((r) => r.id);
  return navRows(rows).map((r) => r.id);
}

/**
 * ↑↓ past either end of a framed task moves the frame, like Todool: down to the
 * next task beside it (or beside its parent), up to the one before it, landing on
 * that task's last row. Returns false when there's nowhere to go.
 */
function stepFrame(doc: Doc, ui: UI, dir: 1 | -1): boolean {
  if (ui.level !== 'frame' || !ui.frameId || !doc.tasks[ui.frameId]) return false;
  if (dir === 1) {
    for (let t: string | null = ui.frameId; t && doc.tasks[t]; t = doc.tasks[t].parent) {
      const sib = siblingsOf(doc, t);
      const next = sib[sib.indexOf(t) + 1];
      if (next) {
        ui.frameId = next;
        ui.zoomDir = 'in';
        focus(ui, next, 0);
        return true;
      }
    }
    return false;
  }
  const sib = siblingsOf(doc, ui.frameId);
  const prev = sib[sib.indexOf(ui.frameId) - 1];
  const parent = doc.tasks[ui.frameId].parent;
  if (prev) {
    ui.frameId = prev;
    ui.zoomDir = 'out';
    const nav = navIds(doc, ui);
    focus(ui, nav[nav.length - 1] ?? prev, END);
    return true;
  }
  if (parent) {
    ui.frameId = parent;
    ui.zoomDir = 'out';
    focus(ui, parent, END);
    return true;
  }
  return false;
}

export function selectedIds(doc = get().doc, ui = get().ui): string[] {
  const { anchor, head } = ui;
  if (!anchor || !head) return [];
  const nav = navIds(doc, ui);
  const a = nav.indexOf(anchor);
  const b = nav.indexOf(head);
  if (a < 0 || b < 0) return [];
  return nav.slice(Math.min(a, b), Math.max(a, b) + 1);
}

function targets(doc: Doc, ui: UI): string[] {
  const sel = selectedIds(doc, ui);
  if (sel.length) return sel;
  return ui.cursor && doc.tasks[ui.cursor] ? [ui.cursor] : [];
}

export function everyLists(doc: Doc, query: string): string[] {
  const q = query.trim().toLowerCase();
  return doc.listOrder.filter((id) => !q || doc.lists[id].name.toLowerCase().includes(q));
}

// ───────────────────────── core mutation ─────────────────────────

type Recipe = (d: Draft<Doc>, ui: UI) => void;

function snap(s: AppState): Snap {
  return { doc: s.doc, listId: s.ui.listId, cursor: s.ui.cursor, level: s.ui.level, frameId: s.ui.frameId };
}

/** Applies a change to the document and UI together, recording undo history. */
function commit(recipe: Recipe, coalesce?: string) {
  const s = get();
  const ui: UI = { ...s.ui };
  const doc = produce(s.doc, (d) => recipe(d, ui));
  fixUp(doc, ui);
  if (doc === s.doc) {
    set({ ui });
    return;
  }
  const now = Date.now();
  const merge = !!coalesce && s.co?.key === coalesce && now - s.co.at < 1500;
  set({
    doc,
    ui,
    past: merge ? s.past : [...s.past.slice(-299), snap(s)],
    future: [],
    co: coalesce ? { key: coalesce, at: now } : null,
  });
}

function setUI(fn: (ui: UI, doc: Doc) => void) {
  const s = get();
  const ui: UI = { ...s.ui };
  fn(ui, s.doc);
  fixUp(s.doc, ui);
  set({ ui, co: null });
}

function focus(ui: UI, id: string | null, caret = END) {
  ui.cursor = id;
  ui.caret = caret;
  ui.focusTick++;
}

/** Keeps the UI pointing at things that still exist and can be seen. */
function fixUp(doc: Doc, ui: UI) {
  if (!doc.lists[ui.listId]) ui.listId = doc.listOrder[0] ?? '';
  if (ui.level === 'frame' && (!ui.frameId || !doc.tasks[ui.frameId] || doc.tasks[ui.frameId].list !== ui.listId)) {
    ui.level = 'list';
    ui.frameId = null;
  }
  if (ui.level === 'every') return;
  const nav = navIds(doc, ui);
  if (!ui.cursor || !nav.includes(ui.cursor)) {
    // Prefer the nearest visible ancestor of a cursor that got hidden.
    const alt = ui.cursor && doc.tasks[ui.cursor] ? ancestors(doc, ui.cursor).find((a) => nav.includes(a)) : undefined;
    const next = alt ?? nav[0] ?? null;
    if (next !== ui.cursor) {
      // While you're typing in the find bar, the cursor follows the matches but
      // must not pull the keyboard into a task (your next letters would land there).
      if (ui.findOpen) ui.cursor = next;
      else focus(ui, next, ui.caret);
    }
  }
  if (ui.anchor && !nav.includes(ui.anchor)) ui.anchor = ui.head = null;
  if (ui.head && !nav.includes(ui.head)) ui.anchor = ui.head = null;
  if (ui.cursor) ui.lastCursor = { ...ui.lastCursor, [ui.listId]: ui.cursor };
}

// ───────────────────────── persistence ─────────────────────────

const SETTINGS_KEY = 'hantudoo.settings';
const UI_KEY = 'hantudoo.ui';

function readJSON<T>(key: string): Partial<T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}');
  } catch {
    return {};
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;

export async function init() {
  if (started) return;
  started = true;
  const stored = await loadDoc();
  const doc = stored ?? seedDoc();
  if (!stored) void saveDoc(doc);
  const settings = { ...defaultSettings, ...readJSON<Settings>(SETTINGS_KEY) };
  const saved = readJSON<{ listId: string; lastCursor: Record<string, string> }>(UI_KEY);
  const ui: UI = { ...initialUI, lastCursor: saved.lastCursor ?? {} };
  ui.listId = saved.listId && doc.lists[saved.listId] ? saved.listId : doc.listOrder[0];
  ui.cursor = ui.lastCursor[ui.listId] ?? null;
  fixUp(doc, ui);
  ui.focusTick++;
  set({ doc, ui, settings, loaded: true });

  useApp.subscribe((s, prev) => {
    if (s.doc !== prev.doc) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => saveDoc(get().doc), 300);
    }
    if (s.ui.listId !== prev.ui.listId || s.ui.lastCursor !== prev.ui.lastCursor) {
      localStorage.setItem(UI_KEY, JSON.stringify({ listId: s.ui.listId, lastCursor: s.ui.lastCursor }));
    }
  });
  window.addEventListener('beforeunload', () => {
    clearTimeout(saveTimer);
    void saveDoc(get().doc);
  });
}

// ───────────────────────── actions ─────────────────────────

export const act = {
  // settings & chrome
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    const settings = { ...get().settings, [key]: value };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    set({ settings });
  },
  bumpScale(dir: 1 | -1) {
    const s = get().settings.fontScale;
    act.setSetting('fontScale', Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, s + dir * 0.1)) * 10) / 10);
  },
  cycleLayout() {
    act.setSetting('layout', get().settings.layout === 'zoom' ? 'tabs' : 'zoom');
  },
  toggleModal(m: Exclude<Modal, null>) {
    setUI((ui) => {
      ui.modal = ui.modal === m ? null : m;
      if (!ui.modal) ui.focusTick++;
    });
  },
  closeModal() {
    setUI((ui) => {
      ui.modal = null;
      ui.focusTick++;
    });
  },
  toggleDistraction() {
    setUI((ui) => {
      ui.distraction = !ui.distraction;
      ui.focusTick++;
    });
  },

  // cursor & selection
  focusFromClick(id: string) {
    const s = get();
    if (s.ui.cursor === id && !s.ui.anchor) return;
    set({ ui: { ...s.ui, cursor: id, anchor: null, head: null, lastCursor: { ...s.ui.lastCursor, [s.ui.listId]: id } }, co: null });
  },
  refocus() {
    setUI((ui) => focus(ui, ui.cursor, ui.caret));
  },
  moveBy(delta: number, extend: boolean, caret: number) {
    setUI((ui, doc) => {
      const nav = navIds(doc, ui);
      if (!nav.length) return;
      const i = ui.cursor ? nav.indexOf(ui.cursor) : -1;
      if (!extend && i >= 0 && (i + delta < 0 || i + delta >= nav.length) && stepFrame(doc, ui, delta > 0 ? 1 : -1)) {
        ui.anchor = ui.head = null;
        return;
      }
      const j = Math.max(0, Math.min(nav.length - 1, i + delta));
      if (extend) {
        ui.anchor = ui.anchor ?? ui.cursor;
        ui.head = nav[j];
      } else ui.anchor = ui.head = null;
      focus(ui, nav[j], caret);
    });
  },
  toEdge(last: boolean) {
    setUI((ui, doc) => {
      const nav = navIds(doc, ui);
      ui.anchor = ui.head = null;
      focus(ui, last ? nav[nav.length - 1] : nav[0], last ? END : 0);
    });
  },
  /** ⌥↑↓: next row at the same depth or shallower. */
  skipDeeper(dir: 1 | -1, caret: number) {
    setUI((ui, doc) => {
      const rows = navRows(rowsOf(doc, ui));
      const i = rows.findIndex((r) => r.id === ui.cursor);
      if (i < 0) return;
      const d = rows[i].depth;
      for (let j = i + dir; j >= 0 && j < rows.length; j += dir) {
        if (rows[j].depth <= d) {
          ui.anchor = ui.head = null;
          focus(ui, rows[j].id, caret);
          return;
        }
      }
    });
  },
  nextOpen(dir: 1 | -1) {
    setUI((ui, doc) => {
      const nav = navIds(doc, ui);
      const i = nav.indexOf(ui.cursor ?? '');
      for (let j = i + dir; j >= 0 && j < nav.length; j += dir) {
        if (doc.tasks[nav[j]].status === 'open') {
          ui.anchor = ui.head = null;
          focus(ui, nav[j], END);
          return;
        }
      }
    });
  },
  selectAll() {
    setUI((ui, doc) => {
      const nav = navIds(doc, ui);
      if (!nav.length) return;
      ui.anchor = nav[0];
      ui.head = nav[nav.length - 1];
    });
  },
  selectBranch() {
    setUI((ui, doc) => {
      if (!ui.cursor) return;
      const nav = navIds(doc, ui);
      const inside = new Set(descendants(doc, ui.cursor));
      let last = ui.cursor;
      for (const id of nav) if (inside.has(id)) last = id;
      ui.anchor = ui.cursor;
      ui.head = last;
    });
  },
  escape() {
    setUI((ui) => {
      if (ui.anchor) ui.anchor = ui.head = null;
      else if (ui.findOpen) {
        ui.findOpen = false;
        ui.find = '';
      } else if (ui.tag || ui.filter !== 'all') {
        ui.tag = null;
        ui.filter = 'all';
      } else if (ui.distraction) ui.distraction = false;
      ui.focusTick++;
    });
  },

  // editing
  setText(id: string, text: string) {
    commit((d, ui) => {
      if (!d.tasks[id]) return;
      d.tasks[id].text = text.replace(/\r?\n/g, ' ');
      ui.anchor = ui.head = null;
    }, `text:${id}`);
  },
  /** ↩: splits the row at the caret; a caret at the very start opens a row above. */
  newBelow(id: string, caret: number) {
    commit((d, ui) => {
      const t = d.tasks[id];
      if (!t) return;
      ui.anchor = ui.head = null;
      if (caret === 0 && t.text.length > 0) {
        const n = createTask(d, t.list, t.parent);
        place(d, n.id, t.parent, t.list, siblingsOf(d, id).indexOf(id));
        focus(ui, id, 0);
        return;
      }
      const after = t.text.slice(caret);
      t.text = t.text.slice(0, caret);
      const n = createTask(d, t.list, null, after);
      const asChild =
        (ui.level === 'frame' && ui.frameId === id) ||
        (ui.level !== 'outline' && t.children.length > 0 && !t.folded);
      if (asChild) place(d, n.id, id, t.list, 0);
      else place(d, n.id, t.parent, t.list, siblingsOf(d, id).indexOf(id) + 1);
      focus(ui, n.id, 0);
    });
  },
  newAbove(id: string) {
    commit((d, ui) => {
      const t = d.tasks[id];
      if (!t || (ui.level === 'frame' && ui.frameId === id)) return;
      const n = createTask(d, t.list, t.parent);
      place(d, n.id, t.parent, t.list, siblingsOf(d, id).indexOf(id));
      ui.anchor = ui.head = null;
      focus(ui, n.id, 0);
    });
  },
  newChild(id: string) {
    commit((d, ui) => {
      const t = d.tasks[id];
      if (!t) return;
      t.folded = false;
      const n = createTask(d, t.list, id);
      place(d, n.id, id, t.list, t.children.length);
      if (ui.level === 'outline') ui.level = 'list';
      ui.anchor = ui.head = null;
      focus(ui, n.id, 0);
    });
  },
  /** Double-click below the list: a new task at the end (of the framed task, when framed). */
  appendTask() {
    commit((d, ui) => {
      const list = d.lists[ui.listId];
      if (!list) return;
      const parent = ui.level === 'frame' && ui.frameId && d.tasks[ui.frameId] ? ui.frameId : null;
      const arr = parent ? d.tasks[parent].children : list.children;
      const last = arr[arr.length - 1];
      // Reuse a trailing empty task instead of stacking blanks.
      if (last && !d.tasks[last].text && !d.tasks[last].children.length) {
        focus(ui, last, 0);
        return;
      }
      const n = createTask(d, list.id, parent);
      place(d, n.id, parent, list.id, arr.length);
      if (parent) d.tasks[parent].folded = false;
      ui.filter = 'all';
      ui.tag = null;
      ui.anchor = ui.head = null;
      focus(ui, n.id, 0);
    });
  },
  /** First task of an empty list (or after the find bar). */
  enterEmpty() {
    commit((d, ui) => {
      const list = d.lists[ui.listId];
      if (!list) return;
      if (list.children.length && ui.cursor) {
        focus(ui, ui.cursor, END);
        return;
      }
      const n = createTask(d, list.id, null);
      place(d, n.id, null, list.id, list.children.length);
      ui.filter = 'all';
      ui.tag = null;
      focus(ui, n.id, 0);
    });
  },
  /** Returns the ids that just became done, so the caller can celebrate them. */
  toggleStatus(status: Exclude<Status, 'open'>, ids?: string[]): string[] {
    const s = get();
    const list = ids ?? targets(s.doc, s.ui);
    if (!list.length) return [];
    const allSet = list.every((id) => s.doc.tasks[id]?.status === status);
    const next: Status = allSet ? 'open' : status;
    const became = list.filter((id) => s.doc.tasks[id]?.status !== next && next === 'done');
    commit((d) => {
      for (const id of list) if (d.tasks[id]) d.tasks[id].status = next;
    });
    return became;
  },
  indentSel(caret: number) {
    commit((d, ui) => {
      for (const id of rootsOf(d, targets(d, ui))) {
        if (ui.level === 'frame' && id === ui.frameId) continue;
        indent(d, id);
      }
      if (ui.level === 'outline') ui.level = 'list';
      focus(ui, ui.cursor, caret);
    });
  },
  outdentSel(caret: number) {
    commit((d, ui) => {
      for (const id of rootsOf(d, targets(d, ui)).reverse()) {
        const t = d.tasks[id];
        if (ui.level === 'frame' && (id === ui.frameId || t.parent === ui.frameId)) continue;
        outdent(d, id);
      }
      focus(ui, ui.cursor, caret);
    });
  },
  moveSel(dir: 1 | -1, caret: number) {
    commit((d, ui) => {
      let roots = rootsOf(d, targets(d, ui));
      if (dir === 1) roots = roots.reverse();
      const boundary = ui.level === 'frame' ? ui.frameId : null;
      for (const id of roots) {
        if (id === boundary) continue;
        const ok = dir === -1 ? moveUp(d, id, boundary) : moveDown(d, id, boundary);
        if (!ok) break;
      }
      focus(ui, ui.cursor, caret);
    });
  },
  toggleFold(id?: string) {
    commit((d, ui) => {
      const target = id ?? ui.cursor;
      if (!target || !d.tasks[target]) return;
      const t = d.tasks[target];
      if (t.children.length) t.folded = !t.folded;
      else if (t.parent && !(ui.level === 'frame' && t.id === ui.frameId)) {
        d.tasks[t.parent].folded = true;
        focus(ui, t.parent, END);
      }
    });
  },
  duplicate() {
    commit((d, ui) => {
      let first: string | null = null;
      for (const id of rootsOf(d, targets(d, ui))) {
        const t = d.tasks[id];
        const copy = cloneSubtree(d, id, t.parent, t.list);
        place(d, copy, t.parent, t.list, siblingsOf(d, id).indexOf(id) + 1);
        first ??= copy;
      }
      ui.anchor = ui.head = null;
      if (first) focus(ui, first, END);
    });
  },
  deleteRows() {
    commit((d, ui) => {
      const ids = rootsOf(d, targets(d, ui));
      if (!ids.length) return;
      const nav = navIds(d, ui);
      const gone = new Set(ids.flatMap((id) => [id, ...descendants(d, id)]));
      const firstIdx = nav.indexOf(ids[0]);
      const before = nav.slice(0, Math.max(0, firstIdx)).reverse().find((id) => !gone.has(id));
      const after = nav.slice(firstIdx + 1).find((id) => !gone.has(id));
      if (ui.frameId && gone.has(ui.frameId)) {
        ui.level = 'list';
        ui.frameId = null;
      }
      for (const id of ids) removeTask(d, id);
      ui.anchor = ui.head = null;
      focus(ui, before ?? after ?? null, END);
    });
  },
  /** ⌫ at the start of a row: delete an empty row, or join it to the row above. */
  backspaceAtStart(id: string): boolean {
    const s = get();
    const t = s.doc.tasks[id];
    if (!t || t.children.length) return false;
    if (s.ui.level === 'frame' && id === s.ui.frameId) return false;
    const nav = navIds(s.doc, s.ui);
    const prev = nav[nav.indexOf(id) - 1];
    if (!t.text) {
      commit((d, ui) => {
        removeTask(d, id);
        focus(ui, prev ?? nav[1] ?? null, END);
      });
      return true;
    }
    if (!prev) return false;
    commit((d, ui) => {
      const p = d.tasks[prev];
      const at = p.text.length;
      p.text += t.text;
      removeTask(d, id);
      focus(ui, prev, at);
    });
    return true;
  },

  // zoom
  zoomIn() {
    if (get().ui.level === 'every') return act.everyOpen('outline');
    setUI((ui, doc) => {
      ui.zoomDir = 'in';
      ui.anchor = ui.head = null;
      if (ui.level === 'outline') {
        ui.level = 'list';
      } else if (ui.cursor && doc.tasks[ui.cursor]) {
        const t = doc.tasks[ui.cursor];
        if (ui.level === 'frame' && ui.cursor === ui.frameId) return;
        // Like Todool: the task you're on becomes the page, children or not.
        const target = t.id;
        ui.level = 'frame';
        ui.frameId = target;
      }
      focus(ui, ui.cursor, ui.caret);
    });
    unfoldFrame();
  },
  zoomOut() {
    setUI((ui, doc) => {
      ui.zoomDir = 'out';
      ui.anchor = ui.head = null;
      if (ui.level === 'frame' && ui.frameId) {
        const parent = doc.tasks[ui.frameId]?.parent;
        if (parent) ui.frameId = parent;
        else {
          ui.level = 'list';
          ui.frameId = null;
        }
      } else if (ui.level === 'list') {
        // The task you were on stays a readable row among the strips.
        ui.level = 'outline';
      } else if (ui.level === 'outline') {
        const lists = everyLists(doc, '');
        // Land on the task you were on, like Todool.
        const task = Math.max(0, mapRows(doc, ui.listId).findIndex((r) => r.id === ui.cursor));
        ui.every = { list: Math.max(0, lists.indexOf(ui.listId)), task, query: '', from: 'outline', picker: false };
        ui.level = 'every';
        return;
      } else return;
      focus(ui, ui.cursor, ui.caret);
    });
  },
  resetZoom() {
    setUI((ui) => {
      ui.zoomDir = 'out';
      ui.level = 'list';
      ui.frameId = null;
      focus(ui, ui.cursor, ui.caret);
    });
    act.setSetting('fontScale', 1);
  },
  openAt(id: string) {
    const t = get().doc.tasks[id];
    if (t) goTo(t.list, id);
  },
  center() {
    const el = document.querySelector('.row.is-cursor');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },

  // every list
  everyMove(dx: number, dy: number) {
    setUI((ui, doc) => {
      const lists = everyLists(doc, ui.every.query);
      if (!lists.length) return;
      const list = Math.max(0, Math.min(lists.length - 1, ui.every.list + dx));
      const rows = mapRows(doc, lists[list]);
      const count = rows.length;
      if (!dx) {
        const task = Math.max(0, Math.min(count - 1, ui.every.task + dy));
        ui.every = { ...ui.every, task };
        if (rows[task]) ui.cursor = rows[task].id;
        return;
      }
      if (list === ui.every.list) return;
      // Each list keeps its own place: back where you left it, or on its last cursor.
      const mem = { ...(ui.every.mem ?? {}), [lists[ui.every.list]]: ui.every.task };
      const last = ui.lastCursor[lists[list]];
      const remembered = mem[lists[list]] ?? rows.findIndex((r) => r.id === last);
      const task = Math.max(0, Math.min(count - 1, remembered));
      ui.every = { ...ui.every, list, task, mem };
      // Like Todool, the list you move to becomes the current one right away
      // (window title, sidebar), with the cursor on the chosen task.
      if (ui.listId !== lists[list]) {
        ui.listId = lists[list];
        ui.filter = 'all';
        ui.tag = null;
        ui.findOpen = false;
        ui.find = '';
        if (ui.level === 'every' && ui.every.from === 'frame') ui.every = { ...ui.every, from: 'list' };
      }
      ui.cursor = rows[task]?.id ?? null;
    });
  },
  everyQuery(query: string) {
    setUI((ui, doc) => {
      // Typing jumps to the first match; clearing the search goes back to your current list.
      const list = query.trim() ? 0 : Math.max(0, everyLists(doc, '').indexOf(ui.listId));
      ui.every = { ...ui.every, query, list, task: 0 };
    });
  },
  everyPick(listIdx: number, taskIdx: number) {
    setUI((ui) => {
      ui.every = { ...ui.every, list: listIdx, task: taskIdx };
    });
  },
  /** ↩ opens the chosen list; ⌘↓ steps one level in, to its outline (like Todool). */
  everyOpen(level: 'list' | 'outline' = 'list') {
    const { doc, ui } = get();
    const listId = everyLists(doc, ui.every.query)[ui.every.list];
    if (!listId) return;
    const id = mapRows(doc, listId)[ui.every.task]?.id ?? ui.lastCursor[listId] ?? null;
    goTo(listId, id, level);
  },
  /** ⌘P: the list map over the whole window, on the current list and task. */
  goToList() {
    const { ui } = get();
    if (ui.level === 'every') return act.everyBack();
    setUI((u, doc) => {
      const lists = everyLists(doc, '');
      const list = Math.max(0, lists.indexOf(u.listId));
      const task = Math.max(0, mapRows(doc, u.listId).findIndex((r) => r.id === u.cursor));
      u.every = { list, task, query: '', from: u.level, picker: true };
      u.level = 'every';
      u.anchor = u.head = null;
      u.zoomDir = 'out';
    });
  },
  everyBack() {
    setUI((ui) => {
      ui.zoomDir = 'in';
      ui.level = ui.every.from === 'every' ? 'outline' : ui.every.from;
      focus(ui, ui.cursor, ui.caret);
    });
  },

  // filters & find
  setFilter(f: Filter) {
    setUI((ui) => {
      ui.filter = f;
      ui.anchor = ui.head = null;
      if (ui.level === 'every') ui.level = 'list';
      ui.focusTick++;
    });
  },
  setTag(tag: string | null) {
    setUI((ui) => {
      ui.tag = ui.tag === tag ? null : tag;
      ui.anchor = ui.head = null;
      if (ui.level === 'every') ui.level = 'list';
      ui.focusTick++;
    });
  },
  /** ⌘F / ⇧⌘F: open the find bar; pressing the same shortcut again closes it. */
  openFind(scope: 'list' | 'all' = 'list') {
    const ui0 = get().ui;
    if (ui0.findOpen && ui0.findScope === scope && ui0.level !== 'every') return act.closeFind();
    setUI((ui) => {
      if (ui.level === 'every') ui.level = 'list';
      ui.findOpen = true;
      ui.findScope = scope;
      ui.findPick = 0;
      if (ui.modal === 'findAll') ui.modal = null;
    });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-role="find"]')?.select());
  },
  toggleFindScope() {
    setUI((ui) => {
      ui.findScope = ui.findScope === 'list' ? 'all' : 'list';
      ui.findPick = 0;
    });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-role="find"]')?.focus());
  },
  setFind(find: string) {
    setUI((ui) => {
      ui.find = find;
      ui.findPick = 0;
    });
  },
  /**
   * ↑↓ while finding in this list: the cursor steps through the matches, but the
   * keyboard stays in the find bar so you can keep typing.
   */
  findStep(dir: 1 | -1) {
    setUI((ui, doc) => {
      const nav = navIds(doc, ui);
      if (!nav.length) return;
      const i = ui.cursor ? nav.indexOf(ui.cursor) : -1;
      ui.cursor = nav[i < 0 ? 0 : Math.max(0, Math.min(nav.length - 1, i + dir))];
      ui.anchor = ui.head = null;
    });
    requestAnimationFrame(() =>
      document.querySelector('.outline .row.is-cursor')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  },
  /** ↩ in this-list find: close the bar and carry on typing in the chosen match. */
  findGo() {
    act.closeFind();
  },
  findMove(dir: number) {
    setUI((ui, doc) => {
      const n = findEverywhere(doc, ui.find).length;
      ui.findPick = n ? Math.max(0, Math.min(n - 1, ui.findPick + dir)) : 0;
    });
  },
  setFindPick(i: number) {
    setUI((ui) => {
      ui.findPick = i;
    });
  },
  /** Every-list find: go to the highlighted (or given) result and close the bar. */
  findOpenHit(id?: string) {
    const { doc, ui } = get();
    const hit = id ?? findEverywhere(doc, ui.find)[ui.findPick]?.id;
    if (!hit) return;
    act.closeFind();
    act.openAt(hit);
  },
  closeFind() {
    setUI((ui) => {
      ui.findOpen = false;
      ui.find = '';
      ui.findPick = 0;
      ui.focusTick++;
    });
  },

  // lists
  switchList(id: string) {
    setUI((ui, doc) => {
      if (!doc.lists[id]) return;
      if (ui.listId !== id) {
        ui.listId = id;
        ui.cursor = ui.lastCursor[id] ?? null;
        ui.filter = 'all';
        ui.tag = null;
        ui.findOpen = false;
        ui.find = '';
      }
      ui.anchor = ui.head = null;
      if (ui.level === 'frame' || ui.level === 'every') {
        ui.level = 'list';
        ui.frameId = null;
      }
      ui.zoomDir = 'in';
      focus(ui, ui.cursor, END);
    });
  },
  cycleList(dir: 1 | -1) {
    const { doc, ui } = get();
    const order = doc.listOrder;
    const i = order.indexOf(ui.listId);
    act.switchList(order[(i + dir + order.length) % order.length]);
  },
  /** Help › Welcome Guide: open the Welcome list, or bring back a fresh copy. */
  openWelcome() {
    const existing = get().doc.listOrder.find((id) => get().doc.lists[id].name === WELCOME_NAME);
    if (existing) return act.switchList(existing);
    commit((d, ui) => {
      const id = addListFrom(d, WELCOME, 0);
      ui.listId = id;
      ui.level = 'list';
      ui.frameId = null;
      ui.filter = 'all';
      ui.tag = null;
      ui.anchor = ui.head = null;
      focus(ui, d.lists[id].children[0] ?? null, END);
    });
  },
  /** Opens the name window to create a list. */
  newList() {
    setUI((ui) => {
      ui.listMenu = null;
      ui.renaming = null;
      ui.modal = 'listName';
    });
  },
  createList(name: string) {
    const clean = name.trim();
    if (!clean) return;
    commit((d, ui) => {
      const list = createList(d, clean);
      const t = createTask(d, list.id, null);
      place(d, t.id, null, list.id, 0);
      ui.listId = list.id;
      ui.level = 'list';
      ui.frameId = null;
      ui.filter = 'all';
      ui.tag = null;
      ui.renaming = null;
      ui.modal = null;
      focus(ui, t.id, 0);
    });
  },
  /** Opens the name window to rename a list. */
  startRename(id: string) {
    setUI((ui) => {
      ui.listMenu = null;
      ui.renaming = id;
      ui.modal = 'listName';
    });
  },
  renameList(id: string, name: string) {
    commit((d, ui) => {
      const clean = name.trim();
      if (clean && d.lists[id]) d.lists[id].name = clean;
      ui.renaming = null;
      ui.modal = null;
      ui.focusTick++;
    });
  },
  /** Drag and drop: move a list to a new position in sidebar/tab order. */
  moveList(id: string, toIndex: number) {
    commit((d, ui) => {
      const from = d.listOrder.indexOf(id);
      if (from < 0) return;
      const to = Math.max(0, Math.min(d.listOrder.length - 1, toIndex));
      if (from === to) return;
      const focusedEveryId = ui.level === 'every' ? everyLists(d, ui.every.query)[ui.every.list] : undefined;
      d.listOrder.splice(from, 1);
      d.listOrder.splice(to, 0, id);
      if (focusedEveryId) {
        const nextIdx = everyLists(d, ui.every.query).indexOf(focusedEveryId);
        if (nextIdx >= 0) ui.every = { ...ui.every, list: nextIdx };
      }
    });
  },
  openTaskMenu(id: string, x: number, y: number) {
    setUI((ui, doc) => {
      // Right-clicking outside the selection makes that row the one the menu acts on.
      if (!selectedIds(doc, ui).includes(id)) {
        ui.anchor = ui.head = null;
        focus(ui, id, ui.cursor === id ? ui.caret : END);
      }
      ui.taskMenu = { id, x, y };
    });
  },
  closeTaskMenu() {
    setUI((ui) => {
      ui.taskMenu = null;
      ui.focusTick++;
    });
  },
  /** Mouse selection: rows from `anchor` to `head` (shift-click, or dragging across rows). */
  selectRange(anchor: string, head: string) {
    setUI((ui) => {
      ui.anchor = anchor;
      ui.head = head;
      focus(ui, head, END);
    });
  },
  /** Breadcrumbs: frame an ancestor, or null for the whole list. */
  frameAt(id: string | null) {
    setUI((ui, doc) => {
      ui.zoomDir = 'out';
      ui.anchor = ui.head = null;
      if (id && doc.tasks[id]) {
        ui.level = 'frame';
        ui.frameId = id;
      } else {
        ui.level = 'list';
        ui.frameId = null;
      }
      focus(ui, ui.cursor, ui.caret);
    });
  },
  /** Drag and drop: move rows before/after a task, or in as its first child. */
  moveTo(ids: string[], target: string, where: 'before' | 'after' | 'child') {
    commit((d, ui) => {
      if (!d.tasks[target]) return;
      const roots = rootsOf(d, ids).filter((id) => d.tasks[id]);
      // Never drop a branch into itself.
      const inside = new Set(roots.flatMap((id) => [id, ...descendants(d, id)]));
      if (inside.has(target) || !roots.length) return;
      if (ui.level === 'frame' && target === ui.frameId) where = 'child';
      for (const id of roots) detach(d, id);
      const t = d.tasks[target];
      let parent: string | null;
      let index: number;
      if (where === 'child') {
        t.folded = false;
        parent = t.id;
        index = 0;
      } else {
        parent = t.parent;
        index = siblingsOf(d, target).indexOf(target) + (where === 'after' ? 1 : 0);
      }
      roots.forEach((id, i) => place(d, id, parent, t.list, index + i));
      if (ui.level === 'outline' && parent) ui.level = 'list';
      ui.anchor = ui.head = null;
      focus(ui, roots[0], END);
    });
  },
  openListMenu(id: string, x: number, y: number) {
    setUI((ui) => {
      ui.listMenu = { id, x, y };
    });
  },
  closeListMenu() {
    setUI((ui) => {
      ui.listMenu = null;
      ui.focusTick++;
    });
  },
  deleteList(id: string) {
    commit((d, ui) => {
      const list = d.lists[id];
      if (!list) return;
      for (const t of [...list.children]) removeTask(d, t);
      const i = d.listOrder.indexOf(id);
      d.listOrder.splice(i, 1);
      delete d.lists[id];
      if (!d.listOrder.length) {
        const inbox = createList(d, 'Inbox');
        const t = createTask(d, inbox.id, null);
        place(d, t.id, null, inbox.id, 0);
      }
      if (ui.listId === id) {
        ui.listId = d.listOrder[Math.min(i, d.listOrder.length - 1)];
        ui.cursor = null;
        ui.level = 'list';
        ui.frameId = null;
      }
    });
  },
  importTodo(fileName: string, text: string) {
    const { name, items } = parseTodo(text);
    commit((d, ui) => {
      const list = createList(d, name ?? fileName.replace(/\.[^.]+$/, ''));
      const ids = insertNodes(d, list.id, null, 0, items);
      ui.listId = list.id;
      ui.level = 'list';
      ui.frameId = null;
      ui.filter = 'all';
      ui.tag = null;
      focus(ui, ids[0] ?? null, END);
    });
  },
  exportList(id?: string): { name: string; contents: string } | null {
    const { doc, ui } = get();
    const list = doc.lists[id ?? ui.listId];
    if (!list) return null;
    return { name: `${list.name}.todo`, contents: serializeTodo(list.name, toNodes(doc, list.children)) };
  },

  // clipboard
  /** The selected rows (or, from the right-click menu, the cursor's task) as .todo text. */
  copyText(orCursor = false): string {
    const { doc, ui } = get();
    const ids = orCursor ? targets(doc, ui) : selectedIds(doc, ui);
    return serializeItems(toNodes(doc, rootsOf(doc, ids)));
  },
  pasteText(text: string) {
    const { items } = parseTodo(text);
    if (!items.length) return;
    commit((d, ui) => {
      const cur = ui.cursor ? d.tasks[ui.cursor] : null;
      let ids: string[];
      if (!cur) {
        ids = insertNodes(d, ui.listId, null, d.lists[ui.listId].children.length, items);
      } else if (ui.level === 'frame' && cur.id === ui.frameId) {
        ids = insertNodes(d, cur.list, cur.id, 0, items);
      } else {
        const at = siblingsOf(d, cur.id).indexOf(cur.id);
        const replace = !cur.text && !cur.children.length;
        ids = insertNodes(d, cur.list, cur.parent, at + 1, items);
        if (replace) removeTask(d, cur.id);
      }
      ui.anchor = ui.head = null;
      focus(ui, ids[ids.length - 1] ?? null, END);
    });
  },

  // history
  undo() {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    restore(prev, { past: s.past.slice(0, -1), future: [...s.future, snap(s)] });
  },
  redo() {
    const s = get();
    const next = s.future[s.future.length - 1];
    if (!next) return;
    restore(next, { past: [...s.past, snap(s)], future: s.future.slice(0, -1) });
  },
};

function restore(target: Snap, stacks: { past: Snap[]; future: Snap[] }) {
  const s = get();
  const ui: UI = {
    ...s.ui,
    listId: target.listId,
    level: target.level,
    frameId: target.frameId,
    anchor: null,
    head: null,
  };
  focus(ui, target.cursor, END);
  fixUp(target.doc, ui);
  set({ doc: target.doc, ui, co: null, ...stacks });
}

/** Opens a list at the full-list level with `id` as the cursor, unfolding its ancestors. */
function goTo(listId: string, id: string | null, level: 'list' | 'outline' = 'list') {
  const s = get();
  let doc = s.doc;
  if (id && doc.tasks[id]) {
    const folded = ancestors(doc, id).filter((a) => doc.tasks[a].folded);
    if (folded.length) doc = produce(doc, (d) => folded.forEach((a) => void (d.tasks[a].folded = false)));
  }
  const ui: UI = { ...s.ui, listId, level, frameId: null, zoomDir: 'in', filter: 'all', tag: null, anchor: null, head: null };
  if (listId !== s.ui.listId) {
    ui.findOpen = false;
    ui.find = '';
  }
  focus(ui, id, END);
  fixUp(doc, ui);
  set({ doc, ui, co: null });
}

function unfoldFrame() {
  const s = get();
  const f = s.ui.frameId;
  if (s.ui.level !== 'frame' || !f || !s.doc.tasks[f]?.folded) return;
  set({ doc: produce(s.doc, (d) => void (d.tasks[f].folded = false)) });
}
