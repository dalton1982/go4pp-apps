import { enhanceShopInstall } from "./shopping-install-controls.js";
import { listInstallations, openInstallation, removeInstallation } from "./shopping-installer.js";

const messages = {
  pt: {
    heading: "Apps da comunidade", publish: "Publicar um app", format: "Formato e instalação",
    search: "Nome ou link do GitHub", find: "Procurar", load: "Carregando catálogo…",
    unavailable: "O catálogo da RLA está indisponível.", retry: "Tentar novamente",
    empty: "Nenhum app da comunidade foi publicado na RLA.", match: "Nenhum app publicado corresponde à busca.",
    github: "Use um endereço do GitHub, como github.com/autor/app.", more: "Carregar mais",
    source: "Código", homepage: "Site do app", install: "Instalar no navegador",
    installed: "Instalados neste navegador", open: "Abrir", remove: "Remover",
    localError: "Não foi possível acessar as instalações neste navegador.",
  },
  en: {
    heading: "Community apps", publish: "Publish an app", format: "Format and installation",
    search: "Name or GitHub link", find: "Search", load: "Loading catalog…",
    unavailable: "The RLA catalog is unavailable.", retry: "Try again",
    empty: "No community apps have been published on RLA.", match: "No published apps match the search.",
    github: "Use a GitHub address such as github.com/owner/app.", more: "Load more",
    source: "Source", homepage: "App website", install: "Install in this browser",
    installed: "Installed in this browser", open: "Open", remove: "Remove",
    localError: "Installations are unavailable in this browser.",
  },
  es: {
    heading: "Apps de la comunidad", publish: "Publicar una app", format: "Formato e instalación",
    search: "Nombre o enlace de GitHub", find: "Buscar", load: "Cargando catálogo…",
    unavailable: "El catálogo de RLA no está disponible.", retry: "Reintentar",
    empty: "Todavía no hay apps de la comunidad publicadas en RLA.", match: "Ninguna app publicada coincide con la búsqueda.",
    github: "Usa una dirección de GitHub como github.com/autor/app.", more: "Cargar más",
    source: "Código", homepage: "Sitio de la app", install: "Instalar en el navegador",
    installed: "Instaladas en este navegador", open: "Abrir", remove: "Eliminar",
    localError: "Las instalaciones no están disponibles en este navegador.",
  },
};

const language = locale => String(locale).toLowerCase().split("-")[0];
const safeGitHub = /^(?:https:\/\/)?github\.com\/([a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100})(?:\/tree\/([a-f0-9]{40}))?\/?$/i;
const catalogURL = "/api/painel/shopping/comunidade";

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action, className = "btn peq") {
  const node = element("button", text, className);
  node.type = "button";
  if (action) node.addEventListener("click", action);
  return node;
}

function link(text, url, external = false) {
  const node = element("a", text, "btn peq");
  node.href = url;
  if (external) {
    node.target = "_blank";
    node.rel = "noopener noreferrer";
  }
  return node;
}

export function communityLabel(locale) {
  return (messages[language(locale)] || messages.en).heading;
}

