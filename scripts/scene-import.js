/**
 * Building a Scene from Dungeon Alchemist's one-file Foundry V14 export, once
 * its pictures are saved as files (scene-unpack.js).
 *
 * Dungeon Alchemist's floors, walls, lights and "every floor below shows" are
 * kept; the import window's names, heights, start floor and door look and
 * sound are applied, the toolkit's wall-gap joins and window flags are added,
 * and each of Dungeon Alchemist's stair areas becomes one linked toolkit
 * stairwell, so players get the stair labels and the Level Manager can edit it.
 */

import { MODULE_ID, TODO_FLAG } from "./constants.js";
import { requireGM, t } from "./util.js";
import { buildLevelSource, buildSceneShell } from "./da-importer.js";
import { joinWallEnds, joinTolerance } from "./wall-joins.js";
import { queueSkyCover } from "./scene-levels-edit.js";
import { unknownSceneKeys } from "./export-check.js";
import {
  readSceneExport, isEmbedded, mapSceneWall, mapSceneLight, levelsVisibleBelow,
  stairwellsFromRegions, MOVE_TYPES, SENSE_TYPES
} from "./scene-export.js";
import { createStairwells } from "./portal/portal-core.js";

/** This Foundry's own wall values, falling back to v14's when they can't be read. */
function wallTypes() {
  try {
    const move = Object.values(CONST.WALL_MOVEMENT_TYPES ?? {}).filter(Number.isFinite);
    const sense = Object.values(CONST.WALL_SENSE_TYPES ?? {}).filter(Number.isFinite);
    return { moveTypes: move.length ? move : MOVE_TYPES, senseTypes: sense.length ? sense : SENSE_TYPES };
  } catch (_) {
    return { moveTypes: MOVE_TYPES, senseTypes: SENSE_TYPES };
  }
}

/**
 * @param {object} params
 * @param {string} params.jsonUrl            The saved scene file (pictures as paths).
 * @param {string[]} params.levelOrder       Floor ids bottom-first, as the window shows them.
 * @param {{name?:string, bottom?:number, top?:number}[]} params.levelOverrides  Same order as levelOrder.
 * @param {string} [params.initialLevelId]   The window's start floor.
 * @param {string} [params.backgroundColor]
 * @param {number} [params.gridAlpha]
 * @param {string} [params.doorTexture]
 * @param {string} [params.doorSound]
 * @returns {Promise<Scene|null>}
 */
