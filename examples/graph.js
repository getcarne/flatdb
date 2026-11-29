// graph — who knows whom, and who can introduce us.
//
// Nodes carry labels ("Person") and properties. Relationships have a
// type ("KNOWS") and their own properties. From there: neighbors,
// typed outgoing edges, label scans, and breadth-first search.
const { graph } = require("pkg/flatdb");
const os = require("std/os");

async function main() {
  os.mkdir("./tmp/social", true);
  const db = graph.open("./tmp/social");

  const ada = await db.node(["Person"], { name: "Ada" });
  const grace = await db.node(["Person"], { name: "Grace" });
  const alan = await db.node(["Person"], { name: "Alan" });

  await db.link(ada, grace, "KNOWS", { since: 2021 });
  await db.link(grace, alan, "KNOWS", { since: 2023 });
  // Ada and Alan never met — but Grace can introduce them.

  // Direct friends:
  console.log("ada knows: " + JSON.stringify(await db.neighbors(ada)));

  // With relationship details (who, how, since when):
  for (const rel of await db.outgoing(ada, "KNOWS")) {
    const friend = await db.getNode(rel.toId);
    console.log("ada -[" + rel.type + "]-> " + friend.props.name +
      " (since " + rel.props.since + ")");
  }

  // Everyone labelled Person:
  console.log("people: " + (await db.findByLabel("Person")).length);

  // Friends of friends, up to 2 hops (start node comes first):
  const reachable = (await db.bfs(ada, 2)).filter((id) => id !== ada);
  console.log("reachable from ada: " + JSON.stringify(reachable));

  await db.close();
}

main();
