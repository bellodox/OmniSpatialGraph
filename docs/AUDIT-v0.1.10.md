# OSG Cloud v0.1.10: comparative audit and corrective implementation

## Basis and scope

Compared the supplied `OSG-Cloud-v0.1.9-full-codebase.zip` with the actual prior `OSG-Cloud-v0.1.7-mvp-overlay.zip`, including canonical core, storage, cache, domain routing, retrieval, dependency and deployment boundaries. The supplied archive was independently checksum-verified before editing. The corrected archive is a full source tree, not an overlay and not a Git history. v0.1.10 is a proposed corrective version identifier, not a published release or a formal OSG gate decision. The original source archive remains unchanged.

The review deliberately preserves the v0.1.9 improvements: one root dependency lock; the 20,000-row/12-MiB domain capacity; explicit-create SQLite adapter; credential refusal; topic shards; scoped OAuth and REST-only machine access; incremental verified cache; root/shallow staging; local CLI, WorldGraph and participation sources. All nine MCP tools are defined; only admin principals see domain creation. No additional services, dependency versions, new public graph write surface, remote import, migrations or cross-domain relationships were introduced. The frozen specification, GraphPort contract, canonical hashing, graph commit implementation, schema and local world/participation code are byte-identical to the supplied archive.

## Findings and corrections

| Finding | Evidence in supplied v0.1.9 | Correction in v0.1.10 |
| --- | --- | --- |
| High: premature local cumulative packing | Reproduced: a smaller candidate that would fit the final federation result was lost. v0.1.7 had corrected this. | Restore canonical opt-in candidate mode; bound transport independently to 64 items/96 KiB per domain; final cumulative packing only once. |
| High: eight-successor limit | Reproduced: only 8 of 12 matching current successors returned. | Resolve chains from the selected graph state in a single retrieval pass. Cycle/ambiguity fails closed; historical selectors preserved. |
| Medium: lexical truncation heuristic | The old flag counted materialized zero-hop items, after local packing, and did not report exact positive keyword matches. | Count positive lexical matches before the existing 24-seed cap; propagate per-domain count, cap flag, known omissions and conservative aggregate flag. |
| High: mutable cached head view | Reproduced: clearing the caller's returned map clears the cache-owned state. | Isolated maps and revision-pinned view containers; frozen row objects remain shared. |
| High: cache/durable ownership race | Reproduced with injected async storage boundary: caller mutation after durable publish changes cached but not SQLite values. | Validate, clone and freeze publication payload before any await. Durable and cache payload derive from the same owned values. |
| Medium: stale/missing HEAD and operation errors | `quickHead` did not invalidate a conflicting cache; graph queue error path did not drop it. | Invalidate on HEAD disagreement and failures; missing HEAD fails closed. |
| Medium: provisioning verification | Initializing retry checked structural open/HEAD, whereas ready retry verified the graph. | Full verify before the first ready acknowledgement; ready retry remains read-only. Validate catalogue at routing boundary. |
| Medium: reusable GraphPort behavior | Reproduced: `custom-kind` accepted on publish but rejected on lookup; LanceDB had matching restriction. Generic property objects containing non-memory tags were rejected by SQLite. | Parameterized nonempty kind lookup in SQLite; LanceDB fast path for standard kind names, safe filtered element scan for custom strings. Retain memory tag restrictions only for memory rows; defensive generic tag retrieval. Actual LanceDB parity test supplied but not executed. |
| Medium: bound mismatch | Internal response accepted at most 10,000 omissions despite raised 20,000-row bound. | Derive maximum from adapter capacity; reject malformed counts and inconsistent truncation metadata. |
| High: archive test portability | Supplied archive: 1/22 staging tests pass; 21 fail because fixtures assume actual Git history. | Archive/content checks use exact approved source bytes; disposable shallow Git fixture exercises missing-ancestor behavior. Four actual-history tests explicitly skip in archive; full checkouts retain their ancestor checks. |
| Medium: package integration | Adapter existed, but private root compiled export and legacy compilation omitted it. | Compile both adapters and expose root private subpaths; adapt package tests and add full retained-suite/local runtime release gate. Original public npm packaging remains out of scope. |
| Medium: configuration/authorization | `workers_dev:false` and no declared route; real dashboard configuration unknown. MCP SDK hostname allowlist was implicit; tool-level scope failures lacked OAuth challenge metadata. | Declare existing canonical custom-domain route, explicitly constrain MCP hostname, return scope challenge for actual insufficient-scope tool errors. Requires real SDK/provider validation. |

## Explicit scope decision

v0.1.9's historical scope pinned all core bytes unchanged. Restoring the already delivered v0.1.7 candidate behavior cleanly requires one opt-in change to `packages/core/src/retrieval.ts`. This is a deliberate exception, not a silent change to the original graph protocol. Six staged files retain their exact pinned upstream hashes; the original retrieval hash remains recorded alongside the reviewed derivative. Full history must prove the original ancestor and unchanged other files. Approved-content verification in a source archive is not Git ancestry, signature validation or authenticity. Ordinary local retrieval defaults remain in place; local differential tests are bounded evidence, not a proof over all inputs.

