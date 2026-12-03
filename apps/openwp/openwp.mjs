import { chatLink, normalizePhone, selectLanguage } from "./chat-link.mjs";

const copy = {
  en: {
    toolbar: "Tools", language: "Language", automatic: "Automatic", install: "Install",
    installInstructions: "Use your browser menu to install the app. On iPhone or iPad, open Safari’s Share menu and choose Add to Home Screen.",
    headline: "Open a chat.", subheadline: "Skip saving the contact.",
    description: "Enter a number and open its conversation in WhatsApp.",
    formTitle: "Chat details", phoneLabel: "Phone number",
    phoneHint: "Include the country code and area code.",
    invalidPhone: "Enter 7 to 15 digits starting with the country code.",
    messageLabel: "Message", optional: "Optional", messagePlaceholder: "What would you like to say?",
    openChat: "Open WhatsApp", privacy: "Your number and message stay in this tab until you open WhatsApp.",
    shopping: "Go4pp Shopping", upstream: "OpenWp project",
  },
  pt: {
    toolbar: "Ferramentas", language: "Idioma", automatic: "Automático", install: "Instalar",
    installInstructions: "Use o menu do navegador para instalar o app. No iPhone ou iPad, abra o menu Compartilhar do Safari e escolha Adicionar à Tela de Início.",
    headline: "Abra uma conversa.", subheadline: "Sem salvar o contato.",
    description: "Digite um número e abra a conversa no WhatsApp.",
    formTitle: "Dados da conversa", phoneLabel: "Número de telefone",
    phoneHint: "Inclua o código do país e o DDD.",
    invalidPhone: "Digite de 7 a 15 números, começando pelo código do país.",
    messageLabel: "Mensagem", optional: "Opcional", messagePlaceholder: "O que você gostaria de dizer?",
    openChat: "Abrir WhatsApp", privacy: "O número e a mensagem ficam nesta aba até você abrir o WhatsApp.",
    shopping: "Shopping Go4pp", upstream: "Projeto OpenWp",
  },
  es: {
    toolbar: "Herramientas", language: "Idioma", automatic: "Automático", install: "Instalar",
    installInstructions: "Usa el menú del navegador para instalar la app. En iPhone o iPad, abre el menú Compartir de Safari y elige Añadir a pantalla de inicio.",
    headline: "Abre una conversación.", subheadline: "Sin guardar el contacto.",
    description: "Escribe un número y abre su conversación en WhatsApp.",
    formTitle: "Datos del chat", phoneLabel: "Número de teléfono",
    phoneHint: "Incluye el código del país y de área.",
    invalidPhone: "Escribe entre 7 y 15 dígitos, empezando por el código del país.",
    messageLabel: "Mensaje", optional: "Opcional", messagePlaceholder: "¿Qué te gustaría decir?",
    openChat: "Abrir WhatsApp", privacy: "El número y el mensaje se quedan en esta pestaña hasta que abras WhatsApp.",
    shopping: "Tienda Go4pp", upstream: "Proyecto OpenWp",
  },
};

const form = document.querySelector("#chat-form");
const phone = document.querySelector("#phone");
const phoneError = document.querySelector("#phone-error");
const message = document.querySelector("#message");
const openChat = document.querySelector("#open-chat");
const language = document.querySelector("#language");
const install = document.querySelector("#install");
const installHelp = document.querySelector("#install-help");
let showPhoneError = false;
let installPrompt;

const settings = new URL(location.href);
const requestedLanguage = settings.searchParams.get("lang");
language.value = Object.hasOwn(copy, requestedLanguage) ? requestedLanguage : "auto";

function applyLanguage() {
  const locale = selectLanguage(language.value, navigator.languages ?? [navigator.language]);
  const translation = copy[locale];
  document.documentElement.lang = locale;
  for (const element of document.querySelectorAll("[data-copy]")) {
    element.textContent = translation[element.dataset.copy];
  }
  for (const element of document.querySelectorAll("[data-aria]")) {
    element.setAttribute("aria-label", translation[element.dataset.aria]);
  }
  for (const element of document.querySelectorAll("[data-placeholder]")) {
    element.placeholder = translation[element.dataset.placeholder];
  }
}

function updateChatLink() {
  const ready = Boolean(normalizePhone(phone.value));
  phoneError.hidden = ready || !showPhoneError;
  phone.setAttribute("aria-invalid", String(!phoneError.hidden));
  phone.setAttribute("aria-describedby", phoneError.hidden ? "phone-help" : "phone-help phone-error");
  if (ready) {
    openChat.href = "#open-chat";
    openChat.removeAttribute("aria-disabled");
    openChat.removeAttribute("tabindex");
  } else {
    openChat.removeAttribute("href");
    openChat.setAttribute("aria-disabled", "true");
    openChat.tabIndex = -1;
  }
}

openChat.addEventListener("click", (event) => {
  const href = chatLink(phone.value, message.value);
  if (!event.isTrusted || !href) {
    event.preventDefault();
    return;
  }
  // Build the outgoing anchor only during the user's activation so input cannot appear in a prefetch.
  openChat.href = href;
  setTimeout(updateChatLink, 0);
});

function standalone() {
  return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}

language.addEventListener("change", () => {
  if (language.value === "auto") settings.searchParams.delete("lang");
  else settings.searchParams.set("lang", language.value);
  history.replaceState(null, "", settings.href);
  applyLanguage();
});

form.addEventListener("input", updateChatLink);
phone.addEventListener("blur", () => {
  showPhoneError = phone.value.trim().length > 0;
  updateChatLink();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  showPhoneError = true;
  updateChatLink();
  if (openChat.hasAttribute("href")) openChat.focus();
  else phone.focus();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
});

window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  install.hidden = true;
  installHelp.hidden = true;
});

install.addEventListener("click", async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = undefined;
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "accepted") install.hidden = true;
      return;
    } catch {
      // The browser menu remains available when a native prompt cannot open.
    }
  }
  installHelp.hidden = !installHelp.hidden;
  install.setAttribute("aria-expanded", String(!installHelp.hidden));
});

applyLanguage();
updateChatLink();
install.hidden = standalone();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
    // Browsers can still open a chat if offline installation is unavailable.
  });
}
