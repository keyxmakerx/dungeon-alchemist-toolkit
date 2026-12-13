/**
 * Dungeon Alchemist's one-file "Foundry V14" export (pure, Foundry-free;
 * tested in test/scene-export.test.mjs).
 *
 * That export is a whole Foundry Scene in one .json: floors (Scene Levels),
 * walls, lights and stair Regions, with every floor picture embedded as a
 * base64 data URI. The pictures are saved as files before anything is built,
 * because a scene that carries them is sent to every player on joining.
 * Everything here reads that file as untrusted data: bad entries are skipped
 * and counted, never thrown.
 */

import { isSeeThroughBarrier, WINDOW_FLAG } from "./windows.js";
import { toKebab } from "./floor-grouping.js";

/** How much of a file's start is read to tell what it is. */
export const HEAD_BYTES = 8192;

/**
 * Whether the start of a .json file is a Dungeon Alchemist scene export. The
 * per-floor export never has a `levels` list, so the two can't be confused.
 *
 * @param {string} text  The first few KB of the file.
 * @returns {boolean}
 */
export function isSceneExportHead(text) {
  const s = String(text ?? "");
  if (!/^\s*\{/.test(s)) return false;
  return /"levels"\s*:\s*\[\s*\{/.test(s) && /"elevation"\s*:/.test(s);
}

/**
 * Whether the start of a scene export already shows an embedded picture.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function headHasEmbeddedPictures(text) {
  return /"src"\s*:\s*"data:image\//.test(String(text ?? ""));
}

/** Whether a picture reference is embedded data rather than a file path. */
export function isEmbedded(src) {
  return typeof src === "string" && src.startsWith("data:");
}

/** Picture types a floor may be saved as; anything else is refused. */
const PICTURE_TYPES = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg" };

/**
 * Split an embedded picture into its type and base64 body.
 *
 * @param {string} uri
 * @returns {{mime:string, ext:string, base64:string}|null}  null for anything but a known picture type.
 */
export function parseDataUri(uri) {
  if (typeof uri !== "string" || !uri.startsWith("data:")) return null;
  const comma = uri.indexOf(",");
  if (comma < 0 || comma > 100) return null;
  const head = uri.slice(5, comma).toLowerCase();
  const parts = head.split(";");
  if (!parts.includes("base64")) return null;
  const mime = parts[0];
  const ext = PICTURE_TYPES[mime];
  if (!ext) return null;
  const base64 = uri.slice(comma + 1);
  if (!base64.length) return null;
  return { mime: mime === "image/jpg" ? "image/jpeg" : mime, ext, base64 };
}

/** Base64 is decoded in slices this size, a multiple of 4, so no one string is huge. */
const DECODE_CHUNK = 4 * 1024 * 1024;

/**
 * Decode base64 to bytes. A floor picture can be 28 MB of base64, so it is
 * decoded slice by slice into one buffer rather than through one giant
 * binary string.
 *
 * @param {string} b64
 * @param {(s:string)=>string} [decode]  atob, or a stand-in for tests.
 * @returns {Uint8Array}
 */
export function base64ToBytes(b64, decode = globalThis.atob) {
  const s = String(b64 ?? "").replace(/\s+/g, "");
  let pad = 0;
  if (s.endsWith("==")) pad = 2;
  else if (s.endsWith("=")) pad = 1;
  const out = new Uint8Array(Math.max(0, Math.floor(s.length / 4) * 3 - pad));
  let at = 0;
  for (let i = 0; i < s.length; i += DECODE_CHUNK) {
    const bin = decode(s.slice(i, i + DECODE_CHUNK));
    for (let j = 0; j < bin.length; j++) out[at++] = bin.charCodeAt(j);
  }
  return at === out.length ? out : out.subarray(0, at);
}

/**
 * About how many bytes the embedded pictures take, for telling the GM.
 *
 * @param {Array<{background?:{src?:string}}|{src?:string}>} levels
 * @returns {number}
 */
export function embeddedBytes(levels) {
  let total = 0;
  for (const l of levels ?? []) {
    const src = l?.background?.src ?? l?.src;
    if (isEmbedded(src)) total += Math.floor((src.length - src.indexOf(",") - 1) * 0.75);
  }
  return total;
}

const ID_RE = /^[A-Za-z0-9]{16}$/;
const HEX_RE = /^#[0-9a-f]{6}$/i;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** A random 16-character id, for floors whose own id can't be kept. */
function defaultNewId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 16; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

/**
 * Read a scene export into checked, plain data. Floors come out bottom-first.
 * A floor keeps Dungeon Alchemist's id when it is a valid, unique Foundry id,
 * so the walls, lights and stairs that name it still find it; otherwise it gets
 * a new one and they follow it. Walls and lights must name a floor that
 * exists; any that don't are counted in `problems`.
 *
 * @param {object} doc  The parsed .json.
 * @param {{newId?:()=>string}} [opts]
 * @returns {{name:string, width:number|null, height:number|null, padding:number,
 *   grid:{size:number, distance:number, units:string, color:string, alpha:number|null},
 *   darkness:number, globalLight:boolean,
 *   levels:{_id:string, name:string, bottom:number, top:number, src:string|null}[],
 *   initialLevelId:string|null,
 *   walls:{levelId:string, wall:object}[], lights:{levelId:string, light:object}[],
 *   regions:object[], problems:{levelsSkipped:number, wallsSkipped:number, lightsSkipped:number, gridDefaulted:boolean}}}
 */
export function readSceneExport(doc, { newId = defaultNewId } = {}) {
  const problems = { levelsSkipped: 0, wallsSkipped: 0, lightsSkipped: 0, gridDefaulted: false };
  const out = {
    name: "", width: null, height: null, padding: 0,
    grid: { size: 100, distance: 5, units: "ft", color: "#000000", alpha: null },
    darkness: 0, globalLight: true,
    levels: [], initialLevelId: null, walls: [], lights: [], regions: [], problems
  };
  if (!isObj(doc)) return out;

  out.name = typeof doc.name === "string" ? doc.name.trim() : "";
  const w = num(doc.width), h = num(doc.height);
  out.width = w && w > 0 ? Math.round(w) : null;
  out.height = h && h > 0 ? Math.round(h) : null;
  out.padding = num(doc.padding) !== null ? clamp(doc.padding, 0, 0.5) : 0;

  const g = isObj(doc.grid) ? doc.grid : {};
  if (num(g.size) && g.size > 0) out.grid.size = g.size;
  else problems.gridDefaulted = true;
  if (num(g.distance) && g.distance > 0) out.grid.distance = g.distance;
  if (typeof g.units === "string" && g.units.trim()) out.grid.units = g.units.trim().slice(0, 16);
  if (HEX_RE.test(g.color ?? "")) out.grid.color = g.color;
  if (num(g.alpha) !== null) out.grid.alpha = clamp(g.alpha, 0, 1);

  const env = isObj(doc.environment) ? doc.environment : {};
  out.darkness = num(env.darknessLevel) !== null ? clamp(env.darknessLevel, 0, 1) : 0;
  out.globalLight = isObj(env.globalLight) ? env.globalLight.enabled !== false : true;

  // Floors, bottom-first; a tie keeps the file's order.
  const idMap = new Map();
  const seen = new Set();
  const raw = Array.isArray(doc.levels) ? doc.levels : [];
  const levels = [];
  raw.forEach((l, i) => {
    if (!isObj(l)) { problems.levelsSkipped++; return; }
    const el = isObj(l.elevation) ? l.elevation : {};
    let bottom = num(el.bottom), top = num(el.top);
    if (bottom === null) bottom = i * 10;
    if (top === null || top <= bottom) top = bottom + 10;
    let id = typeof l._id === "string" && ID_RE.test(l._id) && !seen.has(l._id) ? l._id : null;
    if (!id) { do { id = newId(); } while (seen.has(id)); }
    seen.add(id);
    if (typeof l._id === "string" && !idMap.has(l._id)) idMap.set(l._id, id);
    const name = typeof l.name === "string" && l.name.trim() ? l.name.trim().slice(0, 120) : `Floor ${i}`;
    const src = isObj(l.background) && typeof l.background.src === "string" && l.background.src ? l.background.src : null;
    levels.push({ _id: id, name, bottom, top, src, order: i });
  });
  levels.sort((a, b) => a.bottom - b.bottom || a.order - b.order);
  out.levels = levels.map(({ order, ...rest }) => rest);
  if (!out.levels.length) return out;

  const known = new Set(out.levels.map((l) => l._id));
  // A wall or light names its floor by Dungeon Alchemist's id; follow a renamed one.
  const levelOf = (entry) => {
    const ids = Array.isArray(entry?.levels) ? entry.levels : [];
    const mapped = idMap.get(ids[0]);
    return mapped && known.has(mapped) ? mapped : null;
  };

  const init = idMap.get(doc.initialLevel);
  out.initialLevelId = init && known.has(init) ? init : out.levels[0]._id;

  for (const wall of Array.isArray(doc.walls) ? doc.walls : []) {
    const levelId = isObj(wall) ? levelOf(wall) : null;
    const c = wall?.c;
    if (!levelId || !Array.isArray(c) || c.length !== 4 || !c.every(Number.isFinite)) { problems.wallsSkipped++; continue; }
    out.walls.push({ levelId, wall });
  }
  for (const light of Array.isArray(doc.lights) ? doc.lights : []) {
    const levelId = isObj(light) ? levelOf(light) : null;
    if (!levelId || num(light.x) === null || num(light.y) === null) { problems.lightsSkipped++; continue; }
    out.lights.push({ levelId, light });
  }
  // Stairs name floors by id too; translate them here so they match the floors above.
  out.regions = (Array.isArray(doc.regions) ? doc.regions : []).filter(isObj).map((r) => ({
    ...r,
    levels: (Array.isArray(r.levels) ? r.levels : []).map((id) => idMap.get(id)).filter((id) => id && known.has(id))
  }));
  return out;
}

/** Foundry v14's wall values, used when the live ones can't be read. */
export const MOVE_TYPES = [0, 20];
export const SENSE_TYPES = [0, 10, 20, 30];

/**
 * One Dungeon Alchemist wall as a Foundry wall source on one floor. The
 * export already uses Foundry's own numbers; a value this Foundry doesn't
 * have becomes a full block, the safe reading of "this wall stops something".
 * Doors keep their open or closed state and get the door look and sound the
 * GM picked; a see-through barrier is flagged as a window so the Level
 * Manager can find it after it is made solid.
 *
 * @param {object} w         The export's wall.
 * @param {string} levelId
 * @param {{doorTexture?:string, doorSound?:string, moduleId:string, moveTypes?:number[], senseTypes?:number[]}} opts
 * @returns {object|null}  null when the wall's ends aren't four numbers.
 */
export function mapSceneWall(w, levelId, { doorTexture = "", doorSound = "", moduleId, moveTypes = MOVE_TYPES, senseTypes = SENSE_TYPES } = {}) {
  const c = w?.c;
  if (!Array.isArray(c) || c.length !== 4 || !c.every(Number.isFinite)) return null;
  const move = moveTypes.includes(w.move) ? w.move : (w.move === 0 ? 0 : 20);
  const sense = (v) => (senseTypes.includes(v) ? v : 20);
  const door = [0, 1, 2].includes(w.door) ? w.door : 0;
  const wall = {
    c: [...c],
    move,
    sight: sense(w.sight),
    light: sense(w.light),
    sound: sense(w.sound),
    door,
    ds: door && [0, 1, 2].includes(w.ds) ? w.ds : 0,
    levels: [levelId]
  };
  if (isSeeThroughBarrier(wall)) wall.flags = { [moduleId]: { [WINDOW_FLAG]: true } };
  if (door) {
    if (doorTexture) wall.animation = { texture: doorTexture, type: "swing" };
    if (doorSound) wall.doorSound = doorSound;
  }
  return wall;
}

/**
 * One Dungeon Alchemist light as a Foundry light source on one floor, at the
 * floor's bottom so it sorts with the floor it lights.
 *
 * @param {object} l
 * @param {string} levelId
 * @param {number} elevation
 * @returns {object|null}
 */
export function mapSceneLight(l, levelId, elevation) {
  if (!Number.isFinite(l?.x) || !Number.isFinite(l?.y)) return null;
  const cfg = isObj(l.config) ? l.config : {};
  const pos = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
  return {
    x: l.x,
    y: l.y,
    rotation: 0,
    walls: true,
    vision: false,
    elevation,
    config: {
      dim: pos(cfg.dim),
      bright: pos(cfg.bright),
      color: HEX_RE.test(cfg.color ?? "") ? cfg.color.toLowerCase() : null,
      alpha: Number.isFinite(cfg.alpha) ? clamp(cfg.alpha, 0, 1) : 0.5,
      angle: 360,
      coloration: 1,
      luminosity: 0.5,
      animation: { type: null, speed: 5, intensity: 5, reverse: false }
    },
    levels: [levelId]
  };
}

/**
 * Which floors each floor shows through its see-through parts: every floor
 * below it, as Dungeon Alchemist sets it. Worked out again from the final
 * order, since the import window can reorder floors.
 *
 * @param {string[]} levelIdsAsc  Floor ids, bottom-first.
 * @returns {Map<string, string[]>}
 */
export function levelsVisibleBelow(levelIdsAsc) {
  const out = new Map();
  (levelIdsAsc ?? []).forEach((id, i) => out.set(id, levelIdsAsc.slice(0, i)));
  return out;
}

/**
 * The stairwells in Dungeon Alchemist's stair Regions. Each Region is one
 * footprint shared by every floor it lists, which is exactly one toolkit
 * stairwell. Its rectangle is the bounding box of its rectangles (a tower
 * repeats the same one per floor). A Region that isn't an enabled floor change,
 * names fewer than two known floors, or has no usable rectangle is skipped.
 *
 * @param {object[]} regions          Regions whose `levels` already hold final floor ids.
 * @param {string[]} levelIdsAsc      Known floor ids, bottom-first.
 * @returns {{stairwells:{levelIds:string[], rect:{x:number,y:number,width:number,height:number}, name:string}[], skipped:number}}
 */
export function stairwellsFromRegions(regions, levelIdsAsc) {
  const order = new Map((levelIdsAsc ?? []).map((id, i) => [id, i]));
  const stairwells = [];
  let skipped = 0;
  for (const r of regions ?? []) {
    const behaviors = Array.isArray(r?.behaviors) ? r.behaviors : [];
    if (!behaviors.some((b) => b?.type === "changeLevel" && !b.disabled)) { skipped++; continue; }
    // Replacing a region deletes it, so one carrying anything else the GM added
    // (a macro, a pause) is left alone rather than losing that.
    if (behaviors.some((b) => b?.type !== "changeLevel")) { skipped++; continue; }
    const ids = [...new Set(Array.isArray(r.levels) ? r.levels : [])].filter((id) => order.has(id));
    if (ids.length < 2) { skipped++; continue; }
    ids.sort((a, b) => order.get(a) - order.get(b));
    const rects = (Array.isArray(r.shapes) ? r.shapes : []).filter((s) =>
      s?.type === "rectangle" && !s.hole && !(s.rotation) &&
      [s.x, s.y, s.width, s.height].every(Number.isFinite) && s.width > 0 && s.height > 0);
    if (!rects.length || (r.shapes ?? []).some((s) => s?.rotation)) { skipped++; continue; }
    const [f] = rects;
    const same = rects.every((s) => s.x === f.x && s.y === f.y && s.width === f.width && s.height === f.height);
    let rect = { x: f.x, y: f.y, width: f.width, height: f.height };
    if (!same) {
      const x0 = Math.min(...rects.map((s) => s.x));
      const y0 = Math.min(...rects.map((s) => s.y));
      rect = { x: x0, y: y0, width: Math.max(...rects.map((s) => s.x + s.width)) - x0, height: Math.max(...rects.map((s) => s.y + s.height)) - y0 };
    }
    stairwells.push({ levelIds: ids, rect, name: typeof r.name === "string" ? r.name : "" });
  }
  return { stairwells, skipped };
}

/**
 * A floor picture's file name: the floor's name in kebab case, made unique
 * within the folder.
 *
 * @param {string} levelName
 * @param {number} index
 * @param {string} ext
 * @param {Set<string>} taken  Names already used; the new one is added.
 * @returns {string}
 */
export function pictureFileName(levelName, index, ext, taken) {
  const base = toKebab(String(levelName ?? "")) || `floor-${index}`;
  let name = `${base}.${ext}`;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}.${ext}`;
  taken.add(name);
  return name;
}

/**
 * The name of the scene file saved beside the pictures. It ends in "-scene"
 * so it never shares a name with a picture and pairs up as a floor.
 *
 * @param {string} name
 * @returns {string}
 */
export function sceneFileName(name) {
  return `${toKebab(String(name ?? "")) || "dungeon-alchemist-map"}-scene.json`;
}

/**
 * The export with each floor picture replaced by its saved file's path (or
 * null when it couldn't be saved). Nothing else changes, so Foundry's own
 * Import Data still reads it.
 *
 * @param {object} doc
 * @param {Map<string,string>} pathsById  DA floor id → saved path.
 * @returns {object}
 */
export function slimSceneExport(doc, pathsById) {
  const levels = (Array.isArray(doc?.levels) ? doc.levels : []).map((l) => {
    if (!isObj(l)) return l;
    const background = isObj(l.background) ? { ...l.background } : {};
    background.src = pathsById.get(l._id) ?? (isEmbedded(background.src) ? null : background.src ?? null);
    return { ...l, background };
  });
  return { ...doc, levels };
}
