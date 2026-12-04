import { createHmac, randomBytes } from "node:crypto";

const ADMIN_PATH = /^\/apps\/abrir\/([a-z0-9-]+)$/;
export const TICKET_DOMAIN = "go4pp-shop-v1:";
export const BACK_TO_SHOP = "/apps#shopping";

export function issueShopTicket(appId, key, now = Math.floor(Date.now()/1000), jti = randomBytes(16).toString("hex")) {
  if (!/^[a-z0-9-]{1,32}$/.test(appId) || !Buffer.isBuffer(key) || key.length !== 32 ||
      !Number.isSafeInteger(now) || !/^[0-9a-f]{32}$/.test(jti)) throw new TypeError("Invalid ticket inputs");
  const payload = Buffer.from(JSON.stringify({v:1, app:appId, exp:now + 45, jti})).toString("base64url");
  return payload + "." + createHmac("sha256", key).update(TICKET_DOMAIN + payload).digest("base64url");
}

const secure = {
  "Cache-Control": "private, no-store",
  "Content-Type": "text/plain; charset=utf-8",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function renderLaunch(request, { config, key, authorize, authorizeOwner }) {
  const url = new URL(request.url);
  const id = ADMIN_PATH.exec(url.pathname)?.[1];
  if (url.origin !== config.adminOrigin || !id) return null;
  if (!["GET", "HEAD"].includes(request.method)) {
    return new Response("Method not allowed", {status:405, headers:{...secure, Allow:"GET, HEAD"}});
  }
  if (typeof authorize !== "function" || await authorize(request) !== true) {
    return new Response("Unauthorized", {status:401, headers:secure});
  }
  const app = config.apps.get(id);
  if (!app) return new Response("Application unavailable", {status:404, headers:secure});
  if (app.ownerOnly && (typeof authorizeOwner !== "function" || await authorizeOwner(request) !== true)) {
    return new Response("Owner authorization required", {status:403, headers:secure});
  }
  const headers = {...secure, "Content-Type":"text/html; charset=utf-8",
    "Content-Security-Policy":"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action " + app.origin};
  if (request.method === "HEAD") return new Response(null, {status:200, headers});
  const ticket = issueShopTicket(id, key);
  const markup = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open ${app.name}</title></head><body><h1>Open ${app.name}</h1><form action="${app.origin}/__go4pp/session" method="post"><input type="hidden" name="ticket" value="${ticket}"><button type="submit">Continue</button></form><p><a href="${BACK_TO_SHOP}">Return to Shopping</a></p></body></html>`;
  return new Response(markup, {status:200, headers});
}
