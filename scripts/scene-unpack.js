/**
 * Saving the floor pictures embedded in Dungeon Alchemist's one-file Foundry
 * V14 export as files in the world.
 *
 * A scene that carries its pictures inside it is sent whole to every player
 * when they join, tens of MB for one map. So the pictures are written to
 * `worlds/<world>/da-imported/<map>/` first, one floor at a time to keep
 * memory down, and the scene only ever points at the files. One floor that
 * can't be saved is named and skipped; it never stops the rest.
 */

import { requireGM, t } from "./util.js";
import { ensureUniqueSubfolder } from "./da-importer.js";
import { safeFolderName } from "./drop-files.js";
import { replaceLevelImage } from "./scene-levels-edit.js";
import { getSceneLevels } from "./levels.js";
import {
  HEAD_BYTES, isEmbedded, parseDataUri, base64ToBytes, embeddedBytes,
  pictureFileName, sceneFileName, slimSceneExport, readSceneExport
} from "./scene-export.js";

const MB = 1024 * 1024;
const FP = () => foundry.applications.apps?.FilePicker?.implementation;

/**
 * The first few KB of a file in Foundry's files, without downloading the
 * rest: the read stops after the first chunk whether or not the server
 * honours a range request.
 *
 * @param {string} url
 * @param {number} [bytes]
 * @returns {Promise<string>}  "" when it can't be read.
 */
export async function readHead(url, bytes = HEAD_BYTES) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok || !res.body) return "";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (text.length < bytes) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    return text.slice(0, bytes);
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
    try { controller.abort(); } catch (_) { /* already finished */ }
  }
}

/**
 * Decode and upload each floor's embedded picture, one at a time. A floor's
 * picture string is dropped as soon as it is saved so it can be freed.
 *
 * @param {{_id:string, name:string, src:string|null}[]} floors  Mutated: `src` is cleared once read.
 * @param {string} folder
 * @param {(done:number)=>void} step
 * @returns {Promise<{paths:Map<string,string>, failed:{name:string, error:string}[]}>}
 */
async function savePictures(floors, folder, step) {
  const paths = new Map();
  const failed = [];
  const taken = new Set();
  let done = 0;
  for (const [i, floor] of floors.entries()) {
    try {
      const pic = parseDataUri(floor.src);
      if (!pic) throw new Error(t("DAT.Unpack.NotPicture"));
      const bytes = typeof Uint8Array.fromBase64 === "function"
        ? Uint8Array.fromBase64(pic.base64)
        : base64ToBytes(pic.base64);
      floor.src = null;
      const name = pictureFileName(floor.name, i, pic.ext, taken);
      const result = await FP().upload("data", folder, new File([bytes], name, { type: pic.mime }), {}, { notify: false });
      if (!result?.path) throw new Error(t("DAT.Unpack.NoPath"));
      paths.set(floor._id, result.path);
    } catch (err) {
      console.warn(`[DA Toolkit] could not save the picture for "${floor.name}":`, err);
      failed.push({ name: floor.name, error: err?.message ?? String(err) });
    }
    step(++done);
  }
  return { paths, failed };
}

/** A progress note where this Foundry has one; a plain note where it does not. */
function progress(count, mb) {
  let note = null;
  try { note = ui.notifications?.info?.(t("DAT.Drop.Saving", { count, mb }), { progress: true }); } catch (_) { note = null; }
  return (done) => { try { note?.update?.({ pct: count ? done / count : 1 }); } catch (_) { /* the save carries on */ } };
}

/**
 * Save a raw scene export's pictures as files, plus a copy of the scene that
 * points at them, in a new folder under the world's `da-imported`.
 *
 * @param {object} params
 * @param {File} [params.file]          A dropped file.
 * @param {string} [params.url]         A file in Foundry's files.
 * @param {string} [params.fallbackName] Folder name when the export has none.
 * @returns {Promise<{folder:string, jsonPath:string, saved:number, failed:object[]}|null>}  null when nothing was saved.
 */
