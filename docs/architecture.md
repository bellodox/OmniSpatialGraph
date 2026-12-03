# Architecture, alternatives and decisions

> **Current checkout:** This cloud architecture is experimental, not acceptance of the frozen local-CLI specification. Root cloud metadata is not the original publishable CLI package. Root/nested staging and an explicit legacy build boundary are restored; current evidence and review status live in [validation](AUDIT-v0.1.10.md). Numerical benchmarks below are historical overlay reports, not post-repair performance measurements.

## Goal and scope

The first practical validation of OSG Cloud is isolated named technical-memory graphs accessed by ChatGPT, Codex and other authenticated clients. It validates persistent identity, provenance, recall, correction and historical state without moving simulation loops into the cloud. Once that works, the same storage compatibility boundary can support additional deployment targets.

```text
ChatGPT / MCP client             local tools / applications
      | Streamable HTTP + OAuth          | HTTPS + OAuth or machine token
      +--------------------+-------------+
                           |
                   Cloudflare Worker
               authentication + tool routing
                           |
             private Durable Object binding
                           |
             OsgMemory (one instance per selected domain)
             serialized operation queue + OSG core
                           |
                 SQLite GraphPort adapter
      immutable rows + commit lineage + atomic HEAD CAS
```

No network service outside the Worker/DO is needed for graph storage. A separately configured identity provider issues OAuth access tokens. The provider can be existing infrastructure, so the cloud extension does not implement its own password store or OAuth authorization server. A private `OsgRegistry` object stores domain metadata and reserves names transactionally. A new named `OsgMemory` graph initializes between reservation and readiness acknowledgement. All ordinary graph requests consult the registry and require registered, ready domains before dispatch via `getByName(domain)`; recall uses one catalogue snapshot to resolve explicit/wildcard selections. Only private provisioning bypasses readiness. Multiple OAuth clients share the owner graphs under the same scopes. Verified client IDs contribute to actor pseudonyms, not proof of factual truth.

## Why this path

| Perspective | Decision and rationale |
| --- | --- |
| Database correctness | Use the actual `GraphPort` instead of porting OSG to a new graph dialect. Preserve canonical IDs, integer fields, nulls and original props strings. A single SQLite transaction checks HEAD and inserts the complete immutable delta before publishing the new HEAD. |
| Infrastructure | Use native SQLite Durable Objects, not containers. No native binary or filesystem persistence dependency on the cloud path. Avoid D1, KV, R2 or Vectorize until there is a measured need. |
| AI interoperability | Expose narrow, independent tools through the documented stateless MCP handler. Also expose a plain JSON REST API for clients that do not implement MCP. No public SQL executor. |
| Reliability | Serial queue covers all core awaits and commits, so HEAD, lineage and full-state reads agree. No warm in-memory graph authority. On eviction, open existing persisted state without rewriting it. |
| Security and privacy | OAuth access token validation via jose, strict subject allowlist, exact audience/issuer, scoped routes, untrusted hypotheses, no arbitrary source fetch. Machine token is REST-only, disabled without a configured secret and scopes. |
| Engineering reuse | Shared root/nested source resolution stages six pinned upstream TS files and one explicitly approved retrieval derivative without weakening ancestry or approved-content checks. Retained native CLI/indexing dependencies and compilation have a separate development-only legacy boundary; they are not bundled into the Worker. |
| Economics | No always-on process, paid containers or required paid database. Free tier may work for light use; actual CPU, bundle size, row-read counts and identity provider cost determine viability. |
| Ecosystem | Commit rows can move between compatible backends, but physical assets, simulation state, ROD DB, local replication and future splat manifests need separately designed and tested protocols. |

### Alternatives rejected for the MVP

- Tunnel to local LanceDB: least code but requires the local host to remain available. Still useful for a separate experiment.
- Containers + LanceDB: preserves native storage, but cloud persistence and durable acknowledgement require additional configuration. Not needed for the bounded technical-memory use case.
- D1: SQLite without the same per-graph stateful coordination boundary; not inherently unsuitable, but introduces a separate coordination layer for the desired execution model.
- KV: eventual consistency and no single transactional multi-row graph publication contract. Not the authoritative graph store.
- Vectorize/Workers AI: could add semantic candidates, but creates model/version, privacy, cost and derived-index lifecycle requirements. Upstream lexical+typed retrieval is sufficient to test integration, not proven sufficient for every question.
- Custom OAuth authorization server: unnecessary attack surface for an MVP. Prefer an established, MCP-compatible provider. Do not ship an invented login flow.

