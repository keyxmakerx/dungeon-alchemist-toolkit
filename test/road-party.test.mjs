/**
 * Unit tests for who waits at a road and when the party sets off
 * (scripts/portal/road-party.js), which is pure.
 *
 *   Run:  node test/road-party.test.mjs
 */

import { isPartyToken, tokenCenter, pointInShape, insideArea, roadState, keepArrived, ownersToPull, recentlyLeft } from "../scripts/portal/road-party.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

console.log("A: who is in the party");
{
  check("a player-owned, visible token is in the party", isPartyToken({ hasPlayerOwner: true, hidden: false }) === true);
  check("a hidden one is not", isPartyToken({ hasPlayerOwner: true, hidden: true }) === false);
  check("a GM-only token is not", isPartyToken({ hasPlayerOwner: false, hidden: false }) === false);
  check("an absent player's token is not", isPartyToken({ hasPlayerOwner: true, hidden: false, ownerOnline: false }) === false);
  check("an online player's token is", isPartyToken({ hasPlayerOwner: true, hidden: false, ownerOnline: true }) === true);
  check("nothing is not", isPartyToken(null) === false);
}

console.log("B: where a token stands");
{
  const c = tokenCenter({ x: 100, y: 200, width: 1, height: 1 }, 100);
  check("a one-square token's centre", c.x === 150 && c.y === 250);
  const big = tokenCenter({ x: 0, y: 0, width: 2, height: 3 }, 50);
  check("a large token's centre", big.x === 50 && big.y === 75);
  const odd = tokenCenter({ x: 0, y: 0 }, 0);
  check("missing size and grid fall back to one square of 100", odd.x === 50 && odd.y === 50);
}

console.log("C: inside a shape");
{
  const rect = { type: "rectangle", x: 0, y: 0, width: 200, height: 100 };
  check("rectangle: inside", pointInShape({ x: 50, y: 50 }, rect));
  check("rectangle: edge counts", pointInShape({ x: 200, y: 100 }, rect));
  check("rectangle: outside", !pointInShape({ x: 250, y: 50 }, rect));
  const turned = { type: "rectangle", x: 0, y: 0, width: 200, height: 20, rotation: 90 };
  check("turned rectangle: the old long side is now outside", !pointInShape({ x: 190, y: 10 }, turned));
  check("turned rectangle: its new long side is inside", pointInShape({ x: 100, y: 90 }, turned));
  check("circle", pointInShape({ x: 3, y: 4 }, { type: "circle", x: 0, y: 0, radius: 5 }) && !pointInShape({ x: 4, y: 4 }, { type: "circle", x: 0, y: 0, radius: 5 }));
  const ell = { type: "ellipse", x: 0, y: 0, radiusX: 10, radiusY: 2 };
  check("ellipse: along the long axis", pointInShape({ x: 9, y: 0 }, ell) && !pointInShape({ x: 0, y: 3 }, ell));
  const tri = { type: "polygon", points: [0, 0, 100, 0, 0, 100] };
  check("polygon: inside and outside", pointInShape({ x: 10, y: 10 }, tri) && !pointInShape({ x: 80, y: 80 }, tri));
  check("unknown shape holds nothing", !pointInShape({ x: 0, y: 0 }, { type: "star" }));
}

console.log("D: inside a road area");
{
  const area = { shapes: [{ type: "rectangle", x: 0, y: 0, width: 100, height: 100 }], bottom: 0, top: 10 };
  check("on the floor, in the area", insideArea({ x: 50, y: 50 }, 0, area));
  check("on the floor above: not counted", !insideArea({ x: 50, y: 50 }, 10, area));
  check("below the floor: not counted", !insideArea({ x: 50, y: 50 }, -1, area));
  check("open elevation counts every height", insideArea({ x: 50, y: 50 }, 999, { shapes: area.shapes, bottom: null, top: null }));
  const holed = { shapes: [area.shapes[0], { type: "rectangle", x: 40, y: 40, width: 20, height: 20, hole: true }] };
  check("a hole is outside", !insideArea({ x: 50, y: 50 }, 0, holed) && insideArea({ x: 10, y: 10 }, 0, holed));
  check("no shapes: nothing is inside", !insideArea({ x: 0, y: 0 }, 0, { shapes: [] }));
}

