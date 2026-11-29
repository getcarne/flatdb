const { test, expect } = require("std/test");
const os = require("std/os");
const { docs } = require("../lib/index.js");

function tmpPath(name) {
  const dir = os.tmpdir() + "/flatdb-docs-" + Date.now() + "-" + name;
  os.mkdir(dir, true);
  return dir;
}

test("docs insert/get/upsert/delete", () => {
  const store = docs.open(tmpPath("a"));
  store.insert("k1", { name: "Alice", age: 30 });
  expect(store.get("k1")).toEqual({ name: "Alice", age: 30 });
  expect(store.has("k1")).toBe(true);
  expect(() => store.insert("k1", { name: "dup" })).toThrow();
  store.upsert("k1", { name: "Alice", age: 31 });
  expect(store.get("k1").age).toBe(31);
  expect(store.delete("k1")).toBe(true);
  expect(store.get("k1")).toBeNull();
  store.checkpoint();
  store.close();
});

test("docs recover from disk", () => {
  const dir = tmpPath("b");
  const w = docs.open(dir);
  w.upsert("k1", { n: 1 });
  w.checkpoint();
  w.close();
  const r = docs.open(dir);
  expect(r.get("k1")).toEqual({ n: 1 });
  r.close();
});
