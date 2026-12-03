# v0.1.11 corrective audit — 2026-12-03

Base: actual v0.1.10 archive. No remote actions. This is a source candidate, not full acceptance.

| Finding | Disposition |
|---|---|
| F01 | Distinct terminal identities before the lexical seed cap; strongest match retained; separate raw/distinct counts. |
| F02 | Episode-first reservation at candidate and global packing boundaries, bounded intermediate transport and one cumulative output budget. |
| F03 | Retain measured item sizes; optional explicit admission bound OSG_MAX_RECALL_DOMAINS (default 32); local benchmark below. Actual Worker CPU and memory not yet verified. |
| F04 | Fresh durable verification before publication; idempotent acknowledgement reverifies. Warm reads trust exclusive DO ownership; no out-of-band race guarantee. |
| F05 | Logical concept sibling expansion at selected revision; explicit concept links share shard allocator. |
| F06 | Candidate-mode technical tokenizer and consistent prefilter/scoring. |
| F07 | Add cloud episode lifecycle status without changing assertion-current meaning. |
| F08 | Check request/reply historical selector correspondence. |
| F09 | Exact timeMicros alongside ISO timestamp in historical candidate responses. |
| F10 | Own-property relationship weight lookup. |
| F11 | Document canonical hash scope; no protocol change. |
| F12 | Include omitted boundary/integration test suites; add authenticated modern and legacy MCP runtime fixture. Real runtime test remains unexecuted. |
| F13 | Offline SQLite restoration regression and explicit operator procedure; no remote restoration proof, no deletion/rename/new storage service. |

## Executed evidence

Node 22.16.0/npm 10.9.2; target Node 24 required. 50/50 dependency-free storage/routing tests; 24/24 real-core SQLite tests using temporary Node SHA-256 substitute only in offline harness (actual pinned core algorithms and real SQLite; not Noble or workerd evidence); 19/19 applicable staging tests, four history-specific skips. Selected-source strict TypeScript check uses temporary Noble declarations and does not prove complete SDK compatibility. Logs in validation-v0.1.11/. No substitute is shipped in product. Full service, auth, retained CLI, native LanceDB and Worker tests are blocked by actual dependency installation: offline npm ci failed ENOTCACHED for zod-4.6.7.tgz; registry DNS unavailable. 93 source syntax checks passed. Offline npm lockfile dry run exited 0; all 316 non-root dependency records are unchanged. The actual release gate exited 1 at the required Node 24 version check. No claim of successful complete release gate. The supplied workspace-local .osg/config.json is deliberately excluded from the new archive along with generated staging files and runtime artifacts.

Local benchmark: 58 synthetic candidates per domain; each run parses/validates/aggregates prebuilt responses, five CPU measurements after warmup. At 1/4/8/16/32 domains, v0.1.10 medians 10.486/9.359/14.42/23.672/44.276 ms versus v0.1.11 2.687/8.474/9.853/14.442/33.5 ms. Seven final items in all workloads. Timing variation is substantial, no graph reads, JWT, MCP or actual Worker execution included. 32-domain workload still exceeds the documented 10 ms Free Worker allowance in this local comparison. No free-tier promise. Run `node --experimental-strip-types scripts/benchmark-recall.mjs` locally and measure actual deployment at 1/4/8/16/32 domains; set explicit admission limit or use Paid as required. Warm-write throughput must be remeasured after fresh verification change.

References: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/durable-objects/platform/limits/ ; https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ ; https://developers.cloudflare.com/agents/model-context-protocol/ ; https://modelcontextprotocol.io/specification/ .

## Required acceptance

Run `npm run release:check` on Node 24 with actual dependencies. Inspect all history skips in the proper Git checkout. Run real Auth0/ChatGPT and Claude acceptance, native LanceDB conformance, disposable remote recovery and load tests. No native-memory replacement guarantee. No external storage, new auth mechanism or deployment performed. See RECOVERY.md.
