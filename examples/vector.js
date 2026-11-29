// vector — semantic search over help-desk articles.
//
// Each article gets an embedding (a float array). nearest() scores
// every stored vector against your query and returns the top k with
// similarity scores. Partitions ("tenant-7" below) scope a search to
// one customer's articles instead of scanning everything.
const { vector } = require("pkg/flatdb");

async function main() {
  const db = vector.open(":memory:");
  await db.createCollection("articles", 3); // 3 dimensions to keep it readable

  // In real life these come from an embedding model; here they stand in
  // for "password reset", "refund policy", "password strength".
  await db.insert("articles", "reset-pw", [0.9, 0.1, 0.2], "tenant-7");
  await db.insert("articles", "refunds", [0.1, 0.9, 0.2], "tenant-7");
  await db.insert("articles", "strong-pw", [0.85, 0.15, 0.25], "tenant-9");

  // "how do I change my password?" lands near the password articles.
  const query = [0.88, 0.12, 0.22];
  const hits = await db.nearest("articles", query, 2);
  for (const h of hits) {
    console.log(h.pk + " (score " + h.score.toFixed(3) + ")");
  }

  // Same question, but only within tenant-7's knowledge base.
  const scoped = await db.nearest("articles", query, 2, { partition: "tenant-7" });
  console.log("tenant-7 top hit: " + scoped[0].pk);

  // Dot-product and euclidean flavors exist too.
  console.log("l2 closest: " + (await db.nearest("articles", query, 1, { metric: "l2" }))[0].pk);

  await db.close();
}

main();
