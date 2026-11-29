// kv — a tiny session cache that survives restarts.
//
// Run it twice: the second run still sees the counter, because the
// store lives on disk (WAL + snapshots in ./tmp/kv-cache).
// Pass ":memory:" instead of a path for a throwaway store.
const { kv } = require("pkg/flatdb");
const os = require("std/os");

async function main() {
  // Disk-backed: values persist between runs of this script.
  os.mkdir("./tmp/kv-cache", true);
  const cache = kv.open("./tmp/kv-cache");

  // Count our visits. Missing keys return null, not an error.
  const visits = Number((await cache.get("visits")) || 0) + 1;
  await cache.put("visits", String(visits));

  // Stuff a user session in there too (values are strings;
  // JSON.stringify anything richer).
  await cache.put("session:ada", JSON.stringify({ role: "admin", since: 2024 }));

  console.log("visit #" + visits);
  console.log("sessions cached: " + cache.size);
  console.log("ada: " + (await cache.get("session:ada")));

  // Tidy up: snapshots the WAL, then releases the handle.
  await cache.checkpoint();
  await cache.close();
}

main();
