# Operator backup and recovery — v0.1.11

This experiment is append-only. A verified export is not a tested remote restore. No public import, reset, deletion, rename or automatic recreation of an existing graph is enabled. Do not repair a damaged graph in place by editing canonical rows.

## Back up

1. Pause writers when a coordinated backup is needed. List the registry with the authorized operator CLI `domains` operation and retain domain names, descriptions and readiness status in a private manifest. Note the backup time. A set of independent exports is not a globally atomic snapshot.
2. For each ready name, set `OSG_CLOUD_DOMAIN` explicitly and execute `node client/osg-cloud.mjs verify` followed by `node client/osg-cloud.mjs export > /private/domain.snapshot.json`. Use a new private destination per export. Check command exit codes, domain identity, snapshot format, HEAD and agreement with verify when writers are paused. The CLI uses the REST operator secret in the environment. Never include it in the manifest.
3. Record SHA-256 digests of the exported files in the manifest and store the files encrypted under operator control, outside Git. Keep more than one recovery point. Do not confuse these file digests with signed provenance or proof that statements in the graph are true.

## Restore and investigate

- If a ready domain is missing or fails verification, stop writes and preserve its storage and exports. Do not reset ROOT or create an empty replacement under the old identity. A failed initialization reservation also consumes the registration limit; retry only the same name and description. There is no cancellation or deletion endpoint.
- Cloudflare SQLite Durable Objects support per-object point-in-time recovery: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ . Review the current provider procedure and availability before restoring. Recover only with explicit operator authorization. Recovery of the registry and each graph is independent; a restore restarts the object and invalidates instance memory. Record actual selected recovery points, verify the registry and every ready graph, compare HEADs to the backup manifest and test historical/current recall before re-enabling writes.
- The offline regression `tests/upgrade-regression.test.ts` exercises canonical verification followed by `SQLiteGraphPort.importEmpty()` against a fresh disposable SQLite graph, exact row/HEAD comparison, historical recall parity, corrupt-export rejection before import and refusal to overwrite populated storage. This is not a deployed import mechanism. Native LanceDB round-trip and remote PITR remain unexecuted acceptance gates here.
- At 20,000 rows/12 MiB, plan a new explicitly named domain before reaching capacity. Record the relationship between old and new names in operator documentation and query both when relevant. Do not silently roll over or merge histories. If all 32 registry slots are consumed, stop and decide on an operator migration or a separate disposable deployment; there is no automatic garbage collection.

## Integrity policy

Warm reads use immutable instance-cached rows under the exclusive-writer assumption. Every publication freshly verifies durable SQLite history before CAS, and idempotent write acknowledgements reverify. Explicit verify/export always reload. This protects against detected same-HEAD corruption before publication, not a concurrent out-of-band modification between verification and CAS. Do not edit SQLite out of band. Hashes cover canonical fields, not every metadata field (e.g. commit `committed_at`), human identity or truth. Recovery, actual runtime performance and the use of important knowledge require real deployment acceptance.
