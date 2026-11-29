const { test, expect } = require("std/test");
const { vector } = require("../lib/index.js");

test("vector insert/get/nearest/delete", () => {
  const db = vector.open(":memory:");
  db.createCollection("emb", 3);
  db.insert("emb", "doc-1", [0.1, 0.2, 0.3], "tenant-7");
  db.insert("emb", "doc-2", [0.9, 0.8, 0.7], "tenant-7");
  expect(db.get("emb", "doc-1").length).toBe(3);
  const hits = db.nearest("emb", [0.11, 0.19, 0.31], 1);
  expect(hits.length).toBe(1);
  expect(hits[0].pk).toBe("doc-1");
  expect(hits[0].score).toBeGreaterThan(0.99);
  const scoped = db.nearest("emb", [0.11, 0.19, 0.31], 2, {
    partition: "tenant-7",
  });
  expect(scoped.length).toBe(2);
  expect(db.delete("emb", "doc-2")).toBe(true);
  expect(db.get("emb", "doc-2")).toBeNull();
  db.close();
});
