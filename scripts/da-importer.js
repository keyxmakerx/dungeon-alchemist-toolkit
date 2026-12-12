/**
 * Dungeon Alchemist → Foundry v14 native Levels importer.
 *
 * DA exports one media file (image or video) plus `.json` per floor; this
 * builds one Scene with one native Level per floor.
 *
 * Level binding: walls and ambient lights carry a `levels` field (a set of
 * Level `_id`s). Each document gets `levels: [levelId]` for its floor's Level.
 */

import { FLOOR_HEIGHT, MODULE_ID, TODO_FLAG } from "./constants.js";
import { requireGM, t } from "./util.js";
import { collectFloorPairs, distinctMapStems, mapName, isVideoPath, toKebab, safeDecode } from "./floor-grouping.js";
import { unknownExportKeys, seeThroughShare, SEE_THROUGH_MIN } from "./export-check.js";
import { joinWallEnds, joinTolerance } from "./wall-joins.js";
import { isSeeThroughBarrier, WINDOW_FLAG } from "./windows.js";
import { queueSkyCover } from "./scene-levels-edit.js";

// Folder-to-floor grouping lives in floor-grouping.js; re-exported for
// floor-rows.js (isVideoPath) and importer-dialog.js (collectFloorPairs).
export { isVideoPath, collectFloorPairs, distinctMapStems };
// The wall mapping is pure and unit-tested directly (test/da-importer-sense.test.mjs).
export { _senseEnum, _mapWall };

/**
 * Ensure a unique subdirectory exists under `worlds/<worldId>/da-imported/`.
 * If `baseName` is taken, appends an incrementing integer suffix
 * (tavern → tavern1 → tavern2 …) until a free slot is found.
 *
 * Probes existence via FilePicker.browse(): success → exists; throw → absent.
 *
 * @param {string} baseName  Folder name to try first.
 * @returns {Promise<string>} Full path of the created directory.
 */
export async function ensureUniqueSubfolder(baseName) {
  const FP = foundry.applications.apps.FilePicker.implementation;
  const root = `worlds/${game.world.id}/da-imported`;

  try {
    await FP.createDirectory("data", root, {});
  } catch (_) { /* already exists — safe to ignore */ }

  let candidate = baseName;
  for (let n = 0; n < 1000; n++) {
    const testPath = `${root}/${candidate}`;
    let exists = false;
    try {
      await FP.browse("data", testPath);
      exists = true;
    } catch (_) {
      exists = false;
    }
    if (!exists) {
      await FP.createDirectory("data", testPath, {});
      return testPath;
    }
    candidate = `${baseName}${n + 1}`;
  }
  // Bounded so a pathological set of existing folders can't spin forever.
  throw new Error("Could not find a free destination subfolder after 1000 attempts.");
}

/**
 * Download a remote media file (image or video) via fetch and upload it into
 * `destFolder` using FilePicker.upload().
 *
 * @param {string} srcUrl      Original media URL (from FilePicker.browse).
 * @param {string} destFolder  Target path, e.g. "worlds/x/da-imported/tavern".
 * @param {string} kebabStem   Kebab-case filename stem (no extension).
 * @param {string} ext         Lowercase file extension without dot.
 * @returns {Promise<string>}  The new path of the uploaded file.
 */
async function _copyMedia(srcUrl, destFolder, kebabStem, ext) {
  const FP = foundry.applications.apps.FilePicker.implementation;

  const response = await fetch(srcUrl);
  if (!response.ok) throw new Error(`Failed to fetch media ${srcUrl}: HTTP ${response.status}`);
  const blob = await response.blob();

  const filename = `${kebabStem}.${ext}`;
  const file = new File([blob], filename, { type: blob.type });

  const result = await FP.upload("data", destFolder, file, {});
  return result.path;
}

/**
 * One floor as a Scene Level source. Both importers build floors through this,
 * so a floor looks the same however it came in.
 *
 * @param {{_id:string, name:string, bottom:number, top:number, src:string|null, color:string, visibilityIds?:string[], sort:number}} p
 * @returns {object}
 */
