const { test, expect } = require("std/test");
const os = require("std/os");
const { columnar } = require("../index.js");

test("columnar batch insert, scan, aggregate", async () => {
  const dir = os.tmpdir() + "/flatdb-col-" + Date.now();
  os.mkdir(dir, true);
  const db = columnar.open(dir);
  await db.createTable({
    name: "events",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int64" },
      { name: "user", type: "string" },
      { name: "amount", type: "float64" },
    ],
  });
  await db.insertBatch("events", [
    { id: 1, user: "alice", amount: 10.5 },
    { id: 2, user: "bob", amount: 25.0 },
  ]);
  const rows = await db.scan("events", ["id", "user"], {
    filters: [{ column: "amount", op: "gt", value: 20 }],
  });
  expect(rows).toEqual([{ id: 2, user: "bob" }]);
  const agg = await db.aggregate("events", [
    { column: "", kind: "count", alias: "cnt" },
    { column: "amount", kind: "avg", alias: "avg_amount" },
  ]);
  expect(agg.cnt).toBe(2);
  expect(agg.avg_amount).toBeCloseTo(17.75, 10);
  await db.checkpoint();
  await db.close();
});

test("columnar sync twins match async", () => {
  const dir = os.tmpdir() + "/flatdb-col-sync-" + Date.now();
  os.mkdir(dir, true);
  const db = columnar.open(dir);
  db.createTableSync({
    name: "events",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int64" },
      { name: "user", type: "string" },
    ],
  });
  db.insertBatchSync("events", [{ id: 1, user: "alice" }]);
  expect(db.scanSync("events", ["id", "user"])).toEqual([
    { id: 1, user: "alice" },
  ]);
  const agg = db.aggregateSync("events", [
    { column: "", kind: "count", alias: "cnt" },
  ]);
  expect(agg.cnt).toBe(1);
  db.checkpointSync();
  db.closeSync();
});
