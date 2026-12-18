/**
 * Roads between scenes — the data model and every write.
 *
 * A road is two native Regions on two scenes, each flagged with a road flag
 * (`road-flag.js`) naming the other. In "own" mode each end that leads on
 * carries a native `teleportToken` behavior pointing at the other end, so the
 * road keeps working without this module; in "gather" mode the ends carry no
 * behavior and the active GM's client moves the waiting party itself
 * (`travelRoad`). Only GM clients write; players' clients read the same flags
 * and token positions to draw the glow and the messages.
 */

import { MODULE_ID, ROAD_FLAG } from "../constants.js";
import { getSceneLevels } from "../levels.js";
import { requireGM, t } from "../util.js";
import { replaceTeleportBehavior, regionLevelId } from "./portal-core.js";
import { readRoadFlag, roadFlagPair, roadLeadsOn, ROAD_MODES, DEFAULT_ROAD_MODE } from "./road-flag.js";
import { isPartyToken, insideArea, tokenCenter, roadState, ownersToPull } from "./road-party.js";
import { arrivalSpots } from "./road-arrival.js";

/** The road's colour on the Regions layer and behind its sign. */
export const ROAD_COLOR = "#a8753a";

/** A road moves at once, without the native confirm box. */
const ROAD_TELEPORT = { choice: false, revealed: true };

/** Links being travelled right now, so neither end sets off twice. */
const _travelling = new Set();

/** Whether this road is in the middle of moving a party. */
export function isTravelling(linkId) {
  return _travelling.has(linkId);
}

const asArray = (coll) => coll?.contents ?? Array.from(coll?.values?.() ?? coll ?? []);

/**
 * The road flag on a Region, read through `readRoadFlag`, or null.
 * @param {RegionDocument} region
 */
export function getRoadFlag(region) {
  if (!region) return null;
  const raw = typeof region.getFlag === "function"
    ? region.getFlag(MODULE_ID, ROAD_FLAG)
    : region.flags?.[MODULE_ID]?.[ROAD_FLAG];
  return readRoadFlag(raw);
}

/**
 * Every road end on a scene.
 * @param {Scene} scene
 * @returns {{region:RegionDocument, road:object}[]}
 */
export function getSceneRoads(scene) {
  const out = [];
  for (const region of asArray(scene?.regions)) {
    const road = getRoadFlag(region);
    if (road) out.push({ region, road });
  }
  return out;
}

/** The scene at the other end of a road, or null. */
export function partnerScene(road) {
  return (road?.toScene && game.scenes?.get(road.toScene)) || null;
}

/** The Region a road's flag points at, or null once it is gone. */
export function partnerRegion(road) {
  return partnerScene(road)?.regions?.get?.(road?.toRegion) ?? null;
}

/**
 * The other end of this road end, only if it points back here. A duplicated
 * or imported scene carries a copy of a road end that still names the
 * original's partner; that partner doesn't name the copy, so deleting or
 * changing the copy must never reach it.
 *
 * @param {RegionDocument} region
 * @returns {RegionDocument|null}
 */
export function pairedPartner(region) {
  const other = partnerRegion(getRoadFlag(region));
  const back = getRoadFlag(other);
  if (!back || back.toScene !== region?.parent?.id || back.toRegion !== region?.id) return null;
  return other;
}

/** The scene name players may see: its navigation name when the GM set one. */
export function playerSceneName(scene) {
  return scene?.navName || scene?.name || "";
}

/**
 * The sign text for one end: the GM's own words, else "To <scene>", or for the
 * arrival end of a one-way road "From <scene>". Read live, so renaming a scene
 * renames its signs.
 */
export function roadSignText(road) {
  if (road?.label) return road.label;
  const target = partnerScene(road);
  const scene = target ? playerSceneName(target) : t("DAT.Road.Gone");
  return t(roadLeadsOn(road) ? "DAT.Road.SignTo" : "DAT.Road.SignFrom", { scene });
}

/** A Region's shapes and elevation, in the shape `insideArea` reads. */
export function roadArea(region) {
  const shapes = asArray(region?.shapes).map((s) => (typeof s?.toObject === "function" ? s.toObject() : s));
  return { shapes, bottom: region?.elevation?.bottom ?? null, top: region?.elevation?.top ?? null };
}

