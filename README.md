# Washed Ashore

A first-person survival game inspired by *Rust*, running directly in the browser. It uses [three.js](https://threejs.org), which is included in `lib/`, so the game needs no build step and no network access. Ground, bark, building materials, rocks, props, tools, ferns, grass and tree foliage come from photoscanned CC0 assets from [Poly Haven](https://polyhaven.com) (see `assets/CREDITS.md`). Animals, sounds and the remaining textures are generated procedurally.

## Play

ES modules have to be served over HTTP, so opening `index.html` from disk won't work. From the repo root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Any static host works too, for example GitHub Pages with "deploy from branch" pointed at the repo root.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` | Move |
| `Shift` | Sprint |
| `Space` | Jump / swim up |
| `C` | Crouch (hold); also swim down |
| `E` | Interact: pick up, loot, open doors, drink |
| `Tab` | Inventory & crafting |
| `1`–`6` / mouse wheel | Select hotbar slot |
| `Left click` | Use / attack / place |
| `Right click` | Draw bow / aim spear; **hold** with Building Plan or Hammer for the radial wheel |
| `R` | Rotate building piece / deployable · reload gun |
| `M` | Island map |
| `J` | Show/hide the survival journal |
| `Esc` | Pause & settings |

Inventory: drag to move, **right-drag** to move half a stack, **shift-click** to quick-move, **double-click** to use or wear, and drag outside the panels to drop. The item panel has a split slider and drop buttons.

## Features

- **Weather**: clear skies, overcast, rain and thunderstorms with lightning and rolling thunder. Rain soaks you (cold!) unless you're under a roof, darkens the light and fog, and makes the ground wet and glossy.
- **Progression**: build a **Workbench** to unlock advanced crafting. Mine **sulfur** nodes, smelt sulfur and metal in a furnace, collect **charcoal** from burning wood, and mix **gunpowder** for ammunition.
- **Firearms**: **Eoka Pistol** (strike the flint until it fires), **Revolver** and **Crossbow**, with magazines, reloading (`R`), aiming down sights (`RMB`), recoil, muzzle flash, tracers and ricochets. Gunshots scare prey and draw predators.
- **Abandoned Radio Station**: a monument with concrete bunkers, a 28 m radio mast with a blinking beacon, and military crates full of high-tier loot that restock over time.
- **Map** (`M`), **survival journal** with 16 guided objectives (`J`), **berry bushes**, **save/continue** with autosave every minute, and sun **god rays** on High/Ultra.

- **Graphics**: HDR rendering with multisampling, bloom, film-style colour grading (eye adaptation, split toning, vignette, grain), sky-driven image-based lighting and reflections, 4K shadows on Ultra, normal-mapped terrain, rocks with seamless texturing and moss, pine trees built from translucent needle branches, per-tree colour variation, and wind-blown grass and foliage. Pick Low/Medium/High/Ultra on the title screen or in the pause menu.

- **Island world**: 800 m procedural island with rolling hills, a sandy coastline, an animated ocean with shoreline foam, freshwater ponds, dense pine/oak forests, boulder fields, and a dirt ring road lined with junk piles, barrels and crates.
- **Day/night cycle**: moving sun and moon, real-time shadows, distance fog, warm sunsets, stars and clouds. Nights are dark enough that you'll want a torch or a campfire.
- **Vitals**: health, hunger, thirst and warmth. Body temperature depends on time of day, clothing, being wet, campfires and shelter. Also bleeding, food poisoning, drowning, fall damage and burns.
- **Gathering**: trees give wood and ore nodes give stone and metal ore. Hit the **red X** on trees and the **glint** on rocks for double yield, with rising pitch on consecutive hits. Felled trees topple and crash. Hemp gives cloth, mushrooms are food, and smashing barrels and crates drops scrap and components.
- **Crafting**: real-time queue with timers. Stone Hatchet, Stone Pickaxe, Camp Fire, Wooden Spear, Hunting Bow, Wooden Arrows, Bandage, Burlap clothing (headwrap, shirt, trousers, shoes), Building Plan, Hammer, Tool Cupboard, Furnace, Storage Box, Sleeping Bag, Torch, Rope, metal tools and water bottles.
- **Building**: snapped blue/red previews for Foundations, Triangle Foundations, Walls, Doorways, Doors, Floors, Triangle Floors and Stairs, with support and stability checks. The Hammer upgrades twig to Wood, Stone or Sheet Metal (each looks different and is more durable), and can also repair, rotate and demolish. Structures outside a Tool Cupboard's range slowly decay.
- **Deployables**: campfire (fuel, cooking, burning meat, light, warmth, keeps wolves away), furnace (smelts ore into metal fragments), tool cupboard, storage box, sleeping bag (respawn point).
- **Wildlife**: deer and boar flee, boars sometimes fight back, and wolves (in packs) and bears hunt you. Harvest corpses for meat, leather and fat.
- **Combat**: first-person hands and weapons with sway, bob and swing/draw animations. Arrows and thrown spears have drop, can stick in surfaces and be picked back up, and headshots and hit markers are supported.
- **Audio**: fully synthesized with WebAudio. Footsteps per surface (grass, sand, dirt, rock, wood, stone, metal, water), chopping, stone hits, tree creaks and crashes, campfire crackle, bow and melee, animal calls, wind, ocean waves, birds, crickets and owls.

## Rebuilding the asset pack

`assets/` is committed, so you only need this to change or re-download assets:

```bash
python3 tools/fetch_assets.py            # downloads from Poly Haven, builds textures + foliage atlases
cd tools && npm install && cd ..
node tools/process_models.mjs            # reduces the scans to game-ready polygon counts
```

## Code layout

```
index.html, style.css   UI shell and HUD styling
lib/three.module.js     three.js r160 (MIT)
lib/addons/             three.js addons: post-processing, glTF loader (MIT)
assets/                 photoscanned textures, foliage atlases and models (CC0, Poly Haven)
tools/                  asset download + processing scripts
js/main.js              boot + main loop
js/weather.js           rain, storms, lightning, wet ground
js/monument.js          Abandoned Radio Station
js/map.js               island map
js/journal.js           guided objectives
js/save.js              save / continue
js/assets.js            loads the photoscanned asset pack (textures, atlases, glTF models)
js/post.js              post-processing (bloom, grading, tone mapping)
js/textures.js          procedural tileable textures + normal maps
js/terrain.js           heightfield, splat-blended terrain shader, ponds, road
js/sky.js               sky dome, sun/moon, fog, day-night, water shader
js/nature.js            trees, ore nodes, hemp, mushrooms, barrels, crates, grass
js/physics.js           spatial-hash colliders, ray casts, character collision
js/player.js            controller, vitals, interaction, tools & combat
js/viewmodel.js         first-person hands and held items
js/building.js          building pieces, upgrades, decay, deployables
js/animals.js           wildlife models and AI
js/inventory.js         inventory model and crafting queue
js/ui.js                inventory/crafting/loot screen (drag & drop)
js/hud.js               HUD, radial wheel, notifications
js/effects.js           particles, dropped items, projectiles
js/audio.js             synthesized sound effects and ambience
js/items.js             item, recipe and loot definitions + icons
```
