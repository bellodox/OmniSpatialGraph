# Changelog

Notable changes, not a test transcript. The current cloud-branch root manifest declares private **osg-cloud 0.1.11**; earlier entries describe the local **0.1.0-prototype.0** prototype. No release or formal G0–G6 acceptance is claimed. Current cloud evidence lives in the [checkout handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-03); historical local proof and review boundaries remain in the [prototype handoff](docs/public-prototype.md).

## [Unreleased]

### Checkout reconciliation — 2026-12-03

- Reconcile uncommitted repairs against committed v0.1.11 (87fd01b), retaining earlier failures as historical evidence. The [current handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-03) owns attributed validation and current status; no release is claimed.
- Give ordinary and candidate retrieval explicit shared contracts and overloads, removing the typecheck failure without suppressions. Candidate-only tokenization preserves base and versioned symbolic language names without colliding with plain C; update the strict derivative lock without a baseline bypass.
- Forward verified, policy-filtered OAuth identity to the MCP SDK and enforce per-tool insufficient-scope HTTP 403 Bearer challenges on modern and legacy lanes, retaining application authorization checks.
- Correct a malformed expected package checksum literal, not the hash implementation. Run all unchanged Swift tests in a separate full-legacy phase before parity to avoid measured aggregate contention; retain every test, assertion, timeout and retry policy.

### OSG Cloud 0.1.11 — 2026-12-03

- Select distinct terminal identities before the lexical seed cap, preserve technical terms and resolve exact topic selectors across logical shards. Restore episode priority at intermediate and final packing stages.
- Fresh durable verification before publication and idempotent acknowledgement; preserve warm read caching. Validate historical response selectors and exact microseconds; report episode lifecycle and handle generic relationship weights safely.
- Reuse serialized candidate sizes, add optional explicit recall-domain admission bound, cover previously omitted CLI tests and add an authenticated MCP runtime fixture. See the [current handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-03) for subsequent local runtime evidence and remote limits.
- Add offline snapshot restoration regression and operator recovery procedure; no public import, schema, auth or dependency changes. See [audit](docs/AUDIT-v0.1.11.md).

### OSG Cloud 0.1.10 — 2026-12-02

- Restore the v0.1.7 opt-in candidate mode in the canonical retrieval module, with one successor-resolution pass and one final global packing budget. Add exact positive lexical-match counts before the unchanged seed cap and propagate truncation metadata.
- Preserve v0.1.9 verified caching; isolate returned head-view maps, capture immutable publication batches before await, invalidate on failures and missing/stale HEAD, and verify provisioning before readiness.
- Align custom-kind lookups across both storage adapters; permit non-memory tag objects and guard retrieval tag parsing. Keep graph schema, hashes and GraphPort unchanged.
- Retain the supplied lockfile dependency graph, add private compiled adapter/core exports and a local release gate. Repair source-archive/shallow staging tests while retaining explicit Git ancestry checks.
- Add matching custom-domain route, canonical MCP host validation and tool-level insufficient-scope challenge. See [current audit](docs/AUDIT-v0.1.10.md) for scope exception and test limitations.

### OSG Cloud 0.1.9 — 2026-12-02

- Performance: the verified store keeps rows deeply frozen and shares them instead of deep-copying the graph on every read and every publish, inserts new rows into its indexes incrementally, and maintains the current head state across writes instead of rebuilding it. Measured on Node 22 at 1,000 memories (about 3,000 rows): write 19.8 ms to 2.5 ms, recall 27.8 ms to 20.6 ms. The rest of recall is the pinned core rebuilding and tokenizing state per query.
- Cache safety: a caller that tries to change a cached row now gets a TypeError instead of an isolated copy; rows written by publish are copied once so the caller's nested values are neither frozen nor shared.
- Credential filter: numbered recovery phrases ("1. word 2. word ...") are refused (they were accepted); ordinary identifiers after "seed" or "token" (`2024_create_users_table_v2`) are no longer refused, because a context token now needs a 16+ character stretch without separators.
- OAuth: metadata advertises only `osg:read osg:write`; the 401 challenge asks for both; an OAuth `osg:admin` is ignored unless `AUTH_OAUTH_ADMIN="true"`; `osg_create_domain` is hidden from principals without admin; the token lifetime limit is configurable (`AUTH_MAX_TOKEN_SECONDS`, 300 to 86400, default 3600); each rejected token logs a failure category for `wrangler tail`.
- `workers_dev` is off, so the Worker is served only on its custom domain.
- Fixed a timing-dependent federated deadline test. Added tests for the maintained head view, cache immutability, the OAuth scope rules, the configurable lifetime and the credential-filter cases above.
- Corrected the deployment notes: Durable Objects have a 30-second CPU budget per request, so the Free plan's 10 ms Worker limit does not apply to graph work.

