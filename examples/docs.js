// docs — user profiles as JSON documents.
//
// A document store is a kv store where values are objects: you get
// insert/upsert/get by key, with crash-safe persistence for free.
const { docs } = require("pkg/flatdb");
const os = require("std/os");

os.mkdir("./tmp/docs-profiles", true);
const profiles = docs.open("./tmp/docs-profiles");

// insert() is strict: it refuses to overwrite. Good for sign-ups,
// where a duplicate key is a bug, not an update.
try {
  profiles.insert("ada", { name: "Ada", handle: "@ada", logins: 1 });
  console.log("created ada");
} catch (e) {
  console.log("ada already exists, moving on");
}

// upsert() creates or replaces: the everyday "save" operation.
const ada = profiles.get("ada");
ada.logins += 1;
profiles.upsert("ada", ada);

console.log("ada: " + JSON.stringify(profiles.get("ada")));
console.log("known: " + profiles.has("ada"));

// Leaving? delete() returns true when something was actually removed.
profiles.delete("retired-user"); // false, nobody by that key

profiles.checkpoint();
profiles.close();
