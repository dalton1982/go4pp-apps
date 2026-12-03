# Claquete Launcher

An installable shortcut for a Claquete instance you already have permission to access.

## Open and install

Extract all files into one directory. Open index.html for a direct local visit, or serve the directory over HTTPS or localhost to install it as a web app.

For a localhost preview, run the following command from the extracted directory.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ and use the browser's install action if supported. The manifest and service worker cache only the app files in this directory.

## Data and access

This package is an integration shortcut. It contains no backend, production application code, accounts, or access entitlement.

Enter the HTTPS base address of an authorized instance and save it. The browser saves only that address on this device. The login, if required, takes place on the instance. Opening the link navigates directly to the saved address in a new tab.

The package comes without a preset instance URL. An installed shortcut still needs access to the configured instance. Use Forget address to erase the saved setting.

## License

Apache-2.0. See LICENSE and NOTICE.
