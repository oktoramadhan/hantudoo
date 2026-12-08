import { siblingsOf, tagsIn } from './doc';
import type { Doc, Filter, Level, Task } from './types';

export type RowKind = 'row' | 'headline' | 'strip';

export interface Row {
  id: string;
  depth: number;
  kind: RowKind;
}

export interface Query {
  status: Filter;
  tag: string | null;
  find: string;
}

function matcher(q: Query): ((t: Task) => boolean) | null {
  const f = q.find.trim().toLowerCase();
  if (q.status === 'all' && !q.tag && !f) return null;
  return (t) =>
    (q.status === 'all' || t.status === q.status) &&
    (!q.tag || tagsIn(t.text).includes(q.tag)) &&
    (!f || t.text.toLowerCase().includes(f));
}

/** The ids that match, plus every ancestor of a match so it keeps its context. */
function keepSet(doc: Doc, roots: string[], m: (t: Task) => boolean): Set<string> {
  const keep = new Set<string>();
  const visit = (id: string): boolean => {
    const t = doc.tasks[id];
    let any = m(t);
    for (const c of t.children) if (visit(c)) any = true;
    if (any) keep.add(id);
    return any;
  };
  roots.forEach(visit);
  return keep;
}

function walk(
  doc: Doc,
  ids: string[],
  depth: number,
  kind: RowKind,
  keep: Set<string> | null,
  out: Row[],
) {
  for (const id of ids) {
    if (keep && !keep.has(id)) continue;
    out.push({ id, depth, kind });
    const t = doc.tasks[id];
    // A filter opens folded branches that hold a match.
    if (t.children.length && (keep || !t.folded)) walk(doc, t.children, depth + 1, kind, keep, out);
  }
}

export function buildRows(
  doc: Doc,
  listId: string,
  level: Level,
  frameId: string | null,
  q: Query,
): Row[] {
  const list = doc.lists[listId];
  if (!list) return [];
  const m = matcher(q);
  const out: Row[] = [];

  if (level === 'frame' && frameId && doc.tasks[frameId]) {
    const frame = doc.tasks[frameId];
    const sib = siblingsOf(doc, frameId);
    const i = sib.indexOf(frameId);
    const keep = m ? keepSet(doc, sib, m) : null;
    walk(doc, sib.slice(0, i), 0, 'strip', keep, out);
    out.push({ id: frameId, depth: 0, kind: 'headline' });
    walk(doc, frame.children, 1, 'row', keep, out);
    walk(doc, sib.slice(i + 1), 0, 'strip', keep, out);
    return out;
  }

  const keep = m ? keepSet(doc, list.children, m) : null;
  if (level === 'outline') {
    for (const id of list.children) {
      if (keep && !keep.has(id)) continue;
      out.push({ id, depth: 0, kind: 'row' });
      const t = doc.tasks[id];
      if (keep || !t.folded) walk(doc, t.children, 1, 'strip', keep, out);
    }
    return out;
  }

  walk(doc, list.children, 0, 'row', keep, out);
  return out;
}

/** Every task of a list, depth-first, ignoring folds: the "every list" map. */
export function mapRows(doc: Doc, listId: string): Row[] {
  const out: Row[] = [];
  const go = (ids: string[], depth: number) => {
    for (const id of ids) {
      out.push({ id, depth, kind: 'strip' });
      go(doc.tasks[id].children, depth + 1);
    }
  };
  const list = doc.lists[listId];
  if (list) go(list.children, 0);
  return out;
}

export const navRows = (rows: Row[]) => rows.filter((r) => r.kind !== 'strip');
