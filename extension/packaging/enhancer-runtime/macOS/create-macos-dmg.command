#!/bin/bash
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$HOME/Desktop/Keshav_Enhancer_macOS_Runtime.dmg"

if ! command -v hdiutil >/dev/null 2>&1; then
  echo "hdiutil was not found. Run this on macOS."
  exit 1
fi

hdiutil create -volname "Keshav Enhancer Runtime" -srcfolder "$ROOT/macOS" -ov -format UDZO "$OUT"
echo "DMG created:"
echo "$OUT"
