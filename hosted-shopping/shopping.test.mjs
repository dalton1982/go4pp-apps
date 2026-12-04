import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { test } from "node:test";
import { createShopGateway } from "./gateway.mjs";
import { createShoppingConfig } from "./config.mjs";
import { renderLaunch } from "./launch.mjs";
import { shoppingHTML } from "./cards.mjs";

const SHOP = "shop-openwa.example.invalid";
const OTHER = "shop-librechat.example.invalid";
const ADMIN = "https://admin.example.invalid";
const secret = randomBytes(32);
const appPorts = { openwa:4101, "uptime-kuma":4102, chatwoot:4103, librechat:4104, "node-red":4105, "it-tools":4106 };
const config = createShoppingConfig({ adminOrigin: ADMIN, listenPort: 4099, apps:
  Object.fromEntries(Object.entries(appPorts).map(([id, port]) => [id, {hostname:"shop-" + id + ".example.invalid", port}])) });
const timestamp = () => Math.floor(Date.now() / 1000);

function ticket(app = "openwa", exp = timestamp() + 40) {
  const body = Buffer.from(JSON.stringify({ v: 1, app, exp, jti: randomBytes(16).toString("hex") })).toString("base64url");
  return body + "." + createHmac("sha256", secret).update("go4pp-shop-v1:" + body).digest("base64url");
}

async function start(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function setup(t) {
  const seen = [];
  const sockets = new Set();
  const backend = createServer((req, res) => {
    seen.push({ path: req.url, headers: req.headers });
    res.writeHead(303, {
      Location: "http://127.0.0.1:4101/dashboard",
      "Set-Cookie": ["native=logged; Path=/; Domain=example.invalid; HttpOnly", "go4pp_sessao=invalid;Path=/"],
      "X-Frame-Options": "SAMEORIGIN",
      "Access-Control-Allow-Origin": "*",
    });
    res.end();
  });
  backend.on("upgrade", (req, socket) => {
    seen.push({ path: req.url, headers: req.headers });
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n");
    socket.on("data", chunk => socket.write(chunk));
  });
  const backendPort = await start(backend);
  const targetPorts = [];
  const proxy = createShopGateway(config, secret, { requestUpstream(options) {
    targetPorts.push(options.port);
    return request({ ...options, port: backendPort });
  } });
  const port = await start(proxy);
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    backend.close();
    proxy.close();
  });
  const call = (path, { method = "GET", host = SHOP, headers = {}, body = "" } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers: { Host: host, ...headers } }, res => {
      let content = "";
      res.on("data", data => content += data);
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, content }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });
  const exchange = (value = ticket(), host = SHOP, origin = ADMIN) => call("/__go4pp/session", {
    method: "POST", host, headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ticket: value }).toString(),
  });
  const cookie = async () => (await exchange()).headers["set-cookie"][0].split(";")[0];
  return { seen, targetPorts, port, call, exchange, cookie };
}

test("only the fixed host registry and authorized sessions can reach app assets and APIs", async t => {
  const x = await setup(t);
  assert.equal((await x.call("/", { host: "shop-unknown.example.invalid" })).status, 400);
  assert.equal((await x.call("/api/sessions")).status, 401);
  assert.equal((await x.call("/__go4pp/app")).headers.location, ADMIN + "/apps#shopping");
  assert.equal(x.seen.length, 0);
  const aliases = { openwa: 4101, "uptime-kuma": 4102, chatwoot: 4103, librechat: 4104, "node-red": 4105, "it-tools": 4106 };
  for (const [app, expectedPort] of Object.entries(aliases)) {
    const host = "shop-" + app + ".example.invalid";
    const login = await x.exchange(ticket(app), host);
    assert.equal(login.status, 303);
    const result = await x.call("/dashboard", { host, headers: { Cookie: login.headers["set-cookie"][0].split(";")[0] } });
    assert.equal(result.status, 303);
    assert.equal(x.targetPorts.at(-1), expectedPort);
  }
});

