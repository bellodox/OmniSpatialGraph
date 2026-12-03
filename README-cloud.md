# OSG Cloud

**Experimental cloud branch | v0.1.11 | 2026-12-03**

OSG Cloud exposes OmniSpatialGraph as a single-owner, authenticated remote technical-memory service. It runs on one Cloudflare Worker and one isolated SQLite-backed Durable Object per knowledge domain, plus a small registry Durable Object. It preserves canonical GraphPort, row format, hashes, commit IDs and temporal queries. It does not execute Orbiter/SpaceXpanse physics, transfer splat assets or replace native ChatGPT memory.

**Status:** committed v0.1.11 plus uncommitted retrieval, authorization and validation repairs. The [current checkout handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-03) owns the baseline, resolved typecheck failure and attributed local validation. The [archive audit](docs/AUDIT-v0.1.11.md) and [scope](docs/SCOPE-v0.1.11.md) retain their supplied-artifact context; local results are not production acceptance.

**Working deployment:** the repository owner confirmed on 2026-12-03 that **v0.1.5 from the cloud branch works at [https://cloud.osg.bellodox.com/mcp](https://cloud.osg.bellodox.com/mcp)**. See the [deployment evidence and version boundary](docs/VALIDATION.md#human-confirmed-live-deployment--v015); this does not establish deployment of the newer local v0.1.11 changes.

## 1. Build from the repository root

This is a full codebase, not the historical nested overlay. Preserve and review existing checkout changes, `.git` history and runtime stores; never overwrite them with this archive. There is one root private `osg-cloud` dependency manifest and lockfile. The legacy/local sources remain under `packages/`. The cloud build stages six exact upstream files plus one explicitly locked, reviewed retrieval derivative (restoring the v0.1.7 opt-in mode). The [staging helper](scripts/stage-core.mjs) accepts exact approved LF or whole-file CRLF bytes. Full-history Git must prove ancestry and unchanged other staged files; shallow/no-Git archives establish content equality only. No unverified-base escape hatch is accepted.

Use the current Node 24 LTS patch release, from the extracted root:

```sh
npm ci --ignore-scripts --include=optional
npm run typecheck
npm test
npm run build
npm run test:legacy:full
npm run test:worker
```

Or run `npm run release:check` to execute these local release gates together, without remote deployment. Full-history-specific staging tests explicitly skip in an archive. Review skips; use the actual pinned descendant Git checkout for ancestry acceptance.

`npm run build:legacy` compiles the retained local CLI and both storage adapters; `npm run local -- --help` invokes the local launcher. The private root package exposes `osg-cloud/core`, `osg-cloud/contracts`, `osg-cloud/world`, `osg-cloud/participation`, `osg-cloud/storage-lance`, `osg-cloud/storage-cloudflare` and `osg-cloud/indexing-kilo` after compilation. The original public-package publication workflow is not part of this experimental cloud release.

## 2. What it provides

- Dynamic named domains created with `osg_create_domain` (admin) and discovered with `osg_domains` (read); independent SQLite graphs, HEADs, histories and queues. No implicit default or per-domain permissions.
- Remote MCP tools: `osg_status`, `osg_recall`, `osg_history`, `osg_diff`, `osg_verify`, `osg_remember`, `osg_supersede`, `osg_domains`, `osg_create_domain`. Recall supports one, several or all domains; all other graph operations target one domain.
- JSON REST operations for non-MCP clients, including explicit operator provisioning and verified snapshot export (remote import disabled).
- A durable SQLite `GraphPort` with immutable element/commit rows and transactional HEAD CAS. A losing writer inserts nothing.
- Credential-like text is refused rather than stored: API keys and passwords, wallet private keys (WIF, `xprv`), Nostr `nsec`, seed phrases and key-like tokens. History is permanent, so keep real secrets out regardless.
- Capacity per domain: 20,000 rows and 12 MiB; the number of memories varies with row sizes and links. Writes then fail with `CAPACITY`; there is no remote import, so plan an export and a new domain before that.
- Topics shard automatically (`memory:concept:<topic>`, `<topic>~2`, ...); exact concept recall includes logical siblings and explicit concept links use the same allocation policy.
- Existing OSG lexical search, typed graph expansion, temporal snapshots and provenance. One candidate retrieval pass per selected domain; independent 64-item/96-KiB transport limits and one final global item budget. Explicit lexical-cap and known-omission metadata.
- Cloud episode ingestion with stable named topics, exact entity links, authenticated pseudonymous actors, explicit expected HEAD and durable idempotency keys.
- Hypothesis-only agent writes; no approval, policy mutation, raw source ingestion, arbitrary SQL or deletion tools.
- Verified export of original committed rows; remote import and cross-backend transfer acceptance deferred. No file synchronization, multi-master replication or merge protocol.

Architecture and tradeoffs: [Architecture](docs/architecture.md). Setup: [Deployment and OAuth](docs/DEPLOYMENT.md). Acceptance and limitations: [Validation](docs/VALIDATION.md). API examples: [API](docs/API.md). Client integration guidance: [ChatGPT instructions](client/chatgpt-memory-instructions.md).

## 3. Deploy the first disposable memory graph

Read `docs/DEPLOYMENT.md` first. Use a separate disposable Worker for testing; select an actual `RESOURCE_URL` and matching custom-domain route in `wrangler.jsonc`; snapshot import is disabled in code. Do not deploy real project data before all auth/acceptance gates pass.

The minimal Cloudflare resources are Workers and SQLite-backed Durable Objects; no paid container, D1, R2, KV, Vectorize, Workers AI or Cron is required. Workers Free is a **candidate** starting plan, not a verified cost guarantee. The OAuth provider is separate and may have its own costs.

### Local acceptance without an OAuth account

Use the REST-only operator token for local development. Copy `.dev.vars.example` to `.dev.vars`, generate a random secret of at least 32 characters and put it in `OSG_API_TOKEN`. Set `API_TOKEN_SCOPES` to `osg:read osg:write osg:admin` in a local config. Set `RESOURCE_URL` to a valid HTTPS URL you control (the loopback CLI URL can be HTTP). For this REST-only test the OAuth issuer placeholders may remain unchanged; OAuth requests will fail closed.

```sh
npm run dev
```

From another shell, set `OSG_CLOUD_URL=http://127.0.0.1:8787` and `OSG_CLOUD_TOKEN` to the same secret. Do not enter tokens into ChatGPT, git, command-line arguments, logs or files that will be committed.

```sh
export OSG_CLOUD_DOMAIN=openspex
printf '{"name":"openspex","description":"Technical ecosystem knowledge"}' | node client/osg-cloud.mjs create_domain -
node client/osg-cloud.mjs domains
node client/osg-cloud.mjs status
npm run smoke
# Only on the disposable test graph, explicitly enable permanent synthetic writes:
OSG_SMOKE_WRITE=1 npm run smoke
```

For PowerShell set `$env:OSG_CLOUD_DOMAIN = 'openspex'`; use `$env:OSG_CLOUD_URL = 'http://127.0.0.1:8787'`, set the token through a secure environment mechanism, and `$env:OSG_SMOKE_WRITE = '1'`. Send JSON using `'{"name":"openspex","description":"Technical ecosystem knowledge"}' | node client/osg-cloud.mjs create_domain -`. Clear the write flag and token after testing. Read-only calls never provision a database.

### Query one, selected or all domains

```sh
printf '{"domains":["openspex"],"query":"ROD DB architecture"}' | node client/osg-cloud.mjs recall -
printf '{"domains":"*","query":"robot navigation","max_tokens":3000}' | node client/osg-cloud.mjs recall -
```

Each selected domain has independent 64-item/96-KiB candidate transport limits, with each item bounded by the requested final budget; the combined response is packed once into that global budget. One selected state per domain resolves historical lexical matches to distinct current identities before the seed cap. Episode-priority packing preserves remembered decisions. Technical terms such as C++, C#, 3D and R are searchable in candidate mode. Set `OSG_MAX_RECALL_DOMAINS` to an explicit integer 1–32 to cap a request; default 32. Over-limit requests fail rather than silently dropping domains. All ordinary operations require registry readiness before dispatch. Results are grouped by domain and revision. `complete` describes whether all selected domains answered, not exhaustive recall. The global estimated item budget excludes bounded status/revision metadata; no atomic multi-domain snapshot or cross-domain edge traversal is claimed.

### Remote ChatGPT acceptance

Configure Auth0 with its RFC 9068 access-token profile, resource audience, PKCE and owner subject (see deployment guide), deploy the Worker, and provision a new graph through the scoped operator REST API. Connect `https://<worker-host>/mcp` using ChatGPT's custom plugin/MCP setup if your account/workspace supports it. The private memory is not public; do not select unauthenticated access. A static API token is deliberately not accepted on `/mcp`.

Run the cross-conversation test in `docs/VALIDATION.md` with a synthetic marker and native ChatGPT memory disabled for that test. ChatGPT tool invocation is model/host-dependent. OSG Cloud does not receive arbitrary chat history or install lifecycle hooks automatically.

## 4. Operations

`/healthz` is public liveness only; it does not read or create a memory graph. `/api/v1/status` and `/api/v1/verify` are authenticated readiness/integrity checks. `node client/osg-cloud.mjs <operation> [args.json|-]` accepts an origin and token via environment variables, and uses `domain` for single-graph operations, `domains` (array or `"*"`) for recall, and no routing field for catalogue operations. `OSG_CLOUD_DOMAIN` is an explicit CLI convenience, not a server default. `node scripts/smoke.mjs` defaults to read-only.

Export verified snapshots per domain regularly to operator-controlled encrypted storage. The exported JSON includes private technical history. Do not send it to public repos, ROD, public object storage or unreviewed AI systems. Remote import remains unconditionally disabled, including for administrators; the private adapter import primitive remains only for offline compatibility and recovery tests. See [recovery](docs/RECOVERY.md). Writes and idempotent write acknowledgements require fresh durable verification; warm reads reuse verified state under exclusive DO ownership. Cloud history is append-only; do not put sensitive personal data or secrets in this MVP. Supersession does not erase.

## 5. License and evidence

First-party cloud additions are intended for the repository's Apache-2.0 license. The retained source keeps its existing copyright/license headers. This full-source archive contains no third-party dependency binaries or vendored SDK code. Cloud dependency licenses and distribution obligations still require operator review; see [NOTICE](NOTICE.md). Research and source links are in [Architecture](docs/architecture.md).
