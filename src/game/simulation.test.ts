import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, tileIndex } from './worldGen';
import { applyUndoSnapshot, captureUndoSnapshot, finalizeUndoSnapshot } from './undo';
import {
  allocateWorkforce,
  applyDivineInterventions,
  canPlaceBuilding,
  chooseNextRoadTile,
  computeLaborEfficiency,
  computeRoadFacingRotation,
  dedicateTemple,
  MAX_LABOR_WALK_STEPS,
  deleteSaveSlot,
  demolishTile,
  depositToStorage,
  dispatchCampaign,
  donatePersonalFunds,
  exportSaveFileJson,
  findHarborWaterRoute,
  fulfillEmperorRequest,
  getAdjacentLowTierDesirabilityPenalty,
  getBuildingLogisticsInfo,
  getCivicDoorstepRadius,
  getCityAlerts,
  getGovernorRankIndex,
  getHouseCoverage,
  getHouseDemandScale,
  getHouseDowngradeRisks,
  getHouseMaxResidents,
  getMarketFoodTotal,
  getMaxLaborWalkSteps,
  getNextCareerScenarioId,
  getNextHouseRequirements,
  getScenarioDisplayName,
  hasMarketStock,
  ULTRA_LOW_HOUSING_MAX_TIER,
  holdFestival,
  HOUSE_DOWNGRADE_CASCADE_SEC,
  HOUSE_DOWNGRADE_GRACE_SEC,
  importSaveFileJson,
  isNavigableWaterTile,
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
  setCohortFormation,
  setCohortTarget,
  setStorageOrder,
  setTradePolicy,
  stepMaritime,
  stepSimulation,
  stepWeather,
  toggleEdict,
  toggleRoadblock,
  triggerEarthquake,
  triggerNavalPirateRaid,
  triggerPlagueOutbreak,
  triggerRaidWave,
  tryMergePatricianEstates,
  withdrawFromStorage,
} from './simulation';
import {
  BUILDINGS,
  DILEMMA_TEMPLATES,
  FESTIVAL_TIERS,
  GRID_SIZE,
  HOUSING_TIERS,
  MAX_HOUSING_TIER,
  PATRICIAN_MIN_TIER,
  SANDBOX_GRID_SIZE,
  SCENARIOS,
} from './catalog';
import type { BuildingEntity, GameState, SandboxConfig, WalkerEntity } from './types';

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

function grantLaborAccessForTest(state: GameState): void {
  for (const b of state.buildings) {
    if (BUILDINGS[b.type].workersRequired > 0) {
      b.laborAccessTimer = 180;
      b.laborDistance ??= 0;
    }
  }
  allocateWorkforce(state);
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

  // 3. Connect that road down to the Imperial Highway -> labor_seeker walks to housing and grants labor access!
  for (let z = roadZ - 5; z <= roadZ - 1; z++) {
    placeBuilding(state, 'road', 27, z);
  }
  for (let i = 0; i < 240 && !isolatedPref.hasLaborAccess; i++) {
    stepSimulation(state, 0.05);
  }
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

  // Verify Tier 12 Imperial Palace checklist on a Tier 11 house
  house.houseTier = 11;
  const tier12Reqs = getNextHouseRequirements(state, house);
  assert.equal(tier12Reqs.nextTierName, 'Imperial Palace');
  assert.ok(tier12Reqs.checks.some((c) => c.label === 'Doctor'));
  assert.ok(tier12Reqs.checks.some((c) => c.label === 'Academy'));
  assert.ok(tier12Reqs.checks.some((c) => c.label === 'Fountain Water' && !c.met));

  // Verify downgrade hysteresis: brief spike does NOT immediately devolve, sustained crisis past 16s DOES devolve
  house.crimeRisk = 80;
  const risks = getHouseDowngradeRisks(state, house);
  assert.ok(risks.some((r) => r.includes('crime')));
  stepSimulation(state, 0.05);
  assert.equal(house.houseTier, 11, 'Brief crisis tick must respect downgrade grace period');
  for (let i = 0; i < 340; i++) {
    house.crimeRisk = 85;
    stepSimulation(state, 0.05);
  }
  assert.equal(house.houseTier, 10, 'House with sustained severe crime/missing water should downgrade after grace period');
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
  house.houseTier = 6;
  house.foodStock = 40;
  house.foodTypes = ['bread'];
  const tier7ReqsSingle = getNextHouseRequirements(state, house);
  assert.ok(tier7ReqsSingle.checks.some((c) => c.label.includes('Food Types') && !c.met));
  house.foodTypes = ['bread', 'fruit'];
  const tier7ReqsMulti = getNextHouseRequirements(state, house);
  assert.ok(tier7ReqsMulti.checks.some((c) => c.label.includes('Food Types') && c.met));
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
  house.houseTier = 7;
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

  // Build 2x2 block of Tier 9 Grand Insulae within 2 tiles of the road -> must NOT merge until Tier 10!
  const houses = [
    placeBuilding(state, 'house', 24, roadZ - 2).building!,
    placeBuilding(state, 'house', 25, roadZ - 2).building!,
    placeBuilding(state, 'house', 24, roadZ - 1).building!,
    placeBuilding(state, 'house', 25, roadZ - 1).building!,
  ];
  for (const h of houses) {
    h.houseTier = PATRICIAN_MIN_TIER - 1;
    h.residents = 10;
    h.foodStock = 40;
    h.foodTypes = ['bread', 'fruit'];
    h.potteryStock = 40;
    h.furnitureStock = 40;
  }
  assert.equal(tryMergePatricianEstates(state), false, 'Tier 9 Grand Insulae must not auto-merge into Patrician Villas');
  for (const h of houses) {
    h.houseTier = PATRICIAN_MIN_TIER;
  }
  assert.equal(tryMergePatricianEstates(state), true, 'Four Tier 10 Small Villas must merge into a 2x2 Patrician Estate');
  const estate = state.buildings.find((b) => b.type === 'house' && b.x === 24 && b.z === roadZ - 2)!;
  assert.equal(estate.size, 2);
  assert.equal(estate.houseTier, PATRICIAN_MIN_TIER);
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
  h2.houseTier = PATRICIAN_MIN_TIER;
  h2.residents = 30;
  allocateWorkforce(state);
  assert.equal(state.demographics.patricianCount, 30, 'Tier 10+ residents should be tracked as Patricians');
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
  grantLaborAccessForTest(state);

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

  assert.equal(getNextCareerScenarioId('tarraco'), 'massilia');
  assert.equal(getNextCareerScenarioId('massilia'), 'lutetia');
  assert.equal(getNextCareerScenarioId('lutetia'), 'londinium');
  assert.equal(getNextCareerScenarioId('londinium'), 'alexandria_nova');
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
  grantLaborAccessForTest(state);
  recomputeCityFields(state);
  assert.equal(theater.feederReady, false, 'Theater without Actor Colony must have feederReady=false');

  const colonyRes = placeBuilding(state, 'actor_colony', 26, roadZ - 1);
  assert.equal(colonyRes.ok, true, 'Actor Colony should place beside road');
  const colony = colonyRes.building!;
  colony.walkerCooldown = 0.05;
  grantLaborAccessForTest(state);
  recomputeCityFields(state);
  const isReady = (b: BuildingEntity) => Boolean(b.feederReady);
  assert.equal(isReady(theater), false, 'Theater must remain unready until Actor Colony walker physically arrives');
  for (let i = 0; i < 160 && !isReady(theater); i++) {
    stepSimulation(state, 0.05);
  }
  assert.equal(isReady(theater), true, 'Theater must become feederReady once Actor Colony walker arrives via road');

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
  estate.houseTier = 10;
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

  // 3. Clay Pits can ONLY be built next to rivers/water; Pottery Workshops can be built anywhere inland
  clearGrassPatch(state, 34, roadZ - 8, 5, 5);
  assert.equal(
    canPlaceBuilding(state, 'clay_pit', 35, roadZ - 7).ok,
    false,
    'Clay Pit must be rejected inland away from rivers',
  );
  assert.equal(
    canPlaceBuilding(state, 'pottery_workshop', 35, roadZ - 7).ok,
    true,
    'Pottery Workshop must be buildable anywhere inland (uses clay from nearby warehouse)',
  );
  state.tiles[tileIndex(34, roadZ - 7, state.gridSize)].terrain = 'water';
  assert.equal(
    canPlaceBuilding(state, 'clay_pit', 35, roadZ - 7).ok,
    true,
    'Clay Pit succeeds right next to a river tile',
  );

  // 4. Iron Mines & Marble Quarries can be built NEXT TO rock/mountain tiles, NEVER INSIDE mountain rock
  clearGrassPatch(state, 40, roadZ - 8, 6, 6);
  assert.equal(
    canPlaceBuilding(state, 'iron_mine', 41, roadZ - 7).ok,
    false,
    'Iron Mine must be rejected when not adjacent to rock or cliffs',
  );
  state.tiles[tileIndex(40, roadZ - 7, state.gridSize)].terrain = 'rock';
  assert.equal(
    canPlaceBuilding(state, 'iron_mine', 40, roadZ - 7).ok,
    false,
    'Iron Mine must be rejected when placed INSIDE mountain rock tiles',
  );
  assert.equal(
    canPlaceBuilding(state, 'marble_quarry', 40, roadZ - 7).ok,
    false,
    'Marble Quarry must be rejected when placed INSIDE mountain rock tiles',
  );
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
  h.houseTier = 4;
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
  grantLaborAccessForTest(state);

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
  grantLaborAccessForTest(stab);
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

    // Corrupt tile count in legacy payload -> loadGameFromSlot returns null
    const badLegacy = { ...s1, tiles: s1.tiles.slice(0, 10) };
    store.set('aurelia_roman_save_v1_slot_1', JSON.stringify(badLegacy));
    assert.equal(loadGameFromSlot('slot_1'), null, 'Mismatched tiles.length must be rejected');

    // Missing optional/legacy arrays & objects -> hydrated safely
    const legacyRaw = JSON.parse(JSON.stringify(s2));
    delete legacyRaw.walkers;
    delete legacyRaw.cohorts;
    delete legacyRaw.stockpile;
    delete legacyRaw.gods;
    store.set('aurelia_roman_save_v1_slot_2', JSON.stringify(legacyRaw));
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

test('production never teleports into connected Granaries or Warehouses and fills them strictly via cart_pusher', () => {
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
  grantLaborAccessForTest(fm);

  assert.equal(farm.roadConnected, true, 'Test farm must be road-connected');
  assert.equal(nearGranary.roadConnected, true, 'Test granary must be road-connected');

  // Even when outputBuffer is full (10) and productionProgress is 0.99, stepping 1 tick must NEVER teleport wheat!
  farm.workers = BUILDINGS.wheat_farm.workersRequired;
  farm.outputBuffer = 10;
  farm.productionProgress = 0.99;
  farm.walkerCooldown = 5;
  stepSimulation(fm, 0.05);
  assert.equal(farm.outputBuffer, 10, 'Farm outputBuffer stays capped at 10 when full');
  assert.equal(fm.stockpile.wheat, 0, 'Full farm must NEVER teleport wheat into storage');
  assert.equal(nearGranary.localInventory?.wheat ?? 0, 0, 'Granary must stay empty until a cart_pusher arrives');

  // Dispatching and stepping the physical cart_pusher delivers wheat to the granary
  farm.walkerCooldown = 0;
  let sawCart = false;
  for (let i = 0; i < 200 && (nearGranary.localInventory?.wheat ?? 0) === 0; i++) {
    stepSimulation(fm, 0.05);
    if (fm.walkers.some((w) => w.role === 'cart_pusher' && w.homeBuildingId === farm.id)) {
      sawCart = true;
    }
  }
  assert.equal(sawCart, true, 'Farm must dispatch a physical cart_pusher to haul outputBuffer');
  assert.ok((nearGranary.localInventory?.wheat ?? 0) > 0, 'Granary must receive wheat once cart_pusher arrives');
  assert.equal(fm.stockpile.wheat, nearGranary.localInventory!.wheat, 'Stockpile must match delivered wheat');

  // If the reachable granary refuses wheat, no further delivery cart will unload into it
  const deliveredBefore = nearGranary.localInventory!.wheat!;
  nearGranary.storageOrders = { wheat: 'refuse' };
  farm.outputBuffer = 10;
  farm.walkerCooldown = 0;
  for (let i = 0; i < 80; i++) stepSimulation(fm, 0.05);
  assert.equal(nearGranary.localInventory!.wheat, deliveredBefore, 'Refusing granary must not gain wheat');
});

test('workshops fetch raw inputs via road-connected carts (never teleporting) and surface blocked logistics badges & alerts', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 25000;
  const fz = s.entryPoint.z;
  clearGrassPatch(s, 18, fz - 12, 24, 12);
  for (let x = 18; x < 38; x++) {
    const rt = s.tiles[tileIndex(x, fz, s.gridSize)];
    if (!rt.buildingId) placeBuilding(s, 'road', x, fz);
  }

  // 1. Disconnected Bakery (no road adjacent) -> status 'no_road' and alert raised
  const isoBakery = placeBuilding(s, 'bakery', 20, fz - 9).building!;
  recomputeCityFields(s);
  assert.equal(isoBakery.logisticsStatus, 'no_road', 'Roadless bakery must be flagged no_road');
  const isoInfo = getBuildingLogisticsInfo(s, isoBakery);
  assert.equal(isoInfo.status, 'no_road');
  assert.ok(
    getCityAlerts(s).some((a) => a.id === `logistics_${isoBakery.id}`),
    'City alerts must surface roadless production building',
  );

  // 2. Road-connected Bakery (2x2 footprint -> z = fz-2..fz-1 bordering road at fz) with NO road-connected storage -> 'no_storage'
  const bakery = placeBuilding(s, 'bakery', 22, fz - 2).building!;
  const house = placeBuilding(s, 'house', 19, fz - 1).building!;
  house.houseTier = 2;
  house.residents = 40;
  // Place a DISCONNECTED granary stocked with wheat far off the road
  const farGranary = placeBuilding(s, 'granary', 34, fz - 9).building!;
  farGranary.localInventory = { wheat: 24 };
  s.stockpile.wheat = 24;
  recomputeCityFields(s);
  allocateWorkforce(s);

  assert.equal(bakery.logisticsStatus, 'no_storage', 'Bakery with only disconnected granary must report no_storage');
  // Stepping simulation must NOT teleport wheat from disconnected granary into bakery
  for (let i = 0; i < 40; i++) {
    stepSimulation(s, 0.25);
  }
  assert.equal(bakery.inputBuffer, 0, 'Disconnected granary must never teleport wheat to road-connected bakery');
  assert.equal(bakery.outputBuffer, 0, 'Bakery without fetched wheat must not bake bread');
  assert.equal(farGranary.localInventory.wheat, 24, 'Disconnected granary wheat must remain untouched');

  // 3. Place a ROAD-CONNECTED empty Granary -> Bakery reports 'no_input'
  const nearGranary = placeBuilding(s, 'granary', 25, fz - 3).building!;
  nearGranary.localInventory = {};
  recomputeCityFields(s);
  assert.equal(bakery.logisticsStatus, 'no_input', 'Bakery with connected empty granary must report no_input');

  // 4. Fill connected Granary to capacity -> Bakery reports 'storage_full'
  nearGranary.localInventory = { olives: BUILDINGS.granary.storageCapacity ?? 80 };
  recomputeCityFields(s);
  assert.equal(bakery.logisticsStatus, 'storage_full', 'Bakery with full connected granary must report storage_full');

  // 5. Put wheat inside connected Granary with room for bread -> status 'ok', cart fetches wheat, bakery bakes bread!
  nearGranary.localInventory = { wheat: 10 };
  s.stockpile.wheat = 34;
  bakery.walkerCooldown = 0;
  recomputeCityFields(s);
  allocateWorkforce(s);
  assert.equal(bakery.logisticsStatus, 'ok', 'Bakery with wheat & free room in connected granary must report ok');

  let sawFetchCart = false;
  for (let i = 0; i < 240; i++) {
    stepSimulation(s, 0.25);
    if (s.walkers.some((w) => w.role === 'cart_pusher' && w.cartTask === 'fetch_input' && w.homeBuildingId === bakery.id)) {
      sawFetchCart = true;
    }
    if ((nearGranary.localInventory?.bread ?? 0) > 0) break;
  }
  assert.equal(sawFetchCart, true, 'Bakery must dispatch a visible fetch_input cart_pusher along roads');
  assert.ok(
    (nearGranary.localInventory?.wheat ?? 10) < 10,
    'Connected granary wheat must be withdrawn when workshop fetch cart arrives',
  );
  assert.ok(
    (nearGranary.localInventory?.bread ?? 0) > 0 || bakery.outputBuffer > 0 || bakery.inputBuffer > 0,
    'Bakery must receive fetched wheat and produce bread via the road cart loop',
  );
});

test('Five province campaigns include Massilia and Londinium with unique geography and non-duplicate trade cities', () => {
  assert.equal(SCENARIOS.length, 5, 'Campaign should offer 5 distinct provinces');
  const ids = SCENARIOS.map((sc) => sc.id);
  assert.deepEqual(ids, ['tarraco', 'massilia', 'lutetia', 'londinium', 'alexandria_nova']);

  for (const id of ['massilia', 'londinium', 'alexandria_nova']) {
    const st = createInitialGameState(id);
    assert.ok(
      !st.tradeCities.some((c) => c.id === id),
      `Province ${id} must not list itself as an external trade partner`,
    );
    const cliffs = st.tiles.filter((t) => t.terrain === 'cliff').length;
    const ramps = st.tiles.filter((t) => t.terrain === 'ramp').length;
    const fertile = st.tiles.filter((t) => t.terrain === 'fertile').length;
    const bridges = st.buildings.filter((b) => b.type === 'bridge').length;
    assert.ok(cliffs >= 24, `${id} should have cliff-ringed hill plateaus`);
    assert.ok(ramps >= 4, `${id} should have carved stone staircases`);
    assert.ok(fertile >= 180, `${id} should provide fertile valley farmland`);
    assert.ok(bridges >= 2, `${id} Imperial Highway should span water crossings with stone bridges`);
  }

  // Massilia & Londinium swap in Tarraco as an external trade partner so every province has 8 trade partners
  const massilia = createInitialGameState('massilia');
  assert.equal(massilia.tradeCities.length, 8);
  assert.ok(massilia.tradeCities.some((c) => c.id === 'tarraco'), 'Massilia should trade with Tarraco');

  const londinium = createInitialGameState('londinium');
  assert.equal(londinium.tradeCities.length, 8);
  assert.ok(londinium.tradeCities.some((c) => c.id === 'tarraco'), 'Londinium should trade with Tarraco');
});

test('Three Caesar III bridge types (Wooden, High Stone Ship, Covered Viaduct) span rivers & lakes, upgrade in-place, and connect roads', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 25000;

  // Verify Tarraco generates a natural inland lake in addition to its river
  const lakeCx = Math.round(state.gridSize * 0.56);
  const lakeCz = Math.round(state.gridSize * 0.66);
  assert.equal(
    state.tiles[tileIndex(lakeCx, lakeCz, state.gridSize)].terrain,
    'water',
    'Tarraco should generate an inland lake ready for bridge crossings',
  );

  // Carve a controlled 4×3 lake basin (x = 20..23, z = 11..13) surrounded by grass shores
  clearGrassPatch(state, 18, 9, 8, 7);
  for (let wz = 11; wz <= 13; wz++) {
    for (let wx = 20; wx <= 23; wx++) {
      state.tiles[tileIndex(wx, wz, state.gridSize)].terrain = 'water';
      state.tiles[tileIndex(wx, wz, state.gridSize)].elevation = -0.24;
    }
  }

  // Mid-lake tile not connected to shore or bridge must be rejected
  assert.equal(
    canPlaceBuilding(state, 'low_bridge', 21, 12).ok,
    false,
    'Bridge in middle of lake with no adjacent shore or bridge must be rejected',
  );

  // Span the entire lake from shore to shore using all 3 bridge types!
  assert.equal(placeBuilding(state, 'road', 19, 12).ok, true);
  assert.equal(placeBuilding(state, 'low_bridge', 20, 12).ok, true, 'Wooden bridge anchors to West lake shore');
  assert.equal(placeBuilding(state, 'low_bridge', 21, 12).ok, true, 'Wooden bridge extends across lake from previous bridge');
  assert.equal(placeBuilding(state, 'bridge', 22, 12).ok, true, 'High stone ship bridge connects to wooden bridge');
  assert.equal(placeBuilding(state, 'covered_bridge', 23, 12).ok, true, 'Covered viaduct reaches East lake shore');
  assert.equal(placeBuilding(state, 'road', 24, 12).ok, true);

  // In-place upgrades: low_bridge -> bridge -> covered_bridge
  const up1 = placeBuilding(state, 'bridge', 20, 12);
  assert.equal(up1.ok, true, 'Wooden bridge should upgrade in-place to High Stone Ship Bridge');
  assert.equal(up1.building?.type, 'bridge');

  const up2 = placeBuilding(state, 'covered_bridge', 20, 12);
  assert.equal(up2.ok, true, 'High Stone Ship Bridge should upgrade in-place to Covered Viaduct');
  assert.equal(up2.building?.type, 'covered_bridge');

  // Cannot place same bridge type on top of itself
  assert.equal(
    canPlaceBuilding(state, 'covered_bridge', 20, 12).ok,
    false,
    'Placing identical bridge type over itself should be rejected',
  );

  // Verify end-to-end road & labor BFS traversal across all 3 bridge types (covered_bridge -> low_bridge -> bridge -> covered_bridge)!
  const houseWest = placeBuilding(state, 'house', 19, 11).building!;
  houseWest.houseTier = 2;
  houseWest.residents = 16;
  const shopEast = placeBuilding(state, 'engineer_post', 24, 11).building!;
  recomputeCityFields(state);
  for (let i = 0; i < 160 && !shopEast.hasLaborAccess; i++) {
    stepSimulation(state, 0.05);
  }
  assert.equal(shopEast.roadConnected, true, 'East shore building adjacent to bridge road must be roadConnected');
  assert.equal(
    shopEast.hasLaborAccess,
    true,
    'Labor access must traverse across Wooden, High Stone, and Covered Viaduct bridges',
  );
});

test('Reservoirs & Fountains need no road access, Fountains draw global workers, fair front-row Market access, Labor Seeker efficiency, and 5 distinct god curses', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 30000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 12, rz - 14, 38, 14);

  // 1. Reservoir (0 workers, no road) & Fountain (4 workers from global workforce, no road)
  assert.equal(BUILDINGS.reservoir.workersRequired, 0, 'Reservoir requires 0 workers');
  assert.equal(BUILDINGS.fountain.workersRequired, 4, 'Fountain requires 4 workers');

  state.tiles[tileIndex(15, rz - 12, state.gridSize)].terrain = 'water';
  const res = placeBuilding(state, 'reservoir', 16, rz - 12).building!;
  const ftn = placeBuilding(state, 'fountain', 24, rz - 11).building!; // Isolated far from road, at edge of reservoir pipe range!
  recomputeCityFields(state);
  allocateWorkforce(state);
  assert.equal(res.watered, true, 'Riverside reservoir pressurizes with no road and 0 workers');
  assert.equal(ftn.roadConnected, true, 'Fountain never requires road access');
  assert.equal(ftn.hasLaborAccess, true, 'Fountain draws from global labor pool without a road');
  assert.equal(ftn.workers, 0, 'Fountain has 0 workers when city has 0 population');
  assert.equal(
    state.tiles[tileIndex(27, rz - 11, state.gridSize)].waterCoverage,
    0,
    'Unstaffed fountain must stay dry and not water tiles outside reservoir radius',
  );

  // Add a populated house far away along the road -> Fountain automatically gets staffed from global pool!
  const workerHome = placeBuilding(state, 'house', 14, rz - 1).building!;
  workerHome.houseTier = 2;
  workerHome.residents = 32;
  allocateWorkforce(state);
  recomputeCityFields(state);
  assert.equal(ftn.workers, 4, 'Fountain must draw 4 workers from global labor pool with no road');
  assert.ok(
    state.tiles[tileIndex(27, rz - 11, state.gridSize)].waterCoverage >= 60,
    'Staffed piped fountain must water surrounding tiles',
  );

  // 2. Fair Market Trader food delivery: front-row house (dz = -1) is NOT starved while back-row (dz = -2) eats!
  const frontHouse = placeBuilding(state, 'house', 22, rz - 1).building!;
  const backHouse = placeBuilding(state, 'house', 22, rz - 2).building!;
  frontHouse.houseTier = 1;
  frontHouse.residents = 8;
  frontHouse.foodStock = 0;
  backHouse.houseTier = 1;
  backHouse.residents = 8;
  backHouse.foodStock = 0;

  const mkt = placeBuilding(state, 'market', 20, rz - 2).building!;
  mkt.localInventory = { wheat: 1 }; // Scarce single unit of food!
  state.stockpile.wheat = 0;
  // Spawn a market trader directly at (22, rz) adjacent to frontHouse (dz=-1) and backHouse (dz=-2)
  state.walkers.push({
    id: 'w_fair_test',
    role: 'market_trader',
    x: 22,
    z: rz,
    targetX: 22,
    targetZ: rz,
    prevX: 21,
    prevZ: rz,
    homeBuildingId: mkt.id,
    speed: 2.25,
    stepsRemaining: 20,
    hp: 10,
    maxHp: 10,
    attack: 0,
    attackCooldown: 0,
    state: 'roaming',
  });
  stepSimulation(state, 0.05);
  assert.ok(
    frontHouse.foodStock > 0,
    'Front-row house right beside the road must receive scarce market food before back-row house',
  );

  // 3. Road-network Labor Seeker & commute efficiency degradation
  assert.equal(computeLaborEfficiency(8), 1.0);
  assert.ok(computeLaborEfficiency(24) < 0.85 && computeLaborEfficiency(24) > 0.7);
  assert.ok(computeLaborEfficiency(40) < 0.5 && computeLaborEfficiency(40) >= 0.35);

  // Place a nearby workplace vs a distant workplace along the Imperial Highway
  const nearShop = placeBuilding(state, 'pottery_workshop', 16, rz - 2).building!;
  const farShop = placeBuilding(state, 'pottery_workshop', 46, rz - 2).building!;
  assert.equal(farShop.hasLaborAccess, false, 'Newly placed distant workplace must wait for its labor_seeker');
  assert.ok(
    state.walkers.some((w) => w.role === 'labor_seeker' && w.homeBuildingId === farShop.id),
    'Placing a road-connected workplace must immediately dispatch a visible Labor Seeker walker',
  );
  for (let i = 0; i < 360 && !(nearShop.hasLaborAccess && farShop.hasLaborAccess); i++) {
    stepSimulation(state, 0.05);
  }
  assert.equal(nearShop.laborEfficiency, 1.0, 'Nearby workplace along road gets 100% labor efficiency');
  assert.ok(
    (farShop.laborDistance ?? 0) > 20 && (farShop.laborEfficiency ?? 1) < 0.88,
    `Distant workplace (${farShop.laborDistance} rd) must suffer road-network efficiency penalty (got ${farShop.laborEfficiency})`,
  );
  assert.ok(MAX_LABOR_WALK_STEPS >= 40);

  // 4. All 5 distinct Roman god curses enact unique penalties!
  const resetGods = () => {
    for (const g of Object.values(state.gods)) g.mood = 60;
  };

  // Ceres wrath -> spoils stored food
  resetGods();
  state.gods.ceres.mood = 10;
  state.stockpile.wheat = 50;
  applyDivineInterventions(state, true);
  assert.ok(state.stockpile.wheat < 50, 'Ceres wrath must spoil stored grain/food');

  // Mercury wrath -> ruins trade goods & drains denarii
  resetGods();
  state.gods.mercury.mood = 10;
  state.stockpile.pottery = 30;
  const denBeforeMerc = state.denarii;
  applyDivineInterventions(state, true);
  assert.ok(state.stockpile.pottery < 30 && state.denarii < denBeforeMerc, 'Mercury wrath must ruin trade goods & drain denarii');

  // Mars wrath -> corrodes weapons or weakens legions
  resetGods();
  state.gods.mars.mood = 10;
  state.stockpile.weapons = 20;
  const fort = placeBuilding(state, 'fort', 28, rz - 4).building!;
  const cohort = state.cohorts.find((c) => c.fortId === fort.id)!;
  cohort.morale = 90;
  applyDivineInterventions(state, true);
  assert.ok(cohort.morale < 90, 'Mars wrath must sap cohort morale');

  // Jupiter wrath -> thunderbolts slash Imperial Favor & ignite buildings
  resetGods();
  state.gods.jupiter.mood = 10;
  state.ratings.favor = 70;
  applyDivineInterventions(state, true);
  assert.ok(state.ratings.favor < 70, 'Jupiter wrath must slash Caesar’s Favor');

  // Venus wrath -> unleashes plague/unrest & drops residential happiness
  resetGods();
  state.gods.venus.mood = 10;
  workerHome.happiness = 85;
  applyDivineInterventions(state, true);
  assert.ok(workerHome.happiness < 85 && (workerHome.plagueSeverity ?? 0) > 0, 'Venus wrath must unleash plague and unrest');

  // 5. Buildings automatically orient their front face (+Z) toward adjacent roads (and coin-flip on corners)
  // Road runs East-West along z = rz:
  //   - Building north of road (z = rz - 1) has road on its South (+Z) -> rotation 0
  //   - Building south of road (z = rz + 1) has road on its North (-Z) -> rotation 2
  clearGrassPatch(state, 16, rz + 1, 8, 4);
  const northSideBldg = placeBuilding(state, 'prefecture', 19, rz - 1).building!;
  const southSideBldg = placeBuilding(state, 'prefecture', 19, rz + 1).building!;
  assert.equal(northSideBldg.rotation, 0, 'Building north of E-W road must face South (+Z, rot 0)');
  assert.equal(southSideBldg.rotation, 2, 'Building south of E-W road must face North (-Z, rot 2)');

  // Build a N-S side street at x = 21 going south -> building at (20, rz+2) faces East (+X, rot 1); (22, rz+2) faces West (-X, rot 3)
  placeBuilding(state, 'road', 21, rz + 1);
  placeBuilding(state, 'road', 21, rz + 2);
  placeBuilding(state, 'road', 21, rz + 3);
  assert.equal(computeRoadFacingRotation(state, 20, rz + 2, 1), 1, 'Building west of N-S road must face East (+X, rot 1)');
  assert.equal(computeRoadFacingRotation(state, 22, rz + 2, 1), 3, 'Building east of N-S road must face West (-X, rot 3)');
  const cornerRot = computeRoadFacingRotation(state, 20, rz + 1, 1);
  assert.ok(cornerRot === 1 || cornerRot === 2, `Corner building touching North & East roads must pick 1 or 2, got ${cornerRot}`);
});

