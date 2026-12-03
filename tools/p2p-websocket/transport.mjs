import { performance } from "node:perf_hooks";

export const P2P_PATH = "/rede/p2p/wss";
export const P2P_PROTOCOL = "rla-p2p-v1";
export const FRAME_BYTES = 32 * 1024;

export const WS_LIMITS = {
  allowSynchronousEvents: false,
  maxBufferedChunks: 64,
  maxFragments: 64,
  maxPayload: 2 * FRAME_BYTES,
  maxPendingAutoPongs: 4,
  perMessageDeflate: false,
};

const DATA_RATE = 1024 * 1024;
const DATA_BURST = 2 * DATA_RATE;
const QUEUE_LIMIT = 8 * FRAME_BYTES;
const IDLE_MS = 90_000;
const SESSION_MS = 900_000;

export function bucket(perSecond, capacity) {
  let credits = capacity;
  let updated = performance.now();
  return cost => {
    const now = performance.now();
    credits = Math.min(capacity, credits + (now - updated) * perSecond / 1000);
    updated = now;
    if (cost > credits) return false;
    credits -= cost;
    return true;
  };
}

export function connectByteStreams(tcp, ws) {
  const acceptTCP = bucket(DATA_RATE, DATA_BURST);
  const acceptWS = bucket(DATA_RATE, DATA_BURST);
  let stopped = false;
  const lifetime = setTimeout(stop, SESSION_MS);
  lifetime.unref();

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(lifetime);
    tcp.destroy();
    ws.terminate();
  }

  ws.on("close", stop);
  ws.on("error", stop);
  tcp.on("close", stop);
  tcp.on("error", stop);
  tcp.setNoDelay();
  tcp.setTimeout(IDLE_MS, stop);

  ws.on("message", (data, binary) => {
    if (stopped) return;
    if (!binary || !Buffer.isBuffer(data) || !acceptWS(data.length + 64) ||
        tcp.writableLength + data.length > QUEUE_LIMIT) {
      stop();
      return;
    }
    if (!tcp.write(data)) ws.pause();
  });
  tcp.on("drain", () => {
    if (!stopped) ws.resume();
  });

  tcp.on("data", data => {
    if (stopped) return;
    if (!acceptTCP(data.length + 64)) {
      stop();
      return;
    }
    tcp.pause();
    let offset = 0;
    function sendChunk(error) {
      if (stopped) return;
      if (error || ws.bufferedAmount > QUEUE_LIMIT) {
        stop();
        return;
      }
      if (offset === data.length) {
        tcp.resume();
        return;
      }
      const chunk = data.subarray(offset, offset + FRAME_BYTES);
      offset += chunk.length;
      ws.send(chunk, { binary: true }, sendChunk);
    }
    sendChunk();
  });

  tcp.resume();
}
