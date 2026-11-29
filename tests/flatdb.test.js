const { test, expect } = require("std/test");
const flatdb = require("../index.js");

test("exposes one namespace per store", () => {
  expect(typeof flatdb.kv.open).toBe("function");
  expect(typeof flatdb.rdbms.open).toBe("function");
  expect(typeof flatdb.docs.open).toBe("function");
  expect(typeof flatdb.vector.open).toBe("function");
  expect(typeof flatdb.columnar.open).toBe("function");
  expect(typeof flatdb.graph.open).toBe("function");
  expect(flatdb.version).toBe("0.1.0");
});

test("every data op has async + Sync twins", () => {
  const cases = [
    [flatdb.kv.open(":memory:"), ["put", "get", "has", "delete", "checkpoint", "close"]],
    [flatdb.rdbms.open(":memory:"), ["createTable", "insert", "get", "delete", "checkpoint", "close"]],
    [flatdb.vector.open(":memory:"), ["createCollection", "insert", "get", "delete", "nearest", "checkpoint", "close"]],
  ];
  for (const [store, methods] of cases) {
    for (const m of methods) {
      expect(typeof store[m]).toBe("function");
      expect(typeof store[m + "Sync"]).toBe("function");
    }
    store.closeSync();
  }
  const kvStore = flatdb.kv.open(":memory:");
  expect(typeof kvStore.size).toBe("number");
  kvStore.closeSync();
});
