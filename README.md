

https://github.com/user-attachments/assets/7304e6a6-cbd9-4ca0-977c-1bf9af28def2


# Hantudoo

A keyboard-first outliner for tasks. A desktop app for macOS, Windows and Linux, built with Tauri 2 + React.

## A quick tour

**Nested tasks.** Press ↩ for a new task, Tab to tuck it under the one above, ⌘. to fold a branch away.
Tags (`#travel`), links and counts like `1/3` show inline.

![A list with nested tasks, tags and a link](docs/screenshots/01-list.png)

**Zoom.** ⌘↓ goes in and ⌘↑ steps back out, through three levels.

1. **Framed task.** One task becomes the headline, its subtree sits below, and its siblings shrink to grey strips.
   ![Framing the task Pack](docs/screenshots/02-frame.png)
2. **Outline.** The list as an outline: top-level tasks are text, everything under them is a strip.
   ![A list as an outline](docs/screenshots/03-outline.png)
3. **Every list.** Each list as a column, a map you don't edit. Type a name to jump to a list.
   ![Every list as columns of strips](docs/screenshots/04-every-list.png)

**Only the list.** ⇧⌘D hides everything else and keeps the current task in the middle.

![Focus mode: only the list, in a centered column](docs/screenshots/05-focus.png)

**Two layouts.** Sidebar (default) or tabs in the title bar. A layout only changes navigation, not rows, keys or zoom.

![The tabs layout](docs/screenshots/06-tabs.png)

**⌘K shows every key.**

![The keyboard shortcuts sheet](docs/screenshots/07-shortcuts.png)

**Five palettes, light and dark.** Graphite, dark:

![Graphite dark palette](docs/screenshots/08-dark.png)

## Install

Get the file for your system from the
[latest release](https://github.com/oktoramadhan/hantudoo/releases/latest).

### Mac (Apple Silicon, M1 or later)

**Easiest: one line in Terminal.** Open Terminal (⌘ Space, type "Terminal"), paste this, press Return:

```bash
curl -fsSL https://raw.githubusercontent.com/oktoramadhan/hantudoo/main/install.sh | bash
```

It downloads the latest version into Applications and opens it, with no security prompt.
Run the same line again any time to reinstall. Your lists are kept.

**Or download the app.** Get the `.dmg` from the
[latest release](https://github.com/oktoramadhan/hantudoo/releases/latest), open it, and drag
Hantudoo into Applications. The first time you open it, macOS may say it can't verify Hantudoo:

1. Click **Done**.
2. Open **System Settings › Privacy & Security**.
3. Scroll down and click **Open Anyway** next to "Hantudoo was blocked", then **Open**.

You only do this once. After that, Hantudoo updates itself: **Settings › Check for updates**.

### Windows

**Easiest: one line in PowerShell.** Open PowerShell (press the Windows key, type
"PowerShell", press Enter), paste this and press Enter:

```powershell
irm https://raw.githubusercontent.com/oktoramadhan/hantudoo/main/install.ps1 | iex
```

It downloads the latest version, installs it for your user (no administrator password) and
opens it, with no security warning. Run the same line again any time to update or reinstall.
Your lists are kept.

**Or download the installer.** Get `Hantudoo_<version>_x64-setup.exe` from the release and
run it. Because it isn't signed with a paid certificate, Windows may say it protected your
PC: click **More info**, then **Run anyway**.

Hantudoo then updates itself like on a Mac.

### Linux

Download `Hantudoo_<version>_amd64.AppImage`, make it executable and run it:

```bash
chmod +x Hantudoo_*_amd64.AppImage && ./Hantudoo_*_amd64.AppImage
```

or install the `.deb` (`sudo apt install ./Hantudoo_*_amd64.deb`). Only the AppImage updates itself.

The Windows and Linux files appear on a release a few minutes after it's published,
once the build described under "Releases and updates" has finished.

Your lists are kept in a `.hantudoo` folder in your home folder on every system.
Shortcuts use **Ctrl** instead of ⌘ on Windows and Linux (Settings › All keys, or Ctrl+K,
lists them all). The Mac menu bar is only there on a Mac.

## Develop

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
3. Commit, push, and create a GitHub release tagged `v<version>`: attach the `.dmg`,
   `Hantudoo.app.tar.gz` and `latest.json` from `release/v<version>/`, and paste
   `release-notes.md` into the description, then publish it.
4. Publishing starts `.github/workflows/desktop-builds.yml`, which builds the Windows
   installer and the Linux files and adds them (and both systems) to the same release and
   its `latest.json`. It takes about 10 to 15 minutes; watch it under the repository's
   **Actions** tab.

One-time setup for step 4: in the repository's **Settings › Secrets and variables ›
Actions**, add a secret named `TAURI_SIGNING_PRIVATE_KEY` containing the contents of
`~/.tauri/hantudoo.key` (the same key the Mac build signs with). If a build ever needs to
be re-run, use **Actions › Windows and Linux builds › Run workflow** with the release tag.

The `.dmg` window (background, arrow, first-launch help) is drawn by
`scripts/dmg/make_background.py` and laid out by `scripts/dmg/settings.py`.
`npm run release:dmg` rebuilds just the `.dmg` from the last build.

Installed apps see the update as soon as the release is published.
