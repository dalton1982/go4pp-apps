import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createCommunityShopping } from './community-shopping.mjs';

const ADMIN = 'https://admin.go4pp.com';
const PUBLIC = 'https://go4pp.com';
const CATALOG = '/api/painel/shopping/comunidade';
const EXECUTOR = '/apps/comunidade/executor';
const ACTOR = { sub: 'owner' };
const NOW = 1_796_100_000_000;
const SOURCE = 'https://github.com/fixture/browser-app/tree/' + 'a'.repeat(40);
const PUBLISHER = 'rla1' + 'b'.repeat(40);
const ARCHIVE = minimalZip();
const SHA = createHash('sha256').update(ARCHIVE).digest('hex');
const PATH = `/rede/apps/pacotes/r2/v1.2.3/${SHA}`;

function minimalZip() {
  const filename = Buffer.from('index.html');
  const data = Buffer.from('<p>Browser app</p>');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + filename.length, 12);
  end.writeUInt32LE(local.length + filename.length + data.length, 16);
  return Buffer.concat([local, filename, data, central, filename, end]);
}

function manifest(overrides = {}) {
  return {
    schema_version: 1, source_url: SOURCE, publisher: PUBLISHER, resourceId: 'r2',
    recordKey: 'app.browser-app', expiresAt: NOW / 1000 + 300, id: 'browser-app',
    name: 'Browser App', category: 'tools', description: 'A utility', version: '1.2.3',
    homepage: 'https://browser-app.org/',
    download: {
      repository: 'fixture/browser-app', asset: 'app.zip', size_bytes: ARCHIVE.length, sha256: SHA,
      url: 'https://github.com/fixture/browser-app/releases/download/v1.2.3/app.zip',
    },
    ...overrides,
  };
}

function catalog(community, overrides = {}) {
  return Response.json({
    schema_version: 1, chain: 'rla-mainnet-1', status: 'available', built_in: [],
    community, truncated: false, next: null, ...overrides,
  });
}

function binary(bytes = ARCHIVE, headers = {}) {
  const digest = Buffer.from(SHA, 'hex').toString('base64');
  return new Response(bytes, { headers: {
    'Content-Length': String(ARCHIVE.length), 'Content-Type': 'application/zip',
    'Content-Digest': `sha-256=:${digest}:`, ...headers,
  } });
}

function fixture(fetcher) {
  const calls = [];
  const handler = createCommunityShopping({ now: () => NOW, fetcher: async (url, init) => {
    assert.equal(url.origin, PUBLIC);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    calls.push(url.pathname + url.search);
    return fetcher(url);
  } });
  return { calls, handler, call: (path, options) => handler(new Request(ADMIN + path, options), {}, ACTOR) };
}

test('recognized routes require the exact admin origin, authenticated caller, and a read operation', async () => {
  const { handler, call, calls } = fixture(() => assert.fail('unexpected upstream request'));
  assert.equal(await call('/apps'), null);
  assert.equal((await handler(new Request(ADMIN + CATALOG), {}, null)).status, 401);
  assert.equal((await handler(new Request(PUBLIC + CATALOG), {}, ACTOR)).status, 404);
  const result = await call(PATH, { method: 'POST' });
  assert.equal(result.status, 405);
  assert.equal(result.headers.get('allow'), 'GET');
  assert.deepEqual(calls, []);
});

test('catalog returns only active community entries and constructs a same-origin package URL', async () => {
  const { call, calls } = fixture(() => catalog([manifest(), manifest({ resourceId: 'r3', expiresAt: NOW / 1000 })]));
  const result = await call(CATALOG);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {
    chain: 'rla-mainnet-1', status: 'available', truncated: false, next: null,
    items: [{
      app_id: 'browser-app', name: 'Browser App', description: 'A utility', category: 'tools',
      homepage: 'https://browser-app.org/', source_url: SOURCE, version: '1.2.3', publisher: PUBLISHER,
      expiresAt: NOW / 1000 + 300, resourceId: 'r2',
      install: { key: `rla/${PUBLISHER}/browser-app`, name: 'Browser App', version: '1.2.3', url: PATH,
        size_bytes: ARCHIVE.length, sha256: SHA },
    }],
  });
  assert.deepEqual(calls, ['/rede/apps/catalogo.json']);
});

