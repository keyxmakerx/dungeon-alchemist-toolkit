/**
 * Unit tests for what an imported window does (scripts/windows.js, pure).
 *
 *   Run:  node test/windows.test.mjs
 */

import {
  isSeeThroughBarrier, floorWindows, shuttersOf, orphanShutters, windowMode, sharedMode, windowChanges, WINDOW_MODES
} from "../scripts/windows.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}
const M = "dungeon-alchemist-toolkit";
const wall = (id, over = {}) => ({ _id: id, c: [0, 0, 100, 0], move: 20, sight: 20, light: 20, door: 0, levels: ["L1"], flags: {}, ...over });
const win = (id, over = {}) => wall(id, { sight: 0, light: 0, ...over });
const flaggedSolid = (id) => wall(id, { flags: { [M]: { window: true } } });
const shutter = (id, of) => wall(id, { door: 1, ds: 0, flags: { [M]: { shutterOf: of } } });

console.log("A: which walls are windows");
{
  check("stops movement but not sight", isSeeThroughBarrier(win("w")));
  check("a solid wall is not", !isSeeThroughBarrier(wall("s")));
  check("a door is not", !isSeeThroughBarrier(win("d", { door: 1 })));
  check("a wall that blocks nothing is not", !isSeeThroughBarrier(win("n", { move: 0 })));
  const walls = [win("w1"), flaggedSolid("w2"), wall("s"), win("other", { levels: ["L2"] }), shutter("sh", "w1"), win("set", { levels: new Set(["L1"]) })];
  const ids = floorWindows(walls, "L1", M).map((w) => w._id).join();
  check("a window made solid is still found by its flag, shutters are not windows, other floors are left out",
    ids === "w1,w2,set", ids);
  check("shutters are matched to their windows", shuttersOf(walls, ["w1"], M).map((w) => w._id).join() === "sh");
  check("no walls gives no windows", floorWindows(undefined, "L1", M).length === 0);
}

console.log("B: reading a window's mode back");
{
  check("see-through", windowMode(win("w"), false) === "see");
  check("up close", windowMode(win("w", { sight: 30 }), false) === "close");
  check("solid", windowMode(flaggedSolid("w"), false) === "solid");
  check("limited counts as solid", windowMode(win("w", { sight: 10 }), false) === "solid");
  check("a shutter wins", windowMode(win("w"), true) === "shutters");
  check("all the same", sharedMode([win("a"), win("b")], [], M) === "see");
  check("mixed gives none", sharedMode([win("a"), flaggedSolid("b")], [], M) === null);
  check("all shuttered", sharedMode([win("a")], [shutter("s", "a")], M) === "shutters");
  check("no windows gives none", sharedMode([], [], M) === null);
}

console.log("C: the writes for each mode");
{
  const ws = [win("a"), win("b")];
  const close = windowChanges(ws, [], "close", { moduleId: M, upClose: 5 });
  check("up close uses proximity sight within one square, light still passes",
    close.update.every((u) => u.sight === 30 && u.light === 0 && u["threshold.sight"] === 5), JSON.stringify(close.update));
  check("every changed window gets the window flag", close.update.every((u) => u[`flags.${M}.window`] === true));
  const solid = windowChanges(ws, [], "solid", { moduleId: M });
  check("solid blocks sight and light", solid.update.every((u) => u.sight === 20 && u.light === 20));
  const sh = windowChanges(ws, [shutter("old", "a")], "shutters", { moduleId: M });
  check("shutters keep the window see-through", sh.update.every((u) => u.sight === 0 && u.light === 0));
  check("a closed door is laid only over windows without one",
    sh.create.length === 1 && sh.create[0].flags[M].shutterOf === "b" && sh.create[0].door === 1 && sh.create[0].ds === 0 && sh.create[0].sight === 20,
    JSON.stringify(sh.create));
  check("the shutter sits on the window's line and floor", sh.create[0].c.join() === "0,0,100,0" && sh.create[0].levels.join() === "L1");
  check("the shutter's line is a copy", sh.create[0].c !== ws[1].c);
  const back = windowChanges(ws, [shutter("old", "a")], "see", { moduleId: M });
  check("leaving shutters removes their doors", back.remove.join() === "old" && back.create.length === 0);
  check("shutters for windows not being changed are left alone",
    windowChanges([win("b")], [shutter("old", "a")], "solid", { moduleId: M }).remove.length === 0);
  const twice = [shutter("s1", "a"), shutter("s2", "a")];
  check("leaving shutters removes every door on a window", windowChanges([win("a")], twice, "see", { moduleId: M }).remove.join() === "s1,s2");
  const again = windowChanges([win("a")], twice, "shutters", { moduleId: M });
  check("choosing shutters again keeps one door and removes the spare", again.remove.join() === "s2" && again.create.length === 0, JSON.stringify(again));
  check("a shutter whose window is gone is found",
    orphanShutters([win("a"), shutter("s1", "a"), shutter("lost", "gone")], M).map((w) => w._id).join() === "lost");
  let threw = false;
  try { windowChanges(ws, [], "glass", { moduleId: M }); } catch (_) { threw = true; }
  check("an unknown mode is refused", threw);
  check("four modes, in order", WINDOW_MODES.join() === "see,close,solid,shutters");
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