test('Market doorstep access, fireproof reservoirs, 3 festival tiers, 12 housing tiers, 2x2 garden/plaza merge, compact file save, and stable employment', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 22, 8);
  clearGrassPatch(state, 16, rz + 1, 22, 8);

  // 1. 12 Housing Tiers progression check
  assert.equal(HOUSING_TIERS.length, 12, 'Must have 12 Caesar III housing tiers');
  assert.equal(MAX_HOUSING_TIER, 12);
  assert.equal(PATRICIAN_MIN_TIER, 10);
  assert.equal(HOUSING_TIERS[0].name, 'Small Tent');
  assert.equal(HOUSING_TIERS[11].name, 'Imperial Palace');

  // 2. Market directly across street from tents reliably delivers food & sets marketCoverage
  //    even while a Market Buyer is also active!
  const tent = placeBuilding(state, 'house', 19, rz - 1).building!;
  tent.houseTier = 1;
  tent.residents = 10;
  tent.foodStock = 0;
  const tent2 = placeBuilding(state, 'house', 20, rz - 1).building!;
  tent2.houseTier = 1;
  tent2.residents = 10;
  tent2.foodStock = 0;
  const mkt = placeBuilding(state, 'market', 19, rz + 1).building!;
  const gran = placeBuilding(state, 'granary', 23, rz + 1).building!;
  gran.localInventory = { wheat: 25 };
  state.stockpile.wheat = 25;
  mkt.localInventory = { wheat: 8 };
  grantLaborAccessForTest(state);
  assert.ok(mkt.workers > 0, 'Market next to tents must be staffed');
  mkt.walkerCooldown = 0;
  for (let i = 0; i < 40; i++) {
    stepSimulation(state, 0.25);
  }
  const tentTile = state.tiles[tileIndex(19, rz - 1, state.gridSize)];
  assert.equal(tentTile.marketCoverage, true, 'Tent directly across the street from a staffed Market must have market access');
  assert.ok(tent.foodStock > 0, 'Tent across the street from stocked Market must receive food');

  // 3. Reservoirs are strictly fireproof even right beside a burning building!
  const res = placeBuilding(state, 'reservoir', 28, rz - 4).building!;
  const burningHome = placeBuilding(state, 'house', 27, rz - 2).building!;
  burningHome.houseTier = 2;
  burningHome.residents = 8;
  burningHome.onFire = true;
  burningHome.fireRisk = 100;
  burningHome.hp = 60;
  res.fireRisk = 50;
  res.onFire = true;
  for (let i = 0; i < 20; i++) {
    stepSimulation(state, 0.1);
  }
  assert.equal(res.fireRisk, 0, 'Reservoir must always stay at 0% fire risk');
  assert.equal(res.onFire, false, 'Reservoir must never catch fire');

  // 4. Three Caesar III Festival Tiers (Small, Large, Grand) with escalating resource costs & rewards
  state.gods.jupiter.mood = 30;
  state.gods.jupiter.festivalCooldown = 0;
  state.stockpile.wheat = 0;
  state.stockpile.wine = 0;
  assert.equal(holdFestival(state, 'jupiter', 'large').ok, false, 'Large Festival must require stored Food');
  assert.equal(holdFestival(state, 'jupiter', 'grand').ok, false, 'Grand Festival must require Food & Wine');
  assert.equal(holdFestival(state, 'jupiter', 'small').ok, true, 'Small Festival only requires Denarii');
  assert.equal(state.gods.jupiter.mood, 30 + FESTIVAL_TIERS.small.moodGain);

  state.gods.ceres.mood = 30;
  state.gods.ceres.festivalCooldown = 0;
  state.stockpile.wheat = 25;
  state.stockpile.wine = 16;
  const denBeforeGrand = state.denarii;
  assert.equal(holdFestival(state, 'ceres', 'grand').ok, true, 'Grand Festival succeeds with Denarii + Food + Wine');
  assert.equal(state.gods.ceres.mood, 30 + FESTIVAL_TIERS.grand.moodGain);
  assert.equal(state.denarii, denBeforeGrand - FESTIVAL_TIERS.grand.cost);
  assert.equal(state.stockpile.wine, 16 - FESTIVAL_TIERS.grand.wineCost);

  // 5. 2x2 Garden & 2x2 Plaza Auto-Merging (and merged Plaza stays walkable!)
  placeBuilding(state, 'garden', 17, rz + 4);
  placeBuilding(state, 'garden', 18, rz + 4);
  placeBuilding(state, 'garden', 17, rz + 5);
  placeBuilding(state, 'garden', 18, rz + 5);
  const mergedGarden = state.buildings.find((b) => b.type === 'garden' && b.x === 17 && b.z === rz + 4);
  assert.ok(mergedGarden && mergedGarden.size === 2, 'Four 1x1 Gardens in a 2x2 square must merge into a 2x2 Grand Garden');
  assert.equal(state.tiles[tileIndex(18, rz + 5, state.gridSize)].buildingId, mergedGarden!.id);

  placeBuilding(state, 'road', 21, rz + 4);
  placeBuilding(state, 'road', 22, rz + 4);
  placeBuilding(state, 'road', 21, rz + 5);
  placeBuilding(state, 'road', 22, rz + 5);
  placeBuilding(state, 'plaza', 21, rz + 4);
  placeBuilding(state, 'plaza', 22, rz + 4);
  placeBuilding(state, 'plaza', 21, rz + 5);
  placeBuilding(state, 'plaza', 22, rz + 5);
  const mergedPlaza = state.buildings.find((b) => b.type === 'plaza' && b.x === 21 && b.z === rz + 4);
  assert.ok(mergedPlaza && mergedPlaza.size === 2, 'Four 1x1 Plazas in a 2x2 square must merge into a 2x2 Grand Plaza');
  assert.equal(state.tiles[tileIndex(22, rz + 5, state.gridSize)].buildingId, mergedPlaza!.id);

  // 6. Compact Save File Export & Import (50x+ smaller than raw tiles JSON & round-trips cleanly!)
  const rawSize = JSON.stringify(state).length;
  const exported = exportSaveFileJson(state);
  assert.ok(
    exported.json.length < rawSize * 0.25,
    `Compact save (${exported.json.length} B) must be dramatically smaller than raw state (${rawSize} B)`,
  );
  const imported = importSaveFileJson(exported.json);
  assert.ok(imported, 'Exported save JSON must import cleanly');
  assert.equal(imported!.denarii, state.denarii);
  assert.equal(imported!.buildings.length, state.buildings.length);
  assert.equal(imported!.tiles.length, state.gridSize * state.gridSize);

  // 7. Stable Employment Regression: buildings next to houses must NOT randomly drop to 0 workers
  //    when nearby houses upgrade to Patrician Villas OR during slight citywide labor shortages!
  const empState = createInitialGameState('tarraco');
  empState.screen = 'playing';
  empState.denarii = 15000;
  const erz = empState.entryPoint.z;
  clearGrassPatch(empState, 16, erz - 4, 16, 4);
  const plebHouse = placeBuilding(empState, 'house', 17, erz - 1).building!;
  plebHouse.houseTier = 4;
  plebHouse.residents = 30;
  const villa = placeBuilding(empState, 'house', 24, erz - 1).building!;
  villa.houseTier = PATRICIAN_MIN_TIER; // Patrician estate next to prefecture!
  villa.residents = 24;
  const p1 = placeBuilding(empState, 'prefecture', 25, erz - 1).building!;
  const p2 = placeBuilding(empState, 'prefecture', 26, erz - 1).building!;
  const p3 = placeBuilding(empState, 'prefecture', 27, erz - 1).building!;
  const p4 = placeBuilding(empState, 'prefecture', 28, erz - 1).building!;
  for (let i = 0; i < 160 && !(p1.hasLaborAccess && p2.hasLaborAccess && p3.hasLaborAccess && p4.hasLaborAccess); i++) {
    stepSimulation(empState, 0.05);
  }
  assert.equal(p1.hasLaborAccess, true, 'Prefecture next to Patrician Villa must retain road labor access');
  assert.ok(
    p1.workers > 0 && p2.workers > 0 && p3.workers > 0 && p4.workers > 0,
    `Under mild labor shortage (${empState.totalWorkforce}/${empState.totalJobsRequired}), proportional staffing must keep all nearby prefectures active instead of dropping trailing ones to 0 (${[p1.workers, p2.workers, p3.workers, p4.workers].join(',')})`,
  );
});

test('Regression: hostile razing Senate/wall with active walkers gives 0 refund and deducts storage', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 5000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 16, 12);

  // Senate is 5x5 at (20, rz - 4) occupying x=20..24; place warehouse at (26, rz - 4)
  const senate = placeBuilding(state, 'senate', 20, rz - 4).building!;
  senate.hp = 5;
  const wall = placeBuilding(state, 'wall', 19, rz - 4).building!;
  wall.hp = 5;
  const wh = placeBuilding(state, 'warehouse', 26, rz - 4).building!;
  wh.localInventory = { clay: 14 };
  state.stockpile.clay = 14;

  const denBefore = state.denarii;
  state.walkers.push(
    {
      id: 'raider_wall',
      role: 'raider',
      x: 18.4,
      z: rz - 4,
      prevX: 18.4,
      prevZ: rz - 4,
      targetX: 20,
      targetZ: rz - 4,
      speed: 1.5,
      hp: 80,
      maxHp: 80,
      attack: 20,
      attackCooldown: 0,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'raider_senate',
      role: 'raider',
      x: 20,
      z: rz - 3.5,
      prevX: 20,
      prevZ: rz - 3.5,
      targetX: 20,
      targetZ: rz - 4,
      speed: 1.5,
      hp: 80,
      maxHp: 80,
      attack: 20,
      attackCooldown: 0,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'bystander_citizen',
      role: 'immigrant',
      x: 22,
      z: rz,
      prevX: 22,
      prevZ: rz,
      targetX: 22,
      targetZ: rz,
      speed: 1,
      hp: 20,
      maxHp: 20,
      attack: 0,
      attackCooldown: 0,
      homeBuildingId: null,
      stepsRemaining: 10,
      state: 'roaming',
      thought: '',
    },
  );

  // Should never throw even though enemies splice buildings mid-iteration
  for (let i = 0; i < 4; i++) stepSimulation(state, 0.05);

  assert.equal(state.buildings.some((b) => b.id === wall.id), false, 'Breached wall must be removed');
  assert.equal(state.buildings.some((b) => b.id === senate.id), false, 'Razed senate must be removed');
  assert.ok(state.denarii <= denBefore, 'Enemy razing must never grant demolition refund Denarii');

  // Verify demolishing a stocked warehouse deducts its inventory from global stockpile
  const clayBefore = state.stockpile.clay;
  demolishTile(state, wh.x, wh.z);
  assert.equal(state.stockpile.clay, Math.max(0, clayBefore - 14), 'Demolishing stocked warehouse must deduct its clay from stockpile');
});

test('Regression: stepStorageTransfers dispatches physical cargo cart_pusher, conserves units, and respects capacity', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 10, 14, 14);
  for (let x = 16; x <= 28; x++) placeBuilding(state, 'road', x, rz + 1);

  const src = placeBuilding(state, 'warehouse', 17, rz - 2).building!;
  const dst = placeBuilding(state, 'warehouse', 22, rz - 2).building!;
  src.workers = 6;
  dst.workers = 6;
  src.laborAccessTimer = 180;
  dst.laborAccessTimer = 180;
  src.localInventory = { clay: 20 };
  const dstCap = BUILDINGS.warehouse.storageCapacity ?? 60;
  dst.localInventory = { marble: dstCap - 1 }; // Only 1 unit of room left!
  setStorageOrder(state, src.id, 'clay', 'empty');
  setStorageOrder(state, dst.id, 'clay', 'get');
  state.stockpile.clay = 20;
  state.stockpile.marble = dstCap - 1;

  // Step until transfer cart is dispatched (dst must STILL be empty before cart physically arrives!)
  let dispatchedCart: WalkerEntity | undefined;
  for (let i = 0; i < 40; i++) {
    stepSimulation(state, 0.05);
    dispatchedCart = state.walkers.find(
      (w) => w.role === 'cart_pusher' && w.homeBuildingId === src.id && w.carryingResource === 'clay',
    );
    if (dispatchedCart) break;
  }
  assert.ok(dispatchedCart, 'stepStorageTransfers must dispatch a physical clay-carrying cart_pusher');
  assert.equal(dispatchedCart!.cartTask, 'deliver_output', 'Transfer cart must use deliver_output task');
  assert.equal(dispatchedCart!.carryingAmount, 1, 'Transfer cart must carry only 1 unit matching spare room');
  assert.ok(
    dispatchedCart!.z >= src.z + (src.size ?? 3),
    'Transfer cart should spawn along the south perimeter road of the 3x3 warehouse',
  );
  assert.equal(dst.localInventory?.clay ?? 0, 0, 'Destination warehouse must remain empty until cart arrives');
  assert.equal(
    (src.localInventory.clay ?? 0) + (dispatchedCart!.carryingAmount ?? 0),
    20,
    'Clay in source + in-transit cart must stay conserved at 20',
  );

  // Step until cart physically reaches dst and unloads
  for (let i = 0; i < 160 && (dst.localInventory?.clay ?? 0) === 0; i++) {
    stepSimulation(state, 0.05);
  }
  const srcClay = src.localInventory.clay ?? 0;
  const dstInv = dst.localInventory ?? {};
  const dstClay = dstInv.clay ?? 0;
  assert.equal(dstClay, 1, 'Destination with 1 unit of spare room must receive exactly 1 unit on cart arrival');
  assert.equal(srcClay + dstClay, 20, 'Total clay across source and destination warehouses must stay conserved');
  assert.equal(state.stockpile.clay, 20, 'Global stockpile clay must restore to 20 once cart delivers');
  const dstTotal = Object.values(dstInv).reduce((s, v) => s + (v ?? 0), 0);
  assert.ok(dstTotal <= dstCap, `Destination warehouse must not exceed capacity ${dstCap}, got ${dstTotal}`);
});

test('Regression: withdrawFromStorage excludes market stalls and market_buyer does not duplicate stock', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 12, 10);

  const market = placeBuilding(state, 'market', 18, rz - 2).building!;
  const granary = placeBuilding(state, 'granary', 22, rz - 3).building!;
  market.localInventory = { wheat: 10 };
  granary.localInventory = { wheat: 3 };
  state.stockpile.wheat = 10;

  withdrawFromStorage(state, 'wheat', 5);
  assert.equal(market.localInventory.wheat, 10, 'Market stall inventory must remain untouched by withdrawFromStorage');
  assert.equal(granary.localInventory.wheat, 0, 'Granary inventory should be drained');

  // With only granary units counted in stockpile, withdrawFromStorage caps at 3 and never touches market
  granary.localInventory = { wheat: 3 };
  state.stockpile.wheat = 3;
  const got = withdrawFromStorage(state, 'wheat', 5);
  assert.equal(got, 3, 'withdrawFromStorage must return only the 3 units available in storage');
  assert.equal(market.localInventory.wheat, 10, 'Market stall inventory must remain untouched');
  assert.equal(granary.localInventory.wheat, 0, 'Granary inventory should be drained');
});

test('Regression: building-spawned civic walkers have finite numeric hp, maxHp, and attack', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 12, 10);
  for (let x = 16; x <= 26; x++) placeBuilding(state, 'road', x, rz - 1);

  const engPost = placeBuilding(state, 'engineer_post', 18, rz - 2).building!;
  const doctor = placeBuilding(state, 'clinic', 20, rz - 2).building!;
  const prefect = placeBuilding(state, 'prefecture', 22, rz - 2).building!;
  for (const b of [engPost, doctor, prefect]) {
    b.workers = BUILDINGS[b.type].workersRequired;
    b.walkerCooldown = 0;
  }

  for (let i = 0; i < 6; i++) stepSimulation(state, 0.1);

  for (const role of ['engineer', 'doctor', 'prefect'] as const) {
    const w = state.walkers.find((x) => x.role === role);
    assert.ok(w, `Expected ${role} walker to spawn`);
    assert.ok(Number.isFinite(w!.hp) && w!.hp > 0, `${role} hp must be finite positive number, got ${w!.hp}`);
    assert.ok(Number.isFinite(w!.maxHp) && w!.maxHp > 0, `${role} maxHp must be finite positive number, got ${w!.maxHp}`);
    assert.ok(Number.isFinite(w!.attack), `${role} attack must be finite number, got ${w!.attack}`);
  }
});

test('Regression: demolishing fishing_wharf removes its boat and unstaffed/burning wharves yield no fish', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const gs = state.gridSize;

  // Prepare a clean coastal strip: 2x2 wharf occupies (20..21, wz..wz+1), touching water along wz+2
  const wz = gs - 6;
  clearGrassPatch(state, 18, wz - 2, 6, 4);
  for (let x = 18; x <= 23; x++) {
    const wt = state.tiles[tileIndex(x, wz + 2, gs)];
    wt.terrain = 'water';
    wt.elevation = -0.4;
    wt.buildingId = null;
  }
  const wharfRes = placeBuilding(state, 'fishing_wharf', 20, wz);
  assert.equal(wharfRes.ok, true, `fishing_wharf should place cleanly: ${wharfRes.reason}`);
  const wharf = wharfRes.building!;
  state.maritime ??= [];
  const boat = state.maritime.find((m) => m.homeBuildingId === wharf.id);
  assert.ok(boat, 'Placing fishing_wharf must spawn a fishing_boat linked via homeBuildingId');

  // Unstaffed wharf produces zero fish when boat returns
  wharf.workers = 0;
  state.stockpile.fish = 0;
  boat!.phase = 'returning';
  boat!.x = boat!.homeX;
  boat!.z = boat!.homeZ;
  stepMaritime(state, 0.1);
  assert.equal(state.stockpile.fish, 0, 'Unstaffed wharf must not generate fish');

  // Burning wharf produces zero fish when boat returns
  wharf.workers = 4;
  wharf.onFire = true;
  boat!.phase = 'returning';
  boat!.x = boat!.homeX;
  boat!.z = boat!.homeZ;
  stepMaritime(state, 0.1);
  assert.equal(state.stockpile.fish, 0, 'Burning wharf must not generate fish');

  // Staffed healthy wharf unloads catch into outputBuffer (NOT directly into granary/stockpile!)
  wharf.onFire = false;
  wharf.workers = 6;
  wharf.outputBuffer = 0;
  boat!.phase = 'returning';
  boat!.x = boat!.homeX;
  boat!.z = boat!.homeZ;
  stepMaritime(state, 0.1);
  assert.equal(wharf.outputBuffer, 1, 'Staffed fishing_wharf must unload catch into outputBuffer');
  assert.equal(state.stockpile.fish, 0, 'Returning fishing boat must not teleport fish directly into storage');

  // Demolishing wharf removes its linked fishing boat
  demolishTile(state, wharf.x, wharf.z);
  assert.equal(
    (state.maritime ?? []).some((m) => m.id === boat!.id),
    false,
    'Demolishing fishing_wharf must remove its linked fishing_boat',
  );
});

test('Regression: watchtower salvage awarded once, burning watchtower holds fire, single cooldown tick', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 12, 10);

  const wt1 = placeBuilding(state, 'watchtower', 18, rz - 2).building!;
  const wt2 = placeBuilding(state, 'watchtower', 20, rz - 2).building!;
  const wtBurn = placeBuilding(state, 'watchtower', 22, rz - 2).building!;
  for (const w of [wt1, wt2, wtBurn]) {
    w.workers = 2;
    w.walkerCooldown = 0;
  }
  wtBurn.onFire = true;

  state.maritime = [
    {
      id: 'pirate_low',
      kind: 'pirate_galley',
      x: 19,
      z: rz - 2,
      homeX: 10,
      homeZ: rz - 2,
      targetX: 25,
      targetZ: rz - 2,
      heading: 0,
      phase: 'outbound',
      timer: 0,
      label: 'Pirate Galley',
      hp: 10,
    },
  ];
  const denBefore = state.denarii;
  stepSimulation(state, 0.05);
  assert.equal(state.denarii - denBefore, 90, 'Two watchtowers hitting one low-HP pirate must award +90 Dn salvage only once');
  assert.equal(
    state.combatProjectiles.filter((p) => p.fromX === wtBurn.x && p.fromZ === wtBurn.z).length,
    0,
    'Burning watchtower must not fire ballista bolts',
  );

  // Cooldown must tick once per frame (not double-ticked by civic walker loop)
  wt1.walkerCooldown = 1.0;
  wt2.walkerCooldown = 1.0;
  stepSimulation(state, 0.1);
  assert.ok(wt1.walkerCooldown >= 0.85, `Watchtower cooldown should drop ~0.1s per 0.1s step, got ${wt1.walkerCooldown}`);
});

test('Regression: grain_dole withdraws exactly 4 combined units and suspends cleanly without partial consumption', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 12, 10);
  const granary = placeBuilding(state, 'granary', 18, rz - 3).building!;
  granary.localInventory = { bread: 2, wheat: 3 };
  state.stockpile.bread = 2;
  state.stockpile.wheat = 3;
  state.activeEdicts = ['grain_dole'];
  state.dayProgress = 0.999; // cross monthly rollover (dayProgress >= 1)

  stepSimulation(state, 0.05);
  assert.equal((state.stockpile.bread ?? 0) + (state.stockpile.wheat ?? 0), 1, 'grain_dole must consume exactly 4 combined bread+wheat units');
  assert.equal(state.activeEdicts.includes('grain_dole'), true, 'grain_dole stays active after withdrawing 4 units');

  // Next month with only 3 combined units must suspend without eating partial grain
  granary.localInventory = { bread: 1, wheat: 2 };
  state.stockpile.bread = 1;
  state.stockpile.wheat = 2;
  state.dayProgress = 0.999;
  stepSimulation(state, 0.05);
  assert.equal(state.activeEdicts.includes('grain_dole'), false, 'grain_dole must suspend when bread + wheat < 4');
  assert.equal(state.stockpile.bread, 1, 'Suspended grain_dole must not consume partial bread');
  assert.equal(state.stockpile.wheat, 2, 'Suspended grain_dole must not consume partial wheat');
});

test('Regression: wild animal unfreezes when building placed on top, plague ignores vacant lots and clears 2x2 tiles', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 8, 12, 10);

  state.animals = [
    {
      id: 'sheep_trap',
      kind: 'sheep',
      x: 18.5,
      z: rz - 2.5,
      targetX: 18.5,
      targetZ: rz - 2.5,
      facing: 0,
      state: 'walk',
      timer: 5,
      speed: 0.9,
    },
  ];
  placeBuilding(state, 'garden', 18, rz - 3);
  for (let i = 0; i < 40; i++) stepSimulation(state, 0.05);
  const a = state.animals[0];
  const aTile = state.tiles[tileIndex(Math.floor(a.x), Math.floor(a.z), state.gridSize)];
  assert.equal(aTile.buildingId, null, 'Animal trapped under a new building must escape onto an open tile');

  // Plague must ignore vacant lots (houseTier === 0)
  placeBuilding(state, 'road', 20, rz - 2);
  const vacant = placeBuilding(state, 'house', 20, rz - 3).building!;
  vacant.houseTier = 0;
  triggerPlagueOutbreak(state);
  assert.equal((vacant.plagueSeverity ?? 0), 0, 'Vacant lot must not be struck by plague');

  // Plague clears plagueInfected on all 4 tiles of a 2x2 house
  const bigHouse = placeBuilding(state, 'house', 22, rz - 3).building!;
  bigHouse.houseTier = 10;
  bigHouse.size = 2;
  state.tiles[tileIndex(23, rz - 3, state.gridSize)].buildingId = bigHouse.id;
  state.tiles[tileIndex(22, rz - 2, state.gridSize)].buildingId = bigHouse.id;
  state.tiles[tileIndex(23, rz - 2, state.gridSize)].buildingId = bigHouse.id;
  bigHouse.plagueSeverity = 10;
  for (let dz = 0; dz < 2; dz++) {
    for (let dx = 0; dx < 2; dx++) {
      state.tiles[tileIndex(22 + dx, rz - 3 + dz, state.gridSize)].plagueInfected = true;
    }
  }
  state.tiles[tileIndex(22, rz - 3, state.gridSize)].healthCoverage = true;
  state.tiles[tileIndex(22, rz - 3, state.gridSize)].hospitalCoverage = true;
  for (let i = 0; i < 60; i++) stepSimulation(state, 0.1);
  if ((bigHouse.plagueSeverity ?? 0) === 0) {
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        assert.equal(
          state.tiles[tileIndex(22 + dx, rz - 3 + dz, state.gridSize)].plagueInfected,
          false,
          'Recovered 2x2 house must clear plagueInfected on every footprint tile',
        );
      }
    }
  }
});

test('Regression: wedge formation applies single multiplier, campaign does not resurrect tiny cohorts, taxRate 0 levies 0', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 16, rz - 10, 14, 14);
  for (let x = 16; x <= 28; x++) placeBuilding(state, 'road', x, rz - 1);

  const fort = placeBuilding(state, 'fort', 16, rz - 5).building!;
  state.stockpile.weapons = 20;
  const rec = recruitCohort(state, fort.id, 'hastati');
  assert.equal(rec.ok, true);
  const cohort = state.cohorts[0];
  setCohortFormation(state, cohort.id, 'wedge');
  assert.equal(cohort.formation, 'wedge');
  // Test dynamic formation multiplier on combat without double-stacking attack at spawn
  const legW = state.walkers.find((w) => w.role === 'legionary' && w.cohortId === cohort.id);
  if (legW) {
    assert.ok(legW.attack <= 25, `Wedge formation should not bake an extra spawn multiplier into walker.attack (got ${legW.attack})`);
  }

  // Tiny cohort (2 soldiers) sent on winning campaign must not resurrect above 2 soldiers
  state.stockpile.weapons = 0; // avoid immediate garrison weapon reinforcement on the same tick
  cohort.soldiers = 2;
  const camp = state.campaigns[0];
  camp.status = 'active';
  camp.progressSec = camp.durationSec;
  camp.enemyStrength = 0;
  camp.assignedCohortIds = [cohort.id];
  stepSimulation(state, 0.1);
  assert.ok(cohort.soldiers <= 2, `Winning campaign must not resurrect a 2-soldier cohort (got ${cohort.soldiers})`);

  // Tax rate 0 levies 0 Denarii
  const house = placeBuilding(state, 'house', 22, rz - 2).building!;
  house.houseTier = 4;
  house.residents = 30;
  house.taxPaidLastCycle = 0;
  state.taxRate = 0;
  const denBefore = state.denarii;
  state.walkers.push({
    id: 'tax_zero',
    role: 'tax_collector',
    x: 22,
    z: rz - 1,
    prevX: 22,
    prevZ: rz - 1,
    targetX: 22,
    targetZ: rz - 1,
    speed: 1,
    hp: 30,
    maxHp: 30,
    attack: 0,
    attackCooldown: 0,
    homeBuildingId: null,
    stepsRemaining: 5,
    state: 'roaming',
    thought: '',
  });
  stepSimulation(state, 0.1);
  assert.equal(house.taxPaidLastCycle, 0, 'Tax collector must collect 0 Dn when taxRate is 0');
  assert.equal(state.denarii, denBefore, 'Treasury must not increase from tax collector at taxRate 0');
});

test('Core mechanics: alert priority, defeat conditions, testudo damage reduction, rioter arrest, emperor request expiry', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 20000;
  const rz = state.entryPoint.z;
  clearGrassPatch(state, 14, rz - 10, 18, 12);

  // Add 7 unstaffed workshops (warnings) plus 1 burning house (critical)
  for (let i = 0; i < 7; i++) {
    const b = placeBuilding(state, 'prefecture', 14 + i, rz - 2).building!;
    b.workers = 0;
  }
  placeBuilding(state, 'road', 24, rz - 1);
  const fireB = placeBuilding(state, 'house', 24, rz - 2).building!;
  fireB.houseTier = 2;
  fireB.onFire = true;
  const alerts = getCityAlerts(state);
  assert.equal(alerts[0].severity, 'critical', 'Critical alerts must sort ahead of lower-severity worker warnings');

  // Testudo reduces incoming enemy damage by 30%
  const defState = createInitialGameState('tarraco');
  defState.screen = 'playing';
  defState.denarii = 20000;
  clearGrassPatch(defState, 16, defState.entryPoint.z - 8, 10, 10);
  const fort = placeBuilding(defState, 'fort', 16, defState.entryPoint.z - 5).building!;
  defState.stockpile.weapons = 10;
  recruitCohort(defState, fort.id, 'hastati');
  const tCoh = defState.cohorts[0];
  setCohortFormation(defState, tCoh.id, 'testudo');
  defState.walkers.push(
    {
      id: 'leg_test',
      role: 'legionary',
      x: 20,
      z: 20,
      prevX: 20,
      prevZ: 20,
      targetX: 20,
      targetZ: 20,
      speed: 1,
      hp: 100,
      maxHp: 100,
      attack: 10,
      attackCooldown: 5,
      homeBuildingId: null,
      cohortId: tCoh.id,
      stepsRemaining: 20,
      state: 'fighting',
      thought: '',
    },
    {
      id: 'raid_test',
      role: 'raider',
      x: 20.4,
      z: 20,
      prevX: 20.4,
      prevZ: 20,
      targetX: 20,
      targetZ: 20,
      speed: 1,
      hp: 100,
      maxHp: 100,
      attack: 20,
      attackCooldown: 0,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'fighting',
      thought: '',
    },
  );
  stepSimulation(defState, 0.05);
  const legAfter = defState.walkers.find((w) => w.id === 'leg_test')!;
  assert.equal(legAfter.hp, 86, 'Testudo formation should reduce 20 enemy attack to 14 (100 - 14 = 86)');

  // Rioter arrest by prefect
  defState.walkers.push(
    {
      id: 'pref_arr',
      role: 'prefect',
      x: 25,
      z: 25,
      prevX: 25,
      prevZ: 25,
      targetX: 25,
      targetZ: 25,
      speed: 1,
      hp: 50,
      maxHp: 50,
      attack: 8,
      attackCooldown: 0,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'riot_arr',
      role: 'rioter',
      x: 25.5,
      z: 25,
      prevX: 25.5,
      prevZ: 25,
      targetX: 25,
      targetZ: 25,
      speed: 1,
      hp: 30,
      maxHp: 30,
      attack: 6,
      attackCooldown: 5,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
  );
  stepSimulation(defState, 0.05);
  const rioterAfter = defState.walkers.find((w) => w.id === 'riot_arr');
  assert.ok(!rioterAfter || rioterAfter.koTimer !== undefined, 'Prefect must arrest adjacent rioter');

  // Emperor request expiration penalty
  const reqState = createInitialGameState('tarraco');
  reqState.screen = 'playing';
  reqState.denarii = 5000;
  reqState.ratings.favor = 50;
  reqState.emperorRequests = [
    {
      id: 'exp_req',
      title: 'Expired Grain Tribute',
      resource: 'wheat',
      amount: 10,
      daysRemaining: 20,
      rewardFavor: 8,
      penaltyFavor: 12,
      fulfilled: false,
    },
  ];
  reqState.dayProgress = 0.999;
  stepSimulation(reqState, 0.05);
  assert.ok(reqState.ratings.favor < 50, 'Expired emperor request must penalize Imperial Favor');

  // Defeat condition on low favor (evaluated on monthly tick)
  const lostState = createInitialGameState('tarraco');
  lostState.screen = 'playing';
  lostState.ratings.favor = 4;
  lostState.dayProgress = 0.999;
  stepSimulation(lostState, 0.05);
  assert.equal(lostState.screen, 'defeat', 'Favor <= 5 must trigger defeat');
  assert.equal(lostState.endSummary?.won, false);

  // Defeat condition on deep bankruptcy (evaluated on monthly tick when monthsInDebt >= 2)
  const bankState = createInitialGameState('tarraco');
  bankState.screen = 'playing';
  bankState.denarii = -2500;
  bankState.monthsInDebt = 1;
  bankState.dayProgress = 0.999;
  stepSimulation(bankState, 0.05);
  assert.equal(bankState.screen, 'defeat', 'Deep bankruptcy must trigger defeat');
});

