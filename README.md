<p align="center">
  <img src="https://github.com/getcarne/carne/blob/main/.github/carne_logo.png" alt="Carne Logo" width="140px" height="140px"><br>
  <strong>flatdb</strong>, a collection of WAL-based embedded data stores for <a href="https://github.com/getcarne/carne">Carne</a><br>
  Key/value, documents, tables, vectors, columns and graphs in one native addon.
</p>

<p align="center">
  <a href="https://getcarne.github.io/flatdb/">API reference</a><br>
  <img src="https://github.com/getcarne/flatdb/workflows/test/badge.svg" alt="Github Actions">
</p>

## Install

```bash
carne pkg install flatdb
```

Or link a checkout while developing:

```bash
carne pkg develop /path/to/flatdb
```

## Usage

```js
const { kv, rdbms } = require("pkg/flatdb");

const store = kv.open(":memory:");
await store.put("greeting", "hello");
await store.get("greeting"); // "hello"
```

Every data operation is async by default; the `Sync`-suffixed twin
runs inline (`store.putSync("k", "v")`). `open()` and the `size`
getter are sync-only. Every `open()` returns a store instance.
`":memory:"` (or `""`) opens an in-memory store; anything else is a
directory for disk + WAL files. `":memory:"` (or `""`) opens
an in-memory store; anything else is a directory for disk + WAL files.
Missing keys/rows return `null`. Wrong shapes throw `TypeError`.

## kv — key/value strings

```js
const { kv } = require("pkg/flatdb");
const store = kv.open(":memory:"); // or kv.open("./data", { wal: true })
await store.put("greeting", "hello");
await store.get("greeting"); // "hello"
await store.has("greeting"); // true
store.size; // 1 (sync-only getter)
await store.delete("greeting");
await store.checkpoint();
await store.close();
```

## docs — JSON documents

```js
const { docs } = require("pkg/flatdb");
const store = docs.open("./data", { name: "documents" });
await store.insert("k1", { name: "Alice", age: 30 }); // fails on duplicates
await store.upsert("k1", { name: "Alice", age: 31 });
await store.get("k1"); // { name: "Alice", age: 31 }
await store.has("k1");
await store.delete("k1");
await store.checkpoint();
await store.close();
```

## rdbms — typed tables

Column types: `int`, `float`, `bool`, `text` (`string` alias), `json`.
Tables default to a serial (auto-increment integer) primary key;
pass `pkMode: "manual"` for application-assigned keys of any type.

```js
const { rdbms } = require("pkg/flatdb");
const db = rdbms.open(":memory:");
await db.createTable({
  name: "users", primaryKey: "id",
  columns: [
    { name: "id", type: "int" },
    { name: "name", type: "text" },
    { name: "age", type: "int", nullable: true },
  ],
});
const pk = await db.insert("users", { name: "Alice", age: 30 }); // -> "1"
await db.insert("users", { name: "Bob" }, "42");                 // explicit pk
await db.get("users", pk);      // { name: "Alice", age: 30, id: 1 }
await db.delete("users", pk);
await db.checkpoint();
await db.close();
```

## vector — embeddings + nearest neighbor

Metrics: `cosine` (default), `dot`, `l2`. Named partitions scope a
search to a locality subset.

```js
const { vector } = require("pkg/flatdb");
const db = vector.open(":memory:");
await db.createCollection("emb", 3);
await db.insert("emb", "doc-1", [0.1, 0.2, 0.3], "tenant-7");
await db.get("emb", "doc-1"); // [0.1, 0.2, 0.3]
await db.nearest("emb", [0.11, 0.19, 0.31], 2); // [{ pk, score }]
await db.nearest("emb", [0.11, 0.19, 0.31], 2, { partition: "tenant-7" });
await db.nearest("emb", [0.11, 0.19, 0.31], 2, { metric: "l2" });
await db.delete("emb", "doc-1");
await db.checkpoint();
await db.close();
```

## columnar — analytics tables

Column types: `int64`, `float64`, `bool`, `string`, `json`. Filters:
`eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`. Aggregates: `count`,
`sum`, `min`, `max`, `avg`.

```js
const { columnar } = require("pkg/flatdb");
const db = columnar.open("./data");
await db.createTable({
  name: "events", primaryKey: "id",
  columns: [
    { name: "id", type: "int64" },
    { name: "user", type: "string" },
    { name: "amount", type: "float64" },
  ],
});
await db.insertBatch("events", [
  { id: 1, user: "alice", amount: 10.5 },
  { id: 2, user: "bob", amount: 25.0 },
]);
await db.scan("events", ["id", "user"],
  { filters: [{ column: "amount", op: "gt", value: 20 }], limit: 10 });
await db.aggregate("events", [
  { column: "", kind: "count", alias: "cnt" },
  { column: "amount", kind: "avg", alias: "avg_amount" },
]);
await db.checkpoint();
await db.close();
```

## graph — nodes, relationships, traversals

```js
const { graph } = require("pkg/flatdb");
const db = graph.open("./data");
const alice = await db.node(["Person"], { name: "Alice" });
const bob = await db.node(["Person"], { name: "Bob" });
await db.link(alice, bob, "KNOWS", { since: 2024 });
await db.neighbors(alice);          // [bob]
await db.outgoing(alice, "KNOWS");  // [{ id, fromId, toId, type, props }]
await db.getNode(alice);            // { id, labels, props }
await db.findByLabel("Person");     // [{ id, labels, props }]
await db.bfs(alice, 2);             // ids reachable within 2 hops (start first)
await db.close();
```

## Examples

One runnable script per store in [`examples/`](examples/) — each is
commented and runs with `carne run`:

```bash
carne run examples/kv.js
carne run examples/docs.js
carne run examples/rdbms.js
carne run examples/vector.js
carne run examples/columnar.js
carne run examples/graph.js
```

## Tests

Rebuild the addon first (needs Nim + [boogie](https://github.com/openpeeps/boogie)), then run the suite:

```bash
sh native/build.sh
carne test
```

## Notes

- Calls are synchronous (boogie is sync); the addon serializes them
  on one lock, so concurrent http workers stay safe.
- `boogie` is LGPL-3.0-or-later: the compiled `.addon` links it in.
  Keep the source offer / license note in mind when distributing
  binaries.

## License

MIT.