console.log("E: who waits and when the party sets off");
{
  const tk = (id, party, inside) => ({ id, party, inside });
  let s = roadState({ tokens: [tk("a", true, true), tk("b", true, false), tk("c", true, false), tk("n", false, true)] });
  check("one of three waiting; the NPC on the road doesn't count", s.waiting.join() === "a" && s.party.length === 3 && !s.shouldTravel);
  s = roadState({ tokens: [tk("a", true, true), tk("b", true, true), tk("c", true, true)] });
  check("everyone on the road: travel", s.shouldTravel && s.waiting.length === 3);
  s = roadState({ tokens: [tk("a", true, false), tk("b", true, false)] });
  check("nobody on the road: no travel, nobody waiting", !s.shouldTravel && s.waiting.length === 0);
  s = roadState({ tokens: [tk("n", false, true)] });
  check("no party at all: no travel", !s.shouldTravel);
  s = roadState({ tokens: [tk("a", true, true), tk("b", true, true)], arrived: ["a", "b"] });
  check("a party that just arrived doesn't bounce back", !s.shouldTravel && s.waiting.length === 0);
  s = roadState({ tokens: [tk("a", true, true), tk("b", true, true)], arrived: ["b"] });
  check("one stepped off and back on: the one who never left counts again, and they go", s.waiting.join() === "a,b" && s.shouldTravel);
  s = roadState({ tokens: [tk("a", true, true), tk("b", true, true), tk("c", true, false)], arrived: ["b"] });
  check("an arrival still on the road waits with the newcomer, but not without c", s.waiting.join() === "a,b" && !s.shouldTravel);
  s = roadState({ tokens: [tk("scout", true, true), tk("a", true, true), tk("b", true, true)], arrived: ["scout", "a", "b"] });
  check("a scout already there when the party arrived is on the arrived list: no bounce", !s.shouldTravel && s.waiting.length === 0);
  check("no tokens at all", roadState({ tokens: undefined }).shouldTravel === false);
}

console.log("F: the just-arrived list");
{
  check("a token that stepped off is dropped", keepArrived(["a", "b", "c"], ["a", "c"]).join() === "a,c");
  check("all still there: unchanged", keepArrived(["a"], new Set(["a", "z"])).join() === "a");
  check("empty input", keepArrived(undefined, []).length === 0);
}

console.log("G: whose view is moved");
{
  const users = [
    { id: "p1", active: true, isGM: false, viewedScene: "A", owns: ["x"] },
    { id: "p2", active: true, isGM: false, viewedScene: "A", owns: [] },
    { id: "p3", active: false, isGM: false, viewedScene: "A", owns: ["x"] },
    { id: "gm", active: true, isGM: true, viewedScene: "A", owns: ["x"] },
    { id: "p4", active: true, isGM: false, viewedScene: "B", owns: ["y"] }
  ];
  check("only the logged-in owner not already there", ownersToPull(users, "B").join() === "p1");
  const shared = [
    { id: "alice", active: true, isGM: false, viewedScene: "A", owns: ["x"], character: "x", staysOwns: 0 },
    { id: "bob", active: true, isGM: false, viewedScene: "A", owns: ["x"], character: "y", staysOwns: 1 },
    { id: "cara", active: true, isGM: false, viewedScene: "A", owns: ["x"], character: "z", staysOwns: 0 },
    { id: "dan", active: true, isGM: false, viewedScene: "A", owns: ["x", "y"], character: "y", staysOwns: 1 }
  ];
  check("a co-owner whose own token stayed behind stays with it", ownersToPull(shared, "B").join() === "alice,cara,dan");
  check("nobody: empty", ownersToPull(undefined, "B").length === 0);
}

console.log("H: did this token really come down the road");
{
  const log = [{ actorId: "x", sceneId: "A", at: 1000 }];
  check("left that scene a moment ago", recentlyLeft(log, { actorId: "x", sceneId: "A", now: 3000 }));
  check("left too long ago", !recentlyLeft(log, { actorId: "x", sceneId: "A", now: 20000 }));
  check("left another scene", !recentlyLeft(log, { actorId: "x", sceneId: "B", now: 3000 }));
  check("another actor", !recentlyLeft(log, { actorId: "y", sceneId: "A", now: 3000 }));
  check("no actor id", !recentlyLeft(log, { actorId: null, sceneId: "A", now: 3000 }));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
