const { test, expect } = require("std/test");
const { kv } = require("../index.js");

test("kv round-trips strings in memory", async () => {
  const store = kv.open(":memory:");
  await store.put("greeting", "hello");
  expect(await store.get("greeting")).toBe("hello");
  expect(await store.has("greeting")).toBe(true);
  expect(store.size).toBe(1);
  expect(await store.delete("greeting")).toBe(true);
  expect(await store.get("greeting")).toBeNull();
  expect(await store.has("greeting")).toBe(false);
  await store.close();
});

test("kv sync twins match async", () => {
  const store = kv.open(":memory:");
  store.putSync("greeting", "hello");
  expect(store.getSync("greeting")).toBe("hello");
  expect(store.hasSync("greeting")).toBe(true);
  expect(store.size).toBe(1);
  expect(store.deleteSync("greeting")).toBe(true);
  expect(store.getSync("greeting")).toBeNull();
  expect(store.hasSync("greeting")).toBe(false);
  store.checkpointSync();
  store.closeSync();
});

test("kv rejects wrong shapes with TypeError", async () => {
  const store = kv.open(":memory:");
  let err = null;
  try {
    await store.put("k", 42);
  } catch (e) {
    err = e;
  }
  expect(err instanceof TypeError).toBe(true);
  let syncErr = null;
  try {
    store.putSync("k", 42);
  } catch (e) {
    syncErr = e;
  }
  expect(syncErr instanceof TypeError).toBe(true);
  await store.close();
});
