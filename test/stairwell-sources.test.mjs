/**
 * Unit tests for making whole stairwells at once, as the one-file export's
 * import and Adopt all do: one end per floor at the same rectangle, one link,
 * every end leading to every other. Runs against the real module
 * (scripts/portal/portal-core.js) with a stand-in Scene that records writes.
 *
 *   Run:  node test/stairwell-sources.test.mjs
 */

import { buildStairwellSources, createStairwells, convertLegacyStairs } from "../scripts/portal/portal-core.js";
import { stairwellsFromRegions } from "../scripts/scene-export.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

globalThis.game = { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } };
globalThis.ui = { notifications: { warn() {}, info() {}, error() {} } };
let ids = 0;
globalThis.foundry = { utils: { randomID: () => `id${++ids}` } };

const levels = [
  { _id: "L0", name: "Ground floor", elevation: { bottom: 0, top: 10 } },
  { _id: "L1", name: "Upper floor 1", elevation: { bottom: 11, top: 20 } },
  { _id: "L2", name: "Upper floor 2", elevation: { bottom: 21, top: 30 } }
];

/** A stand-in Scene: Regions are kept in a Map, and each can take behaviors. */
function standInScene({ failBehaviorOn = null } = {}) {
  const regions = new Map();
  const scene = {
    id: "S1",
    grid: { size: 150 },
    levels,
    regions: { get: (id) => regions.get(id), get contents() { return [...regions.values()]; } },
    async createEmbeddedDocuments(type, sources) {
      return sources.map((src) => {
        const id = src._id ?? `R${regions.size + 1}`;
        const region = {
          ...src, id, parent: scene, uuid: `Scene.S1.Region.${id}`, behaviors: [...(src.behaviors ?? [])],
          toObject() { return { ...src, _id: id, behaviors: this.behaviors }; },
          async createEmbeddedDocuments(_t, list) {
            if (failBehaviorOn && src.levels[0] === failBehaviorOn) throw new Error("refused");
            this.behaviors.push(...list);
            return list;
          }
        };
        regions.set(id, region);
        return region;
      });
    },
    async deleteEmbeddedDocuments(_type, list) { for (const id of list) regions.delete(id); return list; }
  };
  return { scene, regions };
}

const stairwells = [
  { levelIds: ["L0", "L1"], rect: { x: 10, y: 20, width: 100, height: 300 } },
  { levelIds: ["L0", "L1", "L2"], rect: { x: 500, y: 600, width: 150, height: 150 } }
];

console.log("A: the Region sources");
{
  let n = 0;
  const { scene } = standInScene();
  const { sources, groups } = buildStairwellSources(scene, stairwells, { label: "Stairs", newId: () => `link${++n}` });
  check("one end per floor", sources.length === 5 && groups[0].length === 2 && groups[1].length === 3);
  const tower = groups[1].map((i) => sources[i]);
  check("each end is on its own floor, at that floor's heights", tower.map((s) => s.levels[0]).join() === "L0,L1,L2" && tower[1].elevation.bottom === 11 && tower[1].elevation.top === 20);
  check("each end is named by its floor", tower[2].name === "Upper floor 2");
  check("same rectangle on every floor", tower.every((s) => s.shapes[0].x === 500 && s.shapes[0].width === 150));
  const flags = tower.map((s) => s.flags["dungeon-alchemist-toolkit"].portal);
  check("one link, entrance at the bottom, two-way", new Set(flags.map((f) => f.linkId)).size === 1 && flags[0].role === "entrance" && flags[1].role === "destination" && flags.every((f) => f.twoWay && f.mode === "stairs"));
  check("the two stairwells are separate links", sources[0].flags["dungeon-alchemist-toolkit"].portal.linkId !== flags[0].linkId);
  check("visible, stair colour", sources.every((s) => s.hidden === false && s.color === "#b0cc28"));
}

console.log("B: making them");
{
  const { scene, regions } = standInScene();
  const made = await createStairwells(scene, stairwells, { label: "Stairs" });
  check("both stairwells made", made.created === 2 && made.failed === 0 && regions.size === 5);
  const tower = [...regions.values()].filter((r) => r.shapes[0].x === 500);
  const dests = tower.map((r) => r.behaviors[0]?.system?.destinations ?? []);
  check("every end leads to every other, never itself", tower.every((r, i) => dests[i].length === 2 && !dests[i].includes(r.uuid) && tower.filter((o) => o !== r).every((o) => dests[i].includes(o.uuid))));
  check("the player picks where to go", tower.every((r) => r.behaviors[0].type === "teleportToken" && r.behaviors[0].system.choice === true));
}

console.log("C: a stairwell that can't be joined is taken away");
{
  const { scene, regions } = standInScene({ failBehaviorOn: "L2" });
  const made = await createStairwells(scene, stairwells, { label: "Stairs" });
  check("one made, one failed", made.created === 1 && made.failed === 1);
  check("only the joined stairwell's ends are left", regions.size === 2 && [...regions.values()].every((r) => r.shapes[0].x === 10));
}

console.log("D: Adopt all replaces floor-change stairs");
{
  const { scene, regions } = standInScene();
  const old = {
    name: "Stair Layer_01 ↔ Layer_02",
    levels: ["L0", "L2"],
    shapes: [{ type: "rectangle", x: 1, y: 2, width: 30, height: 40 }],
    behaviors: [{ type: "changeLevel", disabled: false }]
  };
  const lone = { name: "one floor", levels: ["L1"], shapes: old.shapes, behaviors: old.behaviors };
  await scene.createEmbeddedDocuments("Region", [{ ...old, _id: "OLD1" }, { ...lone, _id: "OLD2" }]);
  const out = await convertLegacyStairs(scene, stairwellsFromRegions, { label: "Stairs" });
  check("the two-floor one is replaced, the one-floor one is left", out.converted === 1 && out.skipped === 1 && !regions.has("OLD1") && regions.has("OLD2"));
  const added = [...regions.values()].filter((r) => r.flags?.["dungeon-alchemist-toolkit"]?.portal);
  check("two linked ends at the same place, named like every other stair", added.length === 2 && added.every((r) => r.shapes[0].x === 1 && r.flags["dungeon-alchemist-toolkit"].portal.label === "Stairs"));
}

console.log("E: Adopt all leaves alone what it would lose or misplace");
{
  const base = { levels: ["L0", "L1"], shapes: [{ type: "rectangle", x: 1, y: 2, width: 30, height: 40 }], behaviors: [{ type: "changeLevel", disabled: false }] };
  const turned = { ...base, shapes: [{ ...base.shapes[0], rotation: 45 }] };
  const extra = { ...base, behaviors: [...base.behaviors, { type: "executeMacro" }] };
  const poly = { ...base, shapes: [{ type: "polygon", points: [0, 0, 10, 0, 10, 10] }] };
  const out = stairwellsFromRegions([base, turned, extra, poly], ["L0", "L1"]);
  check("only the plain rectangle is taken; three skipped", out.stairwells.length === 1 && out.skipped === 3);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