/** The bounding box of a Region's shapes, in pixels, or null. */
function areaBox(region) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of roadArea(region).shapes) {
    if (s?.hole) continue;
    if (Number.isFinite(s?.width)) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x + s.width); y1 = Math.max(y1, s.y + (s.height ?? s.width)); }
    else if (Number.isFinite(s?.radius)) { x0 = Math.min(x0, s.x - s.radius); y0 = Math.min(y0, s.y - s.radius); x1 = Math.max(x1, s.x + s.radius); y1 = Math.max(y1, s.y + s.radius); }
    else if (Number.isFinite(s?.radiusX)) { x0 = Math.min(x0, s.x - s.radiusX); y0 = Math.min(y0, s.y - s.radiusY); x1 = Math.max(x1, s.x + s.radiusX); y1 = Math.max(y1, s.y + s.radiusY); }
    else if (Array.isArray(s?.points)) {
      for (let i = 0; i + 1 < s.points.length; i += 2) { x0 = Math.min(x0, s.points[i]); x1 = Math.max(x1, s.points[i]); y0 = Math.min(y0, s.points[i + 1]); y1 = Math.max(y1, s.points[i + 1]); }
    }
  }
  return Number.isFinite(x0) && x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

/**
 * Who is on a road and whether the party sets off, worked out from token
 * positions alone so every client agrees without a write.
 *
 * @param {Scene} scene
 * @param {RegionDocument} region
 * @param {object} road
 * @returns {{party:TokenDocument[], waiting:TokenDocument[], inside:Set<string>, shouldTravel:boolean}}
 */
export function roadStateFor(scene, region, road) {
  const gs = scene?.grid?.size ?? 100;
  const area = roadArea(region);
  const docs = asArray(scene?.tokens);
  const inside = new Set();
  const players = onlinePlayers();
  const rows = docs.map((doc) => {
    const isIn = insideArea(tokenCenter(doc, gs), doc.elevation ?? 0, area);
    if (isIn) inside.add(doc.id);
    return { id: doc.id, inside: isIn, party: isPartyToken(partyFacts(doc, players)) };
  });
  const state = roadState({ tokens: rows, arrived: road?.arrived ?? [] });
  const byId = new Map(docs.map((d) => [d.id, d]));
  return {
    party: state.party.map((id) => byId.get(id)).filter(Boolean),
    waiting: state.waiting.map((id) => byId.get(id)).filter(Boolean),
    inside,
    shouldTravel: state.shouldTravel
  };
}

/** Players logged in now. */
function onlinePlayers() {
  return asArray(game.users).filter((u) => u?.active && !u.isGM);
}

/**
 * What `isPartyToken` reads about a token.
 * @param {TokenDocument} doc
 * @param {User[]} [players]  The logged-in players, when the caller already has them.
 */
export function partyFacts(doc, players = onlinePlayers()) {
  const actor = doc?.actor;
  let ownerOnline = true;
  if (actor && typeof actor.testUserPermission === "function") {
    ownerOnline = players.some((u) => {
      try { return actor.testUserPermission(u, "OWNER"); } catch (_) { return false; }
    });
  }
  return { hasPlayerOwner: actor?.hasPlayerOwner ?? doc?.hasPlayerOwner, hidden: doc?.hidden, ownerOnline };
}

/** The Region source for one road end, on the floor it was drawn on. */
function roadRegionData({ scene, rect, levelId, flag, name }) {
  const levels = getSceneLevels(scene);
  const level = levels.find((l) => l._id === levelId) ?? null;
  const gs = scene?.grid?.size ?? 100;
  const data = {
    name,
    color: ROAD_COLOR,
    highlightMode: "shapes",
    hidden: false,
    shapes: [{
      type: "rectangle", x: rect.x, y: rect.y,
      width: rect.width > 0 ? rect.width : gs, height: rect.height > 0 ? rect.height : gs,
      hole: false, rotation: 0
    }],
    flags: { [MODULE_ID]: { [ROAD_FLAG]: flag } }
  };
  // On a scene with floors the road sits on one floor, like a stair end.
  if (level) {
    data.levels = [level._id];
    data.elevation = { bottom: level.elevation?.bottom ?? 0, top: level.elevation?.top ?? null };
  }
  return data;
}

