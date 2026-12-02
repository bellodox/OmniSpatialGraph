# Validation and handoff

## Current checkout analysis — 2026-12-02

This section is the current cloud-branch handoff. Comparison: working tree against commit **5b5b24717f949c415bb1b6c8dbf58372731d1629** on Git branch **cloud**. The baseline already contains the experimental live-world API. The cloud service below is uncommitted; untracked source and tests are included in this analysis. Initial OSG retrieval reported graph branch **main**, which is not the Git branch or proof of cloud validation.

### Verified changes

- Root [package metadata](../package.json) now declares private OSG Cloud 0.1.5 and Node 24, replaces the local CLI scripts, exports, workspaces and dependency declarations with the cloud dependency set, and changes compilation to bundler/no-emit settings. Retained local CLI/core/storage source is not equivalent to a reproducible local-CLI installation.
- The [Worker](../src/index.ts) exposes nine MCP tools and REST operations, with one SQLite graph object per named domain and a separate registry. Creation is admin-scoped; ordinary operations require readiness. OAuth is required for MCP; the separately scoped machine token is REST-only. Remote import is disabled.
- The [SQLite adapter](../src/storage.ts) implements immutable rows and transactional HEAD compare-and-swap. Limits are 20,000 rows and 12 MiB per graph. [Federated recall](../src/federated.ts) uses fanout four, a shared 15-second deadline, explicit per-domain errors and one global item budget; it is not an atomic global snapshot.
- The [verified row cache](../src/verified-store.ts) is instance-local. Explicit verify/export reload storage; normal operations can reuse verified rows. Failed publication drops the cache; a stale CAS returns false without dropping it. Do not interpret cache reuse as per-write full re-verification or externally mutable storage safety.
- The previous [storage test](../tests/storage.test.mjs) was replaced with SQLite coverage. Its former LanceDB mutation-isolation and external-process invalidation coverage is not exercised by the current default test command. Other retained upstream tests are also outside that command.

### Fresh evidence

| Check | Observed result |
| --- | --- |
| Environment | Windows, Node 24.14.1; existing dependencies retained, no clean install attempted. |
| Core preparation | Failed, exit 1. The [staging helper](../scripts/stage-core.mjs) resolves upstream input one directory above this repository because it assumes a nested cloud package. Git reports that parent is not a repository. No baseline override used. |
| Storage/routing/HTTP suite | 42 passed, 0 failed, 0 cancelled, 0 skipped; 1.59 seconds reported by the test runner. Real Node SQLite plus injected dispatch/verifier boundaries, not the deployed Worker or OAuth integration. |
| Full tests, typecheck, bundle | Not run: all invoke the failed staging prerequisite. Packaged results below are not current-checkout proof. |
| Live deployment, OAuth and ChatGPT | Not run; no acceptance claimed. |

### Remaining implementation and acceptance gaps

Resolve the root-versus-nested layout without bypassing core provenance checks; review manifest/lockfile compatibility and the lost local-CLI build/test path; then run the full integration tests, typecheck and bundle on Node 24. Keep original LanceDB coverage available in an appropriate test path. Cloud auth, hosting quotas, restart/eviction behavior and cross-conversation client acceptance still need their own evidence. This documentation task does not repair source, install dependencies, deploy, approve security or accept formal gates. Preserve the existing repository memory and frozen specification.

## Historical evidence reported when the overlay was packaged

The following results came with the overlay documentation. They were not reproduced by this checkout analysis and do not establish that the current root-level layout builds.

| Check | Result |
| --- | --- |
| Pinned upstream | Multi `d4ba8db2150afdb4b11382c9862e0a59305b374d`, checked out and staged unchanged (`stage-core` verified the base). |
| Install and lockfile | `npm install` resolved on 2026-12-02 with `@cloudflare/workers-types@^5`; `package-lock.json` supplied. Node 22.23.5 only (engine warning); Node 24 not run. |
| Typecheck | `tsc --noEmit` clean. |
| Test suites | 42 storage/HTTP/registry/federation tests plus 17 core, auth and hardening tests passed against the real pinned core; see `test-storage.log`. |
| Wrangler bundle | `wrangler deploy --dry-run` succeeds, about 261 KiB gzipped. |
| Local workerd (`wrangler dev`) | From empty state: README operator flow, `npm run smoke` and `smoke:domains` with writes passed; credential probes refused; 300 HTTP writes p50 20 ms, p95 25 ms; warm recall p50 about 16 ms; first recall after restart about 117 ms; persistence, idempotent retry and shard nodes confirmed after restart. |
| Real OAuth, Auth0, ChatGPT, Cloudflare deployment, free-plan CPU and memory, Node 24 | NOT executed. |

