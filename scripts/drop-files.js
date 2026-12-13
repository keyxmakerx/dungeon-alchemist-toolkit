/**
 * Deciding what a drag from the desktop is, for the folder-drop import. Pure
 * (no Foundry, no DOM), so it is unit-tested.
 */

import { collectFloorPairs } from "./floor-grouping.js";

/**
 * Whether something being dragged in from the desktop could be a Dungeon
 * Alchemist export. While a drag is in the air a browser tells only each
 * item's kind and type: a folder is a file with no type, and an export dragged
 * as loose files is pictures or videos together with .json files, and the
 * one-file Foundry V14 export is a single .json. Anything else (one picture
 * for a tile, a PDF, several loose .json files) is left alone.
 *
 * @param {{kind:string, type:string}[]} items
 * @returns {boolean}
 */
export function looksLikeExportDrag(items) {
  const files = (items ?? []).filter((i) => i?.kind === "file");
  if (!files.length) return false;
  if (files.some((i) => !i.type)) return true;
  const hasJson = files.some((i) => /json/i.test(i.type));
  const hasMedia = files.some((i) => /^(image|video)\//i.test(i.type));
  if (files.length === 1 && hasJson) return true;
  return hasJson && hasMedia;
}

/**
 * From a list of file names, the ones that make up floors: each floor's .json
 * and the one picture or video paired with it. Stray files are left behind.
 *
 * @param {string[]} names
 * @returns {string[]}
 */
export function exportFileNames(names) {
  const out = [];
  for (const pair of collectFloorPairs(names ?? [])) out.push(pair.json, pair.media);
  return out;
}

/**
 * Which kind of export a list of file names holds: "floors" when pictures and
 * .json files pair up (that wins, as before), "scene" when there are no pairs
 * and exactly one .json (the one-file Foundry V14 export), else null. Whether
 * that one .json really is a scene is checked by reading it.
 *
 * @param {string[]} names
 * @returns {"floors"|"scene"|null}
 */
export function exportKind(names) {
  const list = (names ?? []).map(String);
  if (collectFloorPairs(list).length) return "floors";
  const jsons = list.filter((n) => /\.json$/i.test(n));
  return jsons.length === 1 ? "scene" : null;
}

/**
 * A folder name that is safe to create inside the world, keeping it readable
 * because the scene may be named after it.
 *
 * @param {string} name
 * @returns {string}
 */
export function safeFolderName(name) {
  const clean = String(name ?? "")
    .replace(/[\\/:*?"<>|#%]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return clean || "Dungeon Alchemist map";
}
