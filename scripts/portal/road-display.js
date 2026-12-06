/**
 * What people see while a party gathers at a road: which message each person
 * gets, and how strongly the road area glows at a given moment. Pure (no
 * Foundry calls; tested in test/road-display.test.mjs). Messages come back as
 * a language key and its data, so the wording stays in lang/en.json.
 */

/** Slowest and fastest pulse allowed. Never more than three flashes a second. */
export const PULSE_MS = 1200;
export const PULSE_MIN_MS = 1000 / 3;

/**
 * Who is looking: the GM, a player with a token waiting on the road, or anyone
 * else on that scene.
 *
 * @param {{isGM:boolean, ownsWaiting:boolean}} p
 * @returns {"gm"|"waiting"|"other"}
 */
export function viewerKind({ isGM, ownsWaiting }) {
  if (isGM) return "gm";
  return ownsWaiting ? "waiting" : "other";
}

/**
 * At most `max` names, with how many more were left out, so a long party
 * still fits on one line.
 *
 * @param {string[]} names
 * @param {number} [max=3]
 * @returns {{shown:string[], more:number}}
 */
export function shortNames(names, max = 3) {
  const list = (names ?? []).map((n) => String(n ?? "").trim()).filter(Boolean);
  if (list.length <= max) return { shown: list, more: 0 };
  return { shown: list.slice(0, max), more: list.length - max };
}

/**
 * The message for one person about one road, or null when nobody waits there.
 * With no GM connected nobody can travel, and players are told so. The line
 * for others names who waits, so one name gets its own wording ("K is
 * waiting", "K and M are waiting").
 *
 * @param {object} p
 * @param {"gm"|"waiting"|"other"} p.viewer
 * @param {number} p.waiting     Party tokens on the road.
 * @param {number} p.party       Party tokens on the scene.
 * @param {string} p.names       Who is waiting, already joined into words.
 * @param {string} p.road        The scene the road leads to.
 * @param {boolean} p.gmPresent
 * @returns {{key:string, data:object}|null}
 */
export function roadMessage({ viewer, waiting, party, names, road, gmPresent }) {
  if (!(waiting > 0)) return null;
  const data = { count: waiting, total: Math.max(waiting, party ?? 0), names: names ?? "", road: road ?? "" };
  if (viewer === "gm") return { key: "DAT.Road.MsgGM", data };
  const noGM = gmPresent ? "" : "NoGM";
  if (viewer === "waiting") return { key: `DAT.Road.MsgYou${noGM}`, data };
  return { key: `DAT.Road.MsgOthers${waiting === 1 ? "One" : ""}${noGM}`, data };
}

/**
 * How opaque the road's glow is at time `ms`: a slow rise and fall between
 * `low` and `high`. With reduced motion asked for it holds steady between the
 * two. A period shorter than three flashes a second is slowed to that.
 *
 * @param {number} ms
 * @param {{reduced?:boolean, periodMs?:number, low?:number, high?:number}} [opts]
 * @returns {number}
 */
export function pulseAlpha(ms, { reduced = false, periodMs = PULSE_MS, low = 0.15, high = 0.55 } = {}) {
  if (reduced) return (low + high) / 2;
  const period = Math.max(PULSE_MIN_MS, Number.isFinite(periodMs) ? periodMs : PULSE_MS);
  const phase = ((Number.isFinite(ms) ? ms : 0) % period) / period;
  return low + (high - low) * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase));
}
