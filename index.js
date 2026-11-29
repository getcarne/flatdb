/**
 * flatdb — a collection of WAL-based embedded data stores.
 *
 * Native engine (Nim + boogie) in `./native/flatdb.nim`, grouped here
 * into one namespace per store. The loader resolves `./native/flatdb`
 * to the platform prebuilt (`native/flatdb.<os>-<arch>.addon`).
 * Each `open()` returns a store instance (sync);
 * scalar type checking lives at the native boundary (wrong types throw
 * TypeError), so this file only adapts shapes and composes behavior.
 *
 * Every data operation comes in two flavors: the plain method is async
 * (a rejected promise on bad shapes) and the `Sync`-suffixed twin runs
 * inline (throws). `open()` and the `size` getter are sync-only.
 *
 * @example
 * const { kv } = require("pkg/flatdb");
 * const store = kv.open(":memory:");
 * await store.put("greeting", "hello");
 * await store.get("greeting"); // "hello"
 * store.putSync("bye", "ciao"); // inline twin
 */
const native = require("./native/flatdb");

function optsOf(opts) {
  return opts === undefined ? undefined : opts;
}

class KvStore {
  constructor(handle) {
    this._h = handle;
  }
  async put(key, value) {
    return native.kvPut(this._h, key, value);
  }
  putSync(key, value) {
    return native.kvPut(this._h, key, value);
  }
  async get(key) {
    return native.kvGet(this._h, key);
  }
  getSync(key) {
    return native.kvGet(this._h, key);
  }
  async has(key) {
    return native.kvHas(this._h, key);
  }
  hasSync(key) {
    return native.kvHas(this._h, key);
  }
  async delete(key) {
    return native.kvDelete(this._h, key);
  }
  deleteSync(key) {
    return native.kvDelete(this._h, key);
  }
  get size() {
    return native.kvLen(this._h);
  }
  async checkpoint() {
    return native.kvCheckpoint(this._h);
  }
  checkpointSync() {
    return native.kvCheckpoint(this._h);
  }
  async close() {
    return native.kvClose(this._h);
  }
  closeSync() {
    return native.kvClose(this._h);
  }
}

class DocsStore {
  constructor(handle) {
    this._h = handle;
  }
  async insert(key, doc) {
    return native.docsInsert(this._h, key, doc);
  }
  insertSync(key, doc) {
    return native.docsInsert(this._h, key, doc);
  }
  async upsert(key, doc) {
    return native.docsUpsert(this._h, key, doc);
  }
  upsertSync(key, doc) {
    return native.docsUpsert(this._h, key, doc);
  }
  async get(key) {
    return native.docsGet(this._h, key);
  }
  getSync(key) {
    return native.docsGet(this._h, key);
  }
  async has(key) {
    return native.docsHas(this._h, key);
  }
  hasSync(key) {
    return native.docsHas(this._h, key);
  }
  async delete(key) {
    return native.docsDelete(this._h, key);
  }
  deleteSync(key) {
    return native.docsDelete(this._h, key);
  }
  async checkpoint() {
    return native.docsCheckpoint(this._h);
  }
  checkpointSync() {
    return native.docsCheckpoint(this._h);
  }
  async close() {
    return native.docsClose(this._h);
  }
  closeSync() {
    return native.docsClose(this._h);
  }
}

class RdbmsStore {
  constructor(handle) {
    this._h = handle;
  }
  async createTable(def) {
    return native.rdbmsCreateTable(this._h, def);
  }
  createTableSync(def) {
    return native.rdbmsCreateTable(this._h, def);
  }
  async insert(table, row, pk) {
    if (pk === undefined) {
      return native.rdbmsInsert(this._h, table, row);
    }
    return native.rdbmsInsertWithPk(this._h, table, pk, row);
  }
  insertSync(table, row, pk) {
    if (pk === undefined) {
      return native.rdbmsInsert(this._h, table, row);
    }
    return native.rdbmsInsertWithPk(this._h, table, pk, row);
  }
  async get(table, pk) {
    return native.rdbmsGet(this._h, table, pk);
  }
  getSync(table, pk) {
    return native.rdbmsGet(this._h, table, pk);
  }
  async delete(table, pk) {
    return native.rdbmsDelete(this._h, table, pk);
  }
  deleteSync(table, pk) {
    return native.rdbmsDelete(this._h, table, pk);
  }
  async checkpoint() {
    return native.rdbmsCheckpoint(this._h);
  }
  checkpointSync() {
    return native.rdbmsCheckpoint(this._h);
  }
  async close() {
    return native.rdbmsClose(this._h);
  }
  closeSync() {
    return native.rdbmsClose(this._h);
  }
}

