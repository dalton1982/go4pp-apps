# Go4pp local administrator

This self-host package starts a standalone Go4pp administration panel and can run the bundled open-source public portal as a separate, managed local process. It uses new local accounts and a loopback-only listener. Node.js 22 or newer is required. The app has no npm dependencies.

[Download Go4pp local administrator](../downloads/go4pp-local-admin-0.1.0.zip) · [Verify SHA-256](../downloads/go4pp-local-admin-0.1.0.sha256)

## Set up an isolated installation

1. Extract the archive into a new directory on your machine.
2. Run `node setup.mjs` from the extracted directory. The defaults select port 18791 for this admin and 18790 for the managed portal. Supply `--port 18791 --portal-port 18790` to set the two ports explicitly. Ports must be distinct and free.
3. Open `.local/first-login.json` privately on your machine. Store the generated passwords in a password manager. Delete that initial credentials file after saving both passwords. Keep `.local/config.json` for the existing installation. It stores credentials as salted hashes.
4. Run `node server.mjs` in the same directory. Open [the local admin](http://localhost:18791/). Use `localhost` for the admin. Managed app links use `127.0.0.1` and do not share the admin cookie.
5. Sign in as `admin` to start, restart, or stop the public portal. Sign in as `viewer` to see the inventory and metrics without operating it. Select a different language in the header or use Auto to follow the browser preference.

Setup and runtime honor the same optional `GO4PP_ADMIN_DATA` directory. If supplied, use a new directory inside an existing owner-controlled folder. On Linux the generated directory and files have modes 0700 and 0600. On Windows use a folder accessible only to your account. The operational profile assumes a trusted local OS user and browser. Keep the admin listener private. For a server you control, use an SSH forward for the admin port and optionally for the managed portal port. Open the same local port as the server port because the admin checks its configured origin.

## Available operations

| Area | Capability |
| --- | --- |
| Public portal | Local start, stop and restart. The panel reports process CPU as percent of one logical CPU and RSS in MiB. |
| Host | Logical CPU count available to the Node process, available and total system RAM, and free disk on the volume containing local data. |
| Claquete | Optional `--claquete-port <port>` for a separately installed service. Sends unauthenticated GET requests to `/api/health`, reports reachability, and links to its local page. |
| Maestro | Optional `--maestro-port <port>` for a separately installed service. Sends unauthenticated GET requests to `/health`, reports reachability, and links to its local page. |
| RLA | Optional `--public-rla` for read-only HTTPS telemetry from the official Go4pp public summary. Checks the expected network, protocol and genesis fingerprint and displays public gateway data. |
| Languages | English, Portuguese and Spanish. Auto resolves the browser's supported language preference, with English as the fallback. |

The bundled public site uses its offline portable profile. Its own optional public ledger forwarding stays off under this manager. The admin can show live ledger telemetry independently if configured during setup. The RLA admin telemetry is the official gateway's report. Mining, validating blocks, querying wallet keys, signing transactions, sharing resources, billing, tool calls from external agents, and writing to production are outside this profile. Claquete and Maestro get health checks only. Their CPU/RAM, configuration, control, and separate installation credentials belong to their own installations. The package uses no Docker, SSH, systemd or host-management sockets.

The admin portal is available at `localhost` with process-local sessions. Stopping the Node admin also ends its managed portal and invalidates local sessions. Runtime and credentials belong in the local data directory. Preserve it privately when you keep the same installation. The package is intentionally constructed with only approved bundled portal artifacts and standalone admin sources. The bundled public portal retains its Apache-2.0 license, public source notices and upstream manifests under `portal/`.

## Verify

Run `npm test` on a developer machine. It creates disposable local accounts and ports, verifies route permissions and proves that start, restart and stop reach an actual bundled public portal. It also checks the Claquete and Maestro health adapters using synthetic loopback services. Set `GO4PP_TEST_LIVE_RLA=1` when running the tests to enable a live read of the official public gateway.