export async function importSceneExport({ jsonUrl, levelOrder = [], levelOverrides = [], initialLevelId = null, backgroundColor = "#000000", gridAlpha = 0, doorTexture = "", doorSound = "" }) {
  if (!requireGM(t("DAT.Importer.GMOnly"))) return null;

  let doc;
  try {
    const res = await fetch(jsonUrl, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    doc = await res.json();
  } catch (err) {
    ui.notifications.error(t("DAT.Importer.JsonFailed", { error: err.message }));
    return null;
  }
  const read = readSceneExport(doc);
  if (!read.levels.length) { ui.notifications.error(t("DAT.Unpack.NoFloors")); return null; }
  // Never write a scene that carries its pictures; they belong in files.
  if (read.levels.some((l) => isEmbedded(l.src))) { ui.notifications.error(t("DAT.Import.StillEmbedded")); return null; }
  if (!read.width || !read.height) {
    ui.notifications.error(t("DAT.Importer.BadDimensions", { width: read.width, height: read.height, grid: read.grid.size }));
    return null;
  }

  // The window's order first; a floor it doesn't list keeps its place after them.
  const byId = new Map(read.levels.map((l) => [l._id, l]));
  const ordered = [];
  for (const id of levelOrder) if (byId.has(id) && !ordered.includes(byId.get(id))) ordered.push(byId.get(id));
  for (const l of read.levels) if (!ordered.includes(l)) ordered.push(l);

  const visible = levelsVisibleBelow(ordered.map((l) => l._id));
  const levels = ordered.map((l, i) => {
    const ov = levelOverrides[i] ?? {};
    const bottom = Number.isFinite(ov.bottom) ? ov.bottom : l.bottom;
    const top = Number.isFinite(ov.top) && ov.top > bottom ? ov.top : Math.max(l.top, bottom + 1);
    return buildLevelSource({
      _id: l._id,
      name: ov.name?.trim() || l.name,
      bottom, top,
      src: l.src,
      color: backgroundColor,
      visibilityIds: visible.get(l._id),
      sort: i
    });
  });

  const types = wallTypes();
  const tolerance = joinTolerance(read.grid.size);
  const walls = [];
  const lights = [];
  let endsJoined = 0;
  for (const level of levels) {
    const raw = read.walls.filter((w) => w.levelId === level._id).map((w) => w.wall);
    const joined = joinWallEnds(raw, tolerance);
    endsJoined += joined.joined;
    for (const w of joined.walls) {
      const wall = mapSceneWall(w, level._id, { doorTexture, doorSound, moduleId: MODULE_ID, ...types });
      if (wall) walls.push(wall);
    }
    for (const { levelId, light } of read.lights) {
      if (levelId !== level._id) continue;
      const mapped = mapSceneLight(light, level._id, level.elevation.bottom);
      if (mapped) lights.push(mapped);
    }
  }
  const p = read.problems;
  if (p.wallsSkipped || p.lightsSkipped) {
    console.warn(`[DA Importer] skipped ${p.wallsSkipped} walls and ${p.lightsSkipped} lights that named no floor or had bad positions.`);
  }
  console.log(`[DA Importer] scene export: ${levels.length} levels, ${walls.length} walls, ${lights.length} lights; joined ${endsJoined} wall ends within ${tolerance}px`);

  const startId = levels.some((l) => l._id === initialLevelId) ? initialLevelId : read.initialLevelId;
  const sceneData = {
    ...buildSceneShell({
      name: read.name || "Dungeon Alchemist Map",
      width: read.width,
      height: read.height,
      padding: read.padding,
      backgroundColor,
      gridSize: read.grid.size,
      gridColor: read.grid.color,
      gridAlpha,
      gridDistance: read.grid.distance,
      gridUnits: read.grid.units,
      darkness: read.darkness,
      globalLight: read.globalLight
    }),
    levels,
    initialLevel: startId ?? levels[0]._id,
    walls,
    lights,
    flags: levels.length > 1 ? { [MODULE_ID]: { [TODO_FLAG]: true } } : {}
  };

  let scene;
  try {
    scene = await Scene.create(sceneData);
  } catch (err) {
    ui.notifications.error(t("DAT.Importer.SceneCreateFailed", { error: err.message }));
    console.error(err);
    return null;
  }
  if (!scene) { ui.notifications.error(t("DAT.Importer.SceneCreateEmpty")); return null; }

  // Stairs are made after the scene, because each end points at the others by id.
  let stairs = 0;
  const { stairwells, skipped } = stairwellsFromRegions(read.regions, levels.map((l) => l._id));
  if (skipped) console.warn(`[DA Importer] ${skipped} stair areas were not brought across (no floors, or no rectangle).`);
  if (stairwells.length) {
    try {
      const made = await createStairwells(scene, stairwells, { label: t("DAT.Stairs.DefaultName") });
      stairs = made.created;
      if (made.failed) ui.notifications.warn(t("DAT.Import.StairsFailed", { count: made.failed }));
    } catch (err) {
      console.error(err);
      ui.notifications.warn(t("DAT.Import.StairsFailed", { count: stairwells.length }));
    }
  }

  ui.notifications.info(t("DAT.Importer.CreatedStairs", {
    name: scene.name,
    levels: scene.levels?.size ?? levels.length,
    walls: scene.walls?.size ?? walls.length,
    lights: scene.lights?.size ?? lights.length,
    stairs
  }));
  queueSkyCover(scene).catch(() => {});

  const unknown = unknownSceneKeys(doc);
  if (unknown.length) {
    console.warn("[DA Importer] export data not brought across:", unknown);
    ui.notifications.warn(t("DAT.Importer.UnknownData", { keys: unknown.join(", ") }));
  }
  return scene;
}
