export function normalizePhone(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!/^\+?[0-9][0-9 ().-]*$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  return /^[1-9][0-9]{6,14}$/.test(digits) ? digits : null;
}

export function chatLink(phone, message = "") {
  const digits = normalizePhone(phone);
  if (!digits || typeof message !== "string") return null;
  const url = new URL("https://wa.me/" + digits);
  if (message.trim()) url.searchParams.set("text", message);
  return url.href;
}

export function selectLanguage(selection, browserLanguages = []) {
  const supported = ["en", "pt", "es"];
  if (supported.includes(selection)) return selection;
  for (const language of browserLanguages) {
    if (typeof language !== "string") continue;
    const base = language.toLowerCase().split("-")[0];
    if (supported.includes(base)) return base;
  }
  return "en";
}