### OSG Cloud 0.1.8 — 2026-12-02

- Recall now reports `possiblyTruncated` (per domain and overall) and `seedLimit`. The pinned core keeps only the 24 best keyword matches and does not say how many matched, so a full set of 24 seeds, or a nearly full internal budget, means more matches may exist; `omittedCandidates` still counts only items dropped by budget packing. `complete` still only means every selected domain answered. The 24-match cap and its tie order are unchanged core behaviour.
- The SQLite storage adapter is now a separate private package, `packages/storage-cloudflare`, imported by relative path (no npm workspace). It has its own error type mapped to HTTP statuses in `src/errors.ts`, a minimal structural driver for Durable Object storage, stricter row validation (extent frame identity, ordered bounds, `code:file:` line bounds, non-empty kind, no `null` props) and `create` defaults to false, so ordinary access never initializes a graph. Limits stay 20,000 rows and 12 MiB.
- Request cancellation now reaches the domain and registry calls and the per-domain deadlines. Federated recall validates every returned item strictly (provenance, reason, citation, snippet, untrusted wrappers, size, duplicates) before packing.
- An identical retry of `create_domain` for a ready domain now re-verifies its graph read-only and never initializes it again.
- `export` through the REST client keeps the exported domain name. Write tools are annotated `destructiveHint: false` (they only append). The unused `@modelcontextprotocol/client` dependency was removed.
- Not changed: the pinned core, the credential filter, topic shards, the verified cache, `osg_supersede` and its `osg:write` scope.

### Cloud branch working tree — 2026-12-02

