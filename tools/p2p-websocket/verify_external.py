#!/usr/bin/env python3
"""Record an authorized RLA TCP and observer check without printing its destination."""

import argparse
import errno
import getpass
import ipaddress
import json
import os
import re
import socket
import sys
import time
from urllib.request import ProxyHandler, Request, build_opener, urlopen

NETWORK = "rla-mainnet-1"
OFFICIAL_RPC = "https://go4pp.com/rede/rpc"
LOCAL = build_opener(ProxyHandler({}))


def reachability(ip, port):
    family = socket.AF_INET6 if ip.version == 6 else socket.AF_INET
    target = (str(ip), port, 0, 0) if ip.version == 6 else (str(ip), port)
    start = time.monotonic()
    status = "connected"
    try:
        with socket.socket(family, socket.SOCK_STREAM) as conn:
            conn.settimeout(6)
            conn.connect(target)
    except TimeoutError:
        status = "timeout"
    except OSError as error:
        os_code = getattr(error, "winerror", None) or error.errno
        status = {
            errno.EACCES: "local_access_denied",
            10013: "local_access_denied",
            errno.ECONNREFUSED: "refused",
            10061: "refused",
            errno.ENETUNREACH: "route_unavailable",
            errno.EHOSTUNREACH: "route_unavailable",
            10051: "route_unavailable",
            10065: "route_unavailable",
        }.get(os_code, "socket_error")
    return {"address_family": f"IPv{ip.version}", "status": status, "elapsed_ms": round((time.monotonic()-start)*1000)}


def parse_rpc(response):
    with response:
        body = response.read(2_097_153)
    if len(body) > 2_097_152:
        raise ValueError("diagnostic response exceeded size limit")
    return json.loads(body)["result"]


def local_rpc(port, path):
    return parse_rpc(LOCAL.open(f"http://127.0.0.1:{port}/{path}", timeout=6))


def official_block(height):
    request = Request(
        OFFICIAL_RPC,
        data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": "block", "params": {"height": str(height)}}).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Go4pp-RLA-Observer/0.7.0"},
        method="POST",
    )
    return parse_rpc(urlopen(request, timeout=8))


def observer_evidence(status, peers, block, canonical, peer_id):
    sync = status["sync_info"]
    local_header = block["block"]["header"]
    canonical_header = canonical["block"]["header"]
    height = int(sync["latest_block_height"])
    keys = ("app_hash", "validators_hash")
    chain_ok = all(
        item == NETWORK for item in (status["node_info"]["network"], local_header["chain_id"], canonical_header["chain_id"])
    )
    comparison = {key + "_matches": bool(local_header[key]) and local_header[key] == canonical_header[key] for key in keys}
    report = {
        "chain_id_matches": chain_ok,
        "height": height,
        "height_matches": height > 0 and int(local_header["height"]) == int(canonical_header["height"]) == height,
        "earliest_block_height": int(sync["earliest_block_height"]),
        "catching_up": sync["catching_up"],
        "voting_power": int(status["validator_info"]["voting_power"]),
        "expected_peer_connected": any(p["node_info"]["id"].lower() == peer_id for p in peers["peers"]),
        "block_hash_matches": bool(block["block_id"]["hash"]) and block["block_id"]["hash"] == canonical["block_id"]["hash"],
        **comparison,
    }
    report["native_observer_verified"] = (
        report["chain_id_matches"]
        and report["height_matches"]
        and report["earliest_block_height"] == 1
        and report["catching_up"] is False
        and report["voting_power"] == 0
        and report["expected_peer_connected"]
        and report["block_hash_matches"]
        and all(comparison.values())
    )
    return report


def port(value):
    result = int(value)
    if not 1 <= result <= 65535:
        raise argparse.ArgumentTypeError("expected TCP port between 1 and 65535")
    return result


def private_value(variable, prompt):
    value = os.environ.get(variable)
    if value is None:
        if not sys.stdin.isatty():
            raise ValueError("private input is unavailable")
        value = getpass.getpass(prompt)
    return value.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=26656, type=port)
    parser.add_argument("--local-rpc-port", type=port)
    parser.add_argument("--vantage", choices=("offsite", "same-site", "private-tunnel"), required=True)
    args = parser.parse_args()
    try:
        address = private_value("RLA_PROBE_TARGET", "Authorized target IP (hidden): ")
        if "%" in address:
            raise ValueError
        target = ipaddress.ip_address(address.strip("[]"))
        if not target.is_global:
            raise ValueError
    except (EOFError, ValueError):
        parser.error("an approved global IPv4 or IPv6 literal is required")
    report = {"vantage_operator_attestation": args.vantage, "tcp": reachability(target, args.port)}
    result = 2
    if report["tcp"]["status"] == "connected":
        result = 0
        if args.local_rpc_port:
            result = 2
            try:
                peer_id = private_value("RLA_PROBE_PEER_ID", "Expected CometBFT peer ID (hidden): ").lower()
                if not re.fullmatch(r"[0-9a-f]{40}", peer_id):
                    raise ValueError
                snapshot = local_rpc(args.local_rpc_port, "status")
                height = int(snapshot["sync_info"]["latest_block_height"])
                if height < 1:
                    raise ValueError
                peers = local_rpc(args.local_rpc_port, "net_info")
                block = local_rpc(args.local_rpc_port, f"block?height={height}")
                report["observer"] = observer_evidence(snapshot, peers, block, official_block(height), peer_id)
                if report["observer"]["native_observer_verified"]:
                    result = 0
            except (EOFError, OSError, ValueError, TypeError, KeyError):
                report["observer"] = {"native_observer_verified": False, "diagnostic": "rpc_or_input_unavailable"}
    report["externally_verified"] = (
        args.vantage == "offsite"
        and report.get("observer", {}).get("native_observer_verified", False)
    )
    print(json.dumps(report, separators=(",", ":"), sort_keys=True))
    return result


if __name__ == "__main__":
    raise SystemExit(main())
