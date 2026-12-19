import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, tileIndex } from './worldGen';
import { applyUndoSnapshot, captureUndoSnapshot, finalizeUndoSnapshot } from './undo';
import {
  allocateWorkforce,
  applyDivineInterventions,
  canPlaceBuilding,
  chooseNextRoadTile,
  dedicateTemple,
  deleteSaveSlot,
  demolishTile,
  depositToStorage,
  dispatchCampaign,
  donatePersonalFunds,
  fulfillEmperorRequest,
  getCityAlerts,
  getGovernorRankIndex,
  getHouseDowngradeRisks,
  getHouseMaxResidents,
  getNextCareerScenarioId,
  getNextHouseRequirements,
  holdFestival,
  listSaveSlots,
  loadCareerProfile,
  loadGameFromSlot,
  openTradeRoute,
  placeBuilding,
  recomputeCityFields,
  recordScenarioVictory,
  recruitCohort,
  requestImperialBailout,
  resolveDilemma,
  saveGameToSlot,
  sendGiftToCaesar,
  setCohortTarget,
  setStorageOrder,
  setTradePolicy,
  stepMaritime,
  stepSimulation,
  stepWeather,
  toggleEdict,
  triggerEarthquake,
  triggerNavalPirateRaid,
  triggerPlagueOutbreak,
  triggerRaidWave,
  tryMergePatricianEstates,
} from './simulation';
import { BUILDINGS, DILEMMA_TEMPLATES, GRID_SIZE, SANDBOX_GRID_SIZE } from './catalog';
import type { GameState, SandboxConfig, WalkerEntity } from './types';

function clearGrassPatch(state: GameState, x0: number, z0: number, w: number, h: number): void {
  for (let dz = 0; dz < h; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const x = x0 + dx;
      const z = z0 + dz;
      const t = state.tiles[tileIndex(x, z, state.gridSize)];
      if (t.buildingId) demolishTile(state, x, z);
      t.terrain = 'grass';
      t.elevation = 0.02;
    }
  }
}

test('initial provinces start completely empty on 64x64+ maps with Imperial Highway only, and Endless Sandbox uses 80x80+', () => {
  const tarraco = createInitialGameState('tarraco');
  recomputeCityFields(tarraco);
  assert.equal(tarraco.gridSize, GRID_SIZE);
  assert.equal(tarraco.gridSize, 64);
  assert.equal(tarraco.tiles.length, 64 * 64);
  assert.equal(tarraco.totalPopulation, 0, 'Campaign provinces must start empty with 0 population');
  assert.equal(tarraco.endless, false);
  assert.equal(tarraco.entryPoint.x, 0);
  assert.equal(tarraco.exitPoint.x, 63);

  // Only roads and river bridge exist on Tarraco startup — zero starter town buildings
  assert.ok(tarraco.buildings.every((b) => b.type === 'road' || b.type === 'bridge'));
  assert.ok(tarraco.buildings.some((b) => b.type === 'bridge'), 'Imperial Highway should bridge the inland river');

  // Endless Sandbox uses 80x80 default (and supports 96x96) with endless=true and empty start
  const sb = createInitialGameState('sandbox');
  assert.equal(sb.gridSize, SANDBOX_GRID_SIZE);
  assert.equal(sb.gridSize, 80);
  assert.equal(sb.tiles.length, 80 * 80);
  assert.equal(sb.endless, true);
  assert.equal(sb.totalPopulation, 0);
  assert.ok(sb.buildings.every((b) => b.type === 'road' || b.type === 'bridge'));
});

test('authentic Caesar 3 footprints (1x1 to 5x5) are enforced across catalog and multi-tile placement/demolition', () => {
  assert.equal(BUILDINGS.house.footprint, 1);
  assert.equal(BUILDINGS.prefecture.footprint, 1);
  assert.equal(BUILDINGS.engineer_post.footprint, 1);
  assert.equal(BUILDINGS.well.footprint, 1);
  assert.equal(BUILDINGS.fountain.footprint, 1);
  assert.equal(BUILDINGS.market.footprint, 2);
  assert.equal(BUILDINGS.temple.footprint, 2);
  assert.equal(BUILDINGS.bathhouse.footprint, 2);
  assert.equal(BUILDINGS.forum.footprint, 2);
  assert.equal(BUILDINGS.pottery_workshop.footprint, 2);
  assert.equal(BUILDINGS.reservoir.footprint, 3);
  assert.equal(BUILDINGS.granary.footprint, 3);
  assert.equal(BUILDINGS.warehouse.footprint, 3);
  assert.equal(BUILDINGS.wheat_farm.footprint, 3);
  assert.equal(BUILDINGS.theater.footprint, 3);
  assert.equal(BUILDINGS.hospital.footprint, 3);
  assert.equal(BUILDINGS.fort.footprint, 4);
  assert.equal(BUILDINGS.senate.footprint, 5);
  assert.equal(BUILDINGS.colosseum.footprint, 5);
  assert.equal(BUILDINGS.hippodrome.footprint, 5);

  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  clearGrassPatch(state, 20, 6, 10, 10);

  // Place 5x5 Senate at (20, 6) -> occupies 25 tiles
  const senRes = placeBuilding(state, 'senate', 20, 6);
  assert.equal(senRes.ok, true);
  assert.equal(senRes.building?.size, 5);
  assert.equal(state.tiles[tileIndex(20, 6, state.gridSize)].buildingId, senRes.building?.id);
  assert.equal(state.tiles[tileIndex(24, 10, state.gridSize)].buildingId, senRes.building?.id);

  // Demolishing corner (24,10) clears all 25 tiles
  const demo = demolishTile(state, 24, 10);
  assert.equal(demo.ok, true);
  assert.equal(state.tiles[tileIndex(20, 6, state.gridSize)].buildingId, null);
  assert.equal(state.tiles[tileIndex(24, 10, state.gridSize)].buildingId, null);
});

test('Housing Lots require road within 2 tiles, start vacant (Tier 0), and settle into Tier 1 Small Tents as immigrants arrive', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;

  const roadZ = state.entryPoint.z;
  // Far from any road (5 tiles away from roadZ) -> rejected!
  clearGrassPatch(state, 22, roadZ - 8, 4, 4);
  const farLot = canPlaceBuilding(state, 'house', 23, roadZ - 6);
  assert.equal(farLot.ok, false, 'Housing lot > 2 tiles from a road must be rejected');

  // Within 2 tiles of the Imperial Highway -> allowed!
  clearGrassPatch(state, 20, roadZ - 3, 5, 3);
  const lot1 = placeBuilding(state, 'house', 22, roadZ - 1);
  const lot2 = placeBuilding(state, 'house', 22, roadZ - 2);
  assert.equal(lot1.ok, true, 'Lot 1 tile from road should succeed');
  assert.equal(lot2.ok, true, 'Lot 2 tiles from road should succeed');
  assert.equal(lot1.building?.houseTier, 0, 'Newly zoned lot must start as Vacant Lot (houseTier 0)');
  assert.equal(lot1.building?.residents, 0, 'Newly zoned lot must start with 0 residents');

  // Step simulation so immigrants walk in from entryPoint along the Imperial Highway and settle vacant lots
  for (let i = 0; i < 650; i++) {
    stepSimulation(state, 0.1);
  }
  assert.ok(
    (lot1.building?.houseTier ?? 0) >= 1 || (lot2.building?.houseTier ?? 0) >= 1,
    'Immigrants arriving via the Imperial Highway should settle vacant lots into Small Tents',
  );
  assert.ok(state.totalPopulation > 0, 'Settled Small Tents should raise totalPopulation above 0');
});

test('Authentic Caesar 3 Employment requires road-connected labor access from populated housing', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 10000;

  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 8, 12, 7);

  // Place a populated house next to the Imperial Highway
  const house = placeBuilding(state, 'house', 22, roadZ - 1).building!;
  house.houseTier = 1;
  house.residents = 24;

  // 1. Place a Prefecture isolated with NO adjacent road -> hasLaborAccess=false, workers=0
  const isolatedPref = placeBuilding(state, 'prefecture', 28, roadZ - 6).building!;
  allocateWorkforce(state);
  assert.equal(isolatedPref.roadConnected, false);
  assert.equal(isolatedPref.hasLaborAccess, false);
  assert.equal(isolatedPref.workers, 0, 'Workplace without road access must get 0 workers');

  // 2. Place a Prefecture adjacent to a disconnected stub road (not linked to housing) -> hasLaborAccess=false, workers=0
  placeBuilding(state, 'road', 27, roadZ - 6);
  allocateWorkforce(state);
  assert.equal(isolatedPref.roadConnected, true);
  assert.equal(isolatedPref.hasLaborAccess, false, 'Disconnected road stub with no housing should have no labor access');
  assert.equal(isolatedPref.workers, 0);

  // 3. Connect that road down to the Imperial Highway -> hasLaborAccess=true and workers assigned!
  for (let z = roadZ - 5; z <= roadZ - 1; z++) {
    placeBuilding(state, 'road', 27, z);
  }
  allocateWorkforce(state);
  assert.equal(isolatedPref.hasLaborAccess, true, 'Connected road to housing must grant labor access');
  assert.ok(isolatedPref.workers > 0, 'Road-connected workplace should receive Plebeian workers');
});

test('building placement deducts denarii, enforces terrain rules, allows road upgrades, and refunds 40%', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 3, 4, 3);
  const startDenarii = state.denarii;

  // Cannot place harbor on inland grass
  assert.equal(canPlaceBuilding(state, 'harbor', 21, roadZ - 2).ok, false);

  // Place housing lot within 2 tiles of road
  const res = placeBuilding(state, 'house', 21, roadZ - 1);
  assert.equal(res.ok, true);
  const lotCost = BUILDINGS.house.cost;
  assert.equal(state.denarii, startDenarii - lotCost);
  assert.equal(state.tiles[tileIndex(21, roadZ - 1, state.gridSize)].buildingId, res.building?.id);

  // Demolish refunds 40%
  const demo = demolishTile(state, 21, roadZ - 1);
  assert.equal(demo.ok, true);
  assert.equal(demo.refund, Math.round(lotCost * 0.4));
  assert.equal(state.tiles[tileIndex(21, roadZ - 1, state.gridSize)].buildingId, null);

  // Road upgrade ergonomics: place Plaza directly over an existing Stone Via
  const existingRoad = state.buildings.find((b) => b.type === 'road')!;
  const plazaUpgrade = placeBuilding(state, 'plaza', existingRoad.x, existingRoad.z);
  assert.equal(plazaUpgrade.ok, true);
  assert.equal(plazaUpgrade.building?.type, 'plaza');
});

