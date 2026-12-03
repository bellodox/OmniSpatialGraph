# Deployment and OAuth

> **Current release:** Build from the repository root using the current Node 24 LTS patch. See [v0.1.10 audit](AUDIT-v0.1.11.md) for verified evidence and blockers. Local success does not establish remote OAuth/ChatGPT acceptance.

## Reported working deployment

The repository owner confirmed on **2026-12-03** that **v0.1.5 from this repository's cloud branch works at [https://cloud.osg.bellodox.com/mcp](https://cloud.osg.bellodox.com/mcp)**. The [current handoff](VALIDATION.md#human-confirmed-live-deployment--v015) records this human-supplied evidence separately from local v0.1.11 validation. No redeployment or independent endpoint test was performed to document this confirmation.

## Prerequisites

- A reviewed cloud branch with verified pinned-core provenance and successful relevant tests, typecheck and bundle from the actual package root. Consult the current handoff for bounded coverage and pending final reviews, not a claim that every retained upstream test ran.
- Node 24 and declared dependencies installed with lifecycle scripts disabled and optional natives retained. Wrangler documents Windows 11 support; the reported Windows 10 run succeeded outside that documented support boundary.
- Cloudflare account with Workers and SQLite Durable Objects. Use a separate disposable Worker for acceptance. Keep the final Worker and domain names stable.
- For ChatGPT: access to a ChatGPT workspace/account with custom remote MCP capability and write operations permitted. An existing MCP-compatible OAuth 2.1 authorization server is required. Native ChatGPT memory is not controlled by this package.
- Operator access to the identity provider and Cloudflare secret management. Never commit tokens, client secrets or `.dev.vars`.

### Cloudflare Builds staging

Use the repository root for installation and build. Run `npm run release:check` before deploying. The [staging helper](../scripts/stage-core.mjs) verifies six exact pinned upstream files and one separately approved retrieval derivative against the [offline source lock](../scripts/core-source-lock.json), accepting only exact LF or whole-file CRLF. Full-history Git still requires baseline ancestry and unchanged other staged files. Shallow checkouts or genuine source archives establish approved-content equality only; they do not establish ancestry or authenticity. Other repository errors, including dubious ownership, fail closed. No unverified-base override or automatic fetch is supported. Preserve the actual pinned descendant Git history when integrating the reviewed source changes.

Cloudflare's [build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) and [build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) describe build root and runtime selection. Inspect the new remote log for source revision, staging verification and command result. Earlier v0.1.9 deployment evidence is historical and does not establish current acceptance.

## 1. Configure the Worker

The supplied `wrangler.jsonc` retains the configured `RESOURCE_URL` and adds its matching custom-domain route. Review domain ownership and zone configuration before deploying. With `workers_dev` and preview URLs disabled, a custom route or equivalent dashboard configuration is required. If testing another host, update both `routes` and `RESOURCE_URL`; the MCP handler explicitly accepts the canonical hostname, and the existing middleware checks exact allowed origins. Domains are registered at runtime, not in Wrangler. The registry starts empty. Deploy a fresh experimental Worker with both SQLite DO classes (`OsgMemory`, `OsgRegistry`); no earlier state or migration path is supported. Remote import is disabled.

For a REST-only smoke test, create a random 256-bit bearer secret with a password manager or a local secure generator. Configure `API_TOKEN_SCOPES` explicitly. This token is not OAuth and cannot be used at `/mcp`. Prefer the minimal scopes: `osg:admin` to provision/export; add `osg:read` for diagnostics, `osg:write` only when needed. Use a dedicated test secret; remove it from the Worker after acceptance or limit it to trusted automation. A single configured token is one machine principal; do not distribute it to unrelated agents.

```sh
npx wrangler login
npx wrangler secret put OSG_API_TOKEN
npm run deploy
```

Wrangler prompts for the value. Do not paste the token into git, chat, logs or shell arguments. `npm run deploy` stages the reviewed core again. Confirm the deployment URL equals `RESOURCE_URL` exactly. If you only use OAuth, omit the machine token entirely; provision with a separately issued admin-scoped OAuth access token through REST.

## 2. Provision explicitly

Use the REST client from a secure shell with `OSG_CLOUD_URL` (origin, no `/mcp`) and `OSG_CLOUD_TOKEN` set. Creation requires `osg:admin`. Discovery requires `osg:read`.

```sh
printf '{"name":"openspex","description":"Ecosystem technical knowledge"}' | node client/osg-cloud.mjs create_domain -
printf '{"name":"research","description":"Independent technical research"}' | node client/osg-cloud.mjs create_domain -
node client/osg-cloud.mjs domains
export OSG_CLOUD_DOMAIN=openspex
node client/osg-cloud.mjs status
npm run smoke
printf '{"domains":"*","query":"synthetic test"}' | node client/osg-cloud.mjs recall -
```

