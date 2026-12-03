#!/usr/bin/env python3
"""Verify stock RLA replay using a fixed HTTPS WebSocket bootstrap connector."""

import argparse
from datetime import datetime, timezone
import json
import os
import re
import time
from urllib.request import Request, urlopen

from verify_external import local_rpc, observer_evidence, official_block

NETWORK = "rla-mainnet-1"
GENESIS = "6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d"
SUMMARY = "https://go4pp.com/rede/api/resumo"
LOCAL_RPC = 27657


def official_height():
    request = Request(SUMMARY, headers={"User-Agent": "Go4pp-RLA-Offsite/0.1", "Cache-Control": "no-cache"})
    with urlopen(request, timeout=8) as response:
        if response.geturl() != SUMMARY:
            raise ValueError("unexpected RLA summary URL")
        raw = response.read(200_001)
        if len(raw) > 200_000:
            raise ValueError("RLA summary exceeded size limit")
    summary = json.loads(raw)
    chain = summary["cadeia"]
    if (summary["chain"], chain["rede"], chain["protocolo"], chain["genesis_file_sha256"]) != (
        NETWORK, NETWORK, 8, GENESIS
    ):
        raise ValueError("unexpected RLA chain identity")
    return int(chain["altura"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wait-seconds", type=int, required=True)
    parser.add_argument("--peer", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.peer) or not 0 <= args.wait_seconds <= 960:
        parser.error("an exact peer ID and a deadline within 960 seconds are required")
    deadline = time.monotonic() + args.wait_seconds
    target = official_height()
    report = {"native_observer_verified": False, "height": 0}
    last_progress = None
    while True:
        try:
            status = local_rpc(LOCAL_RPC, "status")
            sync = status["sync_info"]
            height = int(sync["latest_block_height"])
            report = {"native_observer_verified": False, "height": height}
            if height >= target and sync["catching_up"] is False:
                tip = official_height()
                if -1 <= tip - height <= 3:
                    report = observer_evidence(
                        status,
                        local_rpc(LOCAL_RPC, "net_info"),
                        local_rpc(LOCAL_RPC, f"block?height={height}"),
                        official_block(height),
                        args.peer,
                    )
                    report["public_ledger_height"] = tip
        except (KeyError, OSError, TypeError, ValueError):
            report["diagnostic"] = "chain_or_rpc_unavailable"
        if report["native_observer_verified"] or time.monotonic() >= deadline:
            report["transport"] = "public_wss_connector"
            report["confirming_host"] = "github-hosted" if os.environ.get("OFFSITE_RUNNER_KIND") == "github-hosted" else "manual"
            report["observed_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            print(json.dumps(report, sort_keys=True))
            return 0 if report["native_observer_verified"] else 2
        progress = report.get("height", 0) // 500
        if progress != last_progress:
            print(f"Observer replay reached height {report.get('height', 0)}.", flush=True)
            last_progress = progress
        time.sleep(min(5, max(0, deadline - time.monotonic())))


if __name__ == "__main__":
    raise SystemExit(main())
