// rdbms — a tiny blog database with typed tables.
//
// Tables have a schema: every column is typed (int, float, bool,
// text, json), the primary key is "serial" (auto-increment) unless
// you say pkMode: "manual". Rows in, rows out — no SQL required.
const { rdbms } = require("pkg/flatdb");

async function main() {
  const db = rdbms.open(":memory:"); // swap for "./tmp/blog" to persist

  await db.createTable({
    name: "users",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int" },
      { name: "name", type: "text" },
      { name: "email", type: "text", nullable: true },
    ],
  });

  await db.createTable({
    name: "posts",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int" },
      { name: "author", type: "int" }, // points at users.id
      { name: "title", type: "text" },
      { name: "tags", type: "json", nullable: true }, // arrays/objects welcome
    ],
  });

  // insert() returns the generated pk for serial tables.
  const ada = await db.insert("users", { name: "Ada", email: "ada@example.com" });
  const grace = await db.insert("users", { name: "Grace" }); // email stays null

  await db.insert("posts", { author: Number(ada), title: "Hello, WAL" });
  await db.insert("posts", {
    author: Number(grace),
    title: "Types all the way down",
    tags: ["nim", "js"],
  });

  console.log("ada: " + JSON.stringify(await db.get("users", ada)));
  console.log("post 1: " + JSON.stringify(await db.get("posts", "1")));

  // Application-assigned keys: pkMode "manual" takes any type.
  await db.createTable({
    name: "settings",
    primaryKey: "key",
    pkMode: "manual",
    columns: [
      { name: "key", type: "text" },
      { name: "value", type: "json", nullable: true },
    ],
  });
  await db.insert("settings", { value: { theme: "dark" } }, "ui");
  console.log("ui: " + JSON.stringify(await db.get("settings", "ui")));

  await db.close();
}

main();
