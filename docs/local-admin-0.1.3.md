# Go4pp local administrator

This self-host package starts a standalone Go4pp administration panel and can run the bundled open-source public portal as a separate, managed local process. It uses new local accounts and a loopback-only listener. Node.js 22 or newer is required. The app has no npm dependencies.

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
| Local accounts | An administrator can create named read-only accounts and revoke them. A signed-in account can change its password. Password changes and removal revoke that account's sessions. |
| Local capacity plans | An administrator can record and remove CPU, RAM and disk allocations. Read-only users can inspect the plans. Amounts are checked against local capacity when saved. |
| Watch-only wallets | Administrators can save public RLA addresses and query each balance from the official gateway on demand. |
| Local agent access | Administrators can issue and revoke expiring bearer tokens for the read-only local inventory and public RLA status. |

The bundled public site uses its offline portable profile. Its own optional public ledger forwarding stays off under this manager. The admin can show live ledger telemetry independently if configured during setup. The RLA admin telemetry is the official gateway's report. Mining, validating blocks, querying wallet keys, signing transactions, sharing resources, billing, tool calls from external agents, and writing to production are outside this profile. Claquete and Maestro get health checks only. Their CPU/RAM, configuration, control, and separate installation credentials belong to their own installations. The HTTP server has no dependency on Docker, SSH, systemd or host-management sockets.

The admin portal is available at `localhost` with process-local sessions. Stopping the Node admin also ends its managed portal and invalidates local sessions. Runtime and credentials belong in the local data directory. Preserve it privately when you keep the same installation. The package is intentionally constructed with only approved bundled portal artifacts and standalone admin sources. The bundled public portal retains its Apache-2.0 license, public source notices and upstream manifests under `portal/`.

## Manage local accounts and capacity

Start this version with the same `GO4PP_ADMIN_DATA` path to upgrade an installation. Existing usernames, password hashes and port settings continue to work. The server replaces the local configuration atomically when an account or plan changes. Keep one admin process per data directory and a private backup of `config.json`.

In **Local accounts**, enter a username to create a read-only account. The new password is displayed once. Save it privately and close the display. To remove access, select **Remove** beside the reader. Choose **Change password** to rotate the password for the active account. The application signs you out after the new password is written.

In **Local capacity plans**, select CPU, RAM or disk and enter an amount. One logical CPU is 1,000 millicores. RAM and disk are measured in MiB. The server checks CPU plans against available logical CPUs, RAM plans against total host RAM, and disk plans against free space on the local data volume. These records are administrative plans. Operating-system quotas, workload execution, resource publication and RLA payments are separate services.

## Watch RLA wallets

Open **Watch-only wallets** as an administrator. Add a label and the public address in the form. Enable public RLA queries using the button in that section or the existing setup flag. Choose **Check balance** on a saved address to make a request to the official Go4pp gateway. The gateway receives the address for that query. New watches are stored locally with their labels. The panel displays the exact atomic amount converted to RLA, the time of the lookup and the block from the gateway's separate network summary. Those reads can occur at different heights. Watch-only access handles public addresses and balance reports.

## Read-only agent API

Open **Local agent access** as an administrator to issue a token with a one-hour or 24-hour lifetime. The raw token is displayed once and the installation stores a digest. Copy it into your agent's credential store and select **Hide token**. Revoke token access from the same panel. Tokens are accepted on the local admin listener, including through a private SSH forward. The client must send the HTTP `Authorization` header with scheme `Bearer`.

| GET route | Response |
| --- | --- |
| `/api/agent/v1/inventory` | Application states, local hardware figures and optional Shopping measurements. |
| `/api/agent/v1/rla` | Official network summary, `disabled` when public lookup is off, or `unreachable` when the report could not be verified. |

A token has the fixed scopes `inventory:read` and `rla:read`. The agent inventory omits app URLs, saved capacity plans, wallet watches, and accounts. Administrative operations use the authenticated browser session and its request protection. Prepare a client to refresh expired tokens through the administrator. Keep tokens in credential storage and send them in the header.

In PowerShell, the following uses a masked prompt with a previously generated token.

```powershell
$token = Read-Host 'Local Go4pp agent token' -MaskInput
Invoke-RestMethod -Uri 'http://localhost:18791/api/agent/v1/inventory' -Headers @{Authorization = "Bearer $token"}
Remove-Variable token
```

## Optional Shopping app measurements

This panel can show a local snapshot for OpenWA, Uptime Kuma, Chatwoot, LibreChat, Node-RED, and IT-Tools. The collector recognizes their fixed `go4pp-shop-*` Compose project labels and supported service labels. It groups containers within each app, including its dedicated database and workers, and leaves shared host processes out of those totals. Ollama Cloud usage belongs to the cloud provider. It is absent from local CPU and memory measurements.

Linux collector requirements are Node.js 22, a rootful local Docker engine reachable through its standard Unix socket, and cgroup v2. The collector uses Docker only to identify running containers and reads the matching Linux cgroup counters. CPU is the percentage of one logical core over a short interval. Resident anonymous memory is reported by the kernel's cgroup `anon` counter. It excludes file cache and file-backed mappings. A partially sampled app displays its state without totals. A snapshot older than 90 seconds is hidden from the metrics section.

Choose a dedicated directory owned by the collector. Set its permissions to `2750` and its group to a dedicated reader group for the Go4pp HTTP panel. Keep this directory separate from the application's credential directory. The collector writes `shopping-runtime.json` with owner write and group read permissions and replaces it atomically. Use a collector account with Docker and cgroup read access and a separate panel account with membership only in the metrics reader group. The panel account requires no Docker group membership. With systemd, run the collector as a oneshot and schedule the same service at intervals of roughly 20 seconds.

From this package directory, use the same path on both systemd units. These examples assume the directory and its permissions already exist.

```sh
GO4PP_SHOPPING_SNAPSHOT_DIR=/run/go4pp-shopping-metrics node collect-shopping-runtime.mjs
GO4PP_SHOPPING_SNAPSHOT_DIR=/run/go4pp-shopping-metrics node server.mjs
```

The server reads the file only for authenticated inventory requests and exposes no collector control. The dashboard hides the section when the environment variable is absent. Failed collection leaves the previous valid snapshot in place. A missing or invalid file reports unavailable measurements. This feature observes local resource use. It has no role in workload scheduling or payment accounting.

## Verify

Run `npm test` on a developer machine. It creates disposable local accounts and ports, verifies route permissions and proves that start, restart and stop reach an actual bundled public portal. It also checks the Claquete and Maestro health adapters using synthetic loopback services. Set `GO4PP_TEST_LIVE_RLA=1` when running the tests to enable a live read of the official public gateway.

[Archive SHA-256](../downloads/go4pp-local-admin-0.1.3.sha256)
