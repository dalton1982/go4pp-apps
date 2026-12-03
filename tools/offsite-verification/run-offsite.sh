#!/usr/bin/env bash
set -euo pipefail
umask 077

[[ $# == 2 ]]
[[ $(id -u) != 0 ]]
kit="$(cd -- "$(dirname -- "$0")" && pwd -P)"
connector="$(cd -- "$1" && pwd -P)"
peer="$(cat -- "$2")"
[[ "$peer" =~ ^[a-f0-9]{40}$ ]]
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)'

stage="$(mktemp -d "${TMPDIR:-/tmp}/go4pp-rla-offsite.XXXXXXXX")"
cleanup() {
  local rc=$?
  trap - EXIT
  if [[ -n "${node_pid:-}" ]]; then
    kill "$node_pid" 2>/dev/null || true
    wait "$node_pid" 2>/dev/null || true
  fi
  if [[ -n "${connector_pid:-}" ]]; then
    kill "$connector_pid" 2>/dev/null || true
    wait "$connector_pid" 2>/dev/null || true
  fi
  [[ "$stage" == "${TMPDIR:-/tmp}/go4pp-rla-offsite."* ]] && rm -rf -- "$stage"
  return "$rc"
}
trap cleanup EXIT
cd "$stage"

release="https://go4pp.com/rede/downloads/0.7.0/go4pp-rla-node-0.7.0-linux-amd64.tar.gz"
curl -fsS --proto '=https' --connect-timeout 8 --max-time 30 "$release" -o node.tar.gz
curl -fsS --proto '=https' --connect-timeout 8 --max-time 30 https://go4pp.com/rede/genese-cinema.json -o genesis.json
printf '%s  %s\n' \
  8b224605dfef016a319bb203b2f1b6d1ad659930823ee265e0a3906ec34a5f15 node.tar.gz \
  6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d genesis.json \
  77b12e9ccaf34e9b305cd7e5dc0d0a62e25982cdd7928ba421d79a3ab02a2b15 "$kit/render_config.py" \
  03d0d96c19b3316d86c23759d8caf0502344915995d146aea968c2981a4640b5 "$kit/verify_external.py" \
  | sha256sum --check --strict --quiet

tar -xzf node.tar.gz rla-chain
printf '%s  %s\n' \
  058a3c1cdba9d7b34fae436011b63f6f34ed65d8392ac645260e43b52b84cf80 rla-chain | sha256sum --check --strict --quiet
test -x rla-chain

mkdir client
install -m 0600 -- "$connector/package.json" "$connector/package-lock.json" "$connector/connector.mjs" "$connector/transport.mjs" client/
(
  cd client
  node --input-type=module -e '
    import fs from "node:fs";
    const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
    const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
    if (Object.keys(manifest.dependencies).join() !== "ws" ||
        manifest.dependencies.ws !== "8.23.1" ||
        Object.keys(lock.packages).sort().join() !== ",node_modules/ws" ||
        lock.packages["node_modules/ws"].version !== "8.23.1" ||
        lock.packages["node_modules/ws"].resolved !== "https://registry.npmjs.org/ws/-/ws-8.23.1.tgz" ||
        !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(lock.packages["node_modules/ws"].integrity)) {
      process.exit(1);
    }'
  npm ci --ignore-scripts --no-audit --no-fund --omit=dev
)
if ! bash "$kit/prepare-observer-home.sh" "$stage/rla-chain" "$stage/genesis.json" "$kit/render_config.py" \
  "$stage/observer" cinema 127.0.0.1 "$peer@127.0.0.1:28556" >/dev/null 2>&1; then
  printf '%s\n' "Fresh observer setup failed." >&2
  exit 1
fi

node "$stage/client/connector.mjs" > "$stage/connector.log" 2>&1 &
connector_pid=$!
for attempt in {1..10}; do
  kill -0 "$connector_pid"
  if grep -q 'Go4pp P2P connector ready' "$stage/connector.log"; then break; fi
  sleep 1
done
grep -q 'Go4pp P2P connector ready' "$stage/connector.log"
"$stage/rla-chain" rodar --home "$stage/observer" > "$stage/observer.log" 2>&1 &
node_pid=$!

python3 -B "$kit/verify-wss-replay.py" --peer "$peer" --wait-seconds 960
