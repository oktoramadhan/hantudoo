#!/usr/bin/env node
// Builds a signed release and gathers what to upload to GitHub Releases.
//
//   npm run release -- "What changed in this version"
//
// Output: release/v<version>/
//   Hantudoo_<version>_<arch>.dmg   – for people downloading the app
//   Hantudoo.app.tar.gz             – what the in-app updater downloads
//   latest.json                     – tells the updater the newest version
//
// The private signing key is read from ~/.tauri/hantudoo.key (or TAURI_KEY_PATH)
// and is never copied into the project.

import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const REPO = 'oktoramadhan/hantudoo';
const root = new URL('..', import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const version = read('package.json').version;
const tauriVersion = read('src-tauri/tauri.conf.json').version;
const cargoVersion = readFileSync(join(root, 'src-tauri/Cargo.toml'), 'utf8').match(/^version = "(.+)"/m)?.[1];
if (version !== tauriVersion || version !== cargoVersion) {
  console.error(`Versions differ: package.json ${version}, tauri.conf.json ${tauriVersion}, Cargo.toml ${cargoVersion}. Make them match first.`);
  process.exit(1);
}

const keyPath = process.env.TAURI_KEY_PATH ?? join(homedir(), '.tauri', 'hantudoo.key');
if (!existsSync(keyPath)) {
  console.error(`Signing key not found at ${keyPath}.`);
  process.exit(1);
}

const notes = process.argv[2] ?? `Hantudoo ${version}`;
console.log(`Building Hantudoo ${version}…`);
execSync('npm run tauri build', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    // Skips the Finder (AppleScript) styling of the .dmg window, which needs
    // automation permission; the .dmg is otherwise the same.
    CI: 'true',
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(keyPath, 'utf8'),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
  },
});

const bundle = join(root, 'src-tauri/target/release/bundle');
const out = join(root, 'release', `v${version}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const archive = 'Hantudoo.app.tar.gz';
copyFileSync(join(bundle, 'macos', archive), join(out, archive));
const signature = readFileSync(join(bundle, 'macos', `${archive}.sig`), 'utf8').trim();
const dmg = readdirSync(join(bundle, 'dmg')).find((f) => f.endsWith('.dmg') && f.includes(version));
if (dmg) copyFileSync(join(bundle, 'dmg', dmg), join(out, dmg));

const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
const latest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    [`darwin-${arch}`]: {
      signature,
      url: `https://github.com/${REPO}/releases/download/v${version}/${archive}`,
    },
  },
};
writeFileSync(join(out, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');

console.log(`\nReady in release/v${version}/:`);
for (const f of readdirSync(out)) console.log(`  ${f}`);
console.log(`\nUpload all of them to a GitHub release tagged v${version} on ${REPO}.`);
