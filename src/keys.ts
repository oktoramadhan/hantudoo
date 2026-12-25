import { cancelListDrag, isDraggingList } from './lib/dragLists';
import { burst, caretLine, shake } from './lib/power';
import { isMac, openTextFile, saveTextFile } from './lib/platform';
import { act, END, selectedIds, useApp } from './store';

const get = useApp.getState;

/** Celebrates tasks that were just finished (power mode only). */
export function celebrate(ids: string[]) {
  const { settings } = get();
  if (!settings.powerMode || !ids.length) return;
  setTimeout(() => {
    for (const id of ids) {
      const el = document.querySelector(`[data-check="${id}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2);
      shake(el.closest('.row'), settings.shake, 1.4);
    }
  }, 0);
}

export async function importList() {
  const file = await openTextFile();
  if (file) act.importTodo(file.name, file.text);
}

export async function exportList(id?: string) {
  const out = act.exportList(id);
  if (out) await saveTextFile(out.name, out.contents);
}

function caretOf(el: Element | null): number {
  return el instanceof HTMLTextAreaElement ? (el.selectionStart ?? END) : END;
}

/** True when ↑/↓ should move between visual lines of a wrapped row instead of rows. */
function insideWrappedRow(ta: HTMLTextAreaElement, dir: -1 | 1): boolean {
  const mirror = ta.previousElementSibling as HTMLElement | null;
  if (!mirror) return false;
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 24;
  if (mirror.offsetHeight < lh * 1.5) return false;
  const pos = caretLine(mirror, ta.selectionStart ?? 0);
  if (!pos) return false;
  return dir === -1 ? pos.top > lh : pos.top < pos.lastTop - lh / 2;
}

export function handleKeyDown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return;
  const { ui } = get();
  const cmd = isMac ? e.metaKey : e.ctrlKey;
  const ctrl = isMac ? e.ctrlKey : false;
  const { shiftKey: shift, altKey: alt, key } = e;
  const lower = key.toLowerCase();
  const target = e.target as HTMLElement;
  const role = target?.dataset?.role;
  const stop = () => {
    e.preventDefault();
    e.stopPropagation();
  };

  // Esc cancels an in-progress list drag without clearing filters or selection.
  if (isDraggingList()) {
    if (key === 'Escape') {
      stop();
      cancelListDrag();
    }
    return;
  }

  // A right-click menu takes the keyboard while open; Esc closes it.
  if (ui.listMenu || ui.taskMenu) {
    stop();
    if (key === 'Escape') (ui.listMenu ? act.closeListMenu() : act.closeTaskMenu());
    return;
  }

  // ⌘A in a plain text field selects its text. Handling it here keeps the menu's
  // "Select All Rows" (also ⌘A) from running instead.
  if (cmd && !shift && !alt && lower === 'a' && target instanceof HTMLInputElement) {
    stop();
    target.select();
    return;
  }

  // ── modals keep their own keys; only a few globals pass through ──
  if (ui.modal) {
    if (key === 'Escape') {
      stop();
      act.closeModal();
    } else if (cmd && key === ',') {
      stop();
      act.toggleModal('settings');
    } else if (cmd && lower === 'k') {
      stop();
      act.toggleModal('keys');
    }
    return;
  }
  if (role === 'rename') return;

  // ── global shortcuts ──
  if (cmd && !alt) {
    const g = (fn: () => void) => {
      stop();
      fn();
    };
    if (lower === 'k' && !shift) return g(() => act.toggleModal('keys'));
    if (key === ',') return g(() => act.toggleModal('settings'));
    if (lower === 'p' && !shift) return g(() => act.goToList());
    if (lower === 'n' && !shift) return g(() => act.newList());
    if (lower === 'o' && !shift) return g(() => void importList());
    if (lower === 'e' && shift) return g(() => void exportList());
    if (lower === 'b' && !shift) return g(() => act.setSetting('showSidebar', !get().settings.showSidebar));
    if (lower === 'f' && shift) return g(() => act.openFind('all'));
    if (lower === 'd' && shift) return g(() => act.toggleDistraction());
    if (lower === 'l' && shift) return g(() => act.cycleLayout());
    if (shift && e.code === 'Equal') return g(() => act.bumpScale(1));
    if (shift && e.code === 'Minus') return g(() => act.bumpScale(-1));
    if (!shift && e.code === 'Digit0') return g(() => act.resetZoom());
    const digit = /^Digit([1-4])$/.exec(e.code);
    if (digit && !shift) return g(() => act.setFilter((['all', 'open', 'done', 'canceled'] as const)[+digit[1] - 1]));
    if (lower === 'f' && !shift) return g(() => act.openFind('list'));
    if (lower === 'z') return g(() => (shift ? act.redo() : act.undo()));
  }
  // ⌃Tab on a Mac; Ctrl+Tab elsewhere, where Ctrl is the main modifier.
  if ((isMac ? ctrl : cmd) && key === 'Tab') {
    stop();
    act.cycleList(shift ? -1 : 1);
    return;
  }

  if (ui.level === 'every') return everyKeys(e, cmd, stop);
  if (role === 'find') return findKeys(e, stop);
  if (target instanceof HTMLTextAreaElement && target.dataset.id) {
    return rowKeys(e, target.dataset.id, target, { cmd, ctrl, shift, alt }, stop);
  }

  // Nothing editable has focus (e.g. after clicking the sidebar).
  const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
  if (typing) return;
  if (key === 'Enter') {
    stop();
    act.enterEmpty();
  } else if (key === 'ArrowUp' || key === 'ArrowDown') {
    stop();
    act.refocus();
  } else if (key === 'Escape') {
    stop();
    act.escape();
  }
}

function everyKeys(e: KeyboardEvent, cmd: boolean, stop: () => void) {
  const k = e.key;
  if (k === 'ArrowLeft') return stop(), act.everyMove(-1, 0);
  if (k === 'ArrowRight') return stop(), act.everyMove(1, 0);
  if (k === 'ArrowUp' && !cmd) return stop(), act.everyMove(0, -1);
  if (k === 'ArrowDown' && !cmd) return stop(), act.everyMove(0, 1);
  if (k === 'Enter') return stop(), act.everyOpen('list');
  if (cmd && k === 'ArrowDown') return stop(), act.everyOpen('outline');
  if (k === 'Escape') {
    stop();
    if (get().ui.every.query) act.everyQuery('');
    else act.everyBack();
  }
}

function findKeys(e: KeyboardEvent, stop: () => void) {
  if (e.key === 'Escape') return stop(), act.closeFind();
  if (e.key === 'Tab') return stop(), act.toggleFindScope();
  const all = get().ui.findScope === 'all';
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    stop();
    const dir = e.key === 'ArrowDown' ? 1 : -1;
    return all ? act.findMove(dir) : act.findStep(dir);
  }
  if (e.key === 'Enter') return stop(), all ? act.findOpenHit() : act.findGo();
}

interface Mods {
  cmd: boolean;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
}

function rowKeys(e: KeyboardEvent, id: string, ta: HTMLTextAreaElement, m: Mods, stop: () => void) {
  const { cmd, ctrl, shift, alt } = m;
  const caret = caretOf(ta);
  const { settings } = get();

  switch (e.key) {
    case 'ArrowUp':
    case 'ArrowDown': {
      const dir = e.key === 'ArrowUp' ? -1 : 1;
      if (cmd && shift) return stop(), act.moveSel(dir, caret);
      if (cmd && alt) return stop(), act.nextOpen(dir);
      if (cmd) return stop(), dir === -1 ? act.zoomOut() : act.zoomIn();
      if (alt) return stop(), act.skipDeeper(dir, caret);
      if (shift) return stop(), act.moveBy(dir, true, caret);
      if (insideWrappedRow(ta, dir)) return;
      stop();
      act.moveBy(dir, false, caret);
      return;
    }
    case 'PageUp':
    case 'PageDown': {
      stop();
      const rows = Math.max(5, Math.floor(window.innerHeight / 40) - 2);
      act.moveBy(e.key === 'PageUp' ? -rows : rows, shift, caret);
      return;
    }
    case 'Home':
    case 'End':
      if (cmd) {
        stop();
        act.toEdge(e.key === 'End');
      }
      return;
    case 'Enter': {
      stop();
      if (cmd) {
        const done = act.toggleStatus(shift ? 'canceled' : 'done');
        celebrate(done);
        return;
      }
      // New child task: ⌃↩ on a Mac, Alt+Enter elsewhere (Ctrl+Enter means "done" there).
      if (isMac ? ctrl : alt) return act.newChild(id);
      if (shift) return act.newAbove(id);
      act.newBelow(id, caret === ta.selectionEnd ? caret : (ta.selectionEnd ?? caret));
      return;
    }
    case 'Tab':
      if (ctrl) return;
      stop();
      return shift ? act.outdentSel(caret) : act.indentSel(caret);
    case 'Delete':
    case 'Backspace':
      // With two or more rows selected, ⌫ / Delete removes the rows, not text.
      if (selectedIds().length > 1) {
        stop();
        return act.deleteRows();
      }
      if (e.key === 'Delete') return;
      if (cmd) {
        stop();
        return act.deleteRows();
      }
      if (ta.selectionStart === 0 && ta.selectionEnd === 0 && !alt) {
        if (act.backspaceAtStart(id)) stop();
      }
      return;
    case 'Escape':
      stop();
      return act.escape();
  }

  if (cmd && !alt) {
    const k = e.key.toLowerCase();
    if (e.key === '.') return stop(), act.toggleFold();
    if (k === 'd' && !shift) return stop(), act.duplicate();
    if (k === 'j' && !shift) return stop(), act.center();
    if (k === 'a' && shift) return stop(), act.selectBranch();
    if (k === 'a' && !shift) {
      // First ⌘A selects the row's text; the next one selects every row.
      // Always handled here, so the menu's ⌘A item doesn't also run.
      stop();
      const allText = ta.selectionStart === 0 && ta.selectionEnd === ta.value.length;
      if (allText || selectedIds().length) act.selectAll();
      else ta.select();
      return;
    }
  }
}

// Clipboard for row selections: copy, cut and paste whole branches as .todo text.
export function handleCopy(e: ClipboardEvent) {
  if (!selectedIds().length) return;
  e.preventDefault();
  e.clipboardData?.setData('text/plain', act.copyText());
}

export function handleCut(e: ClipboardEvent) {
  if (!selectedIds().length) return;
  e.preventDefault();
  e.clipboardData?.setData('text/plain', act.copyText());
  act.deleteRows();
}

export function handlePaste(e: ClipboardEvent) {
  const t = e.target as HTMLElement;
  if (!(t instanceof HTMLTextAreaElement) || !t.dataset.id) return;
  const text = e.clipboardData?.getData('text/plain') ?? '';
  const multi = /\n\s*\S/.test(text.trim() ? text.trimEnd() : '');
  if (!multi && !/^\s*[-*+]\s+\[[ xX-]\]/.test(text)) return;
  e.preventDefault();
  act.pasteText(text);
}
