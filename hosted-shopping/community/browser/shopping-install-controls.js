const MESSAGES = {
  pt: {
    install: "Instalar", retry: "Tentar novamente", open: "Abrir instalado", remove: "Remover instalação",
    checkingLocal: "Verificando este navegador…", fetching: "Baixando o pacote…", checking: "Conferindo o pacote…",
    installing: "Salvando neste navegador…", opening: "Abrindo o app instalado…", removing: "Removendo a instalação…", removed: "Instalação removida.",
    installed: "Instalado neste navegador.", version: (value) => `Versão ${value} instalada neste navegador.`,
    expired: "A instalação expirou. Instale o app novamente.", progress: "Progresso da instalação",
    unsupported: "Este navegador oferece suporte insuficiente para instalar o pacote.",
    storage: "O armazenamento deste navegador está indisponível.",
    full: "O armazenamento deste navegador está cheio.",
    unavailable: "O pacote está indisponível. Tente novamente.",
    busy: "A instalação está ocupada. Tente novamente em instantes.",
    timeout: "O pacote demorou demais para responder. Tente novamente.",
    mismatch: "O pacote recebido não confere com o anunciado.",
    invalid: "O pacote tem um formato incompatível com a instalação.",
    missing: "O app deixou de estar disponível neste navegador.",
    popup: "Permita janelas pop-up para abrir o app instalado.",
    cancelled: "Instalação cancelada.",
    failed: "Não foi possível concluir a instalação. Tente novamente.",
    openFailed: "Não foi possível abrir a instalação.", removeFailed: "Não foi possível remover a instalação.",
  },
  en: {
    install: "Install", retry: "Try again", open: "Open installed app", remove: "Remove installation",
    checkingLocal: "Checking this browser…", fetching: "Downloading the package…", checking: "Verifying the package…",
    installing: "Saving to this browser…", opening: "Opening the installed app…", removing: "Removing the installation…", removed: "Installation removed.",
    installed: "Installed in this browser.", version: (value) => `Version ${value} is installed in this browser.`,
    expired: "This installation expired. Install the app again.", progress: "Installation progress",
    unsupported: "This browser cannot install the package.",
    storage: "This browser's storage is unavailable.",
    full: "This browser's storage is full.",
    unavailable: "The package is unavailable. Try again.",
    busy: "The installer is busy. Try again shortly.",
    timeout: "The package took too long to respond. Try again.",
    mismatch: "The received package differs from the listing.",
    invalid: "The package format is incompatible with installation.",
    missing: "The app is no longer available in this browser.",
    popup: "Allow pop-ups to open the installed app.",
    cancelled: "Installation canceled.",
    failed: "The installation could not be completed. Try again.",
    openFailed: "The installation could not be opened.", removeFailed: "The installation could not be removed.",
  },
  es: {
    install: "Instalar", retry: "Reintentar", open: "Abrir app instalada", remove: "Eliminar instalación",
    checkingLocal: "Comprobando este navegador…", fetching: "Descargando el paquete…", checking: "Verificando el paquete…",
    installing: "Guardando en este navegador…", opening: "Abriendo la app instalada…", removing: "Eliminando la instalación…", removed: "Instalación eliminada.",
    installed: "Instalada en este navegador.", version: (value) => `La versión ${value} está instalada en este navegador.`,
    expired: "La instalación caducó. Vuelve a instalar la app.", progress: "Progreso de la instalación",
    unsupported: "Este navegador no puede instalar el paquete.",
    storage: "El almacenamiento de este navegador no está disponible.",
    full: "El almacenamiento de este navegador está lleno.",
    unavailable: "El paquete no está disponible. Inténtalo de nuevo.",
    busy: "El instalador está ocupado. Inténtalo de nuevo en unos instantes.",
    timeout: "El paquete tardó demasiado en responder. Inténtalo de nuevo.",
    mismatch: "El paquete recibido no coincide con el anunciado.",
    invalid: "El formato del paquete es incompatible con la instalación.",
    missing: "La app ya no está disponible en este navegador.",
    popup: "Permite las ventanas emergentes para abrir la app instalada.",
    cancelled: "Instalación cancelada.",
    failed: "No se pudo completar la instalación. Inténtalo de nuevo.",
    openFailed: "No se pudo abrir la instalación.", removeFailed: "No se pudo eliminar la instalación.",
  },
};

