/**
 * Which floors are under a roof, as native "suppress weather" Regions. Pure, so
 * it can be tested without Foundry.
 *
 * A floor with another floor above it is covered; the top floor is open to the
 * sky. Each covered floor gets one Region bound to it alone, spanning the scene,
 * with Foundry's own suppressWeather behavior. Weather modules (Foundry's own,
 * Chronicle Sync's edge weather) read that native data, so no module has to
 * call another. Only Regions flagged as ours are ever changed or removed; one
 * the GM reshaped keeps its shape.
 */

/** Flag (under MODULE_ID) on a Region this module made to keep weather off a floor. */
export const SKY_COVER_FLAG = "skyCover";

function levelIds(levels) {
  if (!levels) return [];
  if (Array.isArray(levels)) return levels;
  if (typeof levels.values === "function") return [...levels.values()];
  return [];
}

/**
 * The Region writes that make the scene's roof cover match its floors.
 *
 * @param {object[]} levelsAsc  Floors bottom-first (`_id`, `name`, `elevation`).
 * @param {object[]} regions    The scene's Regions (`_id`, `levels`, `flags`).
 * @param {{x:number,y:number,width:number,height:number}} rect  The scene's area.
 * @param {object}   opts
 * @param {string}   opts.moduleId
 * @param {(floorName:string)=>string} [opts.nameFor]  The Region's name for a floor.
 * @returns {{create: object[], remove: string[]}}
 */
export function skyCoverPlan(levelsAsc, regions, rect, { moduleId, nameFor = (n) => `Roof over ${n}` } = {}) {
  const covered = (levelsAsc ?? []).slice(0, -1);
  const coveredIds = new Set(covered.map((l) => l._id));
  const ours = (regions ?? []).filter((r) => r.flags?.[moduleId]?.[SKY_COVER_FLAG] === true);

  const remove = [];
  const has = new Set();
  for (const r of ours) {
    const ids = levelIds(r.levels);
    const id = ids.length === 1 ? ids[0] : null;
    // One per floor: a second for the same floor, or one whose floor is now open or gone, goes.
    if (!id || !coveredIds.has(id) || has.has(id)) remove.push(r._id);
    else has.add(id);
  }

  const create = covered.filter((l) => !has.has(l._id)).map((l) => ({
    name: nameFor(l.name || ""),
    color: "#5b6b7f",
    shapes: [{ type: "rectangle", x: rect.x, y: rect.y, width: rect.width, height: rect.height, rotation: 0, hole: false }],
    elevation: { bottom: l.elevation?.bottom ?? 0, top: l.elevation?.top ?? 0 },
    levels: [l._id],
    behaviors: [{ type: "suppressWeather", name: nameFor(l.name || ""), system: {} }],
    flags: { [moduleId]: { [SKY_COVER_FLAG]: true } }
  }));

  return { create, remove };
}
