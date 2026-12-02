# OSG Cloud

**Experimental cloud branch extension | v0.1.5 | 2026-12-02**

OSG Cloud exposes the existing OmniSpatialGraph Multi graph engine as a single-owner, authenticated remote technical-memory service. It runs on one Cloudflare Worker and one isolated SQLite-backed Durable Object per registered knowledge domain, plus a small domain registry Durable Object. It preserves the upstream graph row format, canonical hashes, commit IDs, historical queries and typed retrieval, rather than introducing a second graph engine. It does not execute Orbiter/SpaceXpanse physics, transfer splat assets or replace native ChatGPT memory.

**Status:** repaired experimental implementation with attributed independent local validation. The designated [current handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-02) records exact results, pending final reviews and remaining acceptance gaps. Earlier staging failures and packaged benchmarks remain historical evidence. No formal OSG gate acceptance, legal clearance, free-plan performance or production security certification is claimed.

See [frozen scope](docs/SCOPE-v0.1.5.md) and [validation](docs/VALIDATION.md) for the exact changes and evidence.

## 1. Current checkout layout

The verified Git branch is **cloud**, HEAD **52a8b30c0ad30f54a093c2a0e4dccfadbb7da372**. The earlier repair set is committed; the bounded CI staging repair remains uncommitted. Its [current evidence and review boundary](docs/VALIDATION.md#bounded-cloudflare-ci-staging-repair--2026-12-02) supersede earlier staging guidance. Cloud source, client, configuration and package metadata are at the repository root, not in a separate deployment directory. This is not an additive nested overlay. Retained upstream source remains under the packages directory.

The shared [source-layout resolver](scripts/source-layout.mjs) supports root and nested layouts, preferring the package root. The repaired [staging helper](scripts/stage-core.mjs) checks seven retained source files against an [offline pinned-content lock](scripts/core-source-lock.json), accepting only exact pinned LF or whole-file CRLF forms and staging canonical LF bytes. Full-history Git still requires ancestry and unchanged tracked core; shallow/no-Git content equality is explicitly not ancestry. No fetch or unverified-base override is needed or accepted. Publish the repair before rerunning the existing Cloudflare build command from the repository root; remote success remains unverified. See [CI staging guidance](docs/DEPLOYMENT.md#cloudflare-builds-staging). Use Node 24 and the following root commands; use the separate legacy build/test boundary for retained CLI sources. Root metadata does not restore the original publishable CLI package.

```sh
npm ci --ignore-scripts --include=optional --workspaces=false
npm run typecheck
npm test
npm run build
npm run test:legacy
npm run test:worker
```

## Historical overlay instructions — not applicable to this layout

The following instructions describe the originally packaged nested overlay. They are retained for provenance, not as commands to execute against this root-level working tree.

The ZIP is an **additive overlay**, not a full clone. It contains only `cloud/`. It was designed against `multi` at `d4ba8db2150afdb4b11382c9862e0a59305b374d`. The source repository and its existing package lock, contracts, core, LanceDB adapter, CLI and frozen MVP specification are not modified. The new isolated deployment directory is an experimental scope decision, not a change to the frozen root-layout specification.

In a clean checkout of `bellodox/OmniSpatialGraph`:

```sh
git fetch origin multi
git switch -c cloud d4ba8db2150afdb4b11382c9862e0a59305b374d
# Extract the ZIP into the repository root. It must create ./cloud/README.md.
git status --short
```

If a `cloud` branch or directory already exists, stop and inspect differences. Do not overwrite or reset existing work. No GitHub writes were made during preparation of this overlay. This experimental version assumes a fresh Worker/DO namespace, not migration from an earlier deployment. Replace the old cloud source directory after review; do not retain obsolete files or copy runtime data.

```sh
cd cloud
npm ci --ignore-scripts --include=optional --workspaces=false
npm run typecheck
npm test
npm run build
```

Historical overlay validation used Node 22.23.5; current acceptance requires Node 24 and the root installation commands above. The overlay staged seven upstream files into an ignored generated directory and did not bundle LanceDB, Arrow, Tree-sitter or the local embedding model. Its real-base-checkout requirement and unverified-base escape-hatch guidance are superseded by the current [offline pinned-content verification](scripts/stage-core.mjs). The former [OSG_ALLOW_UNVERIFIED_BASE](scripts/stage-core.mjs:61) setting cannot bypass verification; do not set it or fetch full history as a workaround for the repaired CI path.

When the gates pass, inspect the staged files, including the new cloud lockfile, before committing:

```sh
git add cloud
git diff --cached --stat
git commit -m "Add experimental OSG Cloud memory service"
git push -u origin cloud
```

These are instructions for the operator; no push is performed automatically.

## 2. What it provides

- Dynamic named domains created with `osg_create_domain` (admin) and discovered with `osg_domains` (read); independent SQLite graphs, HEADs, histories and queues. No implicit default or per-domain permissions.
- Remote MCP tools: `osg_status`, `osg_recall`, `osg_history`, `osg_diff`, `osg_verify`, `osg_remember`, `osg_supersede`, `osg_domains`, `osg_create_domain`. Recall supports one, several or all domains; all other graph operations target one domain.
- JSON REST operations for non-MCP clients, including explicit operator provisioning and verified snapshot export (remote import disabled).
- A durable SQLite `GraphPort` with immutable element/commit rows and transactional HEAD CAS. A losing writer inserts nothing.
- Credential-like text is refused rather than stored: API keys and passwords, wallet private keys (WIF, `xprv`), Nostr `nsec`, seed phrases and key-like tokens. History is permanent, so keep real secrets out regardless.
- Capacity per domain: 20,000 rows and 12 MiB, about 2,780 typical memories. Writes then fail with `CAPACITY`; there is no remote import, so plan an export and a new domain before that.
- Topics shard automatically (`memory:concept:<topic>`, `<topic>~2`, ...) so busy topics keep linking.
- Existing OSG lexical search, typed graph expansion, budgeted context, temporal snapshots and provenance.
- Cloud episode ingestion with stable named topics, exact entity links, authenticated pseudonymous actors, explicit expected HEAD and durable idempotency keys.
- Hypothesis-only agent writes; no approval, policy mutation, raw source ingestion, arbitrary SQL or deletion tools.
- Verified export of original committed rows; remote import and cross-backend transfer acceptance deferred. No file synchronization, multi-master replication or merge protocol.

Architecture and tradeoffs: [Architecture](docs/architecture.md). Setup: [Deployment and OAuth](docs/DEPLOYMENT.md). Acceptance and limitations: [Validation](docs/VALIDATION.md). API examples: [API](docs/API.md). Client integration guidance: [ChatGPT instructions](client/chatgpt-memory-instructions.md).

## 3. Deploy the first disposable memory graph

Read `docs/DEPLOYMENT.md` first. Use a separate disposable Worker for testing; select an actual `RESOURCE_URL` in `wrangler.jsonc`; snapshot import is disabled in code. Do not deploy real project data before all auth/acceptance gates pass.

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

Each selected domain receives the full candidate budget, while the combined response is packed once into the global budget. Initial recall and successor lookups share one verified row snapshot per domain; upstream in-memory reconstruction remains. All ordinary operations require registry readiness before dispatch. Results are grouped by domain and revision. `complete` describes whether all selected domains answered, not exhaustive recall. The global estimated item budget excludes bounded status/revision metadata; no atomic multi-domain snapshot or cross-domain edge traversal is claimed.

### Remote ChatGPT acceptance

Configure Auth0 with its RFC 9068 access-token profile, resource audience, PKCE and owner subject (see deployment guide), deploy the Worker, and provision a new graph through the scoped operator REST API. Connect `https://<worker-host>/mcp` using ChatGPT's custom plugin/MCP setup if your account/workspace supports it. The private memory is not public; do not select unauthenticated access. A static API token is deliberately not accepted on `/mcp`.

Run the cross-conversation test in `docs/VALIDATION.md` with a synthetic marker and native ChatGPT memory disabled for that test. ChatGPT tool invocation is model/host-dependent. OSG Cloud does not receive arbitrary chat history or install lifecycle hooks automatically.

## 4. Operations

`/healthz` is public liveness only; it does not read or create a memory graph. `/api/v1/status` and `/api/v1/verify` are authenticated readiness/integrity checks. `node client/osg-cloud.mjs <operation> [args.json|-]` accepts an origin and token via environment variables, and uses `domain` for single-graph operations, `domains` (array or `"*"`) for recall, and no routing field for catalogue operations. `OSG_CLOUD_DOMAIN` is an explicit CLI convenience, not a server default. `node scripts/smoke.mjs` defaults to read-only.

Export verified snapshots per domain regularly to operator-controlled encrypted storage. The exported JSON includes private technical history. Do not send it to public repos, ROD, public object storage or unreviewed AI systems. Remote import is unconditionally disabled in v0.1.5, including for administrators; the private adapter import primitive remains only for compatibility tests. Cloud history is append-only; do not put sensitive personal data or secrets in this MVP. Supersession does not erase.

## 5. License and evidence

First-party cloud additions are intended for the repository's Apache-2.0 license. The pinned source retains its existing copyright/license headers. This overlay contains no third-party dependency binaries or vendored SDK code. Cloud dependency licenses and distribution obligations still require operator review; see [NOTICE](NOTICE.md). Research and source links are in [Architecture](docs/architecture.md).