test('paged catalog entries hand off only the exact release validated against their page', async () => {
  const { call, calls } = fixture(url => {
    if (url.pathname === PATH) return binary();
    return url.searchParams.has('apos') ? catalog([manifest()]) : catalog([], { truncated: true, next: 'r1' });
  });
  assert.equal((await call(CATALOG + '?apos=r1')).status, 200);
  const result = await call(PATH);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'application/zip');
  assert.equal(result.headers.get('content-disposition'), 'attachment; filename="package.zip"');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), ARCHIVE);
  assert.deepEqual(calls, ['/rede/apps/catalogo.json?apos=r1', '/rede/apps/catalogo.json?apos=r1', PATH]);
});

test('link-only registrations do not appear and do not hide the next page', async () => {
  const { call } = fixture(url => url.searchParams.has('apos')
    ? catalog([manifest()])
    : catalog([manifest({ resourceId: 'r1', download: undefined })], { truncated: true, next: 'r1' }));
  const first = await (await call(CATALOG)).json();
  assert.deepEqual(first, { chain: 'rla-mainnet-1', status: 'available', items: [], truncated: true, next: 'r1' });
  const second = await (await call(CATALOG + '?apos=r1')).json();
  assert.equal(second.items[0].install.url, PATH);
});

test('catalog blocks malformed cursors and noncanonical GitHub or publisher metadata', async () => {
  for (const entry of [manifest({ source_url: 'https://github.com/fixture/browser-app/tree/main' }),
    manifest({ homepage: 'http://browser-app.org/' }), manifest({ publisher: 'service' }),
    manifest({ download: { ...manifest().download, url: 'https://browser-app.org/app.zip' } })]) {
    const { call, calls } = fixture(() => catalog([entry]));
    for (const query of ['?apos=0', '?apos=r1&apos=r2', '?url=https://browser-app.org/']) {
      assert.equal((await call(CATALOG + query)).status, 400);
    }
    assert.deepEqual(calls, []);
    const result = await call(CATALOG);
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), { error: 'catalog_unavailable' });
  }
});

test('a package is unavailable after the registry withdraws or expires its record', async () => {
  let withdrawn = false;
  const { call, calls } = fixture(() => catalog(withdrawn ? [] : [manifest()]));
  assert.equal((await call(CATALOG)).status, 200);
  withdrawn = true;
  const result = await call(PATH);
  assert.equal(result.status, 404);
  assert.deepEqual(await result.json(), { error: 'package_not_found' });
  assert.deepEqual(calls, ['/rede/apps/catalogo.json', '/rede/apps/catalogo.json']);
});

test('package intake rejects unexpected content type, length, and bytes', async () => {
  const modifiedArchive = Buffer.from(ARCHIVE);
  modifiedArchive[38] ^= 1;
  for (const payload of [binary(ARCHIVE, { 'Content-Type': 'text/html' }),
    binary(ARCHIVE, { 'Content-Length': '10' }), binary(ARCHIVE.slice(0, -1)),
    binary(Buffer.concat([ARCHIVE, Buffer.alloc(1)])), binary(modifiedArchive)]) {
    const { call } = fixture(url => url.pathname === PATH ? payload : catalog([manifest()]));
    const result = await call(PATH);
    assert.equal(result.status, 422);
    assert.deepEqual(await result.json(), { error: 'package_integrity' });
  }
});

test('executor serves a sandbox document without external asset or frame permissions', async () => {
  const { call } = fixture(() => assert.fail('unexpected upstream request'));
  assert.equal((await call(EXECUTOR + '?body=foo')).status, 400);
  const result = await call(EXECUTOR);
  assert.equal(result.status, 200);
  const csp = result.headers.get('content-security-policy');
  assert.match(csp, /frame-src blob:;/);
  assert.match(csp, /frame-ancestors https:\/\/admin.go4pp.com;/);
  assert.match(csp, /sandbox allow-scripts$/);
  assert.match(await result.text(), /frame.setAttribute\('sandbox', 'allow-scripts'\)/);
});
