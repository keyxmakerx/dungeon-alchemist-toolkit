/**
 * Setting up a road, the way a stair is set up: drag the road on this scene,
 * pick the scene it leads to and how it moves people, then drag where the
 * party arrives on that scene. The GM's own canvas visits the destination for
 * that step and comes back; nobody else's view changes. Also the edit box for
 * an existing road. GM only; every write goes through road-core.js.
 */

import { getSceneLevels, getCurrentLevelId, viewLevel } from "../levels.js";
import { pickCanvasRectangle, drawGhostRect } from "../canvas-pick.js";
import { requireGM, t } from "../util.js";
import { PlacementBanner } from "./portal-banner.js";
import { createRoad, updateRoad, getRoadFlag, partnerRegion, partnerScene } from "./road-core.js";
import { ROAD_LABEL_MAX } from "./road-flag.js";

/** One road set-up at a time. */
let _active = false;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The mode choice as radio buttons, each with a line saying what it does. */
function modeRadios(current) {
  return ["gather", "own"].map((m) => `
    <label class="da-road-mode">
      <input type="radio" name="mode" value="${m}"${m === current ? " checked" : ""} />
      <span><b>${esc(t(`DAT.Road.Mode.${m}`))}</b><span class="hint">${esc(t(`DAT.Road.ModeHint.${m}`))}</span></span>
    </label>`).join("");
}

/**
 * Where the road leads and how it moves people. Resolves to
 * `{toSceneId, mode, twoWay, label}`, or null if cancelled.
 *
 * @param {Scene} scene  The scene the road starts on (left out of the list).
 */
async function promptRoadOptions(scene) {
  const scenes = (game.scenes?.contents ?? [])
    .filter((s) => s.id !== scene.id)
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  const opts = scenes.map((s) => `<option value="${esc(s.id)}">${esc(s.name || s.id)}</option>`).join("");
  const content = `
  <div class="da-stairs-opts da-road-opts">
    <div class="form-group">
      <label for="da-road-to">${esc(t("DAT.Road.FieldTo"))}</label>
      <select id="da-road-to" name="toScene">${opts}</select>
    </div>
    <fieldset>
      <legend>${esc(t("DAT.Road.FieldMode"))}</legend>
      ${modeRadios("gather")}
    </fieldset>
    <label class="da-stairs-opts-check">
      <input type="checkbox" name="twoWay" checked /> ${esc(t("DAT.Road.FieldBack"))}
    </label>
    <div class="form-group">
      <label for="da-road-label">${esc(t("DAT.Road.FieldSign"))}</label>
      <input type="text" id="da-road-label" name="label" maxlength="${ROAD_LABEL_MAX}" placeholder="${esc(t("DAT.Road.SignAuto"))}" />
    </div>
    <p class="hint">${esc(t("DAT.Road.NewHint"))}</p>
  </div>`;
  try {
    return await foundry.applications.api.DialogV2.prompt({
      window: { title: t("DAT.Road.NewTitle") },
      content,
      ok: {
        label: t("DAT.Road.BtnNext"),
        callback: (_event, button) => {
          const f = button?.form;
          return {
            toSceneId: f?.elements?.toScene?.value || null,
            mode: f?.querySelector?.('input[name="mode"]:checked')?.value || "gather",
            twoWay: f?.elements?.twoWay?.checked ?? true,
            label: f?.elements?.label?.value?.trim() || ""
          };
        }
      },
      rejectClose: false
    });
  } catch (_) {
    return null;
  }
}

/** The camera as `canvas.pan` takes it, or null. */
function captureCamera() {
  try { return { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x }; } catch (_) { return null; }
}

/** Put a scene on the GM's canvas and wait for it to be drawn. */
async function viewScene(scene) {
  if (canvas?.scene?.id === scene.id) return true;
  const ready = new Promise((resolve) => {
    const timer = setTimeout(resolve, 8000);
    Hooks.once("canvasReady", () => { clearTimeout(timer); resolve(); });
  });
  await scene.view();
  await ready;
  return canvas?.scene?.id === scene.id;
}

/**
 * Add a road starting on `scene`. Each step can be cancelled from the banner or
 * with Escape; the GM's canvas always comes back to the scene it started on.
 *
 * @param {Scene} [scene=canvas.scene]
 * @returns {Promise<void>}
 */
