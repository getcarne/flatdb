/**
 * flatdb — a collection of WAL-based embedded data stores.
 *
 * Native engine (Nim + boogie) in `./native/flatdb.nim`, grouped here
 * into one namespace per store. The loader resolves `./native/flatdb`
 * to the platform prebuilt (`native/flatdb.<os>-<arch>.addon`).
 * Each `open()` returns a store instance;
 * scalar type checking lives at the native boundary (wrong types throw
 * TypeError), so this file only adapts shapes and composes behavior.
 *
 * @example
 * const { kv, rdbms } = require("pkg/flatdb");
 * const store = kv.open(":memory:");
 * store.put("greeting", "hello");
 * store.get("greeting"); // "hello"
 */
const native = require("./native/flatdb");

function optsOf(opts) {
  return opts === undefined ? undefined : opts;
}

class KvStore {
  constructor(handle) {
    this._h = handle;
  }
  put(key, value) {
    native.kvPut(this._h, key, value);
  }
  get(key) {
    return native.kvGet(this._h, key);
  }
  has(key) {
    return native.kvHas(this._h, key);
  }
  delete(key) {
    return native.kvDelete(this._h, key);
  }
  get size() {
    return native.kvLen(this._h);
  }
  checkpoint() {
    native.kvCheckpoint(this._h);
  }
  close() {
    native.kvClose(this._h);
  }
}

class DocsStore {
  constructor(handle) {
    this._h = handle;
  }
  insert(key, doc) {
    native.docsInsert(this._h, key, doc);
  }
  upsert(key, doc) {
    native.docsUpsert(this._h, key, doc);
  }
  get(key) {
    return native.docsGet(this._h, key);
  }
  has(key) {
    return native.docsHas(this._h, key);
  }
  delete(key) {
    return native.docsDelete(this._h, key);
  }
  checkpoint() {
    native.docsCheckpoint(this._h);
  }
  close() {
    native.docsClose(this._h);
  }
}

class RdbmsStore {
  constructor(handle) {
    this._h = handle;
  }
  createTable(def) {
    native.rdbmsCreateTable(this._h, def);
  }
  insert(table, row, pk) {
    if (pk === undefined) {
      return native.rdbmsInsert(this._h, table, row);
    }
    native.rdbmsInsertWithPk(this._h, table, pk, row);
  }
  get(table, pk) {
    return native.rdbmsGet(this._h, table, pk);
  }
  delete(table, pk) {
    return native.rdbmsDelete(this._h, table, pk);
  }
  checkpoint() {
    native.rdbmsCheckpoint(this._h);
  }
  close() {
    native.rdbmsClose(this._h);
  }
}

class VectorStore {
  constructor(handle) {
    this._h = handle;
  }
  createCollection(name, dimension) {
    native.vecCreateCollection(this._h, name, dimension);
  }
  insert(collection, pk, vec, partition) {
    native.vecInsert(this._h, collection, pk, vec, partition);
  }
  get(collection, pk) {
    return native.vecGet(this._h, collection, pk);
  }
  delete(collection, pk) {
    return native.vecDelete(this._h, collection, pk);
  }
  nearest(collection, query, k, opts) {
    return native.vecNearest(this._h, collection, query, k, optsOf(opts));
  }
  checkpoint() {
    native.vecCheckpoint(this._h);
  }
  close() {
    native.vecClose(this._h);
  }
}

class ColumnarStore {
  constructor(handle) {
    this._h = handle;
  }
  createTable(schema) {
    native.colCreateTable(this._h, schema);
  }
  insertBatch(table, rows) {
    native.colInsertBatch(this._h, table, rows);
  }
  scan(table, columns, opts) {
    return native.colScan(this._h, table, columns, optsOf(opts));
  }
  aggregate(table, specs, opts) {
    return native.colAggregate(this._h, table, specs, optsOf(opts));
  }
  checkpoint() {
    native.colCheckpoint(this._h);
  }
  close() {
    native.colClose(this._h);
  }
}

class GraphStore {
  constructor(handle) {
    this._h = handle;
  }
  node(labels, props) {
    return native.graphNode(this._h, labels, optsOf(props));
  }
  link(fromId, toId, relType, props) {
    return native.graphLink(this._h, fromId, toId, relType, optsOf(props));
  }
  getNode(id) {
    return native.graphGetNode(this._h, id);
  }
  neighbors(id, relType) {
    return native.graphNeighbors(this._h, id, relType);
  }
  outgoing(id, relType) {
    return native.graphOutgoing(this._h, id, relType);
  }
  findByLabel(label) {
    return native.graphFindByLabel(this._h, label);
  }
  bfs(start, maxDepth, relType) {
    return native.graphBfs(this._h, start, maxDepth, relType);
  }
  close() {
    native.graphClose(this._h);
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