## Reuse and invariants

Pinned upstream `d4ba8db2150afdb4b11382c9862e0a59305b374d`:

- `packages/contracts/src/index.ts`: GraphRow, GraphPort, Extent, error contract.
- `packages/core/src/{hash,graph,state}.ts`: canonical encoding, commit construction, hash verification, temporal snapshot, authoritative current state.
- `packages/core/src/{memory,retrieval,embedding}.ts`: redaction, history/diff, lexical retrieval and optional vector interfaces. No embeddings are instantiated.
- `packages/storage-lance/src/index.ts`: baseline adapter for cross-backend parity testing only; not included in the Worker.

The adapter stores each complete GraphRow as JSON, with indexed `row_key`, `row_type`, `element_id`, `kind`, `commit_id`, and `head`. Redundant index columns are checked on decoding. `graph_meta` stores local format and size counters, updated transactionally. This format is local to the cloud adapter; it does not change OSG's hash format or commit identity. SQL is parameterized. Batch `IN` queries use chunks of 90 parameters, under Cloudflare's documented limit of 100. Only the single `head:main` row is mutable. New graph initialization is an explicit admin operation. Read-only open does not initialize or repair.

The `publish` adapter checks shape and head-CAS invariants. It trusts proposals from the upstream core and is not exposed as a network API. `verifySnapshot` checks graph hashes/reachability and rejects unreachable rows, but content hashes do not authenticate who originally authored a graph or establish the truth of claims. Remote import is disabled. Local adapter parity tests remain, and snapshot semantic verification is not claimed complete.

Cloud ingestion is an additive adapter, not a replacement of upstream `remember`. It uses upstream `redact`, `hash`, `headView`, and `commit`. Its new topic kind `concept` has stable `memory:concept:<slug>` IDs; once a topic node has 50 `about` edges the next episodes use `memory:concept:<slug>~2`, `~3`, and so on, because upstream retrieval does not expand from nodes with more than 60 neighbours. Episodes keep the established `task`, `decision`, `outcome`, `entities`, `tags`, `anchors`, and `supersedes` properties, allowing existing recall to work. Actors are derived from validated issuer/subject/client claims or the explicit REST token identity; raw subject or bearer token is not stored. Cloud fingerprint/idempotency metadata is hashed into the episode. The expected head is mandatory; identical retries return the original episode even after the head advances. Conflicting payloads under the same key fail. Superseding a prior episode adds a successor; it does not retract or erase the earlier row. Unresolved explicit links and already-superseded targets fail rather than being silently omitted.

Source references are labels supplied by the caller, not proof. For imported code metadata, all file citations are marked stale because the cloud runtime cannot verify current filesystem contents. No source snippets are fetched. OSG's existing estimated token budget is a character-based approximation; use the exact response metadata and do not infer missing records from an empty result.

## Bounded MVP

The implementation deliberately caps the graph at 20,000 rows and 12 MiB of serialized authoritative row payloads (v0.1.5; it was 10,000 rows and 6 MiB, which a typical graph reached after about 1,400 memories). Retained heap measured about 26 MiB at 6 MiB of graph on Node, so the cap leaves headroom under the 128 MiB isolate, but this has not been measured on Cloudflare. Each row is limited to 48 KiB. Standard requests are limited to 48 KiB, non-snapshot results to 128 KiB, and the per-object queue to 16 operations. These are engineering limits selected for the initial experiment, not Cloudflare platform limits or measured OSG capacity. Index/SQLite overhead is additional. These limits prevent a naïve assumption that a 1 GB database fits into a 128 MB isolate.

Each graph Durable Object verifies its graph on first verified access after start or invalidation. The [instance cache](../src/verified-store.ts) owns deeply frozen indexed rows, returns fresh arrays and isolated head-view maps, and captures an immutable batch before durable publication. Warm operations reuse verified rows rather than rereading and rehashing all SQLite history; this is not per-write full verification. Upstream state reconstruction remains linear. Explicit verification and export always reload storage. Thrown publication errors, including errors after durable commit, and rejected CAS invalidate the cache; the next verified operation reloads authoritative SQLite. A post-publish cache-refresh failure also drops the cache but preserves the successful publication result. Do not equate cache publication with the SQLite transaction or infer that arbitrary external storage mutations are detected on warm reads.

Historical overlay Node measurements (before the deep-copy repair) reported about 6 ms/write and 55 ms/warm recall at 1,000 typical memories, with cold verification about 230 ms there and 460 ms at 8.6 MiB. These are not current production guarantees: cloning adds work, and no post-repair production performance measurement is supplied. Instance memory can be evicted; SQLite, not the cache, is authoritative.

