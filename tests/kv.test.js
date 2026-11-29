const { test, expect } = require("std/test");
const { kv } = require("../lib/index.js");

test("kv round-trips strings in memory", () => {
  const store = kv.open(":memory:");
  store.put("greeting", "hello");
  expect(store.get("greeting")).toBe("hello");
  expect(store.has("greeting")).toBe(true);
  expect(store.size).toBe(1);
  expect(store.delete("greeting")).toBe(true);
  expect(store.get("greeting")).toBeNull();
  expect(store.has("greeting")).toBe(false);
  store.close();
});

test("kv rejects wrong shapes with TypeError", () => {
  const store = kv.open(":memory:");
  expect(() => store.put("k", 42)).toThrow(TypeError);
  store.close();
});
