# Architecture

Plain ES modules loaded via `module.json`'s single `esmodules` entry
(`scripts/main.js`); no build step, no Foundry runtime in CI.

## Entry point

`scripts/main.js` runs on Foundry's `init` hook:
- registers the client-scoped `importerDefaults` setting (the import
  window's remembered door/color/copy selections),
- builds the public API, assigned to `game.modules.get(MODULE_ID).api` and
  aliased to `window.DA`,
- calls `registerToolkitEntries()` (`controls.js`) for the toolbar button,
  the Scenes sidebar button and menu entry, and the Module Settings entry,
- calls `registerDropImport()` (`drop-import.js`) for the folder drop,
- calls `registerPortalOverlayHooks()` and `registerPlayerPortalHooks()` to
  arm the GM and player canvas overlays, and `registerRoadOverlayHooks()` and
  `registerRoadWatch()` for roads between scenes,
- on `canvasReady`, re-renders an already-open Level Manager so it tracks the
  scene being viewed.

### Public API (`window.DA` / `game.modules.get(...).api`)

| Call | Does |
|---|---|
| `DA.open()` / `DA.open({sceneId, tab})` | Level Manager; `sceneId` pins it to a scene that need not be on the canvas, `tab: "stairs"` opens the stairs list |
| `DA.Importer()` / `DA.Importer({source, path})` | Import window; with a path, opened on that folder |
| `DA.AddStairs()` | A stairwell in one go: drag once, tick the floors |
| `DA.AddStairs({mode, label, twoWay})` | Each end placed by hand, skipping the options prompt |
| `DA.LinkStairs()` | Links two selected Regions |
| `DA.AddFloorToLink(linkId)` | Adds a floor to an existing link |
| `DA.AddRoad()` | A road from the scene on the canvas to another scene |
| `DA.StairsManager()`, `DA.AddRegion()` | Retired windows: both open the Level Manager's Stairs tab and say so once |

Write paths are GM-gated via `requireGM()` (`scripts/util.js`), which warns and
no-ops for a non-GM caller.

## Importer (Dungeon Alchemist → Scene Levels)

- `floor-grouping.js` — pure, Foundry-free parsing of a folder of DA export
  files into ordered floor pairs (`collectFloorPairs`, `mapName`,
  `distinctMapStems`, `isVideoPath`, `toKebab`, `safeDecode`, `isRoofName`). Covered by
  `test/floor-grouping.test.mjs`, run with plain `node`.
- `da-importer.js` — `importFolder(...)` turns those pairs into one
  `Scene.create` call: one native Scene Level per floor, with walls, doors
  and lights bound to their floor via each document's `levels` field. Copies
  media into `worlds/<world>/da-imported/<map>/` when the "Copy Media"
  toggle is on. Its pure wall mapping (`_senseEnum`, `_mapWall`: DA's one
  `sense` value drives both sight and light; door and secret door are kept)
  is covered by `test/da-importer-sense.test.mjs`.
- `wall-joins.js` — pure: before walls are mapped, wall ends closer than an
  eighth of a grid square (at most 10 px) are moved onto one shared point, so
  corners Dungeon Alchemist leaves a few pixels open don't leak light or
  sight. The point most walls already share wins; a wall never loses its
  length. Covered by `test/wall-joins.test.mjs`, including the sample inn.
- `windows.js` — pure: what a window does. Dungeon Alchemist exports windows,
  fences and railings alike as walls that stop movement but not sight; the
  importer flags them (`WINDOW_FLAG`) so one the GM makes solid is still known.
  The four choices only set Foundry's own wall fields: see-through, up close
  (proximity sight, one grid square), solid, or shutters (a closed Foundry door
  over the window, flagged `SHUTTER_FLAG`). `windows-apply.js` writes a choice
  for the Level Manager's window row, to the windows selected on the map with
  Foundry's wall tools or else the whole floor. Covered by
  `test/windows.test.mjs`.
- `sky-cover.js` — pure: which floors keep weather off. Every floor with
  another floor above it gets one native Region bound to it alone, spanning the
  scene, covering the whole canvas, with Foundry's own `suppressWeather` behavior and flagged
  `SKY_COVER_FLAG`; the top floor stays open to the sky. `syncSkyCover` in
  `scene-levels-edit.js` keeps them in step after an import and after a floor
  is added, removed, moved or given new heights, then calls `Hooks.callAll("skyCoverChanged",
  scene)`. Weather modules (Foundry's own, Chronicle Sync's edge weather) read
  the Regions themselves; the hook is only a nudge to look again. A Region the
  GM reshaped keeps its shape; one the GM drew is never touched. Covered by
  `test/sky-cover.test.mjs` and section G of `test/scene-levels-edit.test.mjs`.
- `export-check.js` — pure: which export keys the importer doesn't read
  (`unknownExportKeys`) and how see-through a floor picture is
  (`seeThroughShare`). After an import, `da-importer.js` warns about both: data
  that didn't come across, and floors above the lowest whose PNG or WebP has
  see-through parts the floors below don't yet show through. Covered by
  `test/export-check.test.mjs`.
- `importer-dialog.js` — the one-page `DAImporterDialog` (ApplicationV2 +
  Handlebars): an in-window folder browser that folds away once floors are
  found (local sources, or an S3 bucket reached through Foundry's file
  picker), the floor rows with the street-level picker, a folded "Scene and
  door options" section, and the large-media warning
  (`MEDIA_SIZE_WARN_BYTES` in `constants.js`). After an import it opens the
  new scene and the Level Manager.
- `floor-naming.js` — pure: what a floor is called and how high it sits,
  counted from the street-level floor (`floorKind`, `floorRange`). Street
  level starts at 0, floors below it are below zero, and no two floors share
  a height. Covered by `test/floor-naming.test.mjs`.
- `drop-files.js` — pure: whether a drag from the desktop could be an export
  (`looksLikeExportDrag`, a lone `.json` included), which dropped files make
  up floors (`exportFileNames`), which kind of export a list of files is
  (`exportKind`) and a safe folder name (`safeFolderName`). Covered by
  `test/drop-files.test.mjs`.
- `drop-import.js` — the folder drop. Capture-phase `dragover` / `drop`
  listeners on the document, GM only, that claim a drop only when it holds a
  folder or loose files that pair into floors and is not over Foundry's file
  picker; every other drop is left untouched. The files are uploaded into
  `worlds/<world>/da-imported/<map>/` and the import window opens there.
- `floor-rows.js` — the thumbnail builder for the import window's floor rows.

### The one-file Foundry V14 export

Dungeon Alchemist's "Foundry V14" export is one `.json` holding a whole Scene:
floors, walls, lights, stair Regions, and every floor picture embedded as a
base64 data URI. A scene carrying those is sent to every player on joining,
so the pictures always become files before a scene is made.

- `scene-export.js` — pure, covered by `test/scene-export.test.mjs` against a
  trimmed real export (`test/fixtures/lions-gate-trimmed.json`). Tells the
  file apart from its first 8 KB (`isSceneExportHead`,
  `headHasEmbeddedPictures`); reads and checks it (`readSceneExport`: floors
  bottom-first, Dungeon Alchemist's floor ids kept when valid and unique,
  walls and lights that name no floor counted and skipped); maps a wall
  (`mapSceneWall`: Foundry's own values kept when this Foundry has them, else a
  full block; doors keep their open state and get the picked look and sound;
  see-through barriers get `WINDOW_FLAG`) and a light (`mapSceneLight`); "every
  floor below shows" (`levelsVisibleBelow`); one stairwell per stair Region
  (`stairwellsFromRegions`); and the picture files (`parseDataUri`,
  `base64ToBytes` in 4 MiB slices, `pictureFileName`, `sceneFileName`,
  `slimSceneExport`).
- `scene-unpack.js` — saves the pictures, one floor at a time, into
  `worlds/<world>/da-imported/<map>/` with a copy of the scene that points at
  them (`unpackSceneExport`), or, for a scene already brought in with
  Foundry's own Import Data, saves them and points each floor at its file
  (`unpackScenePicturesInPlace`, `DA.UnpackScenePictures()`). A floor that
  can't be saved is named and skipped. `readHead` reads only a file's start.
- `scene-import.js` — `importSceneExport` builds the Scene from the saved
  copy: the window's order, names, heights and start floor; Dungeon
  Alchemist's floor ids, walls (with `wall-joins.js`) and lights; each
  floor shows every floor below it. It refuses a file that still has
  embedded pictures. It then makes the stairs with `createStairwells`, and
  sky cover follows as for any import. The shared `buildLevelSource` and
  `buildSceneShell` in `da-importer.js` keep a floor and the scene identical
  whichever importer made them.
- The import window takes this format when a folder has no floor pairs and
  exactly one `.json` (`exportKind` in `drop-files.js`) whose start is a scene
  export. With pictures still embedded it shows only the status line and a
  **Save pictures** button; once saved it lists the floors, with street level
  and Start on Dungeon Alchemist's start floor, and hides the Roof column and
  the copy option. The drop takes a lone `.json` only when it is not over a
  window, the sidebar or a Foundry control.

A scene imported with more than one floor carries a `todo` flag
(`TODO_FLAG`), which is what makes the Level Manager show its "Left to do"
list; the flag is cleared when every floor can be reached or the list is
hidden.

## Level Manager (`dashboard.js`)

`DALevelManager` (ApplicationV2) is the home window (`DA.open()`), with two
tabs. **Floors** draws the building from the side: a slab per floor, top
first, and a bar per stair beside the floors it joins, with the selected
floor's controls underneath. **Stairs** is the one list of every stair,
teleport and trap in the scene (go to, edit, add a floor, adopt, delete),
followed by the roads that start or end on this scene (go to either end,
edit, delete, add a road).
Every edit saves as it is made. With no scene open, or a scene with no
floors, it shows the way into the import instead.

The window follows the scene being viewed, or stays on one scene when opened
with `{sceneId}` (the Scenes sidebar's "Floors and stairs" entry); a scene
that is not on the canvas can still be edited, and anything that needs the
canvas opens the scene first. An open Level Manager re-renders when floors,
regions or their behaviors change (`main.js`), unless a field in it is being
typed in.

`building.js` holds the picture's logic, pure and covered by
`test/building.test.mjs`: `assignLanes` gives each stair a column so no two
bars overlap (longest first, capped, the rest counted rather than drawn),
and `unreachableFloors` walks the stairs from the start floor to find floors
a party cannot get to. A trap is never counted as a way in, and a one-way
stair only leads away from its entrance.

Floor edits go through `scene-levels-edit.js`. A Level is an embedded Scene
document, so each edit is an embedded create / update / delete that names
only the floor it touches; a build without embedded Level documents gets a
whole-array `scene.update({ levels })` instead, checked afterwards for
dropped floors:
- `updateLevel`, `moveLevel` (swap elevation band with the neighbor),
  `setStartLevel`, `replaceLevelImage`, `addLevel`, `removeLevel`.
- Writes are serialized through a promise chain (`_writeChain`) so two edits
  fired close together can't clobber each other with a stale read.
- `removeLevel` moves the start floor to a surviving floor before it deletes.
- The start floor is read with `getInitialLevelId` (`levels.js`):
  `scene.initialLevel` is the Level document, the stored value is its id.
- Editing cross-level visibility is **not** reimplemented here —
  `openNativeLevels()` opens Foundry's native Levels tab for that.
- Covered by `test/scene-levels-edit.test.mjs` against a stand-in Scene.

Regions/portals bind to a floor by its Level `_id`, so renaming or
re-elevating a floor keeps its stairs attached. A Region also keeps its own
elevation, so when `updateLevel` or `moveLevel` changes a floor's range, the
Regions bound to that floor alone move with it (`region-bands.js`, pure,
`test/region-bands.test.mjs`); one spanning several floors or reaching
outside the floor is left as set. In the Level Manager, a height box typed
past the other one carries it along, keeping the floor's thickness
(`heightsAfterEdit` in `floor-naming.js`).

## Stairs / portals (`scripts/portal/`)

Design background: `docs/STAIRS-PORTAL-DESIGN.md`. A **portal** is a native
v14 Region carrying a native `teleportToken` Region Behavior; this module
supplies what native lacks — linking, a list to manage them, and overlays.

- `portal-core.js` — the data model and the only place that builds a
  `teleportToken` behavior payload. `buildTeleportBehavior` reads the live
  `CONFIG.RegionBehavior.dataModels.teleportToken.schema` and emits only the
  fields that schema declares, so it tracks whatever the running Foundry
  build actually supports. Mode presets (`MODE_PRESETS`): `stairs`
  (cross-level, confirm), `teleport` (same-level, confirm), `trap` (hidden,
  silent, one-way). A link is stamped as a
  `flags["dungeon-alchemist-toolkit"].portal` object (`{linkId, label, mode,
  role, twoWay}`) on each participating Region. Re-wiring a link (Edit, Add
  floor) follows `link-rules.js` (pure, `test/link-rules.test.mjs`): the
  entrance goes first, a link keeps its direction (read from `twoWay`, or
  from its ends' behaviors on a link made before that was stored), and only
  a trap's entrance is forced hidden, so an end the GM hid stays hidden.
  `createLinkedStairs` removes the ends it made if joining them fails.
  `createStairwells` makes many stairwells at once (one Region create, then
  each end's teleport to every other end), taking away any it can't join;
  `buildStairwellSources` builds its Region sources and is covered by
  `test/stairwell-sources.test.mjs`. `convertLegacyStairs` (the Stairs tab's
  **Adopt all**) replaces every floor-change Region with such a stairwell and
  deletes the old Region only once its replacement exists. Also handles adoption
  (`adoptLegacyRegion`) of areas made by the retired `changeLevel` region
  tool, and
  `unlinkDeletedPortal`, which the active GM runs on `deleteRegion` to take a
  deleted end out of the other ends' destinations.
- `portal-wizard.js` — placing stairs. `startStairwell` is the default:
  one drag on the floor being viewed, then a `DialogV2` beside the stair to
  name it and tick the floors it serves; the same rectangle is placed on
  every ticked floor and joined. `addStairsInteractive` / `startAddStairs`
  are the guided flow for everything else (ends in different places, a
  teleport within one floor, a trap): pick options, then place each end a
  floor at a time under a pinned `PlacementBanner`. The stairwell box hands
  over to it with the end already drawn. `startLinkRegions` links two
  already-selected Regions directly; `addFloorToLink` extends an existing
  link to one more floor.
- `portal-overlay.js` — GM-only canvas overlay: a colored ring per portal
  end, a translucent line + label between two ends on the same floor, and a
  "↑/↓ Floor" badge when the partner is elsewhere. Redraws on events
  (region CRUD, level change), never per frame.
- `portal-player-overlay.js` — the players' stair labels: shown over an end
  their own token is near and can see, that has an active transit behavior
  (never either end of a trap). Clicking one asks Foundry's pathfinder
  (`Token#findMovementPath`) for a way there and, only if the path reaches
  the stair, moves the player's own token along it with
  `TokenDocument#move`. The stair itself is still native `teleportToken`
  firing on region entry. With no pathfinder the label is a hint only.
- `portal-banner.js`, `portal-color.js`, `canvas-label.js` — supporting UI:
  the placement banner, a stable per-link color, and the shared PIXI
  label/badge builder used by both overlays.

Every overlay and canvas draw is feature-detected and try/catch-wrapped: a
mismatch with the running Foundry build degrades to "no overlay", never a
crash. Open live checks (#17): `docs/STAIRS-PORTAL-DESIGN.md`.

## Roads between scenes (`scripts/portal/road-*.js`)

A **road** is two native Regions on two different scenes, each carrying a
`flags["dungeon-alchemist-toolkit"].road` object (`ROAD_FLAG`) that names the
other end by scene and Region id. It is a separate flag from the stair one, so
the stair list, the side view and the stair overlays never see a road. Each
road has a mode:

- **own** — each end that leads on carries a native `teleportToken` behavior
  (built by `buildTeleportBehavior` / `replaceTeleportBehavior` in
  `portal-core.js`, no confirm) whose destination is the other end's Region,
  so Foundry moves the token and the road works without the module. The
  module adds only that the token's players' views follow it.
- **gather** (default) — the ends carry no teleport. Every client works out
  from token positions who of the party is on the road; when the whole party
  is, the active GM's client moves them together.

Only GM clients write. Players' clients read the road flags and token
positions and draw from them; nothing is written for display. With no GM
connected nothing moves, no view is pulled, and players are told that nobody
can travel yet.

Pure modules, each with a test file run by plain `node`:

- `road-flag.js` — the flag's shape: `readRoadFlag` keeps only known fields
  with sane values (ids checked, sign text trimmed and capped, the
  "just arrived" list capped), `roadFlagPair` builds both ends of a new road,
  `roadLeadsOn` says whether stepping on an end takes anyone anywhere (the
  arrival end of a one-way road doesn't). `test/road-flag.test.mjs`.
- `road-party.js` — `isPartyToken` (the one rule: the actor has a player
  owner and the token isn't hidden), point-in-shape and point-in-area
  (rectangle, circle, ellipse, polygon, holes, the floor's elevation range),
  `roadState` (party, waiting, whether to travel; a token on the "just
  arrived" list stands on the road but isn't waiting), `keepArrived`,
  `ownersToPull` (logged-in non-GM owners not already on the destination),
  `recentlyLeft`. `test/road-party.test.mjs`.
- `road-arrival.js` — `arrivalSpots`: grid squares for the arriving tokens,
  row by row inside the arrival area, larger tokens first, skipping squares
  already taken, widening one ring at a time when the area is full, so no two
  tokens share a square. `test/road-arrival.test.mjs`.
- `road-display.js` — `roadMessage` picks each person's message (the GM, a
  player with a token on the road, anyone else on the scene; with or without
  a GM connected), `shortNames`, and `pulseAlpha`, the glow's strength over
  time: a 1.2 s rise and fall, never faster than three flashes a second,
  steady for reduced motion. `test/road-display.test.mjs`.

Foundry-touching modules, kept thin:

- `road-core.js` — reading roads (`getSceneRoads`, `partnerRegion`,
  `roadSignText`, `roadStateFor`), and every write: `createRoad` (one Region
  per scene, then the flags with each other's ids, then the teleports in own
  mode; anything made is removed again if a step fails), `updateRoad` (mode
  and both signs; a mode change adds or removes the teleports),
  `deleteRoad` (both ends; an end's partner counts only if its flag points
  back, so a copied scene's road end never reaches the original's road),
  `travelRoad` (run only by the active GM; native
  `RegionDocument#teleportTokens` to the other end, the arrived tokens put on
  that end's "just arrived" list, lined up side by side on square and
  gridless maps, and their owners pulled with `Scene#pullUsers`).
- `road-watch.js` — the active GM's watcher, across every scene: a gather
  road whose whole party is on it sets off after 1.2 s if that still holds
  (one timer per road end);
  tokens that stepped off their arrival end leave its "just arrived" list; a
  token that turns up on an own road's arrival area within 10 s of a token of
  the same actor leaving the other scene has its owners pulled; deleting one
  end (by any tool) or a whole scene removes the other end and says so.
  Deletions the module makes itself pass `daRoadCascade` so they aren't
  handled twice.
- `road-overlay.js` — drawn on every client: a sign over each end on the
  viewed scene and floor (players see only ends that lead somewhere, aren't
  hidden, and that their tokens can see or stand on), the glow over a gather road while anyone waits on it, and
  a message strip (`.da-road-status`, a polite live region). A player reads
  about their own scene; the GM reads about every scene, with a Travel now
  button per road.
- `road-wizard.js` — `startAddRoad` (drag on this scene, a box for the
  destination scene, mode, road back and sign, then drag the arrival on the
  destination, which the GM's canvas visits and leaves again) and
  `editRoadDialog`.

## Shared modules

- `constants.js` — `MODULE_ID`, `FLOOR_HEIGHT`, `PORTAL_FLAG`, `ROAD_FLAG`, setting keys,
  the media-size warning threshold.
- `levels.js` — `getSceneLevels`, `getCurrentLevelId`, `viewLevel`: the only
  place that reads/switches the active Scene Level.
- `canvas-pick.js` — `pickCanvasRectangle`: click or drag on the canvas to
  place a footprint, used by both ways of placing stairs.
- `util.js` — `t()` (i18n wrapper) and `requireGM()`.
- `controls.js` — the ways in, all GM only: the toolbar button (one tool
  added to a native group, never a custom group: custom groups break native
  floor selection), the import button at the top of the Scenes sidebar, the
  "Floors and stairs" entry in a scene's right-click menu
  (`getSceneContextOptions`), the Module Settings entry, and the two client
  settings that switch the toolbar button and the folder drop off.

## Templates & styles

`templates/dashboard.hbs` and `templates/importer.hbs` pair with the two
ApplicationV2 classes above. All module CSS lives in the single
`styles/module.css` — no per-widget stylesheets.

The windows take Foundry's own look: the toolkit sets no surface or text
colours of its own, and draws its hairlines and quiet text by mixing from
the text colour Foundry gives the window, so they read in the light and the
dark theme alike. Its own colours are one accent and the state colours
(`--da-*` at the top of the stylesheet, a light and a dark set). Pieces that
float over the map (the placement banner, the drop zone, hover cards) are
always dark, like Foundry's tooltips.