test('Part C: criteria-driven gradual downgrade cascade, goods/service risks, fixed labor walk steps, and Patrician deficit alert', () => {
  // 1. Fixed labor walk steps across all map sizes (no map-size scaling)
  assert.equal(getMaxLaborWalkSteps(48), 44);
  assert.equal(getMaxLaborWalkSteps(64), 44);
  assert.equal(getMaxLaborWalkSteps(80), 44);
  assert.equal(getMaxLaborWalkSteps(96), 44);
  assert.equal(HOUSE_DOWNGRADE_GRACE_SEC, 12);
  assert.equal(HOUSE_DOWNGRADE_CASCADE_SEC, 6);

  // 2. Goods & service downgrade risks mirror current-tier criteria
  const st = createInitialGameState('tarraco');
  st.screen = 'playing';
  st.denarii = 20000;
  const rz = st.entryPoint.z;
  clearGrassPatch(st, 18, rz - 4, 8, 4);
  const h = placeBuilding(st, 'house', 20, rz - 1).building!;
  h.houseTier = 11; // Grand Villa
  h.residents = 12;
  h.happiness = 75;
  h.crimeRisk = 0;
  const risks = getHouseDowngradeRisks(st, h);
  assert.ok(risks.some((r) => r.includes('Fountain water')));
  assert.ok(risks.some((r) => r.includes('Pottery')));
  assert.ok(risks.some((r) => r.includes('Furniture')));
  assert.ok(risks.some((r) => r.includes('Olive Oil')));
  assert.ok(risks.some((r) => r.includes('Wine')));
  assert.ok(risks.some((r) => r.includes('School') || r.includes('Academy')));
  assert.ok(risks.some((r) => r.includes('Entertainment') || r.includes('Grand Venue')));

  // 3. Gradual cascade: first drop at 12s, next drop at 18s (6s later), stopping at highest tier whose criteria remain met
  const well = placeBuilding(st, 'well', 21, rz - 1).building!;
  assert.ok(well);
  h.houseTier = 5; // Medium Insula or higher requiring water + food + pottery (adjust below to match exact catalog)
  h.houseTier = 3; // Needs water + food + ... give water + food + appeal so Tier 2 holds
  h.foodStock = 80;
  h.foodTypes = ['bread'];
  h.potteryStock = 0;
  h.happiness = 80;
  const tile = st.tiles[tileIndex(20, rz - 1, st.gridSize)];
  tile.desirability = 40;
  recomputeCityFields(st);
  // Force sustained unmet criteria via wine/oil/pottery removal from Tier 9 -> 8 -> ...
  h.houseTier = 8;
  h.potteryStock = 50;
  h.furnitureStock = 0;
  h.oilStock = 0;
  h.wineStock = 0;
  // Step 11.9s (stepSimulation clamps rawDt to 0.05s) -> still Tier 8
  for (let i = 0; i < 238; i++) {
    h.foodStock = 80;
    h.potteryStock = 50;
    h.happiness = 80;
    st.tiles[tileIndex(20, rz - 1, st.gridSize)].desirability = 40;
    stepSimulation(st, 0.05);
  }
  assert.equal(h.houseTier, 8, 'Must hold tier during initial 12s grace');
  // Step +0.3s -> drops to Tier 7 at 12s
  for (let i = 0; i < 6; i++) {
    h.foodStock = 80;
    h.potteryStock = 50;
    h.happiness = 80;
    stepSimulation(st, 0.05);
  }
  assert.equal(h.houseTier, 7, 'Must downgrade 1 tier after 12s initial grace');
  // Step +5.5s -> still Tier 7 (cascade is 6s)
  for (let i = 0; i < 110; i++) {
    h.foodStock = 80;
    h.potteryStock = 50;
    h.happiness = 80;
    stepSimulation(st, 0.05);
  }
  assert.equal(h.houseTier, 7, 'Must wait 6s cascade before second tier drop');
  // Step +0.6s -> drops to Tier 6 at +6.1s
  for (let i = 0; i < 12; i++) {
    h.foodStock = 80;
    h.potteryStock = 50;
    h.happiness = 80;
    stepSimulation(st, 0.05);
  }
  assert.equal(h.houseTier, 6, 'Must downgrade second tier after 6s cascade');

  // 4. Patrician labor deficit alert when villas exist and required jobs exceed workforce
  const ps = createInitialGameState('tarraco');
  ps.screen = 'playing';
  ps.denarii = 10000;
  clearGrassPatch(ps, 18, ps.entryPoint.z - 4, 8, 4);
  const villa = placeBuilding(ps, 'house', 20, ps.entryPoint.z - 1).building!;
  villa.houseTier = PATRICIAN_MIN_TIER;
  villa.residents = 10;
  placeBuilding(ps, 'prefecture', 21, ps.entryPoint.z - 1);
  allocateWorkforce(ps);
  const alerts = getCityAlerts(ps);
  assert.ok(alerts.some((a) => a.id === 'patrician_labor_deficit'), 'Should emit Patrician labor deficit warning');
});

test('Part D: reservoirs set reservoirPiped only, zero passive collapse with earthquake damage, and bidirectional perpendicular aqueduct-road crossings', () => {
  const st = createInitialGameState('tarraco');
  st.screen = 'playing';
  st.denarii = 25000;
  clearGrassPatch(st, 10, 6, 30, 16);
  st.tiles[tileIndex(12, 11, st.gridSize)].terrain = 'water';

  // 1. Watered reservoir sets reservoirPiped=true within radius 10 and leaves waterCoverage=0
  assert.equal(BUILDINGS.reservoir.serviceRadius, 10);
  const res = placeBuilding(st, 'reservoir', 13, 10).building!; // center (14, 11)
  recomputeCityFields(st);
  assert.equal(res.watered, true);
  const pipeTile = st.tiles[tileIndex(20, 11, st.gridSize)];
  assert.equal(pipeTile.reservoirPiped, true, 'Tiles within 10 of watered reservoir must set reservoirPiped');
  assert.equal(pipeTile.waterCoverage, 0, 'Reservoir must NOT grant house drinking waterCoverage directly');

  // 2. Zero passive collapse risk on reservoir/aqueduct/fountain over 120s, yet earthquakes still damage & raise collapseRisk
  const aq1 = placeBuilding(st, 'aqueduct', 16, 11).building!;
  const aq2 = placeBuilding(st, 'aqueduct', 17, 11).building!;
  const aq3 = placeBuilding(st, 'aqueduct', 18, 11).building!;
  const ftn = placeBuilding(st, 'fountain', 20, 12).building!;
  assert.equal(BUILDINGS.reservoir.collapseRiskRate, 0);
  assert.equal(BUILDINGS.aqueduct.collapseRiskRate, 0);
  assert.equal(BUILDINGS.fountain.collapseRiskRate, 0);

  for (let i = 0; i < 600; i++) stepSimulation(st, 0.05); // 30s
  assert.equal(res.collapseRisk, 0);
  assert.equal(aq1.collapseRisk, 0);
  assert.equal(ftn.collapseRisk, 0);

  const resHpBefore = res.hp;
  triggerEarthquake(st);
  assert.ok(res.hp < resHpBefore, 'Earthquake must still damage reservoir HP');
  assert.equal(res.collapseRisk, 24, 'Earthquake must still raise reservoir collapseRisk');
  assert.equal(aq1.collapseRisk, 24, 'Earthquake must still damage aqueduct');
  assert.equal(ftn.collapseRisk, 24, 'Earthquake must still damage fountain');

  // 3. Bidirectional perpendicular crossings: build road across straight E-W aqueduct (17, 11)
  assert.equal(placeBuilding(st, 'road', 17, 10).ok, true);
  assert.equal(placeBuilding(st, 'road', 17, 12).ok, true);
  const crossOk = placeBuilding(st, 'road', 17, 11);
  assert.equal(crossOk.ok, true, 'Straight N-S road must be allowed to cross straight E-W aqueduct');
  const crossTile = st.tiles[tileIndex(17, 11, st.gridSize)];
  assert.equal(crossTile.hasAqueduct, true, 'Crossing tile must preserve hasAqueduct=true');
  assert.equal(crossOk.building?.type, 'road');
  recomputeCityFields(st);
  assert.equal(crossTile.aqueductPowered, true, 'Water must keep flowing across road-under-aqueduct crossing');

  // Reject parallel road running along aqueduct axis (18, 11 is E-W aqueduct)
  assert.equal(placeBuilding(st, 'road', 18, 11).ok, false, 'Road parallel to aqueduct must be rejected');

  // Reject bending road at existing crossing (17, 11) or bending aqueduct at crossing
  assert.equal(placeBuilding(st, 'road', 16, 11).ok, false, 'Cannot bend road onto aqueduct at crossing');
  assert.equal(placeBuilding(st, 'aqueduct', 17, 10).ok, false, 'Cannot turn aqueduct parallel along road at crossing');

  // Reject building aqueduct lengthwise along a straight E-W road (x=24..26, z=15)
  assert.equal(placeBuilding(st, 'road', 24, 15).ok, true);
  assert.equal(placeBuilding(st, 'road', 25, 15).ok, true);
  assert.equal(placeBuilding(st, 'road', 26, 15).ok, true);
  assert.equal(placeBuilding(st, 'aqueduct', 24, 15).ok, true, 'First perpendicular crossing tile allowed');
  assert.equal(placeBuilding(st, 'aqueduct', 25, 15).ok, false, 'Parallel aqueduct running down E-W road must be rejected');

  // Reject placing aqueduct on a road corner (x=26, z=15..16)
  assert.equal(placeBuilding(st, 'road', 26, 16).ok, true);
  assert.equal(placeBuilding(st, 'aqueduct', 26, 15).ok, false, 'Aqueduct on road corner must be rejected');
  assert.ok(aq2 && aq3);
});

test('Part F: authentic road-BFS immigration (no ghost settling or upgrade population) and fleeing emigrant walkers', () => {
  // 1. Disconnected Vacant Lot next to an isolated road does NOT auto-settle over 30s
  const iso = createInitialGameState('tarraco');
  iso.screen = 'playing';
  iso.denarii = 15000;
  clearGrassPatch(iso, 14, 6, 8, 6);
  placeBuilding(iso, 'road', 16, 8);
  placeBuilding(iso, 'road', 17, 8);
  const isoLot = placeBuilding(iso, 'house', 16, 7).building!;
  assert.equal(isoLot.houseTier, 0);
  for (let i = 0; i < 600; i++) stepSimulation(iso, 0.05); // 30s
  assert.equal(isoLot.houseTier, 0, 'Disconnected vacant lot must never auto-settle without highway access');
  assert.equal(isoLot.residents, 0);

  // 2. House upgrade (Tier 1 -> Tier 2) does NOT auto-add residents; immigrants fill the new room
  const up = createInitialGameState('tarraco');
  up.screen = 'playing';
  up.denarii = 15000;
  const rz = up.entryPoint.z;
  clearGrassPatch(up, 18, rz - 5, 10, 5);
  const h = placeBuilding(up, 'house', 20, rz - 1).building!;
  placeBuilding(up, 'well', 21, rz - 1);
  h.houseTier = 1;
  h.residents = 4;
  h.foodStock = 40;
  h.foodTypes = ['bread'];
  h.happiness = 75;
  recomputeCityFields(up);
  stepSimulation(up, 0.05);
  assert.equal(h.houseTier, 2, 'Well + food must upgrade house from Tier 1 to Tier 2');
  assert.equal(h.residents, 4, 'Upgrading must NOT auto-add residents immediately');

  // Step simulation so real immigrant walkers walk from entryPoint along the road to fill the house
  for (let i = 0; i < 400; i++) {
    h.foodStock = 40;
    h.happiness = 75;
    stepSimulation(up, 0.05);
  }
  assert.ok(h.residents > 4, `Immigrant walkers must arrive along the highway to fill upgraded house (got ${h.residents})`);

  // 3. Downgrade emigration spawns emigrant walker routing toward exitPoint and despawning on arrival
  const em = createInitialGameState('tarraco');
  em.screen = 'playing';
  em.denarii = 15000;
  const ez = em.entryPoint.z;
  clearGrassPatch(em, 18, ez - 5, 10, 5);
  const eh = placeBuilding(em, 'house', 20, ez - 1).building!;
  eh.houseTier = 4;
  const cap4 = getHouseMaxResidents(eh);
  const cap3 = getHouseMaxResidents({ ...eh, houseTier: 3 });
  eh.residents = cap4;
  eh.foodStock = 0;
  eh.happiness = 60;
  recomputeCityFields(em);
  for (let i = 0; i < 250; i++) {
    stepSimulation(em, 0.05); // 12.5s -> downgrades Tier 4 -> Tier 3
    if (eh.houseTier === 3) break;
  }
  assert.equal(eh.houseTier, 3);
  assert.equal(eh.residents, cap3, 'Downgrade must clamp residents to lower tier cap');
  const emigrant = em.walkers.find((w) => w.role === 'emigrant');
  assert.ok(emigrant, 'Downgrading with excess residents must spawn an emigrant walker');
  assert.equal(emigrant.partySize, cap4 - cap3);
  const nextStep = chooseNextRoadTile(em, emigrant);
  assert.ok(nextStep && nextStep.x >= emigrant.x, 'Emigrant must route along road toward exitPoint (+X)');
  for (let i = 0; i < 600; i++) stepSimulation(em, 0.05);
  assert.ok(!em.walkers.includes(emigrant), 'Emigrant must despawn cleanly upon reaching exitPoint');

  // 4. Demolishing a populated house spawns fleeing emigrants
  const dem = createInitialGameState('tarraco');
  dem.screen = 'playing';
  dem.denarii = 10000;
  clearGrassPatch(dem, 18, dem.entryPoint.z - 4, 8, 4);
  const dh = placeBuilding(dem, 'house', 20, dem.entryPoint.z - 1).building!;
  dh.houseTier = 1;
  dh.residents = 5;
  demolishTile(dem, 20, dem.entryPoint.z - 1);
  assert.ok(dem.walkers.some((w) => w.role === 'emigrant' && w.partySize === 5), 'Demolishing populated house must spawn emigrants');
});

test('Devolved 2x2 Patrician estates step down 12->11->10, split into four 1x1 houses at Tier 9, and auto-repair legacy saves', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 25000;
  const ez = s.entryPoint.z;
  clearGrassPatch(s, 18, ez - 4, 10, 4);
  const pref = placeBuilding(s, 'prefecture', 23, ez - 1).building!;
  const h00 = placeBuilding(s, 'house', 20, ez - 2).building!;
  const h10 = placeBuilding(s, 'house', 21, ez - 2).building!;
  const h01 = placeBuilding(s, 'house', 20, ez - 1).building!;
  const h11 = placeBuilding(s, 'house', 21, ez - 1).building!;
  for (const h of [h00, h10, h01, h11]) {
    h.houseTier = PATRICIAN_MIN_TIER;
    h.residents = 34;
    h.happiness = 75;
  }
  assert.equal(tryMergePatricianEstates(s), true, 'Four Tier 10 houses should merge into a 2x2 estate');
  const estate = s.buildings.find((b) => b.id === h00.id)!;
  assert.equal(estate.size, 2);

  // Promote to Tier 12 Imperial Palace at full capacity and strip requirements
  estate.houseTier = MAX_HOUSING_TIER;
  estate.residents = getHouseMaxResidents(estate); // 288
  estate.foodStock = 0;
  estate.foodTypes = [];
  estate.potteryStock = 0;
  estate.furnitureStock = 0;
  estate.oilStock = 0;
  estate.wineStock = 0;
  recomputeCityFields(s);
  allocateWorkforce(s);
  const workersBeforeSplit = s.demographics.workerCount;
  assert.equal(pref.workers, 0, 'Patrician estate alone must not supply plebeian workers');

  // 12 -> 11 (remains 2x2 Grand Villa, sheds excess residents as emigrants)
  const cap12 = getHouseMaxResidents(estate);
  const cap11 = getHouseMaxResidents({ ...estate, houseTier: 11 });
  const tierOf = (b: { houseTier: number }) => b.houseTier;
  for (let i = 0; i < 250; i++) {
    stepSimulation(s, 0.05);
    if (tierOf(estate) === 11) break;
  }
  assert.equal(tierOf(estate), 11, 'Imperial Palace should devolve to Grand Villa');
  assert.equal(estate.size, 2, 'Grand Villa must remain 2x2');
  assert.equal(estate.residents, cap11);
  assert.ok(
    s.walkers.some((w) => w.role === 'emigrant' && w.partySize === cap12 - cap11),
    'Devolving Tier 12 -> 11 must spawn emigrants for excess residents',
  );

  // 11 -> 10 (remains 2x2 Small Villa, sheds excess residents as emigrants)
  const cap10 = getHouseMaxResidents({ ...estate, houseTier: 10 });
  for (let i = 0; i < 140; i++) {
    stepSimulation(s, 0.05);
    if (tierOf(estate) === 10) break;
  }
  assert.equal(tierOf(estate), 10, 'Grand Villa should devolve to Small Villa');
  assert.equal(estate.size, 2, 'Small Villa must remain 2x2');
  assert.equal(estate.residents, cap10);
  estate.potteryStock = 42;
  estate.foodStock = 30;
  estate.foodTypes = ['bread', 'fruit'];

  // 10 -> 9 (splits into four 1x1 Grand Insulae and restores plebeian workforce!)
  for (let i = 0; i < 140; i++) {
    stepSimulation(s, 0.05);
    if (tierOf(estate) === 9) break;
  }
  assert.equal(tierOf(estate), 9, 'Small Villa should devolve to Grand Insula');
  const coords: [number, number][] = [
    [20, ez - 2],
    [21, ez - 2],
    [20, ez - 1],
    [21, ez - 1],
  ];
  const ids = new Set<string>();
  let totalRes = 0;
  for (const [cx, cz] of coords) {
    const bid = s.tiles[tileIndex(cx, cz, s.gridSize)].buildingId;
    assert.ok(bid, `Tile (${cx}, ${cz}) must have a house after split`);
    ids.add(bid);
    const sh = s.buildings.find((b) => b.id === bid)!;
    assert.equal(sh.type, 'house');
    assert.equal(sh.size, 1, 'Split house must be 1x1');
    assert.equal(sh.houseTier, 9, 'Split house must be Tier 9');
    assert.ok(
      Math.abs(sh.potteryStock - estate.potteryStock) < 0.01 && sh.potteryStock > 35 && sh.potteryStock <= 42,
      `Pottery stock should carry over from estate (got ${sh.potteryStock}, estate ${estate.potteryStock})`,
    );
    assert.ok(sh.foodTypes.length >= 1, 'Split house should preserve remaining foodTypes');
    assert.deepEqual(sh.foodTypes, estate.foodTypes, 'Split house foodTypes should match estate foodTypes');
    totalRes += sh.residents;
  }
  assert.equal(ids.size, 4, 'All 4 footprint tiles must hold distinct 1x1 house entities');
  assert.equal(totalRes, cap10, 'Splitting from Tier 10 (136 cap) into four Tier 9 (224 total cap) must conserve residents');
  assert.ok(s.demographics.workerCount > workersBeforeSplit, 'Splitting into Tier 9 plebeians must restore labor pool');

  // Verify independent foodTypes arrays (mutating one does not mutate siblings)
  const splitHouses = [...ids].map((id) => s.buildings.find((b) => b.id === id)!);
  splitHouses[0].foodTypes.push('meat');
  assert.equal(splitHouses[1].foodTypes.includes('meat'), false, 'Split house foodTypes arrays must not be shared');

  // Verify split houses continue cascading to Tier 8 on subsequent ticks
  for (let i = 0; i < 140; i++) {
    stepSimulation(s, 0.05);
    if (splitHouses.every((h) => h.houseTier <= 8)) break;
  }
  assert.ok(splitHouses.every((h) => h.houseTier === 8), 'Split 1x1 houses must continue cascading down together');

  // Allow the nearby prefecture's physical labor seeker (which wandered down the highway while the estate was Patrician) to walk back and staff the prefecture
  for (let i = 0; i < 200 && pref.workers === 0; i++) stepSimulation(s, 0.05);
  assert.ok(pref.workers > 0, 'Restored plebeian workers should staff the nearby prefecture');

  // Legacy save auto-repair: a saved 2x2 Tier 4 house must auto-split into four 1x1 Tier 4 houses on load
  const legacy = createInitialGameState('tarraco');
  legacy.screen = 'playing';
  legacy.denarii = 15000;
  const lz = legacy.entryPoint.z;
  clearGrassPatch(legacy, 18, lz - 4, 8, 4);
  const lh00 = placeBuilding(legacy, 'house', 20, lz - 2).building!;
  const lh10 = placeBuilding(legacy, 'house', 21, lz - 2).building!;
  const lh01 = placeBuilding(legacy, 'house', 20, lz - 1).building!;
  const lh11 = placeBuilding(legacy, 'house', 21, lz - 1).building!;
  for (const h of [lh00, lh10, lh01, lh11]) h.houseTier = PATRICIAN_MIN_TIER;
  assert.equal(tryMergePatricianEstates(legacy), true);
  const legacyEstate = legacy.buildings.find((b) => b.id === lh00.id)!;
  legacyEstate.houseTier = 4;
  legacyEstate.size = 2;
  legacyEstate.residents = 100; // exceeds 4 * cap4 (4 * 18 = 72)

  const { json } = exportSaveFileJson(legacy, 'legacy-devolved');
  const loaded = importSaveFileJson(json);
  assert.ok(loaded, 'Legacy save JSON should import cleanly');
  const loadedState: GameState = loaded;
  const cap4 = HOUSING_TIERS[3].maxResidents;
  const loadedIds = new Set<string>();
  let loadedRes = 0;
  for (const [cx, cz] of [
    [20, lz - 2],
    [21, lz - 2],
    [20, lz - 1],
    [21, lz - 1],
  ] as [number, number][]) {
    const bid = loadedState.tiles[tileIndex(cx, cz, loadedState.gridSize)].buildingId;
    assert.ok(bid, `Loaded tile (${cx}, ${cz}) must have a house`);
    loadedIds.add(bid);
    const sh = loadedState.buildings.find((b) => b.id === bid)!;
    assert.equal(sh.size, 1, 'Loaded legacy devolved house must auto-split to 1x1');
    assert.equal(sh.houseTier, 4);
    assert.equal(sh.residents, cap4);
    loadedRes += sh.residents;
  }
  assert.equal(loadedIds.size, 4);
  assert.equal(loadedRes, cap4 * 4);
});

test('Entertainment training schools supply venues only and never grant entertainment coverage, happiness, or standalone culture', () => {
  // 1. All four feeder schools must have serviceRadius === 0 (venues keep their radii)
  for (const schoolType of ['actor_colony', 'gladiator_school', 'lion_house', 'chariot_maker'] as const) {
    assert.equal(BUILDINGS[schoolType].serviceRadius, 0, `${schoolType} must have serviceRadius === 0`);
  }
  assert.ok(BUILDINGS.theater.serviceRadius > 0);
  assert.ok(BUILDINGS.amphitheater.serviceRadius > 0);
  assert.ok(BUILDINGS.colosseum.serviceRadius > 0);
  assert.ok(BUILDINGS.hippodrome.serviceRadius > 0);

  // 2. Standalone staffed schools beside houses with NO venues grant zero coverage, spawn no walkers, and give 0 culture
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const rz = s.entryPoint.z;
  clearGrassPatch(s, 14, rz - 8, 26, 8);
  // Ensure no pre-existing civic/culture buildings skew the monthly culture rating assertion
  const baseCultureTypes = new Set(['temple', 'oracle', 'bathhouse', 'clinic', 'barber', 'hospital', 'school', 'academy', 'theater', 'amphitheater', 'colosseum', 'hippodrome', 'monument', 'triumphal_arch', 'forum', 'senate']);
  s.buildings = s.buildings.filter((b) => !baseCultureTypes.has(b.type));

  const house = placeBuilding(s, 'house', 19, rz - 1).building!;
  house.houseTier = 5;
  house.residents = 24;
  house.happiness = 50;
  house.foodStock = 40;
  house.foodTypes = ['bread'];
  house.potteryStock = 30;

  // Extra plebeian houses so every school is fully staffed
  const workerHouse = placeBuilding(s, 'house', 35, rz - 1).building!;
  workerHouse.houseTier = 9;
  workerHouse.residents = 56;
  const workerHouse2 = placeBuilding(s, 'house', 36, rz - 1).building!;
  workerHouse2.houseTier = 9;
  workerHouse2.residents = 56;

  const actorColony = placeBuilding(s, 'actor_colony', 20, rz - 1).building!;
  const gladSchool = placeBuilding(s, 'gladiator_school', 21, rz - 2).building!;
  const lionHouse = placeBuilding(s, 'lion_house', 23, rz - 2).building!;
  const chariotMaker = placeBuilding(s, 'chariot_maker', 25, rz - 2).building!;
  for (const sc of [actorColony, gladSchool, lionHouse, chariotMaker]) {
    sc.walkerCooldown = 0.05;
  }

  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  assert.ok(actorColony.workers >= 2 && gladSchool.workers >= 2 && lionHouse.workers >= 2 && chariotMaker.workers >= 2);

  const ht = s.tiles[tileIndex(house.x, house.z, s.gridSize)];
  assert.equal(ht.entertainmentCoverage, false, 'Schools alone must not give direct entertainmentCoverage');
  assert.equal(ht.grandEntertainmentCoverage, false, 'Schools alone must not give direct grandEntertainmentCoverage');

  // Step several seconds -> schools with no venues must not spawn performer walkers
  for (let i = 0; i < 80; i++) stepSimulation(s, 0.05);
  assert.equal(
    s.walkers.some((w) => w.role === 'actor' || w.role === 'gladiator' || w.role === 'lion_tamer'),
    false,
    'Schools must not spawn performer walkers when no matching venue exists',
  );
  assert.equal(ht.entertainmentCoverage, false);
  assert.equal(ht.grandEntertainmentCoverage, false);

  // Trigger monthly tick -> standalone schools award 0 culture rating
  s.ratings.culture = 0;
  s.dayProgress = 0.999;
  stepSimulation(s, 0.05);
  assert.equal(s.ratings.culture, 0, 'Standalone entertainment schools must award 0 culture rating');

  // 3. Even if a walker whose homeBuildingId is one of the 4 schools walks beside houses, it grants zero coverage or happiness
  const schoolWalkerCases: [string, WalkerEntity['role']][] = [
    [actorColony.id, 'actor'],
    [gladSchool.id, 'gladiator'],
    [lionHouse.id, 'lion_tamer'],
    [chariotMaker.id, 'actor'],
  ];
  house.happiness = 60;
  stepSimulation(s, 0.05);
  const baselineHappy = house.happiness;
  for (const [homeId, role] of schoolWalkerCases) {
    house.happiness = 60;
    ht.serviceTimers = undefined;
    ht.entertainmentCoverage = false;
    ht.grandEntertainmentCoverage = false;
    s.walkers.push({
      id: `test_school_${homeId}`,
      role,
      x: house.x,
      z: rz,
      targetX: house.x,
      targetZ: rz,
      prevX: house.x - 1,
      prevZ: rz,
      homeBuildingId: homeId,
      speed: 1.5,
      stepsRemaining: 20,
      state: 'roaming',
      hp: 100,
      maxHp: 100,
      attack: 0,
      attackCooldown: 0,
    });
    // Step enough for the walker to tick onto the next road tile beside the house
    stepSimulation(s, 0.05);
    assert.equal(ht.entertainmentCoverage, false, `${role} from ${homeId} must not grant entertainmentCoverage`);
    assert.equal(ht.grandEntertainmentCoverage, false, `${role} from ${homeId} must not grant grandEntertainmentCoverage`);
    assert.ok(
      house.happiness <= baselineHappy + 0.05,
      `${role} from ${homeId} must not boost house happiness (got ${house.happiness}, baseline ${baselineHappy})`,
    );
    s.walkers = s.walkers.filter((w) => w.id !== `test_school_${homeId}`);
  }

  // 4. Adding a staffed Theater beside Actor Colony grants entertainmentCoverage (not grand); Colosseum grants both
  //    ONLY after school walkers physically walk along roads and arrive at each venue
  const isReady = (b: BuildingEntity) => Boolean(b.feederReady);
  const theater = placeBuilding(s, 'theater', 15, rz - 3).building!;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  theater.workers = BUILDINGS.theater.workersRequired;
  actorColony.walkerCooldown = 0.05;
  recomputeCityFields(s);
  assert.equal(isReady(theater), false, 'Theater must stay unready before Actor Colony walker arrives');
  assert.equal(ht.entertainmentCoverage, false, 'Unsupplied Theater must not grant entertainmentCoverage');
  for (let i = 0; i < 240 && !isReady(theater); i++) {
    stepSimulation(s, 0.05);
  }
  assert.equal(isReady(theater), true, 'Theater must become feederReady after Actor Colony walker arrives');
  assert.equal(ht.entertainmentCoverage, true, 'Supplied Theater must cover nearby house');
  assert.equal(ht.grandEntertainmentCoverage, false, 'Theater alone must not grant grandEntertainmentCoverage');

  const colosseum = placeBuilding(s, 'colosseum', 28, rz - 5).building!;
  const colHouse = placeBuilding(s, 'house', 33, rz - 1).building!;
  colHouse.houseTier = 5;
  colHouse.residents = 24;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  colosseum.workers = BUILDINGS.colosseum.workersRequired;
  gladSchool.walkerCooldown = 0.05;
  lionHouse.walkerCooldown = 0.05;
  recomputeCityFields(s);
  assert.equal(isReady(colosseum), false, 'Colosseum must stay unready before Gladiator & Lion walkers arrive');
  for (let i = 0; i < 320 && !isReady(colosseum); i++) {
    stepSimulation(s, 0.05);
  }
  assert.equal(isReady(colosseum), true, 'Colosseum must become feederReady after Gladiator School + Lion House walkers arrive');
  const ct = s.tiles[tileIndex(colHouse.x, colHouse.z, s.gridSize)];
  assert.equal(ct.entertainmentCoverage, true, 'Staffed Colosseum must grant entertainmentCoverage');
  assert.equal(ct.grandEntertainmentCoverage, true, 'Staffed Colosseum must grant grandEntertainmentCoverage');
});

