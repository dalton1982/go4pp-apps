#!/usr/bin/env bash
set -euo pipefail
umask 077

if (( $# < 7 || $# > 9 )); then
  printf '%s\n' 'Usage: prepare-observer-home.sh BINARY GENESIS RENDERER NEW_HOME PROFILE BIND PEER [PEER ...]' >&2
  exit 2
fi

binary="$(realpath -e -- "$1")"
genesis="$(realpath -e -- "$2")"
renderer="$(realpath -e -- "$3")"
requested_home="$4"
profile="$5"
bind="$6"
shift 6

if [[ "$requested_home" != /* || "$requested_home" == */ || $(id -u) == 0 ]]; then
  printf '%s\n' 'Use an absolute new node home and run as its dedicated unprivileged owner.' >&2
  exit 2
fi
home_parent="$(realpath -e -- "$(dirname -- "$requested_home")")"
home="$home_parent/$(basename -- "$requested_home")"
if [[ ! -d "$home_parent" || -e "$home" || -L "$home" ]]; then
  printf '%s\n' 'The node home must be a new path. The parent directory must already exist.' >&2
  exit 2
fi

case "$profile" in
  public)
    p2p_port=26656
    rpc_port=26657
    if [[ "$bind" == *:* ]]; then
      advertised="[$bind]:$p2p_port"
    else
      advertised="$bind:$p2p_port"
    fi
    ;;
  cinema)
    p2p_port=27656
    rpc_port=27657
    advertised=""
    ;;
  *)
    printf '%s\n' 'The profile must be public or cinema.' >&2
    exit 2
    ;;
esac

if [[ ! -f "$binary" || ! -x "$binary" || ! -f "$genesis" || ! -f "$renderer" ]]; then
  printf '%s\n' 'The executable, genesis and configuration renderer must be reviewed local files.' >&2
  exit 2
fi
printf '%s  %s\n' \
  058a3c1cdba9d7b34fae436011b63f6f34ed65d8392ac645260e43b52b84cf80 "$binary" \
  6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d "$genesis" \
  77b12e9ccaf34e9b305cd7e5dc0d0a62e25982cdd7928ba421d79a3ab02a2b15 "$renderer" |
  sha256sum --check --strict --status

args=()
for peer in "$@"; do
  args+=(--peer "$peer")
done
config="$(python3 "$renderer" --profile "$profile" --genesis "$genesis" --bind "$bind" \
  --p2p-port "$p2p_port" --rpc-port "$rpc_port" --advertise "$advertised" "${args[@]}")"

stage="$(mktemp -d -- "$home_parent/.rla-observer.XXXXXXXX")"
if ! "$binary" preparar-validador-producao --home "$stage/node" --nome go4pp-bootstrap \
  > "$stage/preparation.log" 2>&1; then
  printf '%s\n' 'Node initialization failed. Review the private stage log as the node owner.' >&2
  exit 1
fi
install -m 0644 -- "$genesis" "$stage/node/config/genesis.json"
printf '%s\n' "$config" > "$stage/node/config/config.toml"

# GNU mv with no-clobber can return success if a second process wins the race.
mv -T --no-clobber -- "$stage/node" "$home"
if [[ -e "$stage/node" ]]; then
  printf '%s\n' 'A node home appeared during preparation. The existing home has been preserved.' >&2
  exit 1
fi
rm -- "$stage/preparation.log"
rmdir -- "$stage"
printf '%s\n' 'Prepared an isolated observer home. Start it after the network route has been approved.'
