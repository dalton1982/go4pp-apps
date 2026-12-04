# Shopping integration for a hosted Go4pp admin

This Node.js 22 reference connects provisioned server apps and browser tools to an authenticated admin. It provides the Shopping cards, server launch route, app session gateway and shared menu. The hosting operator provides the admin, its authorization, TLS, the resource collector and the processes listed in its configuration.

See the [community integration](community/README.md) for the authenticated RLA catalog and browser package installer.

## Start the services

1. Follow the [server app guides](../server/shopping/README.md) for the applications you want. Keep their published container ports on IPv4 loopback and finish first-run account setup.
2. Copy [config.example.json](config.example.json) to a private configuration directory. Replace the example DNS names with distinct HTTPS hosts under the same registrable domain as your admin. Keep only the apps you installed and set their ports to the local ports from their Compose guides.
3. Generate a dedicated credential and let the admin and gateway processes read it. Keep the file outside the checkout. This is a launch credential for your installation.

```sh
umask 077
mkdir -p ~/.config/go4pp-shopping
openssl rand -hex 32 > ~/.config/go4pp-shopping/shop-key
export GO4PP_SHOP_KEY_FILE="$HOME/.config/go4pp-shopping/shop-key"
export GO4PP_SHOP_CONFIG_FILE="$HOME/.config/go4pp-shopping/config.json"
node hosted-shopping/gateway.mjs
```

Route only the listed app hosts to the gateway's configured loopback HTTP listener from your HTTPS reverse proxy. Preserve the request Host and Origin and enable WebSocket upgrades. Let long-running event streams flush promptly. Keep the admin on its own origin and use host-only admin cookies. The gateway can also load the key via the systemd credential name `shop-key`.

## Connect the admin

- Render `shoppingHTML(config, {sources, lang, isOwner})` on the signed-in `/apps` page and load [cards.css](cards.css). Set `isOwner` from your server-side authorization. Mark the server route and authenticated HTML private and non-cacheable.
- Mount `renderLaunch` at `/apps/abrir/:id` behind the operator authorization for opening server applications. When adapting a server request to the web Request type, construct its URL from the configured admin origin.
- Wire `/programas?projeto=go4pp-shop-<id>` to the matching Compose project. Render CPU and RAM only from that project's collector. The menu uses the admin's `/painel`, `/apps#shopping` and the wallet and invitations sections of `/facil`.

The example config lists the [six packaged server apps](../server/shopping/README.md). Optionally configure independently provisioned Cap, OpenProject and OpenSEO instances under `apps`. These three require `authorizeOwner` at launch, in addition to normal server-app authorization. Preserve the upstream login or configure its own supported identity integration.

Add a browser tool ID to `tools` once the admin serves that package. Mount [RLA Checksum](../checksum/) at `/apps/ferramentas/rla-checksum/`, [RLA Workbench](../workbench/) at `/apps/ferramentas/rla-workbench/` and [OpenWp](../apps/openwp/) at `/apps/ferramentas/openwp/`. Keep each tool's relative assets under its own path. Browser tools execute in the browser and have no server resource card.

```js
import { readFile } from "node:fs/promises";
import { loadShoppingConfig, signingKey } from "./hosted-shopping/config.mjs";
import { renderLaunch } from "./hosted-shopping/launch.mjs";

const config = await loadShoppingConfig(process.env.GO4PP_SHOP_CONFIG_FILE);
const key = signingKey((await readFile(process.env.GO4PP_SHOP_KEY_FILE, "utf8")).trim());

// Each server supplies its own existing privilege check.
const response = await renderLaunch(request, {
  config,
  key,
  authorize: canOpenServerApps,
  authorizeOwner: isOwner,
});
```

The resource collector supplies `sources` entries with `id`, `sampledAt` in Unix seconds, `running` as a boolean, `coverage` as `measured` or `partial`, and optional numeric `cpuPct` and `ramMiB`. A sample older than 90 seconds displays as unavailable. A missing metric stays blank. The CPU percentage follows the collector's unit, which should be consistent across apps.

The launch page exchanges a 45-second signed ticket for a one-hour, host-only app gateway session. The app retains its native login. Use a single gateway process because spent tickets are tracked in memory. When restarting, previously spent tickets may still have up to 45 seconds left on their original lifetime. Rotating the key in both processes invalidates gateway sessions.

After installation, open the admin Shopping, select an app, and continue to the Go4pp menu and native app page. Test an authorized login, a direct visit from a fresh browser, and the link to that app’s resource project.

```sh
node --test hosted-shopping/shopping.test.mjs
```

Licensed under [Apache 2.0](../LICENSE).
