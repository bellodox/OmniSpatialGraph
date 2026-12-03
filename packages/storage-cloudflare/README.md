# @osg/storage-cloudflare

Experimental v0.1.10 implementation of the OmniSpatialGraph `GraphPort` contract for SQLite-backed Cloudflare Durable Objects. The package is private, is not an npm workspace on the `cloud` branch and is not published. The Worker imports its source by relative path (`src/*.ts` imports `../packages/storage-cloudflare/src/index.ts`).

## Use in a Durable Object

```ts
import { SQLiteGraphPort, cloudflareSqlDriver } from '../packages/storage-cloudflare/src/index.ts';

const driver = cloudflareSqlDriver(ctx.storage);
const created = new SQLiteGraphPort(driver, true);   // explicit provisioning only
const existing = new SQLiteGraphPort(driver, false); // ordinary access; the default
```

`create` defaults to `false`: opening a graph that does not exist fails with `NOT_INITIALIZED` and never creates one implicitly.

After `npm run build:legacy`, the private root package also exports `osg-cloud/storage-cloudflare`. Nonempty custom kind strings use parameterized SQL lookups. Generic property objects are supported; technical-memory episodes and concept nodes retain string-array tag validation.

The package exports the adapter, the driver factory, structural driver interfaces, the row validator `checkedRow`, the ROOT row helper, the capacity constants (20,000 rows, 12 MiB) and `CloudflareStorageError`. It imports only the canonical `GraphPort` and `GraphRow` types from `packages/contracts` (type-only). It has no dependency on the MCP application, HTTP, OAuth, the domain registry, the Cloudflare SDK, the Node filesystem, LanceDB or Arrow.

One instance uses one SQLite database. The application owns Durable Object naming and isolation, serialization of multi-await operations, authorization and core verification. `publish` is one synchronous SQLite transaction: check the expected HEAD, insert immutable rows, update HEAD and metadata. A stale HEAD returns `false`; failures roll back. Row validation is structural, not cryptographic graph verification. `importEmpty` is an offline compatibility primitive; verify semantics before calling it and never expose it remotely.

Storage errors carry `code` and `kind` (`invalid`, `limit`, `conflict`, `unavailable`) without HTTP status codes. The Worker maps them to 400, 413, 409 and 503 in `src/errors.ts`.

Tests live in the repository `tests/` directory (`storage.test.mjs`, `read-snapshot.test.mjs`, `hardening.test.ts`) and use Node's SQLite engine. They do not execute workerd.

Apache-2.0; see the repository LICENSE and NOTICE.