export function buildLevelSource({ _id, name, bottom, top, src, color, visibilityIds = [], sort }) {
  return {
    _id,
    name,
    elevation: { bottom, top },
    background: { src: src || null, color, tint: "#ffffff", alphaThreshold: 0.75 },
    foreground: { src: null, tint: "#ffffff", alphaThreshold: 0.75 },
    fog: { src: null },
    textures: { anchorX: 0.5, anchorY: 0.5, fit: "fill", scaleX: 1, scaleY: 1 },
    visibility: { levels: [...visibilityIds] },
    sort,
    flags: {}
  };
}

/**
 * The scene-wide part of an imported Scene (size, grid, lighting), shared by
 * both importers. Floors, walls and lights are added by the caller.
 *
 * @returns {object}
 */
export function buildSceneShell({ name, width, height, padding, backgroundColor, gridSize, gridColor, gridAlpha, gridDistance, gridUnits, darkness, globalLight }) {
  return {
    name,
    width,
    height,
    padding,
    background: { color: backgroundColor },
    grid: {
      type: 1,
      size: gridSize,
      style: "solidLines",
      thickness: 1,
      color: gridColor,
      alpha: gridAlpha,
      distance: gridDistance,
      units: gridUnits
    },
    tokenVision: true,
    // Fog is left out so the scene takes the world's default fog settings.
    environment: {
      darknessLevel: darkness,
      darknessLock: false,
      globalLight: {
        enabled: globalLight,
        alpha: 0.5, bright: false, color: null, coloration: 1,
        luminosity: 0, saturation: 0, contrast: 0, shadows: 0,
        darkness: { min: 0, max: 1 }
      },
      cycle: true,
      base: { hue: 0, intensity: 0, luminosity: 0, saturation: 0, shadows: 0 },
      dark: { hue: 0, intensity: 0, luminosity: -0.25, saturation: 0, shadows: 0 }
    }
  };
}

/**
 * Import a Dungeon Alchemist folder as a single v14 Scene with Levels.
 *
 * @param {object} params
 * @param {string} params.source                         FilePicker source (e.g. "data", "public", "s3").
 * @param {string} params.path                           Folder path inside that source.
 * @param {string} [params.bucket]                       S3 bucket, when the source is "s3".
 * @param {string} [params.backgroundColor="#000000"]   Scene background fill color.
 * @param {number} [params.gridAlpha=0]                 Grid overlay opacity (0–1).
 * @param {Array<{name?:string,bottom?:number,top?:number,isRoof?:boolean}>} [params.levelOverrides]
 *   Per-floor overrides for name, elevation, and roof behavior.
 * @returns {Promise<Scene|null>}                        The created Scene, or null on abort.
 */
