const descriptions = {
  en: { heading:"Shopping", open:"Open", resources:"Resources", available:"Running", stopped:"Stopped", unmeasured:"Waiting for sample", partial:"Partial measurement", browser:"In the browser", noValue:"—" },
  es: { heading:"Tienda de apps", open:"Abrir", resources:"Recursos", available:"En ejecución", stopped:"Detenido", unmeasured:"Esperando medición", partial:"Medición parcial", browser:"En el navegador", noValue:"—" },
  pt: { heading:"Shopping de apps", open:"Abrir", resources:"Recursos", available:"Rodando", stopped:"Parado", unmeasured:"Aguardando leitura", partial:"Amostra parcial", browser:"No navegador", noValue:"—" },
};
const encode = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]);
const number = value => Number.isFinite(value) && value >= 0;

export function shoppingHTML(config, { sources = [], lang = "pt", now = Math.floor(Date.now()/1000), isOwner = false } = {}) {
  const language = String(lang).toLowerCase().split("-")[0];
  const locale = Object.hasOwn(descriptions, language) ? language : "pt";
  const labels = descriptions[locale];
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits:1 });
  const index = new Map(sources.map(s => [s.id, s]));
  const value = (n,suffix) => number(n) ? format.format(n) + suffix : labels.noValue;
  const cards = [...config.apps.values()].filter(app => !app.ownerOnly || isOwner === true).map(app => {
    const sample = index.get(app.id);
    const fresh = sample && Number.isInteger(sample.sampledAt) && sample.sampledAt >= now - 90 && sample.sampledAt <= now;
    const status = !fresh ? labels.unmeasured : sample.running === true ? labels.available :
      sample.running === false ? labels.stopped : labels.unmeasured;
    const values = fresh && (sample.coverage === "measured" || sample.coverage === "partial") ? sample : {};
    const project = "go4pp-shop-" + app.id;
    return `<article class="go4pp-shopping-card"><header><span aria-hidden="true">${encode(app.initials)}</span><h3>${encode(app.name)}</h3></header><p>${encode(app.description)}</p><p>${status}</p><dl><div><dt>CPU</dt><dd>${value(values.cpuPct,"%")}</dd></div><div><dt>RAM</dt><dd>${value(values.ramMiB," MiB")}</dd></div></dl>${fresh && sample.coverage === "partial" ? "<small>" + labels.partial + "</small>" : ""}<footer><a href="/apps/abrir/${encode(app.id)}?lang=${locale}">${labels.open}</a><a href="/programas?projeto=${encodeURIComponent(project)}">${labels.resources}</a></footer></article>`;
  }).join("");
  const tools = [...(config.tools?.values() ?? [])].map(tool =>
    `<article class="go4pp-shopping-card"><header><span aria-hidden="true">${encode(tool.initials)}</span><h3>${encode(tool.name)}</h3></header><p>${encode(tool.description)}</p><p>${labels.browser}</p><footer><a href="${encode(tool.path)}?lang=${locale}">${labels.open}</a></footer></article>`
  ).join("");
  return `<section class="go4pp-shopping" id="shopping"><h2>${labels.heading}</h2><div class="go4pp-shopping-grid">${cards}${tools}</div></section>`;
}
