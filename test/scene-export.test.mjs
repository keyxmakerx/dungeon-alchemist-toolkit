/**
 * Unit tests for reading Dungeon Alchemist's one-file Foundry V14 export: what
 * the file is, its floors, walls, lights and stairs, and turning its embedded
 * pictures into files. Runs against the real module (scripts/scene-export.js),
 * which is pure, and a trimmed copy of a real export (Lions Gate, 8 floors,
 * pictures shrunk to 46×39) in test/fixtures.
 *
 *   Run:  node test/scene-export.test.mjs
 */

import { readFileSync, readdirSync } from "node:fs";
import {
  isSceneExportHead, headHasEmbeddedPictures, isEmbedded, parseDataUri, base64ToBytes,
  embeddedBytes, readSceneExport, mapSceneWall, mapSceneLight, levelsVisibleBelow,
  stairwellsFromRegions, pictureFileName, sceneFileName, slimSceneExport
} from "../scripts/scene-export.js";
import { collectFloorPairs } from "../scripts/floor-grouping.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

const fixtureText = readFileSync(new URL("./fixtures/lions-gate-trimmed.json", import.meta.url), "utf8");
const fixture = () => JSON.parse(fixtureText);
const demoDir = new URL("../assets/demo/", import.meta.url);
const demoJsons = readdirSync(demoDir).filter((f) => f.endsWith(".json")).map((f) => readFileSync(new URL(f, demoDir), "utf8"));
const counter = () => { let n = 0; return () => `newid${String(++n).padStart(10, "0")}`; };

console.log("A: telling the file apart");
{
  const head = fixtureText.slice(0, 8192);
  check("the scene export's start is recognised", isSceneExportHead(head));
  check("its embedded pictures show in the first 8 KB", headHasEmbeddedPictures(head));
  check("no per-floor export is taken for a scene", demoJsons.length > 0 && demoJsons.every((j) => !isSceneExportHead(j.slice(0, 8192))));
  check("{} and [] are not scenes", !isSceneExportHead("{}") && !isSceneExportHead("[]") && !isSceneExportHead(""));
  const slim = JSON.stringify(slimSceneExport(fixture(), new Map()));
  check("a saved copy has no embedded pictures", !headHasEmbeddedPictures(slim) && isSceneExportHead(slim.slice(0, 8192)));
}

console.log("B: reading Lions Gate");
{
  const r = readSceneExport(fixture());
  const names = r.levels.map((l) => l.name);
  check("8 floors, bottom first", names.join(",") === "Layer_00,Layer_01,Layer_02,Layer_03,Layer_04,Layer_05,Layer_06,Layer_07", names.join(","));
  check("floor ids kept", r.levels[1]._id === "QzFJwA4xudXWtt8h");
  check("start floor is Layer_01", r.initialLevelId === "QzFJwA4xudXWtt8h");
  check("size and grid", r.width === 13800 && r.height === 11700 && r.grid.size === 150 && r.grid.distance === 5 && r.grid.units === "ft");
  check("every wall and light names a floor", r.walls.length === 69 && r.lights.length === 12 && r.problems.wallsSkipped === 0 && r.problems.lightsSkipped === 0);
  const ids = new Set(r.levels.map((l) => l._id));
  check("walls bound to known floors", r.walls.every((w) => ids.has(w.levelId)));
  check("all 31 stair areas come through", r.regions.length === 31);
  check("pictures still embedded", r.levels.every((l) => isEmbedded(l.src)));
}

console.log("C: bad data is skipped, not thrown");
{
  check("not an object", readSceneExport(null).levels.length === 0 && readSceneExport([]).levels.length === 0);
  check("levels not a list", readSceneExport({ levels: "x" }).levels.length === 0);
  const doc = {
    width: 100, height: 100, grid: { size: -5 },
    levels: [
      { _id: "AAAAAAAAAAAAAAAA", name: "Low", elevation: { bottom: 0, top: 10 } },
      { _id: "bad id", name: "Odd", elevation: { bottom: 10, top: 20 } },
      { _id: "AAAAAAAAAAAAAAAA", name: "Dup", elevation: { bottom: 20, top: 30 } },
      "junk"
    ],
    walls: [
      { levels: ["bad id"], c: [0, 0, 10, 10], move: 20, sight: 20, light: 20, sound: 20, door: 0, ds: 0 },
      { levels: ["AAAAAAAAAAAAAAAA"], c: [0, 0, NaN, 10] },
      { levels: ["nowhere"], c: [0, 0, 10, 10] },
      42
    ],
    lights: [{ levels: ["bad id"], x: 1, y: 2, config: {} }, { levels: ["bad id"], x: "1", y: 2 }],
    initialLevel: "nowhere"
  };
  const r = readSceneExport(doc, { newId: counter() });
  check("a junk floor is skipped", r.levels.length === 3 && r.problems.levelsSkipped === 1);
  check("an invalid id is replaced and its wall follows", r.levels[1]._id === "newid0000000001" && r.walls.length === 1 && r.walls[0].levelId === "newid0000000001");
  check("a duplicate id is replaced", r.levels[2]._id === "newid0000000002" && new Set(r.levels.map((l) => l._id)).size === 3);
  check("bad walls are counted", r.problems.wallsSkipped === 3);
  check("a light with a bad position is counted", r.lights.length === 1 && r.problems.lightsSkipped === 1);
  check("an unknown start floor falls back to the lowest", r.initialLevelId === "AAAAAAAAAAAAAAAA");
  check("a bad grid size is defaulted and said", r.grid.size === 100 && r.problems.gridDefaulted);
  const noEl = readSceneExport({ levels: [{ name: "x" }, { name: "y", elevation: { bottom: 5, top: 5 } }] }, { newId: counter() });
  check("missing heights get a range", noEl.levels.every((l) => l.top > l.bottom));
}

