# Go4pp local admin 0.1.5

The local admin manages the bundled Go4pp public portal (`0.1.2`) on a server you control. Its Shopping opens RLA Checksum, RLA Workbench and OpenWp in the browser with official visual previews, detail modals and browser caching. The admin links to separately installed Claquete and Maestro instances when their health checks are configured.

[Download the source package](https://raw.githubusercontent.com/dalton1982/go4pp-apps/main/downloads/go4pp-local-admin-0.1.5.zip) · [SHA-256](../downloads/go4pp-local-admin-0.1.5.sha256)

1. Verify the ZIP against its SHA-256 and extract it into a new directory.
2. Run the following commands from that directory with Node.js 22 or newer.

```sh
node setup.mjs
node server.mjs
```

3. Open [the local admin](http://localhost:18791/). Read the generated local account credentials privately from `.local/first-login.json`.
4. Sign in as an administrator and start the public portal from the dashboard. The bundled portal defaults to port 18790.

The admin binds to loopback and uses per-installation accounts and configuration. For a remote installation, forward the local admin port privately over SSH. The packaged [server app recipes](../server/shopping/README.md) have their own Compose setup and account configuration.

Run `npm test` from the extracted directory to verify the local account, portal lifecycle and resource monitoring flows.
