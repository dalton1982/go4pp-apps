import { releaseDownloadUrl, validateAppManifest, verifyReleaseBytes } from './app-install.mjs';

const ADMIN_ORIGIN = 'https://admin.go4pp.com';
const PUBLIC_ORIGIN = 'https://go4pp.com';
const CHAIN = 'rla-mainnet-1';
const CATALOG = '/api/painel/shopping/comunidade';
const PACKAGE_PREFIX = '/rede/apps/pacotes/';
const EXECUTOR = '/apps/comunidade/executor';
const RESOURCE = /^r[1-9][0-9]{0,17}$/;
const PACKAGE_PATH = /^\/rede\/apps\/pacotes\/(r[1-9][0-9]{0,17})\/v((?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2})\/([a-f0-9]{64})$/;
const SOURCE = /^https:\/\/github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)\/([a-zA-Z0-9._-]{1,100})\/(?:tree|commit)\/([a-f0-9]{40})$/;
const PUBLISHER = /^rla1[a-f0-9]{40}$/;
const MAX_CATALOG_BYTES = 256 * 1024;
const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
};

class ShoppingError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function unavailable() {
  return new ShoppingError(503, 'catalog_unavailable');
}

function response(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...HEADERS, ...headers } });
}

function validKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key));
}

function parseEntry(entry) {
  if (!validKeys(entry, [
    'schema_version', 'id', 'name', 'version', 'homepage', 'category', 'description', 'source_url',
    'publisher', 'resourceId', 'recordKey', 'expiresAt', 'download',
  ]) || typeof entry.id !== 'string' || entry.id.length > 60 || entry.recordKey !== 'app.' + entry.id ||
      typeof entry.publisher !== 'string' || !PUBLISHER.test(entry.publisher) ||
      typeof entry.resourceId !== 'string' || !RESOURCE.test(entry.resourceId) ||
      !Number.isSafeInteger(entry.expiresAt) || entry.expiresAt <= 0) throw unavailable();

  const { source_url, publisher, resourceId, recordKey: _recordKey, expiresAt, download, ...terms } = entry;
  const source = typeof source_url === 'string' && SOURCE.exec(source_url);
  if (!source || source[1].includes('--') || ['.', '..'].includes(source[2]) || /^0{40}$/.test(source[3])) {
    throw unavailable();
  }
  if (download !== undefined) {
    if (!validKeys(download, ['repository', 'asset', 'size_bytes', 'sha256', 'url']) ||
        typeof download.repository !== 'string' ||
        download.repository.toLowerCase() !== `${source[1]}/${source[2]}`.toLowerCase()) throw unavailable();
    const { url, ...manifestDownload } = download;
    terms.download = manifestDownload;
    if (url !== releaseDownloadUrl(terms)) throw unavailable();
  }

  const app = validateAppManifest(terms);
  const item = {
    app_id: app.id, name: app.name, version: app.version, category: app.category,
    homepage: app.homepage, source_url, publisher, resourceId, expiresAt, install: null,
  };
  if (app.description !== undefined) item.description = app.description;
  if (app.download) {
    const { size_bytes, sha256 } = app.download;
    item.install = {
      key: `rla/${publisher}/${app.id}`, name: app.name, version: app.version,
      url: `${PACKAGE_PREFIX}${resourceId}/v${app.version}/${sha256}`, size_bytes, sha256,
    };
  }
  return { item, manifest: app };
}

