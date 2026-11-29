const { test, expect } = require("std/test");
const { rdbms } = require("../lib/index.js");

test("rdbms typed rows with serial pk", () => {
  const db = rdbms.open(":memory:");
  db.createTable({
    name: "users",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int" },
      { name: "name", type: "text" },
      { name: "age", type: "int", nullable: true },
    ],
  });
  const pk = db.insert("users", { name: "Alice", age: 30 });
  expect(typeof pk).toBe("string");
  expect(db.get("users", pk)).toEqual({ name: "Alice", age: 30, id: 1 });
  expect(db.delete("users", pk)).toBe(true);
  expect(db.get("users", pk)).toBeNull();
  db.close();
});

test("rdbms explicit pk and json columns", () => {
  const db = rdbms.open(":memory:");
  db.createTable({
    name: "flags",
    primaryKey: "key",
    pkMode: "manual",
    columns: [
      { name: "key", type: "text" },
      { name: "meta", type: "json", nullable: true },
    ],
  });
  db.insert("flags", { meta: { on: true } }, "k1");
  expect(db.get("flags", "k1").meta).toEqual({ on: true });
  db.close();
});
