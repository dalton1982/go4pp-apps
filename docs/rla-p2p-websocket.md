# RLA public bootstrap connector 0.1.0

The connector lets a fresh RLA node dial the published Go4pp observer through HTTPS/WebSocket. The local connector exposes a TCP socket only on IPv4 loopback port 28556. It forwards RLA's native encrypted peer connection through `wss://go4pp.com/rede/p2p/wss`. CometBFT still verifies the expected remote node ID, genesis and chain history.

The public observer ID is `88d4f1204f85afe3ab6bfa672cf2ece05a473082`. Its secured local RPC interface stays on PC Cinema. The official genesis SHA-256 is `6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d`. [RLA downloads](https://go4pp.com/rede/docs/instalacao/?lang=en)

## Start on Linux or Windows

1. Extract the connector and the official RLA 0.7.0 executable for your operating system. Use Node.js 22 or later and Python 3.12 or later. Verify the archive and the official genesis. Keep any existing validator or wallet data in its original home.
2. From the extracted connector directory, run `npm ci --omit=dev --ignore-scripts` and then `npm start`. Keep this terminal running while the native node syncs.
3. Prepare a fresh node home with the native tool. Install the verified official genesis under `config/genesis.json`. Set the native peer to the observer ID followed by `@127.0.0.1:28556`. Keep the native RPC and peer listeners on loopback. The renderer in this archive produces a compatible observer configuration.

On Linux, assuming that `rla-chain` and the verified `genesis.json` are in the current directory, run these commands from a second terminal.

```bash
observer="$PWD/observer"
peer="$(cat peer-id.txt)"
bash prepare-observer-home.sh "$PWD/rla-chain" "$PWD/genesis.json" \
  "$PWD/render_config.py" "$observer" cinema 127.0.0.1 "$peer@127.0.0.1:28556"
./rla-chain rodar --home "$observer"
```

To verify a fresh sync while it runs, execute `python3 verify-wss-replay.py --peer "$(cat peer-id.txt)" --wait-seconds 960`. It checks the peer identity, block 1, zero voting power and three hashes against the official ledger. On Windows, use the same arguments for the bundled Python renderer and call the verified `rla-chain.exe` in a new folder.

The public entry uses HTTPS port 443. This archive supplies the client connector required by that transport. Direct public CometBFT TCP ingress on port 26656 is a separate deployment. The bridge caps simultaneous clients and can close busy or idle sessions. The stock node can reconnect through the running client when it next dials its persistent peer.
