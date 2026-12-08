// The .todo file format: a Markdown title and GitHub-style checkbox items.
//
//   # Work
//
//   - [ ] Ship the beta #release
//       - [x] Write the format
//       - [-] Dropped the kanban idea

import { createTask, place } from './doc';
import type { Doc, Status } from './types';

export interface TodoNode {
  text: string;
  status: Status;
  children: TodoNode[];
}

const ITEM = /^(\s*)[-*+]\s+(?:\[( |x|X|-)\]\s?)?(.*)$/;
const width = (ws: string) => [...ws].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);

export function parseTodo(src: string): { name: string | null; items: TodoNode[] } {
  const root: TodoNode = { text: '', status: 'open', children: [] };
  const stack: { indent: number; node: TodoNode }[] = [{ indent: -1, node: root }];
  let name: string | null = null;

  for (const raw of src.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    const heading = raw.match(/^#\s+(.+)$/);
    if (heading && name === null && root.children.length === 0) {
      name = heading[1].trim();
      continue;
    }
    const m = raw.match(ITEM);
    let indent: number;
    let text: string;
    let status: Status = 'open';
    if (m) {
      indent = width(m[1]);
      status = m[2] === 'x' || m[2] === 'X' ? 'done' : m[2] === '-' ? 'canceled' : 'open';
      text = m[3];
    } else {
      indent = width(raw.match(/^\s*/)![0]);
      text = raw.trim();
    }
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const node: TodoNode = { text: text.trimEnd(), status, children: [] };
    stack[stack.length - 1].node.children.push(node);
    stack.push({ indent, node });
  }
  return { name, items: root.children };
}

const mark = (s: Status) => (s === 'done' ? 'x' : s === 'canceled' ? '-' : ' ');

export function serializeItems(items: TodoNode[]): string {
  const out: string[] = [];
  const walk = (ns: TodoNode[], d: number) =>
    ns.forEach((n) => {
      out.push(`${'    '.repeat(d)}- [${mark(n.status)}] ${n.text}`);
      walk(n.children, d + 1);
    });
  walk(items, 0);
  return out.join('\n');
}

export function serializeTodo(name: string, items: TodoNode[]): string {
  return `# ${name}\n\n${serializeItems(items)}\n`;
}

export function toNodes(doc: Doc, ids: string[]): TodoNode[] {
  return ids.map((id) => {
    const t = doc.tasks[id];
    return { text: t.text, status: t.status, children: toNodes(doc, t.children) };
  });
}

export function insertNodes(
  doc: Doc,
  list: string,
  parent: string | null,
  index: number,
  nodes: TodoNode[],
): string[] {
  return nodes.map((n, i) => {
    const t = createTask(doc, list, parent, n.text, n.status);
    place(doc, t.id, parent, list, index + i);
    insertNodes(doc, list, t.id, 0, n.children);
    return t.id;
  });
}
