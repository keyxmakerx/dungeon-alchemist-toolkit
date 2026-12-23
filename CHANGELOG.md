# 0.8.0

## [Added]
- **Roads between scenes.** Stairs join floors; a road joins two maps. In the
  Level Manager's Stairs tab, press **Add a road**, drag the road on this map
  (usually at its edge), pick the scene it leads to, then drag where the party
  arrives there. A road back is made too unless you untick it. Each end shows
  a sign naming the other scene, such as "To Saltreach Docks".
- **Two ways a road can move people**, chosen when you make it and changeable
  later:
  - **Gather the party** (the default): nobody leaves until every logged-in player's
    token on the map stands on the road. While people wait the road glows
    slowly, players on it see "Waiting for the others to join (2 of 3)", and
    the rest are asked to step into the glowing area. The GM sees who is
    waiting on every map and can press **Travel now**. The party arrives
    side by side, and their players' views follow them.
  - **Players go on their own**: each token travels the moment it steps on
    the road, through Foundry's own teleport, and its player's view follows.
- Roads are listed in the Stairs tab of both maps, where you can go to
  either end, edit them or delete them. Deleting either end, or one of the
  two maps, removes the other end too.
- A game master has to be connected for a gathered party to travel and for
  players' views to follow; without one nobody moves and players are told so.

## [Fixed]
- An old stair that was adopted and then linked no longer moves a token twice:
  linking it takes the old change-floor behavior off.
- Placing a stair by dragging no longer also drags or selects on Foundry's map
  underneath.

# 0.7.0

## [Added]
- **Dungeon Alchemist's one-file Foundry V14 export.** Drop its single `.json`
  on the map (or the folder holding it), or browse to it in the import window
  and press **Save pictures**. The floor pictures inside it are saved as files
  in the world first, so players don't download them inside the scene each time
  they join; then the import window lists the floors as usual. Dungeon
  Alchemist's floors, walls, open doors, lights and "every floor below shows"
  are kept, and each of its stairs becomes a stair the Level Manager can edit,
  with labels for players.
- **Level Manager: save pictures stored inside a scene as files.** A scene
  brought in with Foundry's own Import Data shows a note on the Floors tab with
  **Save as files**.
- **Stairs tab: Adopt all.** Replaces every stair not adopted yet with one the
  Level Manager can edit, at the same place and on the same floors.

## [Changed]
- Stairs not adopted yet are now labelled "not adopted yet" rather than "made
  with the old tool", since Foundry's Import Data makes them too.

# 0.6.0

The first published release since 0.5.3. Everything below reached main after
0.5.3 but was never offered to installed worlds, because the version number
didn't change and the download link was "whatever main holds today". From now
on each version is a GitHub release with its own zip, and Foundry offers an
update only when one is published.

## [Changed]
- **The Level Manager shows the building from the side.** Each floor is a
  slab, top floor first, and each stair is a bar beside the floors it joins.
  A floor nobody can reach from the start floor says so. Every change saves
  as you make it. It follows Foundry's light and dark themes.
- **One list of stairs**, in the Level Manager's Stairs tab. The separate
  Stairs Manager window and the old one-region tool are gone; `DA.StairsManager()`
  and `DA.AddRegion()` open the Stairs tab instead and say so once.
- **Ways in where the thing is:** a Dungeon Alchemist button at the top of the
  Scenes sidebar, and "Floors and stairs" in a scene's right-click menu.
- **Import: pick the street-level floor.** It becomes Ground floor at height
  0; floors below are Basements, floors above count up. A name you type is kept.
- **The Remove floor warning says what Foundry actually deletes:** the
  floor's tokens, walls, lights and stair ends go with it.

## [Added]
- **Drop the export folder on Foundry** to copy it into the world and open the
  import window on it (a client setting turns this off).
- **A stairwell in one go:** drag once, tick the floors it serves, and it is
  placed and joined on each.
- **Players click a stair label and their token walks there**, along a path
  Foundry finds, and only if the path reaches the stair.
- **A short "Left to do" list** after an import: join the floors with stairs,
  check the start floor.
