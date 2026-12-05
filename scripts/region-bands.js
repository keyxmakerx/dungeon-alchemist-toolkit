/**
 * Which Regions follow a floor when its height changes (pure; tested in
 * test/region-bands.test.mjs).
 *
 * A Region keeps its own elevation, copied from its floor when it was made
 * (stair ends do this). If the floor moves and the Region doesn't, a token
 * standing on the floor can be outside the Region's range, and the stair
 * stops working. So a Region bound to that floor alone moves with it:
 * one that spans the whole floor takes the new range, and one inside the
 * floor keeps its place relative to the floor's bottom. A Region bound to
 * several floors, or reaching outside this one, was set up on purpose and is
 * left alone.
 */

const finite = (v) => typeof v === "number" && Number.isFinite(v);

/** A level set (Set, array or iterable) as an array of ids. */
function idsOf(levels) {
  if (!levels) return [];
  if (Array.isArray(levels)) return levels;
  if (levels instanceof Set) return [...levels];
  if (typeof levels.values === "function") return [...levels.values()];
  return [];
}

/**
 * Region updates for one floor's height change.
 *
 * @param {{_id?:string, id?:string, levels:any, elevation?:{bottom?:number, top?:number}}[]} regions
 * @param {string} levelId
 * @param {{bottom:number, top:number}} from  The floor's range before.
 * @param {{bottom:number, top:number}} to    The floor's range after.
 * @returns {{_id:string, elevation:{bottom:number, top:number}}[]}
 */
export function regionBandChanges(regions, levelId, from, to) {
  if (![from?.bottom, from?.top, to?.bottom, to?.top].every(finite)) return [];
  if (from.bottom === to.bottom && from.top === to.top) return [];
  const out = [];
  for (const r of regions ?? []) {
    const id = r?._id ?? r?.id;
    if (!id) continue;
    const ids = idsOf(r.levels);
    if (ids.length !== 1 || ids[0] !== levelId) continue;
    const b = r.elevation?.bottom, t = r.elevation?.top;
    if (!finite(b) || !finite(t)) continue;
    if (b === from.bottom && t === from.top) {
      out.push({ _id: id, elevation: { bottom: to.bottom, top: to.top } });
      continue;
    }
    if (b < from.bottom || t > from.top) continue;
    const shift = to.bottom - from.bottom;
    const bottom = Math.min(Math.max(b + shift, to.bottom), to.top);
    const top = Math.min(Math.max(t + shift, bottom), to.top);
    if (bottom !== b || top !== t) out.push({ _id: id, elevation: { bottom, top } });
  }
  return out;
}
