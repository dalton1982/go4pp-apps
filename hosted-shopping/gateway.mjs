import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, request as localRequest } from "node:http";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pathToFileURL } from "node:url";

import { DEV_HOST, loadShoppingConfig, signingKey } from "./config.mjs";
import { BACK_TO_SHOP, TICKET_DOMAIN } from "./launch.mjs";
const RESERVED = "/__go4pp/";
const SHELL = RESERVED + "app";
const COOKIE = "__Host-go4pp-shop";
const SESSION_DOMAIN = "go4pp-shop-session-v1:";
const TICKET_TTL = 60;
const SESSION_TTL = 3600;
const MAX_TICKETS = 4096;
const APP_PAYLOAD_LIMIT = 128 * 1024 * 1024;
const XHR_TIMEOUT = 120_000;
const HOP = new Set(["connection", "proxy-connection", "keep-alive", "transfer-encoding", "te", "trailer",
  "proxy-authenticate", "proxy-authorization", "upgrade"]);
const SAFE = new Set(["GET", "HEAD"]);
const FRONTEND_SECURITY = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

function go4ppCookie(name) {
  return /^(?:go4pp(?:_|-)|__host-go4pp(?:_|-)|__secure-go4pp(?:_|-))/i.test(name);
}

function hostFrom(req, hosts) {
  const value = req.headers.host;
  if (typeof value !== "string") return null;
  return hosts.get(value.toLowerCase().replace(/:443$/, "")) ?? null;
}

function now() {
  return Math.floor(Date.now() / 1000);
}

function signedToken(key, domain, claims) {
  const encoded = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", key).update(domain + encoded).digest("base64url");
  return encoded + "." + signature;
}

function claimsOf(key, domain, token, app, issuedAt, lifetime) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{1,380}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [data, signature] = token.split(".");
  const expected = createHmac("sha256", key).update(domain + data).digest();
  const provided = Buffer.from(signature, "base64url");
  if (provided.length !== expected.length || provided.toString("base64url") !== signature ||
      !timingSafeEqual(provided, expected)) return null;
  try {
    const raw = Buffer.from(data, "base64url");
    if (raw.toString("base64url") !== data) return null;
    const p = JSON.parse(raw.toString("utf-8"));
    if (!p || Object.keys(p).length !== 4 || p.v !== 1 || p.app !== app ||
        !Number.isSafeInteger(p.exp) || p.exp <= issuedAt || p.exp > issuedAt + lifetime ||
        typeof p.jti !== "string" || !/^[0-9a-f]{32}$/.test(p.jti)) return null;
    return p;
  } catch {
    return null;
  }
}

function ownCookie(req) {
  const value = String(req.headers.cookie ?? "");
  if (value.length > 16000) return null;
  const cookies = value.split(";").map(item => item.trim()).filter(item => item.startsWith(COOKIE + "="));
  return cookies.length === 1 ? cookies[0].slice(COOKIE.length + 1) : null;
}

function sameOrigin(req, app) {
  const origin = req.headers.origin;
  if (typeof origin === "string") return origin === app.origin;
  try {
    return req.headers["sec-fetch-site"] === "same-origin" &&
      typeof req.headers.referer === "string" && new URL(req.headers.referer).origin === app.origin;
  } catch {
    return false;
  }
}

function mayUseApp(req, app) {
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== app.origin) return false;
  if (SAFE.has(req.method)) {
    if (origin === app.origin || req.headers["sec-fetch-site"] === "same-origin" ||
        req.headers["sec-fetch-site"] === undefined) return true;
    return req.headers["sec-fetch-mode"] === "navigate" &&
      ["same-site", "none"].includes(req.headers["sec-fetch-site"]);
  }
  return sameOrigin(req, app);
}

function reply(res, status, message = "", headers = {}) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", ...FRONTEND_SECURITY, ...headers });
  res.end(message);
}

function statusWithoutSocket(socket, status) {
  const phrases = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 429: "Too Many Requests", 502: "Bad Gateway" };
  socket.end("HTTP/1.1 " + status + " " + phrases[status] + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
}

async function readForm(req) {
  const max = 1024;
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/x-www-form-urlencoded" ||
      (req.headers["content-length"] !== undefined && Number(req.headers["content-length"]) > max)) return null;
  const pieces = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > max) return null;
    pieces.push(chunk);
  }
  const pairs = new URLSearchParams(Buffer.concat(pieces).toString("utf-8"));
  return pairs.size === 1 ? pairs.get("ticket") : null;
}