/** Point each end that leads on at the other with a native teleport, or take the teleports off. */
async function wireTeleports(a, b, flagA, flagB, mode) {
  const uuidOf = (r) => r.uuid ?? `Scene.${r.parent?.id}.Region.${r.id}`;
  await replaceTeleportBehavior(a, mode === "own" && roadLeadsOn(flagA) ? [uuidOf(b)] : [], ROAD_TELEPORT, "");
  await replaceTeleportBehavior(b, mode === "own" && roadLeadsOn(flagB) ? [uuidOf(a)] : [], ROAD_TELEPORT, "");
}

/**
 * Make a road: one Region on each scene, flagged with each other's ids, and in
 * "own" mode joined with native teleports. If anything fails, whatever was
 * made is taken away again, so no half road is left behind.
 *
 * @param {object} p
 * @param {{scene:Scene, rect:object, levelId:string|null, label?:string}} p.from  Where the party sets off.
 * @param {{scene:Scene, rect:object, levelId:string|null, label?:string}} p.to    Where it arrives.
 * @param {"gather"|"own"} [p.mode]
 * @param {boolean} [p.twoWay]
 * @returns {Promise<[RegionDocument, RegionDocument]|null>}
 */
export async function createRoad({ from, to, mode = DEFAULT_ROAD_MODE, twoWay = true }) {
  if (!requireGM()) return null;
  if (!from?.scene || !to?.scene) throw new Error("A road needs two scenes.");
  if (from.scene.id === to.scene.id) throw new Error("Both ends of a road are on the same scene; use a teleport instead.");
  const linkId = foundry.utils.randomID();
  const roadMode = ROAD_MODES.includes(mode) ? mode : DEFAULT_ROAD_MODE;
  const seed = (role, label) => ({ linkId, mode: roadMode, twoWay: !!twoWay, role, label: label ?? "", arrived: [] });

  let a = null, b = null;
  try {
    [a] = await from.scene.createEmbeddedDocuments("Region", [roadRegionData({
      scene: from.scene, rect: from.rect, levelId: from.levelId, flag: seed("entrance", from.label),
      name: t("DAT.Road.RegionName", { scene: to.scene.name })
    })]);
    [b] = await to.scene.createEmbeddedDocuments("Region", [roadRegionData({
      scene: to.scene, rect: to.rect, levelId: to.levelId, flag: seed("destination", to.label),
      name: t("DAT.Road.RegionName", { scene: from.scene.name })
    })]);
    if (!a || !b) throw new Error("Region creation returned no documents.");
    const [flagA, flagB] = roadFlagPair({
      linkId, mode: roadMode, twoWay: !!twoWay,
      from: { sceneId: from.scene.id, regionId: a.id, label: from.label },
      to: { sceneId: to.scene.id, regionId: b.id, label: to.label }
    });
    await a.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}`]: flagA });
    await b.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}`]: flagB });
    await wireTeleports(a, b, flagA, flagB, roadMode);
    return [a, b];
  } catch (err) {
    for (const r of [a, b]) {
      try { if (r) await r.delete({ daRoadCascade: true }); } catch (_) { /* the first error is the one to report */ }
    }
    throw err;
  }
}

/**
 * Change a road's mode and sign texts. Both ends change together; a mode change
 * adds or takes off the native teleports, and clears who had just arrived.
 *
 * @param {RegionDocument} region   Either end.
 * @param {{mode?:string, label?:string, otherLabel?:string}} changes
 */
export async function updateRoad(region, { mode, label, otherLabel } = {}) {
  if (!requireGM()) return;
  const road = getRoadFlag(region);
  if (!road) throw new Error("That road no longer exists.");
  const other = pairedPartner(region);
  const otherRoad = getRoadFlag(other);
  const nextMode = ROAD_MODES.includes(mode) ? mode : road.mode;
  const flagA = readRoadFlag({ ...road, mode: nextMode, label: label ?? road.label, arrived: nextMode === road.mode ? road.arrived : [] });
  await region.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}`]: flagA });
  if (other && otherRoad) {
    const flagB = readRoadFlag({ ...otherRoad, mode: nextMode, label: otherLabel ?? otherRoad.label, arrived: nextMode === otherRoad.mode ? otherRoad.arrived : [] });
    await other.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}`]: flagB });
    await wireTeleports(region, other, flagA, flagB, nextMode);
  } else {
    // The other end is gone: nothing to point at.
    await replaceTeleportBehavior(region, [], ROAD_TELEPORT, "");
  }
}