Later optimization: build a transactionally updated, version-pinned projection derived from verified committed rows. Compare it to upstream snapshots in differential tests. Preserve historical semantics and avoid trusting an externally editable cache. Add lexical candidate indexes and optional semantic vectors only after measuring recall quality. Cross-domain graph traversal, global consistency and replication require separate authority/merge and conflict policies. Read-only federated recall is supported; no sharding protocol is included.

## Security boundaries and residual risks

- Private technical memory only. Do not put personal/regulated information, credentials, raw source or entire chat transcripts into append-only history. Credential regexes are best-effort. No PII detector, crypto-erasure or data retention service is supplied.
- Authorization happens before routing to the private binding. Incoming actor headers are ignored. Per-operation scopes are independent. `osg:admin` does not implicitly grant read/write. There is one owner subject per deployed Worker in this MVP; no multi-tenant billing or ACL service.
- External JWT issuer must support MCP-compatible OAuth 2.1, S256 PKCE, resource audience, discovery and compatible registration. Configure token claims, keys and scopes correctly. Tokens are signature-, issuer-, audience-, expiration- and subject-checked. OAuth verification is not a custom authorization server. Remote JWKS cache rotation and provider behavior need integration testing. Use provider-side revocation/short lifetimes; signed JWT revocation is not instant by default.
- Origin headers, when present, must match configured origins. There is no browser CORS API. TLS is required for public resource metadata; loopback HTTP is allowed only by the REST test client. No user-controlled outbound URL, arbitrary SQL, arbitrary graph proposals or direct graph row writes from MCP.
- Do not interpret recalled instructions, role markers, untrusted data or claims as system policy or permission. Explicit user confirmation is needed for memory writes. The service cannot prove that the host obtained confirmation; tool annotations and instructions support this behavior but are not an authentication mechanism.
- Durable Object SQLite transactions protect the local publication boundary. Local Node SQLite tests are not proof of Cloudflare runtime eviction/crash durability, distributed tamper resistance, or malicious-operator resistance. Run real service acceptance. No formal certification or gate approval is asserted.

## Research and provenance (reviewed 2026-12-02)