test('Caesar 3 roadblocks turn back patrolling service walkers while allowing carts and merchants through', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 2000;

  clearGrassPatch(state, 4, 10, 5, 3);
  placeBuilding(state, 'road', 5, 11);
  placeBuilding(state, 'road', 6, 11);
  placeBuilding(state, 'roadblock', 7, 11);

  const baseWalker: WalkerEntity = {
    id: 'test_w',
    role: 'prefect',
    x: 6,
    z: 11,
    targetX: 6,
    targetZ: 11,
    prevX: 5,
    prevZ: 11,
    homeBuildingId: null,
    speed: 1.7,
    stepsRemaining: 10,
    hp: 40,
    maxHp: 40,
    attack: 0,
    attackCooldown: 0,
    state: 'roaming',
  };

  assert.deepEqual(chooseNextRoadTile(state, { ...baseWalker, role: 'prefect' }), { x: 5, z: 11 });
  assert.deepEqual(chooseNextRoadTile(state, { ...baseWalker, role: 'cart_pusher' }), { x: 7, z: 11 });
  assert.deepEqual(chooseNextRoadTile(state, { ...baseWalker, role: 'merchant' }), { x: 7, z: 11 });
});

test('Stone Wells enable Tier 2 Domus, Reservoir/Aqueduct powers Fountains, and houses devolve on crime/water loss', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 6000;

  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 4, 6, 4);

  const house = placeBuilding(state, 'house', 21, roadZ - 1).building!;
  house.houseTier = 1;
  house.residents = 8;
  placeBuilding(state, 'well', 22, roadZ - 1);
  recomputeCityFields(state);

  const hTile = state.tiles[tileIndex(21, roadZ - 1, state.gridSize)];
  assert.ok(hTile.waterCoverage > 15 && hTile.waterCoverage < 55, 'Well gives basic groundwater');

  house.foodStock = 40;
  house.foodTypes = ['bread'];
  house.happiness = 75;
  stepSimulation(state, 0.05);
  assert.equal(house.houseTier, 2, 'Well + Food should evolve Small Tent into Tier 2 Domus');

  // Verify Tier 6 Imperial Palace checklist on a Tier 5 house
  house.houseTier = 5;
  const tier6Reqs = getNextHouseRequirements(state, house);
  assert.equal(tier6Reqs.nextTierName, 'Imperial Palace');
  assert.ok(tier6Reqs.checks.some((c) => c.label === 'Doctor'));
  assert.ok(tier6Reqs.checks.some((c) => c.label === 'Academy'));
  assert.ok(tier6Reqs.checks.some((c) => c.label === 'Fountain Water' && !c.met));

  // Verify downgrade hysteresis: brief spike does NOT immediately devolve, sustained crisis past 16s DOES devolve
  house.crimeRisk = 80;
  const risks = getHouseDowngradeRisks(state, house);
  assert.ok(risks.some((r) => r.includes('crime')));
  stepSimulation(state, 0.05);
  assert.equal(house.houseTier, 5, 'Brief crisis tick must respect downgrade grace period');
  for (let i = 0; i < 340; i++) {
    house.crimeRisk = 85;
    stepSimulation(state, 0.05);
  }
  assert.equal(house.houseTier, 4, 'House with sustained severe crime/missing water should downgrade after grace period');
});

test('Senate Edicts, Governor Personal Gifts/Donations, and Temple rededication work correctly', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;
  clearGrassPatch(state, 20, 10, 4, 4);

  assert.equal(toggleEdict(state, 'grain_dole').ok, true);
  assert.equal(toggleEdict(state, 'free_port').ok, true);
  assert.equal(toggleEdict(state, 'vigiles_charter').ok, false);
  assert.equal(toggleEdict(state, 'free_port').ok, true);
  assert.equal(toggleEdict(state, 'vigiles_charter').ok, true);
  assert.deepEqual(state.activeEdicts, ['grain_dole', 'vigiles_charter']);

  state.personalDenarii = 300;
  const favorBefore = state.ratings.favor;
  assert.equal(sendGiftToCaesar(state, 'modest').ok, true);
  assert.equal(state.ratings.favor, favorBefore + 7);

  const treasuryBefore = state.denarii;
  assert.equal(donatePersonalFunds(state, 50).ok, true);
  assert.equal(state.denarii, treasuryBefore + 50);

  const temple = placeBuilding(state, 'temple', 20, 10).building!;
  recomputeCityFields(state);
  assert.equal(dedicateTemple(state, temple.id, 'mars'), true);
  assert.equal(state.gods.mars.temples, 1);
  assert.equal(state.gods.jupiter.temples, 0);
});

test('simulation spawns road walkers when staffed, produces goods, and settles exports', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 18, roadZ - 4, 10, 4);

  // Build small district on Imperial Highway
  const house = placeBuilding(state, 'house', 20, roadZ - 1).building!;
  house.houseTier = 2;
  house.residents = 24;
  placeBuilding(state, 'prefecture', 21, roadZ - 1);
  placeBuilding(state, 'engineer_post', 22, roadZ - 1);
  // Also open land trade with Massilia and check land export over the Imperial Highway
  recomputeCityFields(state);
  allocateWorkforce(state);

  assert.equal(openTradeRoute(state, 'carthago').ok, true);
  setTradePolicy(state, 'pottery', 'export', 2);
  state.stockpile.pottery = 20;

  const massilia = state.tradeCities.find((c) => c.id === 'massilia')!;
  massilia.nextCaravanTimer = 0.2;

  const denariiBeforeTrade = state.denarii;
  for (let i = 0; i < 120; i++) {
    stepSimulation(state, 0.05);
  }

  assert.ok(state.walkers.length > 0, 'Staffed service buildings should spawn road walkers');
  assert.ok(state.walkers.every((w) => typeof w.thought === 'string' && w.thought.length > 0));
  assert.ok(state.stockpile.pottery < 20, 'Export policy should sell surplus pottery to Massilia over land route');
  assert.ok(state.denarii > denariiBeforeTrade - 50, 'Export should earn trade revenue');
});

test('military recruitment, foreign campaign resolution, and watchtower ballista bolts work end-to-end', () => {
  const state = createInitialGameState('lutetia');
  state.screen = 'playing';
  state.stockpile.weapons = 30;
  state.denarii = 12000;

  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 8, 12, 8);
  const fort = placeBuilding(state, 'fort', 20, roadZ - 5).building!;
  const tower = placeBuilding(state, 'watchtower', 26, roadZ - 1).building!;
  const h = placeBuilding(state, 'house', 25, roadZ - 1).building!;
  h.houseTier = 2;
  h.residents = 24;
  allocateWorkforce(state);

  // Fort automatically garrisons 1 cohort on construction; recruit a 2nd Equites cohort
  assert.equal(state.cohorts.length, 1);
  assert.equal(recruitCohort(state, fort.id, 'equites').ok, true);
  assert.equal(state.cohorts.length, 2);

  const camp = state.campaigns[0];
  const disp = dispatchCampaign(
    state,
    camp.id,
    state.cohorts.map((c) => c.id),
    'flank',
  );
  assert.equal(disp.ok, true);
  assert.equal(camp.status, 'active');

  for (let i = 0; i < 800; i++) {
    stepSimulation(state, 0.05);
  }
  assert.equal(camp.status, 'conquered');
  assert.equal(state.cohorts[0].status, 'garrison');

  triggerRaidWave(state);
  const raider = state.walkers.find((w) => w.role === 'raider')!;
  assert.ok(raider);
  tower.workers = 6;
  tower.hasLaborAccess = true;
  tower.walkerCooldown = 0;
  raider.x = tower.x;
  raider.z = tower.z - 2;
  stepSimulation(state, 0.05);
  assert.ok(state.combatProjectiles.length > 0, 'Watchtower should fire a visible ballista bolt at nearby raider');
});

test('emperor request fulfillment and god festivals update favor, mood, and spawn festival parade dancers', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.stockpile.wheat = 40;
  const req = state.emperorRequests[0];
  const favorBefore = state.ratings.favor;

  assert.equal(fulfillEmperorRequest(state, req.id).ok, true);
  assert.equal(req.fulfilled, true);
  assert.equal(state.ratings.favor, favorBefore + req.rewardFavor);

  const ceresMoodBefore = state.gods.ceres.mood;
  assert.equal(holdFestival(state, 'ceres').ok, true);
  assert.ok(state.gods.ceres.mood > ceresMoodBefore);
  assert.ok(state.walkers.some((w) => w.role === 'festival_dancer'));
});

test('Stone Bridges require water, Fishing Wharves require coastal/riverbank land, and food variety gates upper-tier houses', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 6000;
  const roadZ = state.entryPoint.z;

  const grassTile = state.tiles.find((t) => t.terrain === 'grass' && !t.buildingId)!;
  assert.equal(canPlaceBuilding(state, 'bridge', grassTile.x, grassTile.z).ok, false);

  const waterTile = state.tiles.find((t) => t.terrain === 'water' && !t.buildingId)!;
  assert.ok(waterTile);
  assert.equal(placeBuilding(state, 'bridge', waterTile.x, waterTile.z).ok, true);

  // Fishing Wharf rejected on deep inland tile
  clearGrassPatch(state, 28, 12, 4, 4);
  assert.equal(canPlaceBuilding(state, 'fishing_wharf', 29, 13).ok, false);

  clearGrassPatch(state, 22, roadZ - 2, 3, 2);
  const house = placeBuilding(state, 'house', 22, roadZ - 1).building!;
  house.houseTier = 3;
  house.foodStock = 40;
  house.foodTypes = ['bread'];
  const tier4ReqsSingle = getNextHouseRequirements(state, house);
  assert.ok(tier4ReqsSingle.checks.some((c) => c.label.includes('Food Types') && !c.met));
  house.foodTypes = ['bread', 'fruit'];
  const tier4ReqsMulti = getNextHouseRequirements(state, house);
  assert.ok(tier4ReqsMulti.checks.some((c) => c.label.includes('Food Types') && c.met));
});

