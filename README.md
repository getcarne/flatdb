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
store.put("greeting", "hello");
store.get("greeting"); // "hello"
```

Every `open()` returns a store instance. `":memory:"` (or `""`) opens
an in-memory store; anything else is a directory for disk + WAL files.
Missing keys/rows return `null`. Wrong shapes throw `TypeError`.

## kv — key/value strings

```js
const { kv } = require("pkg/flatdb");
const store = kv.open(":memory:"); // or kv.open("./data", { wal: true })
store.put("greeting", "hello");
store.get("greeting"); // "hello"
store.has("greeting"); // true
store.size;            // 1
store.delete("greeting");
store.checkpoint();
store.close();
```

## docs — JSON documents

```js
const { docs } = require("pkg/flatdb");
const store = docs.open("./data", { name: "documents" });
store.insert("k1", { name: "Alice", age: 30 }); // fails on duplicates
store.upsert("k1", { name: "Alice", age: 31 });
store.get("k1"); // { name: "Alice", age: 31 }
store.has("k1");
store.delete("k1");
store.checkpoint();
store.close();
```

## rdbms — typed tables

Column types: `int`, `float`, `bool`, `text` (`string` alias), `json`.
Tables default to a serial (auto-increment integer) primary key;
pass `pkMode: "manual"` for application-assigned keys of any type.

```js
const { rdbms } = require("pkg/flatdb");
const db = rdbms.open(":memory:");
db.createTable({
  name: "users", primaryKey: "id",
  columns: [
    { name: "id", type: "int" },
    { name: "name", type: "text" },
    { name: "age", type: "int", nullable: true },
  ],
});
const pk = db.insert("users", { name: "Alice", age: 30 }); // -> "1"
db.insert("users", { name: "Bob" }, "42");                 // explicit pk
db.get("users", pk);      // { name: "Alice", age: 30, id: 1 }
db.delete("users", pk);
db.checkpoint();
db.close();
```

## vector — embeddings + nearest neighbor

Metrics: `cosine` (default), `dot`, `l2`. Named partitions scope a
search to a locality subset.

```js
const { vector } = require("pkg/flatdb");
const db = vector.open(":memory:");
db.createCollection("emb", 3);
db.insert("emb", "doc-1", [0.1, 0.2, 0.3], "tenant-7");
db.get("emb", "doc-1"); // [0.1, 0.2, 0.3]
db.nearest("emb", [0.11, 0.19, 0.31], 2); // [{ pk, score }]
db.nearest("emb", [0.11, 0.19, 0.31], 2, { partition: "tenant-7" });
db.nearest("emb", [0.11, 0.19, 0.31], 2, { metric: "l2" });
db.delete("emb", "doc-1");
db.checkpoint();
db.close();
```

## columnar — analytics tables

Column types: `int64`, `float64`, `bool`, `string`, `json`. Filters:
`eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`. Aggregates: `count`,
`sum`, `min`, `max`, `avg`.

```js
const { columnar } = require("pkg/flatdb");
const db = columnar.open("./data");
db.createTable({
  name: "events", primaryKey: "id",
  columns: [
    { name: "id", type: "int64" },
    { name: "user", type: "string" },
    { name: "amount", type: "float64" },
  ],
});
db.insertBatch("events", [
  { id: 1, user: "alice", amount: 10.5 },
  { id: 2, user: "bob", amount: 25.0 },
]);
db.scan("events", ["id", "user"],
  { filters: [{ column: "amount", op: "gt", value: 20 }], limit: 10 });
db.aggregate("events", [
  { column: "", kind: "count", alias: "cnt" },
  { column: "amount", kind: "avg", alias: "avg_amount" },
]);
db.checkpoint();
db.close();
```

## graph — nodes, relationships, traversals

```js
const { graph } = require("pkg/flatdb");
const db = graph.open("./data");
const alice = db.node(["Person"], { name: "Alice" });
const bob = db.node(["Person"], { name: "Bob" });
db.link(alice, bob, "KNOWS", { since: 2024 });
db.neighbors(alice);          // [bob]
db.outgoing(alice, "KNOWS");  // [{ id, fromId, toId, type, props }]
db.getNode(alice);            // { id, labels, props }
db.findByLabel("Person");     // [{ id, labels, props }]
db.bfs(alice, 2);             // ids reachable within 2 hops (start first)
db.close();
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
