# Stairs / Portal System: Design

Data model and rationale. File names and the public API are in
`docs/ARCHITECTURE.md`. The live checks are in #17.

## Decisions

- The movement engine is Foundry's own `teleportToken` Region behavior on native
  Scene Levels, confirm box included. The module adds linking, a list and
  overlays, and needs no socket library.
- The common stair is one action: a stairwell placed at the same spot on
  every floor it serves (`DA.AddStairs()`). Anything else is placed an end
  at a time, or made by linking two selected Regions (`DA.LinkStairs()`).
  There is no click-A-then-click-B toolbar mode.
- A stairwell is not a special kind of stair. It makes the same linked
  Regions as placing each end by hand, so every end can be moved, edited or
  deleted on its own afterwards.
- The Level Manager's Stairs tab is the one list of stairs. The native Levels
  and Placeables tabs are not duplicated.

## Why not `changeLevel`

`changeLevel` moves a token to the same (x, y) on the adjacent level, so up
and down stairs cannot sit in different places. A stair must store a
destination position, not only a destination level.

## Model

A **portal** is a Region with a `teleportToken` behavior pointing at its
linked Region(s). Linked portals form a group sharing a `linkId`.

| Mode | Meaning | Preset (`MODE_PRESETS`) |
|---|---|---|
| `stairs` | Link across levels | confirm, destination name revealed, visible |
| `teleport` | Link on the same level | confirm, destination name revealed, visible |
| `trap` | One-way, auto on enter | silent, hidden, no return behavior |

The module's own data is one Region flag,
`flags["dungeon-alchemist-toolkit"].portal` =
`{ linkId, label, mode, role, twoWay }`. `role` is `entrance` or `destination`.
`twoWay` can be missing on an older link; its direction is then read from its
ends' behaviors (`linkLeadsBack`). Everything else lives in the native
behavior and the Region.

`buildTeleportBehavior` (`portal-core.js`) is the only
place that builds the behavior payload; it reads the live schema and emits only
fields it declares (plural `destinations` preferred). More than one destination
forces the picker so native never chooses at random. Region visibility to
players is the native `hidden` field.

Regions that carry a `changeLevel` behavior and no link (made by the retired
region tool, or Dungeon Alchemist's own stairs after Foundry's Import Data) get
a synthetic `legacy:` link id and are listed as "not adopted yet":

- **Adopt** gives the Region a `linkId` and keeps its `changeLevel` behavior
  until it joins a teleport link. Both at once would move a token twice.
- **Adopt all** swaps each for a linked stairwell at the same rectangle on the
  same floors.

## Native v14 surface