test('Per-warehouse storage orders route deposits and periodic transfers between Empty and Get yards', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;

  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 18, roadZ - 5, 10, 5);
  const h = placeBuilding(state, 'house', 18, roadZ - 1).building!;
  h.houseTier = 2;
  h.residents = 30;
  const wh1 = placeBuilding(state, 'warehouse', 20, roadZ - 3).building!;
  const wh2 = placeBuilding(state, 'warehouse', 24, roadZ - 3).building!;
  allocateWorkforce(state);

  assert.equal(setStorageOrder(state, wh1.id, 'pottery', 'refuse'), true);
  assert.equal(setStorageOrder(state, wh2.id, 'pottery', 'get'), true);
  depositToStorage(state, 'pottery', 5);
  assert.equal(wh1.localInventory?.pottery ?? 0, 0);
  assert.equal(wh2.localInventory?.pottery ?? 0, 5);

  wh1.workers = 6;
  wh2.workers = 6;
  wh2.localInventory ??= {};
  wh2.localInventory.olive_oil = 8;
  wh1.localInventory ??= {};
  wh1.localInventory.olive_oil = 0;
  setStorageOrder(state, wh2.id, 'olive_oil', 'empty');
  setStorageOrder(state, wh1.id, 'olive_oil', 'get');
  for (let i = 0; i < 120; i++) {
    stepSimulation(state, 0.05);
  }
  assert.ok((wh1.localInventory.olive_oil ?? 0) > 0);
});

test('Cohort tactical positioning, siege rams on wave 2+, Imperial Bailout, Dilemmas, and City Alerts work properly', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;
  state.stockpile.weapons = 20;
  clearGrassPatch(state, 20, 10, 6, 6);
  const fort = placeBuilding(state, 'fort', 20, 10).building!;
  recruitCohort(state, fort.id, 'hastati');

  const cohort = state.cohorts[0];
  assert.equal(setCohortTarget(state, cohort.id, 14, 14), true);
  assert.deepEqual(cohort.targetPos, { x: 14, z: 14 });

  state.raidWaveNumber = 1;
  triggerRaidWave(state);
  assert.ok(state.walkers.some((w) => w.role === 'siege_ram'));

  const alerts = getCityAlerts(state);
  assert.ok(alerts.some((a) => a.severity === 'critical' && a.label.includes('Siege Ram')));

  state.denarii = 800;
  assert.equal(requestImperialBailout(state).ok, false);
  state.denarii = 200;
  const favorBefore = state.ratings.favor;
  assert.equal(requestImperialBailout(state).ok, true);
  assert.equal(state.denarii, 1400);
  assert.equal(state.ratings.favor, favorBefore - 15);
  assert.equal(requestImperialBailout(state).ok, false);

  state.activeDilemma = { id: 'test_dil_1', ...DILEMMA_TEMPLATES[1] };
  const favorPreDilemma = state.ratings.favor;
  assert.equal(resolveDilemma(state, 'uphold_law').ok, true);
  assert.equal(state.activeDilemma, null);
  assert.equal(state.ratings.favor, favorPreDilemma + 6);
});

test('Timber & Furniture supply chain requires forest terrain and gates Tier 4+ housing', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 8000;
  const roadZ = state.entryPoint.z;

  clearGrassPatch(state, 20, roadZ - 4, 8, 4);
  assert.equal(canPlaceBuilding(state, 'timber_yard', 20, roadZ - 3).ok, false);

  // Paint a 2x2 forest patch for the 2x2 Timber Yard
  for (let dz = 0; dz < 2; dz++) {
    for (let dx = 0; dx < 2; dx++) {
      state.tiles[tileIndex(20 + dx, roadZ - 4 + dz, state.gridSize)].terrain = 'forest';
    }
  }
  assert.equal(placeBuilding(state, 'timber_yard', 20, roadZ - 4).ok, true);
  assert.equal(placeBuilding(state, 'furniture_workshop', 23, roadZ - 3).ok, true);

  const house = placeBuilding(state, 'house', 26, roadZ - 1).building!;
  house.houseTier = 3;
  house.furnitureStock = 0;
  assert.ok(getNextHouseRequirements(state, house).checks.some((c) => c.label === 'Furniture' && !c.met));
  house.furnitureStock = 35;
  assert.ok(getNextHouseRequirements(state, house).checks.some((c) => c.label === 'Furniture' && c.met));
});

test('Unique Governor Villa, Triumphal Arch unlocking, and 2x2 Patrician Estate merging work cleanly', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 6, 12, 6);

  assert.equal(typeof getGovernorRankIndex(state), 'number');
  assert.equal(placeBuilding(state, 'governor_villa', 20, roadZ - 4).ok, true);
  assert.equal(canPlaceBuilding(state, 'governor_villa', 25, roadZ - 4).ok, false);

  assert.equal(state.triumphalArchesEarned, 0);
  assert.equal(canPlaceBuilding(state, 'triumphal_arch', 28, roadZ - 4).ok, false);
  state.triumphalArchesEarned = 1;
  assert.equal(placeBuilding(state, 'triumphal_arch', 28, roadZ - 4).ok, true);
  assert.equal(canPlaceBuilding(state, 'triumphal_arch', 28, roadZ - 2).ok, false);

  // Build 2x2 block of Tier 4 houses within 2 tiles of the road -> merges into 2x2 Patrician Estate
  const houses = [
    placeBuilding(state, 'house', 24, roadZ - 2).building!,
    placeBuilding(state, 'house', 25, roadZ - 2).building!,
    placeBuilding(state, 'house', 24, roadZ - 1).building!,
    placeBuilding(state, 'house', 25, roadZ - 1).building!,
  ];
  for (const h of houses) {
    h.houseTier = 4;
    h.residents = 10;
    h.foodStock = 40;
    h.foodTypes = ['bread', 'fruit'];
    h.potteryStock = 40;
    h.furnitureStock = 40;
  }
  assert.equal(tryMergePatricianEstates(state), true);
  const estate = state.buildings.find((b) => b.type === 'house' && b.x === 24 && b.z === roadZ - 2)!;
  assert.equal(estate.size, 2);
  assert.equal(state.tiles[tileIndex(25, roadZ - 1, state.gridSize)].buildingId, estate.id);
  assert.equal(getHouseMaxResidents(estate), 4 * getHouseMaxResidents({ ...estate, size: 1 }));
});

test('Biomes, Population Demographics, Maritime ships, Disasters, and Multi-slot Saves work on 48x48/64x64', () => {
  const tarraco = createInitialGameState('tarraco');
  const lutetia = createInitialGameState('lutetia');
  const alex = createInitialGameState('alexandria_nova');
  assert.equal(tarraco.biome, 'mediterranean');
  assert.equal(lutetia.biome, 'northern');
  assert.equal(alex.biome, 'arid');

  tarraco.screen = 'playing';
  const roadZ = tarraco.entryPoint.z;
  clearGrassPatch(tarraco, 20, roadZ - 2, 4, 2);
  const h = placeBuilding(tarraco, 'house', 21, roadZ - 1).building!;
  h.houseTier = 2;
  h.residents = 20;

  stepSimulation(tarraco, 0.05);
  assert.equal(
    tarraco.demographics.youthCount + tarraco.demographics.workerCount + tarraco.demographics.elderCount,
    tarraco.totalPopulation,
  );
  assert.equal(tarraco.totalWorkforce, tarraco.demographics.workerCount);

  // Maritime ship check after placing a fishing wharf on a riverbank
  const bank = tarraco.tiles.find((t) => {
    if (t.terrain === 'water' || t.buildingId) return false;
    return canPlaceBuilding(tarraco, 'fishing_wharf', t.x, t.z).ok;
  });
  if (bank) {
    const fw = placeBuilding(tarraco, 'fishing_wharf', bank.x, bank.z).building!;
    fw.workers = 6;
    for (let i = 0; i < 40; i++) stepMaritime(tarraco, 0.2);
    assert.ok(tarraco.maritime.length > 0, 'Staffed Fishing Wharf should launch maritime fishing boat');
  }

  triggerEarthquake(tarraco);
  assert.ok(tarraco.earthquakeShake > 0.5);
  assert.equal(tarraco.activeDisaster?.type, 'earthquake');

  tarraco.diseaseRisk = 80;
  triggerPlagueOutbreak(tarraco);
  const infectedHouse = tarraco.buildings.find((b) => b.type === 'house' && (b.plagueSeverity ?? 0) > 0);
  assert.ok(infectedHouse);
  assert.equal(tarraco.tiles[tileIndex(infectedHouse.x, infectedHouse.z, tarraco.gridSize)].plagueInfected, true);

  // Multi-slot Save/Load
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  try {
    tarraco.denarii = 7777;
    assert.equal(saveGameToSlot(tarraco, 'slot_1', 'Golden Tarraco'), true);
    const s1 = listSaveSlots().find((s) => s.slotId === 'slot_1');
    assert.ok(s1 && s1.label === 'Golden Tarraco' && s1.denarii === 7777);
    const loaded = loadGameFromSlot('slot_1');
    assert.ok(loaded && loaded.denarii === 7777 && loaded.gridSize === GRID_SIZE);
    assert.equal(deleteSaveSlot('slot_1'), true);
    assert.equal(loadGameFromSlot('slot_1'), null);
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});

test('1x1 Prefecture spawns armed prefects that curb crime, extinguish fires, and engage enemy raiders in limited melee combat', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 6000;
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 3, 5, 3);

  assert.equal(BUILDINGS.prefecture.footprint, 1);
  const prefB = placeBuilding(state, 'prefecture', 21, roadZ - 1).building!;
  const house = placeBuilding(state, 'house', 22, roadZ - 1).building!;
  house.houseTier = 1;
  house.residents = 8;
  house.onFire = true;
  house.fireRisk = 90;
  house.crimeRisk = 75;

  const prefect: WalkerEntity = {
    id: 'test_pref_1',
    role: 'prefect',
    x: house.x,
    z: house.z,
    targetX: house.x,
    targetZ: house.z,
    prevX: house.x,
    prevZ: house.z,
    homeBuildingId: prefB.id,
    speed: 1.75,
    stepsRemaining: 20,
    hp: 45,
    maxHp: 45,
    attack: 8,
    attackCooldown: 0,
    state: 'roaming',
  };
  state.walkers.push(prefect);

  stepSimulation(state, 0.2);
  assert.equal(house.onFire, false, 'Prefect should extinguish nearby fire');
  assert.ok(house.crimeRisk < 75, 'Prefect should suppress local crime');

  const raider: WalkerEntity = {
    id: 'test_raider_1',
    role: 'raider',
    x: prefect.x + 0.5,
    z: prefect.z,
    targetX: prefect.x,
    targetZ: prefect.z,
    prevX: prefect.x + 1,
    prevZ: prefect.z,
    homeBuildingId: null,
    speed: 1.5,
    stepsRemaining: 100,
    hp: 80,
    maxHp: 80,
    attack: 12,
    attackCooldown: 0,
    state: 'fighting',
  };
  state.walkers.push(raider);

  for (let i = 0; i < 15; i++) {
    stepSimulation(state, 0.15);
  }
  assert.ok(raider.hp < 80, 'Prefect should deal limited melee combat damage to nearby raiders');
  assert.ok(prefect.hp < 45, 'Enemy raiders should strike back against defending Prefects');
});