console.log("D: walls");
{
  const base = { c: [0, 0, 10, 0], move: 20, sight: 20, light: 20, sound: 20, door: 0, ds: 0 };
  const w = (o) => mapSceneWall({ ...base, ...o }, "L1", { moduleId: "mod", doorTexture: "door.webp", doorSound: "woodBasic" });
  check("a plain wall keeps its values", JSON.stringify(w({})) === JSON.stringify({ c: [0, 0, 10, 0], move: 20, sight: 20, light: 20, sound: 20, door: 0, ds: 0, levels: ["L1"] }));
  check("movement 10 becomes a full block on v14", w({ move: 10, sight: 10, light: 10, sound: 10 }).move === 20);
  check("limited sight stays limited", w({ sight: 10 }).sight === 10);
  check("movement 10 stays when this Foundry has it", mapSceneWall({ ...base, move: 10 }, "L1", { moduleId: "m", moveTypes: [0, 10, 20] }).move === 10);
  check("an unknown sense value blocks", w({ sight: 7 }).sight === 20);
  const win = w({ sight: 0, light: 0, sound: 0 });
  check("a see-through barrier is flagged a window", win.flags?.mod?.window === true);
  const door = w({ door: 1, ds: 1, sight: 20 });
  check("an open door stays open with the picked look and sound", door.ds === 1 && door.animation?.texture === "door.webp" && door.doorSound === "woodBasic" && !door.flags);
  check("a wall that isn't a door gets no door look", !w({}).animation && !w({}).doorSound);
  check("a bad door value is no door", w({ door: 9, ds: 1 }).door === 0 && w({ door: 9, ds: 1 }).ds === 0);
  check("bad ends give null", mapSceneWall({ c: [1, 2, 3] }, "L1", { moduleId: "m" }) === null);
}

console.log("E: lights");
{
  const l = mapSceneLight({ x: 5, y: 6, config: { dim: 25, bright: 12.5, color: "#FF9800", alpha: 3 } }, "L2", 20);
  check("position, floor and height", l.x === 5 && l.y === 6 && l.levels[0] === "L2" && l.elevation === 20);
  check("radii kept, alpha clamped, colour kept", l.config.dim === 25 && l.config.bright === 12.5 && l.config.alpha === 1 && l.config.color === "#ff9800");
  const bad = mapSceneLight({ x: 1, y: 1, config: { dim: -4, color: "red" } }, "L", 0);
  check("bad radius and colour dropped", bad.config.dim === 0 && bad.config.color === null);
  check("a bad position gives null", mapSceneLight({ x: 1 }, "L", 0) === null);
}

console.log("F: every floor shows the floors below");
{
  const v = levelsVisibleBelow(["a", "b", "c"]);
  check("lowest sees none, top sees all below", v.get("a").length === 0 && v.get("c").join() === "a,b");
}

