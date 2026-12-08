# Hantudoo

A keyboard-first outliner for tasks. A macOS desktop app built with Tauri 2 + React.

## Run

```bash
npm install
npm run tauri dev      # native window, data in ~/.hantudoo/hantudoo.db
npm run dev            # browser only, data in localStorage (http://localhost:1420)
npm run tauri build    # .app / .dmg in src-tauri/target/release/bundle
```

## How it's built

| Part | What |
| --- | --- |
| Shell | Tauri 2 (Rust), overlay title bar, small native menu |
| UI | React 19 + TypeScript + Vite |
| State | Zustand store, Immer snapshots for undo/redo (`src/store.ts`) |
| Storage | SQLite via `rusqlite` (`src-tauri/src/lib.rs`), daily backup to `~/.hantudoo/backups` (last 30 kept) |
| Files | `.todo` import/export, Markdown checkbox format (`src/model/todo.ts`) |
| Fonts | Source Serif 4 (headings) + Figtree (UI), bundled for offline use |

Rows are a transparent `<textarea>` over a styled mirror of the same text, so tags and
links render inline while you edit them as plain text.

Zoom levels (⌘↓ in, ⌘↑ out): every list → outline → list → framed task.
⌘K shows every shortcut.