- **The import says what it didn't bring across:** export data the toolkit
  doesn't read yet, and floors with see-through gaps that show nothing below.
- **Small wall gaps are closed on import.** Wall ends a few pixels apart
  (up to an eighth of a grid square) are joined, so light and sight no longer
  leak through those corners.
- **Choose what a floor's windows do**, in the Level Manager's floor panel:
  see-through (as exported), up close (only a token within one grid square
  sees in), solid, or shutters (a closed door over each window that players
  open like any other). It changes the windows selected on the map with
  Foundry's wall tools, or the whole floor when none are. Dungeon Alchemist
  exports fences and railings the same way as windows, so select around them
  to leave them as they are. New imports remember which walls are windows.
- **Weather stays off floors with a floor above them.** Each one gets
  Foundry's own "suppress weather" area, kept up to date as floors are added,
  removed, moved or given new heights. The top floor stays open to the sky.
- The import window's floors can be reordered from the keyboard.

## [Fixed]
- Adding a floor to a one-way stair or teleport no longer makes it two-way.
- Editing a stair, or adding a floor to it, no longer shows an end you hid.
- Stair ends move with their floor when its height changes or it moves, so
  they keep working.
- Typing a floor's new bottom above its old top moves the top with it,
  instead of refusing the change.
- A floor whose walls or lights aren't a list imports with none, instead of
  failing the whole import.
- The start floor moves to another floor when its floor is deleted; an empty
  Add-floor pick is ignored; every floor change is GM only.
- Floor editing, import details and stale stair links (see PR 32).

# 0.5.3

Follow-ups on the stairs overlay + multi-level editing.

## [Added]
- **Add a floor to an existing stair.** Each stair in the Level Manager's Stairs tab
  now has an **Add floor** button: it runs the guided placement for one (or more) new
  floors, ghosting the stair's current footprints so you can line the new stop up with
  the stack, then re-meshes the whole link — no need to rebuild the stair from scratch.
- **Editable player-facing floor names.** The stair **Edit** dialog now lists each
  floor with an editable name — that's exactly what players read in the "which floor?"
  picker (e.g. rename a stop to "Floor 1", "Cellar", "Rooftop").

## [Fixed]
- **The connecting line now actually fades off the Regions layer.** The overlay was
  checking the wrong signal for "am I editing"; it now uses `canvas.activeLayer`, so
  the same-floor line is bold on the Regions tool and near-transparent during play.
  (A one-time console line reports the state, to make it verifiable.)

## [Added]
- **Multi-level staircases.** The stairs wizard is no longer limited to two floors:
  place the footprint on each floor the stair connects, then click **Done** — perfect
  for a spiral staircase spanning a whole building. All floors interconnect (a full
  mesh), so stepping onto any floor's stair lets you pick **any** other connected floor.

## [Changed]
- **Transit prompt reads by action, not "teleport token".** The confirm/picker now
  says **"Use stairs"** (or **"Teleport"**) instead of the generic native text, via
  v14's teleport `dialog` message field.
- **Each floor's stop is named by its floor** (e.g. "Ground Floor", "Upper Floor") and
  is editable, so the "which floor?" picker reads clearly — "Use stairs → Ground Floor
  / Upper Floor / Attic".
- **GM overlay declutters during play.** The same-floor connecting line is bold only
  while you're on the **Regions layer** (editing stairs); on the Token layer / normal
  play it fades to a faint hint. The portal rings and cross-floor badges stay visible.
- **Clearer up/down for stacked stairs.** When a stair's ends sit at the same spot on
  different floors (a spiral), there's no connecting line — so the cross-floor
  indicator is now a bigger, bolder **▲/▼ + floor-name** badge, making the up/down
  direction obvious at a glance.

# 0.5.1

Follow-up fixes to the stairs/portal system.

## [Fixed]
- **Legacy stair regions are no longer invisible.** A region made by the old
  `DA.AddRegion` tool (a `changeLevel` region with no portal flag) rendered on the
  canvas but showed as *"No stairs"* in the manager. The Level Manager, the standalone
  Stairs Manager, and the GM canvas overlay now surface these too — tagged **legacy**,
  with **Adopt** (make it a managed portal, keeping its transit behavior) and **Remove**
  actions. A multi-level legacy region is listed on every floor it spans.
