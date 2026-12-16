#!/usr/bin/env bash
# Run as the PM2 owner, in /opt/keshav-velo/app. The bot uses the old source tree.
set -euo pipefail
umask 077
[ "$(pwd -P)" = /opt/keshav-velo/app ] && [ -w src/server.js ] && [ -f .env ] || {
  echo 'Run in the VPS API working directory as its owner.' >&2
  exit 1
}
[ "$(node -p 'process.versions.node.split(".")[0]')" = 22 ] || { echo 'Need Node 22'; exit 1; }
exec 9>.store-deploy.lock
flock -n 9 || { echo 'An update is already running.'; exit 1; }
source_dir=$(cd "$(dirname "$0")/.." && pwd -P)
mkdir -p .store-releases
release=$(mktemp -d "$PWD/.store-releases/api-XXXXXXXX")
cp -R "$source_dir/src" "$source_dir/admin" "$source_dir/ops" "$source_dir/package.json" "$source_dir/package-lock.json" "$release/"
cp -p src/server.js "$release/previous-server.js"
echo "Private release and backup directory: $release"
(cd "$release" && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
node "$release/ops/prepare.mjs"
port=$(cat "$release/port")
[[ "$port" =~ ^[0-9]+$ ]] || exit 1
cmp -s src/server.js "$release/previous-server.js" || { echo 'The API changed during setup.'; exit 1; }
printf 'import "../.store-releases/%s/src/server.js";\n' "$(basename "$release")" > "$release/entry.js"
node --check "$release/entry.js"
rollback() {
  trap - EXIT INT TERM
  echo 'New API failed its startup check. Restoring the previous entry point.' >&2
  cp -p "$release/previous-server.js" "$release/revert.js"
  mv "$release/revert.js" src/server.js
  pm2 restart keshav-license-api >/dev/null
  exit 1
}
trap rollback EXIT
trap 'exit 1' INT TERM
mv "$release/entry.js" src/server.js
pm2 restart keshav-license-api >/dev/null
node "$release/ops/check.mjs" "http://127.0.0.1:$port"
trap - EXIT INT TERM
echo 'API is online. Verifying the public reverse proxy.'
node "$release/ops/check.mjs" "https://api.keshavwithvelo.in"
