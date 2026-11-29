const { test, expect } = require("std/test");
const os = require("std/os");
const { columnar } = require("../lib/index.js");

test("columnar batch insert, scan, aggregate", () => {
  const dir = os.tmpdir() + "/flatdb-col-" + Date.now();
  os.mkdir(dir, true);
  const db = columnar.open(dir);
  db.createTable({
    name: "events",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int64" },
      { name: "user", type: "string" },
      { name: "amount", type: "float64" },
    ],
  });
  db.insertBatch("events", [
    { id: 1, user: "alice", amount: 10.5 },
    { id: 2, user: "bob", amount: 25.0 },
  ]);
  const rows = db.scan("events", ["id", "user"], {
    filters: [{ column: "amount", op: "gt", value: 20 }],
  });
  expect(rows).toEqual([{ id: 2, user: "bob" }]);
  const agg = db.aggregate("events", [
    { column: "", kind: "count", alias: "cnt" },
    { column: "amount", kind: "avg", alias: "avg_amount" },
  ]);
  expect(agg.cnt).toBe(2);
  expect(agg.avg_amount).toBeCloseTo(17.75, 10);
  db.checkpoint();
  db.close();
});