export async function importFolder({ source, path, bucket = "", pairs = null, backgroundColor = "#000000", gridAlpha = 0, copyImages = false, doorTexture = "", doorSound = "", levelOverrides = [], initialLevelIndex = 0 }) {
  if (!requireGM(t("DAT.Importer.GMOnly"))) return null;
  const FilePicker = foundry.applications.apps.FilePicker.implementation;

  // A folder is one map. The caller (importer dialog) may pass its own
  // already-detected, already-reordered `pairs` so the scene honors the user's
  // floor order and per-floor edits. Only browse the folder ourselves when no
  // pairs were supplied (standalone / API use).
  if (!Array.isArray(pairs) || !pairs.length) {
    let listing;
    try {
      listing = await FilePicker.browse(source, path, bucket ? { bucket } : {});
    } catch (err) {
      ui.notifications.error(t("DAT.Importer.BrowseFailed", { path, error: err.message }));
      return null;
    }
    pairs = collectFloorPairs(listing.files);
    if (pairs.orphans?.length) {
      ui.notifications.warn(t("DAT.Importer.Orphans", { count: pairs.orphans.length }));
    }
  }
  console.log(`[DA Importer] found ${pairs.length} floor pair(s):`, pairs.map((p) => p.stem));
  if (pairs.length === 0) {
    ui.notifications.warn(t("DAT.Importer.NoPairs"));
    return null;
  }

  // A folder is contractually one map, so every pair becomes a floor of one
  // scene. Warn (but still proceed) ONLY on the genuine "two DA maps dumped in
  // one folder" signature: 2+ distinct base-names that each carry the canonical
  // "-_NN" suffix. Custom per-floor names or alt numbering never trip this.
  const mapStems = distinctMapStems(pairs);
  if (mapStems.length > 1) {
    ui.notifications.warn(t("DAT.Importer.MixedMaps", { count: mapStems.length, maps: mapStems.join(", ") }));
  }

  // Fetch each floor's JSON independently: one corrupt/truncated JSON drops just
  // that floor (with a warning) instead of aborting the whole import and losing
  // every good floor — mirroring the per-entry resilience used for walls/lights.
  const settled = await Promise.all(pairs.map(async (p, origIndex) => {
    try {
      const res = await fetch(p.json);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      // A truncated/corrupt file can still parse to valid JSON that isn't a DA
      // floor object (the literal `null`, a bare array/number). Treat that as a
      // dropped floor here so the downstream `data.walls`/`data.width` accesses
      // never dereference a non-object and abort the whole import.
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("floor JSON is not a DA floor object");
      // Carry this floor's positional override + initial-level flag ON the floor
      // object so they stay bound to the RIGHT floor even when a floor below is
      // dropped (filtering would otherwise shift the positional indices).
      return { ...p, data, _ov: levelOverrides[origIndex] ?? null, _initial: origIndex === initialLevelIndex };
    } catch (err) {
      console.warn(`[DA Importer] skipping floor "${p.stem}" — ${p.json}: ${err.message}`);
      return null;
    }
  }));
  const floors = settled.filter(Boolean);
  const droppedFloors = settled.length - floors.length;
  if (droppedFloors > 0) {
    ui.notifications.warn(t("DAT.Importer.FloorsDropped", { count: droppedFloors }));
  }
  if (floors.length === 0) {
    ui.notifications.error(t("DAT.Importer.JsonFailed", { error: t("DAT.Importer.AllFloorsFailed") }));
    return null;
  }

  // Newer Dungeon Alchemist builds can add export data this importer doesn't
  // read yet. Say so instead of dropping it silently; the import still goes on.
  const unknownKeys = unknownExportKeys(floors.map((f) => f.data));
  if (unknownKeys.length) {
    console.warn("[DA Importer] export data not brought across:", unknownKeys);
    ui.notifications.warn(t("DAT.Importer.UnknownData", { keys: unknownKeys.join(", ") }));
  }

  // ── Optional: copy media to the world folder ───────────────────────────────
  // Why: by default, the imported Scene references each floor's media at its
  // original FilePicker location. When copyImages is enabled the files are copied
  // into worlds/<id>/da-imported/<map>/ and renamed to kebab-case, so the world
  // becomes self-contained and portable.
  if (copyImages) {
    const rawStem = mapName(floors, path);
    const kebabBase = toKebab(rawStem || "da-map");
    let destFolder;
    try {
      destFolder = await ensureUniqueSubfolder(kebabBase);
    } catch (err) {
      ui.notifications.error(t("DAT.Importer.FolderFailed", { error: err.message }));
      return null;
    }

    for (let i = 0; i < floors.length; i++) {
      const f = floors[i];
      const originalUrl = f.media;
      const origFilename = safeDecode(originalUrl.split("/").pop());
      const dotIdx = origFilename.lastIndexOf(".");
      const ext = dotIdx >= 0 ? origFilename.slice(dotIdx + 1).toLowerCase() : "jpg";
      const kebabFilename = toKebab(f.stem);
      try {
        // floors[i] is a shallow copy of pairs[i] (see the per-floor fetch above),
        // so we mutate floors[i].media directly — that is the reference used
        // when building levels[] below.
        f.media = await _copyMedia(originalUrl, destFolder, kebabFilename, ext);
      } catch (err) {
        // Warn and keep this floor pointing at its original media URL rather than
        // aborting the whole import (which would lose every floor, including the
        // ones already copied). The scene is still created; just not fully
        // self-contained for this one floor.
        console.warn(`[DA Importer] copy failed for "${origFilename}": ${err.message}`);
        ui.notifications.warn(t("DAT.Importer.CopyFailed", { name: origFilename, error: err.message }));
      }
    }
    console.log(`[DA Importer] media copied to "${destFolder}"`);
  }
  // ────────────────────────────────────────────────────────────────────────────

  // Scene name comes from the folder / shared filename base (a folder is one map),
  // not from whichever floor happens to sort first.
  const stem = mapName(floors, path);

  // Pick the floor that defines the scene-wide scalars: the first whose
  // width/height/grid are all valid. DA exports identical dimensions per floor,
  // but sourcing from floor 0 alone would abort the whole import if only floor 0
  // is malformed — so fall back to any floor with valid dimensions.
  const dimsOk = (d) => [d?.width, d?.height, d?.grid].every((v) => Number.isFinite(v) && v > 0);
  const first = floors.find((f) => dimsOk(f.data))?.data ?? floors[0].data;
  const sceneWidth = first.width;
  const sceneHeight = first.height;
  const sceneGrid = first.grid;
  if (!dimsOk(first)) {
    ui.notifications.error(t("DAT.Importer.BadDimensions", { width: sceneWidth, height: sceneHeight, grid: sceneGrid }));
    return null;
  }
  const scenePadding = Number.isFinite(first.padding) ? Math.min(Math.max(first.padding, 0), 0.5) : 0.25;
  const sceneGridDistance = Number.isFinite(first.gridDistance) && first.gridDistance > 0 ? first.gridDistance : 5;
  const sceneGridColor = /^#[0-9a-f]{6}$/i.test(first.gridColor) ? first.gridColor : "#000000";

  const levels = floors.map((f, i) => {
    const ov = f._ov;
    const name = ov?.name?.trim() || `Floor ${i}`;
    const defaultBottom = i === 0 ? 0 : i * FLOOR_HEIGHT + 1;
    const defaultTop = (i + 1) * FLOOR_HEIGHT;
    const bottom = Number.isFinite(ov?.bottom) ? ov.bottom : defaultBottom;
    const top    = Number.isFinite(ov?.top)    ? ov.top    : defaultTop;
    return buildLevelSource({ _id: foundry.utils.randomID(), name, bottom, top, src: f.media, color: backgroundColor, sort: i });
  });

  // Build visibility.levels from the isRoof shortcut: a roof floor also shows the
  // level immediately below it. Finer cross-level visibility is set natively via
  // the v14 Levels tab in Scene Config after import.
  levels.forEach((level, i) => {
    const ov = floors[i]._ov;
    const visIds = [];
    if (i > 0 && ov?.isRoof) visIds.push(levels[i - 1]._id);
    level.visibility.levels = visIds;
  });

  const walls = [];
  const lights = [];
  // Wall ends a few pixels apart leak light and sight in Foundry; join them.
  const tolerance = joinTolerance(sceneGrid);
  let endsJoined = 0;
  floors.forEach((f, i) => {
    const levelId = levels[i]._id;
    // Stamp lights at the level's resolved bottom (which honors per-level
    // overrides), not a recomputed i * FLOOR_HEIGHT that ignores them.
    const elevation = levels[i].elevation.bottom;
    // _mapWall/_mapLight return null for malformed DA data; skip nulls so one bad
    // wall or light can't fail the entire Scene.create and lose every floor.
    // A walls or lights entry that isn't a list counts as none, for the same reason.
    const joined = joinWallEnds(Array.isArray(f.data.walls) ? f.data.walls : [], tolerance);
    endsJoined += joined.joined;
    for (const w of joined.walls) {
      const wall = _mapWall(w, levelId, doorTexture, doorSound);
      if (wall) walls.push(wall);
    }
    for (const l of (Array.isArray(f.data.lights) ? f.data.lights : [])) {
      const light = _mapLight(l, levelId, elevation);
      if (light) lights.push(light);
    }
  });
  console.log(`[DA Importer] built ${levels.length} levels, ${walls.length} walls, ${lights.length} lights; joined ${endsJoined} wall ends within ${tolerance}px`);

  const sceneData = {
    ...buildSceneShell({
      name: stem || "Dungeon Alchemist Map",
      width: sceneWidth,
      height: sceneHeight,
      padding: scenePadding,
      backgroundColor,
      gridSize: sceneGrid,
      gridColor: sceneGridColor,
      gridAlpha,
      gridDistance: sceneGridDistance,
      gridUnits: typeof first.gridUnits === "string" ? first.gridUnits : "ft",
      darkness: Number.isFinite(first.darkness) ? Math.min(Math.max(first.darkness, 0), 1) : 0,
      globalLight: !!first.globalLight
    }),
    levels,
    // floors[i] ↔ levels[i], so the initial floor's index in floors is its index
    // in levels. Using the carried _initial flag keeps it correct even if a floor
    // was dropped (a stale positional initialLevelIndex would point elsewhere).
    initialLevel: (levels[floors.findIndex((f) => f._initial)] ?? levels[0])._id,
    walls,
    lights,
    // An export has no stairs in it, so a building starts with floors nobody
    // can move between. The Level Manager lists that as left to do.
    flags: levels.length > 1 ? { [MODULE_ID]: { [TODO_FLAG]: true } } : {}
  };

  console.log("[DA Importer] scene payload:", sceneData);

  let scene;
  try {
    scene = await Scene.create(sceneData);
  } catch (err) {
    ui.notifications.error(t("DAT.Importer.SceneCreateFailed", { error: err.message }));
    console.error(err);
    return null;
  }
  if (!scene) {
    ui.notifications.error(t("DAT.Importer.SceneCreateEmpty"));
    return null;
  }

  const createdLevels = scene.levels?.size ?? scene.levels?.length ?? 0;
  const createdWalls = scene.walls?.size ?? 0;
  const createdLights = scene.lights?.size ?? 0;
  console.log(`[DA Importer] scene created: ${createdLevels} levels, ${createdWalls} walls, ${createdLights} lights`);
  ui.notifications.info(t("DAT.Importer.Created", { name: scene.name, levels: createdLevels, walls: createdWalls, lights: createdLights }));

  // Not awaited for the same reason as below; it warns on its own.
  queueSkyCover(scene).catch(() => {});

  // A floor picture with see-through parts expects the floors below to show
  // through it, which this importer doesn't set up yet (roofs excepted). Tell
  // the GM where to set it rather than leave the gaps unexplained. Not awaited:
  // the scene is already made, and slow pictures must not hold up the caller.
  _seeThroughFloors(floors, levels)
    .then((names) => {
      if (names.length) ui.notifications.warn(t("DAT.Importer.SeeThrough", { names: names.join(", ") }));
    })
    .catch((err) => console.warn("[DA Importer] see-through check skipped:", err));
  return scene;
}