Retry interrupted creation with the exact same name and description. A pending domain appears as `initializing`; all ordinary operations refuse it until an identical creation retry confirms readiness. Public direct `init` is disabled. Read-only calls never initialize a graph. No server default exists; select one explicit domain for writes. Normal ChatGPT client should receive read/write scopes only; if the owner deliberately grants an admin-scoped OAuth client, `osg_create_domain` can be used after explicit authorization. Prefer operator REST creation.

## 3. Configure Auth0 (reference provider)

This package is an OAuth **resource server**, not an identity provider. The reference profile is Auth0 issuing RFC 9068 JWT access tokens. The provider configuration is a deployment prerequisite, not a locally tested integration.

1. In a dedicated Auth0 tenant, create an API whose identifier is exactly `RESOURCE_URL` (including `/mcp`); select RS256, the IETF RFC 9068 access-token profile, and an access token lifetime of at most 3600 seconds. Register `osg:read` and `osg:write`; keep admin access for the operator's separate REST credential. Allow offline access/refresh tokens if the client and provider require them.
2. In tenant Advanced settings enable **Resource Parameter Compatibility Profile** (RFC 8707) so the MCP client's `resource` maps to the API audience. Use the same Auth0 domain for issuer, discovery and token issuance. Read the actual discovery document for `issuer` and `jwks_uri`.
3. Configure a compatible client registration method. Prefer a pre-registered client with the exact callback URI, client type and PKCE settings shown by ChatGPT if offered; otherwise enable DCR if supported by your tenant and ChatGPT. CIMD support is not assumed. Restrict allowed connections and disable unsolicited signup for this private test tenant. Do not grant the ordinary AI client `osg:admin`.
4. Identify your own exact `sub` from the provider's user record/verified token and set `OWNER_SUB` as a Worker secret. Optionally set `AUTH_CLIENT_IDS` to a comma-separated allowlist of registered client IDs; for a single known client set this before accepting writes. If DCR is used and the identifier is not known initially, first test with read scope only, then restrict the known client before enabling write scope.
5. In Auth0 confirm an actual access token has `typ: at+jwt`, `client_id`, `jti`, `iss`, `sub`, `aud`, `scope`, `iat`, `exp` and valid signature. Do not put tokens in logs or chat. Configure the Worker using the values below and deploy a disposable graph.