function localPath(req) {
  const path = req.url;
  if (typeof path !== "string" || path.length > 8192 || !path.startsWith("/") || path.startsWith("//") ||
      /[\x00-\x20\x7f\\#]/.test(path)) return null;
  const bare = path.split("?")[0];
  let decoded;
  try { decoded = decodeURIComponent(bare); } catch { return null; }
  if (/[\x00-\x1f\x7f\\]/.test(decoded) || decoded.startsWith("//") ||
      decoded.split("/").some(segment => segment === "." || segment === "..")) return null;
  if (decoded.startsWith(RESERVED) && bare !== decoded) return null;
  return { path, bare };
}

function forwardedHeaders(req, app, websocket = false) {
  const out = {};
  const connection = new Set(String(req.headers.connection ?? "").split(",").map(x => x.trim().toLowerCase()));
  for (const [k, v] of Object.entries(req.headers)) {
    if (HOP.has(k) || connection.has(k) || k === "host" || k.startsWith("x-go4pp-") ||
        k.startsWith("x-forwarded-") || k.startsWith("cf-") || ["forwarded", "cdn-loop"].includes(k)) continue;
    out[k] = v;
  }
  if (out.cookie) {
    out.cookie = String(out.cookie).split(";").map(c => c.trim()).filter(c => c.includes("=") && !go4ppCookie(c.split("=")[0])).join("; ");
    if (!out.cookie) delete out.cookie;
  }
  // Dashboard requests carry native application credentials. The Go4pp gateway has no bearer/token header.
  if (app.translateOrigin && out.origin === app.origin) out.origin = app.upstream;
  if (app.translateOrigin && typeof out.referer === "string" && out.referer.startsWith(app.origin + "/")) {
    out.referer = app.upstream + out.referer.slice(app.origin.length);
  }
  out.host = app.translateOrigin ? DEV_HOST + ":" + app.port : app.host;
  out["x-forwarded-host"] = app.host;
  out["x-forwarded-proto"] = "https";
  out["x-forwarded-port"] = "443";
  if (websocket) {
    out.upgrade = "websocket";
    out.connection = "Upgrade";
  }
  return out;
}

function safeCookie(value) {
  if (typeof value !== "string" || value.length > 8192) return null;
  const parts = value.split(";").map(part => part.trim());
  const name = parts[0].split("=")[0];
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || go4ppCookie(name)) return null;
  const kept = parts.slice(1).filter(part => part && !/^(?:domain\s*=|secure$)/i.test(part));
  return [parts[0], ...kept, "Secure"].join("; ");
}

function safeLocation(location, app) {
  if (typeof location !== "string" || /^\s|[\x00-\x1f\x7f\\]/.test(location)) return null;
  if (location.startsWith("/") && !location.startsWith("//")) return location;
  try {
    const url = new URL(location, app.origin + "/");
    if (url.username || url.password) return null;
    if (url.hostname === DEV_HOST || url.hostname === "localhost") {
      if (url.protocol !== "http:" || (url.port && url.port !== String(app.port))) return null;
      return url.pathname + url.search + url.hash;
    }
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function responseHeaders(incoming, app) {
  const out = {};
  const connection = new Set(String(incoming.headers.connection ?? "").split(",").map(x => x.trim().toLowerCase()));
  for (const [k, v] of Object.entries(incoming.headers)) {
    if (HOP.has(k) || connection.has(k) || k.startsWith("access-control-") || k.startsWith("x-go4pp-") ||
        ["set-cookie", "location", "clear-site-data", "alt-svc", "report-to", "nel"].includes(k)) continue;
    out[k] = v;
  }
  const values = (incoming.headers["set-cookie"] ?? []).map(safeCookie).filter(Boolean);
  if (values.length) out["set-cookie"] = values;
  if (incoming.headers.location) {
    const value = safeLocation(incoming.headers.location, app);
    if (value) out.location = value;
  }
  return { ...out, ...FRONTEND_SECURITY };
}

function shopShell(app, admin) {
  const resource = admin + "/programas?projeto=go4pp-shop-" + app.id;
  // App names come only from the static public application registry.
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${app.name} · Go4pp</title><link rel="stylesheet" href="/__go4pp/style.css"></head><body><header class="bar"><a class="brand" href="${admin}/painel"><strong>Go4pp</strong></a><span class="app-name">${app.name}</span><nav aria-label="Go4pp menu"><a href="${admin}/apps#shopping">Apps</a><a href="${admin}/facil#carteira">Wallet</a><a href="${admin}/facil#convites">Invitations</a><a href="${resource}">Resources</a><a href="/" target="_blank" rel="noopener">Open app separately</a></nav></header><iframe src="/" title="${app.name}"></iframe></body></html>`;
}

const STYLE = `:root{color-scheme:dark;--bg:#0F1114;--surface:#171A1F;--hover:#1E2228;--ink:#E8EAED;--label:#D4D8DF;--line:#2A2F37;--active:#B3AEFF;--accent:#8B85FF}*{box-sizing:border-box}html,body{height:100%;margin:0}body{display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:600 14px/1.4 system-ui,sans-serif}.bar{min-height:64px;display:flex;align-items:center;gap:12px;padding:9px clamp(12px,3vw,22px);background:var(--bg);border-bottom:1px solid var(--line)}.brand{display:flex;align-items:center;gap:9px;color:inherit;text-decoration:none;font-size:18px;line-height:1;letter-spacing:-.02em}.app-name{padding-inline-start:12px;border-inline-start:1px solid var(--line);color:var(--active);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}nav{display:flex;align-items:center;gap:4px;margin-inline-start:auto}nav a{padding:7px 10px;color:var(--label);text-decoration:none;border-radius:8px;white-space:nowrap}nav a:hover{background:var(--hover);color:var(--ink)}a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}iframe{display:block;flex:1;width:100%;min-height:0;border:0;background:var(--surface)}@media(max-width:760px){.bar{flex-wrap:wrap;gap:7px 12px}nav{margin:0;width:100%;overflow-x:auto}nav a:first-child{padding-inline-start:0}}`;

function expireAt(target, deadline) {
  const handle = setTimeout(() => target.destroy(), Math.max(1, (deadline - now()) * 1000));
  handle.unref();
  target.once("close", () => clearTimeout(handle));
}

export function createShopGateway(config, key, { requestUpstream = localRequest } = {}) {
  const hosts = new Map(config.hosts);
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new TypeError("A 32-byte gateway key is required");
  const used = new Map();
  let active = 0;
  let sockets = 0;

  async function makeSession(req, res, app) {
    if (req.method !== "POST" || req.headers.origin !== config.adminOrigin) return reply(res, 403, "Invalid origin.");
    const at = now();
    const ticket = claimsOf(key, TICKET_DOMAIN, await readForm(req), app.id, at, TICKET_TTL);
    if (!ticket || ticket.exp <= now()) return reply(res, 401, "Open the app again from Go4pp.");
    for (const [id, expires] of used) if (expires <= at) used.delete(id);
    if (used.has(ticket.jti)) return reply(res, 401, "Open the app again from Go4pp.");
    if (used.size >= MAX_TICKETS) return reply(res, 429, "Try again shortly.");
    used.set(ticket.jti, ticket.exp);
    const session = signedToken(key, SESSION_DOMAIN, { v: 1, app: app.id, exp: at + SESSION_TTL,
      jti: randomBytes(16).toString("hex") });
    reply(res, 303, "", { Location: SHELL,
      "Set-Cookie": COOKIE + "=" + session + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + SESSION_TTL });
  }

  function httpProxy(req, res, app, route, session) {
    if (active >= 128) return reply(res, 429, "Application busy.");
    if (req.headers["content-length"] !== undefined && Number(req.headers["content-length"]) > APP_PAYLOAD_LIMIT) {
      return reply(res, 413, "Request body too large.");
    }
    active++;
    let seen = 0;
    let oversized = false;
    res.once("close", () => { active--; });
    const outgoing = requestUpstream({
      host: DEV_HOST, port: app.port, path: route.path, method: req.method,
      headers: forwardedHeaders(req, app), timeout: XHR_TIMEOUT,
    });
    expireAt(outgoing, session.exp);
    outgoing.once("response", incoming => {
      outgoing.setTimeout(0);
      incoming.on("error", () => res.destroy());
      res.once("close", () => incoming.destroy());
      res.writeHead(incoming.statusCode, responseHeaders(incoming, app));
      incoming.pipe(res);
    });
    outgoing.once("timeout", () => outgoing.destroy());
    outgoing.on("error", () => {
      if (!res.headersSent) reply(res, oversized ? 413 : 502, oversized ? "Request body too large." : "Application unavailable.");
      else res.destroy();
    });
    req.once("aborted", () => outgoing.destroy());
    res.once("close", () => outgoing.destroy());
    if (SAFE.has(req.method)) return outgoing.end();
    const limiter = new Transform({ transform(chunk, encoding, done) {
      seen += chunk.length;
      oversized = seen > APP_PAYLOAD_LIMIT;
      done(oversized ? new Error("body limit") : null, chunk);
    } });
    limiter.once("error", () => outgoing.destroy(new Error("body limit")));
    req.pipe(limiter).pipe(outgoing);
  }

  const server = createServer({ requestTimeout: 300_000, headersTimeout: 12_000, maxHeaderSize: 16_384 },
    async (req, res) => {
      const app = hostFrom(req, hosts);
      const route = localPath(req);
      if (!app || !route) return reply(res, 400, "Invalid address.");
      try {
        if (route.path === RESERVED + "session") return await makeSession(req, res, app);
        const session = claimsOf(key, SESSION_DOMAIN, ownCookie(req), app.id, now(), SESSION_TTL);
        if (!session) return route.bare === SHELL && SAFE.has(req.method) ? reply(res, 303, "", { Location: config.adminOrigin + BACK_TO_SHOP }) :
          reply(res, 401, "Open the app from Go4pp.");
        if (!mayUseApp(req, app)) return reply(res, 403, "Invalid origin.");
        if (route.bare === SHELL && SAFE.has(req.method)) {
          return reply(res, 200, req.method === "HEAD" ? "" : shopShell(app, config.adminOrigin), {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": "default-src 'none'; style-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "X-Frame-Options": "DENY",
          });
        }
        if (route.bare === RESERVED + "style.css" && SAFE.has(req.method)) {
          return reply(res, 200, req.method === "HEAD" ? "" : STYLE, { "Content-Type": "text/css; charset=utf-8" });
        }
        if (route.bare === "/__go4pp" || route.bare.startsWith(RESERVED)) return reply(res, 404, "Page unavailable.");
        return httpProxy(req, res, app, route, session);
      } catch {
        if (!res.headersSent) reply(res, 502, "Application unavailable.");
        else res.destroy();
      }
    });

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const app = hostFrom(req, hosts);
    const route = localPath(req);
    if (!app || !route || route.bare === "/__go4pp" || route.bare.startsWith(RESERVED) ||
        req.method !== "GET" || req.headers.upgrade?.toLowerCase() !== "websocket") return statusWithoutSocket(socket, 400);
    const session = claimsOf(key, SESSION_DOMAIN, ownCookie(req), app.id, now(), SESSION_TTL);
    if (!session) return statusWithoutSocket(socket, 401);
    if (req.headers.origin !== app.origin) return statusWithoutSocket(socket, 403);
    if (sockets >= 40) return statusWithoutSocket(socket, 429);
    sockets++;
    socket.once("close", () => { sockets--; });
    const outgoing = requestUpstream({ host: DEV_HOST, port: app.port, path: route.path, method: "GET",
      headers: forwardedHeaders(req, app, true), timeout: 10_000 });
    socket.once("close", () => outgoing.destroy());
    outgoing.once("timeout", () => outgoing.destroy(new Error("Timeout")));
    outgoing.once("error", () => { if (!socket.destroyed) statusWithoutSocket(socket, 502); });
    outgoing.once("response", response => { response.destroy(); if (!socket.destroyed) statusWithoutSocket(socket, 502); });
    outgoing.once("upgrade", (response, upstream, initial) => {
      if (socket.destroyed) return upstream.destroy();
      expireAt(socket, session.exp);
      const headers = responseHeaders(response, app);
      headers.connection = "Upgrade";
      headers.upgrade = "websocket";
      socket.write("HTTP/1.1 101 Switching Protocols\r\n" + Object.entries(headers)
        .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map(entry => key + ": " + entry + "\r\n")).join("") + "\r\n");
      if (initial.length) socket.write(initial);
      if (head.length) upstream.write(head);
      const stop = () => { socket.destroy(); upstream.destroy(); };
      upstream.once("close", stop);
      upstream.on("error", stop);
      socket.once("close", stop);
      socket.pipe(upstream).pipe(socket);
    });
    outgoing.end();
  });
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const file = process.env.GO4PP_SHOP_KEY_FILE ||
    (process.env.CREDENTIALS_DIRECTORY && join(process.env.CREDENTIALS_DIRECTORY, "shop-key"));
  if (!file) throw new Error("Set GO4PP_SHOP_KEY_FILE or supply a shop-key system credential");
  const key = signingKey((await readFile(file, "utf8")).trim());
  const config = await loadShoppingConfig(process.env.GO4PP_SHOP_CONFIG_FILE);
  createShopGateway(config, key).listen(config.listenPort, DEV_HOST,
    () => console.log("Go4pp shop gateway listening on loopback"));
}
