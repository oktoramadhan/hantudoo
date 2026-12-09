// Runs the native menu bar's items. The Rust side sends each custom item's id
// as a "menu" event (see build_menu in src-tauri/src/lib.rs).

import { celebrate, exportList, importList } from './keys';
import { isTauri, readClipboard, writeClipboard } from './lib/platform';
import { checkForUpdate } from './lib/updater';
import { act, END, useApp } from './store';
import type { Filter } from './model/types';

const get = useApp.getState;

function caret(): number {
  const el = document.activeElement;
  return el instanceof HTMLTextAreaElement ? (el.selectionStart ?? END) : END;
}

export async function confirmDelete(name: string): Promise<boolean> {
  const message = `Delete “${name}” and all of its tasks? You can undo with ⌘Z.`;
  if (!isTauri) return window.confirm(message);
  const { ask } = await import('@tauri-apps/plugin-dialog');
  return ask(message, { title: 'Delete List', kind: 'warning', okLabel: 'Delete', cancelLabel: 'Cancel' });
}

const FILTERS: Record<string, Filter> = {
  filter_all: 'all',
  filter_open: 'open',
  filter_done: 'done',
  filter_canceled: 'canceled',
};

function openModal(m: 'settings' | 'keys' | 'about' | 'findAll' | 'update') {
  if (get().ui.modal !== m) act.toggleModal(m);
}

export async function runMenu(id: string) {
  const { ui, settings, doc } = get();
  const cursor = ui.cursor;

  if (id in FILTERS) return act.setFilter(FILTERS[id]);

  switch (id) {
    // app
    case 'about':
      return openModal('about');
    case 'settings':
      return openModal('settings');
    case 'check_updates':
      openModal('update');
      return checkForUpdate();

    // file
    case 'new_list':
      return act.newList();
    case 'rename_list':
      return act.startRename(ui.listId);
    case 'delete_list': {
      const list = doc.lists[ui.listId];
      if (list && (await confirmDelete(list.name))) act.deleteList(list.id);
      return;
    }
    case 'import':
      return importList();
    case 'export':
      return exportList();

    // edit
    case 'undo':
      return act.undo();
    case 'redo':
      return act.redo();
    case 'select_all_rows':
      return act.selectAll();
    case 'find':
      return act.openFind('list');
    case 'find_all':
      return act.openFind('all');

    // task: clipboard (from the right-click menu; ⌘C/⌘X/⌘V stay with the system)
    case 'copy_tasks':
      return writeClipboard(act.copyText(true));
    case 'cut_tasks':
      await writeClipboard(act.copyText(true));
      return act.deleteRows();
    case 'paste_tasks': {
      const text = await readClipboard();
      if (text.trim()) act.pasteText(text);
      return;
    }

    // task
    case 'new_task':
      if (!cursor) return act.enterEmpty();
      return act.newBelow(cursor, doc.tasks[cursor]?.text.length ?? 0);
    case 'new_child':
      return cursor ? act.newChild(cursor) : act.enterEmpty();
    case 'done':
      return celebrate(act.toggleStatus('done'));
    case 'canceled':
      return void act.toggleStatus('canceled');
    case 'indent':
      return act.indentSel(caret());
    case 'outdent':
      return act.outdentSel(caret());
    case 'move_up':
      return act.moveSel(-1, caret());
    case 'move_down':
      return act.moveSel(1, caret());
    case 'fold':
      return act.toggleFold();
    case 'duplicate':
      return act.duplicate();
    case 'delete':
      return act.deleteRows();

    // view
    case 'center':
      return act.center();
    case 'layout_zoom':
      return act.setSetting('layout', 'zoom');
    case 'layout_tabs':
      return act.setSetting('layout', 'tabs');
    case 'layout_next':
      return act.cycleLayout();
    case 'toggle_sidebar':
      return act.setSetting('showSidebar', !settings.showSidebar);
    case 'toggle_status':
      return act.setSetting('showStatus', !settings.showStatus);
    case 'toggle_scrollbar':
      return act.setSetting('showScrollbar', !settings.showScrollbar);
    case 'distraction':
      return act.toggleDistraction();
    case 'compact':
      return act.setSetting('density', settings.density === 'compact' ? 'normal' : 'compact');
    case 'text_larger':
      return act.bumpScale(1);
    case 'text_smaller':
      return act.bumpScale(-1);
    case 'text_actual':
      return act.resetZoom();
    case 'list_prev':
      return act.cycleList(-1);
    case 'list_next':
      return act.cycleList(1);
    case 'go_to_list':
      return act.goToList();

    // help
    case 'welcome':
      return act.openWelcome();
    case 'shortcuts':
      return openModal('keys');
  }
}

/** Starts listening for menu clicks in the desktop app. */
export async function listenToMenu(): Promise<() => void> {
  if (!isTauri) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<string>('menu', (e) => void runMenu(e.payload));
}
