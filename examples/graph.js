// graph — who knows whom, and who can introduce us.
//
// Nodes carry labels ("Person") and properties. Relationships have a
// type ("KNOWS") and their own properties. From there: neighbors,
// typed outgoing edges, label scans, and breadth-first search.
const { graph } = require("pkg/flatdb");
const os = require("std/os");

os.mkdir("./tmp/social", true);
const db = graph.open("./tmp/social");

const ada = db.node(["Person"], { name: "Ada" });
const grace = db.node(["Person"], { name: "Grace" });
const alan = db.node(["Person"], { name: "Alan" });

db.link(ada, grace, "KNOWS", { since: 2021 });
db.link(grace, alan, "KNOWS", { since: 2023 });
// Ada and Alan never met — but Grace can introduce them.

// Direct friends:
console.log("ada knows: " + JSON.stringify(db.neighbors(ada)));

// With relationship details (who, how, since when):
for (const rel of db.outgoing(ada, "KNOWS")) {
  const friend = db.getNode(rel.toId);
  console.log("ada -[" + rel.type + "]-> " + friend.props.name +
    " (since " + rel.props.since + ")");
}

// Everyone labelled Person:
console.log("people: " + db.findByLabel("Person").length);

// Friends of friends, up to 2 hops (start node comes first):
const reachable = db.bfs(ada, 2).filter((id) => id !== ada);
console.log("reachable from ada: " + JSON.stringify(reachable));

db.close();
