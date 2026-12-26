# AURELIA — Roman City Builder & Imperial Strategy

AURELIA is a browser-based 3D Roman city builder inspired by Caesar 3. You lay out roads, housing, water, farms, workshops, temples, and defenses on a tile grid, and the simulation moves citizens, goods, and soldiers through the city while you work toward each province's rating targets. The 3D view is rendered with Three.js, and the interface is built with React.

## Features

- **Provinces.** The campaign has five scenarios with rising difficulty and map sizes from 64×64 to 80×80: Tarraco (Hispania Tarraconensis), Massilia (Gallia Narbonensis), Lutetia (Gallia Lugdunensis), Londinium (Britannia), and Nova Alexandria (Aegyptus Maritima). Each province sets starting denarii and targets for population, prosperity, culture, peace, and favor. Completed provinces are recorded in a career profile stored in `localStorage`.
- **Endless Sandbox.** A sandbox game can be configured with a biome (Mediterranean, Northern Alpine, or Arid Oasis), a seed, a map size (64, 80, or 96), starting treasury, raider level (peaceful, standard, or siege), and disaster frequency (off, standard, or frequent).
- **Buildings.** The catalog defines 63 building types in seven categories: Civic & Homes, Agriculture, Workshops, Trade & Supply, Water & Health, Culture & Faith, and Defense & Legions. Native Huts and Ruins cannot be placed by the player.
- **Housing.** Houses evolve through 12 tiers, from Small Tent to Imperial Palace, depending on the services and goods that reach them.
- **Economy and trade.** Farms and extraction sites produce raw goods, and workshops turn them into finished goods such as bread, pottery, olive oil, wine, furniture, and weapons. Granaries, warehouses, markets, and harbors handle storage and distribution, and the empire trade map manages trade routes with other cities.
- **Citizens and services.** Walkers move along roads to deliver services, carry goods, collect taxes, and immigrate. Prefects, engineers, doctors, priests, actors, gladiators, tax collectors, and others each have their own role.
- **Religion.** Temples can be dedicated to one of five gods: Jupiter, Ceres, Mars, Mercury, and Venus. Festivals come in three sizes (small, large, and grand).
- **Military.** Walls, gatehouses, watchtowers, barracks, and forts defend the city. Legion cohorts can be raised and ordered to positions, and raiders, siege rams, and naval pirate raids attack on a schedule set by the scenario.
- **Events and disasters.** Fires, building collapse, earthquakes, plague outbreaks, market shocks, and provincial dilemmas with player choices all occur during play.
- **Advisors.** The advisors screen has ten tabs: Chief, Labor, Legions, Trade, Population, Health, Education, Entertainment, Faith, and Tax.
- **Map overlays.** The map can be shown as Normal View, Water Supply, Desirability, Employment, Culture, Fire & Damage, Crime, or Tax & Wealth.
- **Undo.** Ctrl+Z (Cmd+Z on macOS) undoes recent build actions, keeping up to 15 steps.
- **Saving.** There are four save slots: `autosave`, `slot_1`, `slot_2`, and `slot_3`. Saves are stored in IndexedDB, with `localStorage` as a fallback. The game autosaves to the `autosave` slot every 45 seconds and when the page is closed. Save files can also be exported as JSON and imported again from the title screen or the pause menu.
- **Audio.** Sound effects and ambient audio are generated with the Web Audio API and can be muted.

## Controls

