const { test, expect } = require("std/test");
const os = require("std/os");
const { docs } = require("../index.js");

function tmpPath(name) {
  const dir = os.tmpdir() + "/flatdb-docs-" + Date.now() + "-" + name;
  os.mkdir(dir, true);
  return dir;
}

test("docs insert/get/upsert/delete", async () => {
  const store = docs.open(tmpPath("a"));
  await store.insert("k1", { name: "Alice", age: 30 });
  expect(await store.get("k1")).toEqual({ name: "Alice", age: 30 });
  expect(await store.has("k1")).toBe(true);
  let dup = null;
  try {
    await store.insert("k1", { name: "dup" });
  } catch (e) {
    dup = e;
  }
  expect(dup !== null).toBe(true);
  await store.upsert("k1", { name: "Alice", age: 31 });
  expect((await store.get("k1")).age).toBe(31);
  expect(await store.delete("k1")).toBe(true);
  expect(await store.get("k1")).toBeNull();
  await store.checkpoint();
  await store.close();
});

test("docs sync twins match async", () => {
  const store = docs.open(tmpPath("c"));
  store.insertSync("k1", { name: "Alice", age: 30 });
  expect(store.getSync("k1")).toEqual({ name: "Alice", age: 30 });
  expect(store.hasSync("k1")).toBe(true);
  store.upsertSync("k1", { name: "Alice", age: 31 });
  expect(store.getSync("k1").age).toBe(31);
  expect(store.deleteSync("k1")).toBe(true);
  expect(store.getSync("k1")).toBeNull();
  store.checkpointSync();
  store.closeSync();
});

test("docs recover from disk", async () => {
  const dir = tmpPath("b");
  const w = docs.open(dir);
  await w.upsert("k1", { n: 1 });
  await w.checkpoint();
  await w.close();
  const r = docs.open(dir);
  expect(await r.get("k1")).toEqual({ n: 1 });
  await r.close();
});
