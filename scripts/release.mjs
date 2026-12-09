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

const args = process.argv.slice(2);
const dmgOnly = args.includes('--dmg-only');
const notes = args.find((a) => !a.startsWith('--')) ?? `Hantudoo ${version}`;
const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
const bundle = join(root, 'src-tauri/target/release/bundle');
const app = join(bundle, 'macos', 'Hantudoo.app');
const out = join(root, 'release', `v${version}`);
const archive = 'Hantudoo.app.tar.gz';
const dmgName = `Hantudoo_${version}_${arch}.dmg`;

if (!dmgOnly) {
  console.log(`Building Hantudoo ${version}…`);
  // Only the .app (plus the signed update archive); the .dmg is made below.
  execSync('npm run tauri build -- --bundles app', {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      TAURI_SIGNING_PRIVATE_KEY: readFileSync(keyPath, 'utf8'),
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
    },
  });
  rmSync(out, { recursive: true, force: true });
}
mkdirSync(out, { recursive: true });

// ── The disk image: a guided window (background, arrow, first-launch help) made
//    with dmgbuild, which needs no Finder automation. Set up once in .venv-release.
const venv = join(root, '.venv-release');
const dmgbuild = join(venv, 'bin', 'dmgbuild');
if (!existsSync(dmgbuild)) {
  console.log('Setting up dmgbuild (first time only)…');
  execSync(`python3 -m venv "${venv}"`, { stdio: 'inherit' });
  execSync(`"${join(venv, 'bin', 'pip')}" install -q --disable-pip-version-check dmgbuild`, { stdio: 'inherit' });
}
console.log('Making the disk image…');
rmSync(join(out, dmgName), { force: true });
execSync(`"${dmgbuild}" -s scripts/dmg/settings.py -D app="${app}" -D root="${root}" "Hantudoo" "${join(out, dmgName)}"`, {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
});

if (!dmgOnly) {
  copyFileSync(join(bundle, 'macos', archive), join(out, archive));
  const signature = readFileSync(join(bundle, 'macos', `${archive}.sig`), 'utf8').trim();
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
}

// ── Text for the GitHub release page (copy it into the description box; don't upload it).
writeFileSync(
  join(out, 'release-notes.md'),
  `${notes}

## Install

**Easiest — one line in Terminal** (no security prompt):

\`\`\`
curl -fsSL https://raw.githubusercontent.com/${REPO}/main/install.sh | bash
\`\`\`

**Or download** \`${dmgName}\` below, open it, and drag Hantudoo into Applications.
The first time you open it, macOS may say it can't verify Hantudoo: click **Done**,
then open **System Settings › Privacy & Security**, scroll down and click **Open Anyway**.
You only do this once.

**Windows, one line in PowerShell:**

\`\`\`
irm https://raw.githubusercontent.com/${REPO}/main/install.ps1 | iex
\`\`\`

Or download \`Hantudoo_${version}_x64-setup.exe\` (added a few minutes after this release is
published) and run it; if Windows says it protected your PC, click **More info**, then **Run anyway**.

**Linux:** \`Hantudoo_${version}_amd64.AppImage\` (run \`chmod +x\` on it, then open it) or the \`.deb\`, also added a few minutes after publishing.

Already using Hantudoo? It updates itself: **Settings › Check for updates**.

The Mac download is for Apple Silicon (M1 or later).
`,
);

console.log(`\nReady in release/v${version}/:`);
for (const f of readdirSync(out)) console.log(`  ${f}`);
console.log(
  dmgOnly
    ? `\nReplace the .dmg on the v${version} GitHub release with the new one.`
    : `\nUpload the .dmg, ${archive} and latest.json to a GitHub release tagged v${version} on ${REPO},\nand paste release-notes.md into its description.`,
);
