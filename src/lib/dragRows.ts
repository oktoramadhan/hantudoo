// Mouse: press a task's circle. A click toggles it done; dragging it (or the
// whole selection it belongs to) moves it. A line shows where it will land:
// above or below a row, or indented under it as its first child.

import { descendants } from '../model/doc';
import { act, selectedIds, useApp } from '../store';

type Where = 'before' | 'after' | 'child';

interface Drag {
  ids: string[];
  blocked: Set<string>;
  outline: HTMLElement;
  scroller: HTMLElement | null;
  line: HTMLDivElement;
  target: string | null;
  where: Where;
}

const THRESHOLD = 5;

export function pressCheck(e: React.PointerEvent<HTMLElement>, id: string, onClick: (alt: boolean) => void) {
  if (e.button !== 0) return;
  e.preventDefault();
  const sx = e.clientX;
  const sy = e.clientY;
  const alt = e.altKey || e.shiftKey;
  const outline = e.currentTarget.closest<HTMLElement>('.outline');
  let drag: Drag | null = null;

  const move = (ev: PointerEvent) => {
    if (!drag) {
      if (!outline || Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
      drag = begin(id, outline);
    }
    update(drag, ev);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (drag) finish(drag);
    else onClick(alt);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function begin(id: string, outline: HTMLElement): Drag {
  const { doc, ui } = useApp.getState();
  const sel = selectedIds(doc, ui);
  const ids = sel.includes(id) ? sel : [id];
  const blocked = new Set(ids.flatMap((x) => [x, ...descendants(doc, x)]));
  for (const x of blocked) outline.querySelector(`.row[data-row="${x}"]`)?.classList.add('is-dragging');
  const line = document.createElement('div');
  line.className = 'drop-line';
  outline.appendChild(line);
  document.body.classList.add('dragging-rows');
  return { ids, blocked, outline, scroller: outline.closest('.outline-scroll'), line, target: null, where: 'after' };
}

function update(d: Drag, ev: PointerEvent) {
  // Scroll when dragging near the top or bottom edge.
  if (d.scroller) {
    const r = d.scroller.getBoundingClientRect();
    if (ev.clientY < r.top + 40) d.scroller.scrollTop -= 10;
    else if (ev.clientY > r.bottom - 40) d.scroller.scrollTop += 10;
  }
  const under = document.elementFromPoint(Math.max(ev.clientX, d.outline.getBoundingClientRect().left + 60), ev.clientY);
  const row = under?.closest<HTMLElement>('.row[data-row]');
  if (!row || !d.outline.contains(row)) return;
  const id = row.dataset.row!;
  if (d.blocked.has(id)) {
    d.target = null;
    d.line.style.opacity = '0';
    return;
  }
  const rect = row.getBoundingClientRect();
  const editor = row.querySelector<HTMLElement>('.editor');
  const textLeft = editor ? editor.getBoundingClientRect().left : rect.left;
  let where: Where = ev.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
  if (where === 'after' && ev.clientX > textLeft + 40) where = 'child';
  d.target = id;
  d.where = where;

  const base = d.outline.getBoundingClientRect();
  const indent = where === 'child' ? 26 : 0;
  const lineLeft = textLeft - base.left + indent - 4;
  const y = (where === 'before' ? rect.top : rect.bottom) - base.top;
  Object.assign(d.line.style, {
    opacity: '1',
    top: `${y - 1}px`,
    left: `${lineLeft}px`,
    width: `${Math.max(60, rect.right - base.left - lineLeft - 12)}px`,
  });
}

function finish(d: Drag) {
  d.line.remove();
  d.outline.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  document.body.classList.remove('dragging-rows');
  if (d.target) act.moveTo(d.ids, d.target, d.where);
}
