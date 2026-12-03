import { readFile } from "node:fs/promises";

const detail = [
  ["openwa", "OpenWA", "WhatsApp gateway", "WA", true],
  ["uptime-kuma", "Uptime Kuma", "Website and service monitoring", "UK"],
  ["chatwoot", "Chatwoot", "Customer support inbox", "CW"],
  ["librechat", "LibreChat", "Model chat", "LC"],
  ["node-red", "Node-RED", "Flow editor", "NR"],
  ["it-tools", "IT-Tools", "Developer utilities", "IT"],
];
const metadata = new Map(detail.map(([id, name, description, initials, translateOrigin]) => [
  id, Object.freeze({ id, name, description, initials, translateOrigin: Boolean(translateOrigin) }),
]));
const DNS_HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
export const DEV_HOST = "127.0.0.1";

export function securePort(input) {
  if (!Number.isInteger(input) || input < 1024 || input > 65535) throw new TypeError("A nonprivileged TCP port is required");
  return input;
}

export function createShoppingConfig(input) {
  const admin = new URL(input.adminOrigin);
  if (admin.origin !== input.adminOrigin || admin.protocol !== "https:" ||
      admin.port || !DNS_HOST.test(admin.hostname)) throw new TypeError("An HTTPS admin origin is required");
  if (!input.apps || typeof input.apps !== "object" || Array.isArray(input.apps)) {
    throw new TypeError("The app registry is required");
  }
  const listenPort = securePort(input.listenPort);
  const apps = new Map();
  const hosts = new Map();
  for (const [id, spec] of Object.entries(input.apps)) {
    const def = metadata.get(id);
    if (!def || !spec || typeof spec.hostname !== "string" || !DNS_HOST.test(spec.hostname) ||
        spec.hostname === admin.hostname || hosts.has(spec.hostname)) {
      throw new TypeError("Each app needs a distinct approved hostname");
    }
    const port = securePort(spec.port);
    if (port === listenPort) throw new TypeError("An app cannot use the gateway port");
    const host = spec.hostname;
    const app = Object.freeze({ ...def, host, port, origin: "https://" + host,
      upstream: "http://" + DEV_HOST + ":" + port });
    apps.set(id, app);
    hosts.set(host, app);
  }
  if (apps.size === 0) throw new TypeError("The app registry is empty");
  return Object.freeze({ adminOrigin: admin.origin, listenPort, apps, hosts });
}

export async function loadShoppingConfig(filepath) {
  if (typeof filepath !== "string" || !filepath) throw new Error("Set GO4PP_SHOP_CONFIG_FILE");
  return createShoppingConfig(JSON.parse(await readFile(filepath, "utf8")));
}

export function signingKey(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error("A 32-byte hex credential is required");
  }
  return Buffer.from(value, "hex");
}
