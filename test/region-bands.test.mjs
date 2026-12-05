/**
 * Unit tests for which Regions follow a floor whose height changes
 * (scripts/region-bands.js, pure).
 *
 *   Run:  node test/region-bands.test.mjs
 */

import { regionBandChanges } from "../scripts/region-bands.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}
const from = { bottom: 11, top: 20 }, to = { bottom: 41, top: 50 };
const r = (id, levels, bottom, top) => ({ _id: id, levels, elevation: { bottom, top } });

console.log("A: what moves");
{
  const out = regionBandChanges([r("whole", ["b"], 11, 20)], "b", from, to);
  check("a region filling the floor takes the new range", JSON.stringify(out) === '[{"_id":"whole","elevation":{"bottom":41,"top":50}}]', JSON.stringify(out));
  const inside = regionBandChanges([r("in", new Set(["b"]), 12, 15)], "b", from, to);
  check("a region inside the floor keeps its place above the floor's bottom",
    inside[0]?.elevation.bottom === 42 && inside[0]?.elevation.top === 45, JSON.stringify(inside));
  const thinner = regionBandChanges([r("in", ["b"], 15, 20)], "b", from, { bottom: 41, top: 44 });
  check("a region inside a floor that got thinner is kept inside it",
    thinner[0]?.elevation.bottom === 44 && thinner[0]?.elevation.top === 44, JSON.stringify(thinner));
  check("a level set given as a Map-like iterable works",
    regionBandChanges([{ id: "m", levels: new Map([["b", 1]]).keys ? { values: () => ["b"].values() } : null, elevation: { bottom: 11, top: 20 } }], "b", from, to).length === 1);
}

console.log("B: what stays");
{
  check("a region on two floors stays", regionBandChanges([r("x", ["b", "c"], 11, 20)], "b", from, to).length === 0);
  check("a region on another floor stays", regionBandChanges([r("x", ["c"], 11, 20)], "b", from, to).length === 0);
  check("a region reaching above the floor stays", regionBandChanges([r("x", ["b"], 11, 25)], "b", from, to).length === 0);
  check("a region with no finite top stays", regionBandChanges([r("x", ["b"], 11, null)], "b", from, to).length === 0);
  check("no change in range moves nothing", regionBandChanges([r("x", ["b"], 11, 20)], "b", from, from).length === 0);
  check("a bad range moves nothing", regionBandChanges([r("x", ["b"], 11, 20)], "b", from, { bottom: NaN, top: 3 }).length === 0);
  check("a region without an id is skipped", regionBandChanges([{ levels: ["b"], elevation: from }], "b", from, to).length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
