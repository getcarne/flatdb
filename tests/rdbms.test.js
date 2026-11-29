const { test, expect } = require("std/test");
const { rdbms } = require("../index.js");

test("rdbms typed rows with serial pk", async () => {
  const db = rdbms.open(":memory:");
  await db.createTable({
    name: "users",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int" },
      { name: "name", type: "text" },
      { name: "age", type: "int", nullable: true },
    ],
  });
  const pk = await db.insert("users", { name: "Alice", age: 30 });
  expect(typeof pk).toBe("string");
  expect(await db.get("users", pk)).toEqual({ name: "Alice", age: 30, id: 1 });
  expect(await db.delete("users", pk)).toBe(true);
  expect(await db.get("users", pk)).toBeNull();
  await db.close();
});

test("rdbms explicit pk and json columns", async () => {
  const db = rdbms.open(":memory:");
  await db.createTable({
    name: "flags",
    primaryKey: "key",
    pkMode: "manual",
    columns: [
      { name: "key", type: "text" },
      { name: "meta", type: "json", nullable: true },
    ],
  });
  await db.insert("flags", { meta: { on: true } }, "k1");
  expect((await db.get("flags", "k1")).meta).toEqual({ on: true });
  await db.close();
});

test("rdbms sync twins match async", () => {
  const db = rdbms.open(":memory:");
  db.createTableSync({
    name: "users",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int" },
      { name: "name", type: "text" },
    ],
  });
  const pk = db.insertSync("users", { name: "Alice" });
  expect(typeof pk).toBe("string");
  expect(db.getSync("users", pk)).toEqual({ name: "Alice", id: 1 });
  expect(db.deleteSync("users", pk)).toBe(true);
  expect(db.getSync("users", pk)).toBeNull();
  db.checkpointSync();
  db.closeSync();
});
