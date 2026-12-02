# Frozen experimental scope: OSG Cloud v0.1.5

Retain the v0.1.1 corrective scope and the named-domain isolation authorized by the owner. Add only dynamic creation/discovery and bounded multi-domain recall. Based on Multi `d4ba8db2150afdb4b11382c9862e0a59305b374d`. Single owner; existing GraphPort, upstream core, SQLite adapter, canonical hashes, episodic model, original seven MCP tools, stateless handler and REST preserved. New `osg_domains` (read) and `osg_create_domain` (admin); recall takes `domains` array or `"*"`, writes exactly one `domain`. Registry is a separate SQLite DO class, not a new service. No legacy routes, default graph, migration or old code copies. New domain names/descriptions are immutable. Limit 32 reservations, fanout 4, shared recall deadline 15 seconds, registry lookup deadline 5 seconds. Graph limits are 20,000 rows and 12 MiB (raised from 10,000 rows and 6 MiB in v0.1.5).

All retrieved items retain group domain and revision; local ranking, global estimated item budget, explicit failures. Independent revisions are not a global atomic snapshot. No cross-domain traversal, global HEAD, replication, cross-domain writes, domain-specific ACLs, embeddings, materialized indexes, additional infrastructure, simulation streaming or blockchain integration. Snapshot import remains disabled. Non-sensitive technical hypotheses only; per-write human consent remains client policy, not independently attested server authorization.

v0.1.4 corrections retained: full per-domain candidate budget and shared final packing; one verified, revision-pinned row snapshot per domain recall; registry readiness gate for every ordinary graph operation.

v0.1.5 owner-authorized corrections, from the v0.1.4 review. These replace the earlier "no cache, no materialized state, 10,000 rows/6 MiB" constraints and nothing else:

1. Install: `@cloudflare/workers-types` moves to major 5 (the 4.x range could never resolve); `TextDecoder` option typed; a reviewed `package-lock.json` is supplied.
2. Credential refusal (`src/secrets.ts`): beyond upstream `redact`, refuse Base58Check private keys (WIF of any network, BIP32 `xprv`), `nsec`/`ncryptsec`, runs of 12 or more BIP39 words, 64-hex keys named as keys, keyword-adjacent high-entropy tokens and a few vendor key formats, after removing invisible and control characters. One new dependency, `@scure/bip39` (wordlist only). Core `redact` is unchanged.
3. Per-request cost: each graph Durable Object verifies its graph once, keeps the verified rows in instance memory (`src/verified-store.ts`) and appends to them on each successful publish. Nothing is persisted or shared. A failed publish, any error or eviction drops the cache; `verify` and `export` always re-read and re-verify SQLite. Between a cold load and eviction, storage is trusted not to change behind the Durable Object.
4. Capacity: 20,000 rows and 12 MiB per graph (about 2,780 typical memories). No stored schema change.
5. Topics: a topic is a series of shard nodes `memory:concept:<topic>`, `memory:concept:<topic>~2`, ... of at most 50 `about` edges each, because the unchanged core does not expand from nodes with more than 60 neighbours. Existing first-shard IDs are unchanged.

Still out of scope: embeddings, cross-domain traversal, remote import, registry caching, ACLs, any core change.

Release requires reviewed lockfile, Node 24 typecheck and full upstream tests, Wrangler build, fresh disposable deployment, registry and graph isolation/recovery tests, real OAuth and cross-conversation ChatGPT recall/store/supersede plus integrity verification. No deployment, formal acceptance or production readiness implied.
