# Architecture

Plain ES modules loaded through `module.json`'s one `esmodules` entry,
`scripts/main.js`. No build step, and no Foundry runtime in the tests.

Start in `scripts/main.js`: on Foundry's `init` hook it registers the settings,
builds the public API, and registers every way in, the folder drop and the
overlays. It also keeps an open Level Manager in step with changes made
elsewhere, and tidies a stair link when one of its ends is deleted.

## Public API

`game.modules.get("dungeon-alchemist-toolkit").api`, also `window.DA`:

| Call | Does |
|---|---|
| `DA.open()` / `DA.open({sceneId, tab})` | Level Manager; `sceneId` pins it to a scene that need not be on the canvas, `tab: "stairs"` opens the stairs list |
| `DA.Importer()` / `DA.Importer({source, path})` | Import window; with a path, opened on that folder |
| `DA.AddStairs()` | A stairwell in one go: drag once, tick the floors |
| `DA.AddStairs({mode, label, twoWay})` | Each end placed by hand, skipping the options prompt |
| `DA.LinkStairs()` | Links two selected Regions |
| `DA.AddFloorToLink(linkId)` | Adds a floor to an existing link |
| `DA.AddRoad()` | A road from the scene on the canvas to another scene |
| `DA.UnpackScenePictures(sceneId)` | Saves floor pictures stored inside a scene as files; no id means the scene on the canvas |
| `DA.StairsManager()`, `DA.AddRegion()` | Retired: both open the Level Manager's Stairs tab and say so once |

## Rules

- **GM only.** Every write path calls `requireGM()` (`util.js`), which warns and
  does nothing for anyone else.
- **Export data is untrusted.** A bad floor, wall or light is skipped and
  counted; it never stops the import.
- **Floors are named by their Level `_id`.** Walls, lights, Regions and stairs
  bind to it, so a rename, a new height or a reorder keeps them attached.
- **Canvas drawing is optional.** Every overlay is feature-detected and wrapped
  in try/catch: a mismatch with the running Foundry leaves the drawing out.
- **Pure logic stays Foundry-free** so `node test/<name>.test.mjs` can run it.
  Files marked *pure* below have a test of the same name.

## Importer

| File | Holds |
|---|---|
| `importer-dialog.js` | The import window (`DAImporterDialog`): folder browser, floor rows, street-level picker, scene and door options. Opens the new scene and the Level Manager afterwards |
| `da-importer.js` | `importFolder`: floor pairs to one `Scene.create`, one Level per floor. Also the wall mapping (`_senseEnum`, `_mapWall`, tested in `da-importer-sense`), and `buildLevelSource` / `buildSceneShell`, which both importers use |
| `floor-grouping.js` (pure) | A folder's files to ordered floor pairs, and the map's name |
| `floor-naming.js` (pure) | A floor's name and default heights, counted from street level |
| `wall-joins.js` (pure) | Closes small gaps between wall ends |
| `windows.js` (pure), `windows-apply.js` | What a window does, and writing that choice |
| `sky-cover.js` (pure) | Which floors keep weather off |
| `export-check.js` (pure) | Export keys the importer doesn't read, and how see-through a picture is |
| `drop-files.js` (pure), `drop-import.js` | What a drag from the desktop is, and the folder drop itself |
| `floor-rows.js` | The thumbnail builder for the floor rows |

- **Walls.** Dungeon Alchemist has one `sense` value for both sight and light,
  so both follow it. Doors and secret doors are kept.
- **Gaps.** Wall ends closer than an eighth of a grid square (at most 10 px) move
  onto one point, because Foundry lets light and sight through such a gap. The
  point most walls share wins, and a wall never shrinks to nothing.
- **Windows.** Windows, fences and railings all arrive as walls that stop
  movement but not sight. The importer flags them (`WINDOW_FLAG`) so a window
  made solid later is still known as one. The four choices only set Foundry's
  own wall fields; a shutter is a closed Foundry door laid over the window,
  flagged `SHUTTER_FLAG`.
