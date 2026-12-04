# Community catalog and browser installer

The browser installer reads GitHub releases recorded on the public RLA mainnet. The catalog shows active registrations with a browser package. The installer verifies the package and installs a single-file app in the current browser's IndexedDB. The publisher form prepares records for local wallet signing. The host administrator deploys server packages separately.

This reference contains the community catalog handler and browser modules used by the hosted Go4pp admin. It expects Node.js 22 or newer and a production browser that supports Web Crypto, IndexedDB and the Streams APIs.

1. In the authenticated admin router, call `rotaComunidadeShopping(request, env, session)` from [server/community-shopping.mjs](server/community-shopping.mjs). The router expects a stable authenticated subject in `session.sub` and returns `null` for unrelated routes. Adapt the admin origin constant and the executor's parent-origin setting together when hosting on another domain.
2. Serve the [browser modules](browser/) from `/painel/` on the same admin origin. Add an element for the community catalog in the Apps page and call `mountCommunity(element, locale)` from `shopping-community.js`. Keep that element mounted during refreshes of other dashboard components.
3. Serve `/apps/comunidade/instalado` with the admin's authenticated layout. Include a `.shop-community-screen` container with `#community-back`, `#community-app-name` and `#community-status`, and load `/painel/shopping-viewer.js` as a module. Permit same-origin embedding on this viewer through `frame-src 'self'`. The catalog handler supplies the separate opaque `/apps/comunidade/executor` frame and its own content security policy.

An entry's package reference is resolved by resource number, release version, expected byte count and SHA-256. Keep the catalog and package paths authenticated and uncacheable. Preserve the existing frame sandbox, the absence of `allow-same-origin` on both frames, and the source and origin checks on the viewer's message handler.

```sh
node --test hosted-shopping/community/server/community-shopping.test.mjs
```

[Publish an app](https://go4pp.com/rede/apps/publicar/) · [Package format](https://go4pp.com/rede/apps/formato.txt) · [Apache License 2.0](../../LICENSE)
