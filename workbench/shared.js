(() => {
  "use strict";
  const language = document.querySelector("#language");
  const languages = ["en", "es", "pt"];
  const normalize = value => value?.split("-")[0].toLowerCase();
  const appName = document.documentElement.dataset.app;
  const key = "go4pp-app-language:" + appName;

  let stored;
  try { stored = localStorage.getItem(key); } catch {}
  const requested = new URLSearchParams(location.search).get("lang");
  const browserLanguages = navigator.languages || [navigator.language];
  const locale = [requested, stored, ...browserLanguages].map(normalize)
    .find(candidate => languages.includes(candidate)) || "en";
  language.value = locale;

  window.go4ppLanguage = {
    value: () => language.value,
    render(table) {
      const copy = table[language.value];
      document.documentElement.lang = language.value;
      document.querySelectorAll("[data-copy]").forEach(element => {
        element.textContent = copy[element.dataset.copy];
      });
      return copy;
    },
    onChange(callback) {
      language.addEventListener("change", () => {
        try { localStorage.setItem(key, language.value); } catch {}
        callback();
      });
    }
  };

  const install = document.querySelector("#install");
  let prompt;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    prompt = event;
    install.hidden = false;
  });
  install.addEventListener("click", async () => {
    if (!prompt) return;
    await prompt.prompt();
    prompt = null;
    install.hidden = true;
  });
  if (location.protocol === "https:" || location.protocol === "http:") {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(new URL("sw.js", location.href)).catch(() => {});
    }
  }
})();