const ERRORS = new Map([
  ["package_unavailable", "unavailable"], ["package_not_found", "unavailable"], ["package_busy", "busy"],
  ["package_timeout", "timeout"], ["release_sha256_mismatch", "mismatch"], ["release_size_mismatch", "mismatch"],
  ["unsupported_package", "invalid"], ["invalid_zip", "invalid"], ["invalid_install_url", "invalid"],
  ["unsupported_browser", "unsupported"], ["storage_unavailable", "storage"], ["storage_full", "full"],
  ["install_cancelled", "cancelled"], ["app_missing", "missing"], ["popup_blocked", "popup"],
  ["installation_expired", "expired"], ["expired_installation", "expired"], ["expired", "expired"],
]);
const PHASES = new Map([
  ["fetch", "fetching"], ["fetching", "fetching"], ["check", "checking"], ["checking", "checking"],
  ["verify", "checking"], ["verifying", "checking"], ["install", "installing"], ["installing", "installing"],
]);
const PACKAGE_MAX_BYTES = 32 * 1024 * 1024;
const mounted = new WeakSet();

export function parseInstallDefinition(raw, pageUrl) {
  if (typeof raw !== "string" || raw.length > 3_072) throw new Error("unsupported_package");
  let data;
  let page;
  let url;
  try {
    data = JSON.parse(raw);
    page = new URL(pageUrl);
    url = new URL(data?.url, page);
  } catch {
    throw new Error("unsupported_package");
  }
  if (typeof data?.key !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(data.key)
      || typeof data.name !== "string" || !data.name.trim() || data.name.length > 120
      || typeof data.version !== "string" || !/^[0-9]+(?:\.[0-9]+){2}$/.test(data.version) || data.version.length > 32
      || typeof data.url !== "string" || !data.url.startsWith("/") && !data.url.startsWith("https://")
      || /[\u0000-\u0020\u007f\\]/.test(data.url)
      || url.origin !== page.origin || url.username || url.password || url.hash
      || !["https:", "http:"].includes(url.protocol)) {
    throw new Error("invalid_install_url");
  }
  const def = { key: data.key, name: data.name, version: data.version, url: url.href };
  if (data.sha256 !== undefined || data.size_bytes !== undefined) {
    if (typeof data.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(data.sha256)
        || !Number.isSafeInteger(data.size_bytes) || data.size_bytes < 1 || data.size_bytes > PACKAGE_MAX_BYTES) {
      throw new Error("unsupported_package");
    }
    def.sha256 = data.sha256;
    def.size_bytes = data.size_bytes;
  }
  return def;
}

function expiry(installation) {
  if (Number.isFinite(installation?.expiresAt) && installation.expiresAt > 0) return installation.expiresAt;
  if (Number.isFinite(installation?.expires_at) && installation.expires_at > 0) return installation.expires_at * 1_000;
  return null;
}

function expired(installation) {
  return installation?.expired === true || (expiry(installation) ?? Infinity) <= Date.now();
}

function errorMessage(error, action) {
  if (error?.name === "AbortError") return "cancelled";
  return ERRORS.get(error?.message) ?? (
    action === "open" ? "openFailed" : action === "remove" ? "removeFailed" : "failed"
  );
}