async function readBody(upstream, limit, tooLarge) {
  if (!upstream.body) throw tooLarge;
  const reader = upstream.body.getReader();
  const output = Buffer.alloc(limit);
  let size = 0;
  try {
    while (true) {
      const read = await reader.read();
      if (read.done) return output.subarray(0, size);
      if (size + read.value.byteLength > limit) throw tooLarge;
      output.set(read.value, size);
      size += read.value.byteLength;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function mediaType(upstream) {
  return upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
}

function dropBody(upstream) {
  upstream.body?.cancel().catch(() => {});
}

export function createCommunityShopping({ fetcher = globalThis.fetch, now = Date.now } = {}) {
  const pages = new Map();
  const loading = new Map();
  let activePackages = 0;

  async function readUpstream(url, type, signal) {
    const upstream = await fetcher(url, {
      method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit', signal,
      headers: { Accept: type },
    });
    if (upstream.redirected || (upstream.url && upstream.url !== url.href)) {
      dropBody(upstream);
      throw unavailable();
    }
    return upstream;
  }

  async function loadPage(cursor) {
    const url = new URL('/rede/apps/catalogo.json', PUBLIC_ORIGIN);
    if (cursor) url.searchParams.set('apos', cursor);
    const upstream = await readUpstream(url, 'application/json', AbortSignal.timeout(10_000));
    if (upstream.status !== 200 || mediaType(upstream) !== 'application/json') {
      dropBody(upstream);
      throw unavailable();
    }
    if (Number(upstream.headers.get('content-length')) > MAX_CATALOG_BYTES) {
      dropBody(upstream);
      throw unavailable();
    }
    const body = await readBody(upstream, MAX_CATALOG_BYTES, unavailable());
    const catalog = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    if (!validKeys(catalog, ['schema_version', 'chain', 'status', 'built_in', 'community', 'truncated', 'next']) ||
        catalog.schema_version !== 1 || catalog.chain !== CHAIN || catalog.status !== 'available' ||
        !Array.isArray(catalog.built_in) || !Array.isArray(catalog.community) || catalog.community.length > 32 ||
        typeof catalog.truncated !== 'boolean' ||
        (catalog.truncated ? typeof catalog.next !== 'string' || !RESOURCE.test(catalog.next) : catalog.next !== null)) {
      throw unavailable();
    }
    if (cursor && catalog.next && BigInt(catalog.next.slice(1)) <= BigInt(cursor.slice(1))) throw unavailable();

    const entries = catalog.community.map(parseEntry);
    const ids = new Set(entries.map(entry => entry.item.resourceId));
    if (ids.size !== entries.length) throw unavailable();
    const page = { entries, truncated: catalog.truncated, next: catalog.next, until: now() + 15_000 };
    pages.delete(cursor);
    pages.set(cursor, page);
    if (pages.size > 16) pages.delete(pages.keys().next().value);
    return page;
  }

  async function getPage(cursor, force = false) {
    const cached = pages.get(cursor);
    if (!force && cached?.until > now()) return cached;
    if (loading.has(cursor)) return loading.get(cursor);
    if (loading.size >= 4) throw new ShoppingError(429, 'shopping_busy');
    const pending = loadPage(cursor).finally(() => loading.delete(cursor));
    loading.set(cursor, pending);
    return pending;
  }

  async function catalogResponse(url) {
    const hasCursor = url.searchParams.has('apos');
    const cursor = hasCursor ? url.searchParams.get('apos') : null;
    if (url.searchParams.size !== (hasCursor ? 1 : 0) || (hasCursor && !RESOURCE.test(cursor))) {
      throw new ShoppingError(400, 'invalid_catalog_cursor');
    }
    const page = await getPage(cursor);
    const items = page.entries.map(entry => entry.item).filter(item => item.install && item.expiresAt > now() / 1000);
    return response({ chain: CHAIN, status: 'available', items, truncated: page.truncated, next: page.next });
  }

  async function packageResponse(request, url) {
    if (!PACKAGE_PATH.test(url.pathname) || url.search) throw new ShoppingError(400, 'invalid_package_path');
    if (activePackages >= 2) throw new ShoppingError(429, 'shopping_busy');
    activePackages += 1;
    try {
      const matches = entry => entry.item.install?.url === url.pathname;
      const locator = Array.from(pages).find(([, page]) => page.entries.some(matches));
      const page = await getPage(locator?.[0] ?? null, true);
      const entry = page.entries.find(matches);
      if (!entry || entry.item.expiresAt <= now() / 1000) throw new ShoppingError(404, 'package_not_found');
      const upstreamUrl = new URL(entry.item.install.url, PUBLIC_ORIGIN);
      const timeout = AbortSignal.timeout(30_000);
      const upstream = await readUpstream(upstreamUrl, 'application/zip', AbortSignal.any([timeout, request.signal]));
      if (upstream.status !== 200) {
        dropBody(upstream);
        if (upstream.status === 404) throw new ShoppingError(404, 'package_not_found');
        if (upstream.status === 422) throw new ShoppingError(422, 'package_integrity');
        if (upstream.status === 429) throw new ShoppingError(429, 'shopping_busy');
        if (upstream.status === 504) throw new ShoppingError(504, 'upstream_timeout');
        throw new ShoppingError(503, 'package_unavailable');
      }
      const { size_bytes, sha256 } = entry.item.install;
      const digest = `sha-256=:${Buffer.from(sha256, 'hex').toString('base64')}:`;
      if (mediaType(upstream) !== 'application/zip' || upstream.headers.get('content-length') !== String(size_bytes) ||
          upstream.headers.get('content-digest') !== digest) {
        dropBody(upstream);
        throw new ShoppingError(422, 'package_integrity');
      }
      const bytes = await readBody(upstream, size_bytes, new ShoppingError(422, 'package_integrity'));
      try {
        await verifyReleaseBytes(bytes, entry.manifest);
      } catch {
        throw new ShoppingError(422, 'package_integrity');
      }
      return new Response(bytes, { headers: {
        ...HEADERS, 'Content-Type': 'application/zip', 'Content-Length': String(size_bytes),
        'Content-Disposition': 'attachment; filename="package.zip"', 'Content-Digest': digest,
      } });
    } finally {
      activePackages -= 1;
    }
  }

  return async function rotaComunidadeShopping(request, _env, quem) {
    const url = new URL(request.url);
    const isCatalog = url.pathname === CATALOG;
    const isPackage = url.pathname.startsWith(PACKAGE_PREFIX);
    const isExecutor = url.pathname === EXECUTOR;
    if (!isCatalog && !isPackage && !isExecutor) return null;
    if (url.origin !== ADMIN_ORIGIN) return response({ error: 'not_found' }, 404);
    if (!quem?.sub) return response({ error: 'authentication_required' }, 401);
    if (request.method !== 'GET') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET' });
    try {
      if (isExecutor) return url.search ? response({ error: 'invalid_executor_path' }, 400) : executorResponse();
      return isCatalog ? await catalogResponse(url) : await packageResponse(request, url);
    } catch (error) {
      if (error instanceof ShoppingError) return response({ error: error.message }, error.status);
      if (error?.name === 'TimeoutError') return response({ error: 'upstream_timeout' }, 504);
      return response({ error: isPackage ? 'package_unavailable' : 'catalog_unavailable' }, 503);
    }
  };
}

export const rotaComunidadeShopping = createCommunityShopping();

function executorResponse() {
  const csp = [
    "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'frame-src blob:', 'img-src data: blob:',
    "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
    `frame-ancestors ${ADMIN_ORIGIN}`, 'sandbox allow-scripts',
  ].join('; ');
  const childCsp = [
    "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data: blob:',
    "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'",
    "worker-src 'none'",
  ].join('; ');

  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Go4pp isolated app executor</title><style>html,body,iframe{width:100%;height:100%;overflow:hidden;margin:0;border:0}</style>
<script>
  const parentOrigin = ${JSON.stringify(ADMIN_ORIGIN)};
  const childCsp = ${JSON.stringify(childCsp)};
  let opened = false;
  window.addEventListener('message', (event) => {
    if (opened || event.source !== window.parent || event.origin !== parentOrigin ||
        event.data?.type !== 'go4pp-open-v1' || typeof event.data.body !== 'string' ||
        event.data.body.length > 1048576 || new TextEncoder().encode(event.data.body).length > 1048576) return;
    opened = true;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.title = typeof event.data.title === 'string' ? event.data.title.slice(0, 100) : 'Go4pp app';
    const body = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + childCsp + '">' + event.data.body;
    const blobUrl = URL.createObjectURL(new Blob([body], { type: 'text/html;charset=utf-8' }));
    frame.addEventListener('load', () => {
      URL.revokeObjectURL(blobUrl);
      window.parent.postMessage({ type: 'go4pp-app-open-v1' }, parentOrigin);
    }, { once: true });
    frame.src = blobUrl;
    document.body.replaceChildren(frame);
  });
  if (window.parent !== window) window.parent.postMessage({ type: 'go4pp-executor-ready-v1' }, parentOrigin);
</script><body></body></html>`;
  return new Response(html, { headers: {
    ...HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': csp,
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(), clipboard-write=()',
    'X-Frame-Options': 'SAMEORIGIN',
  } });
}
