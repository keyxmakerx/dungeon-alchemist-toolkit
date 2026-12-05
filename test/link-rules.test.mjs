/**
 * Unit tests for re-wiring a stair link (scripts/portal/link-rules.js), which
 * is pure: the entrance comes first, a one-way link stays one-way, and only a
 * trap decides whether an end is hidden.
 *
 *   Run:  node test/link-rules.test.mjs
 */

import { entranceFirst, linkLeadsBack, hiddenChange } from "../scripts/portal/link-rules.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

console.log("A: the entrance goes first");
{
  const flag = (e) => e.flag;
  const ends = [{ id: "x", flag: { role: "destination" } }, { id: "y", flag: { role: "entrance" } }, { id: "z", flag: { role: "destination" } }];
  check("an entrance in the middle moves to the front, the rest keep order",
    entranceFirst(ends, flag).map((e) => e.id).join() === "y,x,z");
  check("the input list is not changed", ends.map((e) => e.id).join() === "x,y,z");
  check("no entrance: order kept", entranceFirst([{ id: "a", flag: {} }, { id: "b", flag: null }], flag).map((e) => e.id).join() === "a,b");
  check("empty input gives an empty list", entranceFirst(undefined, flag).length === 0);
}

console.log("B: which way an existing link leads");
{
  const tp = ["teleportToken"];
  check("the stored choice wins: one-way", linkLeadsBack([{ flag: { twoWay: false }, behaviorTypes: tp }, { flag: {}, behaviorTypes: tp }]) === false);
  check("the stored choice wins: two-way", linkLeadsBack([{ flag: { twoWay: true }, behaviorTypes: tp }, { flag: {}, behaviorTypes: [] }]) === true);
  check("an older one-way link: the far end has no teleport",
    linkLeadsBack([{ flag: { mode: "teleport" }, behaviorTypes: tp }, { flag: {}, behaviorTypes: [] }]) === false);
  check("an older two-way link: every far end has a teleport",
    linkLeadsBack([{ flag: { mode: "stairs" }, behaviorTypes: tp }, { flag: {}, behaviorTypes: tp }, { flag: {}, behaviorTypes: tp }]) === true);
  check("a trap never leads back, whatever is stored",
    linkLeadsBack([{ flag: { mode: "trap", twoWay: true }, behaviorTypes: tp }, { flag: {}, behaviorTypes: tp }]) === false);
  check("a link with only an entrance counts as two-way", linkLeadsBack([{ flag: { mode: "stairs" }, behaviorTypes: tp }]) === true);
}

console.log("C: only a trap decides whether an end is hidden");
{
  const key = (o) => JSON.stringify(o);
  check("a trap's entrance is hidden", key(hiddenChange({ mode: "trap", isEntrance: true, previous: null })) === '{"hidden":true}');
  check("a trap's landing keeps what the GM set", key(hiddenChange({ mode: "trap", isEntrance: false, previous: { mode: "trap", role: "destination" } })) === "{}");
  check("a stair end the GM hid stays as it is", key(hiddenChange({ mode: "stairs", isEntrance: true, previous: { mode: "stairs", role: "entrance" } })) === "{}");
  check("a trap turned into stairs shows its old trigger again",
    key(hiddenChange({ mode: "stairs", isEntrance: true, previous: { mode: "trap", role: "entrance" } })) === '{"hidden":false}');
  check("a former trap trigger that is now a landing is shown again",
    key(hiddenChange({ mode: "trap", isEntrance: false, previous: { mode: "trap", role: "entrance" } })) === '{"hidden":false}');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
