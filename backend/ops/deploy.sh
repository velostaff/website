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
# An interrupted release may already have built the native Node 22 bindings.
# Only reuse an explicitly selected, private install with identical manifests.
if [[ $# -eq 2 && "$1" = --reuse-deps && "$2" =~ ^api-[a-zA-Z0-9]{8}$ ]]; then
  previous="$PWD/.store-releases/$2"
  [[ -d "$previous" && -O "$previous" && ! -L "$previous" &&
     -d "$previous/node_modules" && -O "$previous/node_modules" && ! -L "$previous/node_modules" &&
     -f "$previous/port" ]] || { echo 'No verified dependency directory.' >&2; exit 1; }
  for manifest in package.json package-lock.json; do
    cmp -s "$previous/$manifest" "$release/$manifest" || { echo 'Dependencies changed.' >&2; exit 1; }
  done
  echo "Copying installed dependencies from $2"
  cp -a "$previous/node_modules" "$release/node_modules"
elif [[ $# -eq 0 ]]; then
  (cd "$release" && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
else
  echo 'Usage: deploy.sh [--reuse-deps api-XXXXXXXX]' >&2
  exit 1
fi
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
  node "$release/ops/check.mjs" "http://127.0.0.1:$port" --health-only
  exit 1
}
trap rollback EXIT
trap 'exit 1' INT TERM
echo 'Starting the new API. Waiting up to 60 seconds for local health.'
mv "$release/entry.js" src/server.js
pm2 restart keshav-license-api >/dev/null
node "$release/ops/check.mjs" "http://127.0.0.1:$port"
trap - EXIT INT TERM
echo 'API is online. Verifying the public reverse proxy.'
node "$release/ops/check.mjs" "https://api.keshavwithvelo.in"
