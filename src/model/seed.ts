// The lists a brand-new install starts with: a Welcome guide that teaches the app
// by doing, and an Example list that shows what a real list can look like.
// Help › Welcome Guide (Settings › Welcome guide on Windows and Linux) brings the guide back.

import { keyLabel, isMac } from '../lib/platform';
import { createList, emptyDoc } from './doc';
import { insertNodes, parseTodo } from './todo';
import type { Doc } from './types';

export const WELCOME_NAME = 'Welcome';

const WELCOME_SRC = `# ${WELCOME_NAME}
- [ ] Start here: this list teaches Hantudoo as you use it
    - [ ] Click any task and type to change it. Try it on this one
    - [ ] Press ↩ at the end of a task to add a new one below
    - [ ] Press Tab to tuck a task under the one above, ⇧Tab to bring it back
    - [ ] Finish a task with ⌘↩, or click its circle
    - [ ] Cancel one you won't do with ⇧⌘↩
    - [x] Open Hantudoo for the first time
- [ ] Move things around
    - [ ] ↑ and ↓ move between tasks; ⇧↑ and ⇧↓ select several
    - [ ] ⇧⌘↑ and ⇧⌘↓ move a task, or drag it by its circle
    - [ ] ⌘. folds a task's children away; press it again to unfold
    - [ ] Right-click a task for everything you can do with it
- [ ] Zoom in and out
    - [ ] ⌘↓ shows one task on its own; ⌘↑ steps back out
    - [ ] Keep pressing ⌘↑ to see every list at once
    - [ ] ⌘P jumps to any list by typing its name
    - [ ] Pinch on the trackpad, or ⌘-scroll, to make the text bigger or smaller
- [ ] Little things
    - [ ] Words starting with # become tags, like #idea. Click one in the sidebar to filter
    - [ ] Links work too: [made by Okto](https://okto-life.vercel.app). ⌘-click to open
    - [ ] ⌘F finds tasks in this list; ⇧⌘F searches every list
    - [ ] ⇧⌘D hides everything but your list
    - [ ] Make it yours in Settings (⌘,): light or dark, five colour palettes, two layouts
- [ ] Make your first list with ⌘N, or the + New list button in the sidebar
- [ ] Press ⌘K any time to see every shortcut
- [ ] All done? Right-click Welcome in the sidebar and delete it. ${isMac ? 'Help › Welcome Guide' : 'Settings › Welcome guide'} brings it back
`;

/** The guide, with key names for this system (⌘ on a Mac, Ctrl elsewhere). */
export const WELCOME = keyLabel(WELCOME_SRC);

export const EXAMPLE = `# Example: Weekend trip
- [ ] Pack #travel
    - [ ] Clothes
        - [x] Rain jacket
        - [ ] Warm sweater
        - [ ] Walking shoes
    - [ ] Toiletries
        - [x] Toothbrush
        - [ ] Sunscreen
    - [x] Chargers
        - [x] Phone
        - [x] Camera
- [x] Book the train #travel
- [x] Reserve the guesthouse
- [ ] Check [Hantudoo on GitHub](https://github.com/oktoramadhan/hantudoo)
- [-] Rent a car (the train is easier)
- [ ] Before leaving
    - [ ] Water the plants
    - [ ] Close all the windows
    - [ ] Leave a key with the neighbors
`;

/** Adds a list from .todo text and returns its id. */
export function addListFrom(doc: Doc, src: string, index?: number): string {
  const { name, items } = parseTodo(src);
  const list = createList(doc, name ?? 'List', index);
  insertNodes(doc, list.id, null, 0, items);
  return list.id;
}

export function seedDoc(): Doc {
  const doc = emptyDoc();
  addListFrom(doc, WELCOME);
  addListFrom(doc, EXAMPLE);
  // Show a folded branch in the example, so folding is visible from the start.
  for (const t of Object.values(doc.tasks)) if (t.text === 'Chargers') t.folded = true;
  return doc;
}
