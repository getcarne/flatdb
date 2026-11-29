const { test, expect } = require("std/test");
const flatdb = require("../lib/index.js");

test("exposes one namespace per store", () => {
  expect(typeof flatdb.kv.open).toBe("function");
  expect(typeof flatdb.rdbms.open).toBe("function");
  expect(typeof flatdb.docs.open).toBe("function");
  expect(typeof flatdb.vector.open).toBe("function");
  expect(typeof flatdb.columnar.open).toBe("function");
  expect(typeof flatdb.graph.open).toBe("function");
  expect(flatdb.version).toBe("0.1.0");
});
