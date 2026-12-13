/**
 * What in a Dungeon Alchemist export the importer doesn't understand yet
 * (pure, Foundry-free; tested in test/export-check.test.mjs).
 *
 * Dungeon Alchemist adds export data without notice, and the importer reads
 * only the keys below. Anything else is reported rather than silently dropped,
 * so a GM sees that something didn't come across and the console shows what.
 */

/** Floor JSON keys the importer reads, or knows it can skip. */
export const KNOWN_FLOOR_KEYS = new Set([
  "name", "width", "height", "grid", "shiftX", "shiftY", "gridDistance", "gridUnits",
  "padding", "gridColor", "gridAlpha", "globalLight", "darkness", "lights", "walls",
  "img", "foreground"
]);
export const KNOWN_WALL_KEYS = new Set(["c", "move", "sense", "sound", "door"]);
export const KNOWN_LIGHT_KEYS = new Set(["x", "y", "dim", "bright", "tintColor", "tintAlpha"]);

/**
 * Keys on these floors, their walls or their lights that the importer doesn't
 * know. Known keys holding a value the importer would ignore count too: a
 * non-null `img` or `foreground`, or a non-zero grid shift.
 *
 * @param {object[]} floors  Parsed floor JSON objects.
 * @returns {string[]}  Sorted, unique, e.g. ["floor.layers", "wall.dir"].
 */
export function unknownExportKeys(floors) {
  const out = new Set();
  const scan = (obj, known, prefix) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
    for (const k of Object.keys(obj)) if (!known.has(k)) out.add(`${prefix}.${k}`);
  };
  for (const f of floors ?? []) {
    if (!f || typeof f !== "object") continue;
    scan(f, KNOWN_FLOOR_KEYS, "floor");
    for (const k of ["img", "foreground"]) if (f[k] != null && f[k] !== "") out.add(`floor.${k}`);
    for (const k of ["shiftX", "shiftY"]) if (Number.isFinite(f[k]) && f[k] !== 0) out.add(`floor.${k}`);
    if (Array.isArray(f.walls)) for (const w of f.walls) scan(w, KNOWN_WALL_KEYS, "wall");
    if (Array.isArray(f.lights)) for (const l of f.lights) scan(l, KNOWN_LIGHT_KEYS, "light");
  }
  return [...out].sort();
}

/**
 * Share of pixels that are see-through, from canvas RGBA data. A pixel counts
 * when its alpha is under half, so soft anti-aliased edges don't.
 *
 * @param {ArrayLike<number>} rgba  ImageData.data (4 bytes per pixel).
 * @returns {number}  0..1; 0 for empty input.
 */
export function seeThroughShare(rgba) {
  const n = Math.floor((rgba?.length ?? 0) / 4);
  if (!n) return 0;
  let clear = 0;
  for (let i = 3; i < n * 4; i += 4) if (rgba[i] < 128) clear++;
  return clear / n;
}

/**
 * Below this share a picture is treated as solid: a few clear pixels at the
 * border are an export artifact, not an opening to the floor below.
 */
export const SEE_THROUGH_MIN = 0.01;

/** Keys of the one-file scene export the importer reads, or knows it can skip. */
export const KNOWN_SCENE_KEYS = new Set([
  "name", "width", "height", "grid", "environment", "shiftX", "shiftY", "padding",
  "levels", "lights", "walls", "regions", "initialLevel", "_stats"
]);
export const KNOWN_SCENE_LEVEL_KEYS = new Set(["name", "_id", "elevation", "visibility", "background"]);
export const KNOWN_SCENE_WALL_KEYS = new Set(["levels", "c", "move", "light", "sound", "sight", "door", "ds"]);
export const KNOWN_SCENE_LIGHT_KEYS = new Set(["levels", "x", "y", "elevation", "config"]);
export const KNOWN_SCENE_REGION_KEYS = new Set(["_id", "name", "color", "shapes", "elevation", "levels", "behaviors"]);

/**
 * Data in a one-file scene export that the importer doesn't bring across, the
 * same way `unknownExportKeys` reports it for the per-floor export: unknown
 * keys, a stair behavior other than a floor change, and a grid shift.
 *
 * @param {object} doc  The parsed scene export.
 * @returns {string[]}  Sorted, unique, e.g. ["scene.tiles", "behavior.teleportToken"].
 */
export function unknownSceneKeys(doc) {
  const out = new Set();
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return [];
  const scan = (obj, known, prefix) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
    for (const k of Object.keys(obj)) if (!known.has(k)) out.add(`${prefix}.${k}`);
  };
  scan(doc, KNOWN_SCENE_KEYS, "scene");
  for (const k of ["shiftX", "shiftY"]) if (Number.isFinite(doc[k]) && doc[k] !== 0) out.add(`scene.${k}`);
  const each = (list, known, prefix) => { if (Array.isArray(list)) for (const o of list) scan(o, known, prefix); };
  each(doc.levels, KNOWN_SCENE_LEVEL_KEYS, "level");
  each(doc.walls, KNOWN_SCENE_WALL_KEYS, "wall");
  each(doc.lights, KNOWN_SCENE_LIGHT_KEYS, "light");
  each(doc.regions, KNOWN_SCENE_REGION_KEYS, "region");
  if (Array.isArray(doc.regions)) {
    for (const r of doc.regions) {
      for (const b of Array.isArray(r?.behaviors) ? r.behaviors : []) {
        if (b?.type && b.type !== "changeLevel") out.add(`behavior.${b.type}`);
      }
    }
  }
  return [...out].sort();
}
