# OpenWp

OpenWp is a small static Go4pp app for starting a WhatsApp conversation without saving a contact. This implementation is written for web browsers and does not reuse upstream Flutter code, graphics or layout. It is inspired by [swarupbhc/OpenWp](https://github.com/swarupbhc/OpenWp) by Swarup Bhanja Chowdhury. The original MIT notice is in [LICENSE.upstream.txt](LICENSE.upstream.txt).

The form validates the international number locally and builds the [official WhatsApp click-to-chat URL](https://faq.whatsapp.com/5913398998672934/?locale=pt_BR) only for a real user click. The optional message is URL-encoded and opens as a draft. Phone and message data are not sent to Go4pp or persisted by the app. Initial language follows the browser's supported preferences, with English fallback and a manual English, Portuguese or Spanish selector.

## Serving and installing

Serve the following files at `/rede/apps/openwp/` or a different directory with the same trailing slash. They use relative URLs. Redirect the directory URL to its slash-terminated version.

| File | Content type |
| --- | --- |
| `index.html` served for the directory | `text/html; charset=utf-8` |
| `openwp.css` | `text/css; charset=utf-8` |
| `openwp.mjs`, `chat-link.mjs`, `sw.js` | `text/javascript; charset=utf-8` |
| `manifest.webmanifest` | `application/manifest+json` |
| `icon-192.png`, `icon-512.png` | `image/png` |

HTTPS and localhost support service-worker registration. The worker and manifest use the app directory as their scope. The worker caches the app shell and first-party static assets for offline use. Opening a WhatsApp conversation still needs network access. Set `Cache-Control: no-cache` for the HTML and worker and let the browser check the manifest for updates. The install button uses the browser prompt where available, with browser-menu instructions on other devices.

Use this policy on the HTML response.

~~~text
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; worker-src 'self'; manifest-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
~~~

The service worker must be able to fetch the same-origin app shell. Serve `sw.js` without the HTML policy or use `connect-src 'self'` on that worker response. The outer Go4pp page can list this hosted HTTPS URL. A single-HTML Shopping sandbox package has different navigation permissions.

## Local verification

Run the pure link and language tests with Node.js 22 or later.

~~~sh
node --test chat-link.test.mjs
~~~

`node browser-qa.mjs` starts an ephemeral loopback server under the expected subpath. It requires Playwright and Chromium. Set `OPENWP_PLAYWRIGHT` to the Playwright package location if needed and `OPENWP_CHROME` to the browser executable if using an existing Chromium. The browser test blocks all external requests, exercises a synthetic number and checks installed-app scope, offline reloading, validation, localization and the install handler. It never contacts WhatsApp.
