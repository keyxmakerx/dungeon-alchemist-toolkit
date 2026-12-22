# Dungeon Alchemist Toolkit

A Foundry VTT v14 module that turns a multi-floor Dungeon Alchemist map into one Foundry scene, with each floor as a native Scene Level, and joins the floors with stairs players can use.

<p align="center"><img width="900" src="docs/preview.webp"></p>

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-Donate-red?style=for-the-badge&logo=buy-me-a-coffee)](https://buymeacoffee.com/mestredigital)

# How it Works

Dungeon Alchemist exports multi-floor maps as sibling file pairs: one image and one `.json` per floor, named with a numeric suffix (`TavernMap-_00.jpg`, `TavernMap-_00.json`, `TavernMap-_01.jpg`, ..., or `TavernMap_00.jpg` in current Dungeon Alchemist builds). The image is static (`.jpg`, `.jpeg`, `.png`, `.webp`) or video (`.webm`, `.mp4`, `.m4v`); video floors become animated Scene Level backgrounds.

<p align="center"><img width="900" src="docs/importer-preview.webp"></p>

The module reads all pairs in a folder, takes the walls, doors and lights from each JSON, and creates one Scene where each floor is a native **Scene Level** (new in Foundry v14). Walls, doors and lights belong to their floor. Windows let sight and light through, and secret doors stay secret doors. Rain and snow stay off every floor that has another floor above it.

## Requirements

- One map per export folder: the importer pairs every image/video with a sibling `.json` by filename stem. It warns if a folder holds more than one map. Dungeon Alchemist's one-file **Foundry V14** export is a single `.json` on its own (see below).
- Foundry VTT v14 or later (native Levels).
- Floors that show other floors through them (openings, balconies) aren't set up from a folder export. The import warns when it finds one, and you set it in Foundry's Levels tab. The one-file export keeps this.
- Video floors: keep maps under Foundry's recommended ~30 fps and ~50 MB. A placed video map may need one click on the canvas before it plays (Foundry behavior).

## Features

### Importing a map

Three ways in, GM only:

- **Drop the folder on Foundry.** Drag the folder Dungeon Alchemist exported from your desktop onto the Foundry window. The files are copied into `worlds/<your-world>/da-imported/<map-name>/` and the import window opens on them. Only a folder, or loose files that pair up into floors, is taken; any other drop is left to Foundry. Switch it off with the *Import by dropping a folder* client setting.
- **The Scenes list.** The **Dungeon Alchemist** button at the top of the Scenes sidebar opens the import window, where you browse to a folder already in Foundry's files (or use Foundry's file picker, which also reaches an S3 bucket).
- `DA.Importer()`.

You can also drop the single `.json` from Dungeon Alchemist's **Foundry V14** export onto the map, or the folder holding it. That export carries its floor pictures inside the file, so they are first saved as files in `worlds/<your-world>/da-imported/<map-name>/` (players then load them like any other map, instead of downloading them inside the scene each time they join), and the import window opens on them. Browsing to the file in the import window does the same when you press **Save pictures**. Dungeon Alchemist's floors, walls, open doors, lights and "every floor below shows" are kept; each of its stairs becomes a toolkit stair with labels for players. Street level starts on Dungeon Alchemist's start floor, and the Roof column and copy option don't apply. A `.json` dropped on a window or the sidebar is left to Foundry.

The import window is one screen:

- **Floors**, top floor first: thumbnail (video floors show a paused first frame, animated on hover), name, height. Drag a row by its number to reorder.
- **Street level.** Pick the floor at street level. It is named *Ground floor* and starts at height 0; floors below become *Basement 1, 2* with heights below zero; floors above count up as *Upper floor 1, 2*. A file with "roof" in its name is called *Roof*. A name you type is kept.
- **Floor height** sets every floor at once. **Advanced** adds each floor's bottom and top, a **Roof** tick (not on the lowest floor; a roof shows only while the floor below it is being viewed) and the **Start** floor, which follows street level until you pick another.
- Floors over about 50 MB are outlined in amber (hover for the size). Import is blocked while any floor's bottom is not below its top.
- **Scene and door options** (folded): background colour, grid strength, **Copy the files into this world** (off by default, not offered after a drop, which has already copied them), door picture (25 Foundry doors, hover preview) and door sound (21 options, with a Play button). The last choices are remembered per browser.

After the import the new scene opens with the Level Manager beside it, showing a short **Left to do** list: join the floors with stairs, check the start floor. The list goes when every floor can be reached, or when you hide it.

### Level Manager (`DA.open()`)

The toolkit's home window, GM only. Open it from the toolbar button in the Token controls (switch it off with the *Toolbar button* client setting), from **Floors and stairs** in a scene's right-click menu in the Scenes sidebar, from Module Settings, or with `DA.open()`. It follows the scene you are viewing; opened from a scene's menu it stays on that scene. Every change saves as you make it.

