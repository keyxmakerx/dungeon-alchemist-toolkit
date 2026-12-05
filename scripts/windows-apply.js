/**
 * Writes a window choice into a scene, using Foundry's own wall fields and
 * doors. The rules for each choice live in windows.js; this file only reads
 * the scene's walls and sends the writes.
 */

import { MODULE_ID } from "./constants.js";
import { requireGM, t } from "./util.js";
import { floorWindows, shuttersOf, orphanShutters, sharedMode, windowChanges, windowMode } from "./windows.js";

function wallData(scene) {
  return (scene?.walls?.contents ?? []).map((w) => (typeof w.toObject === "function" ? w.toObject() : w));
}

/**
 * The windows on one floor, the ones picked on the map among them, and the
 * mode they share.
 *
 * @param {Scene}  scene
 * @param {string} levelId
 */
export function describeWindows(scene, levelId) {
  const walls = wallData(scene);
  const windows = floorWindows(walls, levelId, MODULE_ID);
  const shutters = shuttersOf(walls, windows.map((w) => w._id), MODULE_ID);
  const picked = pickedWindowIds(scene, windows);
  return { count: windows.length, picked: picked.length, mode: sharedMode(windows, shutters, MODULE_ID) };
}

// Windows on this floor that the GM has selected with Foundry's own wall tools.
function pickedWindowIds(scene, windows) {
  if (scene?.id !== canvas?.scene?.id) return [];
  const ids = new Set(windows.map((w) => w._id));
  return (canvas?.walls?.controlled ?? []).map((p) => p.document?.id).filter((id) => ids.has(id));
}

/**
 * Give the floor's windows one mode: the ones selected on the map if any are,
 * otherwise all of them. Returns how many windows were not already in that mode.
 *
 * @param {Scene}  scene
 * @param {string} levelId
 * @param {string} mode  One of WINDOW_MODES.
 */
let busy = false;

export async function applyWindowMode(scene, levelId, mode) {
  if (!requireGM()) return 0;
  // A second click while the first is still writing would lay a second shutter.
  if (busy) return 0;
  busy = true;
  try {
    const walls = wallData(scene);
    let windows = floorWindows(walls, levelId, MODULE_ID);
    const picked = new Set(pickedWindowIds(scene, windows));
    if (picked.size) windows = windows.filter((w) => picked.has(w._id));
    if (!windows.length) return 0;
    const shutters = shuttersOf(walls, windows.map((w) => w._id), MODULE_ID);
    const upClose = Number(scene.grid?.distance) > 0 ? Number(scene.grid.distance) : 5;
    const covered = new Set(shutters.map((s) => s.flags?.[MODULE_ID]?.shutterOf));
    const changing = windows.filter((w) => windowMode(w, covered.has(w._id)) !== mode).length;
    const { update, create, remove } = windowChanges(windows, shutters, mode, { moduleId: MODULE_ID, upClose });
    remove.push(...orphanShutters(walls, MODULE_ID).map((w) => w._id));
    if (remove.length) await scene.deleteEmbeddedDocuments("Wall", remove);
    if (update.length) await scene.updateEmbeddedDocuments("Wall", update);
    if (create.length) await scene.createEmbeddedDocuments("Wall", create);
    return changing;
  } catch (err) {
    console.error("[DA Toolkit] window change failed", err);
    ui.notifications?.error?.(t("DAT.Windows.Failed", { error: err.message }));
    return 0;
  } finally {
    busy = false;
  }
}