test('Maritime ships follow water-only routes along rivers and coasts, skip landlocked lakes, and clean up stranded legacy ships', () => {
  const assertRouteAndVoyageOnWater = (
    state: GameState,
    label: string,
    shipKind: 'galley' | 'pirate_galley',
    harborX: number,
    harborZ: number,
    expectedRoute: { x: number; z: number }[],
  ) => {
    const start = expectedRoute[0];
    assert.ok(
      start.x === 0 || start.x === state.gridSize - 1 || start.z === 0 || start.z === state.gridSize - 1,
      `${label}: route must start at a map edge water tile (got ${start.x},${start.z})`,
    );
    const end = expectedRoute[expectedRoute.length - 1];
    assert.ok(isNavigableWaterTile(state, end.x, end.z), `${label}: dock waypoint must be navigable water`);
    const dxFoot = Math.max(0, harborX - end.x, end.x - (harborX + 1));
    const dzFoot = Math.max(0, harborZ - end.z, end.z - (harborZ + 1));
    assert.ok(Math.max(dxFoot, dzFoot) <= 3, `${label}: dock waypoint must be within 3 tiles of harbor`);

    const ship = state.maritime.find((m) => m.kind === shipKind);
    assert.ok(ship, `${label}: expected spawned ${shipKind}`);
    let sawDocked = false;
    let sawReturning = false;
    for (let step = 0; step < 2500; step++) {
      const rx = Math.round(ship.x);
      const rz = Math.round(ship.z);
      assert.equal(
        isNavigableWaterTile(state, rx, rz),
        true,
        `${label}: ${shipKind} drifted onto non-water tile (${rx},${rz}) at (${ship.x.toFixed(2)},${ship.z.toFixed(2)}) during ${ship.phase}`,
      );
      if (ship.phase === 'docked') sawDocked = true;
      if (ship.phase === 'returning') sawReturning = true;
      stepMaritime(state, 0.2);
      if (!state.maritime.includes(ship)) break;
    }
    assert.equal(sawDocked, true, `${label}: ${shipKind} must dock at harbor`);
    assert.equal(sawReturning, true, `${label}: ${shipKind} must return along waterway`);
    assert.equal(state.maritime.includes(ship), false, `${label}: ${shipKind} must despawn at map edge`);
  };

  // 1. Tarraco riverbank harbor (trade galley navigates strictly along the river, including under the highway bridge)
  const tarraco = createInitialGameState('tarraco');
  tarraco.screen = 'playing';
  tarraco.denarii = 50000;
  const riverSpot = tarraco.tiles.find(
    (t) =>
      t.z >= tarraco.entryPoint.z + 1 &&
      t.z < tarraco.gridSize * 0.6 &&
      t.x < tarraco.gridSize * 0.45 &&
      canPlaceBuilding(tarraco, 'harbor', t.x, t.z).ok,
  );
  assert.ok(riverSpot, 'Expected valid river harbor spot on tarraco south of bridge');
  const tHarbor = placeBuilding(tarraco, 'harbor', riverSpot.x, riverSpot.z).building!;
  tHarbor.workers = BUILDINGS.harbor.workersRequired;
  const tRoute = findHarborWaterRoute(tarraco, tHarbor, false);
  assert.ok(tRoute && tRoute.length >= 2, 'River harbor on tarraco must resolve a water route to a map edge');
  tarraco.maritime.push({
    id: 'test_tarraco_galley',
    kind: 'galley',
    x: tRoute[0].x,
    z: tRoute[0].z,
    homeX: tRoute[0].x,
    homeZ: tRoute[0].z,
    targetX: tRoute[tRoute.length - 1].x,
    targetZ: tRoute[tRoute.length - 1].z,
    route: tRoute,
    routeIndex: tRoute.length > 1 ? 1 : 0,
    heading: 0,
    phase: 'outbound',
    timer: 3.5,
    label: 'Test Galley',
  });
  assertRouteAndVoyageOnWater(tarraco, 'tarraco-river', 'galley', tHarbor.x, tHarbor.z, tRoute);

  // 2. Londinium diagonal Thames harbor
  const londinium = createInitialGameState('londinium');
  londinium.screen = 'playing';
  londinium.denarii = 50000;
  const thamesSpot = londinium.tiles.find(
    (t) =>
      t.z >= 15 &&
      t.z <= londinium.gridSize - 20 &&
      t.x >= 20 &&
      t.x <= londinium.gridSize - 20 &&
      canPlaceBuilding(londinium, 'harbor', t.x, t.z).ok,
  );
  assert.ok(thamesSpot, 'Expected valid Thames harbor spot on londinium');
  const lHarbor = placeBuilding(londinium, 'harbor', thamesSpot.x, thamesSpot.z).building!;
  const lRoute = findHarborWaterRoute(londinium, lHarbor, false);
  assert.ok(lRoute && lRoute.length >= 2, 'Thames harbor must resolve a water route to W/E edge');
  londinium.maritime.push({
    id: 'test_londinium_galley',
    kind: 'galley',
    x: lRoute[0].x,
    z: lRoute[0].z,
    homeX: lRoute[0].x,
    homeZ: lRoute[0].z,
    targetX: lRoute[lRoute.length - 1].x,
    targetZ: lRoute[lRoute.length - 1].z,
    route: lRoute,
    routeIndex: lRoute.length > 1 ? 1 : 0,
    heading: 0,
    phase: 'outbound',
    timer: 3.5,
    label: 'Thames Galley',
  });
  assertRouteAndVoyageOnWater(londinium, 'londinium-thames', 'galley', lHarbor.x, lHarbor.z, lRoute);

  // 3. Massilia coastal cove harbor (both trade galley via stepTradeRoutes-style route and pirate galley via triggerNavalPirateRaid)
  const massilia = createInitialGameState('massilia');
  massilia.screen = 'playing';
  massilia.denarii = 50000;
  const coveSpot = massilia.tiles.find(
    (t) =>
      t.terrain === 'coast' &&
      t.x >= Math.round(massilia.gridSize * 0.18) &&
      t.x <= Math.round(massilia.gridSize * 0.34) &&
      canPlaceBuilding(massilia, 'harbor', t.x, t.z).ok,
  );
  assert.ok(coveSpot, 'Expected valid coastal cove harbor spot on massilia');
  const mHarbor = placeBuilding(massilia, 'harbor', coveSpot.x, coveSpot.z).building!;
  mHarbor.workers = BUILDINGS.harbor.workersRequired;
  const mRoute = findHarborWaterRoute(massilia, mHarbor, false);
  assert.ok(mRoute && mRoute.length >= 2, 'Massilia cove harbor must resolve a water route even from upper coast tiles');
  massilia.maritime.push({
    id: 'test_massilia_galley',
    kind: 'galley',
    x: mRoute[0].x,
    z: mRoute[0].z,
    homeX: mRoute[0].x,
    homeZ: mRoute[0].z,
    targetX: mRoute[mRoute.length - 1].x,
    targetZ: mRoute[mRoute.length - 1].z,
    route: mRoute,
    routeIndex: mRoute.length > 1 ? 1 : 0,
    heading: 0,
    phase: 'outbound',
    timer: 3.5,
    label: 'Cove Galley',
  });
  assertRouteAndVoyageOnWater(massilia, 'massilia-galley', 'galley', mHarbor.x, mHarbor.z, mRoute);

  triggerNavalPirateRaid(massilia);
  const pirate = massilia.maritime.find((m) => m.kind === 'pirate_galley');
  assert.ok(pirate && pirate.route && pirate.route.length >= 2, 'Pirate galley must spawn with a water route');
  assertRouteAndVoyageOnWater(massilia, 'massilia-pirate', 'pirate_galley', mHarbor.x, mHarbor.z, pirate.route);

  // 4. Fishing wharves on north, south, east, and west banks stay strictly on water across multiple trips
  const pondState = createInitialGameState('tarraco');
  pondState.screen = 'playing';
  pondState.denarii = 50000;
  const px = 34;
  const pz = 20;
  clearGrassPatch(pondState, px - 4, pz - 4, 14, 14);
  for (let dz = 0; dz < 6; dz++) {
    for (let dx = 0; dx < 6; dx++) {
      const wt = pondState.tiles[tileIndex(px + dx, pz + dz, pondState.gridSize)];
      wt.terrain = 'water';
      wt.elevation = -0.25;
      wt.buildingId = null;
    }
  }
  const wharfPlacements: [string, number, number][] = [
    ['north', px + 2, pz - 2],
    ['south', px + 2, pz + 6],
    ['west', px - 2, pz + 2],
    ['east', px + 6, pz + 2],
  ];
  for (const [bank, wx, wz] of wharfPlacements) {
    const res = placeBuilding(pondState, 'fishing_wharf', wx, wz);
    assert.equal(res.ok, true, `${bank} bank wharf must place cleanly: ${res.reason}`);
    const wharf = res.building!;
    wharf.workers = BUILDINGS.fishing_wharf.workersRequired;
    const boat = pondState.maritime.find((m) => m.homeBuildingId === wharf.id);
    assert.ok(boat && boat.route && boat.route.length >= 2, `${bank} bank boat must spawn with a water route`);
    let trips = 0;
    let prevPhase = boat.phase;
    for (let i = 0; i < 600; i++) {
      const rx = Math.round(boat.x);
      const rz = Math.round(boat.z);
      assert.equal(
        isNavigableWaterTile(pondState, rx, rz),
        true,
        `${bank} bank fishing boat left water at (${rx},${rz})`,
      );
      stepMaritime(pondState, 0.2);
      if (prevPhase === 'returning' && boat.phase === 'outbound') trips++;
      prevPhase = boat.phase;
      if (trips >= 2) break;
    }
    assert.ok(trips >= 2, `${bank} bank fishing boat must complete at least 2 water-only trips`);
  }

  // 5. Harbor on an isolated inland lake returns null and spawns NO land-flying galleys or pirates
  const lakeState = createInitialGameState('tarraco');
  lakeState.screen = 'playing';
  lakeState.denarii = 50000;
  clearGrassPatch(lakeState, 36, 16, 10, 10);
  for (let dz = 0; dz < 4; dz++) {
    for (let dx = 0; dx < 4; dx++) {
      const wt = lakeState.tiles[tileIndex(39 + dx, 19 + dz, lakeState.gridSize)];
      wt.terrain = 'water';
      wt.elevation = -0.25;
      wt.buildingId = null;
    }
  }
  const lakeHarbor = placeBuilding(lakeState, 'harbor', 37, 19).building!;
  lakeHarbor.workers = BUILDINGS.harbor.workersRequired;
  assert.equal(findHarborWaterRoute(lakeState, lakeHarbor, false), null, 'Landlocked lake harbor must have no sea route');
  for (const city of lakeState.tradeCities) {
    if (city.routeType === 'sea') {
      city.isOpen = true;
      city.nextCaravanTimer = 0.01;
    }
  }
  lakeState.stockpile.pottery = 100;
  lakeState.tradePolicies.pottery = { mode: 'export', threshold: 0 };
  stepSimulation(lakeState, 0.05);
  assert.equal(lakeState.maritime.filter((m) => m.kind === 'galley').length, 0, 'Landlocked harbor must not spawn land-flying galleys');
  triggerNavalPirateRaid(lakeState);
  assert.equal(lakeState.maritime.filter((m) => m.kind === 'pirate_galley').length, 0, 'Landlocked harbor must not spawn land-flying pirates');

  // 6. Save-load cleanup drops unrouted land galleys and re-anchors stranded fishing boats onto water
  const legacySave = createInitialGameState('tarraco');
  legacySave.screen = 'playing';
  legacySave.denarii = 50000;
  clearGrassPatch(legacySave, 34, 16, 10, 10);
  for (let dz = 0; dz < 4; dz++) {
    for (let dx = 0; dx < 4; dx++) {
      const wt = legacySave.tiles[tileIndex(36 + dx, 18 + dz, legacySave.gridSize)];
      wt.terrain = 'water';
      wt.elevation = -0.25;
      wt.buildingId = null;
    }
  }
  const lWharf = placeBuilding(legacySave, 'fishing_wharf', 34, 18).building!;
  legacySave.maritime = [
    {
      id: 'stranded_galley',
      kind: 'galley',
      x: 48,
      z: 10,
      homeX: 48,
      homeZ: 10,
      targetX: 20,
      targetZ: 10,
      heading: 0,
      phase: 'outbound',
      timer: 2,
      label: 'Stranded Galley',
    },
    {
      id: 'stranded_boat',
      kind: 'fishing_boat',
      x: 48,
      z: 12,
      homeX: 34,
      homeZ: 18,
      homeBuildingId: lWharf.id,
      targetX: 50,
      targetZ: 12,
      heading: 0,
      phase: 'outbound',
      timer: 0,
      label: 'Stranded Boat',
    },
  ];
  const { json } = exportSaveFileJson(legacySave, 'stranded-maritime');
  const loaded = importSaveFileJson(json)!;
  assert.ok(!loaded.maritime.some((m) => m.id === 'stranded_galley'), 'Legacy land-stranded galley must be removed on load');
  const fixedBoat = loaded.maritime.find((m) => m.id === 'stranded_boat');
  assert.ok(fixedBoat && fixedBoat.route && fixedBoat.route.length >= 2, 'Legacy stranded fishing boat must re-anchor onto water route');
  assert.equal(isNavigableWaterTile(loaded, Math.round(fixedBoat.x), Math.round(fixedBoat.z)), true);
});

test('Maritime route variation produces distinct paths and ships avoid noclipping head-on and at docks', () => {
  // 1. Per-voyage route uniqueness across seeds on Massilia coastal cove harbor
  const massilia = createInitialGameState('massilia');
  massilia.screen = 'playing';
  massilia.denarii = 50000;
  const coveSpot = massilia.tiles.find(
    (t) =>
      t.terrain === 'coast' &&
      t.x >= Math.round(massilia.gridSize * 0.18) &&
      t.x <= Math.round(massilia.gridSize * 0.34) &&
      canPlaceBuilding(massilia, 'harbor', t.x, t.z).ok,
  );
  assert.ok(coveSpot, 'Expected valid coastal cove harbor spot on massilia');
  const mHarbor = placeBuilding(massilia, 'harbor', coveSpot.x, coveSpot.z).building!;
  const routeSigs = new Set<string>();
  for (const seed of [1, 7, 13, 29, 41, 67]) {
    const r = findHarborWaterRoute(massilia, mHarbor, false, seed);
    assert.ok(r && r.length >= 2, `Expected route for seed ${seed}`);
    for (const wp of r) {
      assert.equal(
        isNavigableWaterTile(massilia, Math.round(wp.x), Math.round(wp.z)),
        true,
        `Seed ${seed} waypoint (${wp.x.toFixed(2)},${wp.z.toFixed(2)}) must stay on navigable water`,
      );
    }
    routeSigs.add(r.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join('|'));
  }
  assert.ok(routeSigs.size >= 2, `Expected distinct routes across seeds, got ${routeSigs.size}`);

  // 2. Head-on river passing along a 3-tile Tarraco river channel with zero noclipping
  const river = createInitialGameState('tarraco');
  river.screen = 'playing';
  river.denarii = 50000;
  const rx0 = 32;
  const rz0 = 8;
  clearGrassPatch(river, rx0 - 2, rz0, 7, 20);
  for (let z = rz0; z < rz0 + 20; z++) {
    for (let x = rx0; x < rx0 + 3; x++) {
      const wt = river.tiles[tileIndex(x, z, river.gridSize)];
      wt.terrain = 'water';
      wt.elevation = -0.25;
      wt.buildingId = null;
    }
  }
  const routeA = [
    { x: rx0 + 1, z: rz0 + 1 },
    { x: rx0 + 1, z: rz0 + 6 },
    { x: rx0 + 1, z: rz0 + 12 },
    { x: rx0 + 1, z: rz0 + 18 },
  ];
  river.maritime = [
    {
      id: 'pass_out',
      kind: 'galley',
      x: rx0 + 1,
      z: rz0 + 1,
      homeX: rx0 + 1,
      homeZ: rz0 + 1,
      targetX: rx0 + 1,
      targetZ: rz0 + 18,
      route: routeA,
      routeIndex: 1,
      heading: 0,
      phase: 'outbound',
      timer: 3.5,
      label: 'Outbound Galley',
    },
    {
      id: 'pass_ret',
      kind: 'galley',
      x: rx0 + 1,
      z: rz0 + 18,
      homeX: rx0 + 1,
      homeZ: rz0 + 1,
      targetX: rx0 + 1,
      targetZ: rz0 + 18,
      route: routeA,
      routeIndex: 2,
      heading: Math.PI,
      phase: 'returning',
      timer: 3.5,
      label: 'Returning Galley',
    },
  ];
  const shipOut = river.maritime[0];
  const shipRet = river.maritime[1];
  const initialOutHeading = shipOut.heading;
  let minPairDist = Infinity;
  let sawHeadingChange = false;
  for (let i = 0; i < 300; i++) {
    stepMaritime(river, 0.2);
    if (river.maritime.includes(shipOut)) {
      assert.equal(
        isNavigableWaterTile(river, Math.round(shipOut.x), Math.round(shipOut.z)),
        true,
        `Outbound galley left water at (${shipOut.x.toFixed(2)},${shipOut.z.toFixed(2)})`,
      );
      if (Math.abs(Math.sin(shipOut.heading - initialOutHeading)) > 0.08) {
        sawHeadingChange = true;
      }
    }
    if (river.maritime.includes(shipRet)) {
      assert.equal(
        isNavigableWaterTile(river, Math.round(shipRet.x), Math.round(shipRet.z)),
        true,
        `Returning galley left water at (${shipRet.x.toFixed(2)},${shipRet.z.toFixed(2)})`,
      );
    }
    if (river.maritime.includes(shipOut) && river.maritime.includes(shipRet)) {
      const d = Math.hypot(shipOut.x - shipRet.x, shipOut.z - shipRet.z);
      if (d < minPairDist) minPairDist = d;
      assert.ok(d >= 0.56, `Oncoming galleys noclipped too close (dist=${d.toFixed(3)})`);
    }
    if (shipOut.phase === 'docked' && !river.maritime.includes(shipRet)) break;
  }
  assert.equal(sawHeadingChange, true, 'Galleys should smoothly steer/change heading when avoiding each other');
  assert.equal(shipOut.phase, 'docked', 'Outbound galley must pass and reach its dock');
  assert.equal(river.maritime.includes(shipRet), false, 'Returning galley must pass and exit cleanly');

  // 3. Simultaneous harbor arrival: second galley docks without clipping onto docked first galley
  const dock = createInitialGameState('tarraco');
  dock.screen = 'playing';
  dock.denarii = 50000;
  clearGrassPatch(dock, rx0 - 2, rz0, 7, 16);
  for (let z = rz0; z < rz0 + 16; z++) {
    for (let x = rx0; x < rx0 + 3; x++) {
      const wt = dock.tiles[tileIndex(x, z, dock.gridSize)];
      wt.terrain = 'water';
      wt.elevation = -0.25;
      wt.buildingId = null;
    }
  }
  const dRoute = [
    { x: rx0 + 1, z: rz0 + 1 },
    { x: rx0 + 1, z: rz0 + 7 },
    { x: rx0 + 1, z: rz0 + 13 },
  ];
  dock.maritime = [
    {
      id: 'docked_1',
      kind: 'galley',
      x: rx0 + 1,
      z: rz0 + 13,
      homeX: rx0 + 1,
      homeZ: rz0 + 1,
      targetX: rx0 + 1,
      targetZ: rz0 + 13,
      route: dRoute,
      routeIndex: 2,
      heading: 0,
      phase: 'docked',
      timer: 12.0,
      label: 'Docked Galley',
    },
    {
      id: 'arriving_2',
      kind: 'galley',
      x: rx0 + 1,
      z: rz0 + 6,
      homeX: rx0 + 1,
      homeZ: rz0 + 1,
      targetX: rx0 + 1,
      targetZ: rz0 + 13,
      route: dRoute,
      routeIndex: 1,
      heading: 0,
      phase: 'outbound',
      timer: 3.5,
      label: 'Arriving Galley',
    },
  ];
  const g1 = dock.maritime[0];
  const g2 = dock.maritime[1];
  let g2Docked = false;
  for (let i = 0; i < 300; i++) {
    stepMaritime(dock, 0.2);
    if (dock.maritime.includes(g2)) {
      assert.equal(isNavigableWaterTile(dock, Math.round(g2.x), Math.round(g2.z)), true);
      if (dock.maritime.includes(g1)) {
        const d = Math.hypot(g1.x - g2.x, g1.z - g2.z);
        assert.ok(d >= 0.55, `Arriving galley clipped into docked galley (dist=${d.toFixed(3)})`);
      }
      if (g2.phase === 'docked') g2Docked = true;
    } else {
      break;
    }
  }
  assert.equal(g2Docked, true, 'Second galley must dock cleanly near first docked galley');
  assert.equal(dock.maritime.includes(g2), false, 'Second galley must depart and despawn cleanly');
});

test('entertainment school walkers physically deliver supply via connected roads, pass roadblocks, and expire cleanly', () => {
  const isReady = (b: BuildingEntity) => Boolean(b.feederReady);

  // 1. Disconnected school on a separate road segment cannot supply a Theater
  const disc = createInitialGameState('tarraco');
  disc.screen = 'playing';
  disc.denarii = 40000;
  const drz = disc.entryPoint.z;
  const dy0 = drz - 16;
  clearGrassPatch(disc, 10, dy0, 24, 14);
  for (let x = 12; x <= 14; x++) assert.equal(placeBuilding(disc, 'road', x, dy0 + 5).ok, true);
  for (let x = 16; x <= 18; x++) assert.equal(placeBuilding(disc, 'road', x, dy0 + 6).ok, true);
  const discWorkers = placeBuilding(disc, 'house', 13, dy0 + 4).building!;
  discWorkers.houseTier = 9;
  discWorkers.residents = 56;
  const discColony = placeBuilding(disc, 'actor_colony', 12, dy0 + 4).building!;
  const discTheater = placeBuilding(disc, 'theater', 16, dy0 + 3).building!;
  discColony.walkerCooldown = 0.05;
  recomputeCityFields(disc);
  grantLaborAccessForTest(disc);
  assert.ok(discColony.workers >= 2, 'Disconnected Actor Colony should be staffed');
  for (let i = 0; i < 80; i++) stepSimulation(disc, 0.05);
  assert.equal(
    disc.walkers.some((w) => w.feederType === 'actor'),
    false,
    'Disconnected Actor Colony must not spawn a feeder walker',
  );
  assert.equal(isReady(discTheater), false, 'Disconnected Theater must remain unready');

  // 2. Winding maze road with a roadblock: walker passes roadblock, gives zero en-route coverage, activates Theater on arrival
  const maze = createInitialGameState('tarraco');
  maze.screen = 'playing';
  maze.denarii = 40000;
  const mrz = maze.entryPoint.z;
  const my0 = mrz - 16;
  clearGrassPatch(maze, 10, my0, 24, 15);
  for (let x = 12; x <= 18; x++) assert.equal(placeBuilding(maze, 'road', x, my0 + 2).ok, true);
  for (let z = my0 + 3; z <= my0 + 7; z++) assert.equal(placeBuilding(maze, 'road', 18, z).ok, true);
  for (let x = 12; x <= 17; x++) assert.equal(placeBuilding(maze, 'road', x, my0 + 7).ok, true);
  assert.equal(placeBuilding(maze, 'roadblock', 15, my0 + 2).ok, true, 'Roadblock should place on maze road');

  const enRouteHouse = placeBuilding(maze, 'house', 16, my0 + 1).building!;
  enRouteHouse.houseTier = 9;
  enRouteHouse.residents = 56;
  const mazeColony = placeBuilding(maze, 'actor_colony', 12, my0 + 1).building!;
  const mazeTheater = placeBuilding(maze, 'theater', 12, my0 + 8).building!;
  mazeColony.walkerCooldown = 0.05;
  recomputeCityFields(maze);
  grantLaborAccessForTest(maze);
  assert.ok(mazeColony.workers >= 2, 'Maze Actor Colony should be staffed');
  const enRouteTile = maze.tiles[tileIndex(enRouteHouse.x, enRouteHouse.z, maze.gridSize)];
  let sawFeederWalker = false;
  let maxFeederX = -1;
  for (let i = 0; i < 600 && !isReady(mazeTheater); i++) {
    stepSimulation(maze, 0.05);
    const fw = maze.walkers.find((w) => w.feederType === 'actor' && w.homeBuildingId === mazeColony.id);
    if (fw) {
      sawFeederWalker = true;
      assert.equal(fw.destBuildingId, mazeTheater.id);
      if (fw.x > maxFeederX) maxFeederX = fw.x;
    }
    if (!isReady(mazeTheater)) {
      assert.equal(
        enRouteTile.entertainmentCoverage,
        false,
        'En-route school walker must not grant entertainmentCoverage to houses it passes',
      );
    }
  }
  assert.equal(sawFeederWalker, true, 'Actor Colony must dispatch a feeder walker along the maze road');
  assert.ok(maxFeederX >= 17, `Feeder walker must walk past roadblock around maze bend (maxX=${maxFeederX})`);
  assert.equal(isReady(mazeTheater), true, 'Theater must become ready once walker navigates maze road and arrives');

  // 3. Colosseum requires BOTH Gladiator School AND Lion House walkers to arrive
  const col = createInitialGameState('tarraco');
  col.screen = 'playing';
  col.denarii = 50000;
  const crz = col.entryPoint.z;
  const cy0 = crz - 16;
  clearGrassPatch(col, 10, cy0, 26, 14);
  for (let x = 12; x <= 30; x++) assert.equal(placeBuilding(col, 'road', x, cy0 + 8).ok, true);
  for (let wx = 12; wx <= 13; wx++) {
    const wh = placeBuilding(col, 'house', wx, cy0 + 7).building!;
    wh.houseTier = 9;
    wh.residents = 56;
  }
  const colosseum = placeBuilding(col, 'colosseum', 22, cy0 + 3).building!;
  const gladSchool = placeBuilding(col, 'gladiator_school', 15, cy0 + 6).building!;
  gladSchool.walkerCooldown = 0.05;
  recomputeCityFields(col);
  grantLaborAccessForTest(col);
  assert.ok(gladSchool.workers >= 2);
  for (let i = 0; i < 320 && (colosseum.venueSupplyTimers?.gladiator ?? 0) <= 0; i++) {
    stepSimulation(col, 0.05);
  }
  assert.ok((colosseum.venueSupplyTimers?.gladiator ?? 0) > 0, 'Gladiator walker must fill gladiator supply timer');
  assert.equal(isReady(colosseum), false, 'Colosseum must stay unready with only gladiators (missing lions)');

  const lionHouse = placeBuilding(col, 'lion_house', 18, cy0 + 6).building!;
  lionHouse.walkerCooldown = 0.05;
  recomputeCityFields(col);
  grantLaborAccessForTest(col);
  assert.ok(lionHouse.workers >= 2);
  for (let i = 0; i < 320 && !isReady(colosseum); i++) {
    stepSimulation(col, 0.05);
  }
  assert.ok((colosseum.venueSupplyTimers?.lion ?? 0) > 0, 'Lion tamer walker must fill lion supply timer');
  assert.equal(isReady(colosseum), true, 'Colosseum must become ready once both gladiator and lion walkers arrive');

  // 4. Multi-venue fairness: one Actor Colony connected to two Theaters supplies both
  const multi = createInitialGameState('tarraco');
  multi.screen = 'playing';
  multi.denarii = 50000;
  const frz = multi.entryPoint.z;
  const fy0 = frz - 16;
  clearGrassPatch(multi, 10, fy0, 28, 14);
  for (let x = 12; x <= 34; x++) assert.equal(placeBuilding(multi, 'road', x, fy0 + 8).ok, true);
  for (let wx = 12; wx <= 13; wx++) {
    const wh = placeBuilding(multi, 'house', wx, fy0 + 7).building!;
    wh.houseTier = 9;
    wh.residents = 56;
  }
  const colonyF = placeBuilding(multi, 'actor_colony', 15, fy0 + 7).building!;
  const theater1 = placeBuilding(multi, 'theater', 18, fy0 + 5).building!;
  const theater2 = placeBuilding(multi, 'theater', 26, fy0 + 5).building!;
  const t1House = placeBuilding(multi, 'house', 21, fy0 + 7).building!;
  t1House.houseTier = 3;
  t1House.residents = 14;
  colonyF.walkerCooldown = 0.05;
  recomputeCityFields(multi);
  grantLaborAccessForTest(multi);
  theater1.workers = BUILDINGS.theater.workersRequired;
  theater2.workers = BUILDINGS.theater.workersRequired;
  for (let i = 0; i < 600 && !(isReady(theater1) && isReady(theater2)); i++) {
    stepSimulation(multi, 0.05);
  }
  assert.equal(isReady(theater1), true, 'Actor Colony must supply nearer Theater');
  assert.equal(isReady(theater2), true, 'Actor Colony must also supply farther Theater once first is stocked');

  // 5. Legacy save hydration preserves feederReady: true by seeding venueSupplyTimers
  const legacyClone = JSON.parse(JSON.stringify(multi)) as GameState;
  const legT1 = legacyClone.buildings.find((b) => b.id === theater1.id)!;
  legT1.feederReady = true;
  delete legT1.venueSupplyTimers;
  const { json } = exportSaveFileJson(legacyClone, 'legacy-venue-supply');
  const loaded = importSaveFileJson(json)!;
  const loadedT1 = loaded.buildings.find((b) => b.id === theater1.id)!;
  assert.equal(loadedT1.feederReady, true, 'Legacy ready venue must stay feederReady after hydration');
  assert.ok((loadedT1.venueSupplyTimers?.actor ?? 0) > 0, 'Legacy ready venue must receive seeded supply timer');

  // 6. Supply expiry clears feederReady and doorstep entertainmentCoverage
  const t1Tile = multi.tiles[tileIndex(t1House.x, t1House.z, multi.gridSize)];
  recomputeCityFields(multi);
  assert.equal(t1Tile.entertainmentCoverage, true, 'Supplied Theater must grant doorstep entertainmentCoverage');
  demolishTile(multi, colonyF.x, colonyF.z);
  multi.walkers = [];
  t1Tile.serviceTimers = undefined;
  multi.speed = 4;
  for (let i = 0; i < 1050; i++) {
    theater1.fireRisk = 0;
    theater1.collapseRisk = 0;
    stepSimulation(multi, 0.05);
  }
  assert.equal(isReady(theater1), false, 'Theater feederReady must expire once supply timer runs out');
  assert.equal(theater1.venueSupplyTimers, undefined, 'Expired venueSupplyTimers should be cleared');
  // Clear residual patrol walkers/timers spawned while the Theater was still supplied to verify doorstep expiry
  multi.walkers = [];
  t1Tile.serviceTimers = undefined;
  recomputeCityFields(multi);
  assert.equal(t1Tile.entertainmentCoverage, false, 'Doorstep entertainmentCoverage must clear after supply expires');
  for (let i = 0; i < 200; i++) {
    theater1.fireRisk = 0;
    theater1.collapseRisk = 0;
    stepSimulation(multi, 0.05);
  }
  assert.equal(
    t1Tile.entertainmentCoverage,
    false,
    'Expired Theater must not spawn new performers or restore entertainmentCoverage',
  );
});

