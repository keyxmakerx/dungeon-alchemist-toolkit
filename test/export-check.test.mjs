/**
 * Unit tests for spotting export data the importer doesn't understand, and for
 * measuring how see-through a floor picture is.
 *
 * Runs against the real module (scripts/export-check.js), which is pure.
 *
 *   Run:  node test/export-check.test.mjs
 */

import { readFileSync, readdirSync } from "node:fs";
import { unknownExportKeys, unknownSceneKeys, seeThroughShare, SEE_THROUGH_MIN } from "../scripts/export-check.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("A: export data the importer doesn't read");
{
  const demoDir = new URL("../assets/demo/", import.meta.url);
  const demo = readdirSync(demoDir).filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(new URL(f, demoDir), "utf8")));
  check("the sample export has nothing unknown", demo.length === 5 && same(unknownExportKeys(demo), []), JSON.stringify(unknownExportKeys(demo)));

  const base = { name: "M_01", width: 100, height: 100, grid: 50, walls: [], lights: [] };
  check("a new floor key is reported", same(unknownExportKeys([{ ...base, layers: [] }]), ["floor.layers"]));
  check("a new wall key is reported", same(unknownExportKeys([{ ...base, walls: [{ c: [0, 0, 1, 1], dir: 1 }] }]), ["wall.dir"]));
  check("a new light key is reported", same(unknownExportKeys([{ ...base, lights: [{ x: 1, y: 1, animation: "torch" }] }]), ["light.animation"]));
  check("each key is listed once, sorted, across floors",
    same(unknownExportKeys([{ ...base, weather: "rain" }, { ...base, weather: "fog", layers: 2 }]), ["floor.layers", "floor.weather"]));
  check("a foreground picture counts, since it is dropped", same(unknownExportKeys([{ ...base, foreground: "roof.webp" }]), ["floor.foreground"]));
  check("a null foreground and img do not", same(unknownExportKeys([{ ...base, foreground: null, img: null }]), []));
  check("a non-zero grid shift counts", same(unknownExportKeys([{ ...base, shiftX: 12, shiftY: 0 }]), ["floor.shiftX"]));
  check("junk entries are skipped, not thrown on",
    same(unknownExportKeys([null, 3, { ...base, walls: [null, "x"], lights: "nope" }]), []));
  check("no floors, nothing to report", same(unknownExportKeys(undefined), []));
}

console.log("B: how see-through a picture is");
{
  const px = (...alphas) => alphas.flatMap((a) => [0, 0, 0, a]);
  check("a solid picture is 0", seeThroughShare(px(255, 255, 255, 255)) === 0);
  check("half clear is 0.5", seeThroughShare(px(0, 0, 255, 255)) === 0.5);
  check("soft edges at half alpha or more count as solid", seeThroughShare(px(128, 200, 255, 127)) === 0.25);
  check("empty data is 0", seeThroughShare([]) === 0 && seeThroughShare(undefined) === 0);
  check("a stray clear pixel in a big picture stays under the threshold",
    seeThroughShare(px(0, ...new Array(199).fill(255))) < SEE_THROUGH_MIN);
}

console.log("C: the one-file scene export");
{
  const scene = JSON.parse(readFileSync(new URL("./fixtures/lions-gate-trimmed.json", import.meta.url), "utf8"));
  check("Lions Gate has nothing the importer misses", unknownSceneKeys(scene).length === 0, JSON.stringify(unknownSceneKeys(scene)));
  const more = structuredClone(scene);
  more.tiles = [];
  more.walls[0].threshold = {};
  more.regions[0].behaviors.push({ type: "teleportToken" });
  more.shiftX = 3;
  check("new data is named", JSON.stringify(unknownSceneKeys(more)) === JSON.stringify(["behavior.teleportToken", "scene.shiftX", "scene.tiles", "wall.threshold"]), JSON.stringify(unknownSceneKeys(more)));
  check("not an object gives none", unknownSceneKeys(null).length === 0 && unknownSceneKeys([]).length === 0);
}

console.log(`\n${failed ? "FAILED" : "ALL PASS"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
