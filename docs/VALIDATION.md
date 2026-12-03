# Validation and handoff

## Current checkout analysis — 2026-12-03

This section is the **sole current handoff**. Git inspection confirmed **cloud-cf-adapter**, HEAD **87fd01b25f52921505d2d31b009cf611294cf800** (committed v0.1.11), plus the existing uncommitted repairs. Earlier analysis against committed v0.1.10 (67e1af4) and OSG findings against 883aae2 are historical, not current source or approval. The [archive audit](AUDIT-v0.1.11.md) and [scope](SCOPE-v0.1.11.md) retain their original environment and frozen scope; this reconciliation does not rewrite them.

### Human-confirmed live deployment — v0.1.5

On **2026-12-03**, the repository owner confirmed that **v0.1.5 from this repository's cloud branch works at [https://cloud.osg.bellodox.com/mcp](https://cloud.osg.bellodox.com/mcp)**. This is human-supplied operational evidence, not an independently executed endpoint or OAuth test by the documenting agent. It applies to the reported deployed v0.1.5, not the newer local v0.1.11 code or its repairs. No exact deployed commit, client-specific acceptance, recovery, load or security certification is inferred. The unverified remote checks below concern the newer candidate and broader acceptance, not a denial of this working deployment.

### Verified changes against v0.1.10

- [Candidate retrieval](../packages/core/src/retrieval.ts) chooses the strongest historical match per terminal successor identity before the 24-seed cap; it reports raw and distinct lexical counts separately. Candidate-mode technical tokenization is used consistently for prefiltering/scoring. Exact canonical topic selectors include logical siblings in the selected revision. Ordinary local mode remains distinct; own-property relationship-weight lookup also applies there.
- Both intermediate candidate transport and [global federation](../src/federated.ts) prioritize episodes using a 45% reservation policy, then fill remaining capacity. Existing 64-item/96-KiB per-domain bounds and one final item-array budget remain; reservations do not guarantee that any particular item fits. Federation reuses measured serialized sizes, validates historical selectors including exact microseconds, and rejects requests exceeding the configured admission limit (default 32) rather than silently dropping domains. Parallel fanout remains four.
- [Verified storage](../src/verified-store.ts) reloads and verifies durable rows before every publication. [Service writes](../src/service.ts) check HEAD and reverify idempotent acknowledgements. Warm reads still use immutable instance-cached rows under exclusive ownership. Publication reload drops the prior cached head projection; the previous warm-write performance claim does not apply. This is not protection against out-of-band mutation between verification and CAS.
- [Topic allocation](../src/topic-links.ts) routes explicit concept links and named topics through the same shard policy. [Cloud history](../src/history.ts) adds lifecycle status and successor identity without redefining the existing assertion-current flag. New [offline recovery tests](../tests/upgrade-regression.test.ts) exercise fresh SQLite import, not a public restoration API; [operator recovery](RECOVERY.md) keeps remote PITR and actual deployment recovery explicitly unverified.
- The committed [manifest](../package.json) declares private 0.1.11 and includes previously omitted boundary/integration tests in the full legacy command. Subsequent repairs and their execution evidence are distinguished below. No graph schema, canonical hashing, public import, new service or dependency version is introduced. Existing checksum inventories were not regenerated or certified by this task.

### Completed repairs and attributed validation

Windows 10, Node **24.14.1**, existing installed dependencies. These are **agent-supplied executions** from the implementer and debugger, checked against their saved results/logs by documentation, not independently rerun here. No clean install or release-helper execution is claimed. Targeted results overlap the full suites and must not be added to them.

