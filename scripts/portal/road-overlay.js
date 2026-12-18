/**
 * What everyone sees of roads, drawn on each client from shared data (road
 * flags and token positions) with no writes:
 *
 * - a road sign over each end on the viewed scene and floor ("To Saltreach
 *   Docks"); players see only ends that lead somewhere and aren't hidden;
 * - while party tokens wait on a gather road, the road area glows, slowly
 *   brightening and dimming (`pulseAlpha`), or holding steady when the
 *   browser asks for reduced motion;
 * - a strip of messages: players read about the roads on their scene; the GM
 *   reads about every scene, with a Travel now button on each.
 *
 * Everything is feature-detected and wrapped: a canvas mismatch leaves the
 * glow or the sign out, never an error, and roads still work without them.
 */

import { getCurrentLevelId } from "../levels.js";
import { t } from "../util.js";
import { drawCanvasLabel } from "./canvas-label.js";
import { regionCenter, regionLevelIds } from "./portal-core.js";
import { getSceneRoads, roadStateFor, roadSignText, roadArea, travelRoad, partnerScene, playerSceneName, ROAD_COLOR } from "./road-core.js";
import { roadLeadsOn } from "./road-flag.js";
import { viewerKind, shortNames, roadMessage, pulseAlpha } from "./road-display.js";
import { insideArea, tokenCenter } from "./road-party.js";

const COLOR = Number.parseInt(ROAD_COLOR.slice(1), 16);

/** @type {PIXI.Container|null} */
let _layer = null;
/** Glow graphics currently on the map. */
let _glows = [];
let _tickerFn = null;
let _debounce = null;
/** @type {HTMLElement|null} */
let _strip = null;
/** What the strip last said, so screen readers aren't told the same thing twice. */
let _stripKey = "";

/**
 * Whether this player can see a road's spot right now. The map layer sits
 * above the fog, so without this a sign behind a wall would give the road
 * away. If Foundry can't answer, the sign is hidden rather than leaked.
 */
function playerSees(region, center) {
  try {
    const vis = canvas?.visibility;
    if (!center || typeof vis?.testVisibility !== "function") return false;
    if (canvas?.scene?.tokenVision === false) return true; // no vision on this scene: all in plain view
    const gs = canvas?.scene?.grid?.size ?? 100;
    return !!vis.testVisibility(center, { tolerance: gs / 2 });
  } catch (_) {
    return false;
  }
}

/** Whether one of this player's own tokens stands on the road: then they see where they stand. */
function ownsTokenInside(scene, region) {
  try {
    const gs = scene?.grid?.size ?? 100;
    const area = roadArea(region);
    const docs = scene?.tokens?.contents ?? [];
    return docs.some((d) => (d.isOwner || d.actor?.isOwner) && insideArea(tokenCenter(d, gs), d.elevation ?? 0, area));
  } catch (_) {
    return false;
  }
}

function reducedMotion() {
  try { return !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches; } catch (_) { return false; }
}

function ensureLayer() {
  const parent = canvas?.interface ?? canvas?.controls;
  if (!parent) return null;
  if (_layer && !_layer.destroyed && _layer.parent) return _layer;
  try { _layer?.destroy({ children: true }); } catch (_) { /* ignore */ }
  _layer = null;
  try {
    _layer = new PIXI.Container();
    _layer.eventMode = "none";
    _layer.zIndex = 150;
    parent.addChild(_layer);
  } catch (_) {
    _layer = null;
  }
  return _layer;
}

/** Draw a Region's shapes into a Graphics, filled and outlined in the road colour. */
function drawArea(g, region) {
  g.lineStyle(4, COLOR, 1);
  for (const s of roadArea(region).shapes) {
    if (!s || s.hole) continue;
    g.beginFill(COLOR, 0.6);
    if (s.type === "rectangle") {
      const w = s.width ?? 0, h = s.height ?? 0;
      const rot = ((s.rotation ?? 0) * Math.PI) / 180;
      if (!rot) g.drawRect(s.x, s.y, w, h);
      else {
        const cx = s.x + w / 2, cy = s.y + h / 2;
        const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
          .flatMap(([dx, dy]) => [cx + dx * Math.cos(rot) - dy * Math.sin(rot), cy + dx * Math.sin(rot) + dy * Math.cos(rot)]);
        g.drawPolygon(pts);
      }
    } else if (s.type === "circle") g.drawCircle(s.x, s.y, s.radius ?? 0);
    else if (s.type === "ellipse") g.drawEllipse(s.x, s.y, s.radiusX ?? 0, s.radiusY ?? 0);
    else if (s.type === "polygon" && Array.isArray(s.points)) g.drawPolygon(s.points);
    g.endFill();
  }
}

