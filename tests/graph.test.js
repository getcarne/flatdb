const { test, expect } = require("std/test");
const os = require("std/os");
const { graph } = require("../index.js");

test("graph nodes, links, traversals", async () => {
  const dir = os.tmpdir() + "/flatdb-graph-" + Date.now();
  os.mkdir(dir, true);
  const db = graph.open(dir);
  const alice = await db.node(["Person"], { name: "Alice" });
  const bob = await db.node(["Person"], { name: "Bob" });
  await db.link(alice, bob, "KNOWS", { since: 2024 });
  expect(await db.neighbors(alice)).toEqual([bob]);
  expect((await db.getNode(alice)).props).toEqual({ name: "Alice" });
  expect((await db.findByLabel("Person")).length).toBe(2);
  expect(await db.bfs(alice, 2)).toEqual([alice, bob]);
  const rels = await db.outgoing(alice, "KNOWS");
  expect(rels.length).toBe(1);
  expect(rels[0].toId).toBe(bob);
  expect(rels[0].props).toEqual({ since: 2024 });
  await db.close();
});

test("graph sync twins match async", () => {
  const dir = os.tmpdir() + "/flatdb-graph-sync-" + Date.now();
  os.mkdir(dir, true);
  const db = graph.open(dir);
  const alice = db.nodeSync(["Person"], { name: "Alice" });
  const bob = db.nodeSync(["Person"], { name: "Bob" });
  db.linkSync(alice, bob, "KNOWS", { since: 2024 });
  expect(db.neighborsSync(alice)).toEqual([bob]);
  expect(db.getNodeSync(alice).props).toEqual({ name: "Alice" });
  expect(db.findByLabelSync("Person").length).toBe(2);
  expect(db.bfsSync(alice, 2)).toEqual([alice, bob]);
  const rels = db.outgoingSync(alice, "KNOWS");
  expect(rels.length).toBe(1);
  expect(rels[0].toId).toBe(bob);
  db.closeSync();
});