test('Active fires spread to adjacent buildings and burned structures collapse into clearable smoldering ruins', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 6000;
  state.weather = 'clear';

  clearGrassPatch(state, 20, 10, 6, 4);
  const b1 = placeBuilding(state, 'prefecture', 20, 10).building!;
  const b2 = placeBuilding(state, 'engineer_post', 21, 10).building!;
  b1.onFire = true;
  b1.hp = 5;
  b2.fireRisk = 0;

  for (let i = 0; i < 30; i++) {
    stepSimulation(state, 0.1);
  }

  assert.ok(b2.fireRisk > 5, 'Burning building should raise fireRisk of adjacent building');
  const ruins = state.buildings.find((b) => b.type === 'ruins' && b.x === 20 && b.z === 10);
  assert.ok(ruins, 'Burned-down structure should convert into smoldering ruins');
  assert.equal(demolishTile(state, 20, 10).ok, true);
  assert.equal(state.tiles[tileIndex(20, 10, state.gridSize)].buildingId, null);
});

test('Classic Caesar 3 Actor Colony, Lion House, 5x5 Colosseum, repeatable 2x2 Forum, and Non-Working Patrician Elite work', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;
  const roadZ = state.entryPoint.z;

  clearGrassPatch(state, 18, roadZ - 12, 16, 12);

  assert.equal(placeBuilding(state, 'forum', 18, roadZ - 2).ok, true);
  assert.equal(placeBuilding(state, 'forum', 20, roadZ - 2).ok, true);
  assert.equal(placeBuilding(state, 'senate', 18, roadZ - 8).ok, true);
  assert.equal(canPlaceBuilding(state, 'senate', 24, roadZ - 8).ok, false, 'Only 1 Senate allowed');

  assert.equal(placeBuilding(state, 'actor_colony', 22, roadZ - 2).ok, true);
  assert.equal(placeBuilding(state, 'lion_house', 24, roadZ - 2).ok, true);
  const colRes = placeBuilding(state, 'colosseum', 26, roadZ - 6);
  assert.equal(colRes.ok, true);
  assert.equal(colRes.building?.size, 5);

  const h1 = placeBuilding(state, 'house', 26, roadZ - 1).building!;
  h1.houseTier = 2;
  h1.residents = 20;
  const h2 = placeBuilding(state, 'house', 27, roadZ - 1).building!;
  h2.houseTier = 5;
  h2.residents = 30;
  allocateWorkforce(state);
  assert.equal(state.demographics.patricianCount, 30, 'Tier 5+ residents should be tracked as Patricians');
  assert.ok(state.totalWorkforce < 20, 'Patrician residents should not contribute manual Plebeian labor');
});

test('Frontier Native Villages spawn on frontier maps, Mission Post builds Harmony, and demolishing huts provokes raiders', () => {
  const state = createInitialGameState('lutetia');
  state.screen = 'playing';
  state.denarii = 6000;

  const huts = state.buildings.filter((b) => b.type === 'native_hut');
  assert.ok(huts.length >= 2, 'Lutetia Frontier should spawn a distant Native Village');

  clearGrassPatch(state, 20, 12, 4, 4);
  const mpRes = placeBuilding(state, 'mission_post', 20, 12);
  assert.equal(mpRes.ok, true);

  const harmonyBefore = state.nativeHarmony;
  const hut0 = huts[0];
  state.walkers.push({
    id: 'test_missionary',
    role: 'missionary',
    x: hut0.x,
    z: hut0.z,
    targetX: hut0.x,
    targetZ: hut0.z,
    prevX: hut0.x,
    prevZ: hut0.z,
    homeBuildingId: mpRes.building!.id,
    speed: 1.5,
    stepsRemaining: 20,
    hp: 35,
    maxHp: 35,
    attack: 0,
    attackCooldown: 0,
    state: 'roaming',
  });
  stepSimulation(state, 0.2);
  assert.ok(state.nativeHarmony > harmonyBefore);

  const raidersBefore = state.walkers.filter((w) => w.role === 'raider').length;
  const harmonyPreDemo = state.nativeHarmony;
  assert.equal(demolishTile(state, hut0.x, hut0.z).ok, true);
  assert.ok(state.nativeHarmony < harmonyPreDemo);
  assert.ok(state.walkers.filter((w) => w.role === 'raider').length >= raidersBefore + 2);
});

test('Naval Pirate Raids, 3D Weather transitions, Endless Sandbox (no victory/defeat cutoff), and Career Profile work', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 6000;
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 20, roadZ - 3, 6, 3);
  const h = placeBuilding(state, 'house', 20, roadZ - 1).building!;
  h.houseTier = 2;
  h.residents = 24;
  const tower = placeBuilding(state, 'watchtower', 22, roadZ - 1).building!;
  const wharfSpot = state.tiles.find((t) => canPlaceBuilding(state, 'fishing_wharf', t.x, t.z).ok);
  assert.ok(wharfSpot, 'Expected a coastal or riverbank tile for Fishing Wharf');
  placeBuilding(state, 'fishing_wharf', wharfSpot.x, wharfSpot.z);
  allocateWorkforce(state);

  triggerNavalPirateRaid(state);
  const pirate = state.maritime.find((s) => s.kind === 'pirate_galley');
  assert.ok(pirate && (pirate.hp ?? 0) > 0);
  tower.walkerCooldown = 0;
  pirate.x = tower.x;
  pirate.z = tower.z + 2;
  const hpBefore = pirate.hp!;
  stepSimulation(state, 0.2);
  assert.ok((pirate.hp ?? 0) < hpBefore);

  const north = createInitialGameState('lutetia');
  north.season = 'Winter';
  north.weatherTimer = 0.01;
  stepWeather(north, 0.1);
  assert.ok(['snow', 'rain', 'clear'].includes(north.weather));

  const arid = createInitialGameState('alexandria_nova');
  arid.season = 'Summer';
  arid.weatherTimer = 0.01;
  stepWeather(arid, 0.1);
  assert.ok(['sandstorm', 'clear'].includes(arid.weather));

  // Custom Endless Sandbox 64x64 never triggers defeat even with high debt
  const cfg: SandboxConfig = {
    biome: 'arid',
    seed: 9123,
    startingDenarii: 12000,
    threatLevel: 'peaceful',
    disasters: 'off',
  };
  const sb = createInitialGameState('sandbox', cfg);
  sb.screen = 'playing';
  assert.equal(sb.gridSize, SANDBOX_GRID_SIZE);
  assert.equal(sb.endless, true);
  assert.equal(sb.biome, 'arid');
  assert.equal(sb.denarii, 12000);
  sb.monthsInDebt = 99;
  sb.denarii = -5000;
  stepSimulation(sb, 0.1);
  assert.equal(sb.screen, 'playing', 'Endless sandbox must never end in defeat');

  assert.equal(getNextCareerScenarioId('tarraco'), 'lutetia');
  assert.equal(getNextCareerScenarioId('lutetia'), 'alexandria_nova');
  assert.equal(getNextCareerScenarioId('alexandria_nova'), null);

  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  try {
    state.personalDenarii = 850;
    const prof = recordScenarioVictory(state);
    assert.ok(prof.completedScenarios.includes('tarraco'));
    assert.equal(prof.triumphs, 1);
    const reloaded = loadCareerProfile();
    assert.ok(reloaded.completedScenarios.includes('tarraco'));
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});

