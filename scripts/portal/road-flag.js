/**
 * The road flag: what each end of a road between two scenes carries, and how it
 * is read back. Pure (no Foundry calls; tested in test/road-flag.test.mjs).
 *
 * A flag is written by the GM but read by every client, and a world can hold a
 * hand-edited or older value, so it is always read through `readRoadFlag`,
 * which keeps only known fields with sane values.
 */

/** How a road moves people: wait for the whole party, or each token at once. */
export const ROAD_MODES = ["gather", "own"];
export const DEFAULT_ROAD_MODE = "gather";

/** Longest sign text kept; a sign is a short line over the map. */
export const ROAD_LABEL_MAX = 80;

/** Most token ids remembered as "just arrived" on one end. */
const ARRIVED_MAX = 100;

/** Foundry document ids are short alphanumeric strings. */
const ID = /^[A-Za-z0-9]{1,64}$/;
const isId = (v) => typeof v === "string" && ID.test(v);

/**
 * Read a road flag, or null when it isn't one. Unknown fields are dropped and
 * bad values fall back to defaults; a missing other end is kept as null so the
 * Level Manager can say the road is broken instead of hiding it.
 *
 * @param {unknown} raw
 * @returns {{linkId:string, mode:string, role:"entrance"|"destination", twoWay:boolean,
 *   label:string, toScene:string|null, toRegion:string|null, arrived:string[]}|null}
 */
export function readRoadFlag(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!isId(raw.linkId)) return null;
  const arrived = Array.isArray(raw.arrived) ? [...new Set(raw.arrived.filter(isId))].slice(0, ARRIVED_MAX) : [];
  return {
    linkId: raw.linkId,
    mode: ROAD_MODES.includes(raw.mode) ? raw.mode : DEFAULT_ROAD_MODE,
    role: raw.role === "destination" ? "destination" : "entrance",
    twoWay: typeof raw.twoWay === "boolean" ? raw.twoWay : true,
    label: typeof raw.label === "string" ? raw.label.trim().slice(0, ROAD_LABEL_MAX) : "",
    toScene: isId(raw.toScene) ? raw.toScene : null,
    toRegion: isId(raw.toRegion) ? raw.toRegion : null,
    arrived
  };
}

/**
 * The two flags of a new road, in the shape `readRoadFlag` gives back. The
 * first end is where the party sets off; the second is where it arrives, and
 * leads back only when `twoWay`.
 *
 * @param {object} p
 * @param {string} p.linkId
 * @param {string} [p.mode]
 * @param {boolean} [p.twoWay]
 * @param {{sceneId:string, regionId:string, label?:string}} p.from
 * @param {{sceneId:string, regionId:string, label?:string}} p.to
 * @returns {[object, object]}
 */
export function roadFlagPair({ linkId, mode = DEFAULT_ROAD_MODE, twoWay = true, from, to }) {
  const base = { linkId, mode, twoWay, arrived: [] };
  const a = readRoadFlag({ ...base, role: "entrance", label: from?.label ?? "", toScene: to?.sceneId, toRegion: to?.regionId });
  const b = readRoadFlag({ ...base, role: "destination", label: to?.label ?? "", toScene: from?.sceneId, toRegion: from?.regionId });
  if (!a || !b) throw new Error("A road needs a link id and both of its ends.");
  return [a, b];
}

/**
 * Whether walking onto this end takes anyone anywhere: the setting-off end
 * always does, the arrival end only when the road leads back, and neither does
 * once its other end is unknown.
 *
 * @param {object|null} flag  A flag from `readRoadFlag`.
 * @returns {boolean}
 */
export function roadLeadsOn(flag) {
  if (!flag || !flag.toScene || !flag.toRegion) return false;
  return flag.role === "entrance" || flag.twoWay === true;
}
