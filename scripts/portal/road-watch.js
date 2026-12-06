/**
 * The GM's side of roads: one client (the active GM) watches token and Region
 * changes on every scene and does the writes a road needs.
 *
 * - A gather road whose whole party is on it sets off after a short pause
 *   (`TRAVEL_DELAY_MS`), re-checked when the pause ends, so the last token's
 *   move is seen to land first.
 * - Tokens that stepped off the end they arrived on are taken off its
 *   "just arrived" list.
 * - On an "own" road native `teleportToken` moves the token; when it turns up
 *   on the far scene having just left the near one, its owners' views follow.
 * - Removing one end of a road, or a whole scene, removes the other end too,
 *   and says so.
 *
 * With no GM connected none of this runs: nobody moves, and players are told.
 */

import { MODULE_ID, ROAD_FLAG } from "../constants.js";
import { t } from "../util.js";
import { getSceneRoads, getRoadFlag, pairedPartner, roadStateFor, travelRoad, isTravelling, pullOwners, roadArea, partyFacts } from "./road-core.js";
import { roadLeadsOn } from "./road-flag.js";
import { keepArrived, insideArea, tokenCenter, recentlyLeft, isPartyToken } from "./road-party.js";

/** Pause between the whole party being on the road and setting off. */
const TRAVEL_DELAY_MS = 1200;
/** How long a token that left a scene counts as on its way down a road. */
const LEFT_WINDOW_MS = 10000;

// Keyed by road end, not by road: each end's trip is its own, so a check of
// the far scene can't call off a party waiting at this end.
const _pendingTravel = new Map();   // "sceneId.regionId" -> timer
const _sceneTimers = new Map();     // sceneId -> debounce timer
let _left = [];                     // {actorId, sceneId, at}

const isActiveGM = () => !!game.users?.activeGM?.isSelf;

