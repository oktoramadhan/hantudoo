// Everything that differs between the desktop app (Tauri) and a plain browser tab.

import type { Doc, Status } from '../model/types';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const sniff = navigator.platform || navigator.userAgent;
/** While developing, `?os=windows` (or linux, mac) previews another system's look in the browser. */
const forced = import.meta.env.DEV ? new URLSearchParams(location.search).get('os') : null;
export type OS = 'mac' | 'windows' | 'linux';
export const os: OS =
  forced === 'mac' || forced === 'windows' || forced === 'linux'
    ? forced
    : /Mac|iPhone|iPad/.test(sniff)
      ? 'mac'
      : /Win/.test(sniff)
        ? 'windows'
        : 'linux';
export const isMac = os === 'mac';
/** The Mac app draws its own title bar behind the traffic lights; Windows and Linux keep the system's. */
export const isNativeMac = isTauri && isMac;

const MODIFIER = { '⌃': ['Alt', 1], '⌘': ['Ctrl', 0], '⌥': ['Alt', 1], '⇧': ['Shift', 2] } as const;

/**
 * Shortcut text for this system. Mac keeps its symbols (⌘⇧↩); Windows and Linux get
 * words (Ctrl+Shift+Enter). ⌘ becomes Ctrl, and the Mac's Control key (used for a new
 * child task) becomes Alt, since Ctrl+Enter already means "done" there.
 */
export function keyLabel(text: string): string {
  if (isMac) return text;
  return text
    .replace(/⌃(⇧?)Tab/g, (_, s) => `Ctrl+${s ? 'Shift+' : ''}Tab`) // switching lists keeps Ctrl+Tab
    .replace(/([⌃⌘⌥⇧]+)(-?)/g, (_, mods: string, dash: string) => {
      const names = new Map<string, number>();
      for (const m of mods) names.set(MODIFIER[m as keyof typeof MODIFIER][0], MODIFIER[m as keyof typeof MODIFIER][1]);
      const words = [...names].sort((a, b) => a[1] - b[1]).map((n) => n[0]);
      return words.join('+') + (dash || '+');
    })
    .replace(/↩/g, 'Enter')
    .replace(/⌫/g, 'Backspace');
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

interface Snapshot {
  lists: { id: string; name: string }[];
  tasks: {
    id: string;
    listId: string;
    parentId: string | null;
    position: number;
    text: string;
    status: Status;
    folded: boolean;
  }[];
}

function toSnapshot(doc: Doc): Snapshot {
  const tasks: Snapshot['tasks'] = [];
  const walk = (ids: string[], parentId: string | null) =>
    ids.forEach((id, position) => {
      const t = doc.tasks[id];
      tasks.push({ id, listId: t.list, parentId, position, text: t.text, status: t.status, folded: t.folded });
      walk(t.children, id);
    });
  for (const id of doc.listOrder) walk(doc.lists[id].children, null);
  return { lists: doc.listOrder.map((id) => ({ id, name: doc.lists[id].name })), tasks };
}

function fromSnapshot(s: Snapshot): Doc {
  const doc: Doc = { lists: {}, listOrder: [], tasks: {} };
  for (const l of s.lists) {
    doc.lists[l.id] = { id: l.id, name: l.name, children: [] };
    doc.listOrder.push(l.id);
  }
  const sorted = [...s.tasks].sort((a, b) => a.position - b.position);
  for (const t of sorted) {
    if (!doc.lists[t.listId]) continue;
    doc.tasks[t.id] = {
      id: t.id,
      text: t.text,
      status: t.status,
      folded: t.folded,
      children: [],
      parent: t.parentId,
      list: t.listId,
    };
  }
  for (const t of sorted) {
    const task = doc.tasks[t.id];
    if (!task) continue;
    if (task.parent && doc.tasks[task.parent]) doc.tasks[task.parent].children.push(t.id);
    else {
      task.parent = null;
      doc.lists[t.listId].children.push(t.id);
    }
  }
  return doc;
}

const DOC_KEY = 'hantudoo.doc';

export async function loadDoc(): Promise<Doc | null> {
  try {
    if (isTauri) {
      const snap = await invoke<Snapshot>('load_snapshot');
      return snap.lists.length ? fromSnapshot(snap) : null;
    }
    const raw = localStorage.getItem(DOC_KEY);
    return raw ? fromSnapshot(JSON.parse(raw)) : null;
  } catch (err) {
    console.error('Could not load lists', err);
    return null;
  }
}

export async function saveDoc(doc: Doc) {
  const snapshot = toSnapshot(doc);
  try {
    if (isTauri) await invoke('save_snapshot', { snapshot });
    else localStorage.setItem(DOC_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.error('Could not save lists', err);
  }
}

/** Opens the folder holding the daily backups of your lists (desktop app only). */
export async function revealBackups() {
  if (isTauri) await invoke('reveal_backups');
}

export async function dataLocation(): Promise<string> {
  return isTauri ? invoke<string>('data_location') : 'this browser (localStorage)';
}

const FILTERS = [{ name: 'Todo list', extensions: ['todo', 'md', 'txt'] }];

export async function saveTextFile(defaultName: string, contents: string) {
  if (isTauri) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: defaultName, filters: [{ name: 'Todo list', extensions: ['todo'] }] });
    if (path) await invoke('write_text_file', { path, contents });
    return;
  }
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: defaultName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openTextFile(): Promise<{ name: string; text: string } | null> {
  if (isTauri) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({ multiple: false, filters: FILTERS });
    if (typeof path !== 'string') return null;
    const text = await invoke<string>('read_text_file', { path });
    return { name: path.split(/[\\/]/).pop() ?? 'Imported', text };
  }
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.todo,.md,.txt' });
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    input.click();
  });
}

export async function writeClipboard(text: string) {
  if (isTauri) {
    const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
    await writeText(text);
  } else await navigator.clipboard.writeText(text);
}

export async function readClipboard(): Promise<string> {
  try {
    if (isTauri) {
      const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
      return (await readText()) ?? '';
    }
    return await navigator.clipboard.readText();
  } catch {
    return '';
  }
}

export async function openUrl(url: string) {
  if (isTauri) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else window.open(url, '_blank', 'noopener');
}
