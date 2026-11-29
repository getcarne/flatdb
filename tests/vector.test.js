const { test, expect } = require("std/test");
const { vector } = require("../index.js");

test("vector insert/get/nearest/delete", async () => {
  const db = vector.open(":memory:");
  await db.createCollection("emb", 3);
  await db.insert("emb", "doc-1", [0.1, 0.2, 0.3], "tenant-7");
  await db.insert("emb", "doc-2", [0.9, 0.8, 0.7], "tenant-7");
  expect((await db.get("emb", "doc-1")).length).toBe(3);
  const hits = await db.nearest("emb", [0.11, 0.19, 0.31], 1);
  expect(hits.length).toBe(1);
  expect(hits[0].pk).toBe("doc-1");
  expect(hits[0].score).toBeGreaterThan(0.99);
  const scoped = await db.nearest("emb", [0.11, 0.19, 0.31], 2, {
    partition: "tenant-7",
  });
  expect(scoped.length).toBe(2);
  expect(await db.delete("emb", "doc-2")).toBe(true);
  expect(await db.get("emb", "doc-2")).toBeNull();
  await db.close();
});

test("vector sync twins match async", () => {
  const db = vector.open(":memory:");
  db.createCollectionSync("emb", 3);
  db.insertSync("emb", "doc-1", [0.1, 0.2, 0.3], "tenant-7");
  expect(db.getSync("emb", "doc-1").length).toBe(3);
  const hits = db.nearestSync("emb", [0.11, 0.19, 0.31], 1);
  expect(hits.length).toBe(1);
  expect(hits[0].pk).toBe("doc-1");
  expect(db.deleteSync("emb", "doc-1")).toBe(true);
  expect(db.getSync("emb", "doc-1")).toBeNull();
  db.checkpointSync();
  db.closeSync();
});
