/**
 * What an imported window does: see-through, see in only up close, solid, or
 * shuttered. Pure, so it can be tested without Foundry.
 *
 * Dungeon Alchemist marks a window, a fence and a balcony railing the same way:
 * a wall that stops movement but not sight. The importer flags those walls so
 * a window the GM later made solid is still known as a window. Each choice only
 * sets Foundry's own wall fields; a shutter is Foundry's own door laid over the
 * window, so opening it is the ordinary door control.
 */

/** Flag (under MODULE_ID) on a wall the importer made from a see-through barrier. */
export const WINDOW_FLAG = "window";
/** Flag (under MODULE_ID) on a shutter door: the id of the window it covers. */
export const SHUTTER_FLAG = "shutterOf";

/** The four choices, in the order the Level Manager shows them. */
export const WINDOW_MODES = ["see", "close", "solid", "shutters"];

// CONST.WALL_SENSE_TYPES / WALL_MOVEMENT_TYPES / WALL_DOOR_TYPES / WALL_DOOR_STATES,
// copied so this file runs outside Foundry.
const SENSE = { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30 };
const MOVE_NONE = 0;
const DOOR = 1;
const CLOSED = 0;

function levelIds(levels) {
  if (!levels) return [];
  if (Array.isArray(levels)) return levels;
  if (typeof levels.values === "function") return [...levels.values()];
  return [];
}

/** Whether a wall's own fields make it a see-through barrier (stops movement, not sight). */
export function isSeeThroughBarrier(wall) {
  return !!wall && !wall.door && (wall.move ?? 20) !== MOVE_NONE && (wall.sight ?? 20) === SENSE.NONE;
}

/**
 * The windows on one floor: walls the importer flagged, plus unflagged
 * see-through barriers from scenes imported before the flag existed.
 * Shutter doors are never windows themselves.
 *
 * @param {object[]} walls     Wall data (`_id`, `levels`, `flags`, senses).
 * @param {string}   levelId
 * @param {string}   moduleId
 */
export function floorWindows(walls, levelId, moduleId) {
  return (walls ?? []).filter((w) => {
    if (!levelIds(w.levels).includes(levelId)) return false;
    const f = w.flags?.[moduleId] ?? {};
    if (f[SHUTTER_FLAG]) return false;
    return f[WINDOW_FLAG] === true || isSeeThroughBarrier(w);
  });
}

/** Shutter doors whose window no longer exists, so nothing can ever remove them. */
export function orphanShutters(walls, moduleId) {
  const ids = new Set((walls ?? []).map((w) => w._id));
  return (walls ?? []).filter((w) => {
    const of = w.flags?.[moduleId]?.[SHUTTER_FLAG];
    return of && !ids.has(of);
  });
}

/** Shutter doors that cover one of the given windows. */
export function shuttersOf(walls, windowIds, moduleId) {
  const ids = new Set(windowIds);
  return (walls ?? []).filter((w) => ids.has(w.flags?.[moduleId]?.[SHUTTER_FLAG]));
}

/** What one window does now, read back from its fields and whether a shutter covers it. */
export function windowMode(win, hasShutter) {
  if (hasShutter) return "shutters";
  if (win.sight === SENSE.PROXIMITY) return "close";
  if (win.sight === SENSE.NORMAL || win.sight === SENSE.LIMITED) return "solid";
  return "see";
}

/**
 * The single mode every window shares, or null when they differ (or there are none).
 *
 * @param {object[]} windows
 * @param {object[]} shutters  Shutter doors for those windows.
 * @param {string}   moduleId
 */
export function sharedMode(windows, shutters, moduleId) {
  if (!windows.length) return null;
  const covered = new Set(shutters.map((s) => s.flags?.[moduleId]?.[SHUTTER_FLAG]));
  const modes = new Set(windows.map((w) => windowMode(w, covered.has(w._id))));
  return modes.size === 1 ? [...modes][0] : null;
}

/**
 * The wall writes that give these windows one mode.
 *
 * "close" uses Foundry's proximity sight: a token within `upClose` (scene
 * distance units, one grid square by default) sees through, anyone farther
 * does not. Light still passes, as through glass. "shutters" leaves the window
 * see-through and lays a closed door on top of it, so the door decides sight.
 *
 * @param {object[]} windows    The windows to change.
 * @param {object[]} shutters   Every existing shutter door for those windows.
 * @param {string}   mode       One of WINDOW_MODES.
 * @param {object}   opts
 * @param {string}   opts.moduleId
 * @param {number}   [opts.upClose=5]
 * @returns {{update: object[], create: object[], remove: string[]}}
 */
export function windowChanges(windows, shutters, mode, { moduleId, upClose = 5 } = {}) {
  if (!WINDOW_MODES.includes(mode)) throw new Error(`Unknown window mode: ${mode}`);
  const flagged = { [`flags.${moduleId}.${WINDOW_FLAG}`]: true };
  const senses = {
    see:      { sight: SENSE.NONE,      light: SENSE.NONE },
    close:    { sight: SENSE.PROXIMITY, light: SENSE.NONE, "threshold.sight": upClose },
    solid:    { sight: SENSE.NORMAL,    light: SENSE.NORMAL },
    shutters: { sight: SENSE.NONE,      light: SENSE.NONE }
  }[mode];

  const update = windows.map((w) => ({ _id: w._id, ...senses, ...flagged }));
  // A window can end up with two shutters (two quick clicks); every one counts.
  const coveredBy = new Map();
  for (const s of shutters) {
    const of = s.flags?.[moduleId]?.[SHUTTER_FLAG];
    coveredBy.set(of, [...(coveredBy.get(of) ?? []), s._id]);
  }
  const remove = [];
  const create = [];
  if (mode === "shutters") {
    for (const w of windows) {
      const extra = coveredBy.get(w._id)?.slice(1) ?? [];
      remove.push(...extra);
      if (coveredBy.has(w._id)) continue;
      create.push({
        c: [...w.c],
        move: 20,
        sight: SENSE.NORMAL,
        light: SENSE.NORMAL,
        sound: SENSE.NORMAL,
        door: DOOR,
        ds: CLOSED,
        levels: levelIds(w.levels),
        flags: { [moduleId]: { [SHUTTER_FLAG]: w._id } }
      });
    }
  } else {
    for (const w of windows) remove.push(...(coveredBy.get(w._id) ?? []));
  }
  return { update, create, remove };
}
