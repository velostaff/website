#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
EXT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$EXT_DIR"

REAL_ESRGAN_URL="https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip"
YTDLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos"

info() { printf "\n== %s\n" "$1"; }
ok() { printf "[OK] %s\n" "$1"; }
warn() { printf "[WARN] %s\n" "$1"; }
fail() { printf "[ERROR] %s\n" "$1" >&2; exit 1; }

need_cmd() {
  command -v "$1" >/dev/null 2>&1
}

repair_extension_permissions() {
  info "Checking extension folder permissions"
  if chmod -R u+rwX "$EXT_DIR" 2>/dev/null; then
    ok "Extension folder is writable"
    return
  fi

  warn "Some files need admin permission before requirements can be installed."
  echo "macOS may ask for your password now."
  sudo chown -R "$(id -un)":admin "$EXT_DIR"
  sudo chmod -R u+rwX "$EXT_DIR"
  ok "Extension folder permissions repaired"
}

ensure_dir() {
  mkdir -p "$1"
}

ensure_homebrew() {
  if need_cmd brew; then
    ok "Homebrew found: $(command -v brew)"
    return
  fi

  info "Installing Homebrew"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

  if [ -x /opt/homebrew/bin/brew ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
  elif [ -x /usr/local/bin/brew ]; then
    eval "$(/usr/local/bin/brew shellenv)"
  fi

  need_cmd brew || fail "Homebrew install finished but brew is still not available in PATH."
}

brew_install_if_missing() {
  local formula="$1"
  local binary="${2:-$1}"
  if need_cmd "$binary"; then
    ok "$binary found: $(command -v "$binary")"
    return
  fi
  info "Installing $formula with Homebrew"
  brew install "$formula"
}

download_file() {
  local url="$1"
  local out="$2"
  ensure_dir "$(dirname "$out")"
  curl -L --fail --retry 3 --connect-timeout 20 -o "$out" "$url"
}

copy_or_download_ffmpeg() {
  info "Setting up bundled FFmpeg"
  ensure_dir "$EXT_DIR/bin/ffmpeg"

  local ffmpeg_bin=""
  local ffprobe_bin=""
  ffmpeg_bin="$(command -v ffmpeg || true)"
  ffprobe_bin="$(command -v ffprobe || true)"

  [ -n "$ffmpeg_bin" ] || fail "ffmpeg was not found after Homebrew install."
  [ -n "$ffprobe_bin" ] || fail "ffprobe was not found after Homebrew install."

  cp "$ffmpeg_bin" "$EXT_DIR/bin/ffmpeg/ffmpeg"
  cp "$ffprobe_bin" "$EXT_DIR/bin/ffmpeg/ffprobe"
  chmod +x "$EXT_DIR/bin/ffmpeg/ffmpeg" "$EXT_DIR/bin/ffmpeg/ffprobe"
  xattr -dr com.apple.quarantine "$EXT_DIR/bin/ffmpeg" 2>/dev/null || true

  "$EXT_DIR/bin/ffmpeg/ffmpeg" -version | head -n 1
  "$EXT_DIR/bin/ffmpeg/ffprobe" -version | head -n 1
  ok "Bundled FFmpeg ready"
}

setup_ytdlp() {
  info "Setting up bundled yt-dlp"
  ensure_dir "$EXT_DIR/bin/yt-dlp"
  if [ -x "$EXT_DIR/bin/yt-dlp/yt-dlp" ]; then
    "$EXT_DIR/bin/yt-dlp/yt-dlp" --update-to nightly || warn "yt-dlp nightly update failed; continuing with installed yt-dlp."
    "$EXT_DIR/bin/yt-dlp/yt-dlp" --version
    ok "Bundled yt-dlp ready"
    return
  fi
  download_file "$YTDLP_URL" "$EXT_DIR/bin/yt-dlp/yt-dlp"
  chmod +x "$EXT_DIR/bin/yt-dlp/yt-dlp"
  xattr -d com.apple.quarantine "$EXT_DIR/bin/yt-dlp/yt-dlp" 2>/dev/null || true
  "$EXT_DIR/bin/yt-dlp/yt-dlp" --update-to nightly || warn "yt-dlp nightly update failed; continuing with downloaded yt-dlp."
  "$EXT_DIR/bin/yt-dlp/yt-dlp" --version
  ok "Bundled yt-dlp ready"
}

setup_realesrgan() {
  info "Setting up bundled Real-ESRGAN for macOS"
  local real_dir="$EXT_DIR/enhancer/realesrgan/macos"
  if [ -x "$real_dir/realesrgan-ncnn-vulkan" ] && [ -f "$real_dir/models/realesrgan-x4plus.param" ] && [ -f "$real_dir/models/realesrgan-x4plus.bin" ]; then
    ok "Bundled Real-ESRGAN ready"
    return
  fi
  local tmp_dir
  tmp_dir="$(mktemp -d)"
  KWV_REALESRGAN_TMP="$tmp_dir"
  trap 'rm -rf "${KWV_REALESRGAN_TMP:-}"' EXIT

  download_file "$REAL_ESRGAN_URL" "$tmp_dir/realesrgan-macos.zip"
  unzip -q -o "$tmp_dir/realesrgan-macos.zip" -d "$tmp_dir/extract"

  ensure_dir "$real_dir"
  local package_dir
  package_dir="$(find "$tmp_dir/extract" -type f -name "realesrgan-ncnn-vulkan" -print -quit | xargs dirname)"
  [ -n "$package_dir" ] && [ -d "$package_dir" ] || fail "Could not find realesrgan-ncnn-vulkan in downloaded macOS package."

  cp -R "$package_dir/." "$real_dir/"
  chmod +x "$real_dir/realesrgan-ncnn-vulkan"
  xattr -dr com.apple.quarantine "$real_dir" 2>/dev/null || true

  [ -x "$real_dir/realesrgan-ncnn-vulkan" ] || fail "Real-ESRGAN macOS executable was not installed."
  [ -f "$real_dir/models/realesrgan-x4plus.param" ] || fail "Real-ESRGAN x4plus model param missing."
  [ -f "$real_dir/models/realesrgan-x4plus.bin" ] || fail "Real-ESRGAN x4plus model bin missing."
  ok "Bundled Real-ESRGAN ready"
}

setup_npm_packages() {
  info "Installing extension npm packages"
  need_cmd node || fail "Node.js is not available."
  need_cmd npm || fail "npm is not available."

  node --version
  npm --version

  npm config set ignore-scripts false

  if [ -f "$EXT_DIR/package-lock.json" ]; then
    npm ci --include=optional --foreground-scripts
  else
    npm install --include=optional --foreground-scripts
  fi

  npm install --include=optional --foreground-scripts sharp@0.32.6 onnxruntime-node@1.17.3 esbuild@0.28.1 protobufjs adm-zip @imgly/background-removal @imgly/background-removal-node onnxruntime-web
  npm approve-scripts sharp || true
  npm approve-scripts onnxruntime-node || true
  npm approve-scripts esbuild || true
  npm approve-scripts protobufjs || true
  npm rebuild sharp onnxruntime-node esbuild protobufjs --foreground-scripts || warn "npm rebuild reported an issue; continuing because packages may still be usable."
  node -e "require('sharp'); console.log('sharp ok')"
  node -e "require('onnxruntime-node'); console.log('onnxruntime-node ok')"
  ok "npm packages ready"
}

setup_audio_ai() {
  info "Installing Audio Cleaner / Vocal Remover Python requirements"
  local audio_dir="$EXT_DIR/bin/audio"
  [ -f "$audio_dir/requirements.txt" ] || { warn "bin/audio/requirements.txt missing; skipping audio AI setup."; return; }

  local python_bin
  python_bin="$(command -v python3.11 || command -v python3 || true)"
  [ -n "$python_bin" ] || fail "python3 was not found after setup."

  "$python_bin" -m venv "$audio_dir/.venv"
  "$audio_dir/.venv/bin/python" -m pip install --upgrade pip
  "$audio_dir/.venv/bin/python" -m pip install -r "$audio_dir/requirements.txt"
  "$audio_dir/.venv/bin/python" -m demucs --help >/dev/null || warn "Demucs help check failed; installation may still work from the extension."
  ok "Audio AI Python environment ready"
}

verify_file() {
  local path="$1"
  [ -e "$path" ] && ok "$path" || fail "Missing $path"
}

verify_npm_package() {
  local package_name="$1"
  node -e "require.resolve('$package_name')" >/dev/null 2>&1 && ok "npm $package_name" || fail "Missing npm package: $package_name"
}

final_verify() {
  info "Final verification"
  verify_file "$EXT_DIR/bin/ffmpeg/ffmpeg"
  verify_file "$EXT_DIR/bin/ffmpeg/ffprobe"
  verify_file "$EXT_DIR/bin/yt-dlp/yt-dlp"
  verify_file "$EXT_DIR/enhancer/realesrgan/macos/realesrgan-ncnn-vulkan"
  verify_file "$EXT_DIR/enhancer/realesrgan/macos/models/realesrgan-x4plus.param"
  verify_file "$EXT_DIR/enhancer/realesrgan/macos/models/realesrgan-x4plus.bin"
  verify_file "$EXT_DIR/bin/audio/.venv/bin/python"

  "$EXT_DIR/bin/ffmpeg/ffmpeg" -version | head -n 1
  "$EXT_DIR/bin/ffmpeg/ffprobe" -version | head -n 1
  "$EXT_DIR/bin/yt-dlp/yt-dlp" --version
  "$EXT_DIR/bin/yt-dlp/yt-dlp" --simulate --no-playlist --no-warnings --ffmpeg-location "$EXT_DIR/bin/ffmpeg/ffmpeg" -f "bestaudio/best" "https://www.youtube.com/watch?v=jNQXAC9IVRw" >/dev/null || warn "YouTube MP3 engine smoke test failed. Public YouTube audio may need a newer yt-dlp or network access."
  "$EXT_DIR/enhancer/realesrgan/macos/realesrgan-ncnn-vulkan" -h >/dev/null 2>&1 || warn "Real-ESRGAN help returned non-zero; binary is present and executable."

  verify_npm_package sharp
  verify_npm_package onnxruntime-node
  verify_npm_package esbuild
  verify_npm_package protobufjs
  verify_npm_package adm-zip
  verify_npm_package @imgly/background-removal
  verify_npm_package @imgly/background-removal-node
  verify_npm_package onnxruntime-web

  node --check "$EXT_DIR/js/main.js"
  node -e "const fs=require('fs'); new Function(fs.readFileSync('$EXT_DIR/jsx/hostscript.jsx','utf8'));"
  ok "JS and JSX syntax checks passed"
}

info "Keshav Velo macOS requirements installer"
echo "Extension: $EXT_DIR"

repair_extension_permissions
ensure_homebrew
brew_install_if_missing node node
brew_install_if_missing python@3.11 python3.11
brew_install_if_missing ffmpeg ffmpeg
brew_install_if_missing curl curl
brew_install_if_missing unzip unzip

copy_or_download_ffmpeg
setup_ytdlp
setup_realesrgan
setup_npm_packages
setup_audio_ai
final_verify

echo ""
echo "Done. Fully quit After Effects, reopen it, then open Keshav Velo Tools."
echo ""
read -r -p "Press Enter to close..."