function register(button, def, api, text) {
  const doc = button.ownerDocument;
  const statusId = "shop-install-status-" + [...doc.querySelectorAll("[data-install-status]")].length;
  const status = doc.createElement("span");
  status.id = statusId;
  status.className = "shop-install-status";
  status.setAttribute("data-install-status", "");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");

  const meter = doc.createElement("progress");
  meter.className = "shop-install-progress";
  meter.setAttribute("aria-label", text.progress);
  meter.max = 1;
  const makeAction = (action) => {
    const element = doc.createElement("button");
    element.type = "button";
    element.className = "btn peq shop-install-" + action;
    element.dataset.installAction = action;
    element.textContent = text[action];
    element.setAttribute("aria-describedby", statusId);
    return element;
  };
  const open = makeAction("open");
  const remove = makeAction("remove");
  button.type = "button";
  button.setAttribute("aria-describedby", [button.getAttribute("aria-describedby"), statusId].filter(Boolean).join(" "));
  button.after(open, remove, meter, status);

  let state = "checkingLocal";
  let running = false;
  let installed = null;
  let installAbort;
  let timer;

  function render(next, message = text[next]) {
    state = next;
    const hasInstallation = installed !== null;
    button.hidden = hasInstallation;
    button.disabled = running || next === "checkingLocal" || next === "invalid";
    button.textContent = next === "error" || next === "expired" ? text.retry : text.install;
    open.hidden = remove.hidden = !hasInstallation;
    open.disabled = remove.disabled = running;
    meter.hidden = !["fetching", "checking", "installing", "removing"].includes(next);
    if (next !== "fetching") meter.removeAttribute("value");
    status.dataset.installState = next;
    status.textContent = message ?? "";
  }

  function applyRecord(record) {
    clearTimeout(timer);
    const inactive = expired(record);
    installed = record && !inactive ? record : null;
    if (!installed) {
      render(inactive ? "expired" : "ready");
      return;
    }
    const version = typeof record.version === "string" && record.version.length <= 32 ? record.version : null;
    render("installed", version ? text.version(version) : text.installed);
    const until = expiry(record);
    if (until !== null) timer = setTimeout(() => {
      if (!running) applyRecord(record);
    }, Math.min(2_147_483_647, Math.max(1, until - Date.now())));
  }

  function fail(error, action) {
    const code = errorMessage(error, action);
    if (code === "expired" || expired(installed) || code === "missing") {
      const isExpired = code === "expired" || expired(installed);
      installed = null;
      clearTimeout(timer);
      render(isExpired ? "expired" : "error", text[isExpired ? "expired" : code]);
    } else {
      render("error", text[code]);
    }
  }

  function focusIfLost(destination, source) {
    if (doc.activeElement === doc.body || doc.activeElement === source) destination.focus();
  }

  async function install() {
    if (running || state === "checkingLocal" || installed) return;
    running = true;
    const controller = new AbortController();
    installAbort = controller;
    render("fetching");
    try {
      await api.installFromStore(def, {
        signal: controller.signal,
        onProgress(value) {
          if (!running || installAbort !== controller || controller.signal.aborted) return;
          const phase = PHASES.get(typeof value === "string" ? value : value?.phase);
          if (!phase) return;
          if (phase !== state) render(phase);
          if (phase === "fetching" && Number.isFinite(value?.loaded) && Number.isFinite(value.total) && value.total > 0) {
            meter.value = Math.max(0, Math.min(1, value.loaded / value.total));
          }
        },
      });
      const record = await api.activeInstallation(def.key);
      if (!record) throw new Error("app_missing");
      running = false;
      applyRecord(record);
      if (installed) {
        button.dispatchEvent(new Event("go4pp-installation-change", { bubbles: true }));
        focusIfLost(open, button);
      }
    } catch (error) {
      running = false;
      fail(error, "install");
    } finally {
      installAbort = undefined;
    }
  }

  async function openApp() {
    if (running || !installed) return;
    if (expired(installed)) {
      applyRecord(installed);
      focusIfLost(button, open);
      return;
    }
    running = true;
    render("opening");
    try {
      await api.openInstallation(def.key);
      running = false;
      applyRecord(installed);
    } catch (error) {
      running = false;
      fail(error, "open");
    }
  }

  async function removeApp() {
    if (running || !installed) return;
    running = true;
    render("removing");
    try {
      await api.removeInstallation(def.key);
      installed = null;
      clearTimeout(timer);
      running = false;
      render("removed");
      button.dispatchEvent(new Event("go4pp-installation-change", { bubbles: true }));
      focusIfLost(button, remove);
    } catch (error) {
      running = false;
      fail(error, "remove");
    }
  }

  button.addEventListener("click", install);
  button.addEventListener("go4pp-installation-refresh", () => {
    if (!running) void api.activeInstallation(def.key).then(applyRecord, error => fail(error, "install"));
  });
  open.addEventListener("click", openApp);
  remove.addEventListener("click", removeApp);
  const win = doc.defaultView;
  win.addEventListener("pagehide", () => installAbort?.abort());
  doc.addEventListener("visibilitychange", () => {
    if (!doc.hidden && !running && installed && expired(installed)) applyRecord(installed);
  });
  render("checkingLocal");
  return Promise.resolve().then(() => api.activeInstallation(def.key)).then(applyRecord, (error) => fail(error, "install"));
}

export async function enhanceShopInstall(root = document, api) {
  const doc = root.ownerDocument || root;
  const language = doc.documentElement.lang.toLowerCase().split("-")[0];
  const text = MESSAGES[language] ?? MESSAGES.en;
  const buttons = [...root.querySelectorAll("button[data-install-app]")].filter((button) => !mounted.has(button));
  if (!buttons.length) return;
  for (const button of buttons) {
    mounted.add(button);
    button.disabled = true;
  }
  let shared;
  try {
    shared = api ?? await import("./shopping-installer.js");
  } catch {
    shared = null;
  }
  await Promise.all(buttons.map((button) => {
    try {
      if (!shared || !["installFromStore", "activeInstallation", "removeInstallation", "openInstallation"].every((key) => typeof shared[key] === "function")) {
        throw new Error("unsupported_browser");
      }
      const def = parseInstallDefinition(button.dataset.installApp, doc.location.href);
      return register(button, def, shared, text);
    } catch (error) {
      const status = doc.createElement("span");
      status.className = "shop-install-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.textContent = text[errorMessage(error, "install")];
      button.after(status);
    }
  }));
}