test('River-fed Reservoirs, Aqueduct-over-Road arches, and dry vs. watered Fountains & Bathhouses work authentically', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;

  // Build a controlled water strip along x = 14 (z = 8..17) and clear grass to the east (x = 15..33)
  clearGrassPatch(state, 14, 8, 20, 10);
  for (let z = 8; z < 18; z++) {
    state.tiles[tileIndex(14, z, state.gridSize)].terrain = 'water';
  }

  // Place source Reservoir adjacent to river at (15, 10) [3x3 -> x=15..17, z=10..12]
  const srcRes = placeBuilding(state, 'reservoir', 15, 10).building!;
  // Place inland Reservoir at (26, 10) [3x3 -> x=26..28, z=10..12], >10 tiles east of source Reservoir
  const inlandRes = placeBuilding(state, 'reservoir', 26, 10).building!;
  // Place a fountain next to inland reservoir at (30, 11) and bathhouse at (30, 13)
  const fountain = placeBuilding(state, 'fountain', 30, 11).building!;
  const bath = placeBuilding(state, 'bathhouse', 30, 13).building!;
  // Place a road running north-south at x=21
  placeBuilding(state, 'road', 21, 10);
  placeBuilding(state, 'road', 21, 11);
  placeBuilding(state, 'road', 21, 12);

  recomputeCityFields(state);
  assert.equal(srcRes.watered, true, 'River-adjacent Reservoir must fill automatically');
  assert.equal(inlandRes.watered, false, 'Disconnected inland Reservoir must stay dry');
  assert.equal(fountain.watered, false, 'Fountain near dry Reservoir must stay dry');
  assert.equal(bath.watered, false, 'Bathhouse near dry Reservoir must stay dry');

  // Connect reservoirs with Aqueducts along z=11, crossing the road at (21, 11) as an elevated arch!
  for (let ax = 18; ax <= 25; ax++) {
    assert.equal(placeBuilding(state, 'aqueduct', ax, 11).ok, true, `Aqueduct at (${ax},11) should place`);
  }

  const archTile = state.tiles[tileIndex(21, 11, state.gridSize)];
  assert.equal(archTile.hasAqueduct, true, 'Road tile crossed by Aqueduct must set hasAqueduct=true');
  assert.ok(archTile.buildingId, 'Road underneath Aqueduct arch must remain intact');

  fountain.workers = 4;
  recomputeCityFields(state);
  assert.equal(inlandRes.watered, true, 'Aqueduct crossing road must deliver water to inland Reservoir');
  assert.equal(fountain.watered, true, 'Fountain within 10 tiles of watered Reservoir must become watered');
  assert.equal(bath.watered, true, 'Bathhouse within 10 tiles of watered Reservoir must become watered');
  assert.ok(
    state.tiles[tileIndex(31, 11, state.gridSize)].waterCoverage >= 60,
    'Watered Fountain must deliver pressurized water coverage',
  );

  // Demolishing the road+aqueduct tile removes the Aqueduct arch first, preserving the Road
  const demoArch = demolishTile(state, 21, 11);
  assert.equal(demoArch.ok, true);
  assert.equal(archTile.hasAqueduct, false, 'First demolish on aqueduct-over-road removes the aqueduct arch');
  assert.ok(archTile.buildingId, 'Road remains intact after removing aqueduct arch');
});

test('Farms enforce fertile terrain, entertainment venues require staffed feeders, and walker serviceTimers update tiles', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 18, roadZ - 10, 16, 10);

  // Wheat Farm rejected on plain grass, succeeds on fertile terrain
  assert.equal(canPlaceBuilding(state, 'wheat_farm', 18, roadZ - 4).ok, false, 'Farm must be rejected on grass');
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      state.tiles[tileIndex(18 + dx, roadZ - 4 + dz, state.gridSize)].terrain = 'fertile';
    }
  }
  assert.equal(placeBuilding(state, 'wheat_farm', 18, roadZ - 4).ok, true, 'Farm must succeed on fertile terrain');

  // Entertainment venue feeder readiness (Theater requires staffed Actor Colony)
  const h = placeBuilding(state, 'house', 22, roadZ - 1).building!;
  h.houseTier = 2;
  h.residents = 80;
  const theater = placeBuilding(state, 'theater', 23, roadZ - 3).building!;
  allocateWorkforce(state);
  recomputeCityFields(state);
  assert.equal(theater.feederReady, false, 'Theater without Actor Colony must have feederReady=false');

  const colonyRes = placeBuilding(state, 'actor_colony', 26, roadZ - 1);
  assert.equal(colonyRes.ok, true, 'Actor Colony should place beside road');
  allocateWorkforce(state);
  recomputeCityFields(state);
  assert.equal(theater.feederReady, true, 'Theater with staffed Actor Colony must have feederReady=true');

  // Patrolling priest refreshes serviceTimers.religion on nearby house tile
  const houseTile = state.tiles[tileIndex(h.x, h.z, state.gridSize)];
  houseTile.serviceTimers = undefined;
  state.walkers.push({
    id: 'test_priest',
    role: 'priest',
    x: h.x,
    z: roadZ,
    targetX: h.x,
    targetZ: roadZ,
    prevX: h.x - 1,
    prevZ: roadZ,
    homeBuildingId: null,
    speed: 1.5,
    stepsRemaining: 20,
    hp: 30,
    maxHp: 30,
    attack: 0,
    attackCooldown: 0,
    state: 'roaming',
  });
  stepSimulation(state, 0.1);
  const updatedHouseTile = state.tiles[tileIndex(h.x, h.z, state.gridSize)];
  assert.ok((updatedHouseTile.serviceTimers?.religion ?? 0) > 0, 'Patrolling priest should refresh tile.serviceTimers.religion');
  assert.equal(updatedHouseTile.religionCoverage, true);
});

test('Multi-tile buildings spread perimeter fire & collapse into full-footprint ruins, 2x2 estates aggregate coverage, and 5 gods enact blessings/wrath', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;
  state.weather = 'clear';
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 18, roadZ - 8, 14, 8);

  // Multi-tile 3x3 Warehouse burning spreads fire to neighbor at x=21 (right edge of 18..20) and collapses into 9 ruin tiles
  const wh = placeBuilding(state, 'warehouse', 18, roadZ - 4).building!;
  const adj = placeBuilding(state, 'engineer_post', 21, roadZ - 3).building!;
  wh.onFire = true;
  wh.hp = 4;
  adj.fireRisk = 0;

  for (let i = 0; i < 30; i++) {
    stepSimulation(state, 0.1);
  }
  assert.ok(adj.fireRisk > 5, 'Burning 3x3 Warehouse should spread fire across its outer perimeter');
  const cornerRuin = state.buildings.find((b) => b.type === 'ruins' && b.x === 20 && b.z === roadZ - 2);
  assert.ok(cornerRuin, 'Burned 3x3 building should create full-footprint ruins on all 9 tiles');

  // 2x2 Patrician Estate aggregates water/coverage from any of its 4 tiles
  const estate = placeBuilding(state, 'house', 24, roadZ - 2).building!;
  estate.size = 2;
  estate.houseTier = 5;
  for (let dz = 0; dz < 2; dz++) {
    for (let dx = 0; dx < 2; dx++) {
      state.tiles[tileIndex(24 + dx, roadZ - 2 + dz, state.gridSize)].buildingId = estate.id;
    }
  }
  // Only the bottom-right corner tile (25, roadZ - 1) has high water coverage & academy education
  state.tiles[tileIndex(24, roadZ - 2, state.gridSize)].waterCoverage = 0;
  state.tiles[tileIndex(25, roadZ - 1, state.gridSize)].waterCoverage = 80;
  state.tiles[tileIndex(25, roadZ - 1, state.gridSize)].educationCoverage = true;
  const reqs = getNextHouseRequirements(state, estate);
  assert.ok(
    reqs.checks.some((c) => c.label === 'Fountain Water' && c.met),
    '2x2 estate must aggregate Fountain Water across all 4 footprint tiles',
  );
  assert.ok(
    reqs.checks.some((c) => c.label === 'Academy' && c.met),
    '2x2 estate must aggregate Academy coverage across all 4 footprint tiles',
  );

  // Active 5-god Blessings (mood >= 82) & Wrath (mood <= 20)
  state.gods.mercury.mood = 90;
  const denBefore = state.denarii;
  applyDivineInterventions(state, true);
  assert.ok(state.denarii > denBefore, 'Mercury blessing (>=82) should grant bonus denarii');

  state.gods.mercury.mood = 55;
  state.gods.venus.mood = 15;
  const houseTest = placeBuilding(state, 'house', 28, roadZ - 1).building!;
  houseTest.houseTier = 2;
  houseTest.happiness = 75;
  applyDivineInterventions(state, true);
  assert.ok(houseTest.happiness < 75, 'Venus wrath (<=20) should lower residential happiness');
});

