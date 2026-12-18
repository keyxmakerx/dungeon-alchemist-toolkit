/**
 * Unit tests for where an arriving party stands (scripts/portal/road-arrival.js),
 * which is pure: side by side on the grid, inside the area, never two tokens
 * on one square.
 *
 *   Run:  node test/road-arrival.test.mjs
 */

import { arrivalSpots } from "../scripts/portal/road-arrival.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

const gs = 100;
const squares = (spots, tokens) => {
  const seen = new Set();
  let clash = false;
  spots.forEach((s, i) => {
    const w = Math.max(1, Math.round(tokens[i].width ?? 1)), h = Math.max(1, Math.round(tokens[i].height ?? 1));
    for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) {
      const k = `${s.x / gs + a},${s.y / gs + b}`;
      if (seen.has(k)) clash = true;
      seen.add(k);
    }
  });
  return { seen, clash };
};
const inArea = (s, area, w = 1, h = 1) => s.x >= area.x && s.y >= area.y && s.x + w * gs <= area.x + area.width && s.y + h * gs <= area.y + area.height;

console.log("A: a small party in a roomy area");
{
  const area = { x: 200, y: 300, width: 400, height: 200 };
  const tokens = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const spots = arrivalSpots({ area, gridSize: gs, tokens });
  check("one spot per token, in the order given", spots.map((s) => s.id).join() === "a,b,c");
  check("side by side along the top row", spots.map((s) => `${s.x},${s.y}`).join(" ") === "200,300 300,300 400,300", spots.map((s) => `${s.x},${s.y}`).join(" "));
  check("all on the grid", spots.every((s) => s.x % gs === 0 && s.y % gs === 0));
  check("all inside the area", spots.every((s) => inArea(s, area)));
  check("no two on one square", !squares(spots, tokens).clash);
}

console.log("B: an area drawn off the grid");
{
  const area = { x: 130, y: 70, width: 330, height: 140 };
  const spots = arrivalSpots({ area, gridSize: gs, tokens: [{ id: "a" }, { id: "b" }] });
  check("starts on the first whole square inside", spots[0].x === 200 && spots[0].y === 100, JSON.stringify(spots[0]));
  check("snapped and inside", spots.every((s) => s.x % gs === 0 && s.y % gs === 0 && inArea(s, area)));
}

console.log("C: squares already taken are skipped");
{
  const area = { x: 0, y: 0, width: 300, height: 100 };
  const spots = arrivalSpots({ area, gridSize: gs, tokens: [{ id: "a" }, { id: "b" }], occupied: [{ x: 0, y: 0, width: 100, height: 100 }] });
  check("the taken first square is passed over", spots[0].x === 100 && spots[1].x === 200);
}

console.log("D: a large token goes first, the rest fit around it");
{
  const area = { x: 0, y: 0, width: 400, height: 200 };
  const tokens = [{ id: "s1" }, { id: "big", width: 2, height: 2 }, { id: "s2" }];
  const spots = arrivalSpots({ area, gridSize: gs, tokens });
  check("the large token takes the corner", spots[1].x === 0 && spots[1].y === 0);
  check("no overlap", !squares(spots, tokens).clash);
  check("everyone inside", inArea(spots[0], area) && inArea(spots[1], area, 2, 2) && inArea(spots[2], area));
}

console.log("E: more tokens than the area holds");
{
  const area = { x: 500, y: 500, width: 200, height: 100 };
  const tokens = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}` }));
  const spots = arrivalSpots({ area, gridSize: gs, tokens });
  const { clash } = squares(spots, tokens);
  check("still no two on one square", !clash);
  check("the first two fill the area", inArea(spots[0], area) && inArea(spots[1], area));
  check("the rest stand just outside, one ring out", spots.slice(2).every((s) => s.x >= 400 && s.x <= 700 && s.y >= 400 && s.y <= 600 && !inArea(s, area)));
  check("none marked as overlapping", spots.every((s) => !s.overlap));
}

console.log("F: an area smaller than one square");
{
  const spots = arrivalSpots({ area: { x: 210, y: 210, width: 30, height: 30 }, gridSize: gs, tokens: [{ id: "a" }] });
  check("one square is still used", spots.length === 1 && Number.isFinite(spots[0].x) && spots[0].x % gs === 0);
}

console.log("G: no room anywhere within the search");
{
  const spots = arrivalSpots({ area: { x: 0, y: 0, width: 100, height: 100 }, gridSize: gs, tokens: [{ id: "a" }], occupied: [{ x: -1000, y: -1000, width: 3000, height: 3000 }], maxRings: 2 });
  check("placed on the first square and marked overlap", spots[0].x === 0 && spots[0].y === 0 && spots[0].overlap === true);
}

console.log("H: a grid that doesn't start at zero");
{
  const spots = arrivalSpots({ area: { x: 50, y: 50, width: 200, height: 100 }, gridSize: gs, tokens: [{ id: "a" }, { id: "b" }], origin: { x: 50, y: 50 } });
  check("snaps to the shifted grid", spots[0].x === 50 && spots[1].x === 150 && spots[0].y === 50);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