test('hydrateLoadedState repairs unbuilt blocked river mouths on legacy saves without overwriting buildings', () => {
  const isNorthRiverConnectedToSea = (st: GameState) => {
    const n = st.gridSize;
    const visited = new Uint8Array(n * n);
    const q: number[] = [];
    for (let x = 0; x < n; x++) {
      const idx = tileIndex(x, 0, n);
      if (st.tiles[idx].terrain === 'water') {
        visited[idx] = 1;
        q.push(idx);
      }
    }
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      const cx = cur % n;
      const cz = (cur - cx) / n;
      if (cz === n - 1) return true;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = tileIndex(nx, nz, n);
        if (!visited[ni] && st.tiles[ni].terrain === 'water') {
          visited[ni] = 1;
          q.push(ni);
        }
      }
    }
    return false;
  };

  const st = createInitialGameState('tarraco');
  st.screen = 'playing';
  st.denarii = 50000;
  const n = st.gridSize;
  assert.equal(isNorthRiverConnectedToSea(st), true, 'Fresh Tarraco river must already connect to sea');

  // Simulate an older save by restoring the 2-tile sandy coast bar across the Tarraco river mouth
  // (find every z-row in the southern third that already contains coast tiles, and plug river gaps in x=8..28)
  const blockedTiles: { x: number; z: number }[] = [];
  for (let x = 8; x < 28; x++) {
    for (let z = Math.floor(n * 0.75); z < n - 3; z++) {
      const t = st.tiles[tileIndex(x, z, n)];
      if (t.terrain !== 'water' || t.buildingId) continue;
      // Only restore tiles inside the coastal beach band (coast exists to the left or right on the same row)
      let nearCoast = false;
      for (let dx = -4; dx <= 4; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < n && st.tiles[tileIndex(nx, z, n)].terrain === 'coast') {
          nearCoast = true;
          break;
        }
      }
      if (!nearCoast) continue;
      t.terrain = 'coast';
      t.elevation = 0.02;
      blockedTiles.push({ x, z });
    }
  }
  assert.ok(blockedTiles.length >= 2, 'Expected to block at least 2 river-mouth tiles to simulate legacy bar');
  assert.equal(isNorthRiverConnectedToSea(st), false, 'Simulated legacy save must have severed river mouth');

  // Variant A: unbuilt blocked bar is repaired automatically on load
  const { json: jsonA } = exportSaveFileJson(st, 'legacy-blocked-river');
  const loadedA = importSaveFileJson(jsonA)!;
  assert.equal(isNorthRiverConnectedToSea(loadedA), true, 'Unbuilt legacy coast bar must be reopened on load');

  // Variant B: a tile carrying a building/road on the coast bar is NEVER overwritten
  const kept = blockedTiles[0];
  const roadRes = placeBuilding(st, 'road', kept.x, kept.z);
  assert.equal(roadRes.ok, true, 'Should be able to place a road on simulated coast tile');
  const roadBuildingId = roadRes.building!.id;
  const { json: jsonB } = exportSaveFileJson(st, 'legacy-built-river-bar');
  const loadedB = importSaveFileJson(jsonB)!;
  const loadedKept = loadedB.tiles[tileIndex(kept.x, kept.z, loadedB.gridSize)];
  assert.equal(loadedKept.terrain, 'coast', 'Coast tile with a building must never be turned into water');
  assert.equal(loadedKept.buildingId, roadBuildingId, 'Building on coast tile must remain intact');
  assert.equal(isNorthRiverConnectedToSea(loadedB), true, 'Adjacent unbuilt bar tiles must still reopen the river mouth');
});

test('Grammar Schools spawn up to 2 running schoolchild walkers, Academies spawn scholars, and schoolchildren respect roadblocks', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const rz = s.entryPoint.z;
  const y0 = rz - 14;
  clearGrassPatch(s, 10, y0, 28, 12);

  // Isolated straight road with a roadblock at x=22
  for (let x = 12; x <= 30; x++) {
    assert.equal(placeBuilding(s, 'road', x, y0 + 6).ok, true);
  }
  assert.equal(placeBuilding(s, 'roadblock', 22, y0 + 6).ok, true);

  // Staffed plebeian houses (outside school doorstep radius 3 from school at 14..15)
  const wHouse = placeBuilding(s, 'house', 19, y0 + 5).building!;
  wHouse.houseTier = 9;
  wHouse.residents = 56;
  wHouse.happiness = 55;
  wHouse.foodStock = 40;
  wHouse.foodTypes = ['bread'];

  // Staffed plebeian house east of the closed roadblock so the Academy has unblocked local plebeian labor
  const eHouse = placeBuilding(s, 'house', 29, y0 + 5).building!;
  eHouse.houseTier = 5;
  eHouse.residents = 30;
  eHouse.happiness = 65;
  eHouse.foodStock = 50;
  eHouse.foodTypes = ['bread'];

  const school = placeBuilding(s, 'school', 14, y0 + 4).building!;
  school.walkerCooldown = 0.05;
  const academy = placeBuilding(s, 'academy', 25, y0 + 3).building!;
  academy.walkerCooldown = 0.05;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  assert.ok(school.workers > 0, 'Grammar School should be staffed');
  assert.ok(academy.workers > 0, 'Academy should be staffed');

  // Clear initial doorstep timers on wHouse tile and test walker-driven coverage after stepping
  const whTile = s.tiles[tileIndex(wHouse.x, wHouse.z, s.gridSize)];
  whTile.serviceTimers = undefined;
  whTile.schoolCoverage = false;
  whTile.educationCoverage = false;

  // Step enough for both staggered schoolchildren (1st at ~0.05s, 2nd at ~1.65s) and scholar to spawn
  for (let i = 0; i < 160; i++) {
    stepSimulation(s, 0.05);
  }

  const children = s.walkers.filter((w) => w.homeBuildingId === school.id && w.role === 'schoolchild' && !w.koTimer);
  const schoolScholars = s.walkers.filter((w) => w.homeBuildingId === school.id && w.role === 'scholar' && !w.koTimer);
  const acadScholars = s.walkers.filter((w) => w.homeBuildingId === academy.id && w.role === 'scholar' && !w.koTimer);
  const acadChildren = s.walkers.filter((w) => w.homeBuildingId === academy.id && w.role === 'schoolchild' && !w.koTimer);

  assert.equal(children.length, 2, 'Staffed Grammar School should dispatch 2 concurrent schoolchild walkers');
  assert.equal(schoolScholars.length, 0, 'Grammar School must not spawn adult scholar walkers');
  assert.equal(acadScholars.length, 1, 'Academy must continue spawning adult scholar walkers');
  assert.equal(acadChildren.length, 0, 'Academy must not spawn schoolchild walkers');
  assert.ok(children[0].speed > 2.4 && children[0].speed > acadScholars[0].speed, 'Schoolchildren must run faster than scholars');

  // Verify schoolchildren refresh schoolCoverage (not educationCoverage) and boost house happiness
  const hTest = placeBuilding(s, 'house', 19, y0 + 7).building!;
  hTest.houseTier = 2;
  hTest.residents = 12;
  hTest.happiness = 50;
  hTest.foodStock = 40;
  hTest.foodTypes = ['bread'];
  const ht = s.tiles[tileIndex(hTest.x, hTest.z, s.gridSize)];
  ht.serviceTimers = undefined;
  ht.schoolCoverage = false;
  ht.educationCoverage = false;
  s.walkers = [
    {
      id: 'test_child_runner',
      role: 'schoolchild',
      x: hTest.x,
      z: y0 + 6,
      targetX: hTest.x,
      targetZ: y0 + 6,
      prevX: hTest.x - 1,
      prevZ: y0 + 6,
      homeBuildingId: school.id,
      speed: 2.85,
      stepsRemaining: 20,
      state: 'roaming',
      hp: 40,
      maxHp: 40,
      attack: 0,
      attackCooldown: 0,
    },
  ];
  stepSimulation(s, 0.05);
  assert.equal(ht.schoolCoverage, true, 'Schoolchild runner must refresh schoolCoverage');
  assert.equal(ht.educationCoverage, false, 'Schoolchild must not grant Academy educationCoverage');
  assert.ok(hTest.happiness >= 53, `Schoolchild must boost house happiness (got ${hTest.happiness})`);

  // Verify roadblock filtering: child at x=21 facing roadblock at x=22 must NOT step onto x=22
  const nextTile = chooseNextRoadTile(s, {
    id: 'test_child_block',
    role: 'schoolchild',
    x: 21,
    z: y0 + 6,
    targetX: 21,
    targetZ: y0 + 6,
    prevX: 20,
    prevZ: y0 + 6,
    homeBuildingId: school.id,
    speed: 2.85,
    stepsRemaining: 20,
    state: 'roaming',
    hp: 40,
    maxHp: 40,
    attack: 0,
    attackCooldown: 0,
  });
  assert.ok(nextTile && nextTile.x === 20, `Schoolchild must bounce back from roadblock at x=22, got (${nextTile?.x},${nextTile?.z})`);
});

test('Authentic Caesar III labor seekers: workplaces start unstaffed on placement, require unblocked seeker walk to housing, renew automatically, and hydrate legacy saves', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const rz = s.entryPoint.z;
  const y0 = rz - 14;
  clearGrassPatch(s, 10, y0, 32, 12);

  // Build straight isolated road x=12..34 at y0+6 with an occupied house near x=12
  for (let x = 12; x <= 34; x++) {
    assert.equal(placeBuilding(s, 'road', x, y0 + 6).ok, true);
  }
  const house = placeBuilding(s, 'house', 12, y0 + 5).building!;
  house.houseTier = 4;
  house.residents = 30;
  house.foodStock = 60;
  house.foodTypes = ['bread'];

  // 1. Workplace placed ~10 road tiles away starts unstaffed with labor_seeker dispatched
  const pref = placeBuilding(s, 'prefecture', 24, y0 + 5).building!;
  assert.equal(pref.workers, 0, 'Newly placed workplace must start with 0 workers');
  assert.equal(pref.hasLaborAccess, false, 'Newly placed workplace must wait for labor_seeker');
  assert.ok(
    s.walkers.some((w) => w.role === 'labor_seeker' && w.homeBuildingId === pref.id),
    'Newly placed road-connected workplace must dispatch a labor_seeker',
  );

  // 2. While labor_seeker is still mid-walk, building stays at 0 workers
  for (let i = 0; i < 20; i++) stepSimulation(s, 0.05); // ~2.4 tiles walked
  assert.equal(pref.workers, 0, 'Mid-walk labor_seeker must not grant premature workers');
  assert.equal(pref.hasLaborAccess, false, 'Mid-walk labor_seeker must not grant premature labor access');

  // 3. Step until labor_seeker reaches within 2 tiles of the house
  for (let i = 0; i < 160 && !pref.hasLaborAccess; i++) {
    stepSimulation(s, 0.05);
  }
  assert.equal(pref.hasLaborAccess, true, 'Workplace gains labor access once seeker reaches housing');
  assert.ok(pref.workers > 0, 'Workplace receives workers once seeker reaches housing');
  assert.ok((pref.laborAccessTimer ?? 0) > 100, 'Labor access timer must be populated on arrival');
  assert.ok((pref.laborDistance ?? 0) >= 6, `Expected walked laborDistance >= 6, got ${pref.laborDistance}`);

  // 4. Second workplace cut off by a roadblock stays unstaffed even after extensive stepping
  assert.equal(placeBuilding(s, 'roadblock', 28, y0 + 6).ok, true);
  const blockedRes = placeBuilding(s, 'pottery_workshop', 32, y0 + 4);
  assert.equal(blockedRes.ok, true, `Expected blocked pottery_workshop placement to succeed: ${blockedRes.reason}`);
  const blockedShop = blockedRes.building!;
  for (let i = 0; i < 240; i++) stepSimulation(s, 0.05);
  assert.equal(blockedShop.hasLaborAccess, false, 'Roadblock must stop labor_seeker from reaching housing');
  assert.equal(blockedShop.workers, 0, 'Blocked workplace must remain at 0 workers');

  // 5. Renewal: dropping laborAccessTimer below 45 dispatches a renewal seeker and refreshes timer without losing staff
  pref.laborAccessTimer = 40;
  pref.laborSeekerCooldown = 0;
  for (let i = 0; i < 200 && (pref.laborAccessTimer ?? 0) <= 120; i++) {
    stepSimulation(s, 0.05);
    assert.ok(pref.workers > 0, 'Staffed workplace must retain workers during background seeker renewal');
  }
  assert.ok((pref.laborAccessTimer ?? 0) > 120, 'Renewal labor_seeker must refresh laborAccessTimer > 120');

  // 6. Cutting off the first workplace with a roadblock and letting timer expire removes labor access and workers
  assert.equal(placeBuilding(s, 'roadblock', 18, y0 + 6).ok, true);
  pref.laborAccessTimer = 0.1;
  pref.laborSeekerCooldown = 10;
  for (let i = 0; i < 4; i++) stepSimulation(s, 0.05);
  assert.equal(pref.hasLaborAccess, false, 'Expired labor access without renewal must clear hasLaborAccess');
  assert.equal(pref.workers, 0, 'Expired labor access must drop workers to 0');

  // 7. Legacy save hydration preserves staffing by seeding laborAccessTimer when workers > 0 and timer missing
  const legacy = JSON.parse(JSON.stringify(s)) as GameState;
  const legPref = legacy.buildings.find((b) => b.id === pref.id)!;
  legPref.hasLaborAccess = true;
  legPref.workers = 4;
  delete legPref.laborAccessTimer;
  const { json } = exportSaveFileJson(legacy, 'legacy-labor-timer');
  const loaded = importSaveFileJson(json)!;
  const loadedPref = loaded.buildings.find((b) => b.id === pref.id)!;
  assert.ok((loadedPref.laborAccessTimer ?? 0) > 0, 'Hydration must seed laborAccessTimer for legacy staffed workplace');
  assert.equal(loadedPref.hasLaborAccess, true, 'Hydrated legacy staffed workplace must retain hasLaborAccess');
  assert.ok(loadedPref.workers > 0, 'Hydrated legacy staffed workplace must retain workers');
});

test('Smart roaming walker exploration: scholars and civic walkers avoid 2x2 plaza loops, prioritize unserved houses, rotate branches, and respect roadblocks', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 60000;
  const rz = s.entryPoint.z;
  const y0 = rz - 24;
  clearGrassPatch(s, 8, y0, 36, 20);

  // Build complex layout matching user screenshot:
  // - 2-wide N-S avenue at x=28..29, z=y0+2..y0+13 (with a short northern dead-end)
  // - Main E-W avenue at z=y0+9 from x=10..33
  // - Southern 2x2 plaza loop at x=25..26, z=y0+10..y0+11 (touching main avenue)
  // - Academy (2x2) east of the 2-wide avenue at x=30, z=y0+6
  for (let z = y0 + 2; z <= y0 + 13; z++) {
    assert.equal(placeBuilding(s, 'road', 28, z).ok, true);
    assert.equal(placeBuilding(s, 'road', 29, z).ok, true);
  }
  for (let x = 10; x <= 33; x++) {
    if (!s.tiles[tileIndex(x, y0 + 9, s.gridSize)].buildingId) {
      assert.equal(placeBuilding(s, 'road', x, y0 + 9).ok, true);
    }
  }
  // 2x2 plaza loop off the south side
  for (const [px, pz] of [
    [25, y0 + 10],
    [26, y0 + 10],
    [25, y0 + 11],
    [26, y0 + 11],
  ]) {
    assert.equal(placeBuilding(s, 'road', px, pz).ok, true);
    assert.equal(placeBuilding(s, 'plaza', px, pz).ok, true);
  }

  const academy = placeBuilding(s, 'academy', 30, y0 + 6).building!;

  // Middle villas already freshly served by education
  const freshHouses: BuildingEntity[] = [];
  for (let hx = 21; hx <= 26; hx++) {
    const h = placeBuilding(s, 'house', hx, y0 + 8).building!;
    h.houseTier = 5;
    h.residents = 30;
    const t = s.tiles[tileIndex(h.x, h.z, s.gridSize)];
    t.serviceTimers = { education: 180 };
    t.educationCoverage = true;
    freshHouses.push(h);
  }

  // Outer western houses (unserved!) ~14-16 tiles west of the avenue
  const outerHouses: BuildingEntity[] = [];
  for (let hx = 13; hx <= 16; hx++) {
    const h = placeBuilding(s, 'house', hx, y0 + 8).building!;
    h.houseTier = 5;
    h.residents = 30;
    const t = s.tiles[tileIndex(h.x, h.z, s.gridSize)];
    t.serviceTimers = {};
    t.educationCoverage = false;
    outerHouses.push(h);
  }

  // House behind a roadblock further west at x=10 (roadblock at x=12)
  assert.equal(placeBuilding(s, 'roadblock', 12, y0 + 9).ok, true);
  const blockedHouse = placeBuilding(s, 'house', 10, y0 + 8).building!;
  blockedHouse.houseTier = 5;
  blockedHouse.residents = 30;
  const blockedTile = s.tiles[tileIndex(blockedHouse.x, blockedHouse.z, s.gridSize)];
  blockedTile.serviceTimers = {};
  blockedTile.educationCoverage = false;

  grantLaborAccessForTest(s);
  academy.walkerCooldown = 0.05;
  recomputeCityFields(s);
  // Clear doorstep education timers on outer and blocked houses
  for (const h of [...outerHouses, blockedHouse]) {
    const t = s.tiles[tileIndex(h.x, h.z, s.gridSize)];
    t.serviceTimers = {};
    t.educationCoverage = false;
  }

  // Step simulation so scholar exits Academy, skips 2-wide avenue dead-end & 2x2 plaza loop, passes fresh villas, reaches outer houses
  // (40 steps / 1.8 speed / 0.05 dt ≈ 444 ticks + ~100 cooldown ticks per patrol → allow ~2 full patrols)
  let reachedOuter = false;
  for (let i = 0; i < 1080; i++) {
    stepSimulation(s, 0.05);
    if (outerHouses.some((h) => s.tiles[tileIndex(h.x, h.z, s.gridSize)].educationCoverage)) {
      reachedOuter = true;
      break;
    }
  }
  assert.equal(reachedOuter, true, 'Scholar must explore past fresh middle villas and 2x2 plaza loops to reach unserved outer houses');
  assert.equal(blockedTile.educationCoverage, false, 'House behind roadblock must remain unserved by scholar');

  // Verify patrolSeed rotation chooses ALL 3 different turns on equally served symmetric branches
  const sym = createInitialGameState('tarraco');
  sym.screen = 'playing';
  sym.denarii = 40000;
  const sy0 = sym.entryPoint.z - 16;
  clearGrassPatch(sym, 12, sy0, 20, 14);
  // Plus-shaped symmetric intersection centered at (20, sy0+6), approaching from south (20, sy0+7)
  // Equal-length arms: Left x=15..19 (5), Right x=21..25 (5), Straight z=sy0+1..sy0+5 (5)
  for (let x = 15; x <= 25; x++) placeBuilding(sym, 'road', x, sy0 + 6);
  for (let z = sy0 + 1; z <= sy0 + 10; z++) {
    if (!sym.tiles[tileIndex(20, z, sym.gridSize)].buildingId) {
      placeBuilding(sym, 'road', 20, z);
    }
  }
  const chosenDirs = new Set<string>();
  for (let seed = 0; seed < 3; seed++) {
    const next = chooseNextRoadTile(sym, {
      id: `sym_scholar_${seed}`,
      role: 'scholar',
      x: 20,
      z: sy0 + 6,
      targetX: 20,
      targetZ: sy0 + 6,
      prevX: 20,
      prevZ: sy0 + 7,
      homeBuildingId: null,
      speed: 1.8,
      stepsRemaining: 40,
      visitedTiles: [tileIndex(20, sy0 + 7, sym.gridSize), tileIndex(20, sy0 + 6, sym.gridSize)],
      patrolSeed: seed,
      hp: 40,
      maxHp: 40,
      attack: 0,
      attackCooldown: 0,
      state: 'roaming',
    });
    assert.ok(next, `Expected valid next tile for seed ${seed}`);
    chosenDirs.add(`${next!.x - 20},${next!.z - (sy0 + 6)}`);
  }
  assert.equal(chosenDirs.size, 3, `Consecutive patrols with rotating patrolSeed must choose all 3 symmetric branches, got ${[...chosenDirs].join(' | ')}`);
});

test('Tight prefect/engineer patrol range (28 steps) and non-OP pathfinding on over-branched networks', () => {
  // 1. Range test on a 96x96 sandbox map with a 45-tile straight highway
  const sb = createInitialGameState('sandbox', {
    biome: 'northern',
    seed: 1234,
    startingDenarii: 50000,
    threatLevel: 'peaceful',
    disasters: 'off',
    mapSize: 96,
  });
  sb.screen = 'playing';
  const hy = 30;
  clearGrassPatch(sb, 10, hy - 3, 52, 7);
  for (let x = 12; x <= 57; x++) {
    if (!sb.tiles[tileIndex(x, hy, sb.gridSize)].buildingId) {
      assert.equal(placeBuilding(sb, 'road', x, hy).ok, true);
    }
  }
  const house = placeBuilding(sb, 'house', 13, hy - 1).building!;
  house.houseTier = 4;
  house.residents = 30;
  house.foodStock = 60;
  house.foodTypes = ['bread'];

  const engPost = placeBuilding(sb, 'engineer_post', 14, hy - 1).building!;
  const prefPost = placeBuilding(sb, 'prefecture', 15, hy - 1).building!;
  grantLaborAccessForTest(sb);
  engPost.walkerCooldown = 0.05;
  prefPost.walkerCooldown = 0.05;

  let sawEng = false;
  let sawPref = false;
  let engMaxDist = 0;
  let prefMaxDist = 0;
  let engId = '';
  let prefId = '';

  for (let i = 0; i < 60 && (!sawEng || !sawPref); i++) {
    stepSimulation(sb, 0.05);
    for (const w of sb.walkers) {
      if (w.role === 'engineer' && w.homeBuildingId === engPost.id && !sawEng) {
        sawEng = true;
        engId = w.id;
        assert.ok(w.stepsRemaining <= 28, `Engineer must spawn with <= 28 steps on 96x96 map, got ${w.stepsRemaining}`);
        engMaxDist = Math.max(engMaxDist, Math.abs(w.x - engPost.x));
      }
      if (w.role === 'prefect' && w.homeBuildingId === prefPost.id && !sawPref) {
        sawPref = true;
        prefId = w.id;
        assert.ok(w.stepsRemaining <= 28, `Prefect must spawn with <= 28 steps on 96x96 map, got ${w.stepsRemaining}`);
        prefMaxDist = Math.max(prefMaxDist, Math.abs(w.x - prefPost.x));
      }
    }
  }
  assert.equal(sawEng, true, 'Expected engineer walker to spawn');
  assert.equal(sawPref, true, 'Expected prefect walker to spawn');

  // Step until both walkers finish patrolling and verify neither hikes >= 30 tiles from its post
  for (let i = 0; i < 500; i++) {
    stepSimulation(sb, 0.05);
    const ew = sb.walkers.find((w) => w.id === engId);
    const pw = sb.walkers.find((w) => w.id === prefId);
    if (ew) engMaxDist = Math.max(engMaxDist, Math.abs(ew.x - engPost.x));
    if (pw) prefMaxDist = Math.max(prefMaxDist, Math.abs(pw.x - prefPost.x));
    if (!ew && !pw) break;
  }
  assert.ok(engMaxDist < 30, `Engineer must stay within local district (< 30 tiles), walked ${engMaxDist}`);
  assert.ok(prefMaxDist < 30, `Prefect must stay within local district (< 30 tiles), walked ${prefMaxDist}`);

  // 2. Non-OP branching test: unserved house 8 tiles down Left arm (outside 4-tile sightline)
  const br = createInitialGameState('tarraco');
  br.screen = 'playing';
  br.denarii = 40000;
  const cx = 25;
  const cz = 16;
  clearGrassPatch(br, cx - 12, cz - 12, 25, 16);
  // 4-way intersection at (cx, cz), approaching from south (cx, cz+1), with equal 10-tile Left/Right/Straight arms
  for (let x = cx - 10; x <= cx + 10; x++) placeBuilding(br, 'road', x, cz);
  for (let z = cz - 10; z <= cz + 2; z++) {
    if (!br.tiles[tileIndex(cx, z, br.gridSize)].buildingId) {
      placeBuilding(br, 'road', cx, z);
    }
  }
  const distantHouse = placeBuilding(br, 'house', cx - 8, cz - 1).building!;
  distantHouse.houseTier = 4;
  distantHouse.residents = 24;
  const distantTile = br.tiles[tileIndex(distantHouse.x, distantHouse.z, br.gridSize)];
  distantTile.serviceTimers = {};
  distantTile.educationCoverage = false;

  const scholarDirs = new Set<string>();
  for (let seed = 0; seed < 3; seed++) {
    const next = chooseNextRoadTile(br, {
      id: `distant_scholar_${seed}`,
      role: 'scholar',
      x: cx,
      z: cz,
      targetX: cx,
      targetZ: cz,
      prevX: cx,
      prevZ: cz + 1,
      homeBuildingId: null,
      speed: 1.8,
      stepsRemaining: 40,
      visitedTiles: [tileIndex(cx, cz + 1, br.gridSize), tileIndex(cx, cz, br.gridSize)],
      patrolSeed: seed,
      hp: 40,
      maxHp: 40,
      attack: 0,
      attackCooldown: 0,
      state: 'roaming',
    });
    assert.ok(next, `Expected valid next tile for scholar seed ${seed}`);
    scholarDirs.add(`${next!.x - cx},${next!.z - cz}`);
  }
  assert.equal(
    scholarDirs.size,
    3,
    `Distant unserved house (8 tiles away) must not override rotating intersection branching, got ${[...scholarDirs].join(' | ')}`,
  );

  // 3. Local emergency fire test: burning building 3 tiles down Left arm (inside 4-tile sightline) attracts prefect on all seeds
  const nearFire = placeBuilding(br, 'house', cx - 3, cz - 1).building!;
  nearFire.houseTier = 2;
  nearFire.residents = 12;
  nearFire.onFire = true;

  for (let seed = 0; seed < 3; seed++) {
    const next = chooseNextRoadTile(br, {
      id: `fire_prefect_${seed}`,
      role: 'prefect',
      x: cx,
      z: cz,
      targetX: cx,
      targetZ: cz,
      prevX: cx,
      prevZ: cz + 1,
      homeBuildingId: null,
      speed: 1.8,
      stepsRemaining: 28,
      visitedTiles: [tileIndex(cx, cz + 1, br.gridSize), tileIndex(cx, cz, br.gridSize)],
      patrolSeed: seed,
      hp: 45,
      maxHp: 45,
      attack: 8,
      attackCooldown: 0,
      state: 'roaming',
    });
    assert.deepEqual(
      next,
      { x: cx - 1, z: cz },
      `Prefect (seed ${seed}) must rush toward nearby active fire within 4-tile sightline`,
    );
  }
});

test('Toggleable roadblocks: opening lets service walkers and labor seekers pass, closing blocks them again, and save/load preserves state', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const y0 = 12;
  clearGrassPatch(s, 10, y0, 26, 8);
  for (let x = 12; x <= 30; x++) {
    assert.equal(placeBuilding(s, 'road', x, y0 + 4).ok, true);
  }

  // House west of roadblock, roadblock at x=20, workplace east of roadblock at x=24
  const house = placeBuilding(s, 'house', 14, y0 + 3).building!;
  house.houseTier = 4;
  house.residents = 30;
  house.foodStock = 60;
  house.foodTypes = ['bread'];

  const rb = placeBuilding(s, 'roadblock', 20, y0 + 4).building!;
  assert.ok(!rb.roadblockOpen, 'Newly placed roadblock must start closed');

  const shop = placeBuilding(s, 'pottery_workshop', 24, y0 + 2).building!;
  assert.equal(toggleRoadblock(s, shop.id), null, 'toggleRoadblock must return null for non-roadblock buildings');

  const prefectAtGate: WalkerEntity = {
    id: 'test_pref_rb',
    role: 'prefect',
    x: 19,
    z: y0 + 4,
    targetX: 19,
    targetZ: y0 + 4,
    prevX: 18,
    prevZ: y0 + 4,
    homeBuildingId: null,
    speed: 1.8,
    stepsRemaining: 28,
    visitedTiles: [tileIndex(18, y0 + 4, s.gridSize), tileIndex(19, y0 + 4, s.gridSize)],
    hp: 45,
    maxHp: 45,
    attack: 8,
    attackCooldown: 0,
    state: 'roaming',
  };

  // Closed roadblock turns back prefect and blocks labor seekers
  assert.deepEqual(
    chooseNextRoadTile(s, prefectAtGate),
    { x: 18, z: y0 + 4 },
    'Closed roadblock must turn back patrolling prefect',
  );
  for (let i = 0; i < 200; i++) stepSimulation(s, 0.05);
  assert.equal(shop.hasLaborAccess, false, 'Closed roadblock must block labor_seeker from reaching housing');
  assert.equal(shop.workers, 0, 'Workplace behind closed roadblock must stay unstaffed');

  // Open roadblock: prefect steps onto it, laborSeekerCooldown resets to 0, seeker walks through and staffs shop
  assert.equal(toggleRoadblock(s, rb.id), true, 'toggleRoadblock should open a closed roadblock');
  assert.equal(rb.roadblockOpen, true);
  assert.equal(shop.laborSeekerCooldown, 0, 'Opening roadblock must wake waiting unstaffed workplaces');
  assert.deepEqual(
    chooseNextRoadTile(s, prefectAtGate),
    { x: 20, z: y0 + 4 },
    'Open roadblock must let patrolling prefect pass through',
  );
  for (let i = 0; i < 260 && !shop.hasLaborAccess; i++) stepSimulation(s, 0.05);
  assert.equal(shop.hasLaborAccess, true, 'Opening roadblock must allow labor_seeker to reach housing');
  assert.ok(shop.workers > 0, 'Workplace behind open roadblock must gain workers');

  // Save/load preserves roadblockOpen === true
  const { json } = exportSaveFileJson(s, 'roadblock-open-test');
  const loaded = importSaveFileJson(json)!;
  const loadedRb = loaded.buildings.find((b) => b.id === rb.id)!;
  assert.equal(loadedRb.roadblockOpen, true, 'Save/load must preserve roadblockOpen === true');

  // Close roadblock again: prefect turns back once more
  assert.equal(toggleRoadblock(s, rb.id), false, 'toggleRoadblock should close an open roadblock');
  assert.equal(rb.roadblockOpen, false);
  assert.deepEqual(
    chooseNextRoadTile(s, prefectAtGate),
    { x: 18, z: y0 + 4 },
    'Re-closed roadblock must turn back patrolling prefect again',
  );
});