export function githubSearch(value) {
  const clean = String(value).trim();
  if (!/:\/\/|github\.com\//i.test(clean)) return {text:clean.toLowerCase()};
  const match = clean.match(safeGitHub);
  return match ? {repo:match[1].toLowerCase(), commit:match[2]?.toLowerCase()} : null;
}

function matches(item, search) {
  if (!search) return false;
  if (search.repo) {
    const repo = item.source_url.match(safeGitHub);
    return repo && repo[1].toLowerCase() === search.repo && (!search.commit || repo[2] === search.commit);
  }
  return !search.text || [item.name, item.description, item.source_url].some(value =>
    typeof value === "string" && value.toLowerCase().includes(search.text));
}

function validItem(item) {
  if (!item?.install || typeof item.name !== "string" || typeof item.source_url !== "string" ||
      !/^r[1-9][0-9]{0,17}$/.test(item.resourceId) || !item.source_url.startsWith("https://github.com/") ||
      !item.source_url.match(safeGitHub)?.[2]) return false;
  try {
    const url = new URL(item.homepage);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function communityCard(item, text) {
  const card = element("article", "", "cartao lanc");
  const top = element("div", "", "top");
  const icon = element("span", item.name.slice(0, 2).toUpperCase(), "shop-icon");
  icon.setAttribute("aria-hidden", "true");
  const info = element("div");
  info.append(element("b", item.name), element("p", item.version, "m"));
  top.append(icon, info);
  card.append(top);
  if (item.description) card.append(element("p", item.description, "shop-description"));
  const actions = element("div", "", "rodape");
  if (item.install) {
    const install = button(text.install, null, "btn prim peq");
    install.dataset.installApp = JSON.stringify(item.install);
    actions.append(install);
  }
  actions.append(link(text.source, item.source_url, true), link(text.homepage, item.homepage, true));
  card.append(actions);
  return card;
}

export function mountCommunity(root, locale, request = fetch) {
  if (!root || root.dataset.communityReady) return;
  root.dataset.communityReady = "true";
  const lang = language(locale);
  const text = messages[lang] || messages.en;
  const heading = element("div", "", "secao");
  heading.append(element("h2", text.heading));
  const tools = element("div", "", "shop-community-tools");
  const form = element("form", "", "shop-community-search");
  form.setAttribute("role", "search");
  form.setAttribute("aria-label", text.heading);
  const input = element("input", "", "ent");
  input.type = "search";
  input.maxLength = 200;
  input.placeholder = text.search;
  input.setAttribute("aria-label", text.search);
  const submit = element("button", text.find, "btn");
  submit.type = "submit";
  form.append(input, submit);
  tools.append(form, link(text.publish, "https://go4pp.com/rede/apps/publicar/?lang=" + (messages[lang] ? lang : "en"), true),
    link(text.format, "https://go4pp.com/rede/apps/formato.txt", true));
  const status = element("p", "", "m shop-community-status");
  status.setAttribute("role", "status");
  const list = element("div", "", "lancador shop-community-grid");
  const library = element("div", "", "shop-community-library");
  let items = new Map();
  let search = {text:""};
  let next = null;
  let state = "loading";
  let loading = false;
  let retryCursor = null;
  const more = button(text.more, () => void load(state === "error" ? retryCursor : next));
  root.replaceChildren(heading, tools, status, list, more, library);

  const cards = new Map();
  function render() {
    const shown = [...items.values()].filter(item => matches(item, search));
    const allowed = new Set(shown.map(item => item.resourceId));
    for (const [id, card] of cards) {
      if (!allowed.has(id)) card.remove();
    }
    for (const item of shown) {
      const card = cards.get(item.resourceId) || communityCard(item, text);
      cards.set(item.resourceId, card);
      if (!list.contains(card)) list.append(card);
    }
    status.textContent = !search ? text.github : state === "loading" ? text.load : state === "error" ? text.unavailable :
      shown.length ? "" : items.size || next ? text.match : text.empty;
    more.hidden = state !== "error" && !next;
    more.disabled = loading;
    more.textContent = state === "error" ? text.retry : text.more;
    void enhanceShopInstall(list);
  }

  async function load(cursor = null) {
    if (loading) return;
    if (cursor !== null && !/^r[1-9][0-9]{0,17}$/.test(cursor)) return;
    loading = true;
    retryCursor = cursor;
    state = "loading";
    render();
    try {
      const url = cursor ? catalogURL + "?apos=" + encodeURIComponent(cursor) : catalogURL;
      const response = await request(url, {cache:"no-store", credentials:"same-origin", signal:AbortSignal.timeout(8000)});
      if (!response.ok || response.redirected) throw new Error();
      const data = await response.json();
      if (data.chain !== "rla-mainnet-1" || data.status !== "available" || !Array.isArray(data.items)) throw new Error();
      if (!cursor) {
        items = new Map();
        cards.clear();
        list.replaceChildren();
      }
      for (const item of data.items.filter(validItem)) items.set(item.resourceId, item);
      next = data.truncated && data.next !== cursor && /^r[1-9][0-9]{0,17}$/.test(data.next) ? data.next : null;
      state = "ready";
    } catch {
      state = "error";
    } finally {
      loading = false;
      render();
    }
  }

  async function refreshLibrary() {
    try {
      const local = await listInstallations();
      library.replaceChildren();
      if (!local.length) return;
      library.append(element("h3", text.installed));
      const entries = element("ul");
      for (const app of local) {
        const row = element("li");
        const actions = element("div", "", "btns");
        actions.append(button(text.open, () => {
          try { openInstallation(app.key); } catch { status.textContent = text.localError; }
        }), button(text.remove, async () => {
          try {
            await removeInstallation(app.key);
            for (const card of cards.values()) {
              card.querySelector("button[data-install-app]")?.dispatchEvent(new Event("go4pp-installation-refresh"));
            }
            await refreshLibrary();
          }
          catch { status.textContent = text.localError; }
        }));
        row.append(element("span", app.name + " · " + app.version), actions);
        entries.append(row);
      }
      library.append(entries);
    } catch {
      library.replaceChildren(element("p", text.localError, "m"));
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    event.stopPropagation();
    search = githubSearch(input.value);
    render();
  });
  input.addEventListener("search", () => {
    if (!input.value) { search = {text:""}; render(); }
  });
  root.addEventListener("go4pp-installation-change", () => void refreshLibrary());
  void refreshLibrary();
  void load();
}