/** Animate the glows while there are any; steady (no ticker) for reduced motion. */
function syncTicker() {
  const ticker = canvas?.app?.ticker;
  const reduced = reducedMotion();
  const want = _glows.length > 0 && !reduced && !!ticker;
  if (!want && _tickerFn) {
    try { ticker?.remove(_tickerFn); } catch (_) { /* ignore */ }
    _tickerFn = null;
  }
  if (!want) {
    for (const g of _glows) { try { g.alpha = pulseAlpha(0, { reduced: true }); } catch (_) { /* ignore */ } }
    return;
  }
  if (_tickerFn) return;
  _tickerFn = () => {
    const a = pulseAlpha(performance.now());
    for (const g of _glows) if (!g.destroyed) g.alpha = a;
  };
  try { ticker.add(_tickerFn); } catch (_) { _tickerFn = null; }
}

/** Join names in the reader's language: "K and M", "K, M and J". */
function joinNames(names) {
  const { shown, more } = shortNames(names);
  const list = more ? [...shown, t("DAT.Road.MoreNames", { count: more })] : shown;
  try { return new Intl.ListFormat(game.i18n?.lang || "en", { style: "long", type: "conjunction" }).format(list); }
  catch (_) { return list.join(", "); }
}

/** The message lines for one scene's waiting roads, as this person should read them. */
function sceneMessages(scene, { isGM, gmPresent }) {
  const lines = [];
  for (const { region, road } of getSceneRoads(scene)) {
    if (road.mode !== "gather" || !roadLeadsOn(road)) continue;
    if (!isGM && region.hidden) continue;   // a road the GM hid isn't mentioned to players
    const state = roadStateFor(scene, region, road);
    if (!state.waiting.length) continue;
    const ownsWaiting = state.waiting.some((d) => d.isOwner || d.actor?.isOwner);
    const msg = roadMessage({
      viewer: viewerKind({ isGM, ownsWaiting }),
      waiting: state.waiting.length,
      party: state.party.length,
      names: joinNames(state.waiting.map((d) => d.name)),
      road: partnerScene(road) ? (isGM ? partnerScene(road).name : playerSceneName(partnerScene(road))) : t("DAT.Road.Gone"),
      gmPresent
    });
    if (msg) lines.push({ text: t(msg.key, msg.data), sceneId: scene.id, regionId: region.id, scene, region, waiting: state.waiting });
  }
  return lines;
}

function ensureStrip() {
  if (_strip?.isConnected) return _strip;
  _strip = document.createElement("div");
  _strip.className = "da-road-status themed theme-dark";
  _strip.setAttribute("role", "status");
  _strip.setAttribute("aria-live", "polite");
  _strip.hidden = true;
  document.body.appendChild(_strip);
  return _strip;
}

/** Rewrite the message strip, only when what it says has changed. */
function renderStrip(lines, isGM) {
  const key = JSON.stringify(lines.map((l) => [l.sceneId, l.regionId, l.text]));
  if (key === _stripKey && _strip?.isConnected) return;
  _stripKey = key;
  const strip = ensureStrip();
  strip.replaceChildren();
  strip.hidden = !lines.length;
  const viewed = canvas?.scene?.id;
  for (const line of lines) {
    const row = document.createElement("div");
    row.className = "da-road-msg";
    const text = document.createElement("span");
    // The GM reads about every scene, so a line from elsewhere says which.
    text.textContent = isGM && line.sceneId !== viewed
      ? t("DAT.Road.OnScene", { scene: line.scene.name, text: line.text })
      : line.text;
    row.appendChild(text);
    // Only the GM who moves parties gets the button, so two GMs can't send one party twice.
    if (isGM && game.users?.activeGM?.isSelf) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = t("DAT.Road.TravelNow");
      btn.addEventListener("click", () => {
        const region = game.scenes?.get(line.sceneId)?.regions?.get(line.regionId);
        if (!region) { ui.notifications?.warn?.(t("DAT.Road.PartnerGone")); return; }
        btn.disabled = true;
        travelRoad(region, { force: true })
          .catch((err) => { ui.notifications?.error?.(t("DAT.Road.TravelFailed", { error: err.message })); console.error(err); })
          .finally(() => { btn.disabled = false; });
      });
      row.appendChild(btn);
    }
    strip.appendChild(row);
  }
}

