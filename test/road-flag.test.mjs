/**
 * Unit tests for the road flag (scripts/portal/road-flag.js), which is pure:
 * a flag read back keeps only known fields with sane values, a new road's two
 * ends point at each other, and only an end that leads on takes anyone.
 *
 *   Run:  node test/road-flag.test.mjs
 */

import { readRoadFlag, roadFlagPair, roadLeadsOn, ROAD_MODES, DEFAULT_ROAD_MODE, ROAD_LABEL_MAX } from "../scripts/portal/road-flag.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

console.log("A: reading a flag back");
{
  check("nothing is not a road", readRoadFlag(null) === null && readRoadFlag(undefined) === null);
  check("a string or an array is not a road", readRoadFlag("road") === null && readRoadFlag([1]) === null);
  check("no link id is not a road", readRoadFlag({ mode: "own" }) === null);
  check("a link id with odd characters is not a road", readRoadFlag({ linkId: "a.b/c" }) === null);
  const f = readRoadFlag({ linkId: "abc123" });
  check("defaults: gather, setting-off end, leads back, no sign text",
    f.mode === DEFAULT_ROAD_MODE && f.role === "entrance" && f.twoWay === true && f.label === "", JSON.stringify(f));
  check("defaults: other end unknown, nobody just arrived", f.toScene === null && f.toRegion === null && f.arrived.length === 0);
  check("gather is the default mode", DEFAULT_ROAD_MODE === "gather" && ROAD_MODES.includes("own"));
  check("an unknown mode falls back to gather", readRoadFlag({ linkId: "a", mode: "fly" }).mode === "gather");
  check("own is kept", readRoadFlag({ linkId: "a", mode: "own" }).mode === "own");
  check("the arrival end is kept", readRoadFlag({ linkId: "a", role: "destination" }).role === "destination");
  check("an unknown role is the setting-off end", readRoadFlag({ linkId: "a", role: "middle" }).role === "entrance");
  check("a one-way road stays one-way", readRoadFlag({ linkId: "a", twoWay: false }).twoWay === false);
  check("a non-boolean twoWay is two-way", readRoadFlag({ linkId: "a", twoWay: "no" }).twoWay === true);
  check("sign text is trimmed", readRoadFlag({ linkId: "a", label: "  To the Docks " }).label === "To the Docks");
  check("long sign text is cut", readRoadFlag({ linkId: "a", label: "x".repeat(500) }).label.length === ROAD_LABEL_MAX);
  check("a non-string label is empty", readRoadFlag({ linkId: "a", label: 7 }).label === "");
  const ids = readRoadFlag({ linkId: "a", toScene: "Scene1", toRegion: "bad id!" });
  check("a good scene id is kept, a bad region id is dropped", ids.toScene === "Scene1" && ids.toRegion === null);
  const arr = readRoadFlag({ linkId: "a", arrived: ["t1", "t1", 5, "t 2", "t3"] });
  check("arrived keeps unique good ids only", arr.arrived.join() === "t1,t3", arr.arrived.join());
  check("arrived is capped", readRoadFlag({ linkId: "a", arrived: Array.from({ length: 500 }, (_, i) => `t${i}`) }).arrived.length === 100);
  check("unknown fields are dropped", !("evil" in readRoadFlag({ linkId: "a", evil: "<script>" })));
}

console.log("B: the two ends of a new road");
{
  const [a, b] = roadFlagPair({
    linkId: "L1", mode: "own", twoWay: false,
    from: { sceneId: "S1", regionId: "R1", label: "To the Docks" },
    to: { sceneId: "S2", regionId: "R2" }
  });
  check("each end points at the other", a.toScene === "S2" && a.toRegion === "R2" && b.toScene === "S1" && b.toRegion === "R1");
  check("roles: setting off, then arrival", a.role === "entrance" && b.role === "destination");
  check("both share the link, mode and direction", a.linkId === b.linkId && a.mode === "own" && b.mode === "own" && a.twoWay === false && b.twoWay === false);
  check("each end keeps its own sign text", a.label === "To the Docks" && b.label === "");
  let threw = false;
  try { roadFlagPair({ linkId: "", from: { sceneId: "S1", regionId: "R1" }, to: { sceneId: "S2", regionId: "R2" } }); } catch (_) { threw = true; }
  check("no link id: refused", threw);
}

console.log("C: which ends take anyone anywhere");
{
  const base = { linkId: "a", toScene: "S", toRegion: "R" };
  check("the setting-off end leads on", roadLeadsOn(readRoadFlag({ ...base, role: "entrance", twoWay: false })) === true);
  check("the arrival end of a two-way road leads back", roadLeadsOn(readRoadFlag({ ...base, role: "destination", twoWay: true })) === true);
  check("the arrival end of a one-way road leads nowhere", roadLeadsOn(readRoadFlag({ ...base, role: "destination", twoWay: false })) === false);
  check("an end whose other end is unknown leads nowhere", roadLeadsOn(readRoadFlag({ linkId: "a", role: "entrance" })) === false);
  check("no flag leads nowhere", roadLeadsOn(null) === false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
