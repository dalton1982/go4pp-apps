const dbName = "go4pp-installed-apps";
const bucket = "apps";
const maxPackage = 32 * 1024 * 1024;
const maxDocument = 1024 * 1024;
const maxApps = 48;
const keyPattern = /^(?:go4pp\/[a-z0-9-]{2,64}|rla\/rla1[a-f0-9]{40}\/[a-z0-9-]{2,60})$/;
const versionPattern = /^[0-9]{1,9}(?:\.[0-9]{1,9}){2}$/;
const shaPattern = /^[a-f0-9]{64}$/;

function checkedKey(key) {
  if (typeof key !== "string" || !keyPattern.test(key)) throw new Error("app_missing");
  return key;
}

export async function packageDocument(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 100) throw new Error("unsupported_package");
  const end = bytes.byteLength - 22;
  if (view.getUint32(end, true) !== 0x06054b50 ||
      view.getUint32(end + 4, true) !== 0 || view.getUint32(end + 8, true) !== 0x00010001 ||
      view.getUint16(end + 20, true) !== 0) throw new Error("unsupported_package");
  const central = view.getUint32(end + 16, true);
  const directoryBytes = view.getUint32(end + 12, true);
  if (central < 40 || directoryBytes < 56 || central + directoryBytes !== end ||
      view.getUint32(central, true) !== 0x02014b50) throw new Error("unsupported_package");
  const flags = view.getUint16(central + 8, true);
  const method = view.getUint16(central + 10, true);
  const packed = view.getUint32(central + 20, true);
  const plain = view.getUint32(central + 24, true);
  const length = view.getUint16(central + 28, true);
  const extra = view.getUint16(central + 30, true);
  const comment = view.getUint16(central + 32, true);
  const mode = view.getUint32(central + 38, true) >>> 28;
  const localName = view.getUint16(26, true);
  const localExtra = view.getUint16(28, true);
  if ((flags & ~0x800) !== 0 || ![0, 8].includes(method) || plain < 16 || plain > maxDocument ||
      packed < 1 || packed > maxPackage || length !== 10 || length + extra + comment + 46 !== directoryBytes ||
      view.getUint16(central + 34, true) !== 0 || view.getUint32(central + 42, true) !== 0 ||
      (mode !== 0 && mode !== 8) || localName !== length ||
      view.getUint32(0, true) !== 0x04034b50 || flags !== view.getUint16(6, true) ||
      method !== view.getUint16(8, true) || packed !== view.getUint32(18, true) || plain !== view.getUint32(22, true)) {
    throw new Error("unsupported_package");
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const start = 30 + localName + localExtra;
  if (start + packed !== central) throw new Error("unsupported_package");
  try {
    if (decoder.decode(bytes.subarray(30, 30 + localName)) !== "index.html" ||
        decoder.decode(bytes.subarray(central + 46, central + 46 + length)) !== "index.html") {
      throw new Error("unsupported_package");
    }
    let decoded = bytes.subarray(start, central);
    if (method === 8) {
      if (typeof DecompressionStream !== "function") throw new Error("unsupported_browser");
      const stream = new Blob([decoded]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      decoded = await readBounded(stream, plain, "unsupported_package");
    }
    if (decoded.length !== plain) throw new Error("unsupported_package");
    const html = decoder.decode(decoded);
    if (html.includes("\0") || !/^\s*(?:<!doctype html\s*>|<html[\s>])/i.test(html)) throw new Error("unsupported_package");
    return html;
  } catch (error) {
    if (error.message === "unsupported_browser") throw error;
    throw new Error("unsupported_package");
  }
}

async function readBounded(stream, size, code, progress) {
  if (!stream) throw new Error(code);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > size) throw new Error(code);
      chunks.push(value);
      progress?.(total);
    }
    if (total !== size) throw new Error(code);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function storage(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(bucket, { keyPath: "key" });
    open.onerror = () => reject(new Error("storage_unavailable"));
    open.onblocked = () => reject(new Error("storage_unavailable"));
    open.onsuccess = () => {
      const db = open.result;
      let result;
      try {
        const tx = db.transaction(bucket, mode);
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onabort = () => {
          db.close();
          reject(new Error(tx.error?.name === "QuotaExceededError" ? "storage_full" : "storage_unavailable"));
        };
        action(tx.objectStore(bucket), value => { result = value; });
      } catch {
        db.close();
        reject(new Error("storage_unavailable"));
      }
    };
  });
}

