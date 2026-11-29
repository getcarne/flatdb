// docs — user profiles as JSON documents.
//
// A document store is a kv store where values are objects: you get
// insert/upsert/get by key, with crash-safe persistence for free.
const { docs } = require("pkg/flatdb");
const os = require("std/os");

async function main() {
  os.mkdir("./tmp/docs-profiles", true);
  const profiles = docs.open("./tmp/docs-profiles");

  // insert() is strict: it refuses to overwrite. Good for sign-ups,
  // where a duplicate key is a bug, not an update.
  try {
    await profiles.insert("ada", { name: "Ada", handle: "@ada", logins: 1 });
    console.log("created ada");
  } catch (e) {
    console.log("ada already exists, moving on");
  }

  // upsert() creates or replaces: the everyday "save" operation.
  const ada = await profiles.get("ada");
  ada.logins += 1;
  await profiles.upsert("ada", ada);

  console.log("ada: " + JSON.stringify(await profiles.get("ada")));
  console.log("known: " + (await profiles.has("ada")));

  // Leaving? delete() returns true when something was actually removed.
  await profiles.delete("retired-user"); // false, nobody by that key

  await profiles.checkpoint();
  await profiles.close();
}

main();
