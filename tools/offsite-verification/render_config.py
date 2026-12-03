#!/usr/bin/env python3
"""Render a stock RLA 0.7.0 CometBFT observer configuration."""

import argparse
import hashlib
import ipaddress
import json
from pathlib import Path
import re
import sys

GENESIS_SHA256 = "6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d"
NODE_ID = re.compile(r"[0-9a-f]{40}")
DNS_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.I)


def port_number(value):
    if not re.fullmatch(r"[0-9]{1,5}", value) or not 1 <= int(value) <= 65535:
        raise ValueError("port must be between 1 and 65535")
    return int(value)


def host_and_port(value):
    if "%" in value:
        raise ValueError("use an IPv6 address without an interface scope suffix")
    host, colon, port = value.rpartition(":")
    if not colon:
        raise ValueError("address must include a TCP port")
    if host.startswith("[") and host.endswith("]"):
        ipaddress.IPv6Address(host[1:-1])
    else:
        labels = host.split(".")
        if len(host) > 253 or len(labels) < 2 or not all(DNS_LABEL.fullmatch(x) for x in labels):
            raise ValueError("address must use an IPv4 address, DNS name or bracketed IPv6")
        if all(label.isdigit() for label in labels):
            ipaddress.IPv4Address(host)
    return host.lower(), port_number(port)


def checked_genesis(path):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != GENESIS_SHA256:
        raise ValueError("genesis SHA-256 differs from the approved RLA mainnet pin")
    genesis = json.loads(raw)
    if (genesis["chain_id"], str(genesis["consensus_params"]["version"]["app"])) != ("rla-mainnet-1", "8"):
        raise ValueError("genesis chain ID or protocol differs from the approved values")


def render(profile, bind, port, rpc_port, advertise, peers):
    if "%" in bind:
        raise ValueError("bind IP must omit the IPv6 interface scope suffix")
    addr = ipaddress.ip_address(bind)
    if addr.is_unspecified or addr.is_multicast or addr.is_link_local or addr.is_reserved:
        raise ValueError("P2P must bind to a single local IP address")
    if profile == "cinema":
        if not addr.is_loopback or advertise:
            raise ValueError("Cinema relay must bind to loopback with no advertised endpoint")
    elif addr.is_loopback or not advertise:
        raise ValueError("public archive needs a dedicated non-loopback P2P address and advertised endpoint")

    external = ""
    if advertise:
        host, external_port = host_and_port(advertise)
        try:
            advertised_ip = ipaddress.ip_address(host.strip("[]"))
        except ValueError:
            advertised_ip = None
        if advertised_ip and not advertised_ip.is_global:
            raise ValueError("advertised IP must be globally routable")
        external = f"{host}:{external_port}"

    if port == rpc_port:
        raise ValueError("P2P and local RPC must use separate ports")
    parsed = {}
    for item in peers:
        node, _, endpoint = item.partition("@")
        if not NODE_ID.fullmatch(node) or node in parsed:
            raise ValueError("each peer must have a distinct 40-character lowercase hex node ID")
        host, peer_port = host_and_port(endpoint)
        parsed[node] = f"{host}:{peer_port}"
    if not 1 <= len(parsed) <= 3:
        raise ValueError("supply between one and three approved persistent peers")
    peer_list = ",".join(f"{node}@{endpoint}" for node, endpoint in parsed.items())

    bind_host = f"[{addr}]" if addr.version == 6 else str(addr)
    quote = json.dumps
    return f"""moniker = {quote("rla-cinema-relay" if profile == "cinema" else "rla-public-bootstrap")}
log_level = "*:error"
priv_validator_laddr = ""

[rpc]
laddr = "tcp://127.0.0.1:{rpc_port}"
grpc_laddr = ""
pprof_laddr = ""
unsafe = false
max_open_connections = 8

[p2p]
laddr = "tcp://{bind_host}:{port}"
external_address = {quote(external)}
seeds = ""
persistent_peers = {quote(peer_list)}
unconditional_peer_ids = ""
private_peer_ids = ""
addr_book_strict = {str(profile == "public").lower()}
pex = false
seed_mode = false
allow_duplicate_ip = false
max_num_inbound_peers = {12 if profile == "public" else 0}
max_num_outbound_peers = 0
persistent_peers_max_dial_period = "30s"
send_rate = 1048576
recv_rate = 1048576

[mempool]
broadcast = false

[statesync]
enable = false

[consensus]
timeout_commit = "10s"

[tx_index]
indexer = "null"

[instrumentation]
prometheus = false
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=("cinema", "public"), required=True)
    parser.add_argument("--genesis", type=Path, required=True)
    parser.add_argument("--bind", required=True, help="single assigned P2P listener IP without brackets")
    parser.add_argument("--p2p-port", default="26656")
    parser.add_argument("--rpc-port", default="26657")
    parser.add_argument("--advertise", default="", help="public hostname:port or [IPv6]:port")
    parser.add_argument("--peer", action="append", required=True, help="trusted node-id@host:port")
    args = parser.parse_args()
    try:
        checked_genesis(args.genesis)
        result = render(
            args.profile, args.bind, port_number(args.p2p_port), port_number(args.rpc_port), args.advertise, args.peer
        )
    except (KeyError, OSError, ValueError) as error:
        parser.error(str(error))
    sys.stdout.write(result)


if __name__ == "__main__":
    main()
