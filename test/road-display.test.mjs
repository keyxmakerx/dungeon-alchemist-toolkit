/**
 * Unit tests for what people see while a party gathers at a road
 * (scripts/portal/road-display.js), which is pure: who gets which message,
 * short name lists, and a glow that never flashes faster than three times a
 * second and holds steady for reduced motion.
 *
 *   Run:  node test/road-display.test.mjs
 */

import { viewerKind, shortNames, roadMessage, pulseAlpha, PULSE_MS, PULSE_MIN_MS } from "../scripts/portal/road-display.js";

let passed = 0, failed = 0;
function check(label, cond, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}  ${detail}`); }
}

console.log("A: who is looking");
{
  check("a GM is the GM even with a token on the road", viewerKind({ isGM: true, ownsWaiting: true }) === "gm");
  check("a player with a token on the road", viewerKind({ isGM: false, ownsWaiting: true }) === "waiting");
  check("anyone else", viewerKind({ isGM: false, ownsWaiting: false }) === "other");
}

console.log("B: short name lists");
{
  check("three or fewer: all shown", shortNames(["K", "M", "J"]).shown.join() === "K,M,J" && shortNames(["K"]).more === 0);
  const s = shortNames(["A", "B", "C", "D", "E"]);
  check("five: three shown, two more", s.shown.join() === "A,B,C" && s.more === 2);
  check("blank names are left out", shortNames(["A", " ", null]).shown.join() === "A");
}

console.log("C: which message");
{
  const base = { waiting: 2, party: 3, names: "K and M", road: "Saltreach Docks", gmPresent: true };
  check("nobody waiting: no message", roadMessage({ ...base, viewer: "other", waiting: 0 }) === null);
  const you = roadMessage({ ...base, viewer: "waiting" });
  check("on the road: waiting for the others, with counts", you.key === "DAT.Road.MsgYou" && you.data.count === 2 && you.data.total === 3);
  const other = roadMessage({ ...base, viewer: "other" });
  check("elsewhere on the scene: who waits and where", other.key === "DAT.Road.MsgOthers" && other.data.names === "K and M" && other.data.road === "Saltreach Docks");
  check("the GM gets the GM line", roadMessage({ ...base, viewer: "gm" }).key === "DAT.Road.MsgGM");
  check("no GM connected: players are told", roadMessage({ ...base, viewer: "waiting", gmPresent: false }).key === "DAT.Road.MsgYouNoGM"
    && roadMessage({ ...base, viewer: "other", gmPresent: false }).key === "DAT.Road.MsgOthersNoGM");
  check("one waiting: its own wording for others", roadMessage({ ...base, viewer: "other", waiting: 1, names: "K" }).key === "DAT.Road.MsgOthersOne"
    && roadMessage({ ...base, viewer: "other", waiting: 1, gmPresent: false }).key === "DAT.Road.MsgOthersOneNoGM");
  check("one waiting: the player on the road reads the same line", roadMessage({ ...base, viewer: "waiting", waiting: 1 }).key === "DAT.Road.MsgYou");
  check("the total never reads lower than the count", roadMessage({ ...base, viewer: "waiting", party: 1 }).data.total === 2);
}

console.log("D: the glow");
{
  check("the default pulse is slow (1 to 1.5 seconds)", PULSE_MS >= 1000 && PULSE_MS <= 1500);
  const lo = pulseAlpha(0), hi = pulseAlpha(PULSE_MS / 2);
  check("starts dim and peaks halfway", lo < hi && Math.abs(lo - 0.15) < 1e-9 && Math.abs(hi - 0.55) < 1e-9, `${lo} ${hi}`);
  check("repeats each period", Math.abs(pulseAlpha(PULSE_MS * 3 + 100) - pulseAlpha(100)) < 1e-9);
  check("reduced motion: steady at every moment", pulseAlpha(0, { reduced: true }) === pulseAlpha(400, { reduced: true }));
  check("a period asked for too fast is slowed to three a second",
    Math.abs(pulseAlpha(PULSE_MIN_MS / 2, { periodMs: 50 }) - 0.55) < 1e-9 && PULSE_MIN_MS >= 1000 / 3);
  check("stays within its range", [0, 123, 456, 789, 1100].every((ms) => { const a = pulseAlpha(ms); return a >= 0.15 - 1e-9 && a <= 0.55 + 1e-9; }));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
