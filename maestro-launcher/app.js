(() => {
  "use strict";
  const strings = {
    en: { language: "Language", install: "Install", intro: "Open your own instance from this browser or installed shortcut.", heading: "Your instance", label: "Instance address", note: "Use an HTTPS address without credentials or query parameters. You sign in on the instance itself.", save: "Save address", open: "Open instance", clear: "Forget address", saved: "Address saved on this device.", temporary: "Address available for this visit. This browser does not allow persistent storage.", invalid: "Enter an HTTPS URL without a username, password, query, or fragment.", removed: "Saved address cleared." },
    es: { language: "Idioma", install: "Instalar", intro: "Abre tu propia instancia desde este navegador o acceso directo instalado.", heading: "Tu instancia", label: "Dirección de la instancia", note: "Usa una dirección HTTPS sin credenciales ni parámetros de consulta. Inicia sesión en la instancia.", save: "Guardar dirección", open: "Abrir instancia", clear: "Olvidar dirección", saved: "Dirección guardada en este dispositivo.", temporary: "La dirección está disponible durante esta visita. El navegador no permite guardarla.", invalid: "Escribe una URL HTTPS sin usuario, contraseña, parámetros ni fragmento.", removed: "Dirección guardada eliminada." },
    pt: { language: "Idioma", install: "Instalar", intro: "Abra sua própria instância pelo navegador ou pelo atalho instalado.", heading: "Sua instância", label: "Endereço da instância", note: "Use um endereço HTTPS sem credenciais ou parâmetros. Entre na sua conta na própria instância.", save: "Salvar endereço", open: "Abrir instância", clear: "Esquecer endereço", saved: "Endereço salvo neste dispositivo.", temporary: "O endereço está disponível nesta visita. O navegador não permite salvar.", invalid: "Informe uma URL HTTPS sem usuário, senha, parâmetros ou fragmento.", removed: "Endereço salvo removido." },
  };
  const language = window.go4ppLanguage;
  const form = document.querySelector("form");
  const field = document.querySelector("#instance");
  const open = document.querySelector("#open");
  const forget = document.querySelector("#forget");
  const status = document.querySelector("#settings-status");
  const key = "go4pp-instance:v1:" + document.documentElement.dataset.app;
  let saved;
  let state;

  function normalize(value) {
    const text = value.trim();
    if (!/^https:\/\//i.test(text) || /\s/.test(text)) return null;
    try {
      const url = new URL(text);
      return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash ? url.href : null;
    } catch {
      return null;
    }
  }

  function render() {
    const copy = language.render(strings);
    const destination = saved && normalize(field.value) === saved ? saved : null;
    open.hidden = !destination;
    if (destination) open.href = destination;
    else open.removeAttribute("href");
    forget.hidden = !saved;
    status.textContent = state ? copy[state] : "";
    status.dataset.state = state === "invalid" ? "error" : state === "saved" ? "success" : "";
    field.setAttribute("aria-invalid", state === "invalid" ? "true" : "false");
  }

  try { saved = normalize(localStorage.getItem(key) || ""); } catch {}
  if (saved) field.value = saved;
  form.addEventListener("submit", event => {
    event.preventDefault();
    const address = normalize(field.value);
    if (!address) { state = "invalid"; render(); return; }
    saved = address;
    field.value = address;
    try {
      localStorage.setItem(key, address);
      state = "saved";
    } catch {
      state = "temporary";
    }
    render();
  });
  field.addEventListener("input", () => { state = null; render(); });
  forget.addEventListener("click", () => {
    try { localStorage.removeItem(key); } catch {}
    saved = null;
    field.value = "";
    state = "removed";
    render();
    field.focus();
  });
  language.onChange(render);
  render();
})();
