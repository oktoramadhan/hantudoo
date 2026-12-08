import type { Doc, List, Status, Task } from './types';

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const emptyDoc = (): Doc => ({ lists: {}, listOrder: [], tasks: {} });

export function createList(doc: Doc, name: string, index = doc.listOrder.length): List {
  const list: List = { id: uid(), name, children: [] };
  doc.lists[list.id] = list;
  doc.listOrder.splice(index, 0, list.id);
  return list;
}

export function childrenOf(doc: Doc, parent: string | null, list: string): string[] {
  return parent ? doc.tasks[parent].children : doc.lists[list].children;
}

export function siblingsOf(doc: Doc, id: string): string[] {
  const t = doc.tasks[id];
  return childrenOf(doc, t.parent, t.list);
}

/** Creates a task in the map without placing it anywhere in the tree. */
export function createTask(
  doc: Doc,
  list: string,
  parent: string | null,
  text = '',
  status: Status = 'open',
): Task {
  const t: Task = { id: uid(), text, status, folded: false, children: [], parent, list };
  doc.tasks[t.id] = t;
  return t;
}

export function place(doc: Doc, id: string, parent: string | null, list: string, index: number) {
  const t = doc.tasks[id];
  t.parent = parent;
  if (t.list !== list) setList(doc, id, list);
  const arr = childrenOf(doc, parent, list);
  arr.splice(Math.max(0, Math.min(index, arr.length)), 0, id);
}

function setList(doc: Doc, id: string, list: string) {
  doc.tasks[id].list = list;
  for (const c of doc.tasks[id].children) setList(doc, c, list);
}

export function detach(doc: Doc, id: string): number {
  const arr = siblingsOf(doc, id);
  const i = arr.indexOf(id);
  if (i >= 0) arr.splice(i, 1);
  return i;
}

export function descendants(doc: Doc, id: string, out: string[] = []): string[] {
  for (const c of doc.tasks[id].children) {
    out.push(c);
    descendants(doc, c, out);
  }
  return out;
}

/** Nearest first. */
export function ancestors(doc: Doc, id: string): string[] {
  const out: string[] = [];
  let p = doc.tasks[id]?.parent ?? null;
  while (p) {
    out.push(p);
    p = doc.tasks[p].parent;
  }
  return out;
}

export function removeTask(doc: Doc, id: string) {
  if (!doc.tasks[id]) return;
  const all = [id, ...descendants(doc, id)];
  detach(doc, id);
  for (const x of all) delete doc.tasks[x];
}

/** Makes the task the last child of the sibling above it. */
export function indent(doc: Doc, id: string): boolean {
  const sib = siblingsOf(doc, id);
  const i = sib.indexOf(id);
  if (i <= 0) return false;
  const prev = doc.tasks[sib[i - 1]];
  detach(doc, id);
  prev.folded = false;
  place(doc, id, prev.id, prev.list, prev.children.length);
  return true;
}

/** Moves the task out to sit right after its parent. */
export function outdent(doc: Doc, id: string): boolean {
  const t = doc.tasks[id];
  if (!t.parent) return false;
  const parent = doc.tasks[t.parent];
  detach(doc, id);
  const at = siblingsOf(doc, parent.id).indexOf(parent.id) + 1;
  place(doc, id, parent.parent, parent.list, at);
  return true;
}

export function moveUp(doc: Doc, id: string, boundary: string | null): boolean {
  const t = doc.tasks[id];
  const sib = siblingsOf(doc, id);
  const i = sib.indexOf(id);
  if (i > 0) {
    sib.splice(i, 1);
    sib.splice(i - 1, 0, id);
    return true;
  }
  if (!t.parent || t.parent === boundary) return false;
  const parent = doc.tasks[t.parent];
  detach(doc, id);
  place(doc, id, parent.parent, parent.list, siblingsOf(doc, parent.id).indexOf(parent.id));
  return true;
}

export function moveDown(doc: Doc, id: string, boundary: string | null): boolean {
  const t = doc.tasks[id];
  const sib = siblingsOf(doc, id);
  const i = sib.indexOf(id);
  if (i < sib.length - 1) {
    sib.splice(i, 1);
    sib.splice(i + 1, 0, id);
    return true;
  }
  if (!t.parent || t.parent === boundary) return false;
  const parent = doc.tasks[t.parent];
  detach(doc, id);
  place(doc, id, parent.parent, parent.list, siblingsOf(doc, parent.id).indexOf(parent.id) + 1);
  return true;
}

export function cloneSubtree(doc: Doc, id: string, parent: string | null, list: string): string {
  const src = doc.tasks[id];
  const t = createTask(doc, list, parent, src.text, src.status);
  t.folded = src.folded;
  t.children = src.children.map((c) => cloneSubtree(doc, c, t.id, list));
  return t.id;
}

/** Drops ids whose ancestor is also in the set, keeping order. */
export function rootsOf(doc: Doc, ids: string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => !ancestors(doc, id).some((a) => set.has(a)));
}

export interface Stats {
  all: number;
  open: number;
  done: number;
  canceled: number;
}

export function listStats(doc: Doc, listId: string): Stats {
  const s: Stats = { all: 0, open: 0, done: 0, canceled: 0 };
  const walk = (ids: string[]) => {
    for (const id of ids) {
      const t = doc.tasks[id];
      // A blank task with nothing under it (like a new list's first row) isn't counted yet.
      if (t.text.trim() || t.children.length) {
        s.all++;
        s[t.status]++;
      }
      walk(t.children);
    }
  };
  const list = doc.lists[listId];
  if (list) walk(list.children);
  return s;
}

export function allStats(doc: Doc): Record<string, Stats> {
  const out: Record<string, Stats> = {};
  for (const id of doc.listOrder) out[id] = listStats(doc, id);
  return out;
}

const TAG_RE = /(^|\s)(#[\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu;

export function tagsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(TAG_RE)) out.push(m[2].toLowerCase());
  return out;
}

export function listTags(doc: Doc, listId: string): [string, number][] {
  const counts = new Map<string, number>();
  const walk = (ids: string[]) => {
    for (const id of ids) {
      const t = doc.tasks[id];
      for (const tag of new Set(tagsIn(t.text))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
      walk(t.children);
    }
  };
  const list = doc.lists[listId];
  if (list) walk(list.children);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Done / total of the direct children (canceled ones don't count). */
export function childProgress(doc: Doc, id: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const c of doc.tasks[id].children) {
    const st = doc.tasks[c].status;
    if (st === 'canceled') continue;
    total++;
    if (st === 'done') done++;
  }
  return { done, total };
}