- [Retrieval](../packages/core/src/retrieval.ts) now has shared ordinary/candidate contracts and overloads, eliminating the 13 reported TS2339 errors without suppressions. [Permanent type regressions](../tests/retrieval-types.ts) cover that boundary. Candidate-only symbolic tokenization preserves C++/C# base tokens and C++17/C++20/C#12 full tokens without plain-C collisions; ordinary tokenization is unchanged. The [strict derivative lock](../scripts/core-source-lock.json) was updated, not bypassed.
- [OAuth authentication](../src/auth.ts) forwards only verified identity and policy-filtered scopes; [MCP dispatch](../src/index.ts) uses SDK-native per-tool scope challenges. [Local runtime regressions](../tests/local-worker.test.mjs) exercise HTTP 403 Bearer challenges on modern 2026-07-28 and legacy 2025-11-25 lanes. Defense-in-depth application checks, Origin/host validation, REST-only machine scopes and admin visibility remain. See the [API contract](API.md#mcp-authorization-boundary).
- The [package regression](../tests/package.test.mjs) corrects a malformed expected SHA-256 literal, not hashing code. The [full legacy command](../package.json) separates all unchanged [Swift tests](../tests/swift.test.mjs) before parity, preserving all 23 retained test files and all assertions, timeouts and retry policies. The simplifier reported no edits and freshly verified lock digests, retained-file coverage, unchanged dependencies/specification and diff hygiene; this is supplied evidence, not an independent review verdict.

| Check | Result and boundary |
| --- | --- |
| Full cloud typecheck | npm run typecheck: **exit 0**, including strict core staging. Direct compiler cross-check: node node_modules/typescript/bin/tsc --noEmit --incremental false, **exit 0**. |
| Targeted retrieval | node node_modules/tsx/dist/cli.mjs --test tests/retrieval.test.ts tests/upgrade-regression.test.ts: **exit 0, 20 pass / 0 fail / 0 cancelled / 0 skipped**. |
| Targeted authentication | node node_modules/tsx/dist/cli.mjs --test tests/auth.test.ts: **exit 0, 4 pass / 0 fail / 0 cancelled / 0 skipped**. |
| Local Worker | npm run test:worker: **exit 0, 3 pass / 0 fail / 0 cancelled / 0 skipped**, including dry-run bundle build and disposable workerd. |
| Default cloud suite | npm test: **exit 0, 126 pass / 0 fail / 0 cancelled / 0 skipped**, phases **24 + 50 + 52**. |
| Final retained legacy aggregate | Debugger's npm run test:legacy:full: **exit 0, 150 pass / 0 fail / 0 cancelled / 0 skipped**, phases **123 non-Swift + 24 Swift + 3 native parity**; 2026-12-03 17:11:20–17:22:41 UTC, **11m21s execution, no external wait**. One fresh post-fix acceptance run; preceding cloud/compiler checks were not rerun after the command-only isolation change. |
| Protected specification | SHA-256 **f57e067b244c36446973e3f9767b087bb3d504cf406b7f8ae2cb7fb50605b9e3**, unchanged during this task; no Git diff. |
| Not executed / unverified | Clean installation, release helper, fresh dependency audit, remote OAuth/ChatGPT/Claude, deployment, PITR and worst-case CPU/heap/throughput. No guarantee against arbitrary future host starvation. |

**Historical failures, now superseded locally.** Earlier 2026-12-03 documentation recorded cloud 124 passes with typecheck exit 2 / 13 TS2339 errors; the repair checks above supersede that blocker. The implementer's first legacy aggregate exited 1 (145 pass, 1 fail, 1 cancelled); corrected package-only 2 passes and isolated Swift 1 pass were intermediate, not final acceptance. The debugger reproduced contention (146 pass, 0 fail, 1 cancelled): mean sampled host CPU about 99.5%, 15 CLI calls consuming 91.9 seconds, and a 94.3-second test against an unchanged 90-second deadline, with no child timeout errors. Separating the unchanged Swift phase produced the final complete run above; neither deadline inflation nor assertion/retry relaxation was used.

**Research basis (Explorer-supplied, not freshly fetched by documentation).** [TypeScript narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#the-in-operator-narrowing) explains why union-only property access needs narrowing; explicit overload contracts preserve the ordinary/candidate distinction. [MCP scope challenge handling](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization#scope-challenge-handling), [SDK scope challenges](https://ts.sdk.modelcontextprotocol.io/v2/api/@modelcontextprotocol/server/server/scopeChallenge.html) and the [Agents handler API](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/) support the verified auth-context/per-tool transport boundary, not a claim that tool metadata alone enforces authorization. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [SQLite storage semantics](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) distinguish runtime quotas and transactional storage from actual workload measurements; local tests do not prove remote PITR, worst-case resource use or free-plan capacity.

**Current review boundary — complete (parent-supplied final assessments).** Code Reviewer: **APPROVE**. Vulnerability Checker: **NO BLOCKING FINDINGS**. Both assessed the actual 15 tracked-file repair diff plus the permanent type regression against **87fd01b25f52921505d2d31b009cf611294cf800**; no required source changes remain, and no tests were added or modified after review. Parent retains final task-status ownership. Older verdicts apply only to their historical scopes; neither current verdict is security certification, legal/distribution clearance, deployment acceptance or formal gate approval.

- The Vulnerability Checker independently reported direct compiler **exit 0** and authentication/retrieval **18 pass / 0 fail / 0 cancelled / 0 skipped**. Inspection of installed Agents **0.34.1** and SDK **2.4.0** confirmed filtered verified authentication context, scope challenges before dispatch on both transport lanes, no untrusted context merge, REST-only machine access, Host/Origin checks, source hashes and the tokenization regex. No vulnerability was confirmed. Live 403 client compatibility remains unproven; the SDK request authentication context contains the bearer token, so future logging must redact it. No audit or remote tests were executed by this review.
- The Code Reviewer independently reported the full cloud typecheck including strict staging and direct compiler checks, both **exit 0**, plus authentication/retrieval/upgrade **24 pass / 0 fail / 0 cancelled / 0 skipped**. Exact LF/CRLF lock equality and the corrected **62-to-64-character** golden literal were verified. Unused context and duplicated test-buffer concatenation were optional suggestions, not required changes. Workerd and full-suite results above were historical supplied evidence, not reviewer executions.

**Documentation and cleanup boundary.** Essential command/exit/count qualifications above were captured from 79 task-owned temporary evidence files before removal; full logs are not copied into durable docs or relocated. Permanent regression/type tests and pre-existing archive validation logs are retained. Documentation performs no application reruns, source/dependency/frozen specification/harness edits, installs, release-helper execution, commits, pushes or deployment. The parent subsequently authorized this bounded administrative closeout and public OSG sync/embedding/remember/verification sequence; its execution evidence is returned to the parent rather than duplicated as live persistence IDs here. Read-only explicit-workspace OSG context/history succeeded, but the returned episode had changed anchors and older Git provenance, so current source/Git evidence takes precedence. Archive benchmark timings are not current deployment or free-plan guarantees.

**Fresh documentation checks.** Six edited documents: **161 local links**, targets/anchors/exact path case/citation bounds and balanced fences passed, exit 0. Scoped Git diff/whitespace check passed, exit 0, with line-ending warnings only. All **138 protected tracked-file hashes** matched the pre-edit snapshot, including the frozen specification hash above. Cleanup deleted all **79** inventoried task-owned evidence files and their directory; absence was verified. All **23 pre-existing archive logs** and the permanent type regression remain. No matching task-runner Node processes or repair-named temporary workspace directories were found in the bounded process/TEMP checks; this is not a claim about unrelated sessions or arbitrary external locations. The temporary documentation checker and hash snapshot are removed at closeout, not retained as new tooling. The initial inline checker failed at Windows command parsing; the first file-based check rejected an existing untracked permanent test, then passed after correcting the checker inventory without staging files. Application results above remain supplied evidence, not documentation reruns.

## Historical v0.1.11 source-archive evidence

The [v0.1.11 corrective audit](AUDIT-v0.1.11.md) and its supplied validation logs retain their original environment, substitutions, skips and unverified gates. No remote deployment, Git commit or formal gate acceptance is claimed.

## Current checkout analysis — 2026-12-02

**Historical section; heading retained for incoming links.** The 2026-12-03 section above owns current status. This was the designated handoff for the earlier parent final reviews. The current bounded CI repair is recorded below. The earlier repair handoff against **1151d9812917f974313718a9832b5726d7905305** is historical: those repairs are now committed in **52a8b30c0ad30f54a093c2a0e4dccfadbb7da372**. The earlier analysis against **5b5b24717f949c415bb1b6c8dbf58372731d1629** correctly recorded broken staging at that time, not the current verdict. Read-only OSG context reports graph branch **main** and an episode anchored to the earlier cloud revision; it does not establish current source freshness. No OSG writes were performed by this documentation task; parent owns final persistence.

### Bounded Cloudflare CI staging repair — 2026-12-02

**Checkout and scope.** Documentation inspection verified branch **cloud**, HEAD **52a8b30c0ad30f54a093c2a0e4dccfadbb7da372**. The current uncommitted implementation is limited to the [staging helper](../scripts/stage-core.mjs), new [offline source lock](../scripts/core-source-lock.json) and [staging regressions](../tests/staging.test.mjs). The user's unrelated [Wrangler configuration](../wrangler.jsonc) edit is preserved; changing an authentication URL does not prove that the configured issuer, JWKS or OAuth flow works. Frozen specification, retained core, cloud scope and dependencies are unchanged by this bounded repair.

**Failure and diagnosis (parent-supplied evidence).** The Cloudflare user log shows Linux Node 24.22.1, dependency installation exit 0, then the original generic staging-provenance exception. Full-history local Git works. An exact depth-one clone of 52a8b30 lacks baseline d4ba8db2150afdb4b11382c9862e0a59305b374d and reproduces the original exception. This establishes a local shallow-history failure mode, not the remote build's actual clone depth or revision; those remain unknown. There is no live Cloudflare confirmation.

**Verification contract.** The offline lock hashes seven actual Git blobs from the pinned baseline, plus each exact whole-file CRLF variant. Inputs must match one of those byte forms; staged output uses canonical pinned LF bytes. This is pinned-content equality, not checkout/lock authenticity or proof of ancestry. Available full history still requires pinned-baseline ancestry and unchanged tracked core. Shallow history or genuinely unavailable Git can use exact-content verification, with ancestry explicitly unverified in the generated receipt. Missing baseline in a non-shallow checkout and available full-history non-descendants fail closed. No fetch, lazy object fetch or unverified-base override is accepted. The Git-root boundary rejects shadow nested packages. Staging prepares the next tree before replacement and attempts rollback on replacement failure; concurrency and crash-atomicity guarantees remain unverified.

**Git-error safeguard.** The initial reviewer identified that treating any Git exit 128 as absent Git could hide repository errors. The repaired fallback accepts only executable-not-found or exit 128 with the exact standard not-a-repository diagnostic; dubious ownership rejects and preserves prior staged output. The inspected helper forces the Git diagnostic locale through its C locale override. The parent account also mentions a language-variable override, but that additional assignment is absent from the source inspected here; no stronger claim is made.

| Parent-supplied implementation evidence | Result and boundary |
| --- | --- |
| Final fresh serial staging regressions | 22 pass / 0 fail / 0 skip. |
| Final typecheck and Worker build | Both exit 0. |
| Full build in a depth-one checkout of 52a8b30 | Exit 0 with the repair overlaid and existing dependencies reused; Windows Node 24.14.1, not remote Linux Node 24.22.1. |
| Earlier patch checks | 19 staging plus 2 safeguards, 22 integration, 2 parity and 1 Worker passes: 46 across earlier runs, not a final suite count and not additive to the final 22. |
| Review boundary | Final Code Reviewer: **APPROVE WITH SUGGESTIONS**; final Vulnerability Checker: **NO BLOCKING FINDINGS**, both for the three CI implementation files and four documentation files against 52a8b30, excluding the user's Wrangler edit. Each independently passed all 22 serial staging tests. Earlier verdicts are historical, not approval of later changes. |
| Installation and deployment | No dependency changes or installation rerun for this repair; no deployment or push. Documentation agent did not rerun application checks. |

**Residual review limits.** Shallow/archive verification trusts the lock shipped in the same checkout; it does not authenticate a malicious replacement of both lock and tooling. Inherited Git environment variables can mislabel ancestry/source revision, although exact content hashes still prevent different staged bytes. Abrupt crashes may leave untracked staging folders; concurrent staging and crash atomicity remain unverified. These are bounded Low/informational findings, not blocking defects or deployment/security certification.

**Operator next step.** After review, the user must publish the repair and rerun the existing build command from the repository root. No full-history fetch or configuration/provenance override is necessary for the repaired path. Do not retry an unpublished repair and infer remote acceptance. Keep install/build failures separate from deploy and OAuth acceptance; follow [deployment guidance](DEPLOYMENT.md#cloudflare-builds-staging).

**Official-source research.** Cloudflare documents separate build/deploy commands and the root directory where builds run in [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), and version selection in the [build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/). Git documents that clone depth truncates history in [clone documentation](https://git-scm.com/docs/git-clone). These sources were consulted for this documentation task; they do not establish this remote build's clone depth, selected revision or successful execution.

**Documentation checks (freshly executed).** All 63 local links in the four edited documents passed target, heading-anchor, citation-line and tracked-path case checks; code fences balanced, exit 0. The scoped Git whitespace check exited 0 with line-ending conversion warnings. Specification SHA-256 remained **49a395e358c4ddffb24490e78cd5431cfd7b25863751eedc062c8efa3c665703**. Snapshot hashes for cloud scope, dependency manifests, the three implementation repair files and the user's Wrangler edit were unchanged; core/contracts and frozen documents have no Git diff. Read-only OSG context/history succeeded with the explicit repository workspace, but its earlier handoff is not final-patch evidence. No checker artifacts were created, no application tests or installs were rerun, and no OSG writes, delegation, commit, push or deployment occurred. Final reviews were subsequently completed as recorded above; parent owns final memory persistence.

### Earlier repair handoff — now committed in 52a8b30

The following changes, reviews and documentation checks describe the earlier repair set against 1151d98, now committed in 52a8b30. They do not approve or supply final suite counts for the subsequent CI patch above. In particular, the earlier nested Git-boundary suggestion is addressed by the current bounded repair, not an outstanding request to change unrelated code.

#### Verified changes

- Root [package metadata](../package.json) declares private OSG Cloud 0.1.9 and Node 24, not the original publishable CLI package. The explicit [legacy compiler boundary](../tsconfig.legacy.json) includes CLI/indexing and refuses emission on errors. Development dependencies restore LanceDB 0.40.0, Arrow 18.1.0, ignore 7.0.12, Tree-sitter runtime 0.3.1 and grammars 0.1.13; optional Transformers is 4.3.1 with scoped Sharp 0.35.5. These native dependencies are not Worker runtime imports.
- Shared [source-root resolution](../scripts/source-layout.mjs) supports root/nested layouts for [core staging](../scripts/stage-core.mjs) and [offline export](../scripts/export-lance.mjs). Pinned ancestor, unchanged-core and staged-byte SHA-256 checks remain; no unverified-base bypass is needed. The scoped Miniflare override selects ws 8.23.0 for GHSA-37g9-w4hg-h9qr.
- The [Worker](../src/index.ts) exposes nine MCP tools and REST operations, with one SQLite graph object per named domain and a separate registry. Creation is admin-scoped; ordinary operations require readiness. OAuth is required for MCP; the separately scoped machine token is REST-only. Remote import is disabled.
- The [SQLite adapter](../packages/storage-cloudflare/src/index.ts) (a separate package, not an npm workspace) implements immutable rows and transactional HEAD compare-and-swap. Limits are 20,000 rows and 12 MiB per graph. [Federated recall](../src/federated.ts) uses fanout four, a shared 15-second deadline, explicit per-domain errors and one global item budget; it is not an atomic global snapshot.
- The [verified row cache](../src/verified-store.ts) owns deep copies and isolates returned rows/nested extents. Explicit verify/export reload storage; warm operations reuse verified rows. Rejected CAS and storage exceptions before/after durable commit invalidate it. Post-publish refresh failure invalidates it without reversing the successful durable publication. Subsequent verified access reloads SQLite. This is not per-write full re-verification or externally mutable storage safety; cloning adds work without a production performance guarantee.
- Default storage coverage is SQLite. The explicit legacy path restores [LanceDB regressions](../tests/legacy-storage.test.mjs) and [cross-adapter parity](../tests/lance-parity.test.mjs), but does not execute the full retained upstream suite.

#### Independent fresh evidence supplied by parent

The following is Test Engineer evidence supplied for reconciliation, not commands executed by this documentation agent. The engineer found no actionable defect in the bounded independent scope. Simplifier reported no edits. Final Code Reviewer returned **APPROVE WITH SUGGESTIONS** and Vulnerability Checker returned **NO BLOCKING FINDINGS**, scoped to the uncommitted repairs against HEAD 1151d9812917f974313718a9832b5726d7905305. Neither verdict is production security, licensing/distribution clearance or formal gate acceptance.

| Check | Observed result |
| --- | --- |
| Environment/install | Windows 10, Node 24.14.1. One clean install initially failed with EBUSY; the identical retry succeeded. Not an uninterrupted install. Wrangler documents Windows 11 support; Windows 10 success is outside that documented support. |
| Default cloud tests | npm test: exit 0, 68 pass / 0 fail / 0 skip: 4 staging/dependency, 42 storage/routing/HTTP, 22 core/auth/hardening/cache. |
| Typecheck | npm run typecheck: exit 0, including core staging. |
| Legacy boundary | npm run test:legacy: exit 0, 18 pass including build, 16 legacy checks and 2 adapter parity checks. |
| Worker bundle/runtime | npm run test:worker: exit 0, 1 pass including bundle and disposable local workerd. |
| Public CLI memory | Four previously failing CLI-memory tests: 4 pass on Node 24.14.1, with expected bounded stale-conflict recovery. Missing undeclared ignore dependency after clean install is repaired. |
| Total | 91 passes across the reported checks, not the full retained upstream suite. |
| Audit/store restoration | Implementer reports npm audit 0 findings; not independently rerun here, nor licensing/security certification. Restoration retained the existing format-2 store's 300 files and UUID 8f97f2c6-62ab-4fe2-8cb9-4a3a21c79e7a unchanged. |
| Remote OAuth/JWKS, ChatGPT, deployment | Not executed; no acceptance claimed. |

Independent workerd coverage includes provisioning/retry, remember/idempotency/stale HEAD, credential refusal, federated recall, supersession, historical recall/history/diff/verify/export isolation, import refusal, Origin controls, machine-token exclusion from MCP and persistence across local restart. Additional independent fault injections cover cache/storage recovery and source-root boundary/precedence. Local runtime and injected failures are not production crash/power-loss or cross-platform proof.

#### Remaining implementation and acceptance gaps at the earlier handoff

Root/nested staging, bounded legacy regressions, local bundle/runtime and CLI-memory restoration are no longer blocked. Final independent code/security assessments are complete with no blockers. The security assessor independently ran the dependency audit on 2026-12-02: exit 0, zero vulnerabilities, and confirmed patched ws resolution and absence of native dependency names from the built Worker. The Code Reviewer freshly passed four staging/dependency and five cache tests; these focused repeats are not added to the 91-test total.

Nonblocking follow-ups remain: the nested-layout unchanged-working-core Git diff check can resolve the wrong relative path if a stray nested packages directory exists, although staged bytes still come from the pinned commit; some restored native storage tests do not explicitly close handles before cleanup; the Worker integration test assumes invocation from the repository root. These were retained as bounded Low/suggestion findings rather than starting an unrelated implementation cycle. Cache-cloning performance needs measurement before reusing historical latency figures. Full retained upstream-suite execution, real OAuth/JWKS and ChatGPT, remote deployment, production eviction/crash/power-loss behavior, cross-platform execution, hosting quotas and post-cloning performance remain unverified. No remote deployment, push or commit by agents is claimed. Preserve frozen requirements rather than changing them to fit implementation.

#### Inventory and documentation boundaries

[FILES.sha256](../FILES.sha256) is a historical packaged-cloud inventory; its recorded README, adapter and helper hashes do not establish current checksum validity. The [overlay manifest](OVERLAY_MANIFEST_0.3.1.json) identifies the earlier Multi audit-fix inventory and baseline, not this cloud repair set. Neither inventory was regenerated or certified current. Generated staging manifests describe their own staged inputs, not the whole checkout. The entire specification, cloud scope, agent entrypoints and harness remain unchanged. Documentation-only validation is distinct from the attributed application evidence above.

Documentation-agent checks: 127 local links across the eight edited documents passed target, heading-anchor and citation-line bounds checks; code fences balanced, exit 0. Final scoped Git whitespace/diff check exited 0 (Git emitted line-ending conversion warnings). The specification SHA-256 stayed **49a395e358c4ddffb24490e78cd5431cfd7b25863751eedc062c8efa3c665703**. Protected specification, cloud scope, agent entrypoints and historical inventories have no Git diff. Architecture links use the tracked lowercase path for case-sensitive checkouts. No checker artifacts, application executions, dependency installation, delegation, commits/pushes or OSG writes were introduced by this documentation task. External research URLs were retained as attributed sources, not freshly fetched or certified reachable here.

Historical initial checkout evidence against 5b5b247: Node 24.14.1 on Windows, existing dependencies only, 42 storage/routing/HTTP passes in 1.59 seconds; core preparation exited 1 because the helper selected the non-repository parent. Full tests/typecheck/bundle were then blocked, with no provenance override or clean install attempted in that analysis. The repaired evidence above supersedes that blocker without rewriting what the earlier run observed.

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

1. Inspect actual branch/revision and preserve uncommitted changes. This checkout runs from the root; do not extract a nested overlay over it.
2. Review the lockfile and dependency notices. The root installation command is npm ci --ignore-scripts --include=optional --workspaces=false; retain optional natives. Do not bypass peer checks or provenance checks.
3. Use npm run typecheck, npm test and npm run build for cloud checks; npm run test:worker adds disposable local runtime acceptance. Review generated source manifest and bundle output.
4. Use npm run build:legacy and npm run test:legacy for retained CLI/storage validation, including parity. The bounded evidence above does not cover every retained upstream test. Use disposable stores, never the permanent repository store, for mutation tests. No commit/push is authorized by this checklist.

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

The original registry/federation unit tests use real SQLite with fake bindings or injected dispatch. They do not themselves execute workerd; the separate independently reported Worker test above does. Remote acceptance still requires disposable domains, real OAuth grants, denied creation for read/write-only tokens, and measurements of free-plan CPU, duration and SQL usage. Operator smoke commands create permanent synthetic records only with explicit write opt-in.

The global budget covers returned item JSON only; metadata is separately bounded. All-domain recall includes pending reservations as errors. Recall is complete only with respect to successful domain responses, not exhaustive retrieval. Revision manifests are not atomic global snapshots. All ordinary direct and federated requests reject pending or unknown domains before binding lookup; retry identical creation to confirm readiness. No migrations or old source copies are supplied. Use a fresh Worker.

### v0.1.4 corrective regression coverage

Historical v0.1.4 corrective coverage addressed eight-domain recall, UTF-8 packing, pending/unknown routing, snapshot reuse and fail-closed verification. Dependency-dependent core tests also cover historical/successor snapshot reuse and same-length tampering; current execution evidence is attributed above, not a documentation-agent run. The old corrective scope did not establish general ranking quality, cancellation guarantees or production performance.

### v0.1.5 regression coverage

`tests/hardening.test.ts` covers: detection of WIF (several networks), `xprv`, hex keys named as keys, BIP39 phrases, `nsec`, vendor and contextual tokens and invisible-character evasion, with public keys, addresses, hashes, IDs and prose allowed; refusal of a Nostr key and an `xprv` in `source_ref` before any write; SQLite read once across several writes and recalls, cache equal to storage, `verify` re-reading storage; tampering the cache cannot see detected by `verify`, then fail-closed; stale and failed publishes leaving cache equal to storage; 1,500 typical memories stored (the old ceiling was about 1,400); and 120 episodes on one topic spread over three shards with recall still reaching related episodes. Heuristic detection is not complete: a secret in an unrecognised format, or split with ordinary characters, is stored permanently.

### v0.1.8 regression coverage

`tests/hardening.test.ts` also covers the `possiblyTruncated` flag below and at the 24-seed cap, exact-entity recall never being flagged, the adapter refusing implicit initialization, storage-error to HTTP-status mapping and the stricter row validation. `tests/federated.test.mjs` adds the strict recall-item boundary, exact UTF-8 packing and outer-abort propagation. `tests/registry.test.mjs` covers the read-only recheck of a ready domain. `tests/client.test.mjs` covers the domain name on exported snapshots. `possiblyTruncated` is a lower-bound signal derived from seed items and internal budget use; it is not a count of missing matches.

### v0.1.9 regression coverage

`tests/hardening.test.ts` checks that the incrementally maintained head view equals a full core rebuild after 120 writes with supersessions, on the warm instance and on a cold one. `tests/verified-store.test.ts` checks that every read method returns immutable cached rows in fresh arrays and that publish does not freeze or share the caller's values. `tests/auth.test.ts` covers the OAuth admin rule, advertised scopes, the read-and-write challenge and the token lifetime bounds. The federated deadline test now tolerates a worker that starts after the deadline, which is correct behaviour.
