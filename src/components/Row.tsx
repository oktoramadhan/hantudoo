import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { childProgress, descendants } from '../model/doc';
import type { Row as RowT } from '../model/rows';
import { celebrate } from '../keys';
import { caretPoint, shake, spark } from '../lib/power';
import { pressCheck } from '../lib/dragRows';
import { openUrl, isMac } from '../lib/platform';
import { act, useApp } from '../store';
import { Check, Chevron } from './Icons';
import { RichText, tokenAt } from './RichText';
import { Rolling } from './Rolling';

/**
 * The last focus request any row carried out. Each request (focusTick) is applied
 * once: a row that appears later, with the cursor but no new request, doesn't
 * grab the keyboard (it would steal it from the find bar, say).
 */
let appliedTick = -1;

interface Props {
  row: RowT;
  selected: boolean;
}

/**
 * Keeps the cursor row in view with a smooth scroll, leaving some room above and
 * below so the next row is already visible before the cursor reaches the edge.
 */
function scrollToRow(row: HTMLElement, center: boolean, smooth: boolean) {
  const scroller = row.closest<HTMLElement>('.outline-scroll');
  if (!scroller) return;
  const view = scroller.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  const margin = Math.min(96, view.height / 4);
  let delta = 0;
  if (center) delta = r.top + r.height / 2 - (view.top + view.height / 2);
  else if (r.top < view.top + margin) delta = r.top - (view.top + margin);
  else if (r.bottom > view.bottom - margin) delta = r.bottom - (view.bottom - margin);
  if (Math.abs(delta) < 1) return;
  scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: smooth ? 'smooth' : 'auto' });
}

export const Row = memo(function Row({ row, selected }: Props) {
  const { id, depth } = row;
  const headline = row.kind === 'headline';
  const task = useApp((s) => s.doc.tasks[id]);
  const isCursor = useApp((s) => s.ui.cursor === id);
  const tick = useApp((s) => (s.ui.cursor === id ? s.ui.focusTick : -1));
  const modalOpen = useApp((s) => s.ui.modal !== null);
  // A list with one empty task invites you to start typing.
  const firstTask = useApp((s) => {
    const t = s.doc.tasks[id];
    return !!t && !t.text && !t.parent && s.doc.lists[t.list]?.children.length === 1;
  });
  const progress = useApp((s) => {
    const t = s.doc.tasks[id];
    if (!t?.children.length) return '';
    if (t.folded) return `+${descendants(s.doc, id).length}`;
    const p = childProgress(s.doc, id);
    return `${p.done}/${p.total}`;
  });
  const taRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const applied = useRef(-1);
  const checkRef = useRef<HTMLButtonElement>(null);
  const lastStatus = useRef(task?.status);

  // Done / canceled: the circle pops instead of just switching.
  useEffect(() => {
    if (!task || lastStatus.current === task.status) return;
    lastStatus.current = task.status;
    const m = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion')) || 0;
    if (!m) return;
    checkRef.current?.querySelector('svg')?.animate(
      [{ transform: 'scale(0.6)', opacity: 0.4 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }],
      { duration: 260 * m, easing: 'cubic-bezier(0.22, 0.9, 0.25, 1)' },
    );
  }, [task?.status]);
  const programmatic = useRef(false);

  // Programmatic focus: whenever the app moves the cursor here, take focus and place the caret.
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta || !isCursor || modalOpen || tick === applied.current || tick === appliedTick) return;
    applied.current = tick;
    appliedTick = tick;
    const { ui, settings } = useApp.getState();
    if (document.activeElement !== ta) {
      programmatic.current = true;
      ta.focus({ preventScroll: true });
      programmatic.current = false;
    }
    const c = Math.min(ui.caret, ta.value.length);
    ta.setSelectionRange(c, c);
    const rowEl = ta.closest<HTMLElement>('.row');
    if (rowEl) scrollToRow(rowEl, ui.distraction && settings.keepCentered, settings.motion !== 'off');
  }, [tick, isCursor, modalOpen]);

  if (!task) return null;

  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    act.setText(id, e.target.value);
    const { settings } = useApp.getState();
    if (settings.powerMode && mirrorRef.current) {
      shake(e.target.closest('.row'), settings.shake);
      const pos = e.target.selectionStart ?? 0;
      requestAnimationFrame(() => {
        const p = mirrorRef.current && caretPoint(mirrorRef.current, pos);
        if (p) spark(p.x, p.y);
      });
    }
  };

  const onClick = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    if (!(isMac ? e.metaKey : e.ctrlKey)) return;
    const hit = tokenAt(task.text, e.currentTarget.selectionStart ?? 0);
    if (hit?.url) void openUrl(hit.url);
    else if (hit?.tag) act.setTag(hit.tag);
  };

  // Click the circle: done (⌥/⇧-click: canceled). Drag it: move the task.
  const onCheckDown = (e: React.PointerEvent<HTMLButtonElement>) =>
    pressCheck(e, id, (alt) => {
      act.focusFromClick(id);
      celebrate(act.toggleStatus(alt ? 'canceled' : 'done', [id]));
      act.refocus();
    });

  const cls = [
    'row',
    headline && 'is-headline',
    isCursor && 'is-cursor',
    selected && 'is-selected',
    `st-${task.status}`,
    task.children.length > 0 && 'has-children',
    depth === 0 && 'is-top',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} style={{ '--depth': depth } as React.CSSProperties} data-row={id} data-flip={id}>
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className="guide" style={{ '--i': i } as React.CSSProperties} />
      ))}
      <button
        className="fold"
        tabIndex={-1}
        aria-label={task.folded ? 'Unfold' : 'Fold'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => task.children.length && act.toggleFold(id)}
        data-shown={task.children.length > 0}
      >
        <Chevron open={!task.folded} />
      </button>
      <button ref={checkRef} className="check" tabIndex={-1} data-check={id} aria-label="Toggle done, or drag to move" onPointerDown={onCheckDown} onMouseDown={(e) => e.preventDefault()}>
        <Check status={task.status} />
      </button>
      <div className="editor">
        <div className="mirror" ref={mirrorRef} aria-hidden>
          <RichText text={task.text} />
          {'​'}
        </div>
        <textarea
          ref={taRef}
          data-id={id}
          rows={1}
          value={task.text}
          placeholder={firstTask ? 'Type your first task' : undefined}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={onChange}
          onFocus={() => {
            if (programmatic.current) return;
            applied.current = appliedTick = useApp.getState().ui.focusTick;
            act.focusFromClick(id);
          }}
          onMouseDown={(e) => {
            // Shift-click extends the row selection (handled by the outline), so leave it be.
            if (!e.shiftKey) act.focusFromClick(id);
          }}
          onClick={onClick}
        />
      </div>
      <span className="progress" data-shown={progress !== ''}>
        <Rolling text={progress} />
      </span>
    </div>
  );
});

