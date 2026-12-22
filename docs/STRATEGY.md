# Product Strategy & v14 Positioning

Every feature, existing or proposed, is judged against this document.

## 1. North star

**"Dungeon Alchemist → Foundry v14, made effortless."**

We turn a Dungeon Alchemist (DA) export, a folder of floors or the one-file Foundry
V14 export, into a finished native v14 multi-level Scene: walls, doors, lights,
levels, and ways to move between them. Our value is automation and knowing DA's
exports. We don't re-implement things Foundry already does.

## 2. What we are / are not

- **We are** a bridge and automation layer. We use what DA's files say (per-floor
  files, names, structure, elevations) to do in one click what is slow by hand in
  native UIs.
- **We are not** a replacement for native Levels, Regions, behaviors or navigation. We
  build on them and store the result in their own data.

The test for any feature: how much are we improving on native? If it isn't clearly
easier, ideally by using DA context native can't have, we don't build it.

## 3. Design principles

1. **Build on native.** Native Levels, Regions V2, native behaviors (`teleportToken`,
   `changeLevel`, `suppressWeather`) and level-aware navigation (`viewLevel`) are what
   everything stands on. Never shadow or re-create them.
2. **Earn every UI.** Add a tool only where we're clearly easier than native. Otherwise,
   point users at native.
3. **Pre-populate, don't possess.** Our tools fill in from DA and place many things at
   once. What they make is ordinary native data that native tools can edit.
4. **Integrate, never parallel.** Extend through documented hooks and native document
   data. No parallel systems, no scraping native DOM.
5. **Less custom code, fewer bugs.** Prefer native-backed paths; keep features small and
   testable.
6. **Trust nothing external.** Validate and clamp DA exports before writes, GM-gate every
   scene write, and degrade gracefully when native APIs differ.

## 4. Feature positioning

Verdicts: **INVEST** (core value) · **BUILD on native** (real gap we fill) ·
**DEFER** (native does it; just use it).

| Capability | What native v14 does | Our added value | Verdict |
|---|---|---|---|
| **Import a DA export → Scene + Levels + walls/doors/lights** | Nothing for floor folders. Import Data takes the one-file export but keeps its pictures inside the scene | One-click automation from DA exports | **INVEST (core)** |
| **Floor names, heights and order** | Native **Levels tab** (generic) | Names and heights filled in at import from the street-level floor, and the Level Manager's side view of the building (§5) | **BUILD on native** |
| **Stairs / portals between levels** | `teleportToken` (+`destinations`/`revealed`), `changeLevel`, Regions | Linking UX (stairwell in one go, guided placing, link two selected Regions), the stairs list, sight-gated player label with click-to-walk, GM link overlay, trap/confirm presets | **BUILD on native** |
| **Roads between scenes** | `teleportToken` can point at another scene | Both ends set up in one go, the party gathered before it travels, player views that follow | **BUILD on native** |
| **Windows; weather under a roof** | Wall fields; the `suppressWeather` behavior | One choice for a whole floor's windows; cover kept in step with the floors | **BUILD on native** |
| **What each floor shows of the others** | Native **Levels tab** | None after import | **DEFER** |
| **Area blocking / surfaces** | Native `defineSurface` | None | **DEFER** |
| **Level navigation / floor switching** | Native `viewLevel` | None (we just call it) | **DEFER** |
| **Region shapes** | Native rectangle/poly/ellipse + Ring/Emanation | None (support them) | **DEFER** |

## 5. Level editing

The import window fills in names and heights, where DA context exists. Later edits
(rename, new heights, reorder, add, remove, new picture) are in the Level Manager, which
writes only native Level fields through `scripts/scene-levels-edit.js`. What each floor
shows of the others stays in Foundry's Levels tab, one button away.

## 6. How the other docs relate

- `STAIRS-PORTAL-DESIGN.md`: the stairs system's data model and rules.
- `ARCHITECTURE.md`: what each file does and the public API.
