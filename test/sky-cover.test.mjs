/**
 * Unit tests for which floors keep weather off (scripts/sky-cover.js, pure).
 *
 *   Run:  node test/sky-cover.test.mjs
 */

import { skyCoverPlan, SKY_COVER_FLAG } from "../scripts/sky-cover.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}
const M = "dungeon-alchemist-toolkit";
const rect = { x: 100, y: 50, width: 800, height: 600 };
const L = (id, b, t, name = id) => ({ _id: id, name, elevation: { bottom: b, top: t } });
const three = [L("g", 0, 10, "Ground floor"), L("u", 11, 20), L("a", 21, 30)];
const ours = (id, levels) => ({ _id: id, levels, flags: { [M]: { [SKY_COVER_FLAG]: true } } });

console.log("A: a fresh building");
{
  const { create, remove } = skyCoverPlan(three, [], rect, { moduleId: M });
  check("every floor but the top is covered", create.map((r) => r.levels[0]).join() === "g,u", JSON.stringify(create.map((r) => r.levels)));
  check("nothing to remove", remove.length === 0);
  const r = create[0];
  check("the cover spans the scene", JSON.stringify(r.shapes[0]) === JSON.stringify({ type: "rectangle", x: 100, y: 50, width: 800, height: 600, rotation: 0, hole: false }));
  check("it sits in its floor's height range", r.elevation.bottom === 0 && r.elevation.top === 10);
  check("it uses Foundry's own suppress weather behaviour", r.behaviors.length === 1 && r.behaviors[0].type === "suppressWeather");
  check("it is flagged as ours", r.flags[M][SKY_COVER_FLAG] === true);
  check("it is named for its floor", r.name === "Roof over Ground floor", r.name);
  check("a name can be translated", skyCoverPlan(three, [], rect, { moduleId: M, nameFor: (n) => `Toit ${n}` }).create[0].name === "Toit Ground floor");
  check("a single floor stays open to the sky", skyCoverPlan([L("g", 0, 10)], [], rect, { moduleId: M }).create.length === 0);
  check("no floors gives nothing", skyCoverPlan([], [], rect, { moduleId: M }).create.length === 0);
}

console.log("B: keeping it in step");
{
  const kept = skyCoverPlan(three, [ours("rg", ["g"]), ours("ru", new Set(["u"]))], rect, { moduleId: M });
  check("covers already there are kept, not remade", kept.create.length === 0 && kept.remove.length === 0, JSON.stringify(kept));
  const topNow = skyCoverPlan(three.slice(0, 2), [ours("rg", ["g"]), ours("ru", ["u"])], rect, { moduleId: M });
  check("a floor that became the top loses its cover", topNow.remove.join() === "ru" && topNow.create.length === 0);
  const gone = skyCoverPlan(three, [ours("rx", ["x"]), ours("rg", ["g"])], rect, { moduleId: M });
  check("a cover for a removed floor goes, the missing one is made", gone.remove.join() === "rx" && gone.create.map((r) => r.levels[0]).join() === "u");
  const twice = skyCoverPlan(three, [ours("r1", ["g"]), ours("r2", ["g"]), ours("ru", ["u"])], rect, { moduleId: M });
  check("a second cover on one floor goes", twice.remove.join() === "r2");
  const multi = skyCoverPlan(three, [ours("rm", ["g", "u"])], rect, { moduleId: M });
  check("a cover bound to several floors is replaced by one each", multi.remove.join() === "rm" && multi.create.length === 2);
  const gm = { _id: "mine", levels: ["a"], flags: {} };
  check("a Region the GM drew is never touched", skyCoverPlan(three, [gm], rect, { moduleId: M }).remove.length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
