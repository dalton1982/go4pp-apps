# Go4pp public web apps

## Install Go4pp

| Package | Download and verify | Use it for |
| --- | --- | --- |
| Local admin 0.1.3 | [ZIP](https://raw.githubusercontent.com/dalton1982/go4pp-apps/c3ae355e0906481f0e89fb9b4a8ff1f6d7e40d97/downloads/go4pp-local-admin-0.1.3.zip) · [SHA-256](https://raw.githubusercontent.com/dalton1982/go4pp-apps/c3ae355e0906481f0e89fb9b4a8ff1f6d7e40d97/downloads/go4pp-local-admin-0.1.3.sha256) · [Guide](docs/local-admin-0.1.3.md) | Standalone local accounts, public portal control, capacity plans and monitoring. |
| Public portal 0.1.0 | [ZIP](https://raw.githubusercontent.com/dalton1982/go4pp-apps/65fe9a47c955e64ae26af02ab71b2c357bb415a1/server/go4pp-public-portal-0.1.0.zip) · [SHA-256](https://raw.githubusercontent.com/dalton1982/go4pp-apps/65fe9a47c955e64ae26af02ab71b2c357bb415a1/server/SHA256SUMS.txt) | The public Go4pp site, guides and built-in Shopping. |
| RLA node 0.7.0 | [Linux x86-64](https://go4pp.com/rede/downloads/0.7.0/go4pp-rla-node-0.7.0-linux-amd64.tar.gz) · [Windows x86-64](https://go4pp.com/rede/downloads/0.7.0/go4pp-rla-node-0.7.0-windows-amd64.zip) · [Apache 2.0 source](https://go4pp.com/rede/downloads/0.7.0/go4pp-rla-node-0.7.0-source-apache-2.0.zip) · [Installation and checksums](https://go4pp.com/rede/docs/instalacao/?lang=en) | Verify and synchronize the official blockchain with a native observer. |
| RLA HTTPS connector 0.1.0 | [ZIP](https://raw.githubusercontent.com/dalton1982/go4pp-apps/ad166645aca100eac48f0d5e5c32f93130081450/downloads/go4pp-rla-p2p-connector-0.1.0.zip) · [SHA-256](https://raw.githubusercontent.com/dalton1982/go4pp-apps/ad166645aca100eac48f0d5e5c32f93130081450/downloads/go4pp-rla-p2p-connector-0.1.0.sha256) · [Guide](docs/rla-p2p-websocket.md) | Connect a native node to the published observer through outbound HTTPS/WebSocket. |
| Shopping server apps 1.0.0 | [ZIPs, SHA-256 and per-app guides](server/shopping/README.md) · [Hosted admin integration](hosted-shopping/README.md) | Run OpenWA, Uptime Kuma, Chatwoot, LibreChat with Ollama Cloud, Node-RED and IT-Tools with Docker Compose. |

### Local admin and public portal

Use Node.js 22 or newer. Verify the SHA-256 before extracting each archive into its own folder.

From the local admin folder, run:

```sh
node setup.mjs
node server.mjs
```

Open [localhost:18791](http://localhost:18791/) and use the generated account from `.local/first-login.json` privately. In the local admin you can start its bundled public portal. To run the separate public portal ZIP directly, extract it and run `node server.mjs` from the extracted directory.

### RLA observer

Verify the node archive and the [official genesis](https://go4pp.com/rede/genese-cinema.json). Extract the public connector and run the following from its directory with Node.js 22 or newer:

```sh
npm ci --omit=dev --ignore-scripts
npm start
```

Keep the connector open. Set up a fresh native node home with the verified genesis and the peer configuration in the [connector guide](docs/rla-p2p-websocket.md). The native node dials through `127.0.0.1:28556` and independently verifies the official chain. Use the guide's sync verification to check the observer's hashes.

### Docker apps

Extract each verified server app ZIP into its own directory. Use Docker Compose v2 and follow the setup steps in the [server package guide](server/shopping/README.md). For example, from the extracted OpenWA ZIP:

```sh
node setup.mjs
docker compose config --quiet
docker compose pull
docker compose up -d --wait
curl -fsS http://127.0.0.1:32785/api/health/ready
```

The Chatwoot and LibreChat packages use private Compose environment files produced by their setup scripts. The [LibreChat guide](server/shopping/go4pp-librechat-ollama-install-1.0.0.en.txt) uses Ollama Cloud for model inference. Use the [hosted integration](hosted-shopping/README.md) to add the six apps to a Go4pp admin with its menu and per-app resource links.

## Browser apps

Four browser apps under Apache-2.0. Three directories contain standalone web apps. RLA Checksum is the single-file bundle used by the Go4pp App Store installer.

| Directory | App |
| --- | --- |
| [checksum](checksum/) | RLA Checksum is installed from the [Go4pp App Store](https://go4pp.com/rede/apps/) and verifies a file using browser Web Crypto. |
| [workbench](workbench/) | [RLA Workbench](https://go4pp.com/rede/apps/lab/) reads the public RLA gateway without credentials and calculates file SHA-256 locally. |
| [claquete-launcher](claquete-launcher/) | [Claquete Launcher](https://go4pp.com/rede/apps/claquete/) opens an HTTPS instance configured by the user. |
| [maestro-launcher](maestro-launcher/) | [Maestro Launcher](https://go4pp.com/rede/apps/maestro/) opens an HTTPS instance configured by the user. |

The two launchers are integration shortcuts. Their source covers only the installer and address settings. Access and sign-in are handled by the chosen instance.

## Run locally

Serve this repository from localhost and open an app directory with its trailing slash. The browser's install action is available on supported browsers when the app is hosted on localhost or HTTPS.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Versions and releases

Version the public apps with a `vMAJOR.MINOR.PATCH` release tag. Use a major increment for breaking changes, minor for backward-compatible features, and patch for fixes. The current package set is `1.0.0`.

1. Update the changed apps and their documentation. Update the cache version in each app's `sw.js` when files listed in its cache change. Keep the manifest scope and start URL relative.
2. Verify installation, launch behavior, and offline loading from the selected release tree. Confirm that Workbench hashes local files without upload and each launcher saves only its instance address.
3. Package each standalone web app's eleven files at its ZIP root. Package Checksum with only its self-contained index.html, using ZIP Store or Deflate. Keep its README, LICENSE, NOTICE and runtime contract in the repository.
4. Generate `SHA256SUMS.txt` from the exact release ZIPs and verify that the ZIP contents match the tagged source. Attach the four ZIPs and the checksum list to the release. The repository contains the source and checksum list.

Download the ZIPs and checksum list to the same folder. Run `sha256sum --check SHA256SUMS.txt` on Linux, or compare each Windows `Get-FileHash -Algorithm SHA256` result with its checksum.

## Publish an installable app

Register your public GitHub commit, release asset name, exact size and SHA-256 through the [publisher form](https://go4pp.com/rede/apps/publicar/). Sign the two operations locally and confirm them on RLA. Open [Community apps in the Go4pp admin](https://admin.go4pp.com/apps#comunidade) and search for the registered repository. The catalog verifies the registered release before installing it in the browser.

Read the [package format and troubleshooting guide](https://go4pp.com/rede/apps/formato.txt) for ZIP rules and installation errors.

## License

[Apache License 2.0](LICENSE). Each app's NOTICE is included in its directory and release package.
