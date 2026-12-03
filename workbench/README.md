# RLA Workbench

A standalone example app for reading the public RLA ledger and computing SHA-256 on-device.

## Open and install

Extract all files into one directory. Open index.html for a direct local visit, or serve the directory over HTTPS or localhost to install it as a web app.

For a localhost preview, run the following command from the extracted directory.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ and use the browser's install action if supported. The manifest and service worker cache only the app files in this directory.

## Data and access

The ledger view reads [the public RLA summary](https://go4pp.com/rede/api/resumo) without credentials. It reports the public gateway's latest available response. The comparison runs against the expected SHA-256 that you supply.

The browser reads selected files locally through Web Crypto and never uploads them. Checksum verification works offline once this app is available locally. The ledger lookup needs an internet connection. The browser processes files up to 256 MiB.

## License

Apache-2.0. See LICENSE and NOTICE.
