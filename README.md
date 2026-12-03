# Go4pp public web apps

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

Register your public GitHub commit, release asset name, exact size and SHA-256 through the [publisher form](https://go4pp.com/rede/apps/publicar/). Sign the two operations locally and confirm them on RLA. The catalog verifies the registered release before installing it in the browser.

Read the [package format and troubleshooting guide](https://go4pp.com/rede/apps/formato.txt) for ZIP rules and installation errors.

## License

[Apache License 2.0](LICENSE). Each app's NOTICE is included in its directory and release package.

## Run the Go4pp public portal on your machine

[Download the portal server ZIP](server/go4pp-public-portal-0.1.0.zip) and [verify its SHA-256](server/SHA256SUMS.txt). Extract it and run `node server.mjs` using Node.js 22. The local portal includes public guides, built-in app downloads and the Shopping. It has a public read-only profile.