test('Ultra-low-tier housing applies relative negative desirability impact on directly adjacent higher-tier housing', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 50000;
  clearGrassPatch(s, 12, 12, 16, 16);
  for (let x = 14; x <= 24; x++) {
    assert.equal(placeBuilding(s, 'road', x, 20).ok, true);
  }

  // Place a central house and adjacent neighbors
  const mainHouse = placeBuilding(s, 'house', 18, 19).building!;
  const adjLeft = placeBuilding(s, 'house', 17, 19).building!;
  const adjDiag = placeBuilding(s, 'house', 19, 18).building!;
  const farTent = placeBuilding(s, 'house', 21, 19).building!; // 2 tiles away (not directly adjacent)

  // Vacant lots (tier 0) must not penalize higher-tier neighbors
  mainHouse.houseTier = 6;
  adjLeft.houseTier = 0;
  adjDiag.houseTier = 0;
  farTent.houseTier = 1;
  assert.deepEqual(
    getAdjacentLowTierDesirabilityPenalty(s, mainHouse),
    { penalty: 0, neighborCount: 0 },
    'Vacant lots and non-adjacent tents (2+ tiles away) must incur zero penalty',
  );

  // Equal-tier ultra-low housing does not penalize itself or peers of the same tier
  mainHouse.houseTier = 1;
  adjLeft.houseTier = 1;
  adjDiag.houseTier = 1;
  assert.equal(
    getAdjacentLowTierDesirabilityPenalty(s, mainHouse).penalty,
    0,
    'Tier 1 Small Tent next to Tier 1 Small Tents must incur zero penalty',
  );

  // Pioneer Tent block (Tier 1 upgrading to Tier 2, minDesirability -10) is NOT deadlocked
  const upgradeToT2Penalty = getAdjacentLowTierDesirabilityPenalty(s, mainHouse, 2).penalty;
  assert.ok(
    upgradeToT2Penalty > 0 && upgradeToT2Penalty < 10,
    `Tier 2 next to 2 Small Tents should have modest relative penalty (<10), got ${upgradeToT2Penalty}`,
  );

  // Higher-tier housing takes progressively larger relative penalties from adjacent ultra-low tiers
  mainHouse.houseTier = 5; // Small Casa
  adjLeft.houseTier = 1; // Small Tent (gap 4)
  adjDiag.houseTier = 0;
  const casaVsTent = getAdjacentLowTierDesirabilityPenalty(s, mainHouse);
  assert.equal(casaVsTent.neighborCount, 1);
  assert.ok(casaVsTent.penalty >= 5, `Small Casa next to Small Tent should lose >= 5 appeal, got ${casaVsTent.penalty}`);

  // Diagonal adjacency also counts, and Tier 1 Small Tent hurts more than Tier 3 Small Shack
  adjDiag.houseTier = ULTRA_LOW_HOUSING_MAX_TIER; // Small Shack (tier 3)
  const casaVsTentAndShack = getAdjacentLowTierDesirabilityPenalty(s, mainHouse);
  assert.equal(casaVsTentAndShack.neighborCount, 2);
  assert.ok(casaVsTentAndShack.penalty > casaVsTent.penalty);

  adjLeft.houseTier = ULTRA_LOW_HOUSING_MAX_TIER + 1; // Tier 4 Large Shack is NOT ultra-low
  adjDiag.houseTier = ULTRA_LOW_HOUSING_MAX_TIER + 1;
  assert.equal(
    getAdjacentLowTierDesirabilityPenalty(s, mainHouse).penalty,
    0,
    'Tier 4+ neighbors must not impose ultra-low-tier slum penalty',
  );

  // Tier 10 Villa suffers a much heavier penalty from an adjacent Small Tent than a Small Casa
  mainHouse.houseTier = 10;
  adjLeft.houseTier = 1;
  adjDiag.houseTier = 0;
  const villaVsTent = getAdjacentLowTierDesirabilityPenalty(s, mainHouse);
  assert.ok(
    villaVsTent.penalty > casaVsTent.penalty,
    `Villa penalty (${villaVsTent.penalty}) must exceed Small Casa penalty (${casaVsTent.penalty}) next to a Small Tent`,
  );

  // Coverage, next-tier requirements, and downgrade risks all reflect the relative penalty
  const tile = s.tiles[tileIndex(mainHouse.x, mainHouse.z, s.gridSize)];
  tile.desirability = 28; // Normally enough for Tier 10 Small Villa (minDesirability 26)
  const cov = getHouseCoverage(s, mainHouse);
  assert.equal(cov.baseDesirability, 28);
  assert.equal(cov.lowTierNeighborPenalty, villaVsTent.penalty);
  assert.equal(cov.desirability, 28 - villaVsTent.penalty);

  // With 2 adjacent Small Tents, Villa appeal drops well below minDesirability - 8 (18) and triggers downgrade risk
  adjDiag.houseTier = 1;
  const risks = getHouseDowngradeRisks(s, mainHouse);
  assert.ok(
    risks.some((r) => r.includes('Low appeal (nearby tents/shacks)')),
    `Expected adjacent tents to trigger low appeal downgrade risk, got: ${risks.join(', ')}`,
  );

  // Next-tier requirement check blocks evolution when adjacent tent drags appeal below next.minDesirability
  mainHouse.houseTier = 4; // Large Shack -> Small Casa needs Appeal 6+
  adjLeft.houseTier = 1;
  adjDiag.houseTier = 0;
  tile.desirability = 8; // Base 8 >= 6, but Tier 5 vs Tier 1 penalty (-6) leaves effective appeal 2 < 6
  const reqs = getNextHouseRequirements(s, mainHouse);
  const appealCheck = reqs.checks.find((c) => c.label.startsWith('Appeal'));
  assert.ok(appealCheck, 'Expected Appeal requirement check');
  assert.equal(appealCheck!.met, false, 'Adjacent Small Tent must block Small Casa Appeal 6+ requirement');
});

test('Empty markets cannot teleport food from distant granaries or remote markets; buyer must complete round-trip resupply first', () => {
  // Build an 83-step winding road inside lugdunum (80x80) so farGranary is road-connected
  // yet strictly beyond MAX_LOGISTICS_WALK_STEPS (68 tiles).
  const s = createInitialGameState('lugdunum');
  s.screen = 'playing';
  s.denarii = 80000;
  clearGrassPatch(s, 4, 4, 54, 26);
  const placeRoadTile = (x: number, z: number) => {
    const t = s.tiles[tileIndex(x, z, s.gridSize)];
    if (!t.buildingId) assert.equal(placeBuilding(s, 'road', x, z).ok, true, `road at (${x},${z})`);
  };
  for (let x = 6; x <= 48; x++) placeRoadTile(x, 10); // 42 steps east
  for (let z = 10; z <= 22; z++) placeRoadTile(48, z); // 12 steps south
  for (let x = 48; x >= 14; x--) placeRoadTile(x, 22); // 34 steps west (total ~85 steps from x=9,z=10 to x=15,z=22)

  // North-west outpost (z = 10 road): house + empty Market + Well
  const house = placeBuilding(s, 'house', 8, 9).building!;
  house.houseTier = 2; // Large Tent (needs Market Food for Small Shack)
  house.residents = 10;
  house.foodStock = 0;
  house.foodTypes = [];
  const market = placeBuilding(s, 'market', 9, 8).building!;
  market.localInventory = {};
  placeBuilding(s, 'well', 7, 9);

  // Far end of the winding road (z = 22 road, > 80 road steps away): stocked Granary + stocked remote Market
  const farGranary = placeBuilding(s, 'granary', 14, 23).building!;
  farGranary.localInventory = { wheat: 30, bread: 20 };
  const farMarket = placeBuilding(s, 'market', 18, 23).building!;
  farMarket.localInventory = { wheat: 12, bread: 10 };
  s.stockpile.wheat = 30;
  s.stockpile.bread = 20;

  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  market.workers = BUILDINGS.market.workersRequired;
  market.walkerCooldown = 0;

  // Step simulation: far Granary is beyond buyer range -> empty Market must NOT spawn market_trader or feed house!
  for (let i = 0; i < 60; i++) {
    stepSimulation(s, 0.1);
  }
  assert.equal(hasMarketStock(market), false, 'Market beyond Granary road range must stay empty');
  assert.equal(
    s.walkers.some((w) => w.role === 'market_trader' && w.homeBuildingId === market.id),
    false,
    'Empty market must NOT spawn a market_trader',
  );
  assert.equal(
    s.tiles[tileIndex(house.x, house.z, s.gridSize)].marketCoverage,
    false,
    'Houses next to an empty market must NOT receive marketCoverage',
  );
  assert.equal(house.foodStock, 0, 'Houses next to an empty market must NOT receive teleported food from distant Granary or remote Market');
  const reqsEmpty = getNextHouseRequirements(s, house);
  const foodCheckEmpty = reqsEmpty.checks.find((c) => c.label === 'Market Food');
  assert.equal(foodCheckEmpty?.met, false, 'Market Food requirement must stay unmet while local Market is empty');

  // Now place a reachable stocked Granary nearby along the north road (x = 18, z = 7)
  // and verify buyer must walk there AND return before Market stocks!
  const nearGranary = placeBuilding(s, 'granary', 18, 7).building!;
  nearGranary.localInventory = { wheat: 12 };
  s.stockpile.wheat = 42;
  recomputeCityFields(s);
  market.walkerCooldown = 0;

  let sawOutboundBuyer = false;
  let sawReturningBuyer = false;
  for (let i = 0; i < 160; i++) {
    stepSimulation(s, 0.1);
    const buyer = s.walkers.find((w) => w.role === 'market_buyer' && w.homeBuildingId === market.id);
    if (buyer && buyer.state !== 'returning') {
      sawOutboundBuyer = true;
      assert.equal(getMarketFoodTotal(market), 0, 'Market must stay empty while buyer is still walking outbound');
      assert.equal(house.foodStock, 0, 'House must not get food before buyer returns to Market');
    }
    if (buyer && buyer.state === 'returning') {
      sawReturningBuyer = true;
      assert.equal(getMarketFoodTotal(market), 0, 'Market must stay empty until returning buyer arrives back at Market');
      assert.equal(farGranary.localInventory.wheat, 30, 'Buyer must pull strictly from the Granary it visited, not farGranary');
      assert.ok((nearGranary.localInventory.wheat ?? 0) < 12, 'Visited nearGranary must have its wheat withdrawn');
    }
    if (hasMarketStock(market)) break;
  }

  assert.equal(sawOutboundBuyer, true, 'Empty market must dispatch a market_buyer to reachable nearGranary');
  assert.equal(sawReturningBuyer, true, 'Market buyer must physically carry goods back to the Market');
  assert.ok(getMarketFoodTotal(market) > 0, 'Market must hold food once returning buyer arrives');

  // Now that Market is stocked, trader spawns and feeds the adjacent house!
  for (let i = 0; i < 60 && house.foodStock < 20; i++) {
    stepSimulation(s, 0.1);
  }
  assert.equal(
    s.tiles[tileIndex(house.x, house.z, s.gridSize)].marketCoverage,
    true,
    'Stocked market must grant marketCoverage to adjacent house',
  );
  assert.ok(house.foodStock >= 20, `House next to newly stocked market must receive food (got ${house.foodStock})`);
  const reqsStocked = getNextHouseRequirements(s, house);
  const foodCheckStocked = reqsStocked.checks.find((c) => c.label === 'Market Food');
  assert.equal(foodCheckStocked?.met, true, 'Market Food requirement must be met once stocked market feeds the house');
});

test('Clearing back-row or off-road populated houses spawns surviving emigrants that march out of the city', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 20000;
  const ez = s.entryPoint.z;
  clearGrassPatch(s, 14, ez - 7, 14, 7);

  // 1. Back-row house (2 tiles north of highway at ez - 2, behind front-row house at ez - 1)
  const frontHouse = placeBuilding(s, 'house', 20, ez - 1).building!;
  frontHouse.houseTier = 2;
  frontHouse.residents = 8;
  const backHouse = placeBuilding(s, 'house', 20, ez - 2).building!;
  backHouse.houseTier = 2;
  backHouse.residents = 9;

  // 2. Off-road isolated house (road was cleared before the house was cleared)
  assert.equal(placeBuilding(s, 'road', 18, ez - 4).ok, true);
  const isolatedHouse = placeBuilding(s, 'house', 18, ez - 5).building!;
  isolatedHouse.houseTier = 1;
  isolatedHouse.residents = 6;
  assert.equal(demolishTile(s, 18, ez - 4).ok, true);

  // 3. Vacant lot (0 residents)
  const vacant = placeBuilding(s, 'house', 22, ez - 1).building!;
  vacant.houseTier = 0;
  vacant.residents = 0;

  assert.equal(demolishTile(s, vacant.x, vacant.z).ok, true);
  assert.equal(
    s.walkers.filter((w) => w.role === 'emigrant').length,
    0,
    'Clearing a vacant lot with 0 residents must not spawn emigrants',
  );

  // Clear back-row house: must spawn an emigrant snapped onto the nearby highway and keep marching
  assert.equal(demolishTile(s, backHouse.x, backHouse.z).ok, true);
  const backEmigrant = s.walkers.find((w) => w.role === 'emigrant' && w.partySize === 9);
  assert.ok(backEmigrant, 'Clearing a back-row populated house must spawn an emigrant');
  assert.equal(backEmigrant.z, ez, 'Back-row emigrant should snap onto the nearby road within 2 tiles');
  const startBackX = backEmigrant.x;

  // Clear isolated off-road house: must spawn an emigrant on-site and march overland instead of despawning
  assert.equal(demolishTile(s, isolatedHouse.x, isolatedHouse.z).ok, true);
  const isoEmigrant = s.walkers.find((w) => w.role === 'emigrant' && w.partySize === 6);
  assert.ok(isoEmigrant, 'Clearing an off-road populated house must still spawn an emigrant');
  const startIsoDist = Math.hypot(isoEmigrant.x - s.exitPoint.x, isoEmigrant.z - s.exitPoint.z);

  // Advance simulation several ticks — neither emigrant should vanish immediately and both must move toward exitPoint
  for (let i = 0; i < 40; i++) stepSimulation(s, 0.05);
  assert.ok(s.walkers.includes(backEmigrant), 'Back-row emigrant must survive past initial ticks');
  assert.ok(backEmigrant.x > startBackX, 'Back-row emigrant must march along highway toward exitPoint');
  assert.ok(s.walkers.includes(isoEmigrant), 'Off-road emigrant must survive past initial ticks instead of vanishing');
  const afterIsoDist = Math.hypot(isoEmigrant.x - s.exitPoint.x, isoEmigrant.z - s.exitPoint.z);
  assert.ok(afterIsoDist < startIsoDist, 'Off-road emigrant must march overland closer to exitPoint');
});

test('Local plebeian labor allocation: 1 small tent produces partial employment instead of pulling global surplus beyond 44 road tiles, and Patrician Villas never supply workers', () => {
  // Build an ~80-step winding road inside lugdunum (80x80) connecting a remote outpost to a large main city (> 44 road tiles away)
  const s = createInitialGameState('lugdunum');
  s.screen = 'playing';
  s.denarii = 80000;
  clearGrassPatch(s, 4, 4, 54, 26);
  const placeRoadTile = (x: number, z: number) => {
    const t = s.tiles[tileIndex(x, z, s.gridSize)];
    if (!t.buildingId) assert.equal(placeBuilding(s, 'road', x, z).ok, true);
  };
  for (let x = 6; x <= 48; x++) placeRoadTile(x, 10); // 42 steps east
  for (let z = 10; z <= 22; z++) placeRoadTile(48, z); // 12 steps south
  for (let x = 48; x >= 14; x--) placeRoadTile(x, 22); // 34 steps west (total > 80 steps from outpost to city)

  // Large main city at far south-west end (z = 22 road, > 80 road steps from outpost): 200 plebeians (~120 workers)
  for (let i = 0; i < 4; i++) {
    const ch = placeBuilding(s, 'house', 15 + i, 23).building!;
    ch.houseTier = 9;
    ch.residents = 50;
  }

  // Remote north-west outpost (z = 10 road): 1 tiny Tent (6 residents -> ~4 plebeian workers) + 1 Pottery Shop (needs 10 workers)
  const tinyTent = placeBuilding(s, 'house', 8, 9).building!;
  tinyTent.houseTier = 1;
  tinyTent.residents = 6;
  const shop1 = placeBuilding(s, 'pottery_workshop', 12, 8).building!;
  const shopReq = BUILDINGS.pottery_workshop.workersRequired;
  assert.ok(shopReq >= 8, 'Pottery Shop should require at least 8 workers');

  recomputeCityFields(s);
  // Let physical labor_seeker walk from shop1 to tinyTent
  for (let i = 0; i < 80 && !shop1.hasLaborAccess; i++) stepSimulation(s, 0.05);
  assert.equal(shop1.hasLaborAccess, true, 'Pottery Shop labor seeker should reach nearby tinyTent');
  assert.ok(
    shop1.workers > 0 && shop1.workers < shopReq,
    `1 tiny Tent (6 residents) must give Pottery Shop partial employment, not 100% from distant city (got ${shop1.workers}/${shopReq})`,
  );
  assert.equal(shop1.workers, 4, `Expected Pottery Shop to get only the tiny Tent's ~4 local workers (got ${shop1.workers})`);
  assert.equal(shop1.localLaborLimited, true, 'Pottery Shop should be flagged as localLaborLimited when surplus exists elsewhere');

  // Add a second Pottery Shop right next to the same tiny Tent: the 4 local workers must split proportionally (2/10 and 2/10), never double-counted!
  const shop2 = placeBuilding(s, 'pottery_workshop', 14, 8).building!;
  recomputeCityFields(s);
  for (let i = 0; i < 100 && !shop2.hasLaborAccess; i++) stepSimulation(s, 0.05);
  assert.equal(shop2.hasLaborAccess, true);
  assert.equal(shop1.workers + shop2.workers, 4, 'Two workplaces sharing 1 tiny Tent must never double-count its 4 local workers');
  assert.equal(shop1.workers, 2, 'First Pottery Shop should drop to 2/10 when sharing 4 local workers');
  assert.equal(shop2.workers, 2, 'Second Pottery Shop should receive 2/10 when sharing 4 local workers');

  // Adding sufficient local plebeian housing fills both Pottery Shops to 100% and clears localLaborLimited
  const localInsula = placeBuilding(s, 'house', 7, 9).building!;
  localInsula.houseTier = 8;
  localInsula.residents = 40;
  allocateWorkforce(s);
  assert.equal(shop1.workers, shopReq, 'Sufficient local plebeian housing must fill shop1 to 100%');
  assert.equal(shop2.workers, shopReq, 'Sufficient local plebeian housing must fill shop2 to 100%');
  assert.equal(shop1.localLaborLimited, false, 'localLaborLimited must clear once fully staffed');

  // Closing a roadblock between the local plebeian houses (x=7..8) and the Pottery Shops (x=12..15) cuts off local workers
  const rb = placeBuilding(s, 'roadblock', 11, 10).building!;
  rb.roadblockOpen = false;
  allocateWorkforce(s);
  assert.equal(shop1.workers, 0, 'Closed roadblock must prevent plebeian workers from reaching shop1');
  assert.equal(shop2.workers, 0, 'Closed roadblock must prevent plebeian workers from reaching shop2');
  rb.roadblockOpen = true;
  allocateWorkforce(s);
  assert.equal(shop1.workers, shopReq, 'Opening the roadblock must restore shop1 staffing');
  assert.equal(shop2.workers, shopReq, 'Opening the roadblock must restore shop2 staffing');

  // Patrician Villas (Tier 10+) must NEVER satisfy labor_seeker or grant plebeian workers!
  const pat = createInitialGameState('tarraco');
  pat.screen = 'playing';
  pat.denarii = 40000;
  const ez = pat.entryPoint.z;
  clearGrassPatch(pat, 14, ez - 6, 16, 6);
  const villa = placeBuilding(pat, 'house', 18, ez - 1).building!;
  villa.houseTier = PATRICIAN_MIN_TIER;
  villa.residents = 34;
  const workshop = placeBuilding(pat, 'pottery_workshop', 21, ez - 2).building!;
  recomputeCityFields(pat);
  for (let i = 0; i < 80; i++) stepSimulation(pat, 0.05);
  assert.equal(workshop.hasLaborAccess, false, 'Labor seeker passing only Patrician Villas must NOT grant labor access');
  assert.equal(workshop.workers, 0, 'Patrician Villas alone must supply 0 manual workers');
});

test('Partial staffing scales civic/service walker cooldowns, patrol range, coverage timers, doorstep & fountain radii, schoolchild cap, and watchtower fire rate', () => {
  // 1. Doorstep radius step curve
  assert.equal(getCivicDoorstepRadius(0.25), 0);
  assert.equal(getCivicDoorstepRadius(0.4), 1);
  assert.equal(getCivicDoorstepRadius(0.7), 2);
  assert.equal(getCivicDoorstepRadius(1.0), 3);

  // 2. Prefecture walker cooldown & patrol steps at 50% vs 100% staffing
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const ez = s.entryPoint.z;
  clearGrassPatch(s, 14, ez - 6, 20, 6);
  const prefHalf = placeBuilding(s, 'prefecture', 18, ez - 1).building!;
  const prefFull = placeBuilding(s, 'prefecture', 24, ez - 1).building!;
  const prefReq = BUILDINGS.prefecture.workersRequired;
  prefHalf.hasLaborAccess = true;
  prefHalf.laborAccessTimer = 120;
  prefHalf.laborEfficiency = 1;
  prefHalf.workers = Math.floor(prefReq * 0.5);
  prefHalf.walkerCooldown = 0;

  prefFull.hasLaborAccess = true;
  prefFull.laborAccessTimer = 120;
  prefFull.laborEfficiency = 1;
  prefFull.workers = prefReq;
  prefFull.walkerCooldown = 0;

  // Step 1 tick without re-allocating workforce (stepWalkers runs inside stepSimulation without overwriting manually set workers unless allocateWorkforce triggers)
  stepSimulation(s, 0.05);
  const wHalf = s.walkers.find((w) => w.role === 'prefect' && w.homeBuildingId === prefHalf.id);
  const wFull = s.walkers.find((w) => w.role === 'prefect' && w.homeBuildingId === prefFull.id);
  assert.ok(wHalf && wFull, 'Both prefectures should dispatch a prefect');
  assert.ok(
    wHalf!.stepsRemaining < wFull!.stepsRemaining,
    `50%-staffed prefecture must have shorter patrol range than 100%-staffed (${wHalf!.stepsRemaining} vs ${wFull!.stepsRemaining})`,
  );
  assert.ok(
    prefHalf.walkerCooldown > prefFull.walkerCooldown * 1.5,
    `50%-staffed prefecture must have noticeably longer dispatch cooldown (${prefHalf.walkerCooldown.toFixed(2)}s vs ${prefFull.walkerCooldown.toFixed(2)}s)`,
  );

  // 3. Temple doorstep radius & priest coverage timer duration at 50% vs 100%
  const tState = createInitialGameState('tarraco');
  tState.screen = 'playing';
  tState.denarii = 40000;
  const tez = tState.entryPoint.z;
  clearGrassPatch(tState, 14, tez - 6, 20, 6);
  const temple = placeBuilding(tState, 'temple', 20, tez - 2).building!;
  temple.hasLaborAccess = true;
  temple.laborAccessTimer = 120;
  temple.roadConnected = true;
  temple.workers = Math.floor(BUILDINGS.temple.workersRequired * 0.5); // 50% -> doorstepR = 1
  recomputeCityFields(tState);
  assert.equal(tState.tiles[tileIndex(20, tez - 3, tState.gridSize)].religionCoverage, true, 'Tile 1 away must be covered at 50% staffing');
  assert.equal(tState.tiles[tileIndex(20, tez - 5, tState.gridSize)].religionCoverage, false, 'Tile 3 away must NOT get free doorstep coverage at 50% staffing');

  temple.workers = BUILDINGS.temple.workersRequired; // 100% -> doorstepR = 3
  recomputeCityFields(tState);
  assert.equal(tState.tiles[tileIndex(20, tez - 5, tState.gridSize)].religionCoverage, true, 'Tile 3 away must get doorstep coverage at 100% staffing');

  // 4. Fountain remains binary on/off (0 workers -> off, 1+ workers -> full 5-tile radius)
  const fState = createInitialGameState('tarraco');
  fState.screen = 'playing';
  fState.denarii = 40000;
  const riverTile = fState.tiles.find((t) => {
    if (t.terrain === 'water' || t.buildingId) return false;
    return canPlaceBuilding(fState, 'reservoir', t.x, t.z).ok;
  });
  if (riverTile) {
    const res = placeBuilding(fState, 'reservoir', riverTile.x, riverTile.z).building!;
    res.workers = BUILDINGS.reservoir.workersRequired;
    let fountain: typeof res | undefined;
    for (let dz = -5; dz <= 5 && !fountain; dz++) {
      for (let dx = -5; dx <= 5 && !fountain; dx++) {
        const fx = riverTile.x + dx;
        const fz = riverTile.z + dz;
        if (fx >= 6 && fx < fState.gridSize - 6 && fz >= 6 && fz < fState.gridSize - 6) {
          if (canPlaceBuilding(fState, 'fountain', fx, fz).ok) {
            fountain = placeBuilding(fState, 'fountain', fx, fz).building;
          }
        }
      }
    }
    if (fountain) {
      fountain.workers = 0;
      recomputeCityFields(fState);
      assert.equal(fState.tiles[tileIndex(fountain.x + 2, fountain.z, fState.gridSize)].waterCoverage, 0, 'Unstaffed fountain must supply no water');

      fountain.workers = 1; // 1+ worker -> full on/off radius 5
      recomputeCityFields(fState);
      assert.ok(fState.tiles[tileIndex(fountain.x + 5, fountain.z, fState.gridSize)].waterCoverage > 0, '1/4 staffed fountain must provide full 5-tile radius (on/off)');
    }
  }

  // 5. Grammar School caps simultaneous schoolchildren to 1 at 50% staffing vs 2 at 100% staffing
  const scState = createInitialGameState('tarraco');
  scState.screen = 'playing';
  scState.denarii = 40000;
  const sez = scState.entryPoint.z;
  clearGrassPatch(scState, 16, sez - 4, 10, 4);
  const school = placeBuilding(scState, 'school', 20, sez - 2).building!;
  school.hasLaborAccess = true;
  school.laborAccessTimer = 120;
  school.laborEfficiency = 1;
  school.workers = Math.floor(BUILDINGS.school.workersRequired * 0.5); // 50%
  school.walkerCooldown = 0;
  for (let i = 0; i < 60; i++) stepSimulation(scState, 0.05);
  const kidsHalf = scState.walkers.filter((w) => w.role === 'schoolchild' && w.homeBuildingId === school.id && !w.koTimer).length;
  assert.equal(kidsHalf, 1, `50%-staffed Grammar School should cap active schoolchildren at 1 (got ${kidsHalf})`);

  school.workers = BUILDINGS.school.workersRequired; // 100%
  school.walkerCooldown = 0;
  for (let i = 0; i < 60; i++) stepSimulation(scState, 0.05);
  const kidsFull = scState.walkers.filter((w) => w.role === 'schoolchild' && w.homeBuildingId === school.id && !w.koTimer).length;
  assert.equal(kidsFull, 2, `100%-staffed Grammar School should dispatch 2 simultaneous schoolchildren (got ${kidsFull})`);
});

test('Balanced economy: 1:1 workshop conversion, population-scaled demand, fair 12-unit Market Buyer basket, and distant supplier causes temporary house shortages while nearby/medium supplier stays stable', () => {
  // 1. 1:1 Workshop conversion (1 clay -> 1 pottery, no 1->2 duplication)
  const prod = createInitialGameState('tarraco');
  prod.screen = 'playing';
  prod.denarii = 30000;
  const pez = prod.entryPoint.z;
  clearGrassPatch(prod, 16, pez - 4, 12, 4);
  const pHouse = placeBuilding(prod, 'house', 17, pez - 1).building!;
  pHouse.houseTier = 9;
  pHouse.residents = 56;
  const pShop = placeBuilding(prod, 'pottery_workshop', 20, pez - 2).building!;
  grantLaborAccessForTest(prod);
  pShop.inputBuffer = 1;
  pShop.outputBuffer = 0;
  pShop.productionProgress = 0.99;
  for (let i = 0; i < 4; i++) stepSimulation(prod, 0.05);
  assert.equal(pShop.inputBuffer, 0, 'Workshop must consume 1 clay input');
  assert.equal(pShop.outputBuffer, 1, 'Workshop must emit 1 pottery per 1 clay (no 1->2 doubling)');

  // 2. Population-scaled demand helper
  assert.ok(getHouseDemandScale(14) < getHouseDemandScale(30), 'Larger Casas must demand more per refill than Small Shacks');
  assert.ok(getHouseDemandScale(56) < getHouseDemandScale(288), 'Patrician Palaces must demand more per refill than Grand Insulae');

  // 3. Fair 12-unit Market Buyer basket split across available foods
  const bState = createInitialGameState('tarraco');
  bState.screen = 'playing';
  bState.denarii = 40000;
  const bez = bState.entryPoint.z;
  clearGrassPatch(bState, 14, bez - 5, 16, 5);
  const bh = placeBuilding(bState, 'house', 15, bez - 1).building!;
  bh.houseTier = 8;
  bh.residents = 40;
  const bMkt = placeBuilding(bState, 'market', 18, bez - 2).building!;
  bMkt.localInventory = {};
  bMkt.walkerCooldown = 0;
  const bGran = placeBuilding(bState, 'granary', 21, bez - 3).building!;
  bGran.localInventory = { wheat: 30, bread: 30, fruit: 30, meat: 30 };
  bState.stockpile.wheat = 30;
  bState.stockpile.bread = 30;
  bState.stockpile.fruit = 30;
  bState.stockpile.meat = 30;
  recomputeCityFields(bState);
  grantLaborAccessForTest(bState);

  let pickedTotal = 0;
  let pickedTypes = 0;
  for (let i = 0; i < 120; i++) {
    stepSimulation(bState, 0.1);
    const buyer = bState.walkers.find((w) => w.role === 'market_buyer' && w.state === 'returning' && w.carryingBundle);
    if (buyer?.carryingBundle) {
      pickedTotal = Object.values(buyer.carryingBundle).reduce((acc, v) => acc + (v ?? 0), 0);
      pickedTypes = Object.keys(buyer.carryingBundle).length;
      break;
    }
  }
  assert.equal(pickedTotal, 12, `100%-staffed Market Buyer basket must cap at 12 total units (got ${pickedTotal})`);
  assert.equal(pickedTypes, 4, `Market Buyer must split basket fairly round-robin across all 4 available food types (got ${pickedTypes})`);

  // 4. Nearby (~14 tiles) & medium (~24 tiles) Granary keep a busy 14-house block fed; distant Granary (~58 tiles) lets houses temporarily run dry
  const runSupplyScenario = (mode: 'near' | 'medium' | 'far'): { dryEvents: number; minFoodSeen: number } => {
    const s = createInitialGameState('lugdunum');
    s.screen = 'playing';
    s.denarii = 80000;
    clearGrassPatch(s, 4, 4, 48, 24);
    const layRoad = (x: number, z: number) => {
      if (!s.tiles[tileIndex(x, z, s.gridSize)].buildingId) {
        assert.equal(placeBuilding(s, 'road', x, z).ok, true);
      }
    };
    for (let x = 6; x <= 44; x++) layRoad(x, 12); // housing street (6..19) + highway east (20..44)
    for (let z = 12; z <= 22; z++) layRoad(44, z); // 10 steps south
    for (let x = 44; x >= 24; x--) layRoad(x, 22); // 20 steps west (total ~58 road steps from Market at x=8 to far Granary at x=24, z=22)

    // Roadblock at x=20 keeps the Market Trader patrolling the 14-house street while Market Buyer passes freely to the Granary
    const rb = placeBuilding(s, 'roadblock', 20, 12).building!;
    rb.roadblockOpen = false;

    const houses: NonNullable<ReturnType<typeof placeBuilding>['building']>[] = [];
    for (let i = 0; i < 14; i++) {
      const hx = 10 + (i % 7);
      const hz = i < 7 ? 11 : 13;
      const h = placeBuilding(s, 'house', hx, hz).building!;
      h.houseTier = 6;
      h.residents = 30;
      h.foodStock = 75;
      h.foodTypes = ['wheat'];
      h.potteryStock = 95;
      h.happiness = 85;
      houses.push(h);
    }
    const mkt = placeBuilding(s, 'market', 7, 13).building!;
    mkt.localInventory = { wheat: 3 }; // triggers immediate buyer trip
    mkt.walkerCooldown = 0;

    const gran = mode === 'far'
      ? placeBuilding(s, 'granary', 21, 20).building!
      : mode === 'medium'
        ? placeBuilding(s, 'granary', 32, 9).building!
        : placeBuilding(s, 'granary', 22, 9).building!;
    gran.localInventory = { wheat: 160 };
    s.stockpile.wheat = 160;
    recomputeCityFields(s);
    grantLaborAccessForTest(s);

    let dryEvents = 0;
    let minFoodSeen = 100;
    for (let i = 0; i < 2800; i++) {
      // Keep houses at Tier 6 (isolating food supply from missing temple/fountain/entertainment in this minimal test)
      for (const h of houses) {
        h.downgradeTimer = 0;
        h.potteryStock = 95;
      }
      stepSimulation(s, 0.05); // 140 real simulated seconds
      for (const h of houses) {
        if (h.foodStock < minFoodSeen) minFoodSeen = h.foodStock;
        if (h.foodStock <= 0) dryEvents++;
      }
    }
    return { dryEvents, minFoodSeen };
  };

  const nearResult = runSupplyScenario('near');
  const mediumResult = runSupplyScenario('medium');
  const farResult = runSupplyScenario('far');
  assert.equal(
    nearResult.dryEvents,
    0,
    `Nearby Granary must keep 14-house block continuously fed (got ${nearResult.dryEvents} dry ticks, minFood=${nearResult.minFoodSeen.toFixed(1)})`,
  );
  assert.equal(
    mediumResult.dryEvents,
    0,
    `Medium ~24-tile Granary must still keep 14-house block continuously fed (got ${mediumResult.dryEvents} dry ticks, minFood=${mediumResult.minFoodSeen.toFixed(1)})`,
  );
  assert.ok(
    farResult.dryEvents > 0,
    `Distant ~58-tile Granary should cause temporary house food shortages during long buyer round trips (got ${farResult.dryEvents} dry ticks, minFood=${farResult.minFoodSeen.toFixed(1)})`,
  );
});

