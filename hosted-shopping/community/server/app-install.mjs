const GITHUB = "https://github.com";
const VERSION = /^(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPOSITORY = /^[A-Za-z0-9._-]{1,100}$/;
const ASSET = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.zip$/i;
const SHA256 = /^[a-f0-9]{64}$/;
const CATEGORIES = new Set(["tools", "media", "productivity", "other"]);
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;
const LOCAL_SUFFIXES = new Set([
  "localhost", "local", "localdomain", "lan", "internal", "home", "corp", "test", "invalid", "example", "onion", "arpa",
]);
export const MAX_RELEASE_BYTES = 32 * 1024 * 1024;

function knownKeys(value, keys, error) {
  if (value === null || typeof value !== "object"
      || ![null, Object.prototype].includes(Object.getPrototypeOf(value))
      || Object.keys(value).some((key) => !keys.includes(key))) {
    throw new TypeError(error);
  }
}

function plainText(value, maximum, error) {
  if (typeof value !== "string" || value.length > maximum * 4 || /[\p{Cc}\p{Cf}<>]/u.test(value)) {
    throw new TypeError(error);
  }
  const normalized = value.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!normalized || [...normalized].length > maximum) throw new TypeError(error);
  return normalized;
}

function homepageUrl(value) {
  if (typeof value !== "string" || value.length > 2_048 || /[\u0000-\u0020\u007f\\#]/.test(value)) {
    throw new TypeError("invalid_homepage");
  }
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1];
  // WHATWG URLs drop the default port. Inspect the supplied authority too.
  if (!authority || /[@:]/.test(authority)) throw new TypeError("invalid_homepage");
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new TypeError("invalid_homepage");
  }
  const labels = parsed.hostname.split(".");
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || parsed.hash
      || parsed.hostname.length > 253 || labels.length < 2 || !labels.every((label) => DNS_LABEL.test(label))
      || !TLD.test(labels.at(-1)) || LOCAL_SUFFIXES.has(labels.at(-1))) {
    throw new TypeError("invalid_homepage");
  }
  return parsed.href;
}

function downloadTerms(value) {
  knownKeys(value, ["repository", "asset", "size_bytes", "sha256"], "invalid_download");
  if (typeof value.repository !== "string" || value.repository.length > 140) throw new TypeError("invalid_repository");
  const [owner, repo, extra] = value.repository.split("/");
  if (extra !== undefined || !OWNER.test(owner) || owner.includes("--") || typeof repo !== "string"
      || !REPOSITORY.test(repo) || repo === "." || repo === "..") {
    throw new TypeError("invalid_repository");
  }
  if (typeof value.asset !== "string" || !ASSET.test(value.asset)) throw new TypeError("invalid_zip_asset");
  if (typeof value.sha256 !== "string" || !SHA256.test(value.sha256)) throw new TypeError("invalid_sha256");
  if (!Number.isSafeInteger(value.size_bytes) || value.size_bytes < 22 || value.size_bytes > MAX_RELEASE_BYTES) {
    throw new TypeError("invalid_release_size");
  }
  return { repository: owner + "/" + repo, asset: value.asset, size_bytes: value.size_bytes, sha256: value.sha256 };
}

export function validateAppManifest(value) {
  knownKeys(value, ["schema_version", "id", "name", "version", "homepage", "description", "category", "download"], "invalid_manifest");
  if (value.schema_version !== 1) throw new TypeError("unsupported_schema_version");
  if (typeof value.id !== "string" || value.id.length > 64 || !ID.test(value.id)) throw new TypeError("invalid_app_id");
  if (typeof value.version !== "string" || !VERSION.test(value.version)) throw new TypeError("invalid_version");
  const category = value.category === undefined ? "other" : value.category;
  if (!CATEGORIES.has(category)) throw new TypeError("invalid_category");
  const app = {
    schema_version: 1, id: value.id, name: plainText(value.name, 72, "invalid_name"), version: value.version,
    homepage: homepageUrl(value.homepage), category,
  };
  if (value.description !== undefined) app.description = plainText(value.description, 240, "invalid_description");
  if (value.download !== undefined) app.download = downloadTerms(value.download);
  return app;
}

export function releaseDownloadUrl(manifest) {
  const { version, download } = validateAppManifest(manifest);
  if (!download) return null;
  return new URL(`/${download.repository}/releases/download/v${version}/${download.asset}`, GITHUB).href;
}

// Inspect the ZIP framing only. The caller receives no extracted or executable files.
function hasZipEnvelope(bytes) {
  if (bytes.byteLength < 22) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) return false;
  for (let offset = bytes.byteLength - 22; offset >= Math.max(0, bytes.byteLength - 65_557); offset -= 1) {
    if (view.getUint32(offset, true) !== 0x06054b50
        || offset + 22 + view.getUint16(offset + 20, true) !== bytes.byteLength) {
      continue;
    }
    const count = view.getUint16(offset + 10, true);
    const directorySize = view.getUint32(offset + 12, true);
    const directoryStart = view.getUint32(offset + 16, true);
    const valid = count > 0 && count < 65_535 && count === view.getUint16(offset + 8, true)
      && view.getUint32(offset + 4, true) === 0 && directorySize >= 46
      && directoryStart >= 30 && directoryStart + directorySize === offset
      && view.getUint32(directoryStart, true) === 0x02014b50;
    if (valid) return true;
  }
  return false;
}

export async function verifyReleaseBytes(input, manifest) {
  const { download } = validateAppManifest(manifest);
  if (!download) throw new Error("no_release");
  const isBlob = input instanceof Blob;
  if (!isBlob && !(input instanceof Uint8Array) && !(input instanceof ArrayBuffer)) {
    throw new TypeError("invalid_release_bytes");
  }
  const size = isBlob ? input.size : input.byteLength;
  if (size !== download.size_bytes) throw new Error("release_size_mismatch");
  const view = input instanceof Uint8Array ? input : new Uint8Array(isBlob ? await input.arrayBuffer() : input);
  const bytes = isBlob ? view : new Uint8Array(view);
  if (!hasZipEnvelope(bytes)) throw new Error("invalid_zip");
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
  if (sha256 !== download.sha256) throw new Error("release_sha256_mismatch");
  return { sha256, size_bytes: size, media_type: "application/zip" };
}