- **Placing the second stair end no longer cancels or lands off-center.** Switching to
  the exit floor mid-placement re-views the scene, which panned the camera (so the
  entrance ghost looked off-center) and fired `canvasTearDown` — which the wizard's own
  handler mistook for "user left" and discarded the exit you then drew. In-wizard level
  switches are now suppressed from cancelling the flow and restore the camera, while a
  genuine scene change still cancels.

# 0.5.0

**The Level Manager becomes a full manager** (redesign Concept A), plus a robust
rewrite of folder import. The dashboard now fully manages a scene's floors, imports
straight to your floors via an in-window folder browser, and visualizes every
stair/portal/trap on the canvas — and importing a folder now reliably produces **one
scene with one level per floor**, whatever your files are named.

> Supersedes the interim 0.4.0 (only ever offered on a non-default branch). Foundry
> caches manifests by version, so the manager/importer work ships here as 0.5.0.

## [Fixed]
- **Importing a folder now always makes ONE scene with one level per floor.** The old
  grouping only recognized Dungeon Alchemist's exact `-_NN` suffix, so any other floor
  naming (custom per-floor names, `Map_0`, `Map - 0`, …) tripped a false *"this folder
  contains N maps"* warning and mis-ordered the floors (e.g. `_10` before `_2`).
  Grouping is now **folder-first**: every image+JSON pair is a floor of the one map,
  floors sort by any trailing number (numeric — stable order when unnumbered), the
  scene is named from the folder / shared filename, and the multi-map warning fires
  only on the genuine case (two or more distinct `-_NN` map families in one folder).
  Extracted to `scripts/floor-grouping.js` with unit tests (`node
  test/floor-grouping.test.mjs`).
- **Drag-reordering floors and per-floor edits now land on the right floor.** The
  import previously re-scanned the folder and re-sorted independently of the dialog,
  silently discarding any drag-reorder and applying names/elevations/start-floor to
  the wrong floors. The dialog's exact order is now honored end to end.
- **A single bad floor no longer loses the whole import.** Each floor's `.json` loads
  independently (a corrupt one is skipped with a warning), scene dimensions fall back
  to any floor with valid data, and a failed image copy keeps that floor on its
  original path instead of aborting the whole import.