/**
 * Names of the floors above the lowest whose still picture has see-through
 * parts and that aren't marked as roofs (a roof already shows the floor below).
 * The lowest is found by elevation, since the import window can reorder heights.
 * JPEGs can't be see-through and videos aren't sampled, so neither is fetched.
 *
 * @param {object[]} floors  The imported floors (`media`, `_ov`).
 * @param {object[]} levels  The Level sources built from them, same order.
 * @returns {Promise<string[]>}
 */
async function _seeThroughFloors(floors, levels) {
  const lowest = Math.min(...levels.map((l) => l.elevation.bottom));
  const checks = floors.map(async (f, i) => {
    if (levels[i].elevation.bottom === lowest || f._ov?.isRoof) return null;
    const ext = safeDecode(String(f.media).split(/[?#]/)[0]).split(".").pop().toLowerCase();
    if (!["png", "webp"].includes(ext)) return null;
    const share = await _seeThroughShareOf(f.media);
    return share >= SEE_THROUGH_MIN ? levels[i].name : null;
  });
  return (await Promise.all(checks)).filter(Boolean);
}

/**
 * Sample a picture's transparency at a small size. Resolves 0 when it can't be
 * read (a cross-origin bucket taints the canvas, a load error, a slow load), so
 * a failed check reads as "solid" and never blocks the import.
 *
 * @param {string} src
 * @returns {Promise<number>}
 */
function _seeThroughShareOf(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(0), 15000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        const ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(seeThroughShare(ctx.getImageData(0, 0, w, h).data));
      } catch (err) {
        console.debug(`[DA Importer] see-through check could not read ${src}:`, err);
        resolve(0);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      console.debug(`[DA Importer] see-through check could not load ${src}`);
      resolve(0);
    };
    img.src = src;
  });
}