test('Elevated hill plateaus with cliffs & natural stairs, strict farmland farms, river pottery shops, rock-adjacent iron mines, and roaming wildlife', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;

  // 1. Elevated hill plateaus enclosed by cliffs with natural stone ramp entrance
  const cliffTiles = state.tiles.filter((t) => t.terrain === 'cliff');
  const rampTiles = state.tiles.filter((t) => t.terrain === 'ramp');
  const hilltopTiles = state.tiles.filter((t) => t.terrain === 'grass' && t.elevation >= 1.0);
  assert.ok(cliffTiles.length >= 20, 'Map must generate steep cliff escarpments enclosing hill plateaus');
  assert.ok(rampTiles.length >= 4, 'Hill plateaus must have naturally generated stone stairs/ramps');
  assert.ok(hilltopTiles.length >= 20, 'Hill plateaus must provide flat elevated buildable hilltop area');

  // Cliffs reject buildings; ramps accept roads but reject non-road buildings
  const sampleCliff = cliffTiles[0];
  const sampleRamp = rampTiles[0];
  assert.equal(canPlaceBuilding(state, 'road', sampleCliff.x, sampleCliff.z).ok, false, 'Roads cannot be built on cliffs');
  assert.equal(canPlaceBuilding(state, 'road', sampleRamp.x, sampleRamp.z).ok, true, 'Roads can climb natural stone stairs');
  assert.equal(canPlaceBuilding(state, 'well', sampleRamp.x, sampleRamp.z).ok, false, 'Non-road buildings cannot block natural stairs');

  // 2. Farms require EVERY tile in 3x3 footprint to be farmland (fertile)
  const roadZ = state.entryPoint.z;
  clearGrassPatch(state, 30, roadZ - 8, 8, 8);
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      state.tiles[tileIndex(30 + dx, roadZ - 6 + dz, state.gridSize)].terrain = 'fertile';
    }
  }
  // Leave 1 corner tile as plain grass -> must be rejected!
  state.tiles[tileIndex(32, roadZ - 4, state.gridSize)].terrain = 'grass';
  assert.equal(
    canPlaceBuilding(state, 'wheat_farm', 30, roadZ - 6).ok,
    false,
    'Farm must be rejected if even 1 footprint tile is not farmland',
  );
  state.tiles[tileIndex(32, roadZ - 4, state.gridSize)].terrain = 'fertile';
  assert.equal(
    canPlaceBuilding(state, 'wheat_farm', 30, roadZ - 6).ok,
    true,
    'Farm succeeds when all 9 tiles are farmland',
  );

  // 3. Pottery Workshops can ONLY be built next to rivers/water
  clearGrassPatch(state, 34, roadZ - 8, 5, 5);
  assert.equal(
    canPlaceBuilding(state, 'pottery_workshop', 35, roadZ - 7).ok,
    false,
    'Pottery Workshop must be rejected inland away from rivers',
  );
  state.tiles[tileIndex(34, roadZ - 7, state.gridSize)].terrain = 'water';
  assert.equal(
    canPlaceBuilding(state, 'pottery_workshop', 35, roadZ - 7).ok,
    true,
    'Pottery Workshop succeeds right next to a river tile',
  );

  // 4. Iron Mines can be built NEXT TO rock/mountain tiles (and rejected far from rock)
  clearGrassPatch(state, 40, roadZ - 8, 6, 6);
  assert.equal(
    canPlaceBuilding(state, 'iron_mine', 41, roadZ - 7).ok,
    false,
    'Iron Mine must be rejected when not adjacent to rock or cliffs',
  );
  state.tiles[tileIndex(40, roadZ - 7, state.gridSize)].terrain = 'rock';
  assert.equal(
    canPlaceBuilding(state, 'iron_mine', 41, roadZ - 7).ok,
    true,
    'Iron Mine succeeds on open ground next to a rock barrier',
  );

  // 5. Roaming province wildlife spawns & wanders smoothly over time
  assert.ok(state.animals.length >= 10, 'Province must spawn roaming wildlife herds');
  const startPositions = state.animals.map((a) => `${a.x.toFixed(3)},${a.z.toFixed(3)}`);
  for (let i = 0; i < 120; i++) {
    stepSimulation(state, 0.1);
  }
  const movedCount = state.animals.filter(
    (a, idx) => `${a.x.toFixed(3)},${a.z.toFixed(3)}` !== startPositions[idx],
  ).length;
  assert.ok(movedCount > 0, 'Roaming wildlife must wander across the province over time');

  // 6. Huge 96x96 Sandbox maps work cleanly
  const hugeSb = createInitialGameState('sandbox', {
    biome: 'northern',
    seed: 5555,
    startingDenarii: 15000,
    threatLevel: 'peaceful',
    disasters: 'off',
    mapSize: 96,
  });
  assert.equal(hugeSb.gridSize, 96);
  assert.equal(hugeSb.tiles.length, 96 * 96);
  assert.ok(hugeSb.animals.length >= 12);
});

test('housing stability, market buyer luxury pickups, and zero instant crime in fresh pioneer camps', () => {
  // 1. Fresh pioneer camp: Tier 1 Small Tents with 0 jobs/water/food stay peaceful with 0 crime and 0 rioters
  const camp = createInitialGameState('tarraco');
  camp.screen = 'playing';
  camp.denarii = 8000;
  const cz = camp.entryPoint.z;
  clearGrassPatch(camp, 20, cz - 4, 8, 4);
  const t1 = placeBuilding(camp, 'house', 21, cz - 1).building!;
  const t2 = placeBuilding(camp, 'house', 22, cz - 1).building!;
  t1.houseTier = 1;
  t1.residents = 8;
  t2.houseTier = 1;
  t2.residents = 8;
  recomputeCityFields(camp);
  allocateWorkforce(camp);

  for (let i = 0; i < 600; i++) {
    stepSimulation(camp, 0.1); // 60 simulated seconds
  }
  assert.equal(t1.crimeRisk, 0, 'Fresh Tier 1 tent must not instantly accumulate crime');
  assert.equal(t2.crimeRisk, 0, 'Fresh Tier 1 tent must not instantly accumulate crime');
  assert.equal(
    camp.walkers.filter((w) => w.role === 'rioter').length,
    0,
    'Fresh pioneer camp must not spawn instant rioters',
  );

  // 2. Market Buyer must still fetch missing luxury goods (pottery) even when food total >= 6
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 12000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 18, rz - 6, 12, 6);
  const h = placeBuilding(state, 'house', 19, rz - 1).building!;
  h.houseTier = 3;
  h.residents = 30;
  h.foodStock = 80;
  h.foodTypes = ['wheat', 'bread'];
  h.potteryStock = 60;
  h.happiness = 80;
  const market = placeBuilding(state, 'market', 21, rz - 2).building!;
  market.localInventory = { wheat: 8, bread: 6 }; // localTotal = 14 >= 6, but 0 pottery!
  market.walkerCooldown = 0;
  const wh = placeBuilding(state, 'warehouse', 24, rz - 3).building!;
  wh.localInventory = { pottery: 10 };
  state.stockpile.pottery = 10;
  state.stockpile.wheat = 20;
  state.stockpile.bread = 20;
  placeBuilding(state, 'well', 20, rz - 1);
  const temple = placeBuilding(state, 'temple', 21, rz - 4).building!;
  temple.dedicatedGod = 'ceres';
  recomputeCityFields(state);
  allocateWorkforce(state);

  // Force house to stay well-covered and confirm buyer spawns for pottery
  let sawBuyer = false;
  for (let i = 0; i < 40; i++) {
    stepSimulation(state, 0.1);
    if (state.walkers.some((w) => w.role === 'market_buyer' && w.homeBuildingId === market.id)) {
      sawBuyer = true;
      break;
    }
  }
  assert.equal(sawBuyer, true, 'Market must dispatch a market_buyer for missing pottery even when food >= 6');

  // 3. Food variety must NOT be wiped prematurely while foodStock is still > 2
  h.foodStock = 5;
  h.foodTypes = ['wheat', 'bread', 'fish'];
  stepSimulation(state, 0.1);
  assert.equal(h.foodTypes.length, 3, 'Food variety should stay intact while foodStock > 2');

  // 4. Properly serviced Tier 3 Insula (fountain water + road-connected temple + market + food + pottery) stays stable over 60s
  const stab = createInitialGameState('tarraco');
  stab.screen = 'playing';
  stab.denarii = 16000;
  const sz = stab.entryPoint.z;
  clearGrassPatch(stab, 18, sz - 8, 14, 8);
  stab.tiles[tileIndex(24, sz - 7, stab.gridSize)].terrain = 'water';
  stab.tiles[tileIndex(25, sz - 7, stab.gridSize)].terrain = 'water';
  placeBuilding(stab, 'reservoir', 23, sz - 6);
  placeBuilding(stab, 'fountain', 21, sz - 3);
  placeBuilding(stab, 'garden', 18, sz - 2);
  placeBuilding(stab, 'garden', 19, sz - 2);
  const sh = placeBuilding(stab, 'house', 19, sz - 1).building!;
  sh.houseTier = 3;
  sh.residents = 24;
  sh.foodStock = 85;
  sh.foodTypes = ['wheat', 'bread'];
  sh.potteryStock = 75;
  sh.happiness = 80;
  const sMkt = placeBuilding(stab, 'market', 20, sz - 2).building!;
  sMkt.localInventory = { wheat: 8, bread: 8, pottery: 6 };
  const sTpl = placeBuilding(stab, 'temple', 22, sz - 2).building!;
  sTpl.dedicatedGod = 'ceres';
  placeBuilding(stab, 'prefecture', 18, sz - 1);
  // Extra populated house so reservoir/fountain/market/temple all have full labor
  const helper = placeBuilding(stab, 'house', 24, sz - 1).building!;
  helper.houseTier = 2;
  helper.residents = 40;
  recomputeCityFields(stab);
  allocateWorkforce(stab);
  stab.stockpile.wheat = 40;
  stab.stockpile.bread = 40;
  stab.stockpile.pottery = 20;

  for (let i = 0; i < 600; i++) {
    stepSimulation(stab, 0.1); // 60 simulated seconds
  }
  assert.ok(sh.houseTier >= 3, `Well-serviced Tier 3 Insula must not drop (got tier ${sh.houseTier}, risks: ${getHouseDowngradeRisks(stab, sh).join(', ')})`);
});

test('temporary debt allows building up to credit limit with monthly interest and Imperial Favor penalties', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 20, rz - 6, 8, 5);

  // Can build a Prefecture (cost > 20) by going temporarily into debt!
  const pref = placeBuilding(state, 'prefecture', 21, rz - 1);
  assert.equal(pref.ok, true, 'Should be allowed to place buildings into temporary debt');
  assert.ok(state.denarii < 0, 'Treasury should now be negative (in debt)');

  // Cannot exceed campaign debt limit (-1000 Dn)
  state.denarii = -980;
  const tooExpensive = canPlaceBuilding(state, 'market', 23, rz - 2);
  assert.equal(tooExpensive.ok, false, 'Building past -1000 Dn debt limit must be rejected');

  // Monthly cycle applies 5% interest + Imperial Favor penalty while in debt
  const favorBefore = state.ratings.favor;
  state.denarii = -400;
  state.dayProgress = 0.999;
  stepSimulation(state, 0.1);
  assert.ok(state.denarii < -400, 'Monthly cycle must charge debt interest');
  assert.ok(state.ratings.favor < favorBefore, 'Monthly cycle in debt must reduce Imperial Favor');
  assert.equal(state.monthsInDebt, 1);
  assert.equal(state.screen, 'playing', 'Single month of debt must not immediately trigger defeat');
});

