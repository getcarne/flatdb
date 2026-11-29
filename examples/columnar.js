// columnar — end-of-day sales report.
//
// A columnar store keeps one array per column, so scans over millions
// of rows only touch the columns you project. Insert in batches,
// filter with { column, op, value }, aggregate with { column, kind }.
const { columnar } = require("pkg/flatdb");
const os = require("std/os");

async function main() {
  os.mkdir("./tmp/sales", true);
  const db = columnar.open("./tmp/sales");
  await db.createTable({
    name: "orders",
    primaryKey: "id",
    columns: [
      { name: "id", type: "int64" },
      { name: "shop", type: "string" },
      { name: "amount", type: "float64" },
    ],
  });

  await db.insertBatch("orders", [
    { id: 1, shop: "bookstore", amount: 12.5 },
    { id: 2, shop: "bookstore", amount: 8.0 },
    { id: 3, shop: "bakery", amount: 25.0 },
    { id: 4, shop: "bakery", amount: 31.5 },
  ]);

  // Big orders only, cheapest projection that answers the question.
  const big = await db.scan("orders", ["shop", "amount"], {
    filters: [{ column: "amount", op: "gte", value: 25 }],
  });
  console.log("big orders: " + JSON.stringify(big));

  // One pass over the table: count everything, average the amounts.
  const report = await db.aggregate("orders", [
    { column: "", kind: "count", alias: "orders" },
    { column: "amount", kind: "sum", alias: "revenue" },
    { column: "amount", kind: "avg", alias: "ticket" },
    { column: "amount", kind: "max", alias: "biggest" },
  ]);
  console.log("report: " + JSON.stringify(report));

  await db.checkpoint();
  await db.close();
}

main();