console.log("G: stairs");
{
  const r = readSceneExport(fixture());
  const ids = r.levels.map((l) => l._id);
  const { stairwells, skipped } = stairwellsFromRegions(r.regions, ids);
  check("31 areas give 31 stairwells", stairwells.length === 31 && skipped === 0, `${stairwells.length}/${skipped}`);
  // Measured from the full Lions Gate export: how many stairwells join which floors.
  const table = [
    ["1-2", 11], ["2-3", 8], ["3-4", 3], ["4-5", 4], ["5-6", 1], ["6-7", 2], ["1-2-3-4-5-6", 2]
  ];
  const span = (sw) => sw.levelIds.map((id) => ids.indexOf(id)).join("-");
  for (const [key, count] of table) {
    check(`${count} stairwell(s) join floors ${key}`, stairwells.filter((sw) => span(sw) === key).length === count);
  }
  check("no stair reaches the grounds (Layer_00)", stairwells.every((sw) => !sw.levelIds.includes(ids[0])));
  const tower = stairwells.find((sw) => sw.levelIds.length === 6);
  check("a tower's five repeated rectangles give one footprint", Math.round(tower.rect.width) === 275 && Math.round(tower.rect.height) === 279);
  const first = r.regions[0].shapes[0];
  const sw0 = stairwells[0];
  check("a two-floor stair keeps its rectangle", sw0.rect.x === first.x && sw0.rect.width === first.width);

  const ok = { behaviors: [{ type: "changeLevel" }], levels: ["a", "b"], shapes: [{ type: "rectangle", x: 0, y: 0, width: 10, height: 10 }] };
  const cases = [
    [{ ...ok, behaviors: [{ type: "teleportToken" }] }, "not a floor change"],
    [{ ...ok, behaviors: [{ type: "changeLevel", disabled: true }] }, "a switched-off floor change"],
    [{ ...ok, levels: ["a"] }, "one floor"],
    [{ ...ok, levels: ["a", "zz"] }, "an unknown floor"],
    [{ ...ok, shapes: [{ type: "rectangle", x: NaN, y: 0, width: 10, height: 10 }] }, "a broken rectangle"],
    [{ ...ok, shapes: [{ type: "rectangle", x: 0, y: 0, width: 10, height: 10, hole: true }] }, "only a hole"],
    [{ ...ok, shapes: [{ type: "ellipse", x: 0, y: 0, radiusX: 4, radiusY: 4 }] }, "no rectangle"]
  ];
  for (const [region, why] of cases) {
    const out = stairwellsFromRegions([region], ["a", "b"]);
    check(`skipped: ${why}`, out.stairwells.length === 0 && out.skipped === 1);
  }
  const spread = stairwellsFromRegions([{ ...ok, shapes: [ok.shapes[0], { type: "rectangle", x: 20, y: 5, width: 10, height: 10 }] }], ["a", "b"]).stairwells[0];
  check("different rectangles give their bounding box", spread.rect.x === 0 && spread.rect.width === 30 && spread.rect.height === 15);
  const order = stairwellsFromRegions([{ ...ok, levels: ["b", "a"] }], ["a", "b"]).stairwells[0];
  check("a stairwell's floors come bottom-first", order.levelIds.join() === "a,b");
}

console.log("H: pictures");
{
  const r = readSceneExport(fixture());
  for (const l of r.levels.slice(0, 2)) {
    const pic = parseDataUri(l.src);
    const bytes = base64ToBytes(pic.base64, (s) => Buffer.from(s, "base64").toString("latin1"));
    const ref = Buffer.from(pic.base64, "base64");
    check(`${l.name}: a WebP that decodes byte for byte`, pic.ext === "webp" && pic.mime === "image/webp" && bytes.length === ref.length && Buffer.compare(Buffer.from(bytes), ref) === 0);
  }
  // Long enough to cross a 4 MiB slice, with padding at the end.
  const big = Buffer.alloc(3 * 1024 * 1024 + 2, 7);
  big[big.length - 1] = 200;
  const b64 = big.toString("base64");
  const out = base64ToBytes(b64, (s) => Buffer.from(s, "base64").toString("latin1"));
  check("a picture over one slice decodes whole", out.length === big.length && out[out.length - 1] === 200 && out[0] === 7);
  check("not a picture gives null", parseDataUri("data:text/html;base64,PGI+") === null && parseDataUri("http://x/y.png") === null && parseDataUri("data:image/png,raw") === null);
  check("png and jpeg are known", parseDataUri("data:image/png;base64,AAAA").ext === "png" && parseDataUri("data:image/jpeg;base64,AAAA").ext === "jpg");
  check("size of embedded pictures", embeddedBytes([{ src: "data:image/webp;base64,AAAA" }, { background: { src: "a.webp" } }]) === 3);
}

console.log("I: file names");
{
  const taken = new Set();
  const a = pictureFileName("Layer_00", 0, "webp", taken);
  const b = pictureFileName("Layer 00", 1, "webp", taken);
  const c = pictureFileName("", 2, "png", taken);
  check("kebab, unique, a fallback name", a === "layer-00.webp" && b === "layer-00-2.webp" && c === "floor-2.png", `${a} ${b} ${c}`);
  const scene = sceneFileName("Lions Gate");
  check("the scene file is named apart", scene === "lions-gate-scene.json");
  const folder = ["layer-00.webp", "layer-01.webp", scene].map((n) => `worlds/w/da-imported/Lions Gate/${n}`);
  check("the saved folder never pairs up into floors", collectFloorPairs(folder).length === 0);
}

console.log("J: the saved copy");
{
  const doc = fixture();
  const first = doc.levels[0]._id;
  const slim = slimSceneExport(doc, new Map([[first, "worlds/w/a.webp"]]));
  check("a saved floor points at its file", slim.levels[0].background.src === "worlds/w/a.webp");
  check("an unsaved floor has no picture, not the embedded one", slim.levels[1].background.src === null);
  const strip = (d) => JSON.stringify({ ...d, levels: d.levels.map((l) => ({ ...l, background: { ...l.background, src: "" } })) });
  check("nothing else changes", strip(slim) === strip(doc));
  check("the original is untouched", isEmbedded(doc.levels[0].background.src));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
