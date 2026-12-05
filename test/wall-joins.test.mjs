/**
 * Unit tests for joining near-touching wall ends (scripts/wall-joins.js, pure),
 * including the sample export in assets/demo, which has such gaps.
 *
 *   Run:  node test/wall-joins.test.mjs
 */

import { readFileSync } from "node:fs";
import { joinWallEnds, joinTolerance } from "../scripts/wall-joins.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}
const w = (...c) => ({ c, move: 1, sense: 1, sound: 1, door: 0 });
const ends = (walls) => walls.flatMap((x) => [`${x.c[0]},${x.c[1]}`, `${x.c[2]},${x.c[3]}`]);

console.log("A: the tolerance");
check("an eighth of a 72 px square", joinTolerance(72) === 9);
check("never more than 10 px", joinTolerance(200) === 10);
check("a bad grid size falls back", joinTolerance(NaN) === 10 && joinTolerance(-5) === 10);

console.log("B: joining");
{
  const { walls, joined } = joinWallEnds([w(0, 0, 100, 0), w(101, 1, 101, 100)], 9);
  check("two ends a pixel apart meet", walls[1].c[0] === walls[0].c[2] && walls[1].c[1] === walls[0].c[3], JSON.stringify(walls));
  check("one end moved", joined === 1);
}
{
  // Two walls already share (100,0); a third stops 3 px short of it.
  const { walls } = joinWallEnds([w(0, 0, 100, 0), w(100, 0, 100, 100), w(103, 0, 200, 0)], 9);
  check("the corner most walls share stays put", walls[0].c[2] === 100 && walls[1].c[0] === 100);
  check("the stray end joins it", walls[2].c[0] === 100 && walls[2].c[1] === 0);
}
{
  const src = [w(0, 0, 100, 0), w(120, 0, 200, 0)];
  const { walls, joined } = joinWallEnds(src, 9);
  check("an opening wider than the tolerance stays open", walls[1].c[0] === 120 && joined === 0);
  check("the input walls are not changed", src[1].c[0] === 120 && walls[0] !== src[0]);
}
{
  const { walls } = joinWallEnds([w(0, 0, 5, 0)], 9);
  check("a wall shorter than the tolerance keeps both ends", walls[0].c.join() === "0,0,5,0");
}
{
  // A very short wall between two others: joining would put both its ends on one point.
  const { walls } = joinWallEnds([w(0, 0, 100, 0), w(102, 0, 104, 0), w(104, 0, 200, 0)], 9);
  check("no wall ends up with no length", walls.every((x) => !(x.c[0] === x.c[2] && x.c[1] === x.c[3])), JSON.stringify(walls));
}
{
  const bad = { c: [1, 2, "x", 4] };
  const { walls } = joinWallEnds([bad, null, w(0, 0, 10, 0)], 9);
  check("entries that aren't walls pass through untouched", walls[0] === bad && walls[1] === null);
  check("other fields are kept", walls[2].sense === 1 && walls[2].door === 0);
  check("no list gives no walls", joinWallEnds(undefined, 9).walls.length === 0);
  check("a zero tolerance changes nothing", joinWallEnds([w(0, 0, 1, 1)], 0).joined === 0);
}

console.log("C: a very large floor stays quick");
{
  const many = [];
  for (let i = 0; i < 20000; i++) { const x = (i * 37) % 5000, y = (i * 91) % 5000; many.push(w(x, y, x + 40, y + 13)); }
  const t0 = Date.now();
  joinWallEnds(many, 9);
  const ms = Date.now() - t0;
  check("20,000 walls join in under 2 seconds", ms < 2000, `${ms} ms`);
}

console.log("D: the sample inn");
{
  const floor = JSON.parse(readFileSync(new URL("../assets/demo/Inn by the Lake-_02.json", import.meta.url)));
  const before = new Set(ends(floor.walls));
  const { walls, joined } = joinWallEnds(floor.walls, joinTolerance(floor.grid));
  check("the six corner gaps on floor 2 are closed (one end moved at each)", joined === 6, String(joined));
  const pts = walls.flatMap((x, i) => [[x.c[0], x.c[1], i], [x.c[2], x.c[3], i]]);
  const leftover = pts.some(([x, y, i]) => pts.some(([a, b, j]) => j !== i && Math.hypot(a - x, b - y) > 0 && Math.hypot(a - x, b - y) <= 9));
  check("no two wall ends are left a few pixels apart", !leftover);
  check("every wall is still there", walls.length === floor.walls.length);
  check("no end moved further than the tolerance", walls.every((x, i) => {
    const o = floor.walls[i].c;
    return Math.hypot(x.c[0] - o[0], x.c[1] - o[1]) <= 9 && Math.hypot(x.c[2] - o[2], x.c[3] - o[3]) <= 9;
  }));
  check("joining only removes points, never adds new ones", ends(walls).every((p) => before.has(p)));
  const again = joinWallEnds(walls, joinTolerance(floor.grid));
  check("running it twice changes nothing more", again.joined === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