test("each same-site launch ticket is one-time, bounded, and scoped to exactly one app", async t => {
  const x = await setup(t);
  const value = ticket();
  assert.equal((await x.exchange(value, SHOP, "https://example.invalid")).status, 403);
  assert.equal((await x.exchange(value, OTHER)).status, 401);
  assert.equal((await x.exchange(ticket("openwa", timestamp() - 1))).status, 401);
  assert.equal((await x.exchange(ticket("openwa", timestamp() + 120))).status, 401);
  assert.equal((await x.exchange(value.slice(0, -5) + "00000")).status, 401);
  const valid = await x.exchange(value);
  assert.equal(valid.status, 303);
  const fullCookie = valid.headers["set-cookie"][0];
  assert.match(fullCookie, /^__Host-go4pp-shop=/);
  assert.match(fullCookie, /Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600$/);
  assert.doesNotMatch(fullCookie, /Domain=/i);
  assert.equal((await x.exchange(value)).status, 401);
  assert.equal((await x.call("/", { host: OTHER, headers: { Cookie: fullCookie.split(";")[0] } })).status, 401);
  assert.equal(x.seen.length, 0);
});

test("standard menu wraps the same origin and upstream private headers stay separated", async t => {
  const x = await setup(t);
  const auth = await x.cookie();
  const shell = await x.call("/__go4pp/app", { headers: { Cookie: auth } });
  assert.equal(shell.status, 200);
  assert.match(shell.content, /<iframe src="\/" title="OpenWA"/);
  assert.match(shell.content, />Apps</);
  assert.match(shell.content, /go4pp-shop-openwa/);
  assert.match(shell.content, /\/facil#carteira/);
  assert.match(shell.content, /\/facil#convites/);
  assert.match(shell.headers["content-security-policy"], /frame-src 'self'/);
  const server = await x.call("/settings?tab=login", { method: "POST", headers: { Origin: "https://" + SHOP,
    Cookie: auth + "; go4pp_sessao=opaque; native=abc", Authorization: "Bearer native-test", "X-Go4pp-Token": "ignore" } });
  assert.equal(server.status, 303);
  assert.equal(server.headers.location, "/dashboard");
  assert.deepEqual(server.headers["set-cookie"], ["native=logged; Path=/; HttpOnly; Secure"]);
  assert.equal(server.headers["access-control-allow-origin"], undefined);
  assert.equal(server.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(x.seen[0].path, "/settings?tab=login");
  assert.equal(x.seen[0].headers.origin, "http://127.0.0.1:4101");
  assert.equal(x.seen[0].headers.cookie, "native=abc");
  assert.equal(x.seen[0].headers.authorization, "Bearer native-test");
  assert.equal(x.seen[0].headers["x-go4pp-token"], undefined);
  const invalid = await x.call("/settings", { method: "POST", headers: { Cookie: auth, Origin: ADMIN } });
  assert.equal(invalid.status, 403);
  assert.equal(x.seen.length, 1);
});

function rawWebSocket(port, headers) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1");
    socket.setTimeout(3000, () => socket.destroy(new Error("WebSocket test timeout")));
    socket.once("error", reject);
    socket.once("connect", () => socket.write("GET /cable HTTP/1.1\r\nHost: " + SHOP +
      "\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n" + headers.join("\r\n") + "\r\n\r\n"));
    socket.once("data", bytes => resolve({ status: Number(bytes.toString().split(" ")[1]), socket }));
  });
}

test("protected native WebSocket upgrades forward only same-origin authenticated requests", async t => {
  const x = await setup(t);
  const denied = await rawWebSocket(x.port, ["Origin: https://" + SHOP]);
  assert.equal(denied.status, 401);
  denied.socket.destroy();
  const auth = await x.cookie();
  const other = await rawWebSocket(x.port, ["Cookie: " + auth, "Origin: " + ADMIN]);
  assert.equal(other.status, 403);
  other.socket.destroy();
  const accepted = await rawWebSocket(x.port, ["Cookie: " + auth + "; native=abc", "Origin: https://" + SHOP]);
  t.after(() => accepted.socket.destroy());
  assert.equal(accepted.status, 101);
  assert.equal(x.seen.length, 1);
  assert.equal(x.seen[0].headers.cookie, "native=abc");
  const expected = "test-stream-frame";
  accepted.socket.write(expected);
  const [frame] = await once(accepted.socket, "data");
  assert.equal(frame.toString(), expected);
  accepted.socket.destroy();
});