export async function startAddRoad(scene = canvas?.scene) {
  if (!requireGM()) return;
  if (!scene) { ui.notifications.warn(t("DAT.Stairs.NoScene")); return; }
  if ((game.scenes?.contents ?? []).filter((s) => s.id !== scene.id).length === 0) {
    ui.notifications.warn(t("DAT.Road.NoOtherScene"));
    return;
  }
  if (_active) { ui.notifications.warn(t("DAT.Stairs.InProgress")); return; }
  _active = true;

  const banner = new PlacementBanner();
  try { banner.mount(); } catch (_) { /* toasts say the same */ }
  let ctrl = new AbortController();
  banner.onCancel = () => ctrl.abort();
  let removeGhost = null;
  const startCam = captureCamera();
  let away = false;

  const say = (title, hint) => {
    banner.setStep(title, hint);
    if (!banner.el) ui.notifications.info(`${title}. ${hint}`);
  };
  const finish = async () => {
    try { removeGhost?.(); } catch (_) { /* already gone */ }
    removeGhost = null;
    banner.destroy();
    if (away) {
      try {
        await viewScene(scene);
        if (startCam) canvas.pan(startCam);
      } catch (_) { /* the GM can go back by hand */ }
    }
    _active = false;
  };

  try {
    // 1. The road on this scene.
    const fromLevel = getCurrentLevelId(scene);
    say(t("DAT.Road.StepFrom", { scene: scene.name }), t("DAT.Road.StepFromHint"));
    let fromRect = null;
    try { fromRect = await pickCanvasRectangle({ signal: ctrl.signal }); } catch (_) { fromRect = null; }
    if (!fromRect || canvas?.scene?.id !== scene.id) { ui.notifications.info(t("DAT.Stairs.Cancelled")); await finish(); return; }
    removeGhost = drawGhostRect(fromRect);

    // 2. Where it leads and how.
    // The banner would sit over the dialog's buttons.
    if (banner.el) banner.el.hidden = true;
    const opts = await promptRoadOptions(scene);
    if (banner.el) banner.el.hidden = false;
    const toScene = opts?.toSceneId ? game.scenes.get(opts.toSceneId) : null;
    if (!opts || !toScene) { ui.notifications.info(t("DAT.Stairs.Cancelled")); await finish(); return; }
    try { removeGhost?.(); } catch (_) { /* gone with the canvas anyway */ }
    removeGhost = null;

    // 3. Where the party arrives, on the destination's canvas.
    away = true;
    if (!(await viewScene(toScene))) throw new Error(t("DAT.Road.ViewFailed", { scene: toScene.name }));
    const levels = getSceneLevels(toScene);
    let toLevel = getCurrentLevelId(toScene);
    say(t("DAT.Road.StepTo", { scene: toScene.name }), t("DAT.Road.StepToHint"));
    if (levels.length > 1) {
      banner.showLevelPicker(levels, toLevel, t("DAT.Road.PickFloor"));
      banner.onPickLevel = (id) => { toLevel = id; viewLevel(id).catch(() => {}); };
    }
    ctrl = new AbortController();
    let toRect = null;
    try { toRect = await pickCanvasRectangle({ signal: ctrl.signal }); } catch (_) { toRect = null; }
    if (!toRect || canvas?.scene?.id !== toScene.id) { ui.notifications.info(t("DAT.Stairs.Cancelled")); await finish(); return; }

    await createRoad({
      from: { scene, rect: fromRect, levelId: fromLevel, label: opts.label },
      to: { scene: toScene, rect: toRect, levelId: toLevel },
      mode: opts.mode,
      twoWay: opts.twoWay
    });
    ui.notifications.info(t(opts.twoWay ? "DAT.Road.Created" : "DAT.Road.CreatedOneWay", { from: scene.name, to: toScene.name }));
  } catch (err) {
    ui.notifications.error(t("DAT.Road.CreateFailed", { error: err.message }));
    console.error(err);
  }
  await finish();
}

/**
 * Edit a road: how it moves people, and each end's sign. Both ends change
 * together.
 *
 * @param {RegionDocument} region  The end being edited (on the managed scene).
 * @returns {Promise<boolean>} whether anything was saved
 */
export async function editRoadDialog(region) {
  if (!requireGM()) return false;
  const road = getRoadFlag(region);
  if (!road) { ui.notifications.warn(t("DAT.Road.Gone")); return false; }
  const other = partnerRegion(road);
  const otherRoad = getRoadFlag(other);
  const here = region.parent?.name ?? "";
  const there = partnerScene(road)?.name ?? t("DAT.Road.Gone");
  const otherRow = otherRoad ? `
    <div class="form-group">
      <label for="da-road-sign-b">${esc(t("DAT.Road.FieldSignOn", { scene: there }))}</label>
      <input type="text" id="da-road-sign-b" name="otherLabel" maxlength="${ROAD_LABEL_MAX}" value="${esc(otherRoad.label)}" placeholder="${esc(t("DAT.Road.SignAuto"))}" />
    </div>` : `<p class="da-warn">${esc(t("DAT.Road.PartnerGone"))}</p>`;
  const content = `
  <div class="da-stairs-opts da-road-opts">
    <fieldset>
      <legend>${esc(t("DAT.Road.FieldMode"))}</legend>
      ${modeRadios(road.mode)}
    </fieldset>
    <div class="form-group">
      <label for="da-road-sign-a">${esc(t("DAT.Road.FieldSignOn", { scene: here }))}</label>
      <input type="text" id="da-road-sign-a" name="label" maxlength="${ROAD_LABEL_MAX}" value="${esc(road.label)}" placeholder="${esc(t("DAT.Road.SignAuto"))}" />
    </div>
    ${otherRow}
  </div>`;

  let choice = null;
  try {
    choice = await foundry.applications.api.DialogV2.prompt({
      window: { title: t("DAT.Road.EditTitle") },
      content,
      ok: {
        label: t("DAT.Stairs.BtnSave"),
        callback: (_e, btn) => {
          const f = btn?.form;
          return {
            mode: f?.querySelector?.('input[name="mode"]:checked')?.value || road.mode,
            label: f?.elements?.label?.value?.trim() ?? road.label,
            otherLabel: f?.elements?.otherLabel ? f.elements.otherLabel.value.trim() : undefined
          };
        }
      },
      rejectClose: false
    });
  } catch (_) {
    choice = null;
  }
  if (!choice) return false;
  try {
    await updateRoad(region, choice);
    ui.notifications.info(t("DAT.Road.Updated"));
    return true;
  } catch (err) {
    ui.notifications.error(t("DAT.Road.UpdateFailed", { error: err.message }));
    console.error(err);
    return false;
  }
}
