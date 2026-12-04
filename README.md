# Go4pp public web apps

## Install Go4pp

| Package | Download and verify | Use it for |
| --- | --- | --- |
| Local admin 0.1.5 | [ZIP](https://raw.githubusercontent.com/dalton1982/go4pp-apps/main/downloads/go4pp-local-admin-0.1.5.zip) · [SHA-256](downloads/go4pp-local-admin-0.1.5.sha256) · [Guide](docs/local-admin-0.1.5.md) | Standalone accounts, portal control, capacity plans and monitoring. |
| Public portal 0.1.2 | [ZIP](https://raw.githubusercontent.com/dalton1982/go4pp-apps/main/server/go4pp-public-portal-0.1.2.zip) · [SHA-256](server/SHA256SUMS.txt) | Public Go4pp site, guides and three local browser tools. |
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

The Chatwoot and LibreChat packages use private Compose environment files produced by their setup scripts. The [LibreChat guide](server/shopping/go4pp-librechat-ollama-install-1.0.0.en.txt) uses Ollama Cloud for model inference. Use the [hosted integration](hosted-shopping/README.md) to connect the six packaged apps to your admin and show their resource measurements.

## Agent Skill (`SKILL.md`)

Install the official Go4pp Agent Skill in Claude Code, Codex, Cursor, GitHub Copilot or Antigravity:

```sh
npx skills add dalton1982/go4pp-apps
```

See [skills/go4pp-network/SKILL.md](skills/go4pp-network/SKILL.md) for the public read-only MCP endpoint (`https://go4pp.com/rede/mcp`, Official MCP Registry `com.go4pp/official`) and SHA-256 verification rules.

## Shopping catalog

The [public Go4pp Shopping](https://go4pp.com/rede/apps/) lists official apps, self-hosted server packages and browser tools. The community area lists registrations with installable packages.

| Type | Apps |
| --- | --- |
| Packaged server apps | OpenWA, Uptime Kuma, Chatwoot, LibreChat with Ollama Cloud, Node-RED and IT-Tools |
| Owner-managed server instances | Cap, OpenProject and OpenSEO |
| Browser tools | [RLA Checksum](checksum/), [RLA Workbench](workbench/) and [OpenWp](apps/openwp/) |

The public reference [catalog](hosted-shopping/config.mjs) contains these supported apps. Each admin selects the server apps it has provisioned and the browser tools it serves. The [Claquete](https://github.com/dalton1982/claquete) and [Maestro](https://github.com/dalton1982/maestro) repositories provide their own app distributions. Earlier portal packages include launcher shortcuts for those apps.

## Run locally

Serve this repository from localhost and open an app directory with its trailing slash. The browser's install action is available on supported browsers when the app is hosted on localhost or HTTPS.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Versions and releases

Version the public apps with a `vMAJOR.MINOR.PATCH` release tag. Use a major increment for breaking changes, minor for backward-compatible features, and patch for fixes. The current package set is `1.0.0`.

1. Update the changed apps and their documentation. Update the cache version in each app's `sw.js` when files listed in its cache change. Keep the manifest scope and start URL relative.
2. Verify installation, launch behavior, and offline loading from the selected release tree. Confirm that Workbench hashes local files without upload and that OpenWp builds the conversation link locally.
3. Package the standalone web app using the files listed in its README. Package Checksum with only its self-contained index.html, using ZIP Store or Deflate. Keep its README, LICENSE, NOTICE and runtime contract in the repository.
4. Generate `SHA256SUMS.txt` from the exact release ZIPs and verify that the ZIP contents match the tagged source. Attach the updated ZIPs and the checksum list to the release. Keep historical release checksums with their original files.

Download the ZIPs and checksum list to the same folder. Run `sha256sum --check SHA256SUMS.txt` on Linux, or compare each Windows `Get-FileHash -Algorithm SHA256` result with its checksum.

## Publish an installable app

Register your public GitHub commit, release asset name, exact size and SHA-256 through the [publisher form](https://go4pp.com/rede/apps/publicar/). Sign the two operations locally and confirm them on RLA. Open [Community apps in Go4pp Shopping](https://go4pp.com/rede/apps/) and search for the registered repository. The catalog verifies the registered release before installing it in the browser.

Read the [package format and troubleshooting guide](https://go4pp.com/rede/apps/formato.txt) for ZIP rules and installation errors.

## License

[Apache License 2.0](LICENSE). Each app's NOTICE is included in its directory and release package.