- Bounded CI staging repair verifies seven pinned Git-blob hashes offline, canonicalizes exact whole-file CRLF inputs and distinguishes content equality from Git ancestry without fetches or overrides. Git-boundary failures reject; staged-tree replacement includes rollback. See the [CI handoff](docs/VALIDATION.md#bounded-cloudflare-ci-staging-repair--2026-12-02) for that repair's historical local evidence, completed bounded reviews and unverified remote execution.
- Added experimental authenticated MCP/REST technical memory, isolated named SQLite graphs, a domain registry, federated recall, idempotent hypothesis writes, supersession, credential refusal and verified export. Remote import remains disabled; no deployment or security approval is claimed.
- Root metadata remains the private cloud service package, not the original publishable CLI package. Restored a separate declared legacy dependency/build/test boundary for retained CLI/indexing/LanceDB sources, with emission disabled on compiler errors; default cloud tests do not run the entire retained upstream suite.
- Repaired shared root/nested staging and offline-export source resolution while preserving pinned-core provenance checks. Verified-cache ownership/read isolation now uses deep copies; rejected CAS, storage errors and post-publication refresh failures invalidate cached rows without undoing a durable success.
- Scoped Miniflare ws override to patched 8.23.0 for GHSA-37g9-w4hg-h9qr. Audit results are evidence, not security/licensing certification. The [historical handoff](docs/VALIDATION.md#current-checkout-analysis--2026-12-02) retains historical independent test counts, install retry qualification, completed bounded reviews and remaining acceptance conditions. Historical failed-staging analysis and packaged benchmark claims remain distinguished from current evidence.

### Fixed

- 2026-10-16: Reconciled stale task/limitations review status and closing-persistence language with the [completed bounded assessments and later episode timeline](docs/public-prototype.md#review-and-persistence-status). Earlier verdicts do not approve subsequent enablement/documentation changes; no new review or application-test run is claimed.
- 2026-10-16: Swift extraction failures now explicitly map to exit 1/internal in backend and public launcher, with the static path-free message “Swift extraction failed; scan aborted before committing”. The [public regression and independent proof](docs/public-prototype.md#evidence) cover malformed output/crash, graph preservation and child cleanup: typecheck/build/test exits 0, **132 pass/0 fail/0 skip**, all 24 Swift cases passed, no suite retry. That repair's closing follow-up and bounded external assessments completed; their scope and subsequent evidence are [recorded separately](docs/public-prototype.md#review-and-persistence-status), not blanket approval.
- 2026-10-16: Swift helper requests/responses have named 16 MiB caps and strict validation; failure terminates the child and aborts scanning before commit. Derived vector format 2 binds ordered metadata and bytes, rejects mixed/invalid/nonunit caches and uses defensive cosine; publication races fall back to lexical search, not partial ranking. Failure-injection tests now use a Node-22.0-compatible asynchronous loader seam.
- 2026-10-15: Context budgets now measure the [public warning envelope](packages/cli/src/index.ts:648); the [regression](tests/embeddings.test.mjs:130) moved RED (415 estimated tokens/389 budget) → GREEN. [Post-fix evidence](docs/public-prototype.md#evidence) is typecheck/build exit 0 and 11 focused passes; the interrupted full run is inconclusive. Historical 100-pass evidence predates this fix, not final-code proof.
- 2026-10-15: `doctor` no longer reports a state cache written for an older head as a fault; it is not read as evidence. A cache claiming the current head is still compared row by row.
- 2026-10-15: Swift files are parsed by [one persistent baseline-only child per scan](packages/indexing-kilo/src/treesitter.ts:683) instead of one process per file, reducing repeated startup overhead without guaranteeing whole-scan deadlines. Requests time out after 60 seconds; the later continuation above restores bounded request/response caps. The child is closed when the scan ends.
- 2026-10-15: TypeScript is development-only, no longer bundled or declared by the provider at runtime; the [package metadata regression](tests/package.test.mjs:10) checks root/provider manifests and lockfile consistency.

### Added

- 2026-10-16: Separate opt-in [real-model proof](tools/real-model-proof.mjs) with pinned model acquisition, offline reload/read-purity checks and one successful controlled paraphrase; no generalized retrieval-benefit claim. Added [primary-source licensing evidence](docs/third-party-licenses.md) and corrected bundle-versus-grammar notices; human legal/native redistribution obligations remain open.
- 2026-10-15: Optional meaning-based search. `embed` builds a derived vector index (`Xenova/all-MiniLM-L6-v2` through the separately installed `@huggingface/transformers`) under `.osg/cache`; `context --task` merges vector matches into the keyword seeds and marks each as `keyword`, `meaning` or `both`. Off by default, never downloads during reads, falls back to keywords with `VECTORS_UNAVAILABLE`. Benefit on real tasks is unmeasured.
- 2026-10-15: Tree-sitter WebAssembly parsing for TypeScript, JavaScript, Python, Go, Rust, Java, C#, C, C++, Ruby, PHP, Kotlin, Swift and Solidity. TypeScript/JavaScript identities remain compatible with the earlier compiler provider; missing grammars warn and use a limited fallback. Added unique-name call resolution and exclusions for vendor, virtual-environment and CocoaPods directories.
- 2026-10-15: Format-2 migration with dry run, verified non-pruned pre-migration backup, append-only reindexing and one-to-one legacy episode relinking for Python/Go/Rust/Java. Older formats block sync; newer unsupported formats are refused.
- 2026-10-15: Verified backup listing and replacement restore with staging, pre-restore safety copy, rollback, metadata and format restoration. Replacement restore requires stopped writers and human authorization.
- 2026-10-15: Identifier-aware weighted lexical recall, typed two-hop expansion, directory/cochange relationships, episode tags/supersession, source anchors, Git provenance, body-hash rename relinking, time/commit context, diff, stats and health checks. Reads remain pure; derived caches are not authoritative.
- 2026-10-14: Private packaged prototype with an isolated public worker launcher, five typed API exports, bundled dependencies, strict first-party file allowlist and installed process showcase.
- 2026-10-14: Standalone CLI experiment for indexing, persistent episodes, context, entity history, verification and graph-authoritative export recovery; [cross-agent memory demonstration](docs/agent-memory-demo.md).
- 2026-10-13: Human-adopted [MVP specification 2.0](docs/OSG_MVP_SPEC.md:926), root agent entrypoints and a maintainer wiki (since consolidated into [flat documentation](docs/operations.md#documentation-roles)). Specification prototype results are external historical evidence, not repository gate acceptance.

### Changed

- 2026-10-16: Recorded the [binding human first-party licensing decision](docs/decisions.md#2026-10-16--binding-human-first-party-licensing-decision): all repository-authored code (not borrowed) is Apache-2.0 from now on, copyright Vlad Bellomorski; third-party components retain their own licences. Added copyright/SPDX headers to all 42 original source/test/tool/fixture files, preserving shebangs and showcase fixture headers. Resolves the frozen specification's MIT discrepancy for first-party licensing only, not third-party/native/LGPL/distribution clearance or formal acceptance.

- 2026-10-16: Documented [user-authorized embeddings in the existing local checkout](docs/public-prototype.md#local-checkout-embedding-snapshot) and explicit vector refresh after source/episode changes. New-workspace default-off behavior and unresolved human legal/distribution decisions are unchanged; no version bump or upstream-latest claim.
- 2026-10-16: Declared exact optional Transformers.js 4.3.1, supporting retained Sharp 0.35.5 in the scoped checkout dependency arrangement. LanceDB remains required at 0.40.0 but is removed from root bundle metadata for npm validity; Arrow stays 18.1.0. Root overrides do not propagate to consumers; no consumer parity/distribution claim. The [handoff](docs/public-prototype.md#evidence) preserves the historical **131-pass** validation before the final public error-map fix; latest proof is recorded above.
- 2026-10-15: Reconciled current docs for optional/default-off embeddings, persistent Swift requests and other-head doctor caches; repaired removed-wiki links while retaining historical evidence and unresolved human risks. Real-model validation is not claimed.
- 2026-10-15: Checkout metadata and license files declare Apache-2.0; the package remains private. The frozen specification's MIT description and third-party redistribution conditions still require human reconciliation.
- 2026-10-15: Human-authorized repository migration completed to format 2, preserving workspace identity, original rows/episodes and verified backup. Ordinary task-authorized sync/remember is available again; ambiguous declarations are skipped with warnings.
- 2026-10-15: OSG is the sole operational memory; the then-wiki, now [flat durable documentation](docs/operations.md#documentation-roles), is human-facing derived documentation, not a parallel task diary. No legacy-memory or documentation-graph workflow is active.
- 2026-10-15: Consolidated authored documentation around current usage, durable rationale, bounded proof and unresolved risks; removed redundant completed plans and superseded handoffs. Specifications remain frozen.

### Fixed

- 2026-10-15: Current mandatory exclusions, supported-file rules, ancestor ignores and static path/link checks gate source hashing/snippets even for historical context. Snippets use explicit untrusted value wrappers. Historical metadata is retained, not erased.
- 2026-10-15: Supersession write/read checks independently require current live hypothesis episodes; protected, retracted, malformed and self references cannot acquire supersession authority.
- 2026-10-15: State is reconstructed from committed rows and permitted sources are reparsed instead of trusting editable caches. Doctor added full authoritative-row/head/unique-ID checks for well-formed forged/stale caches; the later fix above intentionally ignores other-head caches, retaining full same-head checks.
- 2026-10-15: Defensive storage copies isolate caller mutation on cache hits/misses; restored four total CAS attempts with 50–250 ms jitter. Concurrency tests accept bounded initial conflicts while requiring exactly-once final persistence after one caller recovery.
- 2026-10-15: Swift parsing moved to a bounded baseline-only subprocess after an observed fatal in-process V8 compilation failure; the later persistent-child change is recorded above. Failure-preservation and performance limits remain [open](docs/limitations.md#separately-authorized-follow-ups).
- 2026-10-14: Public launcher contains native worker diagnostics, validates one result envelope and preserves coded exits/recovery metadata. Direct APIs and hostile pre-launch Node configuration are outside that boundary.
- 2026-10-14: Sharp 0.35.5 override/bundling resolved the recorded version-specific audit findings. Transformers' incompatible Sharp range remained unresolved; images/embeddings were disabled in that historical scope. Later optional embedding support is not risk approval.
- 2026-10-14: Static hard-link refusal, atomic ignore replacement, pre-read nested/Windows-case exclusions and public protected-state rejection. Sharing-failure recovery is path-free; injected tests are not hostile TOCTOU or real OS-lock proof.
- 2026-10-14: Null-time closing, initial ROOT/staged concurrent initialization, missing-config/native-load classification, duplicate import edges, malformed stored JSON/config, commit-prefix resolution and supported-extension import handling. Canonical omission semantics remain unchanged with explicit golden fixtures.