- **Weather.** Every floor with another floor above it gets one Region with
  Foundry's own `suppressWeather` behavior over the whole canvas, flagged
  `SKY_COVER_FLAG`. `syncSkyCover` (`scene-levels-edit.js`) updates them after an
  import and after any floor change, then calls `Hooks.callAll("skyCoverChanged",
  scene)`. Weather modules (Chronicle Sync's edge weather) read the Regions; the
  hook is only a nudge to look again. A flagged Region the GM reshaped keeps its
  shape, and one without the flag is never touched.
- **Copies.** Copied, dropped and unpacked files go to
  `worlds/<world>/da-imported/<map>/`, always a new folder.
- **The drop** claims only a folder, loose files that pair into floors, or a lone
  `.json` over the map. Every other drop is left to Foundry.

### The one-file Foundry V14 export

This export is one `.json` holding a whole Scene, with every floor picture inside
it as a base64 data URI. A scene that carries its pictures is sent whole to every
player on joining, so the pictures always become files before a scene is made.

- `scene-export.js` (pure): tells the file apart from its first 8 KB, reads and
  checks it (`readSceneExport`), maps walls and lights, turns each stair Region
  into a stairwell (`stairwellsFromRegions`), and decodes the pictures. Tested
  against a trimmed real export in `test/fixtures/`.
- `scene-unpack.js`: saves the pictures one floor at a time, to keep memory down,
  with a copy of the scene that points at them. For a scene already brought in
  with Foundry's own Import Data it points each floor at its file instead. A
  floor that can't be saved is named and skipped.
- `scene-import.js`: `importSceneExport` builds the Scene from the saved copy and
  then makes the stairs. It refuses a file that still has embedded pictures.
- The import window takes this format only when a folder has no floor pairs and
  exactly one `.json` whose start is a scene export.

A scene imported with more than one floor carries the `todo` flag (`TODO_FLAG`),
which shows the Level Manager's "Left to do" list. It is cleared when every floor
can be reached or the list is hidden.

## Level Manager

`dashboard.js` (`DALevelManager`) is the home window. **Floors** draws the
building from the side with the selected floor's controls underneath; **Stairs**
lists the scene's stairs, teleports, traps and roads. Every edit saves as it is
made. An open window redraws when floors, Regions, their behaviors or walls
change, except while a field in it is being typed in.

- `building.js` (pure) decides which column each stair's bar is drawn in and
  which floors a party cannot reach. A trap never counts as a way in, and a
  one-way stair only leads away from its entrance.
- `scene-levels-edit.js` does every floor edit as one embedded create, update or
  delete that names only the floor it touches. A build without embedded Level
  documents gets a whole-array `scene.update({ levels })`, checked afterwards for
  dropped floors. Tested against a stand-in Scene.
- Writes run one after another (`_writeChain`), so two quick edits can't act on a
  stale read.
- `removeLevel` moves the start floor to a surviving floor before deleting, and
  refuses to remove the last floor.
- Read the start floor with `getInitialLevelId` (`levels.js`):
  `scene.initialLevel` is the Level document, the stored value is its id.
- A Region keeps its own elevation, so when a floor's range changes the Regions
  bound to that floor alone move with it (`region-bands.js`, pure). One spanning
  several floors, or reaching outside the floor, is left as set.
- What each floor shows of the others is not edited here; `openNativeLevels()`
  opens Foundry's Levels tab for that.

## Stairs (`scripts/portal/`)

Design and rules: `docs/STAIRS-PORTAL-DESIGN.md`. A stair end is a native Region
with a native `teleportToken` behavior; the toolkit adds linking, a list and
overlays.

| File | Holds |
|---|---|
| `portal-core.js` | The data model, and the only place that builds a `teleportToken` payload. `bindPortals` is the write path for one link, `createStairwells` for many at once, `convertLegacyStairs` for **Adopt all**, `unlinkDeletedPortal` for a deleted end |
| `link-rules.js` (pure) | What re-wiring a link must keep: the entrance first, its direction, an end the GM hid |
| `portal-wizard.js` | Placing stairs: `startStairwell`, the guided `startAddStairs`, `startLinkRegions`, `addFloorToLink` |
| `portal-overlay.js` | GM only: a ring per end, a line between ends on one floor, a floor badge when the other end is elsewhere, and a card on hover or selection |
| `portal-player-overlay.js` | The players' stair labels and click-to-walk |
| `portal-banner.js`, `portal-color.js`, `canvas-label.js` | The placement banner, a stable colour per link, the shared label |

- `buildTeleportBehavior` reads the live `teleportToken` schema and emits only the
  fields it declares.
- `createLinkedStairs` and `createStairwells` remove the ends they made when
  joining them fails, so no half-made stair is left behind.
- The overlays redraw on events. The one exception is a stair end being dragged,
  which redraws at most once per animation frame.
- No core hook for a level change is known, so `viewLevel` (`levels.js`) fires
  `daLevelChanged` and the overlays listen for it. A floor changed through
  Foundry's own controls does not fire it (#12).

## Roads between scenes (`scripts/portal/road-*.js`)

A road is two native Regions on two scenes, each with a
`flags["dungeon-alchemist-toolkit"].road` object (`ROAD_FLAG`) naming the other
end by scene and Region id. It is a separate flag from the stair one, so the
stair list, the side view and the stair overlays never see a road.

- **gather** (default): the ends carry no teleport. Every client works out from
  token positions who is on the road; when the whole party is, the active GM's
  client moves them together.
- **own**: each end that leads on carries a native `teleportToken` behavior, no
  confirm, so the road works without the module. The module only makes the
  token's players' views follow.

Only GM clients write, and only the active GM moves a party. With no GM connected
nothing moves, no view is pulled, and players are told so.

| File | Holds |
|---|---|
| `road-core.js` | Reading roads, and every write: `createRoad`, `updateRoad`, `deleteRoad`, `travelRoad` |
| `road-watch.js` | The active GM's watcher over every scene |
| `road-overlay.js` | Signs, the glow and the message strip, on every client |
| `road-wizard.js` | Setting a road up (`startAddRoad`) and its edit box |
| `road-flag.js` (pure) | The flag's shape. Always read it through `readRoadFlag`, which drops unknown fields and bad values |
| `road-party.js` (pure) | Who is in the party, who is waiting, when it sets off, whose view follows |
| `road-arrival.js` (pure) | A grid square for each arriving token |
| `road-display.js` (pure) | Which message each person reads, and the glow's strength |

- **Who counts** (`isPartyToken`): a token whose actor has a logged-in player
  owner and that the GM hasn't hidden. An absent player's character holds nobody up.
- **Just arrived.** Tokens that arrived on an end are listed on its flag and don't
  count as waiting while only arrivals stand there, so a party never bounces back.
  Once anyone else steps on, they count too. Stepping off takes them off the list.
- **Setting off.** A complete party leaves after 1.2 s if it is still complete.
- **Whose view follows** (`ownersToPull`): logged-in owners, never a GM. A
  co-owner whose own token stayed behind is left where they are.
- **Arriving.** On square and gridless maps the party is lined up inside the
  arrival area. A token that doesn't fit there keeps the place Foundry's teleport
  gave it, because a spot outside could be past a wall.
- **Deleting** one end, by any tool, or a whole scene removes the other end. An
  end's partner counts only when its flag points back (`pairedPartner`), so a
  copied scene never reaches the original's road. The module's own deletions pass
  `daRoadCascade` so they aren't handled twice.
- **What players see.** Only ends that lead somewhere, aren't hidden, and that
  their tokens can see or stand on. The glow never pulses faster than three
  times a second and holds steady for reduced motion.

## Shared modules

- `constants.js`: module id, flag and setting keys, the media-size warning.
- `levels.js`: the only place that reads or switches the viewed Level.
- `canvas-pick.js`: click or drag a rectangle on the map, for stairs and roads.
- `util.js`: `t()` (localize) and `requireGM()`.
- `controls.js`: the ways in, all GM only, and the two client settings that switch
  the toolbar button and the folder drop off. The toolbar gets one tool on a
  native group, never a group of its own: a custom group breaks native floor
  selection.

## Templates and styles

`templates/dashboard.hbs` and `templates/importer.hbs` belong to the two windows;
all CSS is in `styles/module.css`. The windows set no surface or text colours of
their own, so they follow Foundry's light and dark themes. The toolkit's own
colours are the `--da-*` values at the top of the stylesheet, a light and a dark
set. Pieces that float over the map are always dark, like Foundry's tooltips.