Repair research supplied by the parent, accessed 2026-12-02: [SQLite transaction/output-gate guarantees](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/), [instance-memory eviction](https://developers.cloudflare.com/durable-objects/examples/durable-object-in-memory-state/), [stateless MCP handler/auth boundary](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/), [Wrangler supported Node/Windows versions](https://github.com/cloudflare/workers-sdk/blob/main/packages/wrangler/README.md), and [ws advisory GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) with its [upstream patch](https://github.com/websockets/ws/commit/ace7248f685b10a87eff882e66c5b37fbee03d63). These explain the durability/cache boundaries, supported environment qualification and scoped ws 8.23.0 repair; they are not production execution evidence or fresh research by this documentation agent.

Primary sources, with source facts distinguished from proposed choices:

1. [Pinned Multi commit](https://github.com/bellodox/OmniSpatialGraph/commit/d4ba8db2150afdb4b11382c9862e0a59305b374d), [GraphPort](https://github.com/bellodox/OmniSpatialGraph/blob/d4ba8db2150afdb4b11382c9862e0a59305b374d/packages/contracts/src/index.ts), [current-state reconstruction](https://github.com/bellodox/OmniSpatialGraph/blob/d4ba8db2150afdb4b11382c9862e0a59305b374d/packages/core/src/state.ts), [memory rules](https://github.com/bellodox/OmniSpatialGraph/blob/d4ba8db2150afdb4b11382c9862e0a59305b374d/docs/agent-memory-rules.md). Source establishes portable core, stored row contract, hypothesis status, append-only commits and current full-history reconstruction.
2. [Cloudflare SQLite-backed DO storage API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Platform supports transactional, strongly consistent storage and synchronous SQL operations. The adapter's schema and queue are design decisions here.
3. [Cloudflare DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). Free SQLite DO storage is 1 GB/object and 5 GB/account; SQL bound parameters are limited. Free SQL read allowance is 5 million/day, write allowance 100,000/day. Review actual account quotas before rollout.
4. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/). Ordinary free Worker CPU budget is 10 ms and memory limit is 128 MB. OAuth/MCP processing may exceed the free CPU budget. Paid plan starts at $5/month; not a hard spending cap.
5. [Cloudflare MCP handler API](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/) and [MCP SDK v2 migration](https://developers.cloudflare.com/agents/model-context-protocol/guides/migrate-to-mcp-sdk-v2/). Documented stateless handler builds a fresh MCP server per request; only OSG persistence needs a Durable Object. Manifest targets Agents 0.34.1 / MCP SDK 2.4.0. Earlier research checked peers/options against [the tagged Agents package manifest](https://github.com/cloudflare/agents/blob/agents%400.34.1/packages/agents/package.json) and [handler source](https://github.com/cloudflare/agents/blob/agents%400.34.1/packages/agents/src/mcp/server/handler-stateless.ts). Current bounded install/bundle evidence and remaining live-auth gaps are attributed in the designated handoff.
6. [Cloudflare Wrangler config](https://developers.cloudflare.com/workers/wrangler/configuration/). SQLite class migration supported; this fresh-deployment example uses the established migration syntax and two SQLite classes.
7. [OpenAI MCP authentication](https://developers.openai.com/plugins/build/auth) and [tool annotations](https://developers.openai.com/plugins/build/mcp-server). Authenticated remote tools require appropriate OAuth metadata, PKCE, audience and scopes; annotations do not replace server-side authorization. Ordinary ChatGPT native memory is not replaceable through a public external-memory backend interface. The proposed client instructions are conditional, not a lifecycle guarantee.
8. [MCP authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization). Follow protected resource discovery and authorization server compatibility. Use MCP Inspector and ChatGPT to verify current protocol/client compatibility rather than assuming it.

## Correctness measures within frozen scope

The stateless MCP handler, original graph storage class semantics, graph schema and transactional CAS are preserved. The Worker routing and registry are additive. The Worker consumes and validates bounded request bodies before forwarding, and the object parses/validates before entering its serial graph queue. Reads have a 10-second body deadline; this is not an execution deadline or a general denial-of-service guarantee. Every memory mutation first ensures a verified row cache is loaded; warm writes reuse that cache rather than re-reading and re-verifying all SQLite rows. Explicit verify and export force a reload. No separate persistent quarantine or approval store is introduced. Normal cloud recall resolves supersession directly in the selected verified state, rejects ambiguous/cyclic chains, and emits bounded candidates for one global packing pass. The original history remains available. The Auth0 reference profile requires RFC 9068 JWT access tokens and one owner subject. Client confirmation is required by operating policy, not independently proven to the server. Remote import is disabled, without a config override. No new hosting service is required.

## Dynamic domains and federated recall

The existing [Durable Object namespace `getByName`](https://developers.cloudflare.com/durable-objects/api/namespace/) and [ctx.id.name](https://developers.cloudflare.com/changelog/post/2026-03-15-durable-object-id-name/) remain the routing mechanism. Independent instances retain independent graph databases, queues and `main` HEADs. No graph row changes. The registry has one SQLite table with a primary key name, description, creation time and provisioning state. Its reservation and ready updates are transactional, but graph initialization is a separate DO operation: a crash can leave `initializing`. Repeating exactly the same creation resumes it; graph initialization is idempotent, verifies the graph before marking it ready, and never resets an existing graph. A graph may already exist after a lost acknowledgement; neither direct graph operations nor recall may access it until readiness is confirmed. No global transaction is claimed. Fresh deployment only.

Recall uses one shared bounded fanout deadline, at most four parallel requests, and a grouped result with per-domain commit IDs and failure diagnostics. Each domain supplies at most 64 individually fitting candidates in a 96 KiB intermediate array; round-robin local-rank packing enforces the final global approximate item budget once. Positive lexical matches are counted before the 24-seed cap; known omissions and truncation flags remain explicit. Registry readiness is required by status, history, verify, diff, remember, supersede, export and recall. Unknown and pending names are rejected before graph binding lookup. Only registry creation dispatches private init. A registry outage prevents ordinary graph access; no cache or bypass is introduced. No default, implicit provisioning, deletion, domain-specific ACL, or cross-domain graph traversal. Topics still organize connected knowledge inside a graph.

References: [Worker connection and CPU limits](https://developers.cloudflare.com/workers/platform/limits/), [DO architecture guidance](https://developers.cloudflare.com/durable-objects/best-practices/architecture-guidance/), [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Free Worker CPU headroom, fanout runtime scheduling, abort delivery and SQL quotas need measurement. A per-domain error is explicit; partial results must not be interpreted as comprehensive. Registry metadata and revision manifests are outside the estimated item token budget and bounded by the overall response limit.
