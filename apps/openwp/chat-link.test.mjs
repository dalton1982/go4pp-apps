import assert from "node:assert/strict";
import { test } from "node:test";
import { chatLink, normalizePhone, selectLanguage } from "./chat-link.mjs";

test("normalizes international number formatting and rejects invalid input", () => {
  assert.equal(normalizePhone("+1 (202) 555-0137"), "12025550137");
  assert.equal(normalizePhone(" +44 20 7946 0991 "), "442079460991");
  for (const input of ["", "0012025550137", "+0123456789", "123456", "+1234567890123456", "+12025550137x4", "foo", "＋１２０２５５５０１３７"]) {
    assert.equal(normalizePhone(input), null, input);
  }
});

test("makes a fixed WhatsApp HTTPS URL and encodes message data without creating extra parameters", () => {
  const message = "Olá & 😀\n?text=another";
  const url = new URL(chatLink("+1 (202) 555-0137", message));
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/12025550137");
  assert.deepEqual([...url.searchParams], [["text", message]]);
  assert.equal(chatLink("12025550137", "  "), "https://wa.me/12025550137");
  assert.equal(chatLink("http://example.test", "hello"), null);
});

test("resolves manual language, approved browser locales and English fallback", () => {
  assert.equal(selectLanguage("auto", ["pt-BR", "en-US"]), "pt");
  assert.equal(selectLanguage("auto", ["fr-FR", "es-MX"]), "es");
  assert.equal(selectLanguage("es", ["en-US"]), "es");
  assert.equal(selectLanguage("auto", ["fr-FR"]), "en");
});