export async function readInstallation(key) {
  const value = await storage("readonly", (store, complete) => {
    store.get(checkedKey(key)).onsuccess = event => complete(event.target.result ?? null);
  });
  return value;
}

export async function activeInstallation(key) {
  const value = await readInstallation(key);
  return value ? { key: value.key, name: value.name, version: value.version } : null;
}

export function listInstallations() {
  return storage("readonly", (store, complete) => {
    const entries = [];
    store.openCursor().onsuccess = (event) => {
      const cursor = event.target.result;
      if (!cursor) return complete(entries);
      const { key, name, version } = cursor.value;
      entries.push({ key, name, version });
      cursor.continue();
    };
  });
}

export function removeInstallation(key) {
  checkedKey(key);
  return storage("readwrite", (store) => store.delete(key));
}

export function openInstallation(key) {
  const view = new URL("/apps/comunidade/instalado", location.origin);
  view.searchParams.set("lang", document.documentElement.lang);
  view.hash = encodeURIComponent(checkedKey(key));
  location.assign(view.href);
}

const awaiting = new Set();
const statusCodes = new Map([[404, "package_not_found"], [408, "package_timeout"], [429, "package_busy"],
  [422, "release_sha256_mismatch"], [504, "package_timeout"]]);

export async function installFromStore(def, { signal, onProgress } = {}) {
  const key = checkedKey(def.key);
  if (awaiting.has(key)) throw new Error("package_busy");
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB || !globalThis.AbortSignal?.timeout || !globalThis.AbortSignal?.any) {
    throw new Error("unsupported_browser");
  }
  const expected = def.size_bytes;
  const url = new URL(def.url, location.origin);
  if (url.origin !== location.origin || url.search || url.hash ||
      !/^\/rede\/apps\/pacotes\/r[1-9][0-9]{0,17}\/v[0-9.]{5,29}\/[a-f0-9]{64}$/.test(url.pathname) ||
      !shaPattern.test(def.sha256) || !versionPattern.test(def.version) || typeof def.name !== "string" ||
      def.name.length < 1 || def.name.length > 100 || !Number.isSafeInteger(expected) || expected < 22 || expected > maxPackage) {
    throw new Error("unsupported_package");
  }
  awaiting.add(key);
  try {
    onProgress?.({ phase: "fetching", loaded: 0, total: expected });
    let bytes;
    try {
      const deadline = AbortSignal.timeout(30_000);
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store", redirect: "error",
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
      if (!response.ok) throw new Error(statusCodes.get(response.status) ?? "package_unavailable");
      bytes = await readBounded(response.body, expected, "release_size_mismatch", loaded =>
        onProgress?.({ phase: "fetching", loaded, total: expected }));
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error("package_timeout");
      if (error.name === "AbortError") throw new Error("install_cancelled");
      if (error instanceof TypeError) throw new Error("package_unavailable");
      throw error;
    }
    onProgress?.({ phase: "checking" });
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const actual = Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
    if (actual !== def.sha256) throw new Error("release_sha256_mismatch");
    const html = await packageDocument(bytes);
    onProgress?.({ phase: "installing" });
    const outcome = await storage("readwrite", (store, complete) => {
      store.get(key).onsuccess = event => {
        store.count().onsuccess = count => {
          if (!event.target.result && count.target.result >= maxApps) return complete("storage_full");
          store.put({ key, name: def.name, version: def.version, sha256: actual, html });
          complete(null);
        };
      };
    });
    if (outcome) throw new Error(outcome);
    return { key, version: def.version };
  } finally {
    awaiting.delete(key);
  }
}