## [Added]
- **Full floor management in the Level Manager.** Select a floor and, on the right: **rename**, set **elevation** (bottom/top, validated), mark the **★ start floor**, **reorder ↑/↓**, **swap the map image** (keeps the floor's stairs/tokens/lights), **add** a floor from an image/video, and **remove** a floor (behind a confirm). An **Open Scene Config (Levels)** link is the escape hatch to Foundry's native tab for cross-level visibility.
- **In-window import folder browser.** Instead of an OS dialog + "pick a folder and hope", **browse folders inside the window** (source switch, Up, clickable subfolders); the moment you open a folder with Dungeon Alchemist floors they're **auto-detected and offered** ("Import 5 floors"), with thumbnails / names / count previewed inline. Scene/grid/door options collapse into a **Scene & door options** section; the system picker remains as a one-click shortcut.
- **On-canvas stair/portal/trap visualization (GM).** Each linked pair draws in its **own colour** with a **mode icon**; two ends on the **same floor** get a translucent **connecting line + name label**; an end whose partner is on **another floor** gets a **"↑ Floor"/"↓ Floor" badge** (covering straight up/down). **Hover or select** a marker for a card (name · type · destination), and **drag** a marker to have its line/badge follow.
- **Unpaired-file warning on import** — a folder with an image but no JSON (or vice-versa) lists what was skipped instead of silently importing fewer floors.

## [Notes]
- Floor edits use a safe write path: every change sends the **complete `levels` array** via `scene.update`, reads it back, and warns on count/id drift (worst case a no-op, never data loss). Writes are **serialized**; reorder **swaps elevation bands** and, because regions bind by level `_id`, **stairs stay attached** through any rename/reorder/image-swap.
- The canvas overlay is GM-only and fully feature-detected: if a v14 hook is absent it degrades cleanly (drag-follow falls back to **snap-on-drop**; the hover card simply doesn't show) — the lines/badges always draw.
- Statically verified (`node --check`, JSON-valid, selector/action contracts) and put through a four-lens adversarial code review (correctness, v14-API safety, PIXI/DOM lifecycle, design fidelity) — no critical/high findings; the player-overlay refactor was verified behaviour-preserving. Still pending a live v14 confirmation in a running world, as usual.

# 0.3.2

Preview toward **v0.4.0** — the new **DA Level Manager dashboard** (redesign Concept A, P0–P1).

## [Added]
- A unified **Level Manager** window: a floors list (thumbnail / name / elevation / ★) with **click-to-view**, and the stairs/portals that connect the selected floor. Opened from a single toolbar button, the *Open the Toolkit* Module-Settings entry, or `DA.open()`. Import / Add Stairs currently bridge to the existing flows; live import preview and inline stairs editing arrive in the next phases.

## [Changed]
- The toolbar entry is now a **single tool inside a native control group** (never a custom group), behind a **client setting** (Module Settings → "Toolbar button") so it can be turned off — directly addressing the 0.3.1 floor-selection regression.
- Internal: extracted the shared thumbnail builder into `floor-rows.js`.

# 0.3.1

## [Fixed]
- **Removed the scene-controls toolbar group.** Custom control groups have open core bugs in early v14, and the group appeared to interfere with native **floor/level selection** on the canvas (and added a confusing second stairs entry). The toolkit is reached via *Module Settings → Open the Toolkit* (or the `DA` API) until the entry point is redesigned (see `docs/REWORK-PLAN.md`).

# 0.3.0

Stairs/portal UX rework (phases 5–10 of `docs/REWORK-PLAN.md`). Still pending a
live v14 confirmation; all changes are node-checked and degrade safely.

## [Changed]
- **Guided stairs placement.** Creating stairs/portals now uses a persistent on-canvas banner with an in-flow floor picker (the bound level is the one you pick — fixing wrong-floor binding), a ghost of the placed entrance, and Back/Cancel — replacing the old toast-driven, manual-floor-switch flow.
- **Link-aware Stairs Manager.** "Edit" now opens a link editor (rename, change type/two-way for the whole link); an "Open Region Sheet" button remains for shape/elevation.
- **One idempotent link path (`bindPortals`).** Create, direct-connect, and edit all route through it; teleport behaviors are replaced (never stacked) and an existing link id is reused, so re-linking/editing converges.
- **Honest player labels.** The sight-gated "Stairs" label is now a hint; using a stair is the native walk-onto behavior (the unreliable client-side token move was removed).

## [Fixed]
- Overlays redraw on a toolkit-driven level change; region hooks are scene-scoped and debounced. `regionCenter` handles non-rectangle shapes. Bounded the import subfolder search; `regionUuid` no longer returns a broken reference.

## [Added]
- Localized all toasts and dialog titles/buttons via `game.i18n` (`lang/en.json`), so the module is translation-ready. (Handlebars **template** labels remain English — the last i18n piece.)

## [Deferred]
- Importer tabs → native ApplicationV2 `static TABS` (a moat rewrite that needs live verification) and retiring/folding the legacy `AddRegion` `changeLevel` tool.

# 0.2.0

Early "redo" pass — safety, correctness, and a unified entry point — driven by a
three-part audit (`docs/audits/`) and `docs/REWORK-PLAN.md`.

## [Security]
- **GM-gate every write path.** Imports, scene/region creation, and all stairs/portal writes now require a GM (clear toast otherwise). The Stairs Manager is GM-only too — its list would otherwise reveal hidden trap locations to players.

## [Fixed]
- **Stairs no longer silently bind to the wrong floor.** Active-level detection now uses Foundry v14's documented accessors (with a diagnostic log on fallback) instead of guessed paths that always resolved to the bottom floor.
- **Teleport payload** prefers v14's canonical plural `destinations` over the deprecated singular `destination` (read from the live behavior schema), and forces a confirm/picker for multi-destination links.
- **Importer hardening:** map-wide DA values (width/height/grid/padding/distance/colors) are validated or clamped before `Scene.create`, closing the last "one bad value aborts the whole import" path. Fractional level elevations are no longer truncated; skipped unpaired files are surfaced as a notification.

## [Changed]
- **Unified entry point.** The three Scenes-directory buttons (injected by scraping the sidebar DOM) are replaced by a **Dungeon Alchemist** scene-controls group (left canvas toolbar) plus a reliable **hub** window — opened via `DA.open()` or an *Open the Toolkit* button in Module Settings. Tool windows now focus an existing instance instead of stacking duplicates.
- Internal: shared GM/level/canvas-pick helpers extracted into `util.js` / `levels.js` / `canvas-pick.js`.

## [Added]
- English localization scaffold (`lang/en.json`) and `module.json` packaging metadata (`languages`, `media`, `bugs`).

## [Notes]
- The stairs/portal system is built on native v14 and hardened, but still pending a live confirmation in a running v14 world (no Foundry runtime in CI). Everything in this release is statically verified or degrades to prior behavior if a guessed API differs. See `docs/STAIRS-TESTING.md`.

# 0.1.0

## [Changed]
- **Relaunched as Dungeon Alchemist Toolkit** (new module id `dungeon-alchemist-toolkit`). The module's focus is now narrow: import a Dungeon Alchemist folder into a single Foundry v14 Scene built on native Scene Levels, plus the multi-level stairs/elevator region tool.

## [Removed]
- The standalone **"DA Edit Levels"** edit-mode (`DA.EditLevels()`) and the per-floor **Visible Levels** dropdown. Per-level naming, elevation, roof, start, and cross-level visibility editing is now deferred to **Foundry v14's native Levels tab in Scene Config** after import.

## [Fixed]
- **Hardened the v14 import** so a single malformed entry can no longer abort the whole import:
  - Dropped the invalid Scene `fog.mode` value (v14 replaced the numeric `fog.mode` with `fog.exploration` modes); the Scene now inherits the v14 fog default.
  - Walls with a malformed `c` (not four finite numbers) and lights with a non-finite `x`/`y` are now skipped individually instead of failing `Scene.create` and losing every floor.
  - Dropped the Region `visibility` magic integer (`2`) — it no longer matches v14's reworked Region visibility enum; the region inherits the v14 default.
- Wrapped `Scene.create` in a try/catch safeguard so a validation error reports a notification and aborts cleanly instead of throwing.

## [Kept]
- The DA-aware import conveniences: per-floor names pre-filled from the original filename, auto-stacked floor elevations, the roof shortcut (a floor whose filename contains "roof" is pre-marked, rendering only over the floor below), and the image/video media preview.

## [Credits]
- GPLv3 fork attribution to **Bruno Calado (Mestre Digital)** — *Dungeon Alchemist Toolkit* is an independent fork that substantially expands the original `da-level-importer`.

# 0.0.14

## [Added]
- **Edit an existing scene's levels** — `DA.EditLevels()` and a new **"DA Edit Levels"** sidebar button. Open it on a scene you're viewing to rename levels, change their bottom/top elevations, reorder them (drag the **#**), and adjust Roof / Start / Visible, then **Apply Changes**. Edits are written in place by level id, so all walls, lights, and regions stay bound — no re-linking. *(v1 edits the existing levels; adding/removing levels is not yet supported. Reordering restacks elevations to the default ladder.)*

# 0.0.13

## [Fixed]
- **Levels-tab edits are now captured continuously** into a per-floor state store, so a Name / elevation / Roof / Visible edit survives a full dialog re-render instead of silently reverting to defaults. (Prerequisite hardening for the upcoming edit-existing-scene work — see `docs/PLAN.md`.)
- The **bottom floor's Roof toggle is disabled** — a floor with nothing below it can't be a roof; a roof dragged to the bottom clears automatically.
- The oversized-media warning lists floors by filename (stable) instead of an index that could go stale after a reorder.
- Enlarged hover previews no longer orphan on screen if the list rebuilds mid-hover.
- The stairs tool's "current level" detection now validates the level still exists on the scene.

# 0.0.12

## [Added]
- A **"DA Add Stairs / Elevator"** button is now injected into the Scenes sidebar next to the importer button, so the multi-level region tool is discoverable without typing `DA.AddRegion()`. Open (view) the imported scene, then click it and follow the dialog to place a stair/elevator region.

# 0.0.11

## [Added]
- A floor whose **filename contains "roof"** is now auto-detected and **pre-marked as Roof** (with a notification listing which), so a Dungeon Alchemist roof layer is handled without opening the advanced columns. It's just a default — review or change it under "Show advanced columns". Roof placement remains automatic (no elevation numbers to set); just make sure the roof is the top row.

# 0.0.10

## [Fixed]
- The **ⓘ info icon** now opens a readable help panel when clicked (the old hover tooltip didn't appear — Foundry suppresses plain `title` tooltips). The panel explains Roof / Start / Visible in plain language and makes clear that **most maps need none of them** and that roof placement is automatic.
- All Levels-tab tooltips (column headers, drag handle, thumbnail filename/size, roof, star) now use Foundry's tooltip system, so they reliably show on hover.

# 0.0.9

## [Added]
- **Drag-to-reorder floors**: drag a row by its **#** handle to change the stacking order. Bottom/Top elevations restack to the new order automatically, while each floor's **Name, Roof, Start, and Visible** settings travel with it — each floor now has a stable internal id, so edits survive reordering (and re-renders).

# 0.0.8

## [Added]
- The Levels tab now defaults to a **Basic view** (`#`, preview, Name, Bottom, Top). A **"Show advanced columns"** toggle reveals Roof / Start / Visible, with an ⓘ icon explaining when each is useful. Advanced settings stay in place even while hidden, so nothing is lost.

# 0.0.7

## [Added]
- The Levels tab now **pre-fills each level's Name with the original filename** (and shows it on the thumbnail tooltip alongside the file size), so you can tell which row is which floor.
- Every Levels-tab **column header has an explanatory hover tooltip**, and a help line clarifies that the defaults already stack floors correctly — you only edit a row to fine-tune.

# 0.0.6

## [Added]
- **Drag-to-draw region placement**: when placing a staircase/elevator region (`DA.AddRegion()`) you can now *drag* on the canvas to draw the region's footprint, with a live preview following the cursor, instead of only dropping a fixed square. A plain click still drops the default one-grid-square region. (Once placed, a region can be moved/resized with Foundry's native Region tools.)
- **Large-media warning** in the Levels tab: floors whose media exceeds Foundry's ~50 MB recommendation for animated maps get an amber outline + size tooltip and a one-line summary notification. Sizes are probed via a `HEAD` request for local sources (`data`/`public`) only.
- **Elevation validation**: import is blocked with a clear message when any level's bottom is ≥ its top.
- **Mixed-folder detection**: import warns when the selected folder appears to contain more than one map (multiple distinct base names), which would otherwise merge unrelated floors into one scene.

## [Fixed]
- Region rectangle shapes no longer carry the invalid `anchorX`/`anchorY`/`gridBased` fields (not part of v14's `RectangleShapeData`), and the region width/height are guarded to be strictly positive.

# 0.0.5

## [Added]
- The importer dialog now remembers your last-used **door texture, door sound, background color, grid opacity, and Copy Media toggle** per browser (a hidden client-scoped setting) and restores them on open.
- Video floors are previewed with a muted, looping **hover** player; the small row thumbnail sits paused on its first frame so a tall building doesn't run one video decoder per floor.
- Broken or undecodable floor media now shows a hatched placeholder (plus a console warning) instead of a blank thumbnail box.

## [Fixed]
- Wall **movement** restriction no longer emits the invalid value `10`: Foundry's `WALL_MOVEMENT_TYPES` defines only `NONE` (0) and `NORMAL` (20), so movement now maps to `0`/`20` while sight/sound keep the `0`/`10`/`20` (none/limited/normal) mapping.
- Removed `offsetX`/`offsetY`/`rotation` from each level's `textures` block — these were removed from Foundry's TextureData in v14.354.
- Lights are now stamped at their level's **resolved** bottom elevation (honoring per-level overrides) instead of a recomputed default.
- When a floor ships more than one media file (e.g. both `.jpg` and `.webp`), the importer now picks **deterministically** by a priority order (video > webp > png > jpg) instead of depending on the order files are listed.
- Unpaired files (a `.json` with no media, or media with no `.json`) are now logged to the console instead of being silently dropped.

## [Changed]
- Renamed the **"Copy Images to World"** toggle to **"Copy Media to World"** — it already handled video files.

# 0.0.4

## [Added]
- **Animated map support**: floors exported as video — `.webm` (plus `.mp4` / `.m4v`) — are now accepted alongside the existing image formats (`.jpg`, `.jpeg`, `.png`, `.webp`) and become animated Scene Level backgrounds. The Levels tab previews video floors with a muted, looping inline player (both the row thumbnail and the hover tooltip). If a floor ships both an image and a video for the same name, the video takes precedence.

# 0.0.3

## [Added]
- **Initial Level toggle** in the Levels tab: each row now has a star button (`★`/`☆`) in the new "Start" column. Only one level can be marked as initial at a time — clicking a star deactivates all others. The selected level is written to `initialLevel` on the created scene, controlling which floor is shown on first load. Defaults to level 0.

## [Added]
- **Visible Levels** column in the Levels tab: each level row now has a compact dropdown button (`— ▾` / `N ▾`) listing all other levels as checkboxes. Any levels checked will be included in that level's `visibility.levels` array on import, controlling which other floors are simultaneously visible when that level is active.
- Visible Levels and Is Roof work together: if both are configured, their results are merged (deduplicated) into a single `visibility.levels` array.
- **Levels tab** in the importer dialog: after selecting a folder, a new "Levels" tab is populated with one row per detected floor — thumbnail, editable name, and editable bottom/top elevation inputs.
- **Uniform floor height** field at the top of the Levels tab: changing this value recalculates all individual bottom/top inputs automatically, making it easy to set the same height for every level.
- `scripts/constants.js` with `MODULE_ID` and `FLOOR_HEIGHT` as shared module-wide constants.
- Per-level **Is Roof** toggle in the Levels tab: any level (except the first) can be flagged as a roof. The toggle carries a tooltip with the behavior description. Replaces the former global "Last Level is Roof" toggle.

## [Changed]
- Importer dialog width increased from 480 px to 620 px to accommodate the new Visible Levels column.

## [Fixed]
- Removed Foundry's default orange focus outline and glow from buttons inside the importer and region-adder dialogs; buttons elsewhere in the VTT are unaffected.

## [Removed]
- Global "Last Level is Roof" toggle from the Scene Defaults tab; superseded by the per-level roof toggle in the Levels tab.

# 0.0.2

## [Fixed]
- Level elevation ranges no longer overlap at boundaries: each floor above ground now starts at `i * FLOOR_HEIGHT + 1` (e.g., 0–10, 11–20, 21–30) instead of sharing the same value with the floor below.



## [Added]
- "Last Level is Roof" toggle (off by default): when enabled, the last imported level's `visibility.levels` is set to the id of the level directly below it, causing it to render only when that floor is active.

- Scenes directory sidebar button "DA Level Importer" injected below the search bar via the `renderSceneDirectory` hook for quick one-click access to `DA.Importer()`.
- Tabbed importer dialog: "Scene Defaults" and "Doors" tabs for organized settings.
- Door texture selector with 25 Foundry canvas door options; includes real-time preview with hover tooltip showing enlarged image.
- Door sound selector with 21 Foundry door sound options; includes play preview button to audition sounds before import.
- Automatic door texture and sound application: when importing, any wall with `door=1` receives the selected texture (with swing animation) and sound key.
- Multi-level region creation tool `DA.AddRegion()`: opens a dialog to configure a staircase/elevator transit region spanning multiple consecutive levels. User selects a starting level, specifies how many levels above and below should also have the region, then clicks on canvas to place. Single region document bound to all target levels with native `changeLevel` behavior.


