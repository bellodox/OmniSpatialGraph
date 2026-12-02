# Deployment and OAuth

> **Checkout prerequisite:** Run from the repository root on Node 24, not a nested overlay directory. Staging and bounded local validation have been restored; the designated [current handoff](VALIDATION.md#current-checkout-analysis--2026-12-02) records attributed evidence, pending reviews and remote prerequisites. Local success does not authorize deployment or establish OAuth/ChatGPT acceptance. This documentation task performs none of those operations.

## Prerequisites

- A reviewed cloud branch with verified pinned-core provenance and successful relevant tests, typecheck and bundle from the actual package root. Consult the current handoff for bounded coverage and pending final reviews, not a claim that every retained upstream test ran.
- Node 24 and declared dependencies installed with lifecycle scripts disabled and optional natives retained. Wrangler documents Windows 11 support; the reported Windows 10 run succeeded outside that documented support boundary.
- Cloudflare account with Workers and SQLite Durable Objects. Use a separate disposable Worker for acceptance. Keep the final Worker and domain names stable.
- For ChatGPT: access to a ChatGPT workspace/account with custom remote MCP capability and write operations permitted. An existing MCP-compatible OAuth 2.1 authorization server is required. Native ChatGPT memory is not controlled by this package.
- Operator access to the identity provider and Cloudflare secret management. Never commit tokens, client secrets or `.dev.vars`.

### Cloudflare Builds staging

Use the repository root for the existing build command, not the historical nested overlay directory. After review, publish the bounded staging repair before rerunning the build; the local working-tree patch is not present in a remote checkout until published. No full-history fetch, new build setting or provenance override is necessary for this repair. The [current CI handoff](VALIDATION.md#bounded-cloudflare-ci-staging-repair--2026-12-02) owns exact evidence, review status and remaining limits.

The [staging helper](../scripts/stage-core.mjs) verifies seven source files against the [offline lock](../scripts/core-source-lock.json) derived from the pinned Git blobs. Only exact LF or exact whole-file CRLF variants pass; output is canonical LF. Full-history Git requires ancestry and unchanged tracked core. A shallow checkout missing ancestry, or genuinely unavailable Git, may establish pinned-content equality only, not ancestry or checkout authenticity. Other repository errors, including dubious ownership, fail closed. Do not use the former [OSG_ALLOW_UNVERIFIED_BASE](../scripts/stage-core.mjs:61) escape hatch: it is not accepted. The helper does not fetch missing history or objects.

The supplied Cloudflare log reached staging after successful installation on Linux Node 24.22.1. A local depth-one checkout reproduced the old failure and built successfully with the repair overlaid and dependencies reused on Windows Node 24.14.1. The remote clone depth/revision and repaired Linux build remain unverified; this is not a request to reinstall dependencies or change authentication configuration. Preserve the user's unrelated [Wrangler authentication URL edit](../wrangler.jsonc); it is not evidence that the issuer/JWKS or OAuth integration works.

Cloudflare's [build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) distinguishes build and deploy commands and defines the build root. Its [build image documentation](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) explains runtime version selection. Git's [clone documentation](https://git-scm.com/docs/git-clone) explains truncated shallow history, not Cloudflare's actual clone policy for this run. Inspect the next remote log for the published revision, staging verification and command result before claiming remote acceptance. Deployment and OAuth still require their separate checks below.

## 1. Configure the Worker

In `wrangler.jsonc`, set `RESOURCE_URL` to the exact public endpoint, e.g. `https://osg-cloud.<your-workers-subdomain>.workers.dev/mcp`. You may instead configure a custom domain and use that single canonical origin. Domains are registered at runtime, not in Wrangler. The registry starts empty. Deploy a fresh experimental Worker with both SQLite DO classes (`OsgMemory`, `OsgRegistry`); no earlier state or migration path is supported. Remote import is disabled.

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

## 4. Connect an MCP client

Use MCP Inspector or another current Streamable HTTP client to inspect `/mcp` with OAuth. Confirm a missing bearer token receives 401 and the discovery metadata; complete the OAuth flow, list tools, and call `osg_status` with `{"domain":"openspex"}`. Test a read-only token cannot write, a wrong owner cannot read, and a REST machine token cannot use `/mcp`. Do not use an unauthenticated test endpoint with live data.

In ChatGPT's web interface, use the custom plugin/MCP server connection flow available to your account/workspace. Supply the canonical `/mcp` URL and the OAuth registration method expected by the provider. Use the callback URI shown by the host; do not guess it. Complete consent and verify tool enumeration and calls. The exact menu labels and account eligibility may change. If host setup cannot complete, inspect authorization metadata, provider resource claims, PKCE, SDK compatibility, and workspace permissions before changing code. Do not disable auth to make ChatGPT connect.

Use `client/chatgpt-memory-instructions.md` as optional project/custom instructions, not as executable policy. See cross-conversation test in VALIDATION. Automatic retrieval on every turn, native memory replacement, conversation export and automatic save hooks are not provided by this MCP service.

## 5. Storage, backup and recovery

Run `node client/osg-cloud.mjs export > <private-snapshot.json>` with an admin token; this exports only an internally verified graph snapshot. Store it encrypted and keep it out of git. Redirection permissions are your shell's responsibility. The operator export path is the only supported cross-backend snapshot path in this MVP.

Remote snapshot import is disabled at the Worker, Durable Object and service boundaries; there is no configuration switch to re-enable it. The offline LanceDB exporter and private adapter import primitive do not bypass that restriction. Explicit verify/export reload authoritative SQLite. Warm operations otherwise reuse owned verified rows; rejected CAS and publication errors invalidate the cache. If verification fails, the next verified operation retries the storage verification and fails closed if still invalid. Stop and investigate rather than changing domain, deleting data or attempting automatic recovery. For a lost write response, retry only the identical payload/key because a storage exception can follow a durable commit.

Cloudflare point-in-time recovery is available on SQLite DOs, but recovery policy, retention and legal erasure are not implemented here. A replacement restore requires human authorization and operational safeguards. R2 backups, encryption-at-rest beyond provider defaults and offsite replication are future choices, not required services for this prototype.

## 6. Costs and monitoring

Start with Workers Free if your account and workload permit. The standard free Worker CPU budget is 10 ms/request; the SDK and token verification may need more. DO runtime and SQL quotas are separate. Check dashboard request errors, CPU time, memory pressure, storage, and SQL row reads/writes before proceeding. Authentication-provider plans may incur separate costs. Move to Workers Paid only with operator approval, budget controls and measured reasons; a $5 subscription is not an unlimited spending cap. No periodic tasks, always-on timers or paid optional services are enabled by this configuration.