## Executed evidence

All local tests below were run on Node 22.16.0, not the required Node 24 runtime. See `validation-v0.1.10/` for the actual logs.

| Test | Result |
| --- | --- |
| Original v0.1.9 component suite | 47 passed |
| Original staging suite in supplied source archive | 1 passed, 21 failed |
| Independent baseline defect probes | 5 reproduced (candidate loss, successor loss, two cache-ownership failures, kind lookup failure) |
| Corrected component suite | 47 passed |
| Corrected staging suite | 19 passed, 4 skipped, 0 failed |
| Real graph/retrieval + SQLite/cache tests | 15 passed |
| Ordinary local retrieval differential checks | 162 identical results |
| Selected-source strict TypeScript check | Passed with temporary Noble declarations |
| Syntax checks | 40 TS and 51 JS/MJS files passed |
| Root npm lock consistency/dry run | Passed; all dependency entries unchanged (only package version metadata updated) |
| Actual offline npm ci | Failed with ENOTCACHED; registry dependency unavailable |
| release:check | Correctly rejects current Node 22 runtime |

The graph/retrieval and cache tests use the actual supplied/revised graph algorithms and real Node SQLite. Because no npm packages can be installed in this environment, an isolated external test loader maps Noble SHA-256/hex calls to equivalent Node crypto primitives and resolves TS sources; it is not included in the product or dependencies. The 162 differential checks compare query/entity, budget, revision and valid-time combinations with fixed time against the supplied original retrieval implementation. No real model inference or full SDK build is inferred. The included `tests/retrieval.test.ts`, `tests/upgrade-regression.test.ts` and `tests/verified-store.test.ts` use the real installed dependencies when run through the declared test script.

## Platform evidence and deployment gates

- Cloudflare [stateless MCP handler](https://developers.cloudflare.com/agents/model-context-protocol/): preserve documented handler instead of adding a session service. [Agents source and documentation](https://github.com/cloudflare/agents) describe handler hostname/origin controls. Real installed API typecheck remains required.
- Cloudflare [Workers routes](https://developers.cloudflare.com/workers/configuration/routing/) and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/): with workers.dev disabled, explicitly configure the intended route or equivalent dashboard settings. Supplied public host retained; no DNS changes made.
- Cloudflare [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [SQLite API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/): separate Worker and DO CPU budgets, parameter limits and transactional storage. The existing bounded graph size is an application limit, not a guarantee of affordability or latency.
- OpenAI [MCP authentication](https://developers.openai.com/apps-sdk/build/auth/): validate OAuth claims and use per-tool security schemes and authentication challenge metadata. Real Auth0 tokens, MCP discovery and ChatGPT behavior remain unverified.

Run `npm run release:check` from a reviewed pinned-descendant checkout with a current Node 24 patch release. It checks the inherited lock, installs with scripts disabled and optional natives retained, then runs typecheck, cloud tests, full retained local tests including adapter parity, and a local Worker build/runtime test. It never deploys. Review any explicit skips. Verify disposable remote deployment, actual OAuth, domain lifecycle, restart, cross-conversation memory, recovery and performance separately. This audit could not complete these gates.

## Residual limitations

- The original LanceDB adapter and SQLite differ in unreachable loser-row behavior under stale publication; compare reachable committed lineage for transfer. Actual native adapter roundtrip and custom-kind conformance still require installed LanceDB.
- The 24-seed and two-hop/hub limits remain, and the 64-item/96-KiB intermediate cap can still omit results. No exhaustive recall guarantee. Global packing retains local rank and domain order; no global score calibration or original episode-budget reservation guarantee.
- Topic shards preserve connectivity within a shard; an exact entity query does not automatically traverse every shard. No cross-domain traversal, global atomic revision or domain-specific ACLs.
- Warm cache trusts exclusive Durable Object ownership. Explicit verify/export reload persistent storage. Hash checks establish covered canonical integrity, not truth or externally signed provenance. Real crash/eviction/PITR restoration is not tested. Remote import stays disabled; export is not a complete recovery workflow.
- Credential refusal is best effort, not a privacy or secret-detection guarantee. Existing owner/client idempotency semantics and human-confirmation policy retained. No raw source, personal data or secrets should be stored.
- The worst-case bounded candidate transfer across 32 domains can approach 3 MiB plus envelope overhead; Worker aggregation CPU and isolate memory require actual measurement. No free-plan performance or cost guarantee.
- Original native/optional-model licensing and distribution restrictions remain. The full source archive retains local functionality, not public npm packaging acceptance.

No remote changes, Git commits, pushes, formal approval or deployment were performed.
