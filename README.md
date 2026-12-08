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

## Releases and updates

The app updates itself from GitHub Releases on
[oktoramadhan/hantudoo](https://github.com/oktoramadhan/hantudoo): Settings › Version ›
**Check for updates**, Hantudoo › **Check for Updates…**, or the "Update to x.y.z" button
that appears in the status bar after a quiet check at launch.

Updates are signed. The private key lives at `~/.tauri/hantudoo.key` (never commit it,
and back it up: without it you can't ship updates to existing installs). The public key
is in `src-tauri/tauri.conf.json` under `plugins.updater`.

To ship a new version:

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. `npm run release -- "What changed"` — builds and fills `release/v<version>/`.
3. Commit, push, and create a GitHub release tagged `v<version>` with every file from
   `release/v<version>/` attached (`latest.json`, `Hantudoo.app.tar.gz`, the `.dmg`).

Installed apps see the update as soon as the release is published.