/** Redraw signs, glows and messages for this client. */
export function refreshRoadDisplay() {
  const isGM = !!game.user?.isGM;
  const gmPresent = !!game.users?.activeGM;
  const scene = canvas?.scene ?? null;

  // The map: signs and glows on the viewed scene and floor.
  try {
    const layer = scene ? ensureLayer() : null;
    if (layer) {
      for (const child of layer.removeChildren()) child.destroy({ children: true });
      _glows = [];
      const level = getCurrentLevelId(scene);
      for (const { region, road } of getSceneRoads(scene)) {
        if (!isGM && region.hidden) continue;
        const lids = regionLevelIds(region);
        if (level && lids.length && !lids.includes(level)) continue;
        const leads = roadLeadsOn(road);
        const c = regionCenter(region);
        if (!isGM && !playerSees(region, c) && !ownsTokenInside(scene, region)) continue;
        if (road.mode === "gather" && leads) {
          const state = roadStateFor(scene, region, road);
          if (state.waiting.length) {
            const g = new PIXI.Graphics();
            g.eventMode = "none";
            drawArea(g, region);
            g.alpha = pulseAlpha(performance.now(), { reduced: reducedMotion() });
            layer.addChild(g);
            _glows.push(g);
          }
        }
        if (!leads && !isGM) continue;   // a one-way arrival leads nowhere: no sign for players
        if (c) layer.addChild(drawCanvasLabel(c, roadSignText(road), { bg: COLOR, bgAlpha: 0.9, fontSize: 15 }));
      }
    }
    syncTicker();
  } catch (err) {
    console.warn("[DA Toolkit] road display failed (non-fatal):", err);
  }

  // The words: the GM hears about every scene, a player about their own.
  try {
    const scenes = isGM ? (game.scenes?.contents ?? []) : (scene ? [scene] : []);
    const lines = scenes.flatMap((s) => sceneMessages(s, { isGM, gmPresent }));
    renderStrip(lines, isGM);
  } catch (err) {
    console.warn("[DA Toolkit] road messages failed (non-fatal):", err);
  }
}

function scheduleRefresh() {
  clearTimeout(_debounce);
  _debounce = setTimeout(() => refreshRoadDisplay(), 120);
}

/** Take the map drawings down (the canvas is being torn down). */
function teardownMap() {
  try { if (_tickerFn) canvas?.app?.ticker?.remove(_tickerFn); } catch (_) { /* ignore */ }
  _tickerFn = null;
  _glows = [];
  try { _layer?.parent?.removeChild(_layer); _layer?.destroy({ children: true }); } catch (_) { /* ignore */ }
  _layer = null;
}

/** Register the display hooks once at init. */
export function registerRoadOverlayHooks() {
  Hooks.on("canvasReady", () => scheduleRefresh());
  Hooks.on("canvasTearDown", () => teardownMap());
  Hooks.on("daLevelChanged", () => scheduleRefresh());
  // Any scene: the GM's strip covers them all, and a player's is cheap to rebuild.
  for (const h of ["createToken", "updateToken", "deleteToken", "createRegion", "updateRegion", "deleteRegion"]) {
    Hooks.on(h, () => scheduleRefresh());
  }
  Hooks.on("updateScene", () => scheduleRefresh());
  Hooks.on("userConnected", () => scheduleRefresh());
  // A player's signs follow what their tokens can see.
  Hooks.on("sightRefresh", () => { if (!game.user?.isGM) scheduleRefresh(); });
  // A changed reduced-motion setting takes effect without a reload.
  try { window.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener?.("change", () => scheduleRefresh()); } catch (_) { /* ignore */ }
}
