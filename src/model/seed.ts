import { createList, emptyDoc } from './doc';
import { insertNodes, parseTodo } from './todo';
import type { Doc } from './types';

const LISTS = [
  `# Today
- [ ] Buy groceries #errand
    - [x] Oat milk
    - [x] Coffee beans
    - [ ] Tomatoes
    - [ ] Fresh bread
- [x] Walk the dog
- [ ] Reply to the landlord
    - [ ] Ask about the radiator
    - [ ] Confirm the rent date
- [ ] Book a dentist appointment #health
- [ ] Plan Friday dinner
    - [x] Pick a recipe: [lemon pasta](https://example.com/lemon-pasta)
    - [ ] Invite the neighbors
    - [ ] Make dessert
        - [ ] Whip the cream
        - [x] Buy strawberries
- [-] Pick up the dry cleaning
- [x] Pay the electricity bill
- [ ] Return the library books #errand
- [ ] Go for an evening run #health`,
  `# Home
- [ ] Clean the kitchen
    - [x] Wipe the counters
    - [x] Empty the fridge
    - [ ] Descale the kettle
    - [ ] Mop the floor
- [ ] Fix the leaky tap #repair
    - [x] Buy a washer
    - [ ] Turn off the water
    - [ ] Swap the washer
- [-] Repaint the hallway
- [ ] Water the plants
- [ ] Sort the winter clothes
    - [ ] Donate what doesn't fit
    - [ ] Vacuum-pack the rest
- [x] Change the smoke alarm battery
- [ ] Tidy the hall closet
    - [ ] Shoes on the rack
    - [ ] Umbrellas in the stand
- [ ] Replace the porch light bulb #repair
- [x] Take out the recycling`,
  `# Weekend trip
- [ ] Pack #travel
    - [ ] Clothes
        - [x] Rain jacket
        - [ ] Warm sweater
        - [ ] Walking shoes
        - [ ] Two pairs of socks
    - [ ] Toiletries
        - [x] Toothbrush
        - [ ] Sunscreen
        - [ ] Travel bottles
            - [x] Shampoo
            - [ ] Lotion
    - [x] Chargers
        - [x] Phone
        - [x] Camera
- [x] Book the train #travel
- [x] Reserve the guesthouse
- [ ] Check [the train times](https://example.com/trains)
- [ ] Before leaving
    - [ ] Water the plants
    - [ ] Close all the windows
    - [ ] Leave a key with the neighbors`,
  `# Garden
- [ ] Spring planting
    - [ ] Tomatoes along the fence
    - [ ] Basil in pots
    - [x] Turn the compost
- [ ] Fix the gate hinge
- [x] Order seed potatoes
- [ ] Prune the apple tree
- [ ] Build a raised bed
    - [ ] Buy timber
    - [ ] Fill with soil`,
  `# Reading
- [ ] The Overstory
- [x] A Pattern Language
- [ ] Notes on the Synthesis of Form
    - [ ] Part one
    - [ ] Part two
- [ ] Return the borrowed poetry book
- [x] Finish the essay collection`,
  `# Someday
- [ ] Learn to sail
- [ ] Bake sourdough every week
- [ ] Walk the coast path
- [ ] Build a bookshelf
    - [ ] Sketch it
- [ ] Visit the northern lights
- [x] Try pottery`,
];

export function seedDoc(): Doc {
  const doc = emptyDoc();
  for (const src of LISTS) {
    const { name, items } = parseTodo(src);
    const list = createList(doc, name ?? 'List');
    insertNodes(doc, list.id, null, 0, items);
  }
  for (const t of Object.values(doc.tasks)) {
    if (t.text === 'Chargers' || t.text === 'Reply to the landlord') t.folded = true;
  }
  return doc;
}
