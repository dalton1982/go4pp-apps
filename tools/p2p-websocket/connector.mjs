import { createServer } from "node:net";
import WebSocket from "ws";
import { connectByteStreams, P2P_PATH, P2P_PROTOCOL, WS_LIMITS } from "./transport.mjs";

const CONNECTOR_ADDRESS = "127.0.0.1";
const CONNECTOR_PORT = 28556;
const ENDPOINT = `wss://go4pp.com${P2P_PATH}`;
let active = false;

const server = createServer({ pauseOnConnect: true, highWaterMark: 64 * 1024 }, tcp => {
  if (active) {
    tcp.destroy();
    return;
  }

  active = true;
  const ws = new WebSocket(ENDPOINT, P2P_PROTOCOL, {
    ...WS_LIMITS,
    followRedirects: false,
    handshakeTimeout: 8_000,
    rejectUnauthorized: true,
  });
  tcp.once("close", () => {
    active = false;
    ws.terminate();
  });
  tcp.on("error", () => tcp.destroy());
  ws.on("error", () => {
    process.stderr.write("RLA connector session ended. The native node can retry.\n");
    tcp.destroy();
  });
  ws.once("close", () => tcp.destroy());
  ws.once("open", () => connectByteStreams(tcp, ws));
});

server.on("error", () => {
  process.stderr.write("Unable to bind the RLA connector on loopback port 28556.\n");
  process.exitCode = 1;
});
server.listen(CONNECTOR_PORT, CONNECTOR_ADDRESS, () => {
  process.stdout.write("Go4pp P2P connector ready on 127.0.0.1:28556.\n");
});