The local tests do not establish end-to-end graph integrity, real OAuth, remote durability or free-plan performance. The private adapter accepts synthetic commits in its unit tests by design; the service calls upstream hash verification before memory mutation and recall. The dependency-free snapshot tests use an injected verifier; actual hash verification and service integration tests must run against the pinned core. The existing upstream integration tests and new corruption/supersession cases must run with the pinned core. No production readiness or OSG formal gate acceptance is claimed.

Global TypeScript 5.8.3 syntactic transpilation passed for all 15 authored TS files; all authored MJS files passed `node --check`. Strict TypeScript checking of the dependency-free routing, federation, HTTP and error modules passed (ES2022/DOM). These checks are not a full SDK-dependent build.

## Acceptance gates, in order

### A — Build and upstream compatibility

1. Confirm baseline/clean branch, then extract only `cloud/`.
2. Review the supplied `package-lock.json`, then run `npm ci --ignore-scripts --include=optional --workspaces=false` and commit the reviewed lockfile. Resolve any Agents SDK/MCP peer version discrepancy according to the current official release; do not bypass peer checks with `--force`.
3. `npm run typecheck`, `npm test`, `npm run build`. Review bundle output, generated source manifest and dependency notices. Reject unresolved TS/bundler warnings that affect runtime.
4. Run original root test suite as appropriate; local CLI behavior must not regress. Optional cross-adapter parity is deferred from the ChatGPT proof and can be run after the original root build. Do not use an existing permanent store for tests.

### B — Local Worker / DO and auth

1. Run Wrangler dev against a disposable Worker. Verify unauthenticated health and denied graph calls.
2. Select `OSG_CLOUD_DOMAIN=openspex`. Explicitly initialize using the scoped operator token. Before creation, authenticated status must fail without creating graph tables. After creation, verify ROOT. Retry creation must not reset history.
3. Run read-only smoke then `OSG_SMOKE_WRITE=1 npm run smoke` once on the disposable graph. Verify recall, idempotency, correction, old revision, and graph integrity.
4. Stop and restart Wrangler with its same local persistent state. Check original HEAD, memory episodes and historical queries. Repeat identical write to test durable idempotency. Test forced concurrent stale writes. This is not a real cloud eviction test.
5. Test RFC 9068 token type, client ID, jti, issuer/audience/scope/subject controls and expiration. Missing/invalid token, wrong audience, wrong subject, wrong scope, unexpected Origin, over-limit requests, raw actor headers and machine token at MCP must be rejected. Check responses/logs contain no bearer secrets. Verify tool schemas via MCP Inspector with real OAuth and validate missing/invalid authorization challenge.

### C — Remote deployment

1. Deploy a new test Worker and registered domains, not the production memory. Configure OAuth and secrets. Run the same REST tests and the MCP Inspector authorization flow against the remote endpoint.
2. Run concurrent requests, stale-head tests, repeated writes after idle/eviction and redeploy. Verify old and current snapshots after restart. Measure CPU, duration, rows read/written, size and errors using Cloudflare monitoring; free-plan success is not assumed. Test verified snapshot export and confirm remote import always returns 403, even with admin credentials. Check create_domain is the only admin-scoped MCP tool; read/write tokens must be denied creation.
3. Validate result limits and recovery behavior on the actual Workers runtime. Verify `transactionSync` and queued operations preserve publication semantics under failure. Test data access after client timeouts; do not blindly retry different keys.
4. Test OAuth token rotation and refresh, including revoked/expired access and client reconnect. Confirm OAuth provider resource/audience and registration work with the real ChatGPT client. Test both read-only and authorized write grants. Do not widen claims or disable auth for convenience.

### D — ChatGPT shared-memory proof

Use a disposable technical-memory domain with synthetic data. Disable ChatGPT native memory for this controlled test if available; also avoid using a project or chat that already contains the marker. Confirm the plugin is installed and authorized, and inspect tool-call results rather than accepting a model's unsupported memory claim.

