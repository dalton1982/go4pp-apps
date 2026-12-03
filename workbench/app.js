(() => {
  "use strict";
  const statusUrl = "https://go4pp.com/rede/api/resumo";
  const strings = {
    en: { language: "Language", install: "Install", intro: "Read the public RLA ledger and check the SHA-256 of an individual file on your device.", ledger: "Public ledger", refresh: "Refresh", chain: "Chain", height: "Block height", protocol: "Protocol", validators: "Validators", genesis: "Genesis SHA-256", ledgerLink: "Open public network status", loading: "Reading the public ledger…", loaded: "Latest response from the public RLA gateway.", offline: "The gateway is unavailable. Verify a file offline below.", heading: "Verify a file", file: "Choose a file", expected: "Expected SHA-256 (optional)", privacy: "Files stay on this device. Compare the result with a digest from a trusted source.", checking: "Calculating SHA-256…", checked: "SHA-256 calculated.", match: "The SHA-256 matches.", mismatch: "The SHA-256 differs.", invalid: "Enter a 64-character hexadecimal SHA-256.", tooLarge: "Choose a file that is 256 MiB or smaller.", checksumError: "Unable to calculate the SHA-256. Open the app from HTTPS or localhost if needed." },
    es: { language: "Idioma", install: "Instalar", intro: "Consulta el registro público de RLA y verifica el SHA-256 de un archivo en tu dispositivo.", ledger: "Registro público", refresh: "Actualizar", chain: "Red", height: "Altura de bloque", protocol: "Protocolo", validators: "Validadores", genesis: "SHA-256 del génesis", ledgerLink: "Abrir estado público de la red", loading: "Consultando el registro público…", loaded: "Última respuesta de la pasarela pública de RLA.", offline: "La pasarela no está disponible. Puedes verificar un archivo sin conexión.", heading: "Verificar un archivo", file: "Seleccionar archivo", expected: "SHA-256 esperado (opcional)", privacy: "El archivo se queda en este dispositivo. Compara el resultado con un hash de una fuente fiable.", checking: "Calculando SHA-256…", checked: "SHA-256 calculado.", match: "El SHA-256 coincide.", mismatch: "El SHA-256 es diferente.", invalid: "Introduce un SHA-256 hexadecimal de 64 caracteres.", tooLarge: "Selecciona un archivo de hasta 256 MiB.", checksumError: "No se pudo calcular el SHA-256. Abre la aplicación por HTTPS o localhost si es necesario." },
    pt: { language: "Idioma", install: "Instalar", intro: "Consulte o registro público da RLA e verifique o SHA-256 de um arquivo no seu dispositivo.", ledger: "Registro público", refresh: "Atualizar", chain: "Rede", height: "Altura do bloco", protocol: "Protocolo", validators: "Validadores", genesis: "SHA-256 do gênese", ledgerLink: "Abrir estado público da rede", loading: "Consultando o registro público…", loaded: "Última resposta do gateway público da RLA.", offline: "O gateway está indisponível. Você pode verificar um arquivo sem conexão.", heading: "Verificar um arquivo", file: "Selecionar arquivo", expected: "SHA-256 esperado (opcional)", privacy: "O arquivo fica neste dispositivo. Compare o resultado com um hash de uma fonte confiável.", checking: "Calculando SHA-256…", checked: "SHA-256 calculado.", match: "O SHA-256 confere.", mismatch: "O SHA-256 é diferente.", invalid: "Informe um SHA-256 hexadecimal de 64 caracteres.", tooLarge: "Selecione um arquivo de até 256 MiB.", checksumError: "Não foi possível calcular o SHA-256. Se necessário, abra o app por HTTPS ou localhost." },
  };
  const language = window.go4ppLanguage;
  const refresh = document.querySelector("#refresh");
  const ledgerStatus = document.querySelector("#ledger-status");
  const file = document.querySelector("#file");
  const expected = document.querySelector("#expected");
  const result = document.querySelector("#checksum");
  const fileStatus = document.querySelector("#file-status");
  const sha256 = /^[0-9a-f]{64}$/i;
  let ledger;
  let ledgerState = "loading";
  let fileState;
  let digest;

  function render() {
    const copy = language.render(strings);
    ledgerStatus.textContent = copy[ledgerState];
    ledgerStatus.dataset.state = ledgerState === "offline" ? "error" : "";
    document.querySelector("#chain").textContent = ledger?.chain || "—";
    const number = new Intl.NumberFormat(language.value());
    for (const key of ["height", "protocol", "validators"]) {
      document.getElementById(key).textContent = ledger ? number.format(ledger[key]) : "—";
    }
    document.querySelector("#genesis").textContent = ledger?.genesis || "—";
    result.hidden = !digest;
    result.textContent = digest || "";
    const target = expected.value.trim().toLowerCase();
    const check = digest && (target ? (!sha256.test(target) ? "invalid" : target === digest ? "match" : "mismatch") : "checked");
    const state = fileState || check;
    fileStatus.textContent = state ? copy[state] : "";
    fileStatus.dataset.state = ["invalid", "mismatch", "checksumError", "tooLarge"].includes(state) ? "error" :
      state === "match" ? "success" : "";
  }

  async function readLedger() {
    refresh.disabled = true;
    ledgerState = "loading";
    render();
    try {
      const response = await fetch(statusUrl, { credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Status request failed");
      const data = await response.json();
      const chain = data?.chain;
      const { altura: height, protocolo: protocol, validadores: validators, genesis_file_sha256: genesis } = data?.cadeia || {};
      if (!/^[a-z0-9-]{1,64}$/.test(chain || "") ||
          ![height, protocol, validators].every(value => Number.isSafeInteger(value) && value >= 0)) {
        throw new Error("Invalid status response");
      }
      ledger = { chain, height, protocol, validators, genesis: typeof genesis === "string" && sha256.test(genesis) ? genesis : "" };
      ledgerState = "loaded";
    } catch {
      ledger = null;
      ledgerState = "offline";
    } finally {
      refresh.disabled = false;
      render();
    }
  }

  async function readFile() {
    const input = file.files[0];
    digest = null;
    fileState = input && input.size > 256 * 1024 ** 2 ? "tooLarge" : null;
    if (!input || fileState) { render(); return; }
    file.disabled = true;
    fileState = "checking";
    render();
    try {
      const bytes = await input.arrayBuffer();
      const output = await crypto.subtle.digest("SHA-256", bytes);
      digest = Array.from(new Uint8Array(output), byte => byte.toString(16).padStart(2, "0")).join("");
      fileState = null;
    } catch {
      fileState = "checksumError";
    } finally {
      file.disabled = false;
      render();
    }
  }

  refresh.addEventListener("click", readLedger);
  file.addEventListener("change", readFile);
  expected.addEventListener("input", render);
  language.onChange(render);
  render();
  readLedger();
})();
