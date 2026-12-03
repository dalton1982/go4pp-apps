import { readInstallation } from "./shopping-installer.js";

const labels = {
  pt:{back:"Voltar ao Shopping",loading:"Abrindo app…",missing:"Este app não está instalado neste navegador.",failed:"Não foi possível abrir o app instalado."},
  en:{back:"Back to Shopping",loading:"Opening app…",missing:"This app is not installed in this browser.",failed:"Could not open the installed app."},
  es:{back:"Volver a la tienda",loading:"Abriendo app…",missing:"Esta app no está instalada en este navegador.",failed:"No se pudo abrir la app instalada."},
};
const lang = new URL(location.href).searchParams.get("lang") || document.documentElement.lang;
const text = labels[lang.split("-")[0].toLowerCase()] || labels.en;
const screen = document.querySelector(".shop-community-screen");
const back = document.getElementById("community-back");
const status = document.getElementById("community-status");
const heading = document.getElementById("community-app-name");
back.textContent = text.back;
status.textContent = text.loading;

async function open() {
  let installed;
  try {
    const key = decodeURIComponent(location.hash.slice(1));
    installed = await readInstallation(key);
  } catch (error) {
    status.textContent = error.message === "app_missing" ? text.missing : text.failed;
    return;
  }
  if (!installed || typeof installed.html !== "string" || installed.html.length > 1024 * 1024) {
    status.textContent = text.missing;
    return;
  }
  heading.textContent = installed.name;
  document.title = installed.name + " · go4pp";
  const frame = document.createElement("iframe");
  frame.title = installed.name;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.referrerPolicy = "no-referrer";
  frame.src = "/apps/comunidade/executor";
  let sent = false;
  const timer = setTimeout(() => {
    window.removeEventListener("message", ready);
    frame.remove();
    status.textContent = text.failed;
  }, 8000);
  function ready(event) {
    if (!frame.contentWindow || event.source !== frame.contentWindow || event.origin !== "null") return;
    if (!sent && event.data?.type === "go4pp-executor-ready-v1") {
      sent = true;
      frame.contentWindow.postMessage({type:"go4pp-open-v1", body:installed.html, title:installed.name}, "*");
    } else if (sent && event.data?.type === "go4pp-app-open-v1") {
      window.removeEventListener("message", ready);
      clearTimeout(timer);
      status.hidden = true;
    }
  }
  window.addEventListener("message", ready);
  screen.append(frame);
}
void open();