export function Strip({
  id,
  depth,
  active,
  onPick,
  onHover,
}: {
  id: string;
  depth: number;
  active?: boolean;
  onPick: () => void;
  onHover?: () => void;
}) {
  const task = useApp((s) => s.doc.tasks[id]);
  if (!task) return null;
  const w = Math.min(36 + task.text.length * 4.2, 300);
  const weight = task.status === 'open' ? (task.children.length ? 'strong' : 'normal') : task.status;
  return (
    <div
      className={`strip-row${active ? ' is-active' : ''}`}
      data-flip={id}
      style={{ '--depth': depth } as React.CSSProperties}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      onMouseEnter={onHover}
      title={task.text}
    >
      <span className={`strip w-${weight}`} style={{ width: `calc(${w}px * var(--scale))` }} />
    </div>
  );
}

/** A task above the framed one: a small heading that steps back out to it when clicked. */
export function Trail({ id, depth }: { id: string; depth: number }) {
  const task = useApp((s) => s.doc.tasks[id]);
  const progress = useApp((s) => {
    const p = childProgress(s.doc, id);
    return p.total ? `${p.done}/${p.total}` : '';
  });
  if (!task) return null;
  return (
    <div
      className={`trail-row st-${task.status}`}
      data-flip={id}
      style={{ '--depth': depth } as React.CSSProperties}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => act.frameAt(id)}
      title="Zoom out to this task"
    >
      <span className="trail-fold">
        <Chevron open />
      </span>
      <span className="trail-check">
        <Check status={task.status} />
      </span>
      <span className="trail-text">{task.text || 'Untitled'}</span>
      <span className="trail-count">{progress}</span>
    </div>
  );
}