/** Look at every road on a scene: tidy who has arrived, start or call off a trip. */
async function checkScene(scene) {
  if (!isActiveGM() || !scene) return;
  for (const { region, road } of getSceneRoads(scene)) {
    if (isTravelling(road.linkId)) continue;
    const state = roadStateFor(scene, region, road);
    if (road.arrived.length) {
      const kept = keepArrived(road.arrived, state.inside);
      if (kept.length !== road.arrived.length) {
        try { await region.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}.arrived`]: kept }); }
        catch (err) { console.warn("[DA Toolkit] could not tidy a road's arrivals (non-fatal):", err); }
        continue;   // the update comes back through here with the new list
      }
    }
    if (road.mode !== "gather" || !roadLeadsOn(road)) continue;
    if (state.shouldTravel) scheduleTravel(scene.id, region.id);
    else cancelTravel(scene.id, region.id);
  }
}

function scheduleTravel(sceneId, regionId) {
  const key = `${sceneId}.${regionId}`;
  if (_pendingTravel.has(key)) return;
  _pendingTravel.set(key, setTimeout(() => {
    _pendingTravel.delete(key);
    const region = game.scenes?.get(sceneId)?.regions?.get(regionId);
    if (!region || !isActiveGM()) return;
    travelRoad(region).catch((err) => console.warn("[DA Toolkit] road travel failed (non-fatal):", err));
  }, TRAVEL_DELAY_MS));
}

function cancelTravel(sceneId, regionId) {
  const key = `${sceneId}.${regionId}`;
  clearTimeout(_pendingTravel.get(key));
  _pendingTravel.delete(key);
}

/** Coalesce a burst of token moves on one scene into one look. */
function scheduleCheck(scene) {
  if (!scene?.id || !isActiveGM()) return;
  clearTimeout(_sceneTimers.get(scene.id));
  _sceneTimers.set(scene.id, setTimeout(() => {
    _sceneTimers.delete(scene.id);
    checkScene(scene).catch((err) => console.warn("[DA Toolkit] road check failed (non-fatal):", err));
  }, 150));
}

/**
 * A token was created: if it stands on the arrival area of an "own" road and a
 * token of the same actor just left the road's other scene, it came down the
 * road, so its owners' views follow it. Checked after a moment because the
 * native teleport may create the new token before it deletes the old one.
 */
function onTokenCreated(doc) {
  if (!isActiveGM()) return;
  const scene = doc?.parent;
  const actorId = doc?.actorId ?? doc?.actor?.id;
  if (!scene || !actorId) return;
  if (!isPartyToken(partyFacts(doc))) return;
  setTimeout(() => {
    try {
      const live = scene.tokens?.get(doc.id);
      if (!live) return;
      const gs = scene.grid?.size ?? 100;
      for (const { region, road } of getSceneRoads(scene)) {
        if (road.mode !== "own") continue;
        const from = pairedPartner(region);
        const fromRoad = getRoadFlag(from);
        // Only an end the other end's teleport actually leads to.
        if (!fromRoad || !roadLeadsOn(fromRoad)) continue;
        if (!insideArea(tokenCenter(live, gs), live.elevation ?? 0, roadArea(region))) continue;
        if (!recentlyLeft(_left, { actorId, sceneId: from.parent?.id, now: Date.now(), windowMs: LEFT_WINDOW_MS })) continue;
        pullOwners(scene, [live], from.parent);
        return;
      }
    } catch (err) {
      console.warn("[DA Toolkit] following a token down a road failed (non-fatal):", err);
    }
  }, 1500);
}

function onTokenDeleted(doc) {
  if (!isActiveGM()) return;
  const actorId = doc?.actorId ?? doc?.actor?.id;
  if (!actorId || !doc?.parent?.id) return;
  const now = Date.now();
  _left = _left.filter((e) => now - e.at <= LEFT_WINDOW_MS);
  _left.push({ actorId, sceneId: doc.parent.id, at: now });
}

/** One end of a road went, by any tool: take the other end with it. */
function onRegionDeleted(region, options) {
  if (!isActiveGM() || options?.daRoadCascade) return;
  const road = getRoadFlag(region);
  if (!road) return;
  cancelTravel(region.parent?.id, region.id);
  // Only a partner that points back: a copied scene's road end must not take the original's road with it.
  const other = pairedPartner(region);
  if (!other) return;
  const sceneName = other.parent?.name ?? "";
  other.delete({ daRoadCascade: true })
    .then(() => ui.notifications?.info?.(t("DAT.Road.OtherEndRemoved", { scene: sceneName })))
    .catch((err) => {
      ui.notifications?.warn?.(t("DAT.Road.OtherEndLeft", { scene: sceneName }));
      console.warn("[DA Toolkit] could not remove a road's other end:", err);
    });
}

/** A scene went: the road ends on other scenes that led to it go too. */
async function onSceneDeleted(deleted) {
  if (!isActiveGM() || !deleted?.id) return;
  let removed = 0;
  for (const scene of game.scenes?.contents ?? []) {
    for (const { region, road } of getSceneRoads(scene)) {
      if (road.toScene !== deleted.id) continue;
      try { await region.delete({ daRoadCascade: true }); removed++; }
      catch (err) { console.warn("[DA Toolkit] could not remove a road to a deleted scene:", err); }
    }
  }
  if (removed) ui.notifications?.info?.(t("DAT.Road.SceneGoneRemoved", { count: removed, scene: deleted.name ?? "" }));
}

/** Register the GM watcher's hooks once at init; each handler checks it is the active GM. */
export function registerRoadWatch() {
  for (const h of ["createToken", "updateToken", "deleteToken"]) {
    Hooks.on(h, (doc) => scheduleCheck(doc?.parent));
  }
  Hooks.on("createToken", (doc) => onTokenCreated(doc));
  Hooks.on("deleteToken", (doc) => onTokenDeleted(doc));
  for (const h of ["createRegion", "updateRegion"]) {
    Hooks.on(h, (doc) => { if (getRoadFlag(doc)) scheduleCheck(doc.parent); });
  }
  Hooks.on("deleteRegion", (doc, options) => onRegionDeleted(doc, options));
  Hooks.on("deleteScene", (scene) => {
    onSceneDeleted(scene).catch((err) => console.warn("[DA Toolkit] road tidy after a scene delete failed (non-fatal):", err));
  });
  // A GM taking over (or logging in) picks up any party already waiting.
  Hooks.once("ready", () => { for (const s of game.scenes?.contents ?? []) scheduleCheck(s); });
  Hooks.on("userConnected", () => { for (const s of game.scenes?.contents ?? []) scheduleCheck(s); });
}