/**
 * Remove a road: both ends. The deletions carry `daRoadCascade` so the
 * deleteRegion watcher doesn't try to remove the other end a second time.
 *
 * @param {RegionDocument} region  Either end.
 */
export async function deleteRoad(region) {
  if (!requireGM()) return;
  const other = pairedPartner(region);
  if (other) await other.delete({ daRoadCascade: true });
  await region.delete({ daRoadCascade: true });
}

/**
 * The users who own any of these actors, in the shape `ownersToPull` reads.
 * `stayed` are the party tokens left on the scene the travellers came from.
 */
function userRows(actors, stayed) {
  const owns = (u, a) => { try { return a.testUserPermission(u, "OWNER"); } catch (_) { return false; } };
  return asArray(game.users).map((u) => ({
    id: u.id,
    active: !!u.active,
    isGM: !!u.isGM,
    viewedScene: u.viewedScene ?? null,
    character: u.character?.id ?? null,
    staysOwns: stayed.filter((d) => d?.actor && owns(u, d.actor)).length,
    owns: actors.filter((a) => owns(u, a)).map((a) => a.id)
  }));
}

/**
 * Bring the owners of these tokens' actors to the scene they are now on.
 * Everyone else stays where they are; a GM is never moved.
 *
 * @param {Scene} scene
 * @param {TokenDocument[]} tokens
 * @param {Scene|null} [fromScene]  Where they came from, so a co-owner whose own token stayed there isn't moved.
 * @returns {string[]} the ids of the users pulled
 */
export function pullOwners(scene, tokens, fromScene = null) {
  if (!game.user?.isGM || !scene) return [];
  const actors = [...new Set(tokens.map((tk) => tk?.actor).filter(Boolean))];
  const actorIds = new Set(actors.map((a) => a.id));
  const stayed = asArray(fromScene?.tokens)
    .filter((d) => isPartyToken(partyFacts(d)) && !actorIds.has(d.actorId ?? d.actor?.id));
  const ids = ownersToPull(userRows(actors, stayed), scene.id);
  if (!ids.length) return [];
  if (typeof scene.pullUsers !== "function") {
    console.warn("[DA Toolkit] Scene#pullUsers is missing on this build; players stay on their scene.");
    return [];
  }
  scene.pullUsers(ids);
  return ids;
}

/** Stand the arrived tokens side by side on the arrival area, on the grid. */
async function lineUp(dest, created) {
  const scene = dest.parent;
  const box = areaBox(dest);
  if (!box || !created.length) return;
  const gs = scene.grid?.size ?? 100;
  const createdIds = new Set(created.map((d) => d.id));
  const { bottom, top } = roadArea(dest);
  const sameFloor = (d) => {
    const e = d.elevation ?? 0;
    return !(Number.isFinite(bottom) && e < bottom) && !(Number.isFinite(top) && top > (bottom ?? -Infinity) && e >= top);
  };
  const occupied = asArray(scene.tokens)
    .filter((d) => !createdIds.has(d.id) && sameFloor(d))
    .map((d) => ({ x: d.x, y: d.y, width: (d.width ?? 1) * gs, height: (d.height ?? 1) * gs }));
  // Side by side in squares only makes sense on a square or gridless map; on a
  // hex map Foundry's own placement from the teleport stands.
  const grid = scene.grid ?? {};
  const types = globalThis.CONST?.GRID_TYPES ?? {};
  const squareish = grid.isSquare === true || grid.isGridless === true
    || (grid.type !== undefined && (grid.type === types.SQUARE || grid.type === types.GRIDLESS));
  if (!squareish) return;
  // Where the grid lines fall: the token's own snapping knows, so take the offset from it.
  let origin = { x: 0, y: 0 };
  try {
    const p = created[0].getSnappedPosition?.({ x: box.x, y: box.y });
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) origin = { x: ((p.x % gs) + gs) % gs, y: ((p.y % gs) + gs) % gs };
  } catch (_) { /* lines from the map's corner */ }
  const spots = arrivalSpots({
    area: box, gridSize: gs, origin,
    tokens: created.map((d) => ({ id: d.id, width: d.width, height: d.height })),
    occupied
  });
  // A spot outside the area could be past a wall or off the map, so a token
  // that doesn't fit keeps the place Foundry's teleport found inside the area.
  const fits = (s, d) => s.x >= box.x - 1 && s.y >= box.y - 1
    && s.x + (d.width ?? 1) * gs <= box.x + box.width + 1 && s.y + (d.height ?? 1) * gs <= box.y + box.height + 1;
  const updates = spots
    .filter((s) => { const d = scene.tokens.get(s.id); return d && !s.overlap && fits(s, d) && (d.x !== s.x || d.y !== s.y); })
    .map((s) => ({ _id: s.id, x: s.x, y: s.y }));
  if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { animate: false });
}