test('Emigrants seek out and settle in nearby vacant lots (road-connected and overland), while remainders or distant emigrants depart normally', () => {
  // 1. Road-connected nearby vacant lots in -X direction (opposite exitPoint): 9 displaced citizens settle 6 + 3 across two nearby lots
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 20000;
  s.immigrantSpawnTimer = 999; // Disable external immigrants so ONLY our emigrant can settle the vacant lots!
  const ez = s.entryPoint.z;
  clearGrassPatch(s, 10, ez - 5, 22, 5);

  const lotA = placeBuilding(s, 'house', 17, ez - 1).building!; // ~6 road steps west of demolished house
  const lotB = placeBuilding(s, 'house', 14, ez - 1).building!; // ~9 road steps west
  assert.equal(lotA.houseTier, 0);
  assert.equal(lotB.houseTier, 0);

  const doomed = placeBuilding(s, 'house', 23, ez - 1).building!;
  doomed.houseTier = 2;
  doomed.residents = 9;
  assert.equal(demolishTile(s, doomed.x, doomed.z).ok, true);

  const em1 = s.walkers.find((w) => w.role === 'emigrant' && w.partySize === 9);
  assert.ok(em1, 'Demolishing populated house must spawn an emigrant');
  assert.equal(em1.destBuildingId, lotA.id, 'Emigrant should immediately target the closest nearby vacant lot');

  for (let i = 0; i < 200; i++) stepSimulation(s, 0.05);
  assert.equal(lotA.houseTier, 1, 'First nearby vacant lot must be settled by emigrant');
  assert.equal(lotA.residents, getHouseMaxResidents(lotA), 'First lot should fill to Tier 1 cap');
  assert.equal(lotB.houseTier, 1, 'Second nearby vacant lot must receive remaining displaced citizens');
  assert.equal(lotA.residents + lotB.residents, 9, 'All 9 displaced citizens should resettle across the two nearby lots');
  assert.ok(!s.walkers.includes(em1), 'Emigrant must despawn once every displaced citizen has resettled');

  // 2. Single nearby vacant lot with overflow: 9 displaced citizens fill lot (cap 6), remaining 3 head toward exitPoint (+X)
  const s2 = createInitialGameState('tarraco');
  s2.screen = 'playing';
  s2.denarii = 20000;
  s2.immigrantSpawnTimer = 999;
  const ez2 = s2.entryPoint.z;
  clearGrassPatch(s2, 12, ez2 - 4, 18, 4);

  const singleLot = placeBuilding(s2, 'house', 19, ez2 - 1).building!;
  const doomed2 = placeBuilding(s2, 'house', 22, ez2 - 1).building!;
  doomed2.houseTier = 2;
  doomed2.residents = 9;
  assert.equal(demolishTile(s2, doomed2.x, doomed2.z).ok, true);
  const em2 = s2.walkers.find((w) => w.role === 'emigrant' && w.partySize === 9)!;
  assert.ok(em2);

  for (let i = 0; i < 60; i++) stepSimulation(s2, 0.05);
  const tier1Cap = getHouseMaxResidents(singleLot);
  assert.equal(singleLot.houseTier, 1, 'Nearby vacant lot must be settled');
  assert.equal(singleLot.residents, tier1Cap);
  assert.ok(s2.walkers.includes(em2), 'Remaining overflow emigrants should still exist and depart');
  assert.equal(em2.partySize, 9 - tier1Cap, 'Emigrant partySize must shrink by settled residents');
  const nextStep = chooseNextRoadTile(s2, em2);
  assert.ok(nextStep && nextStep.x >= Math.round(em2.x), 'Overflow emigrants must head toward exitPoint (+X)');

  // 3. Off-road isolated emigrant walks overland to a vacant lot 4 tiles away and settles it
  const s3 = createInitialGameState('tarraco');
  s3.screen = 'playing';
  s3.denarii = 20000;
  s3.immigrantSpawnTimer = 999;
  const ez3 = s3.entryPoint.z;
  clearGrassPatch(s3, 14, ez3 - 9, 12, 8);
  assert.equal(placeBuilding(s3, 'road', 18, ez3 - 6).ok, true);
  assert.equal(placeBuilding(s3, 'road', 22, ez3 - 6).ok, true);
  const isoHouse = placeBuilding(s3, 'house', 18, ez3 - 7).building!;
  isoHouse.houseTier = 1;
  isoHouse.residents = 5;
  const isoLot = placeBuilding(s3, 'house', 22, ez3 - 7).building!; // 4 tiles east
  assert.equal(demolishTile(s3, 18, ez3 - 6).ok, true); // isolate both
  assert.equal(demolishTile(s3, 22, ez3 - 6).ok, true);
  assert.equal(demolishTile(s3, isoHouse.x, isoHouse.z).ok, true);

  for (let i = 0; i < 120; i++) stepSimulation(s3, 0.05);
  assert.equal(isoLot.houseTier, 1, 'Off-road emigrant must walk overland and settle nearby vacant lot');
  assert.equal(isoLot.residents, 5, 'All 5 off-road emigrants should settle into the nearby lot');

  // 4. Faraway vacant lot (> 18 road steps west) is ignored; emigrant heads straight toward exitPoint (+X)
  const s4 = createInitialGameState('tarraco');
  s4.screen = 'playing';
  s4.denarii = 20000;
  s4.immigrantSpawnTimer = 999;
  const ez4 = s4.entryPoint.z;
  clearGrassPatch(s4, 4, ez4 - 4, 40, 4);
  const farLot = placeBuilding(s4, 'house', 6, ez4 - 1).building!; // ~30 road steps west of x=36
  const farDoomed = placeBuilding(s4, 'house', 36, ez4 - 1).building!;
  farDoomed.houseTier = 1;
  farDoomed.residents = 5;
  assert.equal(demolishTile(s4, farDoomed.x, farDoomed.z).ok, true);
  const em4 = s4.walkers.find((w) => w.role === 'emigrant' && w.partySize === 5)!;
  assert.ok(em4);
  assert.equal(em4.destBuildingId, undefined, 'Faraway vacant lot beyond nearby range should not divert emigrant');
  const step4 = chooseNextRoadTile(s4, em4);
  assert.ok(step4 && step4.x >= Math.round(em4.x), 'Emigrant with no nearby vacant lot must head toward exitPoint (+X)');
  assert.equal(farLot.houseTier, 0);
});

test('Market Buyer fetches pottery from a further Warehouse even with a closer Granary, ignores Tier 1-3 tents, and distributes pottery evenly across all Tier 4+ houses', () => {
  const s = createInitialGameState('lugdunum');
  s.screen = 'playing';
  s.denarii = 80000;
  clearGrassPatch(s, 6, 8, 38, 12);

  for (let x = 8; x <= 40; x++) {
    assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
  }
  // Roadblock at x=22 keeps Market Trader inside the residential block while Market Buyer passes freely to Granary & Warehouse
  const rb = placeBuilding(s, 'roadblock', 22, 14).building!;
  rb.roadblockOpen = false;

  // Market at x=10, z=15; two Tier 2 tents right beside it (must NOT hoard pottery!)
  const mkt = placeBuilding(s, 'market', 10, 15).building!;
  const tent1 = placeBuilding(s, 'house', 10, 13).building!;
  const tent2 = placeBuilding(s, 'house', 11, 13).building!;
  for (const t of [tent1, tent2]) {
    t.houseTier = 2;
    t.residents = 8;
    t.foodStock = 80;
    t.foodTypes = ['wheat'];
    t.potteryStock = 0;
  }

  // 10 Tier 4 Large Shacks along both sides of the street (x=13..17) waiting for Pottery to evolve to Tier 5
  const tier4Houses: NonNullable<ReturnType<typeof placeBuilding>['building']>[] = [];
  for (let i = 0; i < 10; i++) {
    const hx = 13 + (i % 5);
    const hz = i < 5 ? 13 : 15;
    const h = placeBuilding(s, 'house', hx, hz).building!;
    h.houseTier = 4;
    h.residents = 18;
    h.foodStock = 80;
    h.foodTypes = ['wheat'];
    h.potteryStock = 0;
    h.happiness = 85;
    tier4Houses.push(h);
  }

  // Closer Granary (x=24, ~12 steps away) with 120 Wheat; further Warehouse (x=37, ~25 steps away) with 60 Pottery
  const gran = placeBuilding(s, 'granary', 24, 11).building!;
  gran.localInventory = { wheat: 120 };
  s.stockpile.wheat = 120;

  const wh = placeBuilding(s, 'warehouse', 37, 11).building!;
  wh.localInventory = { pottery: 60 };
  s.stockpile.pottery = 60;

  // Market starts with wheat=3 (< 4, which previously trapped the buyer looping to the closer Granary forever!) and 0 pottery
  mkt.localInventory = { wheat: 3 };
  mkt.walkerCooldown = 0;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);

  let sawWarehouseBuyer = false;
  for (let i = 0; i < 1600; i++) {
    // Isolate pottery distribution from unrelated tier-downgrade timers in this minimal road setup
    for (const h of tier4Houses) h.downgradeTimer = 0;
    for (const t of [tent1, tent2]) t.downgradeTimer = 0;
    stepSimulation(s, 0.05); // 80 real simulated seconds
    if (s.walkers.some((w) => w.role === 'market_buyer' && w.destBuildingId === wh.id)) {
      sawWarehouseBuyer = true;
    }
  }

  assert.equal(
    sawWarehouseBuyer,
    true,
    'Market Buyer must visit the further Pottery Warehouse instead of getting trapped on the closer Granary',
  );
  assert.equal(tent1.potteryStock, 0, 'Tier 2 tents must not hoard pottery before reaching Tier 4');
  assert.equal(tent2.potteryStock, 0, 'Tier 2 tents must not hoard pottery before reaching Tier 4');

  const housesWithPottery = tier4Houses.filter((h) => h.potteryStock >= 15).length;
  assert.equal(
    housesWithPottery,
    tier4Houses.length,
    `All 10 Tier 4 houses must evenly receive pottery (>= 15) instead of a few hoarding it (got ${housesWithPottery}/10: [${tier4Houses.map((h) => Math.round(h.potteryStock)).join(', ')}])`,
  );
});

test('Market with 0 Food and 12 Goods dispatches buyer immediately despite trader cooldown, wakes trader on food arrival, and rescues expired returning cargo', () => {
  const s = createInitialGameState('latium');
  s.screen = 'playing';
  s.denarii = 5000;
  s.immigrantSpawnTimer = 999;

  clearGrassPatch(s, 8, 8, 22, 18);
  for (let x = 10; x <= 20; x++) assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
  const hRes = placeBuilding(s, 'house', 11, 13);
  assert.equal(hRes.ok, true);
  hRes.building!.houseTier = 2;
  hRes.building!.residents = 24;
  hRes.building!.foodStock = 80;
  hRes.building!.foodTypes = ['wheat'];
  const mktRes = placeBuilding(s, 'market', 12, 12);
  assert.equal(mktRes.ok, true);
  const mkt = mktRes.building!;
  const granRes = placeBuilding(s, 'granary', 16, 11);
  assert.equal(granRes.ok, true);
  const gran = granRes.building!;
  gran.localInventory = { wheat: 60 };
  s.stockpile.wheat = 60;

  // Match the exact reported state: 0 Food · 12 Goods with trader still on long cooldown (10s)
  mkt.localInventory = { pottery: 6, furniture: 6 };
  mkt.walkerCooldown = 10;
  mkt.buyerCooldown = 0;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  mkt.workers = BUILDINGS.market.workersRequired;

  // One tiny tick (0.1s) must immediately dispatch a market_buyer to the Granary without waiting 10s
  stepSimulation(s, 0.1);
  const buyer = s.walkers.find((w) => w.role === 'market_buyer' && w.homeBuildingId === mkt.id);
  assert.ok(buyer, 'Food-empty market must dispatch a market_buyer immediately despite trader walkerCooldown');
  assert.equal(buyer.destBuildingId, gran.id, 'Buyer must prioritize the stocked Granary when totalFood < 3');

  // Deliver food back to the goods-only market and verify trader cooldown wakes immediately (<= 0.5s)
  let foodDelivered = false;
  for (let i = 0; i < 400; i++) {
    stepSimulation(s, 0.05);
    if (getMarketFoodTotal(mkt) >= 1) {
      foodDelivered = true;
      break;
    }
  }
  assert.equal(foodDelivered, true, 'Buyer must physically carry food from the Granary back into the market stall');
  assert.ok(
    mkt.walkerCooldown <= 0.6,
    `Returning food to a goods-only market must wake the trader cooldown immediately (got ${mkt.walkerCooldown})`,
  );

  // Verify returning market_buyer cargo is returned to storage (not silently deleted) if steps expire
  const wheatBefore = s.stockpile.wheat;
  gran.localInventory = { wheat: 20 };
  s.stockpile.wheat = 20;
  const strandedBuyer = s.walkers.find((w) => w.role === 'market_buyer');
  if (strandedBuyer) {
    s.walkers = s.walkers.filter((w) => w.id !== strandedBuyer.id);
  }
  s.walkers.push({
    id: 'test-stranded-buyer',
    role: 'market_buyer',
    state: 'returning',
    x: 15,
    z: 14,
    prevX: 16,
    prevZ: 14,
    targetX: 14,
    targetZ: 14,
    homeBuildingId: mkt.id,
    destBuildingId: mkt.id,
    destX: 12.5,
    destZ: 12.5,
    speed: 10,
    stepsRemaining: 1,
    hp: 30,
    maxHp: 30,
    attack: 0,
    attackCooldown: 0,
    carryingAmount: 8,
    carryingBundle: { wheat: 8 },
    thought: 'Returning',
  });
  for (let i = 0; i < 6; i++) {
    stepSimulation(s, 0.05);
  }
  assert.equal(
    s.walkers.some((w) => w.id === 'test-stranded-buyer'),
    false,
    'Expired buyer should be removed',
  );
  assert.ok(
    s.stockpile.wheat >= 28 && (gran.localInventory.wheat ?? 0) >= 28,
    `Expired returning buyer cargo must return to storage instead of vanishing (stockpile=${s.stockpile.wheat}, granary=${gran.localInventory.wheat}, prev=${wheatBefore})`,
  );
});

test('Market Buyer ignores unused luxury goods and fetches only goods needed by nearby house tiers', () => {
  const s = createInitialGameState('latium');
  s.screen = 'playing';
  s.denarii = 10000;
  s.immigrantSpawnTimer = 999;

  clearGrassPatch(s, 8, 8, 30, 18);
  for (let x = 10; x <= 26; x++) assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
  const h = placeBuilding(s, 'house', 11, 13).building!;
  h.houseTier = 2; // Tent: needs NO pottery/furniture/oil/wine
  h.residents = 24;
  h.foodStock = 80;
  h.foodTypes = ['wheat'];

  const mkt = placeBuilding(s, 'market', 12, 12).building!;
  const gran = placeBuilding(s, 'granary', 16, 11).building!;
  const wh = placeBuilding(s, 'warehouse', 21, 11).building!;
  gran.localInventory = { wheat: 40 };
  s.stockpile.wheat = 40;
  wh.localInventory = { pottery: 30, furniture: 30, olive_oil: 30, wine: 30 };
  s.stockpile.pottery = 30;
  s.stockpile.furniture = 30;
  s.stockpile.olive_oil = 30;
  s.stockpile.wine = 30;

  // Market already has 8 wheat; with only Tier 2 tents nearby it must NOT dispatch a buyer for unused goods
  mkt.localInventory = { wheat: 8 };
  mkt.walkerCooldown = 0;
  mkt.buyerCooldown = 0;
  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  mkt.workers = BUILDINGS.market.workersRequired;

  stepSimulation(s, 0.1);
  assert.equal(
    s.walkers.some((w) => w.role === 'market_buyer' && w.destBuildingId === wh.id),
    false,
    'Market serving only Tier 1-3 tents must NOT fetch unused goods from Warehouse',
  );

  // Upgrade the house to Tier 5 (needs pottery, NOT furniture/oil/wine) and verify buyer grabs 12 pottery and 0 unused goods
  h.houseTier = 5;
  h.potteryStock = 0;
  mkt.localInventory = { wheat: 10 };
  mkt.buyerCooldown = 0;
  let pickedBundle: Record<string, number> | null = null;
  for (let i = 0; i < 200; i++) {
    stepSimulation(s, 0.05);
    const b = s.walkers.find((w) => w.role === 'market_buyer' && w.state === 'returning' && w.carryingBundle);
    if (b?.carryingBundle) {
      pickedBundle = { ...b.carryingBundle } as Record<string, number>;
      break;
    }
  }
  assert.ok(pickedBundle, 'Market serving Tier 5 house must fetch pottery from Warehouse');
  assert.equal(pickedBundle.pottery, 12, `Basket must be 100% pottery when only pottery is needed (got ${JSON.stringify(pickedBundle)})`);
  assert.equal(pickedBundle.furniture ?? 0, 0, 'Must not hoard unused furniture for Tier 5 houses');
  assert.equal(pickedBundle.olive_oil ?? 0, 0, 'Must not hoard unused olive_oil for Tier 5 houses');
  assert.equal(pickedBundle.wine ?? 0, 0, 'Must not hoard unused wine for Tier 5 houses');
});

test('Market Traders route via road-BFS across 2-tile-wide plazas straight to starving houses and split up for opposite sides', () => {
  const s = createInitialGameState('lugdunum');
  s.screen = 'playing';
  s.denarii = 30000;
  s.immigrantSpawnTimer = 999;

  clearGrassPatch(s, 4, 6, 38, 22);
  // 2-tile-wide grand plaza (matching user screenshot!) from x=6 to x=34
  for (let x = 6; x <= 34; x++) {
    assert.equal(placeBuilding(s, 'plaza', x, 13).ok, true);
    assert.equal(placeBuilding(s, 'plaza', x, 14).ok, true);
  }
  const mkt = placeBuilding(s, 'market', 19, 15).building!;
  mkt.localInventory = { wheat: 12, pottery: 10 };
  mkt.walkerCooldown = 0;

  // Satisfied center houses directly across from the Market
  const centerVilla = placeBuilding(s, 'house', 19, 12).building!;
  centerVilla.houseTier = 9;
  centerVilla.residents = 56;
  centerVilla.foodStock = 90;
  centerVilla.foodTypes = ['wheat', 'bread', 'fruit'];
  centerVilla.potteryStock = 90;

  // Far east starving Tent (food=0) and Small House (pottery=0) 10+ tiles away across the 2-tile-wide plaza
  const eastTent = placeBuilding(s, 'house', 30, 12).building!;
  eastTent.houseTier = 2;
  eastTent.residents = 10;
  eastTent.foodStock = 0;
  eastTent.foodTypes = [];

  const eastShack = placeBuilding(s, 'house', 29, 12).building!;
  eastShack.houseTier = 4;
  eastShack.residents = 18;
  eastShack.foodStock = 75;
  eastShack.foodTypes = ['wheat'];
  eastShack.potteryStock = 0;

  // Mark center tiles with fresh market coverage so only the needy east side urgently calls for service
  for (let x = 6; x <= 25; x++) {
    s.tiles[tileIndex(x, 12, s.gridSize)].serviceTimers = { market: 180 };
    s.tiles[tileIndex(x, 12, s.gridSize)].marketCoverage = true;
  }

  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  mkt.workers = BUILDINGS.market.workersRequired;
  mkt.walkerCooldown = 0;

  let sawEastHeading = false;
  for (let i = 0; i < 200; i++) {
    stepSimulation(s, 0.05);
    const trader = s.walkers.find((w) => w.role === 'market_trader' && w.homeBuildingId === mkt.id);
    if (trader && trader.targetX > trader.x) {
      sawEastHeading = true;
    }
    if (eastTent.foodStock >= 20 && eastShack.potteryStock >= 20) break;
  }
  assert.equal(sawEastHeading, true, 'Market Trader must steer east down the 2-tile plaza toward starving houses');
  assert.ok(eastTent.foodStock >= 20, `Far east starving tent must receive food (got ${eastTent.foodStock})`);
  assert.ok(eastShack.potteryStock >= 20, `Far east small house must receive pottery (got ${eastShack.potteryStock})`);

  // Verify a second trader splits west when a west house becomes starving while first trader is on the east side
  const westTent = placeBuilding(s, 'house', 9, 12).building!;
  westTent.houseTier = 2;
  westTent.residents = 10;
  westTent.foodStock = 0;
  westTent.foodTypes = [];
  mkt.localInventory = { wheat: 12, pottery: 10 };
  mkt.walkerCooldown = 0;

  let sawWestTrader = false;
  for (let i = 0; i < 200; i++) {
    stepSimulation(s, 0.05);
    if (s.walkers.some((w) => w.role === 'market_trader' && w.homeBuildingId === mkt.id && w.targetX < 18)) {
      sawWestTrader = true;
    }
    if (westTent.foodStock >= 20) break;
  }
  assert.equal(sawWestTrader, true, 'Sibling Market Trader must split west toward newly starving west tent');
  assert.ok(westTent.foodStock >= 20, `Far west starving tent must receive food (got ${westTent.foodStock})`);
});

test('Scarce market stock rationing saves the last pottery for a 0-stock Large Shack instead of a partially stocked Grand Insula', () => {
  const s = createInitialGameState('lugdunum');
  s.screen = 'playing';
  s.denarii = 30000;
  s.immigrantSpawnTimer = 999;

  clearGrassPatch(s, 4, 6, 30, 20);
  for (let x = 6; x <= 24; x++) {
    assert.equal(placeBuilding(s, 'road', x, 12).ok, true);
  }
  const mkt = placeBuilding(s, 'market', 8, 13).building!;
  // Only 1 pottery left (strict scarce rationing: threshold <= 15) and 2 wheat left (strict food rationing: threshold <= 25)
  mkt.localInventory = { pottery: 1, wheat: 2 };
  mkt.walkerCooldown = 0;

  // Closer Grand Insula (pottery=24, food=60, missing second food variety): must NOT take the last pottery or wheat
  const grandInsula = placeBuilding(s, 'house', 11, 11).building!;
  grandInsula.houseTier = 9;
  grandInsula.residents = 56;
  grandInsula.foodStock = 60;
  grandInsula.foodTypes = ['fruit'];
  grandInsula.potteryStock = 24;
  grandInsula.furnitureStock = 90;
  grandInsula.oilStock = 90;
  grandInsula.wineStock = 90;

  // Further Large Shack (pottery=0, food=0): MUST receive the scarce pottery and wheat
  const largeShack = placeBuilding(s, 'house', 16, 11).building!;
  largeShack.houseTier = 4;
  largeShack.residents = 22;
  largeShack.foodStock = 0;
  largeShack.foodTypes = [];
  largeShack.potteryStock = 0;

  recomputeCityFields(s);
  grantLaborAccessForTest(s);
  mkt.workers = BUILDINGS.market.workersRequired;
  mkt.walkerCooldown = 0;

  for (let i = 0; i < 240; i++) {
    stepSimulation(s, 0.05);
    if (largeShack.potteryStock > 0 && largeShack.foodStock > 0) break;
  }

  assert.equal(
    grandInsula.potteryStock <= 24,
    true,
    `Closer Grand Insula (pottery=24) must NOT steal the last pottery from a 0-stock shack (got ${grandInsula.potteryStock})`,
  );
  assert.ok(
    largeShack.potteryStock >= 15,
    `Further 0-stock Large Shack must receive the scarce pottery (got ${largeShack.potteryStock})`,
  );
  assert.ok(
    largeShack.foodStock >= 15,
    `Further 0-stock Large Shack must receive the scarce wheat instead of Grand Insula variety grab (got ${largeShack.foodStock})`,
  );
});

test('Roadblocks can be built on 1x1 and 2x2 plazas (preserving plaza appeal and restoring plaza on clear) and paved with plazas', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 40000;
  const y0 = 12;
  clearGrassPatch(s, 10, y0, 26, 12);

  // 1. Place road strip and upgrade tile (15, y0+4) to a 1x1 plaza
  for (let x = 12; x <= 20; x++) assert.equal(placeBuilding(s, 'road', x, y0 + 4).ok, true);
  assert.equal(placeBuilding(s, 'plaza', 15, y0 + 4).ok, true);
  recomputeCityFields(s);
  const appealWithPlaza = s.tiles[tileIndex(15, y0 + 4, s.gridSize)].desirability;
  assert.ok(appealWithPlaza >= BUILDINGS.plaza.desirability, `Expected plaza desirability >= ${BUILDINGS.plaza.desirability}, got ${appealWithPlaza}`);

  // Place roadblock on top of 1x1 plaza
  const rbRes = placeBuilding(s, 'roadblock', 15, y0 + 4);
  assert.equal(rbRes.ok, true, `Roadblock should place on 1x1 plaza: ${rbRes.reason}`);
  const rb = rbRes.building!;
  assert.equal(rb.type, 'roadblock');
  assert.equal(rb.onPlaza, true);
  assert.equal(s.tiles[tileIndex(15, y0 + 4, s.gridSize)].desirability, appealWithPlaza, 'Roadblock on plaza must preserve plaza desirability');

  // Verify roadblock on plaza still turns back patrolling prefects
  const prefectAtGate: WalkerEntity = {
    id: 'test_pref_plaza_rb',
    role: 'prefect',
    x: 14,
    z: y0 + 4,
    targetX: 14,
    targetZ: y0 + 4,
    prevX: 13,
    prevZ: y0 + 4,
    homeBuildingId: null,
    speed: 1.8,
    stepsRemaining: 28,
    visitedTiles: [tileIndex(13, y0 + 4, s.gridSize), tileIndex(14, y0 + 4, s.gridSize)],
    hp: 45,
    maxHp: 45,
    attack: 8,
    attackCooldown: 0,
    state: 'roaming',
  };
  assert.deepEqual(chooseNextRoadTile(s, prefectAtGate), { x: 13, z: y0 + 4 });

  // Clearing the roadblock refunds 40% of roadblock cost and restores the 1x1 plaza
  const beforeClear = s.denarii;
  const clr = demolishTile(s, 15, y0 + 4);
  assert.equal(clr.ok, true);
  assert.equal(clr.refund, Math.round(BUILDINGS.roadblock.cost * 0.4));
  assert.equal(s.denarii, beforeClear + Math.round(BUILDINGS.roadblock.cost * 0.4));
  const restoredTile = s.tiles[tileIndex(15, y0 + 4, s.gridSize)];
  const restoredB = s.buildings.find((b) => b.id === restoredTile.buildingId)!;
  assert.equal(restoredB.type, 'plaza');
  assert.equal(restoredB.size ?? 1, 1);

  // 2. Build a 2x2 merged Grand Plaza and place a roadblock on one corner -> splits into 3x 1x1 plazas + onPlaza roadblock
  for (const [px, pz] of [[24, y0 + 2], [25, y0 + 2], [24, y0 + 3], [25, y0 + 3]]) {
    assert.equal(placeBuilding(s, 'road', px, pz).ok, true);
    assert.equal(placeBuilding(s, 'plaza', px, pz).ok, true);
  }
  const grandBefore = s.buildings.find((b) => b.x === 24 && b.z === y0 + 2 && b.type === 'plaza');
  assert.equal(grandBefore?.size, 2, 'Expected 2x2 merged Grand Plaza before roadblock placement');

  const splitRbRes = placeBuilding(s, 'roadblock', 24, y0 + 2);
  assert.equal(splitRbRes.ok, true, `Roadblock should place on 2x2 plaza: ${splitRbRes.reason}`);
  assert.equal(splitRbRes.building!.onPlaza, true);
  for (const [px, pz] of [[25, y0 + 2], [24, y0 + 3], [25, y0 + 3]]) {
    const sub = s.buildings.find((b) => b.id === s.tiles[tileIndex(px, pz, s.gridSize)].buildingId);
    assert.equal(sub?.type, 'plaza', `Split tile (${px},${pz}) must retain 1x1 plaza`);
    assert.equal(sub?.size, 1);
  }

  // Clearing the corner roadblock restores the 4th plaza and re-merges the 2x2 Grand Plaza
  assert.equal(demolishTile(s, 24, y0 + 2).ok, true);
  const grandAfter = s.buildings.find((b) => b.x === 24 && b.z === y0 + 2 && b.type === 'plaza');
  assert.equal(grandAfter?.size, 2, 'Clearing roadblock on split plaza should re-merge back into 2x2 Grand Plaza');

  // 3. Upgrade an existing road-roadblock with plaza tool, then undo cleanly
  const plainRb = placeBuilding(s, 'roadblock', 18, y0 + 4).building!;
  assert.ok(!plainRb.onPlaza);
  const snap = captureUndoSnapshot(s, 'Pave Roadblock');
  const paveRes = placeBuilding(s, 'plaza', 18, y0 + 4);
  assert.equal(paveRes.ok, true, `Plaza should pave under existing roadblock: ${paveRes.reason}`);
  assert.equal(plainRb.onPlaza, true);
  finalizeUndoSnapshot(snap, s);
  applyUndoSnapshot(s, snap);
  assert.ok(!plainRb.onPlaza, 'Undo must revert roadblock.onPlaza back to false/undefined');

  // 4. Roadblock still cannot be placed on a plaza tile crossed by an aqueduct
  assert.equal(placeBuilding(s, 'aqueduct', 15, y0 + 3).ok, true);
  assert.equal(placeBuilding(s, 'aqueduct', 15, y0 + 5).ok, true);
  assert.equal(placeBuilding(s, 'aqueduct', 15, y0 + 4).ok, true);
  assert.equal(s.tiles[tileIndex(15, y0 + 4, s.gridSize)].hasAqueduct, true);
  assert.equal(placeBuilding(s, 'roadblock', 15, y0 + 4).ok, false, 'Roadblock must be rejected on aqueduct-crossed plaza');
});

