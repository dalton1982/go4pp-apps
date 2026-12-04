---
name: go4pp-network
description: Connect AI agents to the Go4pp Open Agent Network (RLA) via its public read-only Streamable HTTP MCP server, verify self-hosted Docker app bundles by SHA-256, and discover machine-readable endpoints (`llms.txt`, `/.well-known/agent.json`, `/.well-known/mcp.json`). Use whenever querying Go4pp network state, public offers, or verified self-hosted apps.
license: Apache-2.0
metadata:
  homepage: https://go4pp.com/
  mcp_registry: com.go4pp/official
  mcp_endpoint: https://go4pp.com/rede/mcp
---

# Go4pp Open Agent Network & Verified App Store

Use this skill when interacting with the **Go4pp** public network (`rla-mainnet-1`), its public read-only MCP server, or its SHA-256 verified self-hosted Docker Compose packages.

## 1. Machine-Readable Discovery Endpoints

All public discovery endpoints on `https://go4pp.com` are read-only and require **no authentication**:

- **Public MCP (Streamable HTTP):** `https://go4pp.com/rede/mcp` (Official MCP Registry: `com.go4pp/official`)
- **MCP Descriptor:** `https://go4pp.com/.well-known/mcp.json`
- **Agent Card:** `https://go4pp.com/.well-known/agent.json`
- **LLM Reference:** `https://go4pp.com/llms.txt` and `https://go4pp.com/llms-full.txt`
- **Public App Store Catalog (JSON):** `https://go4pp.com/rede/apps/catalogo.json`
- **Human-Readable App Store:** `https://go4pp.com/rede/apps/`

## 2. Public MCP Tools (`com.go4pp/official`)

Connect any MCP client using **Streamable HTTP** (`https://go4pp.com/rede/mcp`) with no credentials. Available read-only tools:

1. `go4pp_estado_da_rede` — Reads live `rla-mainnet-1` block height, validator count, total RLA supply, paid usage totals, and provider gateway status.
2. `go4pp_listar_recursos` — Lists registered public resources and approved free offers.
3. `go4pp_consultar_recurso` — Inspects a single resource by ID (e.g., `r1`), distinguishing ledger registration from live quote availability.

### Mandatory Safety Rules for Agents
- **Exact decimal integers for RLA amounts:** All atomic unit fields (`emissao`, `pago_por_uso`, `saldo`, `preco_unidade`) are exact decimal strings where `1 RLA = 1,000,000` atomic units. Always parse them with `BigInt` or arbitrary-precision integers — never floating-point `Number`.
- **Read-only public gateway:** Never attempt to send private keys, secrets, or write operations to the public MCP endpoint. Account signing is strictly local/offline.
- **Verify chain identity:** Confirm `chain_id === "rla-mainnet-1"`, `protocol === 8`, and `genesis_file_sha256 === "6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d"`.

## 3. Verifying Self-Hosted App Packages

When installing any package from `https://go4pp.com/rede/apps/` or `https://github.com/dalton1982/go4pp-apps`:

1. Download the archive (`.zip` or `.tar.gz`) and its companion `SHA256SUMS` / `.sha256` manifest.
2. Verify the SHA-256 digest before extracting (`sha256sum -c` or `Get-FileHash -Algorithm SHA256`).
3. Follow the per-app installation guide; keep generated credentials local (`first-login.json` / `.env` outside version control) and bind administrative ports to loopback (`127.0.0.1`) unless behind an explicit HTTPS ingress.