/**
 * Move everyone waiting on a gather road to its other end, together. Without
 * `force` the party sets off only when every party token on the scene is on
 * the road; the GM's Travel now passes `force` and takes whoever is waiting.
 * Tokens not waiting stay put. Afterwards the arrived tokens stand side by
 * side, are marked as just arrived (so they don't set straight off back), and
 * their owners' views follow them.
 *
 * @param {RegionDocument} region  The end the party is waiting on.
 * @param {{force?:boolean}} [opts]
 * @returns {Promise<boolean>} whether anyone travelled
 */
export async function travelRoad(region, { force = false } = {}) {
  if (!requireGM()) return false;
  // One GM moves the party, so two GMs pressing at once can't move it twice.
  const active = game.users?.activeGM;
  if (active && !active.isSelf) {
    ui.notifications?.warn?.(t("DAT.Road.NotActiveGM", { name: active.name ?? "" }));
    return false;
  }
  const scene = region?.parent;
  const road = getRoadFlag(region);
  if (!scene || !road || road.mode !== "gather" || !roadLeadsOn(road)) return false;
  if (_travelling.has(road.linkId)) return false;
  const dest = pairedPartner(region);
  if (!dest) { ui.notifications?.warn?.(t("DAT.Road.PartnerGone")); return false; }
  const state = roadStateFor(scene, region, road);
  if (!state.waiting.length) {
    if (force) ui.notifications?.info?.(t("DAT.Road.NobodyWaiting"));
    return false;
  }
  if (!force && !state.shouldTravel) return false;
  if (typeof dest.teleportTokens !== "function" && typeof dest.teleportToken !== "function") {
    ui.notifications?.error?.(t("DAT.Road.NoTeleport"));
    return false;
  }

  _travelling.add(road.linkId);
  try {
    const destScene = dest.parent;
    const level = regionLevelId(dest);
    const opts = { pan: false, placement: "random", snap: true, avoidOccupied: true };
    let created = [];
    if (typeof dest.teleportTokens === "function") {
      const moved = await dest.teleportTokens(state.waiting, { ...opts, ...(level ? { level } : {}) });
      created = Array.from(moved?.values?.() ?? []).filter(Boolean);
    } else {
      for (const tk of state.waiting) created.push(await dest.teleportToken(tk, opts));
      created = created.filter(Boolean);
    }
    // Before anything else sees them standing there.
    const destRoad = getRoadFlag(dest);
    if (destRoad && created.length) {
      // Anyone already standing there counts as arrived too: otherwise a scout
      // waiting on the far end would count as someone new and send the whole
      // party straight back.
      const already = [...roadStateFor(destScene, dest, destRoad).inside];
      const arrived = [...new Set([...destRoad.arrived, ...already, ...created.map((d) => d.id)])];
      await dest.update({ [`flags.${MODULE_ID}.${ROAD_FLAG}.arrived`]: arrived });
    }
    try { await lineUp(dest, created); } catch (err) { console.warn("[DA Toolkit] lining up the arrived party failed (non-fatal):", err); }
    pullOwners(destScene, created, scene);
    ui.notifications?.info?.(t("DAT.Road.Travelled", { count: created.length, scene: destScene.name }));
    return created.length > 0;
  } catch (err) {
    ui.notifications?.error?.(t("DAT.Road.TravelFailed", { error: err.message }));
    console.error(err);
    return false;
  } finally {
    _travelling.delete(road.linkId);
  }
}