test("the public launch adapter requires server-authorized admin sessions and emits only a short-lived ticket", async t => {
  const x = await setup(t);
  const launch = new Request(ADMIN + "/apps/abrir/openwa");
  const denied = await renderLaunch(launch, {config, key:secret, authorize:async () => false});
  assert.equal(denied.status, 401);
  assert.equal(await renderLaunch(new Request("https://unknown.example.invalid/apps/abrir/openwa"), {
    config, key:secret, authorize:() => true,
  }), null);
  const allowed = await renderLaunch(launch, {config, key:secret, authorize:async () => true});
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("Cache-Control"), "private, no-store");
  assert.match(allowed.headers.get("Content-Security-Policy"), /form-action https:\/\/shop-openwa\.example\.invalid$/);
  const form = await allowed.text();
  const value = /name="ticket" value="([^"]+)"/.exec(form)[1];
  assert.equal((await x.exchange(value)).status, 303);
  assert.doesNotMatch(form, new RegExp(secret.toString("hex")));
});

test("cards display only fresh per-app samples and only configured projects", () => {
  const cards = shoppingHTML(config, {lang:"pt-br", now:10000, sources:[
    {id:"openwa", sampledAt:9999, running:true, coverage:"measured", cpuPct:12.2, ramMiB:20.5},
    {id:"chatwoot", sampledAt:9000, running:true, coverage:"measured", cpuPct:55, ramMiB:61},
    {id:"librechat", sampledAt:9999, running:true, coverage:"partial", cpuPct:11, ramMiB:undefined},
    {id:"unconfigured", sampledAt:9999, running:true, coverage:"measured", cpuPct:45, ramMiB:67},
  ]});
  assert.match(cards, /12,2%/);
  assert.match(cards, /20,5 MiB/);
  assert.match(cards, /Amostra parcial/);
  assert.match(cards, /programas\?projeto=go4pp-shop-openwa/);
  assert.doesNotMatch(cards, /55%|61 MiB|unconfigured/);
  assert.match(shoppingHTML(config, {lang:"constructor"}), /Shopping de apps/);
});

test("the approved catalog matches the integrated apps and hides owner apps from other users", async () => {
  const tools = ["rla-checksum", "rla-workbench", "openwp"];
  const ports = { ...appPorts, cap:4107, openproject:4108, openseo:4109 };
  const apps = Object.fromEntries(Object.entries(ports).map(([id,port]) =>
    [id,{hostname:"shop-" + id + ".example.invalid",port}]));
  const current = createShoppingConfig({adminOrigin:ADMIN,listenPort:4099,apps,tools});
  assert.equal(current.apps.size,9);
  assert.equal(current.tools.size,3);
  assert.equal(shoppingHTML(current,{isOwner:true}).match(/<article/g).length,12);
  const viewer = shoppingHTML(current);
  assert.equal(viewer.match(/<article/g).length,9);
  for (const id of tools) assert.ok(viewer.includes("/apps/ferramentas/" + id + "/"));
  for (const id of ["cap","openproject","openseo"]) {
    assert.ok(!viewer.includes("/apps/abrir/" + id));
    const request = new Request(ADMIN + "/apps/abrir/" + id);
    const params = {config:current,key:secret,authorize:() => true};
    assert.equal((await renderLaunch(request,params)).status,403);
    assert.equal((await renderLaunch(request,{...params,authorizeOwner:() => true})).status,200);
  }
  for (const id of ["open-higgsfield","voicestudio","appflowy","openwhispr","cal-diy"]) {
    assert.throws(() => createShoppingConfig({adminOrigin:ADMIN,listenPort:4099,apps:{
      [id]:{hostname:"shop-" + id + ".example.invalid",port:4110},
    }}), /approved hostname/);
    assert.throws(() => createShoppingConfig({adminOrigin:ADMIN,listenPort:4099,apps:{},tools:[id]}), /approved ID/);
  }
});

test("configuration rejects aliases to the admin origin, unknown apps and gateway loops", () => {
  assert.throws(() => createShoppingConfig({adminOrigin:ADMIN, listenPort:4099,
    apps:{openwa:{hostname:"admin.example.invalid",port:4101}}}), /distinct/);
  assert.throws(() => createShoppingConfig({adminOrigin:ADMIN, listenPort:4099,
    apps:{additional:{hostname:"app.example.invalid",port:4101}}}), /distinct/);
  assert.throws(() => createShoppingConfig({adminOrigin:ADMIN, listenPort:4099,
    apps:{openwa:{hostname:"app.example.invalid",port:4099}}}), /gateway port/);
});
