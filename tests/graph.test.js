const { test, expect } = require("std/test");
const os = require("std/os");
const { graph } = require("../lib/index.js");

test("graph nodes, links, traversals", () => {
  const dir = os.tmpdir() + "/flatdb-graph-" + Date.now();
  os.mkdir(dir, true);
  const db = graph.open(dir);
  const alice = db.node(["Person"], { name: "Alice" });
  const bob = db.node(["Person"], { name: "Bob" });
  db.link(alice, bob, "KNOWS", { since: 2024 });
  expect(db.neighbors(alice)).toEqual([bob]);
  expect(db.getNode(alice).props).toEqual({ name: "Alice" });
  expect(db.findByLabel("Person").length).toBe(2);
  expect(db.bfs(alice, 2)).toEqual([alice, bob]);
  const rels = db.outgoing(alice, "KNOWS");
  expect(rels.length).toBe(1);
  expect(rels[0].toId).toBe(bob);
  expect(rels[0].props).toEqual({ since: 2024 });
  db.close();
});