Reference: [Auth0 MCP resource compatibility](https://support.auth0.com/center/s/article/mcp-audience-error-with-auth0), [RFC 9068 profile](https://support.auth0.com/center/s/article/receive-the-client-id-claim-instead-of-the-azp-claim-in-an-auth0-access-token), [Auth0 ChatGPT integration](https://auth0.com/blog/add-remote-mcp-server-chatgpt/), [OpenAI authentication guide](https://developers.openai.com/plugins/build/auth). Tenant options and plan availability must be checked in the actual account. Do not weaken claims if the flow fails.

Required configuration:

| Setting | Required value |
| --- | --- |
| `RESOURCE_URL` | Exact public HTTPS `/mcp` URL, also JWT access token audience |
| `AUTH_ISSUER` | Exact canonical issuer from OAuth discovery, including trailing slash if present |
| `AUTH_JWKS_URL` | Trusted HTTPS JWKS URL from provider discovery |
| `OWNER_SUB` | Exact `sub` for the one authorized owner, configured as a secret |
| scopes | `osg:read`, `osg:write`, `osg:admin` registered with provider |
| token type | RFC 9068 `at+jwt` signed JWT access token, RS256 or ES256, containing `iss`, `sub`, `aud`, `iat`, `exp`, `scope`, `client_id`, `jti`; `nbf` checked when present; maximum age/lifetime one hour |
| `AUTH_CLIENT_IDS` | Comma-separated allowed verified client IDs (optional, strongly recommended once known) |
| client identification | MCP-compatible CIMD, DCR or a supported pre-registered client with OpenAI's exact callback URI |
| flow | Authorization code with S256 PKCE and resource parameter/audience handling |

Grant the ChatGPT client only `osg:read` and, after read acceptance, `osg:write`. Keep `osg:admin` out of the ordinary AI client; creation can be performed by an operator via REST. An explicitly admin-authorized OAuth client may create domains. A token with write scope does not automatically grant read scope. Provider must include the actual granted scopes in the space-separated JWT `scope` claim. If the provider cannot issue a token for the exact resource URL, adapt it properly or use a compatible provider; do not weaken audience checking.

```sh
npx wrangler secret put OWNER_SUB
npm run deploy
```

The server publishes `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource` and sends a `WWW-Authenticate` challenge for missing/invalid authorization. Authorization-server discovery, consent, client registration, token issuance and resource echo are the provider's responsibilities. Confirm metadata against the actual OAuth issuer. OAuth is not deployed merely by creating a Worker.

### Auth0 pitfalls checked in the v0.1.9 review

- **Token lifetime.** The Worker accepts access tokens whose `exp - iat` is at most `AUTH_MAX_TOKEN_SECONDS` (default 3600). Set the Auth0 API's token expiration to 3600 seconds or less, or raise `AUTH_MAX_TOKEN_SECONDS` (300 to 86400). A token that lives longer is rejected with a generic 401, and the client will keep asking you to sign in.
- **Dynamic Client Registration.** Clients that Claude or ChatGPT register themselves are third-party applications in Auth0. They can only use connections that are promoted to domain level; otherwise the login page offers no way to sign in. Keep signup disabled on that connection.
- **Client allowlist and re-registration.** With DCR, a client may register again and get a new `client_id` (Claude's connector documentation says automatic registration adds registrations over time). If `AUTH_CLIENT_IDS` is set, a new ID is rejected until you add it. The writer identity (`actor`) is derived from issuer, owner and `client_id`, so a new registration also starts a new idempotency scope.
- **Scopes.** The protected-resource metadata advertises only `osg:read` and `osg:write`, and the 401 challenge asks for both, so one sign-in gives the assistant read and append access. An OAuth token's `osg:admin` is ignored unless `AUTH_OAUTH_ADMIN` is `"true"`; create domains and export with the operator's REST token instead. `osg_create_domain` is listed only to a principal holding `osg:admin`.
- **Diagnosing a 401.** Each rejected OAuth token logs one line `{"event":"oauth_rejected","reason":...}` with the failure category (for example `ERR_JWT_CLAIM_VALIDATION_FAILED:aud`, `wrong owner sub`, `client not allowed`, `token lifetime`), never the token or its claims. Read it with `npx wrangler tail`.

## 4. Connect an MCP client

Use MCP Inspector or another current Streamable HTTP client to inspect `/mcp` with OAuth. Confirm a missing bearer token receives 401 and the discovery metadata; complete the OAuth flow, list tools, and call `osg_status` with `{"domain":"openspex"}`. Test a read-only token cannot write, a wrong owner cannot read, and a REST machine token cannot use `/mcp`. Do not use an unauthenticated test endpoint with live data.

In ChatGPT's web interface, use the custom plugin/MCP server connection flow available to your account/workspace. Supply the canonical `/mcp` URL and the OAuth registration method expected by the provider. Use the callback URI shown by the host; do not guess it. Complete consent and verify tool enumeration and calls. The exact menu labels and account eligibility may change. If host setup cannot complete, inspect authorization metadata, provider resource claims, PKCE, SDK compatibility, and workspace permissions before changing code. Do not disable auth to make ChatGPT connect.

Use `client/chatgpt-memory-instructions.md` as optional project/custom instructions, not as executable policy. See cross-conversation test in VALIDATION. Automatic retrieval on every turn, native memory replacement, conversation export and automatic save hooks are not provided by this MCP service.

## 5. Storage, backup and recovery

Run `node client/osg-cloud.mjs export > <private-snapshot.json>` with an admin token; this exports only an internally verified graph snapshot. Store it encrypted and keep it out of git. Redirection permissions are your shell's responsibility. The operator export path is the only supported cross-backend snapshot path in this MVP.

Remote snapshot import is disabled at the Worker, Durable Object and service boundaries; there is no configuration switch to re-enable it. The offline LanceDB exporter and private adapter import primitive do not bypass that restriction. Explicit verify/export reload authoritative SQLite. Warm reads otherwise reuse owned verified rows; publication and idempotent write acknowledgements require fresh durable verification; rejected CAS and publication errors invalidate the cache. If verification fails, the next verified operation retries the storage verification and fails closed if still invalid. Stop and investigate rather than changing domain, deleting data or attempting automatic recovery. For a lost write response, retry only the identical payload/key because a storage exception can follow a durable commit.

See [operator recovery procedure](RECOVERY.md). Cloudflare point-in-time recovery is available on SQLite DOs; coordinated restore and legal erasure are not implemented here. A replacement restore requires human authorization and operational safeguards. R2 backups, encryption-at-rest beyond provider defaults and offsite replication are future choices, not required services for this prototype.

## 6. Costs and monitoring

Workers Free is a candidate for bounded workloads, not a verified deployment guarantee. The graph work (verification, writes, recall) runs inside SQLite-backed Durable Objects, whose documented CPU budget is 30 seconds per request by default and is not listed as different on the Free plan (Cloudflare Durable Objects limits page, checked 2026-12-02). Only the outer Worker (token verification, MCP parsing, fan-out) is subject to the Worker CPU limit, and its cost grows with intermediate recall payloads and fanout. Set `OSG_MAX_RECALL_DOMAINS` to a measured explicit limit (1–32, default 32); selections exceeding it are rejected. The local aggregation benchmark is not Cloudflare CPU evidence. Use the Paid plan if measured CPU requires it. On Workers Free, only SQLite-backed Durable Objects are available and total Durable Object storage is limited to 5 GB. Check dashboard request errors, CPU time, storage and SQL row reads/writes. Authentication-provider plans may incur separate costs. No periodic tasks, always-on timers or paid optional services are enabled by this configuration.
