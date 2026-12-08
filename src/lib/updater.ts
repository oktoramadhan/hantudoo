// In-app updates from GitHub Releases (Tauri updater plugin).
//
// The app asks https://github.com/oktoramadhan/hantudoo/releases/latest/download/latest.json
// what the newest version is. An update is only installed if its signature matches
// the public key built into the app (see plugins.updater in tauri.conf.json).

import { create } from 'zustand';
import { isTauri } from './platform';

export const APP_VERSION: string = __APP_VERSION__;

type Phase =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'latest' }
  | { kind: 'available'; version: string; notes: string; date: string | null }
  | { kind: 'downloading'; got: number; total: number | null }
  | { kind: 'restarting' }
  | { kind: 'error'; message: string }
  | { kind: 'unsupported' };

interface UpdateState {
  phase: Phase;
  /** Set by the quiet check at launch, so the status bar can offer the update. */
  available: string | null;
}

export const useUpdate = create<UpdateState>(() => ({ phase: { kind: 'idle' }, available: null }));
const set = (phase: Phase) => useUpdate.setState({ phase });

type Update = Awaited<ReturnType<typeof import('@tauri-apps/plugin-updater').check>>;
let pending: Update = null;

function describe(err: unknown): string {
  const text = String((err as Error)?.message ?? err);
  if (/404|not found|status code/i.test(text)) return 'No release has been published yet, or GitHub could not be reached.';
  if (/network|connect|dns|offline|timed out/i.test(text)) return 'Could not reach GitHub. Check your internet connection.';
  if (/signature/i.test(text)) return 'The update’s signature did not match, so it was not installed.';
  return text;
}

export async function checkForUpdate(quiet = false): Promise<void> {
  if (!isTauri) {
    if (!quiet) set({ kind: 'unsupported' });
    return;
  }
  if (!quiet) set({ kind: 'checking' });
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    pending = await check();
    if (pending) {
      useUpdate.setState({ available: pending.version });
      if (!quiet) set({ kind: 'available', version: pending.version, notes: pending.body ?? '', date: pending.date ?? null });
    } else {
      useUpdate.setState({ available: null });
      if (!quiet) set({ kind: 'latest' });
    }
  } catch (err) {
    if (!quiet) set({ kind: 'error', message: describe(err) });
  }
}

export async function installUpdate(): Promise<void> {
  if (!pending) return;
  let got = 0;
  let total: number | null = null;
  set({ kind: 'downloading', got, total });
  try {
    await pending.downloadAndInstall((ev) => {
      if (ev.event === 'Started') total = ev.data.contentLength ?? null;
      else if (ev.event === 'Progress') got += ev.data.chunkLength;
      set({ kind: 'downloading', got, total });
    });
    set({ kind: 'restarting' });
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (err) {
    set({ kind: 'error', message: describe(err) });
  }
}

/** A quiet check a few seconds after launch; it never interrupts you. */
export function checkQuietlySoon() {
  if (!isTauri) return;
  setTimeout(() => void checkForUpdate(true), 4000);
}