- **Floors** tab: the building from the side. Each floor is a slab, top floor first; each stair is a bar beside the floors it joins (green stairs, blue teleport, red trap, dashed for one not adopted yet). A floor that cannot be reached from the start floor says *No way up yet* or *No way down yet*. Click a floor to view it; below the picture you can rename it, replace its image, remove it, set its height, make it the start floor, move it up or down, add stairs on it, and choose what its windows do: *See-through*, *Up close* (only from the next square), *Solid* or *Shutters* (a door players open). The choice changes the windows you have selected on the map, or all of the floor's when none are. **Add a floor** and a shortcut to **Foundry's Levels tab** (what each floor shows of the others) are at the bottom. A scene whose floor pictures are stored inside it (Foundry's own Import Data of the Foundry V14 export) shows a note with **Save as files**.
- **Stairs** tab: every stair, teleport and trap in the scene, with **Go to**, **Edit**, **Add a floor** and **Delete**. Floor-change areas made with the old region tool or brought in with Foundry's own Import Data are listed here too, marked *not adopted yet*, with **Adopt**; with two or more, **Adopt all** replaces each with a stair the Level Manager can edit, at the same place and on the same floors. Below them, the roads from this scene to others, with **Add a road**.

### Stairs (`DA.AddStairs()`)

Linked travel between floors, or within one, built on Foundry v14's native `teleportToken` behavior.

- **A stairwell in one go.** *Add stairs* asks you to drag where the stairs are on the floor you are viewing, then shows a box beside them: name the stair and tick the floors it serves (the floors next to this one are ticked for you). The stair is placed at the same spot on every ticked floor and joined. Leave a floor unticked if the stair passes it without stopping.
- **Each end placed by hand.** *Place each end myself* in that box keeps the end you drew and walks you through the others one floor at a time, with the ends already placed shown as ghosts. Use it when the ends are in different places, for a teleport within one floor, or for a trap. This is also where you choose the kind: **stairs** (shown, the player chooses), **teleport** (shown, the player chooses), **trap** (hidden, no warning, one way).
- Every floor of a stair is joined to every other, so stepping on any end offers each of the rest. Any end is an ordinary Foundry Region: drag it to nudge it, and deleting one end with Foundry's own tools removes it from the other ends.
- **For players:** a label shows over a stair their token is near and can see. Clicking it walks their own token there along a path Foundry finds, so walls and locked doors stop it as they would a drag, and the stair then works exactly as if they had walked. Traps, and the far end of a one-way stair, show no label.

Foundry v14 keeps explored fog per floor, so a token that changes floor uncovers that floor's own fog.

Foundry behaviors, not bugs here: two linked teleport regions can ping-pong a token, and the GM's view does not always follow a token's cross-level teleport.

> **Status:** the automated tests cover the logic, not Foundry itself. The checks in a running v14 world are still open (#17, #42). Design: `docs/STAIRS-PORTAL-DESIGN.md`; code map: `docs/ARCHITECTURE.md`.

### Roads between scenes (`DA.AddRoad()`)

> Newer than release 0.7.0.

Stairs join floors inside one scene; a road joins two scenes. The party walks onto a road sign at the edge of one map and arrives on another.

- **Setting one up.** In the Level Manager's Stairs tab, press **Add a road**. Drag the road on the map you are viewing, pick the scene it leads to and how people travel, then drag where the party arrives: your map switches to that scene for this step and comes back afterwards (players' views don't move). A road back is made at the same time unless you untick it. Each end shows a sign naming the other scene, such as *To Saltreach Docks*; you can type your own.
- **Gather the party** (the default). Stepping on the road moves nobody yet. While anyone waits, the road glows slowly for everyone on that scene (a steady glow if their system asks for reduced motion). Players on the road read *Waiting for the others to join (2 of 3)*; the others read who is waiting and are asked to step into the glowing area. When every visible token of a logged-in player on the scene stands on the road, the party travels together (an absent player's character doesn't hold everyone up): they arrive side by side on the grid, and their players' views follow. You see who is waiting on every scene, with a **Travel now** button that sends whoever is waiting at once. Anyone not waiting stays where they are, and players on different scenes is fine.
- **Players go on their own.** A token that steps on the road travels at once, through Foundry's own teleport, so the road works even with the toolkit switched off. Its players' views follow it.
- Roads are listed in the Stairs tab of both scenes, with **Go to**, **Go to other end**, **Edit** (how people travel, each sign) and **Delete**. Deleting either end, in the list or with Foundry's own Region tools, removes the other end too, and so does deleting one of the two scenes.
- **A game master must be connected** for a gathered party to travel, and for players' views to follow their tokens: the moves are made by the GM's client. With no GM connected nobody moves, and players are told so.
- Tokens that have just arrived on a road don't set it off on their own, so a party never bounces straight back. Once someone else steps on, anyone still standing there counts as waiting too.
- When a token travels, the players who own it follow, except a co-owner whose own character stayed behind: they stay with it.

## Usage

The API is `game.modules.get("dungeon-alchemist-toolkit").api`, aliased to `DA`:

```js
DA.open();              // Level Manager (Floors / Stairs)
DA.Importer();          // open the import window
DA.AddStairs();         // a stairwell in one go; DA.AddStairs({ mode, label, twoWay }) places each end by hand
DA.LinkStairs();        // link two selected Regions into a pair
DA.AddFloorToLink(id);  // add another floor to an existing stair
DA.AddRoad();           // a road from the scene you are viewing to another scene (newer than 0.7.0)
DA.UnpackScenePictures(); // save pictures stored inside the viewed scene as files
DA.StairsManager();     // retired: opens the Level Manager's Stairs tab
DA.AddRegion();         // retired: opens the Level Manager's Stairs tab
```

# Installation

In Foundry's setup screen, open **Add-on Modules**, press **Install Module** and paste this manifest link:

```text
https://github.com/keyxmakerx/dungeon-alchemist-toolkit/releases/latest/download/module.json
```

# Credits & License

* **Code License:** GNU GPLv3.

* **Based on** [da-level-importer](https://github.com/brunocalado/da-level-importer) by **Bruno Calado (Mestre Digital)**, used and extended under GPLv3. *Dungeon Alchemist Toolkit* is an independent fork that substantially expands the original; see NOTICE.

* **Demo:** The maps are from Dungeon Alchemist and are under their license: https://www.dungeonalchemist.com/terms-of-use

