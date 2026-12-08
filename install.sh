#!/bin/bash
# Installs (or updates) Hantudoo from the latest GitHub release.
#
#   curl -fsSL https://raw.githubusercontent.com/oktoramadhan/hantudoo/main/install.sh | bash
#
# What it does: downloads the latest Hantudoo.app, puts it in /Applications
# (or ~/Applications if /Applications isn't writable), and opens it.
# Your lists live in ~/.hantudoo and are never touched.
#
# Options (environment variables):
#   HANTUDOO_INSTALL_DIR=/some/dir   install somewhere else
#   HANTUDOO_NO_OPEN=1               don't open the app afterwards

set -euo pipefail

REPO="oktoramadhan/hantudoo"
URL="https://github.com/$REPO/releases/latest/download/Hantudoo.app.tar.gz"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "Hantudoo is a Mac app; this installer only runs on macOS."
[ "$(uname -m)" = "arm64" ] || fail "This release is built for Apple Silicon Macs (M1 and later)."

if [ -n "${HANTUDOO_INSTALL_DIR:-}" ]; then
  DEST="$HANTUDOO_INSTALL_DIR"
elif [ -w /Applications ]; then
  DEST="/Applications"
else
  DEST="$HOME/Applications"
fi
mkdir -p "$DEST"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

say "Downloading Hantudoo…"
curl -fL --progress-bar "$URL" -o "$TMP/Hantudoo.app.tar.gz" || fail "Download failed. Check your internet connection and try again."
tar -xzf "$TMP/Hantudoo.app.tar.gz" -C "$TMP" || fail "The download looks incomplete. Please try again."
[ -d "$TMP/Hantudoo.app" ] || fail "The download didn't contain Hantudoo.app."
codesign --verify --deep --strict "$TMP/Hantudoo.app" 2>/dev/null || fail "Hantudoo's signature didn't check out, so it wasn't installed."

# Close a running copy so it can be replaced.
if pgrep -x hantudoo >/dev/null 2>&1; then
  say "Closing the running Hantudoo…"
  osascript -e 'tell application "Hantudoo" to quit' >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -x hantudoo >/dev/null 2>&1 || break; sleep 0.5; done
fi

rm -rf "$DEST/Hantudoo.app"
mv "$TMP/Hantudoo.app" "$DEST/Hantudoo.app"

VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$DEST/Hantudoo.app/Contents/Info.plist" 2>/dev/null || echo '')"
say "Hantudoo ${VERSION} is installed in $DEST."

if [ -z "${HANTUDOO_NO_OPEN:-}" ]; then
  open "$DEST/Hantudoo.app"
fi