/**
 * Translate a DA 0/1/2 restriction flag into a v14 wall SENSE enum
 * (sight/sound/light). DA uses a compact {0:none, 1:normal, 2:limited} scheme;
 * v14 `WALL_SENSE_TYPES` use {NONE:0, LIMITED:10, NORMAL:20, ...}. A value
 * outside that scheme falls back to NONE with a console warning, so an
 * export value the importer doesn't understand is visible, not silently
 * dropped.
 *
 * @param {number} v
 * @returns {number}
 */
function _senseEnum(v) {
  if (v === 2) return 10;
  if (v === 1) return 20;
  if (v !== 0) console.warn(`[DA Importer] unknown wall sense value ${v}; treating as no restriction (0).`);
  return 0;
}

/**
 * Translate a DA 0/1/2 flag into a v14 wall MOVEMENT enum. Movement is binary
 * in v14 — `WALL_MOVEMENT_TYPES` only defines {NONE:0, NORMAL:20} (there is no
 * LIMITED for movement), so any DA "blocking" value (normal or limited) maps to
 * NORMAL and 0 stays NONE. Routing movement through the sense mapping would emit
 * an invalid value of 10.
 *
 * @param {number} v
 * @returns {number}
 */
function _moveEnum(v) {
  return v ? 20 : 0;
}