| Native feature | Stance |
|---|---|
| Scene Levels + Levels tab | Build on. Stairs target Levels; level editing beyond the Level Manager defers to the native tab (*Foundry's Levels tab*). |
| `viewLevel` | Used to switch floors (`levels.js`). No custom level switching. |
| Regions V2 | Portals are Regions; any native shape works. |
| `TeleportToken` | The movement engine. |
| `ChangeLevel` | Not used for new stairs. Regions that carry it are listed and can be adopted. Dungeon Alchemist's own `changeLevel` stairs become linked stairwells when its one-file export is imported, or with **Adopt all**. |
| `DefineSurface` | Not reimplemented. |
| Placeables tab | Not duplicated. The Stairs tab is stairs-only, cross-level, with linking. |
| Fog of war | Nothing to add. Foundry keeps explored fog per scene, floor and user. |
| Token movement and pathfinding | Used as they are for the players' click-to-walk (`Token#findMovementPath`, `TokenDocument#move`). |

## Creation and linking

**Stairwell** (`startStairwell`, the default): drag once on the floor being
viewed (click = one square, drag = footprint), then name the stair and tick
the floors it serves. The floors next to the one drawn on are ticked to start
with, and that floor cannot be unticked. The same rectangle is placed on each
ticked floor.

What a stairwell does not assume, and where each case goes:

- **The stair skips a floor.** Leave that floor unticked; the others are
  still joined to each other.
- **An end is slightly off on one floor.** Every end is its own Region, so
  it is nudged with Foundry's Region tools. *Go to* in the Stairs tab finds
  it.
- **The ends are in different places.** "Place each end myself" in the same
  box keeps the end already drawn as the entrance and runs the guided flow
  for the rest.
- **Both floors are on one image, side by side.** That is a teleport within
  one floor: the guided flow, kind *teleport*, both ends on the same floor.

**Guided flow** (`startAddStairs`): pick kind / name / two-way, place the
entrance, switch floor, place the next end, and so on, with the ends already
placed shown as ghosts; more floors can be added later (`DA.AddFloorToLink`).
`DA.LinkStairs()` links two already-selected Regions.

All of these end in `bindPortals`: mint or reuse the `linkId`, stamp the flag,
set the mode's color and visibility, and replace each member's teleport
behavior (a two-way link is a full mesh: every end reaches every other end).

## The stairs list

The Level Manager's Stairs tab lists every link in the scene (sorted by name)
with its kind and the floors it joins. Actions: go to an end (opens the scene
if needed, switches floor, pans, selects; pressing again goes to the next
end), edit the whole link (name, kind, two-way, each end's name as players
read it; saved through `bindPortals`), add a floor, adopt an old-tool region,
delete the whole link, add. Shape and elevation changes use the native Region
sheet. The Floors tab draws the same links as bars beside the floors they
join, and marks a floor that cannot be reached from the start floor.

## Player overlay

A label over a stair the player's own token is near and can see. Clicking it
walks that token to the stair along a path from Foundry's own pathfinder.

- The token moves only when that path reaches the stair, so a wall or a locked
  door stops the walk as it would stop a drag. The click grants nothing a drag
  doesn't.
- The click never teleports anything. The stair fires as native
  `teleportToken` when the token walks in.
- Hidden (trap) Regions and the far end of a one-way stair never show a label.
- With no pathfinder available the label is a hint and moves nothing.
- Only the player's own token and stairs on the current floor count, and the
  distance test runs before the sight test.

## GM overlay

A ring per stair end, a translucent line and label between ends on the same
floor, and an arrow badge naming the floor when the other end is on another one.
It redraws on events, and at most once per frame while an end is dragged. It
follows a floor switched through the toolkit; one switched with Foundry's own
controls doesn't redraw it yet (#12).

## Live-v14 verification

`teleportToken`'s schema, the level-view API and the LOS test are
feature-detected, so a wrong guess degrades to "no overlay", not a crash.
Confirming them in a live world is #17. If a check fails, report:

1. **Schema:** if the move or confirm never fires, dump
   `Object.keys(CONFIG.RegionBehavior.dataModels.teleportToken.schema.fields)`.
2. **Level-view API:** if select-and-pan does not switch floors, or the GM
   link line shows on the wrong level, name the live "view this level" call
   (`viewLevel`, `levels.js`).
3. **LOS test:** if player labels show through walls or never show, it is
   `hasSight` in `portal-player-overlay.js` (`canvas.visibility.testVisibility`).
4. **Click-to-walk:** if clicking a player label does nothing, or the token
   walks but the stair does not fire, it is `walkToStair` in
   `portal-player-overlay.js` (`Token#findMovementPath`,
   `TokenDocument#move`).
5. **Stairwell box:** if the box does not open beside the stair, or its
   Place button does not count the ticked floors, it is `promptStairwell` in
   `portal-wizard.js` (`DialogV2`'s `position` and `render` options).
6. **Roads, own mode:** if a token steps on the road and stays put, the
   native `teleportToken` behavior refused a destination on another scene
   (or the player lacks Foundry's create/delete token permissions for it);
   if it moves but the player's view stays behind, it is `onTokenCreated` in
   `road-watch.js` (`Scene#pullUsers`, `User#viewedScene`).
7. **Roads, gather mode:** if the whole party stands on the road and nobody
   moves, it is `travelRoad` in `road-core.js`
   (`RegionDocument#teleportTokens`); if they arrive scattered rather than
   side by side, it is `lineUp` there (the follow-up token update).
8. **Road glow:** if the waiting party sees no glow, it is `refreshRoadDisplay`
   in `road-overlay.js` (`canvas.interface`, `canvas.app.ticker`).