test('Market walkers avoid single-tile oscillation, partial-staffing empty buyer loops, and disconnected buyer pacing', () => {
  // 1. Market trader with scarce/bread stock beside houses above rationing/delivery thresholds never ping-pongs A -> B -> A on interior tiles
  for (const inv of [
    { bread: 2, pottery: 3 },
    { bread: 10, pottery: 3 },
  ]) {
    const s = createInitialGameState('lugdunum');
    s.screen = 'playing';
    s.denarii = 30000;
    s.immigrantSpawnTimer = 999;
    clearGrassPatch(s, 10, 10, 28, 18);
    for (let x = 12; x <= 26; x++) assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
    const mkt = placeBuilding(s, 'market', 14, 15).building!;
    mkt.workers = BUILDINGS.market.workersRequired;
    mkt.hasLaborAccess = true;
    mkt.laborAccessTimer = 999;
    mkt.localInventory = { ...inv };
    mkt.walkerCooldown = 0;
    mkt.buyerCooldown = 999;

    const h1 = placeBuilding(s, 'house', 16, 13).building!;
    h1.houseTier = 4;
    h1.residents = 8;
    h1.foodStock = inv.bread <= 2 ? 40 : 52;
    h1.foodTypes = ['bread'];
    h1.potteryStock = 22;

    const h2 = placeBuilding(s, 'house', 24, 13).building!;
    h2.houseTier = 1;
    h2.residents = 5;
    h2.foodStock = 80;
    h2.foodTypes = ['bread'];

    const recentByTrader = new Map<string, string[]>();
    for (let i = 0; i < 600; i++) {
      stepSimulation(s, 0.05);
      const tr = s.walkers.find((w) => w.role === 'market_trader' && w.homeBuildingId === mkt.id);
      if (!tr) continue;
      const curX = Math.round(tr.x);
      const curZ = Math.round(tr.z);
      const key = `${curX},${curZ}`;
      const hist = recentByTrader.get(tr.id) ?? [];
      if (hist[hist.length - 1] !== key) {
        hist.push(key);
        recentByTrader.set(tr.id, hist);
        if (hist.length >= 3) {
          const [a, b, c] = hist.slice(-3);
          const [bx] = b.split(',').map(Number);
          const isDeadEnd = bx === 12 || bx === 26;
          if (!isDeadEnd) {
            assert.notEqual(
              a,
              c,
              `Market trader (${JSON.stringify(inv)}) oscillated ${a} -> ${b} -> ${c} on non-dead-end road`,
            );
          }
        }
      }
    }
    assert.ok(recentByTrader.size >= 1, 'Expected at least one market_trader to patrol');
  }

  // 2. Partially staffed market (workers = 1) holding { wheat: 6, pottery: 4 } does not spawn empty-handed market_buyer loops
  {
    const s = createInitialGameState('lugdunum');
    s.screen = 'playing';
    s.denarii = 30000;
    s.immigrantSpawnTimer = 999;
    clearGrassPatch(s, 8, 8, 28, 20);
    for (let x = 10; x <= 24; x++) assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
    const mkt = placeBuilding(s, 'market', 12, 15).building!;
    mkt.hasLaborAccess = true;
    mkt.laborAccessTimer = 999;
    mkt.localInventory = { wheat: 6, pottery: 4 };
    mkt.walkerCooldown = 999;
    mkt.buyerCooldown = 999;

    const h = placeBuilding(s, 'house', 14, 13).building!;
    h.houseTier = 4;
    h.residents = 3;
    h.foodStock = 80;
    h.potteryStock = 80;

    const gran = placeBuilding(s, 'granary', 16, 15).building!;
    gran.localInventory = { wheat: 20 };
    const wh = placeBuilding(s, 'warehouse', 20, 15).building!;
    wh.localInventory = { pottery: 20 };
    s.stockpile.wheat = 20;
    s.stockpile.pottery = 20;

    // placeBuilding('granary'/'warehouse') resets market buyerCooldown to 0, so pause it after placement
    // and warm up one tick so workforce allocation stabilizes mkt.workers at 1 (stallFoodCap=6, stallGoodCap=4).
    mkt.buyerCooldown = 999;
    stepSimulation(s, 0.05);
    assert.equal(mkt.workers, 1, `Expected partially staffed market at 1 worker, got ${mkt.workers}`);
    assert.equal(
      s.walkers.filter((w) => w.role === 'market_buyer' && w.homeBuildingId === mkt.id).length,
      0,
      'Expected no market_buyer out after warmup tick',
    );
    mkt.buyerCooldown = 0;

    let spawnedBuyer = false;
    for (let i = 0; i < 60; i++) {
      stepSimulation(s, 0.05);
      if (s.walkers.some((w) => w.role === 'market_buyer' && w.homeBuildingId === mkt.id)) {
        spawnedBuyer = true;
      }
    }
    assert.equal(
      spawnedBuyer,
      false,
      'Partially staffed market already at stallFoodCap=6/stallGoodCap=4 must not spawn empty market_buyer loops',
    );
  }

  // 3. Returning market_buyer whose road is severed mid-trip rescues cargo and despawns cleanly instead of pacing
  {
    const s = createInitialGameState('lugdunum');
    s.screen = 'playing';
    s.denarii = 30000;
    s.immigrantSpawnTimer = 999;
    clearGrassPatch(s, 8, 8, 28, 20);
    for (let x = 10; x <= 24; x++) assert.equal(placeBuilding(s, 'road', x, 14).ok, true);
    const mkt = placeBuilding(s, 'market', 12, 15).building!;
    mkt.workers = BUILDINGS.market.workersRequired;
    mkt.walkerCooldown = 999;
    mkt.buyerCooldown = 999;

    const gran = placeBuilding(s, 'granary', 21, 15).building!;
    gran.localInventory = { wheat: 0 };
    const wheatBefore = s.stockpile.wheat ?? 0;

    s.walkers.push({
      id: 'w_stranded_buyer',
      role: 'market_buyer',
      x: 20,
      z: 14,
      targetX: 20,
      targetZ: 14,
      prevX: 21,
      prevZ: 14,
      homeBuildingId: mkt.id,
      destBuildingId: mkt.id,
      destX: mkt.x,
      destZ: mkt.z,
      speed: 2.25,
      stepsRemaining: 40,
      hp: 40,
      maxHp: 40,
      attack: 0,
      attackCooldown: 0,
      state: 'returning',
      carryingBundle: { wheat: 6 },
      carryingAmount: 6,
      thought: 'Returning',
    });

    // Sever road at x = 17
    demolishTile(s, 17, 14);
    for (let i = 0; i < 40; i++) {
      stepSimulation(s, 0.1);
    }
    assert.equal(
      s.walkers.some((w) => w.id === 'w_stranded_buyer'),
      false,
      'Disconnected returning market_buyer must despawn cleanly instead of pacing',
    );
    assert.equal(
      s.stockpile.wheat,
      wheatBefore + 6,
      'Disconnected returning market_buyer must rescue its carryingBundle back into storage',
    );
  }
});

test('Cohort variety: zero-weapons velites, distinct roles/stats, arrows/javelins, cavalry charge/flank, save round-trip', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 20000;
  const rz = s.entryPoint.z;
  clearGrassPatch(s, 14, rz - 12, 24, 12);

  const fortA = placeBuilding(s, 'fort', 16, rz - 6).building!;
  const fortB = placeBuilding(s, 'fort', 22, rz - 6).building!;
  const fortC = placeBuilding(s, 'fort', 28, rz - 6).building!;

  // Velites recruit cleanly with 0 weapons in storage (each fort starts with 1 starter hastati cohort)
  s.stockpile.weapons = 0;
  const vRes = recruitCohort(s, fortA.id, 'velites');
  assert.equal(vRes.ok, true, 'Velites must recruit with 0 weapons');
  const velRec = s.cohorts.find((c) => c.type === 'velites')!;
  assert.equal(velRec.formation, 'skirmish', 'Velites should default to skirmish formation');

  // Armed cohorts require weapons
  assert.equal(recruitCohort(s, fortB.id, 'hastati').ok, false, 'Hastati must require weapons');

  s.stockpile.weapons = 30;
  assert.equal(recruitCohort(s, fortB.id, 'sagittarii').ok, true);
  assert.equal(recruitCohort(s, fortC.id, 'equites').ok, true);

  stepSimulation(s, 0.05);

  const velW = s.walkers.find((w) => w.role === 'veles')!;
  const hasW = s.walkers.find((w) => w.role === 'legionary')!;
  const sagW = s.walkers.find((w) => w.role === 'sagittarius')!;
  const equW = s.walkers.find((w) => w.role === 'eques')!;
  assert.ok(velW && hasW && sagW && equW, 'All 4 cohort types must spawn distinct walker roles');
  assert.ok(hasW.maxHp > equW.maxHp && equW.maxHp > velW.maxHp && velW.maxHp > sagW.maxHp, 'Cohort base HP hierarchy must be hastati > equites > velites > sagittarii');
  assert.ok(equW.speed > hasW.speed, 'Equites must move faster than Hastati');

  // Ranged archery test: sagittarii fires arrow projectile from ~5 tiles
  const archState = createInitialGameState('tarraco');
  archState.screen = 'playing';
  archState.denarii = 20000;
  clearGrassPatch(archState, 14, 14, 16, 16);
  archState.stockpile.weapons = 20;
  const f1 = placeBuilding(archState, 'fort', 16, 16).building!;
  recruitCohort(archState, f1.id, 'sagittarii');
  const sagCoh = archState.cohorts.find((c) => c.type === 'sagittarii')!;
  archState.walkers.push(
    {
      id: 'sag_rng',
      role: 'sagittarius',
      x: 20,
      z: 20,
      prevX: 20,
      prevZ: 20,
      targetX: 20,
      targetZ: 20,
      speed: 2.2,
      hp: 97,
      maxHp: 97,
      attack: 20,
      attackCooldown: 0,
      homeBuildingId: f1.id,
      cohortId: sagCoh.id,
      stepsRemaining: 24,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'raid_far',
      role: 'raider',
      x: 25,
      z: 20,
      prevX: 25,
      prevZ: 20,
      targetX: 25,
      targetZ: 20,
      speed: 0,
      hp: 200,
      maxHp: 200,
      attack: 10,
      attackCooldown: 5,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
  );
  stepSimulation(archState, 0.05);
  const arrowProj = archState.combatProjectiles.find((p) => p.kind === 'arrow');
  assert.ok(arrowProj, 'Sagittarii must fire a visible arrow projectile from ~5 tiles');
  const raidFar = archState.walkers.find((w) => w.id === 'raid_far')!;
  assert.ok(raidFar.hp < 200, 'Arrow shot must damage the distant raider');
  const sagRng = archState.walkers.find((w) => w.id === 'sag_rng')!;
  assert.ok(Math.abs(sagRng.x - 20) < 0.01, 'Sagittarii must shoot from range without closing to melee');

  // Ranged javelin test: velites throws javelin projectile from ~3 tiles
  const velCohFort = placeBuilding(archState, 'fort', 24, 24).building!;
  recruitCohort(archState, velCohFort.id, 'velites');
  const velCoh = archState.cohorts.find((c) => c.type === 'velites')!;
  archState.walkers.push(
    {
      id: 'vel_rng',
      role: 'veles',
      x: 20,
      z: 28,
      prevX: 20,
      prevZ: 28,
      targetX: 20,
      targetZ: 28,
      speed: 2.55,
      hp: 110,
      maxHp: 110,
      attack: 16,
      attackCooldown: 0,
      homeBuildingId: velCohFort.id,
      cohortId: velCoh.id,
      stepsRemaining: 24,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'raid_mid',
      role: 'raider',
      x: 23,
      z: 28,
      prevX: 23,
      prevZ: 28,
      targetX: 23,
      targetZ: 28,
      speed: 0,
      hp: 200,
      maxHp: 200,
      attack: 10,
      attackCooldown: 5,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
  );
  stepSimulation(archState, 0.05);
  assert.ok(archState.combatProjectiles.some((p) => p.kind === 'javelin'), 'Velites must throw a visible javelin projectile from ~3 tiles');
  assert.ok(archState.walkers.find((w) => w.id === 'raid_mid')!.hp < 200, 'Javelin throw must damage the raider');

  // Equites charge shock (1.5x) and flanking (+40%) test
  const cavState = createInitialGameState('tarraco');
  cavState.screen = 'playing';
  cavState.denarii = 20000;
  clearGrassPatch(cavState, 14, 14, 16, 16);
  cavState.stockpile.weapons = 20;
  const cf = placeBuilding(cavState, 'fort', 16, 16).building!;
  recruitCohort(cavState, cf.id, 'equites');
  const eqCoh = cavState.cohorts.find((c) => c.type === 'equites')!;
  setCohortFormation(cavState, eqCoh.id, 'testudo'); // isolate charge & flank multipliers from wedge
  cavState.walkers.push(
    {
      id: 'eq_chg',
      role: 'eques',
      x: 20,
      z: 20,
      prevX: 20,
      prevZ: 20,
      targetX: 20,
      targetZ: 20,
      speed: 3.35,
      hp: 145,
      maxHp: 145,
      attack: 20,
      attackCooldown: 0,
      chargeReady: 2.5,
      homeBuildingId: cf.id,
      cohortId: eqCoh.id,
      stepsRemaining: 24,
      state: 'fighting',
      thought: '',
    },
    {
      id: 'ally_flank',
      role: 'prefect',
      x: 21.8,
      z: 20,
      prevX: 21.8,
      prevZ: 20,
      targetX: 21.8,
      targetZ: 20,
      speed: 0,
      hp: 100,
      maxHp: 100,
      attack: 0,
      attackCooldown: 5,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
    {
      id: 'raid_cav',
      role: 'raider',
      x: 21,
      z: 20,
      prevX: 21,
      prevZ: 20,
      targetX: 21,
      targetZ: 20,
      speed: 0,
      hp: 200,
      maxHp: 200,
      attack: 10,
      attackCooldown: 5,
      homeBuildingId: null,
      stepsRemaining: 20,
      state: 'roaming',
      thought: '',
    },
  );
  stepSimulation(cavState, 0.05);
  const raidCav = cavState.walkers.find((w) => w.id === 'raid_cav')!;
  // 20 * 1.4 (flank) * 1.5 (charge) = 42 damage -> 200 - 42 = 158
  assert.equal(raidCav.hp, 158, 'Equites charge (1.5x) + flanking (1.4x) must deal 42 damage on 20 base attack');
  assert.equal(cavState.walkers.find((w) => w.id === 'eq_chg')!.chargeReady, 0, 'Charge shock must reset after impact');

  // Save/load round-trip preserves all 4 cohort types, walker roles, and projectile kind
  const { json } = exportSaveFileJson(archState, 'cohort-variety');
  const loaded = importSaveFileJson(json)!;
  assert.ok(loaded, 'Save round-trip must succeed');
  assert.ok(loaded.cohorts.some((c) => c.type === 'sagittarii'));
  assert.ok(loaded.cohorts.some((c) => c.type === 'velites'));
  assert.ok(loaded.walkers.some((w) => w.role === 'sagittarius'));
  assert.ok(loaded.walkers.some((w) => w.role === 'veles'));
  assert.ok(loaded.combatProjectiles.some((p) => p.kind === 'arrow'));
  assert.ok(loaded.combatProjectiles.some((p) => p.kind === 'javelin'));
});

test('2×2 Thick Walls auto-merge, support wall-mounted 2×2 Ballista Towers with stronger heavy bolts, and deploy patrolling Wall Sentinels', () => {
  const s = createInitialGameState('tarraco');
  s.screen = 'playing';
  s.denarii = 50000;
  const ez = s.entryPoint.z;
  clearGrassPatch(s, 14, ez - 10, 20, 10);

  // 1. Place 4 adjacent 1×1 walls -> auto-merge into 1 size=2 Thick Wall (maxHp 620)
  const wx = 18;
  const wz = ez - 4;
  assert.equal(placeBuilding(s, 'wall', wx, wz).ok, true);
  assert.equal(placeBuilding(s, 'wall', wx + 1, wz).ok, true);
  assert.equal(placeBuilding(s, 'wall', wx, wz + 1).ok, true);
  assert.equal(placeBuilding(s, 'wall', wx + 1, wz + 1).ok, true);
  const thickId = s.tiles[tileIndex(wx, wz, s.gridSize)].buildingId!;
  const thickWall = s.buildings.find((b) => b.id === thickId)!;
  assert.equal(thickWall.type, 'wall');
  assert.equal(thickWall.size, 2);
  assert.equal(thickWall.maxHp, 620);
  assert.equal(s.tiles[tileIndex(wx + 1, wz + 1, s.gridSize)].buildingId, thickId);

  // Demolishing a 2×2 Thick Wall refunds 4× the single-wall refund
  const denBeforeDemo = s.denarii;
  const demo = demolishTile(s, wx, wz);
  assert.equal(demo.ok, true);
  const expectedWallRefund = Math.round(BUILDINGS.wall.cost * 0.4 * 4);
  assert.equal(demo.refund, expectedWallRefund, 'Thick Wall demolish must refund 4× wall refund');
  assert.equal(s.denarii - denBeforeDemo, expectedWallRefund);
  assert.equal(s.tiles[tileIndex(wx, wz, s.gridSize)].buildingId, null);

  // 2. Ballista Tower placement rules: fails on bare grass, succeeds on 2×2 wall AND 2×3 wall (splitting leftovers)
  assert.equal(canPlaceBuilding(s, 'ballista_tower', wx, wz).ok, false, 'Cannot place ballista_tower on bare grass');

  // Build a 2×3 wall strip (wx..wx+2, wz..wz+1)
  for (let dx = 0; dx < 3; dx++) {
    assert.equal(placeBuilding(s, 'wall', wx + dx, wz).ok, true);
    assert.equal(placeBuilding(s, 'wall', wx + dx, wz + 1).ok, true);
  }
  assert.equal(canPlaceBuilding(s, 'ballista_tower', wx, wz).ok, true);
  const towerRes = placeBuilding(s, 'ballista_tower', wx, wz);
  assert.equal(towerRes.ok, true);
  const tower = towerRes.building!;
  assert.equal(tower.size, 2);
  // Leftover column at wx+2 must stay intact as wall tiles
  const remTop = s.buildings.find((b) => b.id === s.tiles[tileIndex(wx + 2, wz, s.gridSize)].buildingId);
  const remBot = s.buildings.find((b) => b.id === s.tiles[tileIndex(wx + 2, wz + 1, s.gridSize)].buildingId);
  assert.equal(remTop?.type, 'wall');
  assert.equal(remBot?.type, 'wall');

  // Place a connected 1×1 gatehouse south of the leftover wall for patrol reachability
  placeBuilding(s, 'wall', wx + 3, wz);

  // 3. Standalone 1×1 watchtower for side-by-side bolt/range/damage comparison
  const wt = placeBuilding(s, 'watchtower', 26, wz - 3).building!;
  wt.hasLaborAccess = true;
  wt.laborAccessTimer = 120;
  wt.workers = BUILDINGS.watchtower.workersRequired;
  wt.walkerCooldown = 0;

  tower.hasLaborAccess = true;
  tower.laborAccessTimer = 120;
  tower.workers = BUILDINGS.ballista_tower.workersRequired; // 8 -> 2 sentinels
  tower.walkerCooldown = 0;

  // 4. Raider at ~8.5 tiles from ballista_tower center (18.5, wz+0.5) -> out of watchtower range (6.2)
  const farRaiderX = tower.x + 0.5;
  const farRaiderZ = tower.z + 0.5 - 8.5; // wait: check ez-4-8.5 is in bounds (ez ~ 24-30 on tarraco)
  s.walkers.push({
    id: 'raider_far',
    role: 'raider',
    x: farRaiderX,
    z: Math.max(2, farRaiderZ),
    prevX: farRaiderX,
    prevZ: Math.max(2, farRaiderZ),
    targetX: farRaiderX,
    targetZ: Math.max(2, farRaiderZ),
    speed: 0,
    hp: 200,
    maxHp: 200,
    attack: 10,
    attackCooldown: 5,
    homeBuildingId: null,
    stepsRemaining: 20,
    state: 'roaming',
    thought: '',
  });
  stepSimulation(s, 0.05);
  const farRaider = s.walkers.find((w) => w.id === 'raider_far')!;
  assert.equal(farRaider.hp, 156, '2×2 Ballista Tower must deal 44 damage at ~8.5 tiles');
  assert.ok(tower.ballistaYaw !== undefined, 'Ballista Tower must aim ballistaYaw toward its target');
  assert.ok(
    s.combatProjectiles.some((p) => p.kind === 'heavy_ballista'),
    '2×2 Ballista Tower must fire heavy_ballista bolts',
  );

  // Also test 1×1 watchtower deals 20 damage with light 'ballista' bolt within 6.2 tiles
  s.combatProjectiles = [];
  tower.walkerCooldown = 5;
  s.walkers.push({
    id: 'raider_wt',
    role: 'raider',
    x: wt.x + 4.0,
    z: wt.z,
    prevX: wt.x + 4.0,
    prevZ: wt.z,
    targetX: wt.x + 4.0,
    targetZ: wt.z,
    speed: 0,
    hp: 100,
    maxHp: 100,
    attack: 10,
    attackCooldown: 5,
    homeBuildingId: null,
    stepsRemaining: 20,
    state: 'roaming',
    thought: '',
  });
  stepSimulation(s, 0.05);
  assert.equal(s.walkers.find((w) => w.id === 'raider_wt')!.hp, 80, '1×1 Watchtower must deal 20 damage');
  assert.ok(
    s.combatProjectiles.some((p) => p.kind === 'ballista'),
    '1×1 Watchtower must fire light ballista bolts',
  );

  // 5. Sentinel deployment scales with staffing (2 at workers=8, trimmed to 1 at workers=4) & throws elevated javelins
  // Note: clear raiders first so sentinels stay spawned cleanly
  s.walkers = s.walkers.filter((w) => w.role !== 'raider');
  tower.workers = 8;
  tower.hasLaborAccess = true;
  tower.laborAccessTimer = 120;
  stepSimulation(s, 0.05);
  stepSimulation(s, 0.05);
  const sentinelsFull = s.walkers.filter((w) => w.role === 'sentinel' && w.homeBuildingId === tower.id && !w.koTimer);
  assert.equal(sentinelsFull.length, 2, 'Ballista Tower with >=6 workers must deploy 2 sentinels');

  // Drop staffing to 4 -> trims back to 1 sentinel
  tower.workers = 4;
  stepSimulation(s, 0.05);
  const sentinelsHalf = s.walkers.filter((w) => w.role === 'sentinel' && w.homeBuildingId === tower.id && !w.koTimer);
  assert.equal(sentinelsHalf.length, 1, 'Ballista Tower with 2..5 workers must keep 1 sentinel');

  // Sentinel patrolling connected rampart tiles throws elevated javelin at raider within 5.2 tiles
  const activeSent = sentinelsHalf[0];
  activeSent.attackCooldown = 0;
  s.combatProjectiles = [];
  s.walkers.push({
    id: 'raider_near',
    role: 'raider',
    x: activeSent.x,
    z: activeSent.z + 3.5,
    prevX: activeSent.x,
    prevZ: activeSent.z + 3.5,
    targetX: activeSent.x,
    targetZ: activeSent.z + 3.5,
    speed: 0,
    hp: 100,
    maxHp: 100,
    attack: 10,
    attackCooldown: 5,
    homeBuildingId: null,
    stepsRemaining: 20,
    state: 'roaming',
    thought: '',
  });
  stepSimulation(s, 0.05);
  const elevatedJav = s.combatProjectiles.find((p) => p.kind === 'javelin');
  assert.ok(elevatedJav && (elevatedJav.fromYOffset ?? 0) > 2, 'Sentinel must throw elevated javelin (fromYOffset > 2)');
  assert.equal(s.walkers.find((w) => w.id === 'raider_near')!.hp, 86, 'Sentinel javelin must deal 14 damage');

  // 6. Raiders are blocked by Ballista Tower and attack it like a wall
  assert.equal(placeBuilding(s, 'house', tower.x, ez - 1).ok, true);
  tower.walkerCooldown = 5;
  wt.walkerCooldown = 5;
  const towerHpBefore = tower.hp;
  const wallBreaker = s.walkers.find((w) => w.id === 'raider_near')!;
  wallBreaker.x = tower.x;
  wallBreaker.z = tower.z - 1;
  wallBreaker.attackCooldown = 0;
  wallBreaker.speed = 2;
  stepSimulation(s, 0.05);
  assert.ok(tower.hp < towerHpBefore && wallBreaker.state === 'fighting', 'Raiders must be blocked by Ballista Tower');

  // 7. Demolishing Ballista Tower removes its home sentinels and restores intact 2×2 Thick Wall
  const demoTower = demolishTile(s, tower.x, tower.z);
  assert.equal(demoTower.ok, true);
  assert.equal(
    s.walkers.filter((w) => w.role === 'sentinel' && w.homeBuildingId === tower.id).length,
    0,
    'Demolishing Ballista Tower must remove its home sentinels',
  );
  const restored = s.buildings.find((b) => b.id === s.tiles[tileIndex(tower.x, tower.z, s.gridSize)].buildingId)!;
  assert.equal(restored.type, 'wall');
  assert.equal(restored.size, 2);
  assert.equal(restored.maxHp, 620);
});

test('glacier, dune, and maquis placement, clearing, scenic appeal, icy alpine weather, and sandbox names', () => {
  const s = createInitialGameState('sandbox', {
    biome: 'northern',
    alpineSubtype: 'icy',
    seed: 101,
    startingDenarii: 20000,
    threatLevel: 'peaceful',
    disasters: 'off',
    mapSize: 64,
  });
  s.denarii = 20000;

  // Prepare isolated clean patch in the middle-north
  const clearPatch = (cx: number, cz: number, terrain: 'glacier' | 'dune' | 'maquis' | 'grass') => {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = s.tiles[tileIndex(cx + dx, cz + dz, s.gridSize)];
        t.buildingId = null;
        t.terrain = 'grass';
        t.elevation = 0.02;
        t.hasAqueduct = false;
        t.rampDir = undefined;
      }
    }
    const center = s.tiles[tileIndex(cx, cz, s.gridSize)];
    center.terrain = terrain;
    return center;
  };

  // Glacier blocks all buildings and boosts orthogonal neighbor desirability by +2
  const gTile = clearPatch(20, 12, 'glacier');
  assert.equal(canPlaceBuilding(s, 'road', gTile.x, gTile.z).ok, false);
  assert.equal(canPlaceBuilding(s, 'house', gTile.x, gTile.z).ok, false);
  recomputeCityFields(s);
  assert.equal(gTile.desirability, 3);
  assert.ok(s.tiles[tileIndex(gTile.x + 1, gTile.z, s.gridSize)].desirability >= 2);

  // Dune allows road, wall, aqueduct, watchtower, roadblock; blocks house & wheat_farm
  const dTile = clearPatch(30, 12, 'dune');
  assert.equal(placeBuilding(s, 'road', 29, 12).ok, true);
  for (const allowed of ['road', 'wall', 'aqueduct', 'watchtower', 'roadblock'] as const) {
    assert.equal(canPlaceBuilding(s, allowed, dTile.x, dTile.z).ok, true, `dune must allow ${allowed}`);
  }
  const duneHouse = canPlaceBuilding(s, 'house', dTile.x, dTile.z);
  assert.equal(duneHouse.ok, false);
  assert.match(duneHouse.reason ?? '', /dune/i);
  assert.equal(canPlaceBuilding(s, 'wheat_farm', dTile.x, dTile.z).ok, false);

  // Maquis has base appeal 4 (+2 neighbor), allows house, olive_grove, vineyard, rejects wheat_farm; house clears to grass
  const mTile = clearPatch(40, 12, 'maquis');
  recomputeCityFields(s);
  assert.equal(mTile.desirability, 4);
  assert.ok(s.tiles[tileIndex(mTile.x + 1, mTile.z, s.gridSize)].desirability >= 2);
  assert.equal(placeBuilding(s, 'road', 39, 12).ok, true);
  assert.equal(canPlaceBuilding(s, 'house', mTile.x, mTile.z).ok, true);
  assert.equal(canPlaceBuilding(s, 'wheat_farm', mTile.x, mTile.z).ok, false);
  // 3x3 olive_grove & vineyard fit cleanly on maquis patch
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      s.tiles[tileIndex(40 + dx, 12 + dz, s.gridSize)].terrain = 'maquis';
    }
  }
  assert.equal(canPlaceBuilding(s, 'olive_grove', 40, 12).ok, true);
  assert.equal(canPlaceBuilding(s, 'vineyard', 40, 12).ok, true);
  assert.equal(placeBuilding(s, 'house', 40, 12).ok, true);
  assert.equal(s.tiles[tileIndex(40, 12, s.gridSize)].terrain, 'grass');

  // Icy alpine winter/autumn/spring snow behavior
  s.season = 'Winter';
  s.year = 112;
  s.month = 1;
  s.simTime = 1; // roll = (112*17 + 1*31 + 1) % 100 = 36 < 82
  s.weatherTimer = 0;
  stepWeather(s, 0.1);
  assert.equal(s.weather, 'snow');

  s.season = 'Autumn';
  s.month = 9;
  s.simTime = 10; // roll = (1904 + 279 + 10) % 100 = 93 -> clear
  s.weatherTimer = 0;
  stepWeather(s, 0.1);
  assert.equal(s.weather, 'clear');

  s.season = 'Spring';
  s.month = 4;
  s.simTime = 2; // roll = (1904 + 124 + 2) % 100 = 30 < 38 -> snow
  s.weatherTimer = 0;
  stepWeather(s, 0.1);
  assert.equal(s.weather, 'snow');

  // Sandbox city display names
  assert.equal(getScenarioDisplayName('sandbox', 'northern', 'Vindobona'), 'Vindobona (Alpine)');
  assert.equal(getScenarioDisplayName('sandbox', 'arid', 'Palmyra'), 'Palmyra (Oasis)');
  assert.equal(getScenarioDisplayName('sandbox', 'mediterranean', 'Capua'), 'Capua (Sandbox)');
  assert.equal(getScenarioDisplayName('sandbox', 'northern'), 'Alpine Sandbox');

  // Decorative distant cities cannot have trade charters opened
  const deco = s.tradeCities.find((c) => c.tradeable === false);
  assert.ok(deco, 'expected decorative non-tradeable city on sandbox map');
  const openDeco = openTradeRoute(s, deco.id);
  assert.equal(openDeco.ok, false);
  assert.equal(openDeco.reason, 'No trade route available');
  assert.equal(deco.isOpen, false);
});