export async function unpackSceneExport({ file = null, url = "", fallbackName = "" } = {}) {
  if (!requireGM(t("DAT.Importer.GMOnly"))) return null;
  if (typeof FP()?.upload !== "function") { ui.notifications?.warn?.(t("DAT.Drop.NoUpload")); return null; }

  let doc;
  try {
    let text = file ? await file.text() : await (await fetch(url, { cache: "no-store" })).text();
    doc = JSON.parse(text);
    text = null;
  } catch (err) {
    ui.notifications?.error?.(t("DAT.Unpack.ReadFailed", { error: err.message }));
    return null;
  }
  const read = readSceneExport(doc);
  if (!read.levels.length) { ui.notifications?.error?.(t("DAT.Unpack.NoFloors")); return null; }

  let folder;
  try {
    folder = await ensureUniqueSubfolder(safeFolderName(read.name || fallbackName));
  } catch (err) {
    ui.notifications?.error?.(t("DAT.Importer.FolderFailed", { error: err.message }));
    return null;
  }

  // Work on the export's own floor entries so the slim copy keeps every other field.
  const floors = (Array.isArray(doc.levels) ? doc.levels : [])
    .filter((l) => l && typeof l === "object" && isEmbedded(l.background?.src))
    .map((l) => ({ _id: l._id, name: typeof l.name === "string" && l.name.trim() ? l.name.trim() : "floor", src: l.background.src, entry: l }));
  const mb = Math.max(1, Math.round(embeddedBytes(floors) / MB));
  const step = progress(floors.length, mb);
  for (const f of floors) f.entry.background.src = null;   // the slim copy must not carry them
  const { paths, failed } = await savePictures(floors, folder, step);
  for (const f of failed) ui.notifications?.warn?.(t("DAT.Drop.PictureFailed", { floor: f.name, error: f.error }));

  let jsonPath = "";
  try {
    const slim = slimSceneExport(doc, paths);
    const result = await FP().upload("data", folder, new File([JSON.stringify(slim)], sceneFileName(read.name || fallbackName), { type: "application/json" }), {}, { notify: false });
    jsonPath = result?.path ?? "";
    if (!jsonPath) throw new Error(t("DAT.Unpack.NoPath"));
  } catch (err) {
    ui.notifications?.error?.(t("DAT.Unpack.SceneFailed", { error: err.message }));
    return null;
  }
  return { folder, jsonPath, saved: paths.size, failed };
}

/**
 * For a scene already brought in with Foundry's own Import Data: save each
 * embedded floor picture as a file and point the floor at it. A floor whose
 * picture can't be saved keeps it embedded and is named.
 *
 * @param {Scene} scene
 * @returns {Promise<{saved:number, failed:object[]}|null>}
 */
export async function unpackScenePicturesInPlace(scene) {
  if (!requireGM(t("DAT.Importer.GMOnly"))) return null;
  if (!scene) return null;
  if (typeof FP()?.upload !== "function") { ui.notifications?.warn?.(t("DAT.Drop.NoUpload")); return null; }
  const floors = getSceneLevels(scene)
    .filter((l) => isEmbedded(l.background?.src))
    .map((l) => ({ _id: l._id, name: l.name || "floor", src: l.background.src }));
  if (!floors.length) return { saved: 0, failed: [] };

  let folder;
  try {
    folder = await ensureUniqueSubfolder(safeFolderName(scene.name));
  } catch (err) {
    ui.notifications?.error?.(t("DAT.Importer.FolderFailed", { error: err.message }));
    return null;
  }
  const step = progress(floors.length, Math.max(1, Math.round(embeddedBytes(floors) / MB)));
  const { paths, failed } = await savePictures(floors, folder, step);
  let saved = 0;
  for (const [levelId, path] of paths) {
    try {
      if (await replaceLevelImage(scene, levelId, path)) saved++;
      else failed.push({ name: floors.find((f) => f._id === levelId)?.name ?? levelId, error: t("DAT.Unpack.NotUpdated") });
    } catch (err) {
      failed.push({ name: floors.find((f) => f._id === levelId)?.name ?? levelId, error: err.message });
    }
  }
  for (const f of failed) ui.notifications?.warn?.(t("DAT.Dash.SaveFailed", { floor: f.name, error: f.error }));
  if (saved) ui.notifications?.info?.(t("DAT.Dash.Saved", { count: saved }));
  return { saved, failed };
}