### Camera

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` or arrow keys | Pan the camera |
| `Q` / `E` | Rotate the camera |
| `[` / `]` | Rotate the camera in steps |
| Right mouse button or middle mouse button, then drag | Orbit and tilt the camera |
| Mouse wheel | Zoom in or out |
| Click or drag on the minimap | Move the camera |

### Building and tools

| Input | Action |
| --- | --- |
| Left click | Place the selected building, or inspect a tile or walker with the inspect tool |
| Left click and drag | Draw lines with roads, plazas, bridges, walls, and aqueducts; fill rectangles with housing lots, gardens, and demolition |
| Right click (without dragging) | Return to the inspect tool, or clear the current selection if inspect is already active |
| `1`–`9` | Select a building: 1 Road, 2 Housing Lot, 3 Market, 4 Wheat Farm, 5 Fountain, 6 Prefecture, 7 Engineer's Post, 8 Small Temple, 9 Fort |
| `R` | Rotate the building to be placed |
| `I` | Toggle the pipette, which copies the building type of a clicked building |

### Game

| Input | Action |
| --- | --- |
| `Enter` or `Space` (title screen) | Start the selected province or sandbox game |
| `Space` | Pause or resume the simulation |
| `P` | Pause the game |
| `Esc` | Close the advisors, clear the selection, or return to the inspect tool; otherwise pause or resume |
| `Tab` | Open or close the advisors |
| `M` | Mute or unmute audio |
| `Ctrl+Z` / `Cmd+Z` | Undo |

The simulation speed can also be set to pause, 1×, 2×, or 4× from the top bar.

## Getting started

You need Node.js and npm. The dev server runs on port 3000.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

On Windows, you can also double-click `start.bat` to install dependencies, build `dist/` if needed, serve the production build on `http://127.0.0.1:4173`, and open it in your browser.

| Script | Command | Purpose |
| --- | --- | --- |
| `dev` | `vite --port=3000 --host=0.0.0.0` | Start the development server |
| `build` | `vite build` | Build the production bundle into `dist/` |
| `preview` | `vite preview` | Serve the production build locally |
| `lint` | `tsc --noEmit` | Type-check the project |
| `test` | `tsx --test src/game/*.test.ts src/engine/*.test.ts` | Run the unit test suites |
| `clean` | `rm -rf dist server.js` | Remove build output |

The tests use Node's built-in test runner via `tsx` and can be run with:

```bash
npm test
```

`.env.example` lists `GEMINI_API_KEY` and `APP_URL`, but no source file reads either variable, so neither is needed to run the game.

## Project structure

```
index.html                  Page shell, title, and font loading
vite.config.ts              Vite config with React and Tailwind plugins
metadata.json               AI Studio app metadata
public/assets/aistudio/     Static images
src/
  main.tsx                  React entry point
  App.tsx                   Game loop, keyboard shortcuts, save handling, and UI wiring
  index.css                 Global styles
  assets/images/            Empire map image
  components/
    TitleScreen.tsx         Province selection, sandbox setup, save loading, and save import
    TopRibbon.tsx           Top status bar and simulation speed controls
    RightCommandBar.tsx     Build menu, overlays, and commands
    Minimap.tsx             Minimap and camera navigation
    TileInspector.tsx       Details for the selected tile or walker
    AdvisorsModal.tsx       Advisor tabs
    EmpireTradeMap.tsx      Empire trade map
    StatusModal.tsx         Pause menu with save, load, export, import, and restart
  engine/
    RomanScene.ts           Three.js scene, camera, and pointer input
    buildingMeshes.ts       Building mesh dispatch
    buildingsCivic.ts       Meshes for civic, housing, culture, and military buildings
    buildingsIndustry.ts    Meshes for farms, workshops, and storage
    archHelpers.ts          Shared architectural mesh helpers
    materials.ts            Materials and textures
    walkerMeshes.ts         Citizen and soldier meshes
    animalMeshes.ts         Animal meshes
    terrainBlending.ts      Terrain rendering
    bridgeElevation.ts      Bridge heights
    worldBoundary.ts        Map boundary rendering
  game/
    types.ts                Shared type definitions
    catalog.ts              Buildings, resources, housing tiers, scenarios, and events
    worldGen.ts             Map generation and initial game state
    simulation.ts           Simulation steps, placement, economy, walkers, events, and saves
    saveStorage.ts          Compact save format and IndexedDB storage
    undo.ts                 Undo snapshots
    audio.ts                Web Audio sound effects and ambience
    *.test.ts               Tests for the simulation and engine helpers
```

## Tech stack

- TypeScript
- React 19
- Three.js
- Vite 8
- Tailwind CSS 4
- lucide-react for icons
- Cinzel, JetBrains Mono, and Plus Jakarta Sans from Google Fonts

`package.json` also lists `@google/genai`, `express`, and `dotenv`, but the source code does not import them.
