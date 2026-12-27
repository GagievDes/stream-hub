#!/usr/bin/env bash
# Copy Lumina source into the Windows home folder (no node_modules).
# Run from WSL:  bash scripts/sync-to-windows.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

git pull --ff-only || git pull || true

WIN_USER="${1:-}"
if [[ -z "$WIN_USER" ]]; then
  WIN_USER="$(cmd.exe /c "echo %USERNAME%" 2>/dev/null | tr -d '\r' | tr -d ' ')"
fi
if [[ -z "$WIN_USER" || ! -d "/mnt/c/Users/$WIN_USER" ]]; then
  echo "Could not find Windows user folder. Pass your Windows username:"
  echo "  bash scripts/sync-to-windows.sh davit"
  exit 1
fi

DEST="/mnt/c/Users/$WIN_USER/stream-hub"
echo "Syncing to $DEST ..."

mkdir -p "$DEST"
# Drop broken installs copied from WSL earlier
rm -rf "$DEST/node_modules" "$DEST/.next"

# Plain tar — no rsync required
tar -cf - \
  --exclude=./node_modules \
  --exclude=./.next \
  --exclude=./.git \
  --exclude=./.env.local \
  --exclude=./dist \
  --exclude=./android/.gradle \
  --exclude=./android/app/build \
  --exclude=./out \
  . | tar -C "$DEST" -xf -

# Bring over this machine's .env.local when Windows does not have one yet.
if [[ -f .env.local && ! -f "$DEST/.env.local" ]]; then
  cp .env.local "$DEST/.env.local"
fi

if [[ ! -f "$DEST/.env.local" ]]; then
  echo
  echo "TMDB_API_KEY is not set on the Windows copy."
  echo "Copy .env.example to .env.local in:"
  echo "  C:\\Users\\$WIN_USER\\stream-hub"
  echo "and set TMDB_API_KEY before you start the app."
fi

echo
echo "Done. On Windows, open File Explorer to:"
echo "  C:\\Users\\$WIN_USER\\stream-hub"
echo "and double-click start-app.bat"
echo