1. Generate a unique harmless marker that has never been in ChatGPT history, e.g. `osgtest` plus a random UUID. Store a short artificial fact via REST or a separate authorized client. Record returned graph commit and episode ID.
2. Start a new conversation and ask ChatGPT to query OSG Cloud for the test marker. Check that the actual tool response retrieves the correct stored fact and commit, not a guess or native memory. A new chat can be given the search marker but not the answer.
3. Ask ChatGPT to store a second synthetic decision after explicit authorization. Inspect the returned episode/commit IDs and independently verify through the REST client. Reconnect in a different MCP client and retrieve it.
4. Supersede the first decision via an authorized client. Ask ChatGPT for current and as-of-before-correction knowledge; check that current recall contains the successor and not the predecessor, while the old commit and exact episode history retain the old text.
5. Test invocation without naming the plugin only after explicit invocation works. Record how often the host chooses OSG automatically. Lack of automatic invocation is a client limitation, not database failure. Ordinary ChatGPT may require manual tool selection. Do not infer native-memory replacement from this experiment.

### E — Operator release decision

All prior gates must be recorded with versions, commit SHA, exact environment and failures. Review permanent-history/privacy policy, credential handling, license notices, threat model, backup/recovery, cloud usage and human authorization. Keep real project data out until the owner approves. Do not declare the original MVP accepted or change its frozen specification.

## Explicitly deferred

- Automatic native ChatGPT memory replacement, export of arbitrary conversations, unattended save and recall on every turn, and packaged lifecycle hook installation.
- General-purpose personal memory, PII retention/erasure, teams/tenants, arbitrary graph mutations, verified approval status.
- Persistent derived indexes, embeddings, FTS5 tuning, large-graph scalability and performance claims.
- Bidirectional sync and divergent HEAD merges, cross-machine distributed consistency, ROD DB/blockchain integration, cryptographic actor signatures.
- Simulation telemetry streaming, WorldGraph/WorldAssets service, Splat/4D slice resolution, robotics real-time control. The graph protocol provides the compatibility boundary; these require their own development and evidence.

### Dynamic domain and multi-domain acceptance

The new local tests use real SQLite for registry reservations, concurrent duplicate creates and recovery after a simulated lost initialization acknowledgement, with fake bindings or injected callbacks for dispatch. They exercise explicit selectors, independent graphs, capacity, scope checks, domain/commit attribution, failures, deadlines, concurrency and UTF-8 item packing. They do not execute the Cloudflare SDK or workerd. Run `npm run smoke:domains` against a fresh disposable Worker with admin/read/write REST credentials; it creates two named domains and permanent synthetic records (requires explicit opt-in). Check the same catalogue after Wrangler restart, then exercise the nine MCP tools with the appropriate OAuth grants. Test wrong/unknown names, pending creation recovery, one/many/all queries, cross-domain historical selector rejection, and forged routing headers. Test provider restrictions with real token grants, including denied create_domain for a read/write-only token. Measure free-plan CPU, duration and reads before relying on broad fanout.

The global budget covers returned item JSON only; metadata is separately bounded. All-domain recall includes pending reservations as errors. Recall is complete only with respect to successful domain responses, not exhaustive retrieval. Revision manifests are not atomic global snapshots. All ordinary direct and federated requests reject pending or unknown domains before binding lookup; retry identical creation to confirm readiness. No migrations or old source copies are supplied. Use a fresh Worker.

### v0.1.4 corrective regression coverage

Five new local tests cover the eight-domain missing-memory reproduction, an exact UTF-8 budget boundary, pending/unknown direct and federated access with real SQLite reservations and lost-ack retry, reuse of a single SQLite rows read and validation callback, and fail-closed handling of missing/duplicate HEAD and verifier errors. Core integration tests additionally assert one `rows()` call for initial/historical recall and successor resolution, and rejection of same-length tampered graph contents on recall. Those dependency-dependent tests are included but not executed here. The other audit issues (ranking order, non-cooperative cancellation, malformed internal responses, pending reservations, CLI export envelope) remain outside this corrective scope. No platform latency or CPU improvements are claimed without benchmarks.

### v0.1.5 regression coverage

`tests/hardening.test.ts` covers: detection of WIF (several networks), `xprv`, hex keys named as keys, BIP39 phrases, `nsec`, vendor and contextual tokens and invisible-character evasion, with public keys, addresses, hashes, IDs and prose allowed; refusal of a Nostr key and an `xprv` in `source_ref` before any write; SQLite read once across several writes and recalls, cache equal to storage, `verify` re-reading storage; tampering the cache cannot see detected by `verify`, then fail-closed; stale and failed publishes leaving cache equal to storage; 1,500 typical memories stored (the old ceiling was about 1,400); and 120 episodes on one topic spread over three shards with recall still reaching related episodes. Heuristic detection is not complete: a secret in an unrecognised format, or split with ordinary characters, is stored permanently.
