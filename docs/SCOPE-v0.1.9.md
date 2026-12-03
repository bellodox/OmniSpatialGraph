# Frozen experimental scope: OSG Cloud v0.1.9

Retain the v0.1.1 corrective scope and the named-domain isolation authorized by the owner. Add only dynamic creation/discovery and bounded multi-domain recall. Based on Multi `d4ba8db2150afdb4b11382c9862e0a59305b374d`. Single owner; existing GraphPort, upstream core, SQLite adapter, canonical hashes, episodic model, original seven MCP tools, stateless handler and REST preserved. New `osg_domains` (read) and `osg_create_domain` (admin); recall takes `domains` array or `"*"`, writes exactly one `domain`. Registry is a separate SQLite DO class, not a new service. No legacy routes, default graph, migration or old code copies. New domain names/descriptions are immutable. Limit 32 reservations, fanout 4, shared recall deadline 15 seconds, registry lookup deadline 5 seconds. Graph limits are 20,000 rows and 12 MiB (raised from 10,000 rows and 6 MiB in v0.1.5).

All retrieved items retain group domain and revision; local ranking, global estimated item budget, explicit failures. Independent revisions are not a global atomic snapshot. No cross-domain traversal, global HEAD, replication, cross-domain writes, domain-specific ACLs, embeddings, materialized indexes, additional infrastructure, simulation streaming or blockchain integration. Snapshot import remains disabled. Non-sensitive technical hypotheses only; per-write human consent remains client policy, not independently attested server authorization.

v0.1.4 corrections retained: full per-domain candidate budget and shared final packing; one verified, revision-pinned row snapshot per domain recall; registry readiness gate for every ordinary graph operation.

v0.1.5 owner-authorized corrections, from the v0.1.4 review. These replace the earlier "no cache, no materialized state, 10,000 rows/6 MiB" constraints and nothing else:

1. Install: `@cloudflare/workers-types` moves to major 5 (the 4.x range could never resolve); `TextDecoder` option typed; a reviewed `package-lock.json` is supplied.
2. Credential refusal (`src/secrets.ts`): beyond upstream `redact`, refuse Base58Check private keys (WIF of any network, BIP32 `xprv`), `nsec`/`ncryptsec`, runs of 12 or more BIP39 words, 64-hex keys named as keys, keyword-adjacent high-entropy tokens and a few vendor key formats, after removing invisible and control characters. One new dependency, `@scure/bip39` (wordlist only). Core `redact` is unchanged.
3. Per-request cost: each graph Durable Object verifies its graph once, keeps the verified rows in instance memory (`src/verified-store.ts`) and appends to them on each successful publish. Nothing is persisted or shared. A failed publish, any error or eviction drops the cache; `verify` and `export` always re-read and re-verify SQLite. Between a cold load and eviction, storage is trusted not to change behind the Durable Object.
4. Capacity: 20,000 rows and 12 MiB per graph (about 2,780 typical memories). No stored schema change.
5. Topics: a topic is a series of shard nodes `memory:concept:<topic>`, `memory:concept:<topic>~2`, ... of at most 50 `about` edges each, because the unchanged core does not expand from nodes with more than 60 neighbours. Existing first-shard IDs are unchanged.

v0.1.8 owner-authorized corrections, from the v0.1.5 review and the v0.1.7 comparison. Nothing in the v0.1.5 list is removed:

6. Recall truncation is reported (`possiblyTruncated`, `seedLimit`) because the unchanged core caps keyword seeds at 24 without counting them.
7. The SQLite adapter is its own package (`packages/storage-cloudflare`) with stricter row validation and an explicit-create default; the Worker imports it by relative path. Limits unchanged.
8. Cancellation reaches domain, registry and deadline calls; returned recall items are strictly validated; a ready domain is rechecked read-only on identical `create_domain` retry.
9. REST export keeps its domain name; write tools carry `destructiveHint: false`; the unused MCP client dependency is gone.

The core stays pinned and unmodified. `osg_supersede` stays available to `osg:write` principals.

v0.1.9 corrections, from the v0.1.8 review: shared frozen cache rows with incremental indexes and a maintained head view (no stored-format change); numbered recovery phrases refused and separator-built identifiers allowed; OAuth scopes limited to read and write unless `AUTH_OAUTH_ADMIN` is set, configurable token lifetime and logged rejection categories; `workers_dev` off. The core stays pinned; `osg_supersede` is unchanged.

Still out of scope: embeddings, cross-domain traversal, remote import, registry caching, ACLs, any core change.

Release requires reviewed lockfile, Node 24 typecheck and full upstream tests, Wrangler build, fresh disposable deployment, registry and graph isolation/recovery tests, real OAuth and cross-conversation ChatGPT recall/store/supersede plus integrity verification. No deployment, formal acceptance or production readiness implied.