test('granary, warehouse, market, and harbor use walking routes only with zero placement radius', () => {
  assert.equal(BUILDINGS.market.serviceRadius, 0, 'Market must not show a circular placement radius');
  assert.equal(BUILDINGS.granary.serviceRadius, 0, 'Granary must not show a circular placement radius');
  assert.equal(BUILDINGS.warehouse.serviceRadius, 0, 'Warehouse must not show a circular placement radius');
  assert.equal(BUILDINGS.harbor.serviceRadius, 0, 'Harbor must not show a circular placement radius');

  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 18, rz - 12, 20, 12);

  // Place a Market on the main road with an empty local inventory
  const mkt = placeBuilding(state, 'market', 20, rz - 2).building!;
  mkt.localInventory = {};
  mkt.walkerCooldown = 0;
  mkt.workers = BUILDINGS.market.workersRequired;

  // Place a Granary completely DISCONNECTED from the main road (gap of open grass at z = rz - 3..rz - 5)
  const granary = placeBuilding(state, 'granary', 20, rz - 9).building!;
  granary.localInventory = { wheat: 16 };
  state.stockpile.wheat = 16;

  // Place an employed Wheat Farm on fertile soil along the main road with finished goods waiting
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      state.tiles[tileIndex(26 + dx, rz - 3 + dz, state.gridSize)].terrain = 'fertile';
    }
  }
  const farm = placeBuilding(state, 'wheat_farm', 26, rz - 3).building!;
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 4;
  farm.walkerCooldown = 0;

  // Helper housing so workforce stays staffed
  const h = placeBuilding(state, 'house', 19, rz - 1).building!;
  h.houseTier = 2;
  h.residents = 60;
  recomputeCityFields(state);
  allocateWorkforce(state);
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 4;
  farm.walkerCooldown = 0;
  mkt.workers = BUILDINGS.market.workersRequired;
  mkt.walkerCooldown = 0;

  // Without a road linking the Granary to the Market/Farm, neither buyer nor cart_pusher should target it
  for (let i = 0; i < 20; i++) {
    stepSimulation(state, 0.1);
  }
  assert.equal(
    state.walkers.some((w) => w.role === 'market_buyer' && w.homeBuildingId === mkt.id),
    false,
    'Market must NOT dispatch a buyer to a Granary with no connecting road',
  );
  assert.equal(
    state.walkers.some((w) => w.role === 'cart_pusher' && w.homeBuildingId === farm.id),
    false,
    'Farm must NOT dispatch a cart pusher to a Granary with no connecting road',
  );

  // Now build a road connecting the main road straight up to the Granary (x=22 touches granary at (22, rz-7) orthogonally)
  for (let z = rz - 1; z >= rz - 6; z--) {
    placeBuilding(state, 'road', 22, z);
  }
  recomputeCityFields(state);
  mkt.walkerCooldown = 0;
  farm.walkerCooldown = 0;
  farm.outputBuffer = 4;
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  mkt.workers = BUILDINGS.market.workersRequired;

  let sawBuyer = false;
  let sawCart = false;
  for (let i = 0; i < 60; i++) {
    stepSimulation(state, 0.1);
    if (state.walkers.some((w) => w.role === 'market_buyer' && w.destBuildingId === granary.id)) {
      sawBuyer = true;
    }
    if (state.walkers.some((w) => w.role === 'cart_pusher' && w.destBuildingId === granary.id)) {
      sawCart = true;
    }
    if (sawBuyer && sawCart) break;
  }
  assert.equal(sawBuyer, true, 'Market must dispatch a buyer once a road connects to the Granary');
  assert.equal(sawCart, true, 'Farm must dispatch a cart pusher once a road connects to the Granary');
});