class VectorStore {
  constructor(handle) {
    this._h = handle;
  }
  async createCollection(name, dimension) {
    return native.vecCreateCollection(this._h, name, dimension);
  }
  createCollectionSync(name, dimension) {
    return native.vecCreateCollection(this._h, name, dimension);
  }
  async insert(collection, pk, vec, partition) {
    return native.vecInsert(this._h, collection, pk, vec, partition);
  }
  insertSync(collection, pk, vec, partition) {
    return native.vecInsert(this._h, collection, pk, vec, partition);
  }
  async get(collection, pk) {
    return native.vecGet(this._h, collection, pk);
  }
  getSync(collection, pk) {
    return native.vecGet(this._h, collection, pk);
  }
  async delete(collection, pk) {
    return native.vecDelete(this._h, collection, pk);
  }
  deleteSync(collection, pk) {
    return native.vecDelete(this._h, collection, pk);
  }
  async nearest(collection, query, k, opts) {
    return native.vecNearest(this._h, collection, query, k, optsOf(opts));
  }
  nearestSync(collection, query, k, opts) {
    return native.vecNearest(this._h, collection, query, k, optsOf(opts));
  }
  async checkpoint() {
    return native.vecCheckpoint(this._h);
  }
  checkpointSync() {
    return native.vecCheckpoint(this._h);
  }
  async close() {
    return native.vecClose(this._h);
  }
  closeSync() {
    return native.vecClose(this._h);
  }
}

class ColumnarStore {
  constructor(handle) {
    this._h = handle;
  }
  async createTable(schema) {
    return native.colCreateTable(this._h, schema);
  }
  createTableSync(schema) {
    return native.colCreateTable(this._h, schema);
  }
  async insertBatch(table, rows) {
    return native.colInsertBatch(this._h, table, rows);
  }
  insertBatchSync(table, rows) {
    return native.colInsertBatch(this._h, table, rows);
  }
  async scan(table, columns, opts) {
    return native.colScan(this._h, table, columns, optsOf(opts));
  }
  scanSync(table, columns, opts) {
    return native.colScan(this._h, table, columns, optsOf(opts));
  }
  async aggregate(table, specs, opts) {
    return native.colAggregate(this._h, table, specs, optsOf(opts));
  }
  aggregateSync(table, specs, opts) {
    return native.colAggregate(this._h, table, specs, optsOf(opts));
  }
  async checkpoint() {
    return native.colCheckpoint(this._h);
  }
  checkpointSync() {
    return native.colCheckpoint(this._h);
  }
  async close() {
    return native.colClose(this._h);
  }
  closeSync() {
    return native.colClose(this._h);
  }
}

class GraphStore {
  constructor(handle) {
    this._h = handle;
  }
  async node(labels, props) {
    return native.graphNode(this._h, labels, optsOf(props));
  }
  nodeSync(labels, props) {
    return native.graphNode(this._h, labels, optsOf(props));
  }
  async link(fromId, toId, relType, props) {
    return native.graphLink(this._h, fromId, toId, relType, props);
  }
  linkSync(fromId, toId, relType, props) {
    return native.graphLink(this._h, fromId, toId, relType, props);
  }
  async getNode(id) {
    return native.graphGetNode(this._h, id);
  }
  getNodeSync(id) {
    return native.graphGetNode(this._h, id);
  }
  async neighbors(id, relType) {
    return native.graphNeighbors(this._h, id, relType);
  }
  neighborsSync(id, relType) {
    return native.graphNeighbors(this._h, id, relType);
  }
  async outgoing(id, relType) {
    return native.graphOutgoing(this._h, id, relType);
  }
  outgoingSync(id, relType) {
    return native.graphOutgoing(this._h, id, relType);
  }
  async findByLabel(label) {
    return native.graphFindByLabel(this._h, label);
  }
  findByLabelSync(label) {
    return native.graphFindByLabel(this._h, label);
  }
  async bfs(start, maxDepth, relType) {
    return native.graphBfs(this._h, start, maxDepth, relType);
  }
  bfsSync(start, maxDepth, relType) {
    return native.graphBfs(this._h, start, maxDepth, relType);
  }
  async close() {
    return native.graphClose(this._h);
  }
  closeSync() {
    return native.graphClose(this._h);
  }
}

const kv = {
  open(path = ":memory:", opts) {
    return new KvStore(native.kvOpen(path, optsOf(opts)));
  },
};

const docs = {
  open(path, opts) {
    return new DocsStore(native.docsOpen(path, optsOf(opts)));
  },
};

const rdbms = {
  open(path = ":memory:", opts) {
    return new RdbmsStore(native.rdbmsOpen(path, optsOf(opts)));
  },
};

const vector = {
  open(path = ":memory:", opts) {
    return new VectorStore(native.vecOpen(path, optsOf(opts)));
  },
};

const columnar = {
  open(path) {
    return new ColumnarStore(native.colOpen(path));
  },
};

const graph = {
  open(path) {
    return new GraphStore(native.graphOpen(path));
  },
};

module.exports = { kv, rdbms, docs, vector, columnar, graph };
module.exports.version = native.version;
