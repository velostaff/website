#!/bin/bash
set -e

PACKAGE_ROOT="$(cd "$(dirname "$0")" && pwd)"
USER_TARGET="$HOME/Library/Application Support/Adobe/CEP/extensions/KESHAVWITHVELO"
SYSTEM_TARGET="/Library/Application Support/Adobe/CEP/extensions/KESHAVWITHVELO"

echo ""
echo "Keshav With Velo Enhancer Runtime - macOS Installer"
echo ""

if [ -d "$USER_TARGET" ]; then
  TARGET="$USER_TARGET"
elif [ -d "$SYSTEM_TARGET" ]; then
  TARGET="$SYSTEM_TARGET"
else
  echo "Extension folder not found."
  echo "Checked:"
  echo "  $USER_TARGET"
  echo "  $SYSTEM_TARGET"
  exit 1
fi

check_file() {
  if [ ! -e "$PACKAGE_ROOT/$1" ]; then
    echo "Missing package file: $1"
    exit 1
  fi
}

check_file "bin/ffmpeg/ffmpeg"
check_file "bin/ffmpeg/ffprobe"
check_file "enhancer/realesrgan/macos/realesrgan-ncnn-vulkan"
check_file "enhancer/realesrgan/macos/models"

copy_dir() {
  SRC="$PACKAGE_ROOT/$1"
  DST="$TARGET/$1"
  mkdir -p "$DST"
  cp -R "$SRC"/. "$DST"/
}

if [[ "$TARGET" == /Library/* ]]; then
  sudo mkdir -p "$TARGET/bin/ffmpeg" "$TARGET/enhancer/realesrgan/macos"
  sudo cp -R "$PACKAGE_ROOT/bin/ffmpeg/." "$TARGET/bin/ffmpeg/"
  sudo cp -R "$PACKAGE_ROOT/enhancer/realesrgan/macos/." "$TARGET/enhancer/realesrgan/macos/"
  sudo chmod +x "$TARGET/bin/ffmpeg/ffmpeg" "$TARGET/bin/ffmpeg/ffprobe" "$TARGET/enhancer/realesrgan/macos/realesrgan-ncnn-vulkan"
else
  copy_dir "bin/ffmpeg"
  copy_dir "enhancer/realesrgan/macos"
  chmod +x "$TARGET/bin/ffmpeg/ffmpeg" "$TARGET/bin/ffmpeg/ffprobe" "$TARGET/enhancer/realesrgan/macos/realesrgan-ncnn-vulkan"
fi

echo ""
echo "Done. Enhancer runtime installed."
echo "Restart After Effects / reload the extension."
echo ""