/**
 * Map a DA wall into a v14 WallDocument source. Level binding uses the
 * `levels` Set field (SceneLevelsSetField) that accepts an array of Level ids.
 *
 * DA has one `sense` value for both sight and light, so `light` follows it: a
 * window (sense 0) lets light through as well as sight. A secret door
 * (door=2) stays a secret door. When the wall is a door and the user
 * configured a texture or sound in the dialog, those are stamped on here.
 *
 * @param {object} daWall
 * @param {string} levelId
 * @param {string} [doorTexture=""]  Path to a door texture webp; empty string = skip.
 * @param {string} [doorSound=""]   Foundry door sound key; empty string = skip.
 * @returns {object}
 */
function _mapWall(daWall, levelId, doorTexture = "", doorSound = "") {
  // Skip malformed walls: `c` must be four finite numbers, or v14's WallDocument
  // schema rejects the payload and aborts the whole Scene.create (losing every floor).
  if (!Array.isArray(daWall?.c) || daWall.c.length !== 4 || !daWall.c.every(Number.isFinite)) return null;
  const door = daWall.door === 1 || daWall.door === 2 ? daWall.door : 0;
  const sense = _senseEnum(daWall.sense ?? 1);
  const wallDoc = {
    c: daWall.c,
    move:  _moveEnum(daWall.move ?? 1),
    sight: sense,
    light: sense,
    sound: _senseEnum(daWall.sound ?? 1),
    door,
    ds: 0,
    levels: [levelId]
  };
  // Remembered so the Level Manager can still find a window after the GM makes it solid.
  if (isSeeThroughBarrier(wallDoc)) wallDoc.flags = { [MODULE_ID]: { [WINDOW_FLAG]: true } };
  if (door) {
    if (doorTexture) wallDoc.animation = { texture: doorTexture, type: "swing" };
    if (doorSound)   wallDoc.doorSound  = doorSound;
  }
  return wallDoc;
}

/**
 * Map a DA light into a v14 AmbientLightDocument source. Bound to its floor
 * via the `levels` Set; `elevation` is stamped to the floor bottom as a
 * sensible default so the light also sorts correctly in 3D-aware tooling.
 *
 * @param {object} daLight
 * @param {string} levelId
 * @param {number} elevation
 * @returns {object}
 */
function _mapLight(daLight, levelId, elevation) {
  // Skip malformed lights: x/y must be finite, or v14's schema aborts the import.
  if (!Number.isFinite(daLight?.x) || !Number.isFinite(daLight?.y)) return null;
  return {
    x: daLight.x,
    y: daLight.y,
    rotation: 0,
    walls: true,
    vision: false,
    elevation,
    config: {
      dim: Number.isFinite(daLight.dim) ? daLight.dim : 0,
      bright: Number.isFinite(daLight.bright) ? daLight.bright : 0,
      color: /^#[0-9a-f]{6}$/i.test(daLight.tintColor) ? daLight.tintColor : null,
      alpha: Number.isFinite(daLight.tintAlpha) ? Math.min(Math.max(daLight.tintAlpha, 0), 1) : 0.5,
      angle: 360,
      coloration: 1,
      luminosity: 0.5,
      animation: { type: null, speed: 5, intensity: 5, reverse: false }
    },
    levels: [levelId]
  };
}