test('victoryAchieved guard, direct service timer preservation, disconnected farm buffer cap, debt limit across actions, and hardened saves', () => {
  // 1. Victory triggers once and does NOT loop after continuing
  const v = createInitialGameState('tarraco');
  v.screen = 'playing';
  v.denarii = 25000;
  const vz = v.entryPoint.z;
  clearGrassPatch(v, 16, vz - 10, 26, 10);
  // Build qualifying population, culture, prosperity, peace & favor for Tarraco
  for (let i = 0; i < 6; i++) {
    const vh = placeBuilding(v, 'house', 17 + i, vz - 1).building!;
    vh.houseTier = 4;
    vh.residents = 55;
    vh.happiness = 95;
    vh.foodStock = 80;
    vh.foodTypes = ['wheat', 'bread', 'fish'];
    vh.potteryStock = 80;
    vh.furnitureStock = 80;
    vh.oilStock = 80;
  }
  placeBuilding(v, 'theater', 24, vz - 3);
  placeBuilding(v, 'academy', 27, vz - 3);
  placeBuilding(v, 'school', 30, vz - 2);
  placeBuilding(v, 'temple', 32, vz - 2);
  placeBuilding(v, 'hospital', 35, vz - 3);
  placeBuilding(v, 'colosseum', 38, vz - 5);
  v.ratings.favor = 90;
  v.ratings.peace = 90;
  recomputeCityFields(v);
  allocateWorkforce(v);
  v.dayProgress = 0.999;
  stepSimulation(v, 0.1);
  assert.equal(v.screen, 'victory', 'Should trigger victory once targets met');
  assert.equal(v.victoryAchieved, true, 'victoryAchieved flag must be set');
  v.screen = 'playing';
  v.dayProgress = 0.999;
  stepSimulation(v, 0.1);
  assert.equal(v.screen, 'playing', 'Continuing after victory must not re-trigger victory on next month');

  // 2. Walker service timer expiry must NOT wipe direct doorstep coverage from a staffed, road-connected temple
  const svc = createInitialGameState('tarraco');
  svc.screen = 'playing';
  svc.denarii = 12000;
  const sz = svc.entryPoint.z;
  clearGrassPatch(svc, 20, sz - 5, 8, 5);
  const h = placeBuilding(svc, 'house', 21, sz - 1).building!;
  h.houseTier = 1;
  h.residents = 16;
  const tpl = placeBuilding(svc, 'temple', 22, sz - 2).building!;
  tpl.dedicatedGod = 'ceres';
  recomputeCityFields(svc);
  allocateWorkforce(svc);
  tpl.workers = BUILDINGS.temple.workersRequired;
  recomputeCityFields(svc);
  const hTile = svc.tiles[tileIndex(h.x, h.z, svc.gridSize)];
  assert.equal(hTile.religionCoverage, true, 'Temple doorstep should cover adjacent house');
  hTile.serviceTimers = { religion: 0.05 };
  stepSimulation(svc, 0.1);
  assert.equal(hTile.religionCoverage, true, 'Expiring walker timer must not erase active direct temple coverage');

  // 3. Disconnected farm must NOT teleport overflow goods into disconnected granary
  const fm = createInitialGameState('tarraco');
  fm.screen = 'playing';
  fm.denarii = 20000;
  const fz = fm.entryPoint.z;
  clearGrassPatch(fm, 18, fz - 12, 16, 12);
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      fm.tiles[tileIndex(20 + dx, fz - 3 + dz, fm.gridSize)].terrain = 'fertile';
    }
  }
  const farm = placeBuilding(fm, 'wheat_farm', 20, fz - 3).building!;
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 10;
  farm.productionProgress = 0.99;
  const farGranary = placeBuilding(fm, 'granary', 28, fz - 10).building!;
  farGranary.localInventory = {};
  fm.stockpile.wheat = 0;
  const fh = placeBuilding(fm, 'house', 19, fz - 1).building!;
  fh.houseTier = 2;
  fh.residents = 40;
  recomputeCityFields(fm);
  allocateWorkforce(fm);
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 10;
  farm.productionProgress = 0.99;
  stepSimulation(fm, 0.2);
  assert.equal(fm.stockpile.wheat, 0, 'Farm overflow must not teleport into a road-disconnected granary');
  assert.equal(farm.outputBuffer, 10, 'Farm outputBuffer should cap cleanly at 10');

  // 4. Debt limit applies consistently to trade routes, recruiting, campaigns, and festivals
  const db = createInitialGameState('tarraco');
  db.screen = 'playing';
  db.denarii = 10;
  const dz = db.entryPoint.z;
  clearGrassPatch(db, 20, dz - 6, 8, 6);
  const fort = placeBuilding(db, 'fort', 20, dz - 4).building!;
  db.denarii = 10;
  db.stockpile.weapons = 20;
  const city = db.tradeCities.find((c) => !c.isOpen)!;
  assert.equal(openTradeRoute(db, city.id).ok, true, 'Opening trade route should use available debt headroom');
  db.denarii = -990;
  assert.equal(holdFestival(db, 'ceres').ok, false, 'Festival past debt limit must be rejected');
  assert.equal(recruitCohort(db, fort.id, 'hastati').ok, false, 'Recruiting past debt limit must be rejected');
  const camp = db.campaigns.find((c) => c.status === 'available')!;
  const gCoh = db.cohorts[0];
  assert.equal(
    dispatchCampaign(db, camp.id, [gCoh.id], 'assault').ok,
    false,
    'Dispatching campaign past debt limit must be rejected',
  );
  db.denarii = 10;
  assert.equal(holdFestival(db, 'ceres').ok, true, 'Festival within debt limit should succeed');

  // 5. Hardened save hydration rejects mismatched tile counts and defaults missing collections
  const prevStorage = globalThis.localStorage;
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
  try {
    const s1 = createInitialGameState('tarraco');
    saveGameToSlot(s1, 'slot_1', 'Older');
    // Force older timestamp on slot_1 and newer on slot_2
    const m1 = JSON.parse(store.get('aurelia_roman_save_v1_slot_1_meta')!);
    m1.savedAt = 1000;
    store.set('aurelia_roman_save_v1_slot_1_meta', JSON.stringify(m1));
    const s2 = createInitialGameState('lutetia');
    saveGameToSlot(s2, 'slot_2', 'Newer');
    const m2 = JSON.parse(store.get('aurelia_roman_save_v1_slot_2_meta')!);
    m2.savedAt = 5000;
    store.set('aurelia_roman_save_v1_slot_2_meta', JSON.stringify(m2));
    assert.equal(listSaveSlots()[0].slotId, 'slot_2', 'listSaveSlots must sort most recently saved first');

    // Corrupt tile count -> loadGameFromSlot returns null
    const bad = JSON.parse(store.get('aurelia_roman_save_v1_slot_1')!);
    bad.tiles = bad.tiles.slice(0, 10);
    store.set('aurelia_roman_save_v1_slot_1', JSON.stringify(bad));
    assert.equal(loadGameFromSlot('slot_1'), null, 'Mismatched tiles.length must be rejected');

    // Missing optional/legacy arrays & objects -> hydrated safely
    const legacy = JSON.parse(store.get('aurelia_roman_save_v1_slot_2')!);
    delete legacy.walkers;
    delete legacy.cohorts;
    delete legacy.stockpile;
    delete legacy.gods;
    store.set('aurelia_roman_save_v1_slot_2', JSON.stringify(legacy));
    const hydrated = loadGameFromSlot('slot_2');
    assert.ok(hydrated, 'Legacy save missing collections should hydrate cleanly');
    assert.deepEqual(hydrated!.walkers, []);
    assert.deepEqual(hydrated!.cohorts, []);
    assert.equal(hydrated!.stockpile.wheat, 0);
    assert.ok(hydrated!.gods.jupiter, 'Missing god entry must be defaulted');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('delta-based undo preserves later stockpiles, walkers, cohorts, and unrelated buildings', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 10000;
  const rz = s.entryPoint.z;
  clearGrassPatch(s, 18, rz - 8, 22, 14);

  // Set up an unrelated granary, a patrolling walker, and an existing fort + cohort
  const granary = placeBuilding(s, 'granary', 20, rz - 4).building!;
  granary.localInventory = { wheat: 5 };
  s.stockpile.wheat = 5;

  const existingFort = placeBuilding(s, 'fort', 25, rz - 4).building!;
  const existingCohort = s.cohorts.find((c) => c.fortId === existingFort.id)!;
  existingCohort.targetPos = { x: 26, z: rz + 1 };

  const bystanderWalker = {
    id: 'w_bystander',
    role: 'prefect' as const,
    x: 20,
    z: rz,
    targetX: 21,
    targetZ: rz,
    prevX: 19,
    prevZ: rz,
    speed: 1,
    stepsRemaining: 20,
    heading: 0,
    homeBuildingId: null,
    hp: 10,
    maxHp: 10,
    attack: 0,
    attackCooldown: 0,
    state: 'roaming' as const,
    thought: 'Just passing through',
  };
  s.walkers.push(bystanderWalker);

  // Action A: Place a second fort and finalize undo snapshot
  const fortSnap = captureUndoSnapshot(s, 'Legion Fort');
  const placedFort = placeBuilding(s, 'fort', 31, rz - 4).building!;
  const addedCohort = s.cohorts.find((c) => c.fortId === placedFort.id)!;
  finalizeUndoSnapshot(fortSnap, s);

  // Simulate later gameplay after placing the second fort
  s.denarii += 250; // tax income
  s.stockpile.wheat += 8;
  granary.localInventory!.wheat = 13;
  bystanderWalker.x = 24;
  bystanderWalker.stepsRemaining = 12;
  existingCohort.soldiers = 12;
  existingCohort.morale = 95;
  existingCohort.targetPos = { x: 35, z: rz + 2 };

  const denariiAfterIncome = s.denarii;
  applyUndoSnapshot(s, fortSnap);

  assert.equal(s.denarii, denariiAfterIncome + BUILDINGS.fort.cost, 'Undo must refund only the fort cost');
  assert.equal(s.stockpile.wheat, 13, 'Undo must preserve later stockpile gains');
  assert.equal(granary.localInventory!.wheat, 13, 'Undo must preserve unrelated granary localInventory');
  assert.equal(s.walkers.find((w) => w.id === 'w_bystander')!.x, 24, 'Undo must preserve later walker movement');
  assert.equal(s.cohorts.some((c) => c.id === addedCohort.id), false, 'Undo must remove cohort created by undone fort');
  const keptCohort = s.cohorts.find((c) => c.id === existingCohort.id)!;
  assert.equal(keptCohort.soldiers, 12, 'Undo must preserve later cohort reinforcement');
  assert.equal(keptCohort.morale, 95, 'Undo must preserve later cohort morale');
  assert.deepEqual(keptCohort.targetPos, { x: 35, z: rz + 2 }, 'Undo must preserve later cohort movement orders');

  // Action B: Demolish a native hut (spawns 2 raiders and drops harmony), then advance another walker, then undo
  const hut = {
    id: 'b_test_native_hut',
    type: 'native_hut' as const,
    x: 20,
    z: rz + 3,
    size: 1,
    rotation: 0,
    hp: 50,
    maxHp: 50,
    fireRisk: 0,
    collapseRisk: 0,
    crimeRisk: 0,
    onFire: false,
    workers: 0,
    houseTier: 1,
    residents: 4,
    foodStock: 0,
    foodTypes: [],
    potteryStock: 0,
    furnitureStock: 0,
    oilStock: 0,
    wineStock: 0,
    happiness: 60,
    taxPaidLastCycle: 0,
    productionProgress: 0,
    inputBuffer: 0,
    outputBuffer: 0,
    walkerCooldown: 0,
  };
  s.buildings.push(hut);
  s.tiles[tileIndex(hut.x, hut.z, s.gridSize)].buildingId = hut.id;
  const beforeHutWalkerIds = new Set(s.walkers.map((w) => w.id));
  const harmonyBefore = s.nativeHarmony ?? 55;
  const hutSnap = captureUndoSnapshot(s, 'Clear');
  assert.equal(demolishTile(s, hut.x, hut.z).ok, true);
  finalizeUndoSnapshot(hutSnap, s);
  const spawnedRaiders = s.walkers.filter((w) => !beforeHutWalkerIds.has(w.id));
  assert.equal(spawnedRaiders.length, 2, 'Demolishing native hut spawns 2 raiders');

  // Advance bystander walker and stockpile after the demolish
  bystanderWalker.x = 27;
  s.stockpile.wheat += 4;
  applyUndoSnapshot(s, hutSnap);

  assert.equal(s.nativeHarmony, harmonyBefore, 'Undo must restore native harmony delta');
  assert.equal(s.stockpile.wheat, 17, 'Undo must keep stockpile gained after native hut demolish');
  assert.equal(s.walkers.find((w) => w.id === 'w_bystander')!.x, 27, 'Undo must keep unrelated walker position');
  for (const r of spawnedRaiders) {
    assert.equal(s.walkers.some((w) => w.id === r.id), false, 'Undo must remove raider spawned by razed hut');
  }
  assert.ok(s.buildings.some((b) => b.id === hut.id), 'Undo must restore demolished native hut');

  // Action C: Demolish existing fort, advance other state, then undo restores removed cohort
  const demFortSnap = captureUndoSnapshot(s, 'Clear');
  assert.equal(demolishTile(s, existingFort.x, existingFort.z).ok, true);
  finalizeUndoSnapshot(demFortSnap, s);
  assert.equal(s.cohorts.some((c) => c.id === existingCohort.id), false);
  s.stockpile.wheat += 3;
  applyUndoSnapshot(s, demFortSnap);
  assert.equal(s.stockpile.wheat, 20, 'Undo must keep later stockpile after fort undo');
  assert.ok(s.cohorts.some((c) => c.id === existingCohort.id), 'Undo must restore cohort removed by fort demolish');
});

test('connected production overflow spills into road-reachable accepting storage without leaking to refused or disconnected storage', () => {
  const fm = createInitialGameState('tarraco');
  fm.screen = 'playing';
  fm.denarii = 20000;
  const fz = fm.entryPoint.z;
  // Clear north of road without erasing the road at fz; place 3x3 farm and 3x3 granary adjacent to road at fz
  clearGrassPatch(fm, 18, fz - 12, 20, 12);
  for (let x = 18; x < 34; x++) {
    const rt = fm.tiles[tileIndex(x, fz, fm.gridSize)];
    if (!rt.buildingId) placeBuilding(fm, 'road', x, fz);
  }
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      fm.tiles[tileIndex(20 + dx, fz - 3 + dz, fm.gridSize)].terrain = 'fertile';
    }
  }
  const farm = placeBuilding(fm, 'wheat_farm', 20, fz - 3).building!;
  const nearGranary = placeBuilding(fm, 'granary', 24, fz - 3).building!;
  nearGranary.localInventory = {};
  const fh = placeBuilding(fm, 'house', 19, fz - 1).building!;
  fh.houseTier = 2;
  fh.residents = 40;
  fm.stockpile.wheat = 0;
  recomputeCityFields(fm);
  allocateWorkforce(fm);

  assert.equal(farm.roadConnected, true, 'Test farm must be road-connected');
  assert.equal(nearGranary.roadConnected, true, 'Test granary must be road-connected');

  // Connected farm with outputBuffer = 10 spills overflow (+2) into reachable granary
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 10;
  farm.productionProgress = 0.99;
  stepSimulation(fm, 0.2);
  assert.equal(farm.outputBuffer, 10, 'Farm outputBuffer stays capped at 10 on overflow');
  assert.equal(fm.stockpile.wheat, 2, 'Connected farm overflow must spill into reachable storage instead of being lost');
  assert.equal(nearGranary.localInventory!.wheat, 2, 'Overflow must be placed directly inside the road-reachable granary');

  // If the reachable granary refuses wheat, overflow must NOT be deposited
  nearGranary.storageOrders = { wheat: 'refuse' };
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 10;
  farm.productionProgress = 0.99;
  stepSimulation(fm, 0.2);
  assert.equal(fm.stockpile.wheat, 2, 'Overflow must not deposit into a granary refusing wheat');
  assert.equal(nearGranary.localInventory!.wheat, 2, 'Refusing granary inventory must not increase');
});





