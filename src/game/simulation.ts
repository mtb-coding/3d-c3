import {
  BUILDINGS,
  CAESAR_GIFTS,
  COHORT_SPECS,
  createInitialCampaigns,
  createInitialTradeCities,
  DILEMMA_TEMPLATES,
  FESTIVAL_TIERS,
  FOOD_RESOURCES,
  getBuildingFootprint,
  GOD_TEMPLATES,
  HOUSING_TIERS,
  IMPERIAL_EDICTS,
  MARKET_SHOCK_TEMPLATES,
  MAX_HOUSING_TIER,
  PATRICIAN_MIN_TIER,
  RESOURCE_LIST,
  RESOURCES,
  SCENARIOS,
} from './catalog';
import type {
  BuildingCategory,
  BuildingEntity,
  BuildingLogisticsStatus,
  BuildingType,
  CampaignPosture,
  CareerProfile,
  CohortType,
  EdictId,
  FestivalSize,
  FormationType,
  GameState,
  GodId,
  GodStatus,
  MaritimeEntity,
  ProvinceBiome,
  ResourceId,
  SaveSlotMeta,
  Season,
  StorageOrder,
  TileData,
  TradePolicy,
  TradePolicyMode,
  VenuePerformerType,
  WalkerEntity,
  WalkerRole,
  WeatherType,
} from './types';
import {
  idbDeleteSave,
  idbGetSave,
  idbListSaveMetas,
  idbPutSave,
  packGameStateCompact,
  unpackGameStateRaw,
  type SaveFileEnvelope,
} from './saveStorage';
import { inBounds, tileIndex } from './worldGen';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SAVE_KEY = 'aurelia_roman_save_v1';
const CAREER_KEY = 'aurelia_career_v1';

const BRIDGE_TYPES: ReadonlySet<BuildingType> = new Set(['low_bridge', 'bridge', 'covered_bridge']);
export const ROAD_OPTIONAL_WORKPLACES: ReadonlySet<BuildingType> = new Set(['fountain', 'reservoir']);
export const FIREPROOF_BUILDINGS: ReadonlySet<BuildingType> = new Set([
  'reservoir',
  'fountain',
  'well',
  'aqueduct',
  'road',
  'plaza',
  'garden',
  'triumphal_arch',
  'wall',
  'gatehouse',
  'ballista_tower',
  'bridge',
  'covered_bridge',
  'roadblock',
  'ruins',
]);
const ENTERTAINMENT_VENUE_TYPES = new Set<BuildingType>([
  'theater',
  'amphitheater',
  'colosseum',
  'hippodrome',
]);
const GRAND_ENTERTAINMENT_VENUE_TYPES = new Set<BuildingType>([
  'amphitheater',
  'colosseum',
  'hippodrome',
]);
const ENTERTAINMENT_SCHOOL_TYPES = new Set<BuildingType>([
  'actor_colony',
  'gladiator_school',
  'lion_house',
  'chariot_maker',
]);
const VENUE_SUPPLY_DURATION_SEC = 190;
const VENUE_SUPPLY_RESUPPLY_THRESHOLD_SEC = 145;
const LABOR_ACCESS_DURATION_SEC = 180;
const LABOR_RENEWAL_THRESHOLD_SEC = 45;
const MAX_ACTIVE_LABOR_SEEKERS = 48;
const SCHOOL_FEEDER_TYPE: Partial<Record<BuildingType, VenuePerformerType>> = {
  actor_colony: 'actor',
  gladiator_school: 'gladiator',
  lion_house: 'lion',
  chariot_maker: 'chariot',
};
const SCHOOL_TARGET_VENUES: Partial<Record<BuildingType, BuildingType[]>> = {
  actor_colony: ['theater', 'amphitheater'],
  gladiator_school: ['amphitheater', 'colosseum'],
  lion_house: ['colosseum'],
  chariot_maker: ['hippodrome'],
};
const SCHOOL_WALKER_ROLE: Partial<Record<BuildingType, WalkerRole>> = {
  actor_colony: 'actor',
  gladiator_school: 'gladiator',
  lion_house: 'lion_tamer',
  chariot_maker: 'actor',
};

function isVenueFeederReady(b: BuildingEntity): boolean {
  if (b.onFire || !b.venueSupplyTimers) return false;
  const t = b.venueSupplyTimers;
  if (b.type === 'theater') return (t.actor ?? 0) > 0;
  if (b.type === 'amphitheater') return (t.actor ?? 0) > 0 || (t.gladiator ?? 0) > 0;
  if (b.type === 'colosseum') return (t.gladiator ?? 0) > 0 && (t.lion ?? 0) > 0;
  if (b.type === 'hippodrome') return (t.chariot ?? 0) > 0;
  return true;
}

function isRoadTileAdjacentToBuilding(gx: number, gz: number, b: BuildingEntity): boolean {
  const { w, d } = getBuildingFootprint(b);
  const dx = Math.max(0, b.x - gx, gx - (b.x + w - 1));
  const dz = Math.max(0, b.z - gz, gz - (b.z + d - 1));
  return dx + dz === 1;
}

function findReachableEntertainmentVenue(
  state: GameState,
  school: BuildingEntity,
  feederType: VenuePerformerType,
  maxSteps: number,
  byId: Map<string, BuildingEntity>,
): { building: BuildingEntity; steps: number; startRoad: { x: number; z: number } } | null {
  const targetTypes = SCHOOL_TARGET_VENUES[school.type];
  if (!targetTypes || targetTypes.length === 0) return null;
  const targetSet = new Set<BuildingType>(targetTypes);
  const startRoads = getAdjacentRoadsForBuilding(state, school, false, byId);
  if (startRoads.length === 0) return null;

  const n = state.gridSize;
  const dist = new Map<number, number>();
  const startOf = new Map<number, { x: number; z: number }>();
  const queue: number[] = [];
  for (const r of startRoads) {
    const idx = tileIndex(r.x, r.z, n);
    if (!dist.has(idx)) {
      dist.set(idx, 0);
      startOf.set(idx, r);
      queue.push(idx);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const found = new Map<string, { building: BuildingEntity; steps: number; startRoad: { x: number; z: number } }>();
  let head = 0;
  while (head < queue.length) {
    const curIdx = queue[head++];
    const d = dist.get(curIdx) ?? 0;
    const sr = startOf.get(curIdx)!;
    const cx = curIdx % n;
    const cz = (curIdx - cx) / n;

    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nIdx = tileIndex(nx, nz, n);
      const bid = state.tiles[nIdx].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb) continue;
      if (nb.id !== school.id && !nb.onFire && targetSet.has(nb.type) && !found.has(nb.id)) {
        found.set(nb.id, { building: nb, steps: d, startRoad: sr });
      }
      if (d < maxSteps && !dist.has(nIdx) && isWalkableRoadType(nb.type)) {
        dist.set(nIdx, d + 1);
        startOf.set(nIdx, sr);
        queue.push(nIdx);
      }
    }
  }

  if (found.size === 0) return null;

  const enRouteByVenue = new Map<string, number>();
  for (const w of state.walkers) {
    if (w.feederType === feederType && !w.koTimer && w.destBuildingId) {
      enRouteByVenue.set(w.destBuildingId, (enRouteByVenue.get(w.destBuildingId) ?? 0) + 1);
    }
  }

  const candidates: {
    building: BuildingEntity;
    steps: number;
    startRoad: { x: number; z: number };
    effectiveTimer: number;
  }[] = [];
  for (const item of found.values()) {
    const curTimer = item.building.venueSupplyTimers?.[feederType] ?? 0;
    const effectiveTimer = curTimer + (enRouteByVenue.get(item.building.id) ?? 0) * 150;
    if (effectiveTimer < VENUE_SUPPLY_RESUPPLY_THRESHOLD_SEC) {
      candidates.push({ ...item, effectiveTimer });
    }
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.effectiveTimer - b.effectiveTimer || a.steps - b.steps);
  const best = candidates[0];
  return { building: best.building, steps: best.steps, startRoad: best.startRoad };
}
const ROAD_WALKABLE_TYPES: BuildingType[] = [
  'road',
  'plaza',
  'low_bridge',
  'bridge',
  'covered_bridge',
  'gatehouse',
  'roadblock',
];
const ROADBLOCK_FILTERED_ROLES: WalkerRole[] = [
  'market_trader',
  'bath_attendant',
  'prefect',
  'engineer',
  'tax_collector',
  'priest',
  'doctor',
  'scholar',
  'schoolchild',
  'actor',
  'gladiator',
  'lion_tamer',
  'missionary',
  'labor_seeker',
];

export function isBlockingRoadblock(b: BuildingEntity | null | undefined): boolean {
  return Boolean(b && b.type === 'roadblock' && !b.roadblockOpen);
}

export function formatDate(year: number, month: number): string {
  const m = MONTH_NAMES[(month - 1) % 12] ?? 'Jan';
  return `${m} ${year} AD`;
}

export function getSeasonForMonth(month: number): Season {
  if (month >= 3 && month <= 5) return 'Spring';
  if (month >= 6 && month <= 8) return 'Summer';
  if (month >= 9 && month <= 11) return 'Autumn';
  return 'Winter';
}

export function getGovernorRankIndex(state: GameState): number {
  const conquered = state.campaigns.filter((c) => c.status === 'conquered').length;
  const score =
    state.totalPopulation * 0.25 +
    state.ratings.favor * 1.1 +
    state.ratings.prosperity * 0.8 +
    conquered * 35;
  if (score >= 300) return 6;
  if (score >= 230) return 5;
  if (score >= 175) return 4;
  if (score >= 130) return 3;
  if (score >= 95) return 2;
  if (score >= 65) return 1;
  return 0;
}

export function getGovernorRank(state: GameState): string {
  const titles = ['Provincial Clerk', 'Quaestor', 'Aedile', 'Praetor', 'Consul', 'Proconsul', 'Imperator'];
  return titles[getGovernorRankIndex(state)] ?? 'Provincial Clerk';
}

export function isWalkableRoadType(type: BuildingType): boolean {
  return ROAD_WALKABLE_TYPES.includes(type);
}

export function hasEdict(state: GameState, edict: EdictId): boolean {
  return state.activeEdicts.includes(edict);
}

export function pushChronicle(
  state: GameState,
  category: 'trade' | 'military' | 'civic' | 'imperial' | 'religion',
  message: string,
): void {
  state.chronicle.unshift({
    id: `ev_${state.nextEntitySeq++}`,
    dateLabel: formatDate(state.year, state.month),
    category,
    message,
  });
  if (state.chronicle.length > 36) {
    state.chronicle.length = 36;
  }
}

export function getBuildingAt(state: GameState, x: number, z: number): BuildingEntity | null {
  if (!inBounds(x, z, state.gridSize)) return null;
  const id = state.tiles[tileIndex(x, z, state.gridSize)].buildingId;
  if (!id) return null;
  return state.buildings.find((b) => b.id === id) ?? null;
}

export function getAdjacentRoads(
  state: GameState,
  x: number,
  z: number,
  respectRoadblocks = false,
): { x: number; z: number }[] {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const roads: { x: number; z: number }[] = [];
  for (const [dx, dz] of dirs) {
    const nx = x + dx;
    const nz = z + dz;
    if (!inBounds(nx, nz, state.gridSize)) continue;
    const b = getBuildingAt(state, nx, nz);
    if (!b || !isWalkableRoadType(b.type)) continue;
    if (respectRoadblocks && isBlockingRoadblock(b)) continue;
    roads.push({ x: nx, z: nz });
  }
  return roads;
}

export function getAdjacentRoadsForBuilding(
  state: GameState,
  b: BuildingEntity,
  respectRoadblocks = false,
  byId?: Map<string, BuildingEntity>,
): { x: number; z: number }[] {
  const { w, d } = getBuildingFootprint(b);
  const n = state.gridSize;
  const seen = new Set<number>();
  const roads: { x: number; z: number }[] = [];
  const checkTile = (tx: number, tz: number) => {
    if (!inBounds(tx, tz, n)) return;
    const idx = tileIndex(tx, tz, n);
    if (seen.has(idx)) return;
    const bid = state.tiles[idx].buildingId;
    if (!bid || bid === b.id) return;
    const nb = byId ? byId.get(bid) : state.buildings.find((x) => x.id === bid);
    if (!nb || !isWalkableRoadType(nb.type)) return;
    if (respectRoadblocks && isBlockingRoadblock(nb)) return;
    seen.add(idx);
    roads.push({ x: tx, z: tz });
  };
  for (let dx = 0; dx < w; dx++) {
    checkTile(b.x + dx, b.z - 1);
    checkTile(b.x + dx, b.z + d);
  }
  for (let dz = 0; dz < d; dz++) {
    checkTile(b.x - 1, b.z + dz);
    checkTile(b.x + w, b.z + dz);
  }
  return roads;
}

export function isNearRoad(
  state: GameState,
  x: number,
  z: number,
  maxChebyshevDist = 2,
  byId?: Map<string, BuildingEntity>,
): boolean {
  const n = state.gridSize;
  for (let dz = -maxChebyshevDist; dz <= maxChebyshevDist; dz++) {
    for (let dx = -maxChebyshevDist; dx <= maxChebyshevDist; dx++) {
      const tx = x + dx;
      const tz = z + dz;
      if (!inBounds(tx, tz, n)) continue;
      const bid = state.tiles[tileIndex(tx, tz, n)].buildingId;
      if (!bid) continue;
      const nb = byId ? byId.get(bid) : state.buildings.find((b) => b.id === bid);
      if (nb && isWalkableRoadType(nb.type)) return true;
    }
  }
  return false;
}

export function generateWalkerThought(
  state: GameState,
  role: WalkerRole,
  homeBuildingId?: string | null,
): string {
  const activeFires = state.buildings.some((b) => b.onFire);
  const activeRaiders = state.walkers.some((w) => w.role === 'raider' && !w.koTimer);

  if (activeRaiders && role !== 'raider') {
    if (role === 'legionary') return 'Hold the line! For Rome and the Eagle!';
    if (role === 'veles') return 'Loosing javelins—keep them off our flanks!';
    if (role === 'sagittarius') return 'Draw to the cheek! Rain arrows on the invaders!';
    if (role === 'eques') return 'Lower lances! Ride down their flank!';
    if (role === 'sentinel') return 'Enemies at the wall! Loose javelins from the battlements!';
    return 'Barbarians at the gates! May Mars guide our legions!';
  }

  switch (role) {
    case 'prefect':
      return activeRaiders
        ? 'Draw blades, Vigiles! Hold the street until the Legions arrive!'
        : activeFires
          ? 'Make way! Vigiles rushing to douse the flames!'
          : 'All braziers quiet along this Via. A peaceful watch.';
    case 'engineer':
      return 'Sound stone vaults and mortar—no Insula collapses on my watch.';
    case 'market_trader':
      return state.stockpile.bread + state.stockpile.wheat > 10
        ? 'Fresh loaves, amphorae, and olive oil straight from the Macellum!'
        : 'The granaries run thin—we need more wheat from the farms!';
    case 'market_buyer':
      return 'Fetching fresh grain and pottery from the city granaries and warehouses.';
    case 'bath_attendant':
      return 'Hot steam and aqueduct water await every citizen at the Thermae!';
    case 'cart_pusher':
      return 'Hauling provincial freight to the warehouses and harbor.';
    case 'merchant':
      return 'Caravans from across Mare Nostrum bring silver and rare goods.';
    case 'tax_collector':
      return state.taxRate > 11
        ? 'Citizens grumble at these imperial levies, yet the Senate demands gold.'
        : 'Fair taxes keep both the Patricians and the Treasury content.';
    case 'priest':
      return state.gods.jupiter.mood >= 70
        ? 'The omens are auspicious! The Pantheon smiles upon Aurelia.'
        : 'Offer incense and festivals lest the gods turn away.';
    case 'doctor':
      return state.diseaseRisk < 25
        ? 'Clean aqueduct water and Thermae keep fevers away from our homes.'
        : 'More clinics and baths are needed to safeguard civic health!';
    case 'scholar':
      return 'Scrolls of history and rhetoric flourish in our Bibliotheca.';
    case 'schoolchild': {
      const lines = [
        'We finished our Greek verbs and Roman numerals—race you home!',
        'Magister dismissed class early! Last one back to the insula is a Gaul!',
        'I can recite the Aeneid by heart... well, the first three lines!',
      ];
      return lines[Math.abs(state.nextEntitySeq) % lines.length];
    }
    case 'actor':
    case 'gladiator':
    case 'lion_tamer': {
      const home = homeBuildingId ? state.buildings.find((b) => b.id === homeBuildingId) : null;
      if (home && ENTERTAINMENT_SCHOOL_TYPES.has(home.type)) {
        return 'Training performers to supply our theaters and arenas — build a venue to stage shows!';
      }
      if (role === 'actor') return 'Tonight at the Odeon—a grand tragedy worthy of Rome itself!';
      if (role === 'gladiator') return 'Those who are about to fight in the Arena salute you, Governor!';
      return 'The Numidian lions roar for the Colosseum venationes!';
    }
    case 'missionary':
      return 'Bringing Roman peace, salt, and friendship to the frontier tribes.';
    case 'festival_dancer':
      return 'Sound the tibiae! The whole Forum celebrates the blessed Pantheon!';
    case 'immigrant':
      return 'We heard Aurelia has clean fountains, work, and low taxes—we came to settle!';
    case 'emigrant':
      return 'Our home fell into decline — we must leave this province in search of shelter.';
    case 'labor_seeker':
      return 'Seeking able hands to staff the workshops and civic posts!';
    case 'rioter':
      return 'Down with harsh taxes and empty bellies! Catch us if your Vigiles can!';
    case 'legionary':
      return 'Gladius sharp, scutum ready. The frontier remains secure.';
    case 'veles':
      return 'Light on our feet with a bundle of javelins—no weaponsmith required!';
    case 'sagittarius':
      return 'Bowstrings waxed and quivers full. None approach unchallenged.';
    case 'eques':
      return 'Warhorse rested, lance balanced. Ready to sweep the open ground.';
    case 'sentinel':
      return 'Eyes on the horizon—nothing slips past the city ramparts!';
    case 'siege_ram':
      return 'Smash their stone gatehouse to splinters!';
    case 'imperial_legion':
      return 'By decree of Caesar, this rebellious governor shall be deposed!';
    case 'raider':
      return 'Break their walls and plunder their granaries!';
    default:
      return 'Aurelia grows finer every season.';
  }
}

export function isHostileRole(role: WalkerRole): boolean {
  return role === 'raider' || role === 'siege_ram' || role === 'imperial_legion';
}

export function isCohortSoldierRole(role: WalkerRole): boolean {
  return role === 'legionary' || role === 'veles' || role === 'sagittarius' || role === 'eques';
}

export function isRampartBuildingType(type: BuildingType): boolean {
  return type === 'wall' || type === 'gatehouse' || type === 'ballista_tower';
}

export function getWarehouseTotalUnits(b: BuildingEntity): number {
  if (!b.localInventory) return 0;
  let total = 0;
  for (const val of Object.values(b.localInventory)) {
    if (val) total += val;
  }
  return total;
}

export function depositToStorage(state: GameState, res: ResourceId, amount: number): number {
  if (amount <= 0) return 0;
  const isFood = RESOURCES[res].isFood;
  const targets = state.buildings.filter(
    (b) =>
      (isFood ? b.type === 'granary' : b.type === 'warehouse' || b.type === 'harbor') &&
      !b.onFire &&
      (b.storageOrders?.[res] ?? 'accept') !== 'refuse' &&
      (b.storageOrders?.[res] ?? 'accept') !== 'empty',
  );
  // Prefer buildings ordered to 'get' this resource first
  targets.sort((a, b) => {
    const oa = a.storageOrders?.[res] === 'get' ? 1 : 0;
    const ob = b.storageOrders?.[res] === 'get' ? 1 : 0;
    return ob - oa;
  });
  let rem = amount;
  for (const target of targets) {
    if (rem <= 0) break;
    const cap = BUILDINGS[target.type].storageCapacity ?? 60;
    const room = Math.max(0, cap - getWarehouseTotalUnits(target));
    if (room <= 0) continue;
    const put = Math.min(rem, room);
    target.localInventory ??= {};
    target.localInventory[res] = (target.localInventory[res] ?? 0) + put;
    rem -= put;
  }
  state.stockpile[res] += amount;
  return amount;
}

export function withdrawFromStorage(state: GameState, res: ResourceId, amount: number): number {
  const taken = Math.min(state.stockpile[res], Math.max(0, amount));
  if (taken <= 0) return 0;
  state.stockpile[res] -= taken;
  let rem = taken;
  const holders = state.buildings.filter(
    (b) =>
      (b.type === 'granary' || b.type === 'warehouse' || b.type === 'harbor') &&
      (b.localInventory?.[res] ?? 0) > 0,
  );
  // Pull from 'empty' storage buildings first!
  holders.sort((a, b) => {
    const oa = a.storageOrders?.[res] === 'empty' ? 1 : 0;
    const ob = b.storageOrders?.[res] === 'empty' ? 1 : 0;
    return ob - oa;
  });
  for (const h of holders) {
    if (rem <= 0) break;
    const avail = h.localInventory?.[res] ?? 0;
    const take = Math.min(avail, rem);
    if (h.localInventory) h.localInventory[res] = Math.max(0, avail - take);
    rem -= take;
  }
  return taken;
}

export const MARKET_GOOD_RESOURCES: ResourceId[] = ['pottery', 'furniture', 'olive_oil', 'wine'];
export const MARKET_ALL_RESOURCES: ResourceId[] = [...FOOD_RESOURCES, ...MARKET_GOOD_RESOURCES];

export function getMarketFoodTotal(b: BuildingEntity): number {
  if (b.type !== 'market' || !b.localInventory) return 0;
  let total = 0;
  for (const r of FOOD_RESOURCES) total += b.localInventory[r] ?? 0;
  return total;
}

export function getMarketGoodsTotal(b: BuildingEntity): number {
  if (b.type !== 'market' || !b.localInventory) return 0;
  let total = 0;
  for (const r of MARKET_GOOD_RESOURCES) total += b.localInventory[r] ?? 0;
  return total;
}

export function hasMarketStock(b: BuildingEntity): boolean {
  if (b.type !== 'market' || b.onFire || !b.localInventory) return false;
  return MARKET_ALL_RESOURCES.some((r) => (b.localInventory?.[r] ?? 0) >= 1);
}

/** Return luxury/manufactured goods actually demanded by populated houses near this Market (within 18 tiles). */
export function getMarketNeededGoodResources(state: GameState, market: BuildingEntity): ResourceId[] {
  const mSz = market.size ?? BUILDINGS.market.footprint ?? 2;
  const mx = market.x + (mSz - 1) * 0.5;
  const mz = market.z + (mSz - 1) * 0.5;
  let maxTier = 0;
  for (const hb of state.buildings) {
    if (hb.type !== 'house' || hb.houseTier < 1 || hb.onFire) continue;
    const hSz = hb.size ?? 1;
    const hx = hb.x + (hSz - 1) * 0.5;
    const hz = hb.z + (hSz - 1) * 0.5;
    if (Math.abs(hx - mx) + Math.abs(hz - mz) <= 18) {
      if (hb.houseTier > maxTier) maxTier = hb.houseTier;
    }
  }
  const needed: ResourceId[] = [];
  if (maxTier >= 4) needed.push('pottery');
  if (maxTier >= 7) needed.push('furniture');
  if (maxTier >= 8) needed.push('olive_oil');
  if (maxTier >= 9) needed.push('wine');
  return needed;
}

/** Withdraw strictly from a specific Granary, Warehouse, or Harbor's localInventory without touching remote storage. */
export function withdrawFromSpecificStorage(
  state: GameState,
  storageBuilding: BuildingEntity,
  res: ResourceId,
  amount: number,
): number {
  if (
    storageBuilding.onFire ||
    (storageBuilding.type !== 'granary' && storageBuilding.type !== 'warehouse' && storageBuilding.type !== 'harbor')
  ) {
    return 0;
  }
  const avail = storageBuilding.localInventory?.[res] ?? 0;
  const taken = Math.min(avail, state.stockpile[res] ?? 0, Math.max(0, amount));
  if (taken <= 0) return 0;
  if (storageBuilding.localInventory) {
    storageBuilding.localInventory[res] = Math.max(0, avail - taken);
  }
  state.stockpile[res] = Math.max(0, (state.stockpile[res] ?? 0) - taken);
  return taken;
}

export function isBuildingAdjacentToWater(state: GameState, b: BuildingEntity): boolean {
  const { w, d } = getBuildingFootprint(b);
  const n = state.gridSize;
  const check = (tx: number, tz: number) =>
    inBounds(tx, tz, n) && state.tiles[tileIndex(tx, tz, n)].terrain === 'water';
  for (let dx = 0; dx < w; dx++) {
    if (check(b.x + dx, b.z - 1)) return true;
    if (check(b.x + dx, b.z + d)) return true;
  }
  for (let dz = 0; dz < d; dz++) {
    if (check(b.x - 1, b.z + dz)) return true;
    if (check(b.x + w, b.z + dz)) return true;
  }
  return false;
}

export function getServedGodsCount(state: GameState): number {
  let count = 0;
  for (const g of Object.values(state.gods)) {
    if (g.temples > 0) count += 1;
  }
  return count;
}

export const ULTRA_LOW_HOUSING_MAX_TIER = 3;
const MAX_LOW_TIER_NEIGHBOR_PENALTY = 30;

/**
 * Ultra-low-tier housing (Tiers 1–3: Small Tent, Large Tent, Small Shack)
 * reduces desirability for directly adjacent higher-tier housing relative to
 * the lower-tier neighbor, without penalizing equal or lower tiers.
 */
export function getAdjacentLowTierDesirabilityPenalty(
  state: GameState,
  house: BuildingEntity,
  evalTier: number = house.houseTier,
  buildingMap?: ReadonlyMap<string, BuildingEntity>,
): { penalty: number; neighborCount: number } {
  if (house.type !== 'house' || evalTier <= 1) {
    return { penalty: 0, neighborCount: 0 };
  }
  const sz = house.size ?? 1;
  const n = state.gridSize;
  const seen = new Set<string>([house.id]);
  let rawPenalty = 0;
  let neighborCount = 0;

  const minX = Math.max(0, house.x - 1);
  const maxX = Math.min(n - 1, house.x + sz);
  const minZ = Math.max(0, house.z - 1);
  const maxZ = Math.min(n - 1, house.z + sz);

  for (let tz = minZ; tz <= maxZ; tz++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (tx >= house.x && tx < house.x + sz && tz >= house.z && tz < house.z + sz) {
        continue;
      }
      const bId = state.tiles[tileIndex(tx, tz, n)]?.buildingId;
      if (!bId || seen.has(bId)) continue;
      seen.add(bId);
      const nb = buildingMap ? buildingMap.get(bId) : state.buildings.find((b) => b.id === bId);
      if (
        !nb ||
        nb.type !== 'house' ||
        nb.onFire ||
        nb.houseTier < 1 ||
        nb.houseTier > ULTRA_LOW_HOUSING_MAX_TIER ||
        evalTier <= nb.houseTier
      ) {
        continue;
      }
      const gap = evalTier - nb.houseTier;
      const tierWeight = nb.houseTier === 1 ? 1.5 : nb.houseTier === 2 ? 1.0 : 0.75;
      rawPenalty += tierWeight * gap;
      neighborCount += 1;
    }
  }

  return {
    penalty: Math.min(MAX_LOW_TIER_NEIGHBOR_PENALTY, Math.round(rawPenalty)),
    neighborCount,
  };
}

export function getHouseCoverage(
  state: GameState,
  house: BuildingEntity,
  evalTier: number = house.houseTier,
  buildingMap?: ReadonlyMap<string, BuildingEntity>,
) {
  const sz = house.size ?? 1;
  const n = state.gridSize;
  let waterCoverage = 0;
  let baseDesirability = -999;
  let religionCoverage = false;
  let bathCoverage = false;
  let barberCoverage = false;
  let healthCoverage = false;
  let hospitalCoverage = false;
  let schoolCoverage = false;
  let educationCoverage = false;
  let entertainmentCoverage = false;
  let grandEntertainmentCoverage = false;
  let marketCoverage = false;

  for (let dz = 0; dz < sz; dz++) {
    for (let dx = 0; dx < sz; dx++) {
      const tx = house.x + dx;
      const tz = house.z + dz;
      if (!inBounds(tx, tz, n)) continue;
      const t = state.tiles[tileIndex(tx, tz, n)];
      waterCoverage = Math.max(waterCoverage, t.waterCoverage);
      baseDesirability = Math.max(baseDesirability, t.desirability);
      if (t.religionCoverage) religionCoverage = true;
      if (t.bathCoverage) bathCoverage = true;
      if (t.barberCoverage) barberCoverage = true;
      if (t.healthCoverage) healthCoverage = true;
      if (t.hospitalCoverage) hospitalCoverage = true;
      if (t.schoolCoverage) schoolCoverage = true;
      if (t.educationCoverage) educationCoverage = true;
      if (t.entertainmentCoverage) entertainmentCoverage = true;
      if (t.grandEntertainmentCoverage) grandEntertainmentCoverage = true;
      if (t.marketCoverage) marketCoverage = true;
    }
  }
  if (baseDesirability === -999) baseDesirability = 0;
  const { penalty: lowTierNeighborPenalty, neighborCount: lowTierNeighborCount } =
    getAdjacentLowTierDesirabilityPenalty(state, house, evalTier, buildingMap);
  const desirability = baseDesirability - lowTierNeighborPenalty;
  return {
    waterCoverage,
    desirability,
    baseDesirability,
    lowTierNeighborPenalty,
    lowTierNeighborCount,
    religionCoverage,
    bathCoverage,
    barberCoverage,
    healthCoverage,
    hospitalCoverage,
    schoolCoverage,
    educationCoverage,
    entertainmentCoverage,
    grandEntertainmentCoverage,
    marketCoverage,
  };
}

export function getBuildingStaffRatio(b: BuildingEntity): number {
  const req = BUILDINGS[b.type].workersRequired;
  if (req <= 0) return 1;
  return Math.max(0, Math.min(1, b.workers / req));
}

export function getCivicDoorstepRadius(staffRatio: number): number {
  if (staffRatio < 0.3) return 0;
  if (staffRatio < 0.6) return 1;
  if (staffRatio < 0.85) return 2;
  return 3;
}

export function getHouseDemandScale(residents: number): number {
  return Math.max(0.75, Math.min(3.5, 0.55 + residents / 45));
}

export function recomputeCityFields(state: GameState): void {
  const n = state.gridSize;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    t.waterCoverage = 0;
    t.aqueductPowered = false;
    t.reservoirPiped = false;
    t.desirability =
      t.terrain === 'coast'
        ? 4
        : t.terrain === 'fertile'
          ? 2
          : t.terrain === 'forest'
            ? 3
            : t.terrain === 'maquis'
              ? 4
              : t.terrain === 'glacier'
                ? 3
                : t.terrain === 'grass' && t.elevation >= 1.0
                  ? 6
                  : 0;
    const st = t.serviceTimers;
    t.religionCoverage = (st?.religion ?? 0) > 0;
    t.bathCoverage = (st?.bath ?? 0) > 0;
    t.barberCoverage = (st?.barber ?? 0) > 0;
    t.healthCoverage = (st?.health ?? 0) > 0;
    t.hospitalCoverage = (st?.hospital ?? 0) > 0;
    t.schoolCoverage = (st?.school ?? 0) > 0;
    t.educationCoverage = (st?.education ?? 0) > 0;
    t.entertainmentCoverage = (st?.entertainment ?? 0) > 0;
    t.grandEntertainmentCoverage = (st?.grandEntertainment ?? 0) > 0;
    t.marketCoverage = (st?.market ?? 0) > 0;
    t.plagueInfected = false;
  }

  // Scenic appeal bonus (+2) from untouched glacier ice & Mediterranean maquis scrub
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const t = state.tiles[z * n + x];
      if (!t.buildingId && (t.terrain === 'glacier' || t.terrain === 'maquis')) {
        if (x > 0 && state.tiles[z * n + x - 1].terrain !== 'water') state.tiles[z * n + x - 1].desirability += 2;
        if (x + 1 < n && state.tiles[z * n + x + 1].terrain !== 'water') state.tiles[z * n + x + 1].desirability += 2;
        if (z > 0 && state.tiles[(z - 1) * n + x].terrain !== 'water') state.tiles[(z - 1) * n + x].desirability += 2;
        if (z + 1 < n && state.tiles[(z + 1) * n + x].terrain !== 'water') state.tiles[(z + 1) * n + x].desirability += 2;
      }
    }
  }

  // Count temples & oracles per god
  const godIds: GodId[] = ['jupiter', 'ceres', 'mars', 'mercury', 'venus'];
  for (const g of godIds) state.gods[g].temples = 0;

  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) {
    byId.set(b.id, b);
    if (b.type === 'reservoir' || b.type === 'fountain' || b.type === 'bathhouse') {
      b.watered = false;
    }
  }

  // Entertainment feeder checks: authentic Caesar 3 road-delivered performer supply timers
  for (const b of state.buildings) {
    if (ENTERTAINMENT_VENUE_TYPES.has(b.type)) {
      b.feederReady = isVenueFeederReady(b);
    }
  }

  // Step 1: Authentic Caesar 3 Aqueduct & Reservoir BFS water pressure propagation
  // ONLY Reservoirs bordering river/sea water fill directly; Aqueducts (including road-spanning arches)
  // carry water to inland Reservoirs!
  const queue: { x: number; z: number }[] = [];
  const visited = new Set<number>();

  const markReservoirWatered = (res: BuildingEntity) => {
    res.watered = true;
    const sz = res.size ?? BUILDINGS[res.type].footprint ?? 3;
    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        const rx = res.x + dx;
        const rz = res.z + dz;
        if (!inBounds(rx, rz, n)) continue;
        const idx = tileIndex(rx, rz, n);
        if (!visited.has(idx)) {
          visited.add(idx);
          state.tiles[idx].aqueductPowered = true;
          queue.push({ x: rx, z: rz });
        }
      }
    }
  };

  for (const b of state.buildings) {
    if (b.type === 'reservoir' && !b.onFire && isBuildingAdjacentToWater(state, b)) {
      markReservoirWatered(b);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (!inBounds(nx, nz, n)) continue;
      const idx = tileIndex(nx, nz, n);
      if (visited.has(idx)) continue;
      const t = state.tiles[idx];
      const nb = t.buildingId ? byId.get(t.buildingId) : null;
      if (nb && nb.type === 'reservoir' && !nb.onFire) {
        markReservoirWatered(nb);
      } else if ((nb && nb.type === 'aqueduct' && !nb.onFire) || t.hasAqueduct) {
        visited.add(idx);
        t.aqueductPowered = true;
        queue.push({ x: nx, z: nz });
      }
    }
  }

  // Collect centers of all water-filled reservoirs (each feeds Fountains & Bathhouses within 10 tiles)
  const wateredReservoirs = state.buildings.filter((b) => b.type === 'reservoir' && b.watered && !b.onFire);
  const isInReservoirPipeRange = (tx: number, tz: number): boolean =>
    wateredReservoirs.some((res) => {
      const rsz = res.size ?? 3;
      const rcx = res.x + (rsz - 1) * 0.5;
      const rcz = res.z + (rsz - 1) * 0.5;
      return Math.hypot(tx - rcx, tz - rcz) <= 10.5;
    });

  // Step 2: Propagate desirability, pressurized water, and doorstep service fields
  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    const staffFactor = getBuildingStaffRatio(b);
    const sz = b.size ?? def.footprint ?? 1;
    const { w, d } = getBuildingFootprint(b);
    const cx = b.x + (w - 1) * 0.5;
    const cz = b.z + (d - 1) * 0.5;

    if (b.type === 'house' && (b.plagueSeverity ?? 0) > 10) {
      for (let dz = 0; dz < d; dz++) {
        for (let dx = 0; dx < w; dx++) {
          if (inBounds(b.x + dx, b.z + dz, n)) {
            state.tiles[tileIndex(b.x + dx, b.z + dz, n)].plagueInfected = true;
          }
        }
      }
    }

    if (b.type === 'temple' && b.dedicatedGod) {
      state.gods[b.dedicatedGod].temples += 1;
    } else if (b.type === 'oracle' && staffFactor >= 0.3 && !b.onFire) {
      for (const g of godIds) state.gods[g].temples += 1;
    }

    // Desirability propagation (merged 2x1/2x2/3x3 gardens, 2x2 plazas & 2x2 covered viaducts project richer civic appeal!)
    const effAppeal = b.type === 'roadblock' && b.onPlaza ? BUILDINGS.plaza.desirability : def.desirability;
    const effRadius = b.type === 'roadblock' && b.onPlaza ? BUILDINGS.plaza.desirabilityRadius : def.desirabilityRadius;
    if (effAppeal !== 0 && effRadius > 0) {
      let r = effRadius;
      let baseAppeal = effAppeal;
      if (b.type === 'garden') {
        if (w === 3 && d === 3) {
          r = effRadius + 4;
          baseAppeal = 22;
        } else if (w === 2 && d === 2) {
          r = effRadius + 2;
          baseAppeal = 14;
        } else if (w * d === 2) {
          r = effRadius + 1;
          baseAppeal = 12;
        }
      } else if (b.type === 'plaza' && w === 2 && d === 2) {
        r = effRadius + 2;
        baseAppeal = 10;
      } else if (b.type === 'covered_bridge' && w * d >= 2) {
        r = effRadius + 1;
        baseAppeal = effAppeal + (w * d >= 4 ? 4 : 2);
      }
      for (let dz = -r; dz <= r + (d - 1); dz++) {
        for (let dx = -r; dx <= r + (w - 1); dx++) {
          const nx = b.x + dx;
          const nz = b.z + dz;
          if (!inBounds(nx, nz, n)) continue;
          const dist = Math.hypot(nx - cx, nz - cz);
          if (dist <= r + 0.45) {
            const falloff = Math.max(0.25, 1 - dist / (r + 1.2));
            state.tiles[tileIndex(nx, nz, n)].desirability += Math.round(baseAppeal * falloff);
          }
        }
      }
    }

    // Water structures (authentic Caesar 3 piping: reservoirs supply pipe pressure only, wells & fountains supply house water!)
    if (b.type === 'reservoir' && b.watered && !b.onFire) {
      const r = def.serviceRadius;
      for (let dz = -r; dz <= r + (sz - 1); dz++) {
        for (let dx = -r; dx <= r + (sz - 1); dx++) {
          const nx = b.x + dx;
          const nz = b.z + dz;
          if (!inBounds(nx, nz, n)) continue;
          const dist = Math.hypot(nx - cx, nz - cz);
          if (dist > r + 0.5) continue;
          state.tiles[tileIndex(nx, nz, n)].reservoirPiped = true;
        }
      }
      continue;
    }

    if (b.type === 'fountain' && !b.onFire) {
      const piped = isInReservoirPipeRange(cx, cz);
      b.watered = piped;
      // Authentic Caesar III: Fountains require no road, but need pipe pressure AND workers from the city labor pool (on/off full radius at 1+ worker)
      const staffed = def.workersRequired <= 0 || b.workers >= 1;
      if (piped && staffed) {
        const r = def.serviceRadius;
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const nx = b.x + dx;
            const nz = b.z + dz;
            if (!inBounds(nx, nz, n)) continue;
            const dist = Math.hypot(nx - cx, nz - cz);
            if (dist > r + 0.45) continue;
            const tile = state.tiles[tileIndex(nx, nz, n)];
            tile.waterCoverage = Math.max(tile.waterCoverage, Math.round(100 * (1 - dist / (r + 3))));
          }
        }
      }
      continue;
    }

    if (b.type === 'well' && !b.onFire) {
      const r = def.serviceRadius;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = b.x + dx;
          const nz = b.z + dz;
          if (!inBounds(nx, nz, n)) continue;
          const dist = Math.hypot(nx - cx, nz - cz);
          if (dist > r + 0.45) continue;
          const tile = state.tiles[tileIndex(nx, nz, n)];
          tile.waterCoverage = Math.max(tile.waterCoverage, Math.round(48 * (1 - dist / (r + 2.5))));
        }
      }
      continue;
    }

    if (b.type === 'bathhouse') {
      b.watered = !b.onFire && isInReservoirPipeRange(cx, cz);
    }

    // Immediate doorstep coverage (scales 1..3 tiles with staffing) for staffed, road-connected civic buildings;
    // wider district coverage is delivered by patrolling road walkers!
    const roadOk = getAdjacentRoadsForBuilding(state, b, false, byId).length > 0;
    const doorstepR = getCivicDoorstepRadius(staffFactor);
    if (def.serviceRadius > 0 && doorstepR > 0 && !b.onFire && roadOk) {
      const canServeBath = b.type !== 'bathhouse' || b.watered;
      const isVenue =
        b.type === 'theater' ||
        b.type === 'amphitheater' ||
        b.type === 'colosseum' ||
        b.type === 'hippodrome';
      const canServeVenue = !isVenue || Boolean(b.feederReady);

      if (canServeBath && canServeVenue) {
        for (let dz = -doorstepR; dz <= doorstepR + (sz - 1); dz++) {
          for (let dx = -doorstepR; dx <= doorstepR + (sz - 1); dx++) {
            const nx = b.x + dx;
            const nz = b.z + dz;
            if (!inBounds(nx, nz, n)) continue;
            const tile = state.tiles[tileIndex(nx, nz, n)];
            if (b.type === 'temple' || b.type === 'oracle') tile.religionCoverage = true;
            else if (b.type === 'bathhouse') tile.bathCoverage = true;
            else if (b.type === 'barber') tile.barberCoverage = true;
            else if (b.type === 'clinic') tile.healthCoverage = true;
            else if (b.type === 'hospital') {
              tile.healthCoverage = true;
              tile.hospitalCoverage = true;
            } else if (b.type === 'school') tile.schoolCoverage = true;
            else if (b.type === 'academy') {
              tile.educationCoverage = true;
              tile.schoolCoverage = true;
            } else if (isVenue) {
              tile.entertainmentCoverage = true;
              if (b.type === 'amphitheater' || b.type === 'colosseum' || b.type === 'hippodrome') {
                tile.grandEntertainmentCoverage = true;
              }
            } else if (b.type === 'market') {
              if (hasMarketStock(b)) tile.marketCoverage = true;
            }
          }
        }
      }
    }
  }

  refreshBuildingLogisticsStatuses(state, byId);
}

export interface BuildingLogisticsInfo {
  status: BuildingLogisticsStatus;
  label: string;
  detail: string;
}

export function getBuildingLogisticsInfo(
  state: GameState,
  b: BuildingEntity,
  byIdArg?: Map<string, BuildingEntity>,
): BuildingLogisticsInfo {
  const def = BUILDINGS[b.type];
  if (!def.produces || b.onFire) {
    return { status: 'ok', label: 'Operational', detail: '' };
  }

  const byId = byIdArg ?? new Map(state.buildings.map((item) => [item.id, item]));
  const adjRoads = getAdjacentRoadsForBuilding(state, b, false, byId);
  if (adjRoads.length === 0) {
    return {
      status: 'no_road',
      label: 'Blocked · No Road',
      detail: 'Connect a road beside this building so carts can haul goods.',
    };
  }

  const outRes = def.produces;
  const isFoodOut = RESOURCES[outRes].isFood;
  const storageNoun = isFoodOut ? 'Granary' : 'Warehouse';
  const matchesOutStorage = (t: BuildingEntity) =>
    !t.onFire &&
    (isFoodOut ? t.type === 'granary' : t.type === 'warehouse' || t.type === 'harbor') &&
    (t.storageOrders?.[outRes] ?? 'accept') !== 'refuse' &&
    (t.storageOrders?.[outRes] ?? 'accept') !== 'empty';

  const anyAcceptingStorage = findRoadReachableBuilding(
    state,
    b,
    MAX_LOGISTICS_WALK_STEPS,
    byId,
    matchesOutStorage,
  );
  if (!anyAcceptingStorage) {
    return {
      status: 'no_storage',
      label: `Blocked · No ${storageNoun}`,
      detail: `Connect an accepting ${storageNoun}${isFoodOut ? '' : ' or Harbor'} by road to haul ${RESOURCES[outRes].name}.`,
    };
  }

  const openSpaceStorage = findRoadReachableBuilding(
    state,
    b,
    MAX_LOGISTICS_WALK_STEPS,
    byId,
    (t) => matchesOutStorage(t) && getWarehouseTotalUnits(t) < (BUILDINGS[t.type].storageCapacity ?? 60),
  );
  if (!openSpaceStorage) {
    return {
      status: 'storage_full',
      label: `Blocked · ${storageNoun} Full`,
      detail: `All road-connected ${storageNoun.toLowerCase()} storage is full. Add storage or export surplus.`,
    };
  }

  if (def.consumes && b.inputBuffer < 1) {
    const inRes = def.consumes;
    const isFoodIn = RESOURCES[inRes].isFood;
    const inStorageNoun = isFoodIn ? 'Granary' : 'Warehouse';
    const hasFetchCartEnRoute = state.walkers.some(
      (w) =>
        w.role === 'cart_pusher' &&
        w.cartTask === 'fetch_input' &&
        w.homeBuildingId === b.id &&
        !w.koTimer,
    );
    if (!hasFetchCartEnRoute) {
      const reachableInput = findRoadReachableBuilding(
        state,
        b,
        MAX_LOGISTICS_WALK_STEPS,
        byId,
        (t) =>
          !t.onFire &&
          (isFoodIn ? t.type === 'granary' : t.type === 'warehouse' || t.type === 'harbor') &&
          (t.localInventory?.[inRes] ?? 0) >= 1,
      );
      if (!reachableInput) {
        return {
          status: 'no_input',
          label: `Blocked · Needs ${RESOURCES[inRes].name}`,
          detail: `No road-connected ${inStorageNoun} holds ${RESOURCES[inRes].name} for carts to fetch.`,
        };
      }
    }
  }

  return {
    status: 'ok',
    label: 'Road Logistics Active',
    detail: `Connected by road to ${BUILDINGS[openSpaceStorage.building.type].name} (${openSpaceStorage.steps} steps).`,
  };
}

function refreshBuildingLogisticsStatuses(
  state: GameState,
  byIdArg?: Map<string, BuildingEntity>,
): void {
  const byId = byIdArg ?? new Map(state.buildings.map((item) => [item.id, item]));
  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    if (!def.produces) {
      b.logisticsStatus = undefined;
      continue;
    }
    b.logisticsStatus = getBuildingLogisticsInfo(state, b, byId).status;
  }
}

export function getHouseMaxResidents(house: BuildingEntity): number {
  if (house.houseTier <= 0) return 0;
  const base = HOUSING_TIERS[house.houseTier - 1]?.maxResidents ?? 8;
  return house.size === 2 ? base * 4 : base;
}

export const DEBT_LIMIT = -1000;
export const DEBT_INTEREST_RATE = 0.05;

export function getDebtLimit(state: GameState): number {
  return state.endless ? -5000 : DEBT_LIMIT;
}

function validateAqueductRoadCrossing(
  state: GameState,
  type: BuildingType,
  x: number,
  z: number,
  existing: BuildingEntity | null | undefined,
): { ok: boolean; reason?: string } {
  const n = state.gridSize;
  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  const isRoadLikeType = (t: BuildingType): boolean =>
    t === 'road' || t === 'plaza' || t === 'roadblock' || t === 'gatehouse' || BRIDGE_TYPES.has(t);
  const isRoadLikeAt = (tx: number, tz: number): boolean => {
    if (!inBounds(tx, tz, n)) return false;
    const bid = state.tiles[tileIndex(tx, tz, n)].buildingId;
    if (!bid) return false;
    const nb = byId.get(bid);
    return Boolean(nb && isRoadLikeType(nb.type));
  };
  const isAqueductLikeAt = (tx: number, tz: number): boolean => {
    if (!inBounds(tx, tz, n)) return false;
    const nt = state.tiles[tileIndex(tx, tz, n)];
    if (nt.hasAqueduct) return true;
    if (!nt.buildingId) return false;
    const nb = byId.get(nt.buildingId);
    return Boolean(nb && (nb.type === 'aqueduct' || nb.type === 'reservoir'));
  };

  const getAxes = (
    tx: number,
    tz: number,
    extraRoad?: [number, number],
    extraAq?: [number, number],
  ) => {
    const roadAt = (cx: number, cz: number) =>
      (extraRoad !== undefined && cx === extraRoad[0] && cz === extraRoad[1]) || isRoadLikeAt(cx, cz);
    const aqAt = (cx: number, cz: number) =>
      (extraAq !== undefined && cx === extraAq[0] && cz === extraAq[1]) || isAqueductLikeAt(cx, cz);
    return {
      roadNS: roadAt(tx, tz - 1) || roadAt(tx, tz + 1),
      roadEW: roadAt(tx - 1, tz) || roadAt(tx + 1, tz),
      aqNS: aqAt(tx, tz - 1) || aqAt(tx, tz + 1),
      aqEW: aqAt(tx - 1, tz) || aqAt(tx + 1, tz),
    };
  };

  // Case 1: Placing an aqueduct on top of an existing 1x1 road or plaza
  if (type === 'aqueduct' && existing && (existing.type === 'road' || existing.type === 'plaza')) {
    if ((existing.size ?? 1) > 1) return { ok: false, reason: 'Aqueducts cannot cross 2×2 plazas' };
    const { roadNS, roadEW, aqNS, aqEW } = getAxes(x, z);
    if (roadNS && roadEW) return { ok: false, reason: 'Aqueducts can only cross straight roads' };
    if ((roadNS && aqNS) || (roadEW && aqEW)) {
      return { ok: false, reason: 'Aqueduct must cross road perpendicularly' };
    }
    if (aqNS && aqEW) return { ok: false, reason: 'Aqueducts cannot turn on top of a road' };
  }

  // Case 2: Placing a road or 1x1 plaza across an existing standalone aqueduct
  if ((type === 'road' || type === 'plaza') && existing && existing.type === 'aqueduct') {
    const { roadNS, roadEW, aqNS, aqEW } = getAxes(x, z);
    if (aqNS && aqEW) return { ok: false, reason: 'Roads can only cross straight aqueducts' };
    if ((aqNS && roadNS) || (aqEW && roadEW)) {
      return { ok: false, reason: 'Road must cross aqueduct perpendicularly' };
    }
    if (roadNS && roadEW) return { ok: false, reason: 'Roads can only cross straight aqueducts' };
  }

  // Case 3: Placing a road-like tile or aqueduct adjacent to an existing crossing tile (hasAqueduct === true)
  const placingRoad = isRoadLikeType(type);
  const placingAq = type === 'aqueduct';
  if (placingRoad || placingAq) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nt = state.tiles[tileIndex(nx, nz, n)];
      if (!nt.hasAqueduct || !nt.buildingId) continue;
      const { roadNS, roadEW, aqNS, aqEW } = getAxes(
        nx,
        nz,
        placingRoad ? [x, z] : undefined,
        placingAq ? [x, z] : undefined,
      );
      if (placingRoad) {
        if ((roadNS && roadEW) || (roadNS && aqNS) || (roadEW && aqEW)) {
          return { ok: false, reason: 'Cannot bend road at aqueduct crossing' };
        }
      } else if (placingAq) {
        if ((aqNS && aqEW) || (aqNS && roadNS) || (aqEW && roadEW)) {
          return { ok: false, reason: 'Aqueduct must cross road perpendicularly' };
        }
      }
    }
  }

  return { ok: true };
}

export function canPlaceBuilding(
  state: GameState,
  type: BuildingType,
  x: number,
  z: number,
): { ok: boolean; reason?: string } {
  const def = BUILDINGS[type];
  const footprint = def.footprint ?? 1;

  if (def.buildable === false) return { ok: false, reason: 'Cannot build this feature' };
  const limit = getDebtLimit(state);
  if (state.denarii - def.cost < limit) {
    return { ok: false, reason: `Debt limit (${limit} Dn)` };
  }

  if (type === 'senate' && state.buildings.some((b) => b.type === 'senate')) {
    return { ok: false, reason: 'Only 1 Senate per city' };
  }
  if (type === 'governor_villa' && state.buildings.some((b) => b.type === 'governor_villa')) {
    return { ok: false, reason: 'Only 1 Governor Villa per city' };
  }
  if (type === 'triumphal_arch') {
    const placedArches = state.buildings.filter((b) => b.type === 'triumphal_arch').length;
    if (placedArches >= state.triumphalArchesEarned) {
      return { ok: false, reason: 'Win a campaign to earn an Arch' };
    }
  }

  // Authentic Caesar 3 rule: Housing lots must be placed within 2 tiles of a road!
  if (type === 'house' && !isNearRoad(state, x, z, 2)) {
    return { ok: false, reason: 'Must be within 2 tiles of a road' };
  }

  let hasCoastOrWaterEdge = false;
  let hasRiverEdge = false;
  let hasRockOrCliffNeighbor = false;
  let hasRequiredTerrain = false;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const isFarm =
    type === 'wheat_farm' ||
    type === 'fruit_orchard' ||
    type === 'pig_farm' ||
    type === 'olive_grove' ||
    type === 'vineyard';
  const baseTile = inBounds(x, z, state.gridSize)
    ? state.tiles[tileIndex(x, z, state.gridSize)]
    : null;
  const baseElev = baseTile ? baseTile.elevation : 0;

  for (let dz = 0; dz < footprint; dz++) {
    for (let dx = 0; dx < footprint; dx++) {
      const tx = x + dx;
      const tz = z + dz;
      if (!inBounds(tx, tz, state.gridSize)) return { ok: false, reason: 'Out of bounds' };
      const tile = state.tiles[tileIndex(tx, tz, state.gridSize)];
      const existing = tile.buildingId ? state.buildings.find((b) => b.id === tile.buildingId) : null;

      const isBridge = BRIDGE_TYPES.has(type);
      // Upgrade road -> plaza, roadblock, gatehouse; upgrade bridge -> another bridge type; OR build elevated Aqueduct arch over road/plaza!
      const canUpgradeRoad =
        footprint === 1 &&
        existing &&
        existing.type === 'road' &&
        (type === 'plaza' || ((type === 'roadblock' || type === 'gatehouse') && !tile.hasAqueduct));
      const canPlaceRoadblockOnPlaza =
        type === 'roadblock' &&
        existing &&
        existing.type === 'plaza' &&
        !tile.hasAqueduct;
      const canPaveRoadblockWithPlaza =
        type === 'plaza' &&
        existing &&
        existing.type === 'roadblock' &&
        !existing.onPlaza &&
        !tile.hasAqueduct;
      const canUpgradeBridge =
        footprint === 1 &&
        isBridge &&
        existing &&
        BRIDGE_TYPES.has(existing.type) &&
        existing.type !== type;
      const canAqueductCrossRoad =
        type === 'aqueduct' &&
        existing &&
        (existing.type === 'road' || existing.type === 'plaza') &&
        (existing.size ?? 1) === 1 &&
        !tile.hasAqueduct;
      const canRoadCrossAqueduct =
        footprint === 1 &&
        (type === 'road' || type === 'plaza') &&
        existing &&
        existing.type === 'aqueduct' &&
        !tile.hasAqueduct;

      if (type === 'ballista_tower') {
        if (!existing || existing.type !== 'wall') {
          return { ok: false, reason: 'Must be built on a 2×2 Wall section' };
        }
        if (tile.hasAqueduct || tile.terrain === 'ramp') {
          return { ok: false, reason: 'Cannot build over aqueduct' };
        }
        if (Math.abs(tile.elevation - baseElev) > 0.08) {
          return { ok: false, reason: 'Wall section must be level' };
        }
        continue;
      }

      if (
        tile.buildingId &&
        !canUpgradeRoad &&
        !canPlaceRoadblockOnPlaza &&
        !canPaveRoadblockWithPlaza &&
        !canUpgradeBridge &&
        !canAqueductCrossRoad &&
        !canRoadCrossAqueduct
      ) {
        return {
          ok: false,
          reason: footprint > 1 ? `Needs open ${footprint}×${footprint} plot` : 'Tile occupied',
        };
      }

      if (
        footprint === 1 &&
        (type === 'aqueduct' ||
          type === 'road' ||
          type === 'plaza' ||
          type === 'roadblock' ||
          type === 'gatehouse' ||
          isBridge)
      ) {
        const crossCheck = validateAqueductRoadCrossing(state, type, tx, tz, existing);
        if (!crossCheck.ok) return crossCheck;
      }

      if (isBridge) {
        if (tile.terrain !== 'water') return { ok: false, reason: 'Must place on river or lake water' };
        const anchored = dirs.some(([adx, adz]) => {
          const nx = tx + adx;
          const nz = tz + adz;
          if (!inBounds(nx, nz, state.gridSize)) return false;
          const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
          const nb = nt.buildingId ? state.buildings.find((b) => b.id === nt.buildingId) : null;
          return nt.terrain !== 'water' || (nb != null && BRIDGE_TYPES.has(nb.type));
        });
        if (!anchored) return { ok: false, reason: 'Must connect to shore or bridge' };
        return { ok: true };
      }

      if (tile.terrain === 'cliff') {
        return { ok: false, reason: 'Steep cliff face' };
      }

      if (tile.terrain === 'glacier') {
        return { ok: false, reason: 'Glacial ice sheet' };
      }

      if (
        tile.terrain === 'dune' &&
        type !== 'road' &&
        type !== 'wall' &&
        type !== 'aqueduct' &&
        type !== 'watchtower' &&
        type !== 'roadblock'
      ) {
        return { ok: false, reason: 'Shifting sand dunes' };
      }

      if (
        tile.terrain === 'ramp' &&
        type !== 'road' &&
        type !== 'plaza' &&
        type !== 'roadblock' &&
        type !== 'aqueduct'
      ) {
        return { ok: false, reason: 'Natural stairs (roads only)' };
      }

      if (footprint > 1 && Math.abs(tile.elevation - baseElev) > 0.28) {
        return { ok: false, reason: 'Needs level ground' };
      }

      if (type === 'harbor' || type === 'fishing_wharf') {
        if (tile.terrain === 'water') return { ok: false, reason: 'Place on shoreline' };
        if (tile.terrain === 'rock') return { ok: false, reason: 'Cannot build on rock' };
        if (
          tile.terrain === 'coast' ||
          dirs.some(([adx, adz]) => {
            const nx = tx + adx;
            const nz = tz + adz;
            return (
              inBounds(nx, nz, state.gridSize) &&
              state.tiles[tileIndex(nx, nz, state.gridSize)].terrain === 'water'
            );
          })
        ) {
          hasCoastOrWaterEdge = true;
        }
        continue;
      }

      if (tile.terrain === 'water') return { ok: false, reason: 'Cannot build on water' };

      // Authentic Caesar 3: Clay Pits must be built next to a river/water edge; Pottery Workshops can be built anywhere!
      if (type === 'clay_pit') {
        if (tile.terrain === 'rock') return { ok: false, reason: 'Cannot build on rock' };
        if (
          dirs.some(([adx, adz]) => {
            const nx = tx + adx;
            const nz = tz + adz;
            return (
              inBounds(nx, nz, state.gridSize) &&
              state.tiles[tileIndex(nx, nz, state.gridSize)].terrain === 'water'
            );
          })
        ) {
          hasRiverEdge = true;
        }
        continue;
      }

      // Authentic Caesar 3: All Farms MUST be built entirely on Farmland (fertile soil),
      // while Olive Groves & Vineyards also thrive on Mediterranean maquis scrub.
      if (isFarm) {
        const allowMaquis = type === 'olive_grove' || type === 'vineyard';
        if (tile.terrain !== 'fertile' && !(allowMaquis && tile.terrain === 'maquis')) {
          return { ok: false, reason: 'Must be built on farmland' };
        }
        hasRequiredTerrain = true;
        continue;
      }

      // Authentic Caesar 3: Iron Mines & Marble Quarries must sit on open ground ADJACENT to rock/mountain cliffs (never INSIDE rock!)
      if (type === 'iron_mine' || type === 'marble_quarry') {
        if (tile.terrain === 'rock') {
          return { ok: false, reason: 'Cannot build inside mountain rock (build next to it)' };
        }
        if (
          dirs.some(([adx, adz]) => {
            const nx = tx + adx;
            const nz = tz + adz;
            if (!inBounds(nx, nz, state.gridSize)) return false;
            const nt = state.tiles[tileIndex(nx, nz, state.gridSize)].terrain;
            return nt === 'rock' || nt === 'cliff';
          })
        ) {
          hasRockOrCliffNeighbor = true;
          hasRequiredTerrain = true;
        }
        continue;
      }

      if (type === 'timber_yard') {
        if (tile.terrain === 'rock') return { ok: false, reason: 'Cannot build on rock' };
        if (def.requiresTerrain?.includes(tile.terrain)) {
          hasRequiredTerrain = true;
        }
        continue;
      }

      if (
        tile.terrain === 'rock' &&
        type !== 'watchtower' &&
        type !== 'wall' &&
        type !== 'aqueduct'
      ) {
        return { ok: false, reason: 'Cannot build on rock' };
      }

      if (def.requiresTerrain) {
        if (def.requiresTerrain.includes(tile.terrain)) {
          hasRequiredTerrain = true;
        } else if (
          tile.terrain !== 'grass' &&
          tile.terrain !== 'fertile' &&
          tile.terrain !== 'coast' &&
          tile.terrain !== 'maquis'
        ) {
          return { ok: false, reason: `Needs ${def.requiresTerrain.join('/')} ground` };
        }
      }
    }
  }

  if ((type === 'harbor' || type === 'fishing_wharf') && !hasCoastOrWaterEdge) {
    return { ok: false, reason: 'Must touch coast or water' };
  }
  if (type === 'clay_pit' && !hasRiverEdge) {
    return { ok: false, reason: 'Must be built next to river or water' };
  }
  if ((type === 'iron_mine' || type === 'marble_quarry') && !hasRockOrCliffNeighbor) {
    return { ok: false, reason: 'Must be built next to rock or mountain' };
  }
  if (
    type !== 'harbor' &&
    type !== 'fishing_wharf' &&
    type !== 'iron_mine' &&
    type !== 'marble_quarry' &&
    def.requiresTerrain &&
    !hasRequiredTerrain
  ) {
    return { ok: false, reason: `Needs ${def.requiresTerrain.join('/')} ground` };
  }

  return { ok: true };
}

/**
 * Auto-orients a building's front facade (+Z in local mesh space) toward an adjacent road.
 * Mapping under Three.js rotation.y = rotation * PI/2:
 *   0 = South (+Z), 1 = East (+X), 2 = North (-Z), 3 = West (-X).
 * When multiple sides touch roads (e.g. a corner lot), picks the side with the most adjacent
 * road tiles or flips a deterministic coin among tied sides.
 */
export function computeRoadFacingRotation(
  state: GameState,
  x: number,
  z: number,
  size = 1,
): number | null {
  const n = state.gridSize;
  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  const isRoadTile = (tx: number, tz: number): boolean => {
    if (!inBounds(tx, tz, n)) return false;
    const bid = state.tiles[tileIndex(tx, tz, n)].buildingId;
    if (!bid) return false;
    const nb = byId.get(bid);
    return Boolean(nb && isWalkableRoadType(nb.type));
  };

  const countSidesAtDist = (dist: number): number[] => {
    let south = 0; // +Z -> rot 0
    let east = 0;  // +X -> rot 1
    let north = 0; // -Z -> rot 2
    let west = 0;  // -X -> rot 3
    for (let i = 0; i < size; i++) {
      if (isRoadTile(x + i, z + size - 1 + dist)) south++;
      if (isRoadTile(x + size - 1 + dist, z + i)) east++;
      if (isRoadTile(x + i, z - dist)) north++;
      if (isRoadTile(x - dist, z + i)) west++;
    }
    return [south, east, north, west];
  };

  for (const dist of [1, 2]) {
    const counts = countSidesAtDist(dist);
    const maxCount = Math.max(...counts);
    if (maxCount > 0) {
      const tied: number[] = [];
      for (let rot = 0; rot < 4; rot++) {
        if (counts[rot] === maxCount) tied.push(rot);
      }
      if (tied.length === 1) return tied[0];
      // Deterministic coin flip across tied road sides so corners vary naturally
      const hash = Math.abs(x * 7 + z * 13 + size * 3);
      return tied[hash % tied.length];
    }
  }
  return null;
}

export function placeBuilding(
  state: GameState,
  type: BuildingType,
  x: number,
  z: number,
  rotation?: number,
  dedicatedGod?: GodId,
): { ok: boolean; building?: BuildingEntity; reason?: string } {
  const check = canPlaceBuilding(state, type, x, z);
  if (!check.ok) return { ok: false, reason: check.reason };

  const def = BUILDINGS[type];
  const footprint = def.footprint ?? 1;
  const tile = state.tiles[tileIndex(x, z, state.gridSize)];

  // Classic Caesar 3: Elevated Aqueduct arch crossing an existing Road or Plaza!
  if (type === 'aqueduct' && tile.buildingId) {
    const existingRoad = state.buildings.find((b) => b.id === tile.buildingId);
    if (existingRoad && (existingRoad.type === 'road' || existingRoad.type === 'plaza')) {
      state.denarii -= def.cost;
      tile.hasAqueduct = true;
      recomputeCityFields(state);
      return { ok: true, building: existingRoad };
    }
  }

  // Classic Caesar 3: Road or 1×1 Plaza crossing perpendicularly under a straight standalone Aqueduct!
  if ((type === 'road' || type === 'plaza') && tile.buildingId) {
    const existingObj = state.buildings.find((b) => b.id === tile.buildingId);
    if (type === 'plaza' && existingObj && existingObj.type === 'roadblock' && !existingObj.onPlaza) {
      state.denarii -= def.cost;
      existingObj.onPlaza = true;
      recomputeCityFields(state);
      return { ok: true, building: existingObj };
    }
    if (existingObj && existingObj.type === 'aqueduct' && !tile.hasAqueduct) {
      tile.hasAqueduct = true;
    }
  }

  // Allow placing a Roadblock over a 1×1 or 2×2 Plaza (splitting merged 2×2 into three 1×1 plazas)
  let roadblockOnPlaza = false;
  if (type === 'roadblock' && tile.buildingId) {
    const existingPlaza = state.buildings.find((b) => b.id === tile.buildingId);
    if (existingPlaza && existingPlaza.type === 'plaza') {
      roadblockOnPlaza = true;
      if ((existingPlaza.size ?? 1) === 2) {
        const idx = state.buildings.findIndex((b) => b.id === existingPlaza.id);
        if (idx !== -1) state.buildings.splice(idx, 1);
        for (let dz = 0; dz < 2; dz++) {
          for (let dx = 0; dx < 2; dx++) {
            const px = existingPlaza.x + dx;
            const pz = existingPlaza.z + dz;
            if (!inBounds(px, pz, state.gridSize)) continue;
            const pt = state.tiles[tileIndex(px, pz, state.gridSize)];
            if (pt.buildingId === existingPlaza.id) pt.buildingId = null;
            if (px === x && pz === z) continue;
            const pDef = BUILDINGS.plaza;
            const pMaxHp = pDef.maxHp ?? 100;
            const subPlaza: BuildingEntity = {
              id: `b_${state.nextEntitySeq++}`,
              type: 'plaza',
              x: px,
              z: pz,
              size: 1,
              rotation: existingPlaza.rotation,
              hp: pMaxHp,
              maxHp: pMaxHp,
              fireRisk: 0,
              collapseRisk: 0,
              crimeRisk: 0,
              onFire: false,
              workers: 0,
              roadConnected: false,
              hasLaborAccess: false,
              houseTier: 1,
              residents: 0,
              foodStock: 0,
              foodTypes: [],
              potteryStock: 0,
              furnitureStock: 0,
              oilStock: 0,
              wineStock: 0,
              happiness: 75,
              taxPaidLastCycle: 0,
              plagueSeverity: 0,
              productionProgress: 0,
              inputBuffer: 0,
              outputBuffer: 0,
              walkerCooldown: 0,
            };
            pt.buildingId = subPlaza.id;
            state.buildings.push(subPlaza);
          }
        }
      }
    }
  }

  // Splitting a merged multi-tile bridge (2×2, 2×1, or 1×2) when upgrading one of its tiles to a different bridge type
  if (BRIDGE_TYPES.has(type) && tile.buildingId) {
    const existingBridge = state.buildings.find((b) => b.id === tile.buildingId);
    const existingFp = existingBridge ? getBuildingFootprint(existingBridge) : null;
    if (existingBridge && existingFp && BRIDGE_TYPES.has(existingBridge.type) && existingFp.w * existingFp.d > 1) {
      const bIdx = state.buildings.findIndex((b) => b.id === existingBridge.id);
      if (bIdx !== -1) state.buildings.splice(bIdx, 1);
      const oldDef = BUILDINGS[existingBridge.type];
      const oldMaxHp = oldDef.maxHp ?? 140;
      for (let dz = 0; dz < existingFp.d; dz++) {
        for (let dx = 0; dx < existingFp.w; dx++) {
          const bx = existingBridge.x + dx;
          const bz = existingBridge.z + dz;
          if (!inBounds(bx, bz, state.gridSize)) continue;
          const bt = state.tiles[tileIndex(bx, bz, state.gridSize)];
          if (bt.buildingId === existingBridge.id) bt.buildingId = null;
          if (bx === x && bz === z) continue;
          const subBridge: BuildingEntity = {
            id: `b_${state.nextEntitySeq++}`,
            type: existingBridge.type,
            x: bx,
            z: bz,
            size: 1,
            rotation: existingBridge.rotation,
            hp: oldMaxHp,
            maxHp: oldMaxHp,
            fireRisk: 0,
            collapseRisk: 0,
            crimeRisk: 0,
            onFire: false,
            workers: 0,
            roadConnected: false,
            hasLaborAccess: false,
            houseTier: 1,
            residents: 0,
            foodStock: 0,
            foodTypes: [],
            potteryStock: 0,
            furnitureStock: 0,
            oilStock: 0,
            wineStock: 0,
            happiness: 75,
            taxPaidLastCycle: 0,
            plagueSeverity: 0,
            productionProgress: 0,
            inputBuffer: 0,
            outputBuffer: 0,
            walkerCooldown: 0,
          };
          bt.buildingId = subBridge.id;
          state.buildings.push(subBridge);
        }
      }
    }
  }

  // Replace underlying road if upgrading road -> plaza/roadblock/gatehouse (or aqueduct -> road/plaza crossing)
  if (footprint === 1 && tile.buildingId) {
    const idx = state.buildings.findIndex((b) => b.id === tile.buildingId);
    if (idx !== -1) state.buildings.splice(idx, 1);
    tile.buildingId = null;
  }

  // Consume underlying 2×2 wall section for a Wall-Mounted Ballista Tower, splitting any overlapping neighbor walls
  if (type === 'ballista_tower') {
    const touchedIds = new Set<string>();
    for (let dz = 0; dz < footprint; dz++) {
      for (let dx = 0; dx < footprint; dx++) {
        const t = state.tiles[tileIndex(x + dx, z + dz, state.gridSize)];
        if (t.buildingId) touchedIds.add(t.buildingId);
      }
    }
    const wallDef = BUILDINGS.wall;
    const wallMaxHp = wallDef.maxHp ?? 260;
    for (const wid of touchedIds) {
      const idx = state.buildings.findIndex((b) => b.id === wid);
      if (idx === -1) continue;
      const wb = state.buildings[idx];
      const wsz = wb.size ?? 1;
      state.buildings.splice(idx, 1);
      for (let wdz = 0; wdz < wsz; wdz++) {
        for (let wdx = 0; wdx < wsz; wdx++) {
          const wx = wb.x + wdx;
          const wz = wb.z + wdz;
          const wt = state.tiles[tileIndex(wx, wz, state.gridSize)];
          const insideTower = wx >= x && wx < x + footprint && wz >= z && wz < z + footprint;
          if (insideTower) {
            if (wt.buildingId === wid) wt.buildingId = null;
          } else if (wt.buildingId === wid) {
            const subWall: BuildingEntity = {
              id: `b_${state.nextEntitySeq++}`,
              type: 'wall',
              x: wx,
              z: wz,
              size: 1,
              rotation: 0,
              hp: wallMaxHp,
              maxHp: wallMaxHp,
              fireRisk: 0,
              collapseRisk: 0,
              crimeRisk: 0,
              onFire: false,
              workers: 0,
              roadConnected: true,
              hasLaborAccess: true,
              houseTier: 1,
              residents: 0,
              foodStock: 0,
              foodTypes: [],
              potteryStock: 0,
              furnitureStock: 0,
              oilStock: 0,
              wineStock: 0,
              happiness: 75,
              taxPaidLastCycle: 0,
              plagueSeverity: 0,
              productionProgress: 0,
              inputBuffer: 0,
              outputBuffer: 0,
              walkerCooldown: 0,
            };
            wt.buildingId = subWall.id;
            state.buildings.push(subWall);
          }
        }
      }
    }
  }

  state.denarii -= def.cost;

  // Choose least-served god automatically for temples if unspecified
  let god = dedicatedGod;
  if (type === 'temple' && !god) {
    const sorted = (Object.keys(state.gods) as GodId[]).sort(
      (a, b) => state.gods[a].temples - state.gods[b].temples || state.gods[a].mood - state.gods[b].mood,
    );
    god = sorted[0];
  }

  const resolvedRotation =
    rotation !== undefined ? rotation : (computeRoadFacingRotation(state, x, z, footprint) ?? 0);
  const maxHp = def.maxHp ?? 100;
  const building: BuildingEntity = {
    id: `b_${state.nextEntitySeq++}`,
    type,
    x,
    z,
    size: footprint,
    rotation: ((resolvedRotation % 4) + 4) % 4,
    hp: maxHp,
    maxHp,
    fireRisk: 0,
    collapseRisk: 0,
    crimeRisk: 0,
    onFire: false,
    workers: 0,
    roadConnected: ROAD_OPTIONAL_WORKPLACES.has(type),
    hasLaborAccess: ROAD_OPTIONAL_WORKPLACES.has(type),
    // Authentic Caesar 3: residential plots begin as Vacant Lots (tier 0, 0 residents) until immigrants settle!
    houseTier: type === 'house' ? 0 : 1,
    residents: 0,
    foodStock: 0,
    foodTypes: [],
    potteryStock: 0,
    furnitureStock: 0,
    oilStock: 0,
    wineStock: 0,
    happiness: 75,
    taxPaidLastCycle: 0,
    plagueSeverity: 0,
    productionProgress: 0,
    inputBuffer: 0,
    outputBuffer: 0,
    walkerCooldown: 1.5,
    localInventory:
      type === 'granary' || type === 'warehouse' || type === 'harbor' || type === 'market' ? {} : undefined,
    storageOrders: type === 'granary' || type === 'warehouse' ? {} : undefined,
    dedicatedGod: god,
    ...(roadblockOnPlaza ? { onPlaza: true } : {}),
  };

  for (let dz = 0; dz < footprint; dz++) {
    for (let dx = 0; dx < footprint; dx++) {
      const t = state.tiles[tileIndex(x + dx, z + dz, state.gridSize)];
      t.buildingId = building.id;
      if (t.terrain === 'forest' && type !== 'timber_yard') {
        t.terrain = 'grass';
        t.elevation = 0.02;
      } else if (t.terrain === 'maquis' && type !== 'olive_grove' && type !== 'vineyard') {
        t.terrain = 'grass';
        t.elevation = 0.02;
      }
    }
  }
  state.buildings.push(building);

  if (type === 'fort') {
    const romanNumerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const num = romanNumerals[state.cohorts.length % romanNumerals.length];
    state.cohorts.push({
      id: `c_${state.nextEntitySeq++}`,
      name: `Legio ${num} Cohort`,
      type: 'hastati',
      formation: 'testudo',
      soldiers: 8,
      maxSoldiers: 16,
      morale: 80,
      experience: 10,
      fortId: building.id,
      status: 'garrison',
      campaignId: null,
      targetPos: null,
    });
    pushChronicle(state, 'military', `New Legion Fort erected. Legio ${num} Cohort established.`);
  } else if (type === 'monument') {
    state.ratings.favor = Math.min(100, state.ratings.favor + 4);
    pushChronicle(state, 'imperial', 'An Imperial Obelisk now graces Aurelia! Imperial Favor +4.');
  } else if (type === 'triumphal_arch') {
    state.ratings.favor = Math.min(100, state.ratings.favor + 10);
    pushChronicle(state, 'imperial', 'A Victory Triumphal Arch stands in glory! Imperial Favor +10.');
  } else if (type === 'governor_villa') {
    state.ratings.favor = Math.min(100, state.ratings.favor + 8);
    pushChronicle(state, 'imperial', 'Your personal Governor’s Villa rises over the province! Favor +8.');
  } else if (type === 'oracle') {
    for (const g of Object.values(state.gods)) g.mood = Math.min(100, g.mood + 12);
    pushChronicle(state, 'religion', 'The Imperial Oracle opens! All five gods of Rome look favorably upon Aurelia.');
  } else if (type === 'fishing_wharf') {
    const route = findFishingWaterRoute(state, building, state.nextEntitySeq);
    if (route && route.length > 0) {
      const start = route[0];
      const end = route[route.length - 1];
      const nextIdx = route.length > 1 ? 1 : 0;
      const nextWp = route[nextIdx];
      state.maritime.push({
        id: `ship_${state.nextEntitySeq++}`,
        kind: 'fishing_boat',
        x: start.x,
        z: start.z,
        targetX: end.x,
        targetZ: end.z,
        homeX: start.x,
        homeZ: start.z,
        homeBuildingId: building.id,
        route,
        routeIndex: nextIdx,
        heading: Math.atan2(nextWp.x - start.x, nextWp.z - start.z),
        phase: 'outbound',
        timer: 0,
        label: 'Fishing Skiff',
      });
    } else {
      state.maritime.push({
        id: `ship_${state.nextEntitySeq++}`,
        kind: 'fishing_boat',
        x,
        z: Math.min(state.gridSize - 1, z + 1),
        targetX: Math.min(state.gridSize - 1, x + 2),
        targetZ: Math.min(state.gridSize - 1, z + 2),
        homeX: x,
        homeZ: Math.min(state.gridSize - 1, z + 0.8),
        homeBuildingId: building.id,
        heading: Math.atan2(2, 1),
        phase: 'outbound',
        timer: 0,
        label: 'Fishing Skiff',
      });
    }
  }

  if (type === 'garden' || type === 'plaza') {
    tryMergeGardensAndPlazas(state);
    if (type === 'plaza') tryMergeBridges(state);
  } else if (type === 'road') {
    if (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dz]) => {
        const nb = getBuildingAt(state, x + dx, z + dz);
        return Boolean(nb && BRIDGE_TYPES.has(nb.type));
      })
    ) {
      tryMergeBridges(state);
    }
  } else if (type === 'wall' || type === 'ballista_tower') {
    tryMergeWalls(state);
  } else if (BRIDGE_TYPES.has(type)) {
    tryMergeBridges(state);
  }
  const resultBuilding = getBuildingAt(state, x, z) ?? building;

  allocateWorkforce(state);
  recomputeCityFields(state);

  if (isWalkableRoadType(type)) {
    for (const wb of state.buildings) {
      if (
        BUILDINGS[wb.type].workersRequired > 0 &&
        !ROAD_OPTIONAL_WORKPLACES.has(wb.type) &&
        !wb.hasLaborAccess
      ) {
        wb.laborSeekerCooldown = 0;
      }
    }
  }

  // Authentic Caesar III: newly placed road-connected workplaces immediately dispatch a visible Employee Finder (labor_seeker)
  if (def.workersRequired > 0 && !ROAD_OPTIONAL_WORKPLACES.has(type)) {
    const byId = new Map<string, BuildingEntity>();
    for (const item of state.buildings) byId.set(item.id, item);
    const adj = getAdjacentRoadsForBuilding(state, resultBuilding, true, byId);
    if (
      adj.length > 0 &&
      state.walkers.filter((w) => w.role === 'labor_seeker' && !w.koTimer).length < MAX_ACTIVE_LABOR_SEEKERS
    ) {
      const maxLaborSteps = getMaxLaborWalkSteps(state.gridSize);
      spawnWalker(state, 'labor_seeker', adj[0].x, adj[0].z, resultBuilding.id, {
        stepsRemaining: maxLaborSteps,
        maxSteps: maxLaborSteps,
      });
      resultBuilding.laborSeekerCooldown = 4;
    }
  }
  if (type === 'granary' || type === 'warehouse' || type === 'harbor' || isWalkableRoadType(type)) {
    for (const item of state.buildings) {
      if (item.type === 'market') item.buyerCooldown = 0;
    }
  }
  return { ok: true, building: resultBuilding };
}

function deductBuildingStorageFromStockpile(state: GameState, b: BuildingEntity): void {
  if (
    (b.type !== 'granary' && b.type !== 'warehouse' && b.type !== 'harbor') ||
    !b.localInventory
  ) {
    return;
  }
  for (const [res, amt] of Object.entries(b.localInventory)) {
    if (typeof amt === 'number' && amt > 0) {
      const rid = res as ResourceId;
      state.stockpile[rid] = Math.max(0, (state.stockpile[rid] ?? 0) - amt);
    }
  }
}

function removeBoatsForWharf(state: GameState, b: BuildingEntity): void {
  if (b.type !== 'fishing_wharf' || !state.maritime) return;
  state.maritime = state.maritime.filter((m) => {
    if (m.kind !== 'fishing_boat') return true;
    if (m.homeBuildingId) return m.homeBuildingId !== b.id;
    return !(Math.abs(m.homeX - b.x) < 0.6 && Math.abs(m.homeZ - b.z) < 1.2);
  });
}

function destroyBuildingByEnemy(state: GameState, b: BuildingEntity, leaveRuins: boolean): void {
  const idx = state.buildings.findIndex((item) => item.id === b.id);
  if (idx === -1) return;
  if (b.type === 'house' && b.residents > 0) {
    spawnEmigrantsFromBuilding(state, b, b.residents);
  }
  const { w, d } = getBuildingFootprint(b);
  state.buildings.splice(idx, 1);
  deductBuildingStorageFromStockpile(state, b);
  removeBoatsForWharf(state, b);
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
        const t = state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }
  }
  if (b.type === 'fort') {
    state.cohorts = state.cohorts.filter((c) => c.fortId !== b.id);
  }
  state.walkers = state.walkers.filter((w) => w.homeBuildingId !== b.id);
  if (leaveRuins && b.type !== 'ruins') {
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const rx = b.x + dx;
        const rz = b.z + dz;
        if (!inBounds(rx, rz, state.gridSize)) continue;
        const ruin: BuildingEntity = {
          id: `b_${state.nextEntitySeq++}`,
          type: 'ruins',
          x: rx,
          z: rz,
          size: 1,
          rotation: 0,
          hp: 30,
          maxHp: 30,
          fireRisk: 0,
          collapseRisk: 0,
          crimeRisk: 0,
          onFire: false,
          workers: 0,
          houseTier: 1,
          residents: 0,
          foodStock: 0,
          foodTypes: [],
          potteryStock: 0,
          furnitureStock: 0,
          oilStock: 0,
          wineStock: 0,
          happiness: 0,
          taxPaidLastCycle: 0,
          productionProgress: 0,
          inputBuffer: 0,
          outputBuffer: 0,
          walkerCooldown: 0,
        };
        state.buildings.push(ruin);
        state.tiles[tileIndex(rx, rz, state.gridSize)].buildingId = ruin.id;
      }
    }
  }
  allocateWorkforce(state);
  recomputeCityFields(state);
}

export function convertBuildingToRuins(state: GameState, b: BuildingEntity, reason: 'fire' | 'collapse'): void {
  const idx = state.buildings.findIndex((item) => item.id === b.id);
  if (idx === -1 || b.type === 'ruins') return;
  if (b.type === 'house' && b.residents > 0) {
    spawnEmigrantsFromBuilding(state, b, b.residents);
  }
  const { w, d } = getBuildingFootprint(b);
  state.buildings.splice(idx, 1);
  deductBuildingStorageFromStockpile(state, b);
  removeBoatsForWharf(state, b);
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
        const t = state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }
  }
  if (b.type === 'fort') {
    state.cohorts = state.cohorts.filter((c) => c.fortId !== b.id);
  }
  state.walkers = state.walkers.filter((w) => w.homeBuildingId !== b.id);

  // Fill the burned/collapsed building's footprint with clearable smoldering ruins rubble!
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const rx = b.x + dx;
      const rz = b.z + dz;
      if (!inBounds(rx, rz, state.gridSize)) continue;
      const ruin: BuildingEntity = {
        id: `b_${state.nextEntitySeq++}`,
        type: 'ruins',
        x: rx,
        z: rz,
        size: 1,
        rotation: 0,
        hp: 30,
        maxHp: 30,
        fireRisk: 0,
        collapseRisk: 0,
        crimeRisk: 0,
        onFire: false,
        workers: 0,
        houseTier: 1,
        residents: 0,
        foodStock: 0,
        foodTypes: [],
        potteryStock: 0,
        furnitureStock: 0,
        oilStock: 0,
        wineStock: 0,
        happiness: 0,
        taxPaidLastCycle: 0,
        productionProgress: 0,
        inputBuffer: 0,
        outputBuffer: 0,
        walkerCooldown: 0,
      };
      state.buildings.push(ruin);
      state.tiles[tileIndex(rx, rz, state.gridSize)].buildingId = ruin.id;
    }
  }
  pushChronicle(
    state,
    'civic',
    reason === 'fire'
      ? `${BUILDINGS[b.type].name} burned down into smoldering ruins! Clear the rubble.`
      : `${BUILDINGS[b.type].name} collapsed into ruins! Dispatch Engineers and clear the rubble.`,
  );
  allocateWorkforce(state);
  recomputeCityFields(state);
}

export function demolishTile(state: GameState, x: number, z: number): { ok: boolean; refund: number } {
  if (!inBounds(x, z, state.gridSize)) return { ok: false, refund: 0 };
  const tile = state.tiles[tileIndex(x, z, state.gridSize)];
  if (!tile.buildingId && !tile.hasAqueduct) return { ok: false, refund: 0 };
  // If an aqueduct crosses a road, first clear the elevated aqueduct arch
  if (tile.hasAqueduct) {
    tile.hasAqueduct = false;
    const refund = Math.round(BUILDINGS.aqueduct.cost * 0.4);
    state.denarii += refund;
    recomputeCityFields(state);
    return { ok: true, refund };
  }
  const idx = state.buildings.findIndex((b) => b.id === tile.buildingId);
  if (idx === -1) {
    tile.buildingId = null;
    return { ok: false, refund: 0 };
  }
  const b = state.buildings[idx];
  if (b.type === 'house' && b.residents > 0) {
    spawnEmigrantsFromBuilding(state, b, b.residents, 40);
  }
  const { w, d } = getBuildingFootprint(b);
  const refundMult =
    b.type === 'garden' || b.type === 'plaza' || b.type === 'wall' || BRIDGE_TYPES.has(b.type)
      ? w * d
      : 1;
  let refund = Math.round(BUILDINGS[b.type].cost * 0.4 * refundMult);
  state.denarii += refund;
  state.buildings.splice(idx, 1);
  deductBuildingStorageFromStockpile(state, b);
  removeBoatsForWharf(state, b);
  if (b.type === 'ballista_tower') {
    state.walkers = state.walkers.filter((w) => !(w.role === 'sentinel' && w.homeBuildingId === b.id));
  }
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
        const t = state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)];
        if (t.buildingId === b.id) t.buildingId = null;
        if (t.hasAqueduct) {
          t.hasAqueduct = false;
          const aqRefund = Math.round(BUILDINGS.aqueduct.cost * 0.4);
          refund += aqRefund;
          state.denarii += aqRefund;
        }
      }
    }
  }

  // Clearing a wall-mounted Ballista Tower restores its underlying 2×2 Thick Wall
  if (b.type === 'ballista_tower') {
    const restoredWall: BuildingEntity = {
      id: `b_${state.nextEntitySeq++}`,
      type: 'wall',
      x: b.x,
      z: b.z,
      size: 2,
      rotation: 0,
      hp: 620,
      maxHp: 620,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      onFire: false,
      workers: 0,
      roadConnected: true,
      hasLaborAccess: true,
      houseTier: 1,
      residents: 0,
      foodStock: 0,
      foodTypes: [],
      potteryStock: 0,
      furnitureStock: 0,
      oilStock: 0,
      wineStock: 0,
      happiness: 75,
      taxPaidLastCycle: 0,
      plagueSeverity: 0,
      productionProgress: 0,
      inputBuffer: 0,
      outputBuffer: 0,
      walkerCooldown: 0,
    };
    state.buildings.push(restoredWall);
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
          state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)].buildingId = restoredWall.id;
        }
      }
    }
  }

  // Clearing a roadblock built on a plaza restores the underlying 1×1 plaza (and re-merges 2×2 Grand Plaza if eligible)
  if (b.type === 'roadblock' && b.onPlaza) {
    const pDef = BUILDINGS.plaza;
    const pMaxHp = pDef.maxHp ?? 100;
    const restoredPlaza: BuildingEntity = {
      id: `b_${state.nextEntitySeq++}`,
      type: 'plaza',
      x: b.x,
      z: b.z,
      size: 1,
      rotation: b.rotation,
      hp: pMaxHp,
      maxHp: pMaxHp,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      onFire: false,
      workers: 0,
      roadConnected: false,
      hasLaborAccess: false,
      houseTier: 1,
      residents: 0,
      foodStock: 0,
      foodTypes: [],
      potteryStock: 0,
      furnitureStock: 0,
      oilStock: 0,
      wineStock: 0,
      happiness: 75,
      taxPaidLastCycle: 0,
      plagueSeverity: 0,
      productionProgress: 0,
      inputBuffer: 0,
      outputBuffer: 0,
      walkerCooldown: 0,
    };
    state.buildings.push(restoredPlaza);
    state.tiles[tileIndex(b.x, b.z, state.gridSize)].buildingId = restoredPlaza.id;
    tryMergeGardensAndPlazas(state);
  }

  if (b.type === 'native_hut') {
    state.nativeHarmony = Math.max(0, (state.nativeHarmony ?? 55) - 30);
    state.ratings.peace = Math.max(10, state.ratings.peace - 8);
    spawnWalker(state, 'raider', Math.max(1, b.x), Math.max(1, b.z), null, {
      hp: 85,
      maxHp: 85,
      attack: 14,
      thought: 'You razed our ancestral huts! Feel our wrath!',
    });
    spawnWalker(state, 'raider', Math.min(state.gridSize - 2, b.x + 1), Math.max(1, b.z), null, {
      hp: 85,
      maxHp: 85,
      attack: 14,
      thought: 'Drive the Roman invaders from our valley!',
    });
    pushChronicle(state, 'military', 'Encroachment! Razing a Native Settlement provoked frontier warriors!');
  }

  if (b.type === 'fort') {
    state.cohorts = state.cohorts.filter((c) => c.fortId !== b.id);
  }
  state.walkers = state.walkers.filter((w) => w.homeBuildingId !== b.id);

  allocateWorkforce(state);
  recomputeCityFields(state);
  return { ok: true, refund };
}

export const MAX_LABOR_WALK_STEPS = 44;
export const HOUSE_DOWNGRADE_GRACE_SEC = 12;
export const HOUSE_DOWNGRADE_CASCADE_SEC = 6;

export function getMaxLaborWalkSteps(_gridSize?: number): number {
  return MAX_LABOR_WALK_STEPS;
}

/**
 * Pure Caesar III road-network commute efficiency curve.
 * Nearby workers (<=14 road tiles) work at 100%; moderate commutes (15..28) taper to 70%;
 * distant workplaces (29..maxSteps road tiles) drop down to 35% efficiency.
 */
export function computeLaborEfficiency(roadSteps: number, maxSteps = MAX_LABOR_WALK_STEPS): number {
  if (roadSteps <= 14) return 1.0;
  if (roadSteps <= 28) {
    return Number((1.0 - ((roadSteps - 14) / 14) * 0.3).toFixed(3));
  }
  const clamped = Math.min(maxSteps, roadSteps);
  return Number((0.7 - ((clamped - 28) / Math.max(1, maxSteps - 28)) * 0.35).toFixed(3));
}

export function allocateWorkforce(state: GameState): void {
  const byId = new Map<string, BuildingEntity>();
  let pop = 0;
  let patricianCount = 0;

  const plebeianHouses: BuildingEntity[] = [];
  for (const b of state.buildings) {
    byId.set(b.id, b);
    if (b.type === 'house' && b.houseTier >= 1 && b.residents > 0) {
      pop += b.residents;
      // Classic Caesar 3 Patrician Labor Tension: Tier 10-12 Patrician Estates do not add manual labor
      // to the workforce pool.
      if (b.houseTier >= PATRICIAN_MIN_TIER) {
        patricianCount += b.residents;
      } else {
        plebeianHouses.push(b);
      }
    }
  }
  state.totalPopulation = pop;

  // Synchronize Population Age Demographics (Youth / Working Plebeian Adults / Elders / Patrician Elite)
  const youthPct = state.demographics?.youthPct ?? 26;
  const rawWorkerPct = state.demographics?.workerPct ?? 60;
  const elderPct = Math.max(5, 100 - youthPct - rawWorkerPct);
  const workingPct = Math.max(40, 100 - youthPct - elderPct);
  const youthCount = Math.round((pop * youthPct) / 100);
  const elderCount = Math.round((pop * elderPct) / 100);
  const plebeianPop = Math.max(0, pop - patricianCount);
  const plebeianWorkers = Math.round((plebeianPop * workingPct) / 100);
  state.demographics = {
    youthPct,
    workerPct: workingPct,
    elderPct,
    youthCount,
    workerCount: plebeianWorkers,
    elderCount,
    patricianCount,
  };

  const levyMult = hasEdict(state, 'legion_levy') ? 0.9 : 1.0;
  const workforce = Math.floor(plebeianWorkers * levyMult);
  state.totalWorkforce = workforce;

  // Distribute exact workforce across occupied plebeian houses proportional to residents (largest-remainder)
  // so every workplace can only draw workers from plebeian homes actually reachable within commuting range.
  const houseRem = new Array<number>(plebeianHouses.length).fill(0);
  if (workforce > 0 && plebeianPop > 0) {
    let assigned = 0;
    const remFracs: { idx: number; frac: number }[] = [];
    for (let i = 0; i < plebeianHouses.length; i++) {
      const exact = (plebeianHouses[i].residents / plebeianPop) * workforce;
      const base = Math.floor(exact);
      houseRem[i] = base;
      assigned += base;
      remFracs.push({ idx: i, frac: exact - base });
    }
    let left = workforce - assigned;
    if (left > 0) {
      remFracs.sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < remFracs.length && left > 0; i++) {
        houseRem[remFracs[i].idx] += 1;
        left -= 1;
      }
    }
  }

  // Authentic Caesar III labor gating: road-dependent workplaces gain labor access only when their
  // physical labor_seeker walker reaches an occupied plebeian house along unblocked roads, AND staffing
  // is bounded by the plebeian workers actually living within MAX_LABOR_WALK_STEPS along unblocked roads.
  const maxLaborSteps = getMaxLaborWalkSteps(state.gridSize);
  const n = state.gridSize;

  // Pre-index each unblocked road tile -> plebeian house indices within 2-tile housing road-access radius
  const roadToHouses = new Map<number, number[]>();
  for (let hIdx = 0; hIdx < plebeianHouses.length; hIdx++) {
    const h = plebeianHouses[hIdx];
    const hSz = h.size ?? 1;
    for (let rz = h.z - 2; rz <= h.z + hSz - 1 + 2; rz++) {
      for (let rx = h.x - 2; rx <= h.x + hSz - 1 + 2; rx++) {
        if (!inBounds(rx, rz, n)) continue;
        const rIdx = tileIndex(rx, rz, n);
        const bid = state.tiles[rIdx].buildingId;
        if (!bid) continue;
        const rb = byId.get(bid);
        if (!rb || !isWalkableRoadType(rb.type)) continue;
        if (rb.type === 'roadblock' && !rb.roadblockOpen) continue;
        let arr = roadToHouses.get(rIdx);
        if (!arr) {
          arr = [];
          roadToHouses.set(rIdx, arr);
        }
        arr.push(hIdx);
      }
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const findReachablePlebeianHouses = (wp: BuildingEntity): { hIdx: number; dist: number }[] => {
    if (plebeianHouses.length === 0) return [];
    const startRoads = getAdjacentRoadsForBuilding(state, wp, true, byId);
    if (startRoads.length === 0) return [];
    const visited = new Set<number>();
    const queueX: number[] = [];
    const queueZ: number[] = [];
    const queueD: number[] = [];
    const houseDist = new Map<number, number>();

    for (const r of startRoads) {
      const idx = tileIndex(r.x, r.z, n);
      if (!visited.has(idx)) {
        visited.add(idx);
        queueX.push(r.x);
        queueZ.push(r.z);
        queueD.push(0);
      }
    }

    let head = 0;
    while (head < queueX.length) {
      const cx = queueX[head];
      const cz = queueZ[head];
      const d = queueD[head];
      head++;
      const curIdx = tileIndex(cx, cz, n);
      const nearHouses = roadToHouses.get(curIdx);
      if (nearHouses) {
        for (let i = 0; i < nearHouses.length; i++) {
          const hIdx = nearHouses[i];
          if (!houseDist.has(hIdx)) houseDist.set(hIdx, d);
        }
      }
      if (d >= maxLaborSteps) continue;
      for (let i = 0; i < 4; i++) {
        const nx = cx + dirs[i][0];
        const nz = cz + dirs[i][1];
        if (!inBounds(nx, nz, n)) continue;
        const nIdx = tileIndex(nx, nz, n);
        if (visited.has(nIdx)) continue;
        const bid = state.tiles[nIdx].buildingId;
        if (!bid) continue;
        const nb = byId.get(bid);
        if (!nb || !isWalkableRoadType(nb.type)) continue;
        if (nb.type === 'roadblock' && !nb.roadblockOpen) continue;
        visited.add(nIdx);
        queueX.push(nx);
        queueZ.push(nz);
        queueD.push(d + 1);
      }
    }

    const res: { hIdx: number; dist: number }[] = [];
    for (const [hIdx, dist] of houseDist.entries()) res.push({ hIdx, dist });
    res.sort((a, b) => a.dist - b.dist || a.hIdx - b.hIdx);
    return res;
  };

  const workplaces = state.buildings.filter((b) => BUILDINGS[b.type].workersRequired > 0);
  const reachableByWorkplace = new Map<string, { hIdx: number; dist: number }[]>();
  const houseCompetition = new Array<number>(plebeianHouses.length).fill(0);
  let totalRequired = 0;

  for (const b of workplaces) {
    totalRequired += BUILDINGS[b.type].workersRequired;
    b.localLaborLimited = false;
    if (ROAD_OPTIONAL_WORKPLACES.has(b.type)) {
      // Authentic Caesar III: Fountains (and reservoirs) do not require road access and draw from global labor pool
      b.roadConnected = true;
      b.hasLaborAccess = true;
      b.laborDistance = 0;
      b.laborEfficiency = 1.0;
      continue;
    }
    const adjRoads = getAdjacentRoadsForBuilding(state, b, false, byId);
    b.roadConnected = adjRoads.length > 0;
    if (!b.roadConnected) {
      b.laborAccessTimer = 0;
    }
    b.hasLaborAccess = b.roadConnected && (b.laborAccessTimer ?? 0) > 0;
    if (b.hasLaborAccess) {
      const reachable = findReachablePlebeianHouses(b);
      reachableByWorkplace.set(b.id, reachable);
      for (let i = 0; i < reachable.length; i++) {
        houseCompetition[reachable[i].hIdx] += 1;
      }
      const walkedDist = b.laborDistance ?? (reachable.length > 0 ? reachable[0].dist : 0);
      b.laborDistance = walkedDist;
      b.laborEfficiency = computeLaborEfficiency(walkedDist, maxLaborSteps);
    } else {
      b.laborDistance = undefined;
      b.laborEfficiency = 0;
    }
  }
  state.totalJobsRequired = totalRequired;

  // Sort each workplace's reachable houses by distance first, then lowest competition (prefer exclusive local homes)
  for (const list of reachableByWorkplace.values()) {
    list.sort(
      (a, b) =>
        a.dist - b.dist ||
        houseCompetition[a.hIdx] - houseCompetition[b.hIdx] ||
        a.hIdx - b.hIdx,
    );
  }

  // Group workplaces by priority tier (5 down to 1) and distribute reachable local workers fairly
  // via fractional water-filling so under-housed districts show smooth partial employment instead of 0/100 extremes.
  const byPriority = new Map<number, BuildingEntity[]>();
  for (const b of workplaces) {
    const p = state.sectorPriority[BUILDINGS[b.type].category as BuildingCategory] ?? 3;
    const list = byPriority.get(p);
    if (list) list.push(b);
    else byPriority.set(p, [b]);
  }
  const priorityLevels = [...byPriority.keys()].sort((a, b) => b - a);

  let remaining = workforce;
  let staffChanged = false;
  for (const p of priorityLevels) {
    const group = byPriority.get(p) ?? [];
    const eligible: BuildingEntity[] = [];
    for (const b of group) {
      if (!b.hasLaborAccess) {
        const prev = b.workers;
        b.workers = 0;
        if (prev !== 0) staffChanged = true;
      } else {
        eligible.push(b);
      }
    }
    if (eligible.length === 0) continue;

    // Sort deterministically: closer to housing first, then creation id
    eligible.sort((a, b) => {
      const da = a.laborDistance ?? 99;
      const db = b.laborDistance ?? 99;
      if (da !== db) return da - db;
      return a.id.localeCompare(b.id);
    });

    const prevMap = new Map<string, number>();
    for (const b of eligible) {
      prevMap.set(b.id, b.workers);
      b.workers = 0;
    }

    if (remaining > 0 && plebeianHouses.length > 0) {
      const entries = eligible.map((b) => {
        const isGlobal = ROAD_OPTIONAL_WORKPLACES.has(b.type);
        const reachable = isGlobal ? null : (reachableByWorkplace.get(b.id) ?? []);
        return {
          b,
          req: BUILDINGS[b.type].workersRequired,
          isGlobal,
          reachable,
          ptr: 0,
        };
      });

      const pickNextHouseFor = (entry: (typeof entries)[number]): number => {
        if (entry.isGlobal) {
          // Road-optional buildings (Fountains/Reservoirs) pull from the most abundant house first
          // so they don't starve small remote worker tents.
          let bestIdx = -1;
          let bestRem = 0;
          for (let i = 0; i < houseRem.length; i++) {
            if (houseRem[i] > bestRem) {
              bestRem = houseRem[i];
              bestIdx = i;
            }
          }
          return bestIdx;
        }
        const list = entry.reachable!;
        while (entry.ptr < list.length && houseRem[list[entry.ptr].hIdx] <= 0) {
          entry.ptr += 1;
        }
        return entry.ptr < list.length ? list[entry.ptr].hIdx : -1;
      };

      while (remaining > 0) {
        let bestEntry: (typeof entries)[number] | null = null;
        let bestHouseIdx = -1;
        let bestRatio = Infinity;
        let bestIsZero = false;

        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (e.b.workers >= e.req) continue;
          const hIdx = pickNextHouseFor(e);
          if (hIdx === -1) continue;
          const isZero = e.b.workers === 0;
          const ratio = e.b.workers / e.req;
          if (
            !bestEntry ||
            (isZero && !bestIsZero) ||
            (isZero === bestIsZero && ratio < bestRatio - 1e-9)
          ) {
            bestEntry = e;
            bestHouseIdx = hIdx;
            bestRatio = ratio;
            bestIsZero = isZero;
          }
        }
        if (!bestEntry || bestHouseIdx === -1) break;
        bestEntry.b.workers += 1;
        houseRem[bestHouseIdx] -= 1;
        remaining -= 1;
      }
    }

    for (const b of eligible) {
      const prevWorkers = prevMap.get(b.id) ?? 0;
      if ((prevWorkers > 0) !== (b.workers > 0) || Math.abs(prevWorkers - b.workers) >= 1) {
        staffChanged = true;
      }
    }
  }

  // Flag workplaces that are partially staffed due to insufficient local plebeian housing within 44 road tiles
  // even though idle plebeian workers exist elsewhere in the city.
  if (remaining > 0) {
    for (const b of workplaces) {
      if (
        !ROAD_OPTIONAL_WORKPLACES.has(b.type) &&
        b.hasLaborAccess &&
        b.workers < BUILDINGS[b.type].workersRequired
      ) {
        b.localLaborLimited = true;
      }
    }
  }

  state.unemploymentRate = workforce > 0 ? Math.round((remaining / workforce) * 100) : 0;
  // Immediately refresh water/service fields whenever building staffing changes so fountains,
  // temples, bathhouses, and clinics never sit stale until the next monthly tick!
  if (staffChanged) {
    recomputeCityFields(state);
  }
}

export function getNextHouseRequirements(state: GameState, house: BuildingEntity): {
  nextTierName: string | null;
  checks: { label: string; met: boolean }[];
} {
  if (house.houseTier <= 0) {
    return {
      nextTierName: HOUSING_TIERS[0].name,
      checks: [
        { label: 'Road within 2 tiles', met: isNearRoad(state, house.x, house.z, 2) },
        { label: 'Immigrants arriving', met: state.taxRate <= 14 },
      ],
    };
  }
  const next = HOUSING_TIERS.find((t) => t.tier === house.houseTier + 1);
  if (!next) return { nextTierName: null, checks: [] };
  const cov = getHouseCoverage(state, house, next.tier);
  const servedGods = getServedGodsCount(state);
  const checks: { label: string; met: boolean }[] = [
    { label: `Appeal ${next.minDesirability}+`, met: cov.desirability >= next.minDesirability },
  ];
  if (next.needsFountainWater) checks.push({ label: 'Fountain Water', met: cov.waterCoverage >= 55 });
  else if (next.needsWater) checks.push({ label: 'Well or Fountain', met: cov.waterCoverage > 15 });
  if (next.needsFood) checks.push({ label: 'Market Food', met: house.foodStock >= 20 });
  if (next.minFoodTypes >= 2) {
    checks.push({
      label: `${next.minFoodTypes} Food Types (${house.foodTypes.length})`,
      met: house.foodTypes.length >= next.minFoodTypes,
    });
  }
  if (next.needsReligion) checks.push({ label: 'Temple', met: cov.religionCoverage });
  if (next.minGods >= 2) {
    checks.push({
      label: `${next.minGods} Gods Served (${servedGods})`,
      met: servedGods >= next.minGods,
    });
  }
  if (next.needsPottery) checks.push({ label: 'Pottery', met: house.potteryStock >= 15 });
  if (next.needsFurniture) checks.push({ label: 'Furniture', met: (house.furnitureStock ?? 0) >= 15 });
  if (next.needsBarber) checks.push({ label: 'Barber', met: cov.barberCoverage });
  if (next.needsHealth) checks.push({ label: 'Doctor', met: cov.healthCoverage });
  if (next.needsHospital) checks.push({ label: 'Hospital', met: cov.hospitalCoverage });
  if (next.needsBath) checks.push({ label: 'Bathhouse', met: cov.bathCoverage });
  if (next.needsOil) checks.push({ label: 'Olive Oil', met: house.oilStock >= 15 });
  if (next.needsSchool) checks.push({ label: 'School', met: cov.schoolCoverage });
  if (next.needsEducation) checks.push({ label: 'Academy', met: cov.educationCoverage });
  if (next.needsEntertainment) checks.push({ label: 'Entertainment', met: cov.entertainmentCoverage });
  if (next.needsGrandEntertainment) {
    checks.push({ label: 'Grand Venue (Arena/Colosseum)', met: cov.grandEntertainmentCoverage });
  }
  if (next.needsWine) checks.push({ label: 'Wine', met: house.wineStock >= 15 });
  if (next.requiresMerge) {
    checks.push({ label: '2×2 Merged Estate', met: (house.size ?? 1) >= 2 });
  }
  return { nextTierName: next.name, checks };
}

export function getHouseDowngradeRisks(state: GameState, house: BuildingEntity): string[] {
  if (house.type !== 'house' || house.houseTier <= 1) return [];
  const curr = HOUSING_TIERS[house.houseTier - 1];
  if (!curr) return [];
  const cov = getHouseCoverage(state, house);
  const risks: string[] = [];
  if (curr.needsFountainWater && cov.waterCoverage < 40) risks.push('Lost Fountain water');
  else if (curr.needsWater && cov.waterCoverage <= 5) risks.push('No water');
  if (curr.needsFood && house.foodStock <= 0) risks.push('No food');
  if (curr.minFoodTypes >= 2 && (house.foodTypes?.length ?? 0) < curr.minFoodTypes) {
    risks.push(`Need ${curr.minFoodTypes} food types`);
  }
  if (curr.needsPottery && house.potteryStock <= 0) risks.push('No Pottery');
  if (curr.needsFurniture && (house.furnitureStock ?? 0) <= 0) risks.push('No Furniture');
  if (curr.needsOil && house.oilStock <= 0) risks.push('No Olive Oil');
  if (curr.needsWine && house.wineStock <= 0) risks.push('No Wine');
  if (curr.needsReligion && !cov.religionCoverage) risks.push('Lost Temple');
  if (curr.minGods >= 2 && getServedGodsCount(state) < curr.minGods) {
    risks.push(`Need ${curr.minGods} gods served`);
  }
  if (curr.needsBath && !cov.bathCoverage) risks.push('Lost Baths');
  if (curr.needsBarber && !cov.barberCoverage) risks.push('Lost Barber');
  if (curr.needsHealth && !cov.healthCoverage) risks.push('Lost Doctor');
  if (curr.needsHospital && !cov.hospitalCoverage) risks.push('Lost Hospital');
  if (curr.needsSchool && !cov.schoolCoverage) risks.push('Lost School');
  if (curr.needsEducation && !cov.educationCoverage) risks.push('Lost Academy');
  if (curr.needsEntertainment && !cov.entertainmentCoverage) risks.push('Lost Entertainment');
  if (curr.needsGrandEntertainment && !cov.grandEntertainmentCoverage) risks.push('Lost Grand Venue');
  if (cov.desirability < curr.minDesirability - 8) {
    risks.push(cov.lowTierNeighborPenalty > 0 ? 'Low appeal (nearby tents/shacks)' : 'Low appeal');
  }
  if (house.crimeRisk >= 78) risks.push('High crime');
  if (house.happiness < 26) risks.push('Low happiness');
  return risks;
}

function spawnWalker(
  state: GameState,
  role: WalkerRole,
  startX: number,
  startZ: number,
  homeBuildingId: string | null,
  extra?: Partial<WalkerEntity>,
): WalkerEntity {
  const cohortSpec =
    role === 'legionary'
      ? COHORT_SPECS.hastati
      : role === 'veles'
        ? COHORT_SPECS.velites
        : role === 'sagittarius'
          ? COHORT_SPECS.sagittarii
          : role === 'eques'
            ? COHORT_SPECS.equites
            : null;
  const walker: WalkerEntity = {
    id: `w_${state.nextEntitySeq++}`,
    role,
    x: startX,
    z: startZ,
    targetX: startX,
    targetZ: startZ,
    prevX: startX,
    prevZ: startZ,
    homeBuildingId,
    speed:
      cohortSpec
        ? cohortSpec.baseSpeed
        : role === 'sentinel'
          ? 1.75
          : role === 'schoolchild'
            ? 2.85
            : role === 'labor_seeker'
              ? 2.4
              : role === 'raider'
                ? 1.55
                : role === 'market_trader' || role === 'market_buyer'
                  ? 2.25
                  : role === 'cart_pusher' || role === 'merchant'
                    ? 1.45
                    : 1.8,
    stepsRemaining: cohortSpec ? 24 : role === 'sentinel' ? 28 : role === 'merchant' ? 22 : 18,
    visitedTiles: [tileIndex(startX, startZ, state.gridSize)],
    hp: cohortSpec ? cohortSpec.baseHp : role === 'sentinel' ? 95 : role === 'raider' ? 85 : 40,
    maxHp: cohortSpec ? cohortSpec.baseHp : role === 'sentinel' ? 95 : role === 'raider' ? 85 : 40,
    attack: cohortSpec ? cohortSpec.baseAttack : role === 'sentinel' ? 14 : role === 'raider' ? 16 : 0,
    attackCooldown: 0,
    state: 'roaming',
    thought: generateWalkerThought(state, role, homeBuildingId),
    ...extra,
  };
  state.walkers.push(walker);
  return walker;
}

function findNextRoadStepBfs(
  state: GameState,
  startX: number,
  startZ: number,
  goalCheck: (gx: number, gz: number) => boolean,
  maxSteps: number,
  byId: Map<string, BuildingEntity>,
  respectRoadblocks = false,
): { x: number; z: number } | null {
  const n = state.gridSize;
  const startIdx = tileIndex(startX, startZ, n);
  const visited = new Set<number>([startIdx]);
  const parent = new Map<number, number>();
  const dist = new Map<number, number>([[startIdx, 0]]);
  const queue: number[] = [startIdx];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let head = 0;
  let goalIdx = -1;
  while (head < queue.length) {
    const curIdx = queue[head++];
    const d = dist.get(curIdx) ?? 0;
    const cx = curIdx % n;
    const cz = (curIdx - cx) / n;
    if (d > 0 && goalCheck(cx, cz)) {
      goalIdx = curIdx;
      break;
    }
    if (d >= maxSteps) continue;
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nIdx = tileIndex(nx, nz, n);
      if (visited.has(nIdx)) continue;
      const bid = state.tiles[nIdx].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb || !isWalkableRoadType(nb.type)) continue;
      if (respectRoadblocks && isBlockingRoadblock(nb)) continue;
      visited.add(nIdx);
      parent.set(nIdx, curIdx);
      dist.set(nIdx, d + 1);
      queue.push(nIdx);
    }
  }

  if (goalIdx === -1) return null;
  let stepIdx = goalIdx;
  while (parent.has(stepIdx) && parent.get(stepIdx) !== startIdx) {
    stepIdx = parent.get(stepIdx)!;
  }
  const sx = stepIdx % n;
  const sz = (stepIdx - sx) / n;
  return { x: sx, z: sz };
}

function findReachableOpenHouse(
  state: GameState,
  startX: number,
  startZ: number,
  byId: Map<string, BuildingEntity>,
): { target: BuildingEntity | null; hasVacant: boolean; openSlots: number } {
  const n = state.gridSize;
  const maxSteps = n * 3;
  const visited = new Set<number>();
  const queue: { x: number; z: number; d: number }[] = [];
  if (inBounds(startX, startZ, n)) {
    visited.add(tileIndex(startX, startZ, n));
    queue.push({ x: startX, z: startZ, d: 0 });
  }
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const seenHouses = new Set<string>();
  let firstVacant: BuildingEntity | null = null;
  let firstOpen: BuildingEntity | null = null;
  let openSlots = 0;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    // Scan Chebyshev distance <= 2 for vacant lots or open houses
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const hx = cur.x + dx;
        const hz = cur.z + dz;
        if (!inBounds(hx, hz, n)) continue;
        const bid = state.tiles[tileIndex(hx, hz, n)].buildingId;
        if (!bid || seenHouses.has(bid)) continue;
        const hb = byId.get(bid);
        if (!hb || hb.type !== 'house') continue;
        seenHouses.add(bid);
        if (hb.houseTier === 0) {
          if (!firstVacant) firstVacant = hb;
          openSlots += 4;
        } else if (hb.happiness >= 48 && (hb.plagueSeverity ?? 0) < 20) {
          const cap = getHouseMaxResidents(hb);
          const room = cap - hb.residents;
          if (room > 0) {
            if (!firstOpen) firstOpen = hb;
            openSlots += room;
          }
        }
      }
    }
    if (cur.d >= maxSteps) continue;
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nIdx = tileIndex(nx, nz, n);
      if (visited.has(nIdx)) continue;
      const bid = state.tiles[nIdx].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb || !isWalkableRoadType(nb.type)) continue;
      visited.add(nIdx);
      queue.push({ x: nx, z: nz, d: cur.d + 1 });
    }
  }
  return { target: firstVacant ?? firstOpen, hasVacant: firstVacant !== null, openSlots };
}

function findNearestRoadForHouse(state: GameState, b: BuildingEntity, maxRadius = 2): { x: number; z: number } | null {
  const direct = getAdjacentRoadsForBuilding(state, b, false);
  if (direct.length > 0) return direct[0];
  const sz = b.size ?? 1;
  const cx = b.x + (sz - 1) * 0.5;
  const cz = b.z + (sz - 1) * 0.5;
  const byId = new Map<string, BuildingEntity>();
  for (const item of state.buildings) byId.set(item.id, item);
  let best: { x: number; z: number } | null = null;
  let bestDist = Infinity;
  for (let gz = b.z - maxRadius; gz <= b.z + sz - 1 + maxRadius; gz++) {
    for (let gx = b.x - maxRadius; gx <= b.x + sz - 1 + maxRadius; gx++) {
      if (!inBounds(gx, gz, state.gridSize)) continue;
      const bid = state.tiles[tileIndex(gx, gz, state.gridSize)].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb || !isWalkableRoadType(nb.type)) continue;
      const d = Math.hypot(gx - cx, gz - cz);
      if (d < bestDist) {
        bestDist = d;
        best = { x: gx, z: gz };
      }
    }
  }
  return best;
}

export const EMIGRANT_VACANT_LOT_ROAD_STEPS = 18;
export const EMIGRANT_VACANT_LOT_OVERLAND_RADIUS = 8;

function findNearbyVacantLotForEmigrant(
  state: GameState,
  gx: number,
  gz: number,
  byId: Map<string, BuildingEntity>,
  useRoads: boolean,
): BuildingEntity | null {
  const maxManhattan = useRoads
    ? EMIGRANT_VACANT_LOT_ROAD_STEPS + 2
    : EMIGRANT_VACANT_LOT_OVERLAND_RADIUS + 2;
  const candidateLots: BuildingEntity[] = [];
  for (const b of state.buildings) {
    if (b.type !== 'house' || b.houseTier !== 0 || b.onFire) continue;
    if (Math.abs(b.x - gx) + Math.abs(b.z - gz) <= maxManhattan) {
      candidateLots.push(b);
    }
  }
  if (candidateLots.length === 0) return null;

  // Immediate check: vacant lot already within settling range (2 tiles)
  let immediateBest: BuildingEntity | null = null;
  let immediateDist = Infinity;
  for (const lot of candidateLots) {
    if (Math.max(Math.abs(lot.x - gx), Math.abs(lot.z - gz)) <= 2) {
      const d = Math.hypot(lot.x - gx, lot.z - gz);
      if (d < immediateDist) {
        immediateDist = d;
        immediateBest = lot;
      }
    }
  }
  if (immediateBest) return immediateBest;

  const n = state.gridSize;
  if (useRoads) {
    const lotByTile = new Map<number, BuildingEntity>();
    for (const lot of candidateLots) {
      lotByTile.set(tileIndex(lot.x, lot.z, n), lot);
    }
    const findLotNearRoadTile = (rx: number, rz: number): BuildingEntity | null => {
      let closest: BuildingEntity | null = null;
      let closestDistSq = Infinity;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const lx = rx + dx;
          const lz = rz + dz;
          if (!inBounds(lx, lz, n)) continue;
          const lot = lotByTile.get(tileIndex(lx, lz, n));
          if (!lot) continue;
          const dSq = dx * dx + dz * dz;
          if (dSq < closestDistSq) {
            closestDistSq = dSq;
            closest = lot;
          }
        }
      }
      return closest;
    };

    const startIdx = tileIndex(gx, gz, n);
    const visited = new Uint8Array(n * n);
    visited[startIdx] = 1;
    const queue: { x: number; z: number; dist: number }[] = [{ x: gx, z: gz, dist: 0 }];
    let head = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur.dist > 0) {
        const found = findLotNearRoadTile(cur.x, cur.z);
        if (found) return found;
      }
      if (cur.dist >= EMIGRANT_VACANT_LOT_ROAD_STEPS) continue;
      for (const [dx, dz] of dirs) {
        const nx = cur.x + dx;
        const nz = cur.z + dz;
        if (!inBounds(nx, nz, n)) continue;
        const idx = tileIndex(nx, nz, n);
        if (visited[idx]) continue;
        const bid = state.tiles[idx].buildingId;
        if (!bid) continue;
        const nb = byId.get(bid);
        if (!nb || !isWalkableRoadType(nb.type)) continue;
        visited[idx] = 1;
        queue.push({ x: nx, z: nz, dist: cur.dist + 1 });
      }
    }
    return null;
  }

  // Off-road overland search within EMIGRANT_VACANT_LOT_OVERLAND_RADIUS
  let bestOverland: BuildingEntity | null = null;
  let bestOverlandDist = Infinity;
  for (const lot of candidateLots) {
    const d = Math.hypot(lot.x - gx, lot.z - gz);
    if (d <= EMIGRANT_VACANT_LOT_OVERLAND_RADIUS && d < bestOverlandDist) {
      bestOverlandDist = d;
      bestOverland = lot;
    }
  }
  return bestOverland;
}

function chooseOverlandStepToward(
  state: GameState,
  w: WalkerEntity,
  gx: number,
  gz: number,
  goalX: number,
  goalZ: number,
  byId: Map<string, BuildingEntity>,
): { x: number; z: number } | null {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let bestStep: { x: number; z: number } | null = null;
  let bestScore = Infinity;
  for (const [dx, dz] of dirs) {
    const nx = gx + dx;
    const nz = gz + dz;
    if (!inBounds(nx, nz, state.gridSize)) continue;
    const t = state.tiles[tileIndex(nx, nz, state.gridSize)];
    const nb = t.buildingId ? byId.get(t.buildingId) : undefined;
    const isRoad = Boolean(nb && isWalkableRoadType(nb.type));
    const blockedTerrain =
      !isRoad && (t.terrain === 'water' || t.terrain === 'rock' || t.terrain === 'cliff' || t.terrain === 'glacier');
    const backtrackPenalty = nx === w.prevX && nz === w.prevZ ? 1.5 : 0;
    const terrainPenalty = blockedTerrain ? 12 : 0;
    const roadBonus = isRoad ? -0.35 : 0;
    const score = Math.hypot(nx - goalX, nz - goalZ) + backtrackPenalty + terrainPenalty + roadBonus;
    if (score < bestScore) {
      bestScore = score;
      bestStep = { x: nx, z: nz };
    }
  }
  return bestStep;
}

function spawnEmigrantsFromBuilding(state: GameState, b: BuildingEntity, count: number, maxActive = 16): void {
  if (count <= 0) return;
  const activeEmigrants = state.walkers.filter((w) => w.role === 'emigrant' && !w.koTimer).length;
  if (activeEmigrants >= maxActive) return;
  const road = findNearestRoadForHouse(state, b, 2);
  const spawnPos = road ?? { x: b.x, z: b.z };
  const xp = state.exitPoint ?? { x: state.gridSize - 1, z: Math.round(state.gridSize * 0.48) };
  const byId = new Map<string, BuildingEntity>();
  for (const bld of state.buildings) byId.set(bld.id, bld);
  const nearbyLot = findNearbyVacantLotForEmigrant(state, spawnPos.x, spawnPos.z, byId, Boolean(road));
  spawnWalker(state, 'emigrant', spawnPos.x, spawnPos.z, null, {
    speed: 2.6,
    partySize: count,
    destBuildingId: nearbyLot?.id,
    destX: nearbyLot ? nearbyLot.x : xp.x,
    destZ: nearbyLot ? nearbyLot.z : xp.z,
    stepsRemaining: state.gridSize * 3 + 24,
    thought: nearbyLot
      ? 'Our home is gone, but a vacant lot stands nearby—let us resettle!'
      : undefined,
  });
}

export function chooseNextRoadTile(state: GameState, w: WalkerEntity): { x: number; z: number } | null {
  const gx = Math.round(w.x);
  const gz = Math.round(w.z);
  const respectBlocks = !w.feederType && ROADBLOCK_FILTERED_ROLES.includes(w.role);
  const adj = getAdjacentRoads(state, gx, gz, respectBlocks);

  // Emigrants first seek nearby vacant residential lots to resettle; if none are nearby,
  // they follow connected roads via BFS toward exitPoint (or walk overland if off-road).
  if (w.role === 'emigrant') {
    const xp = state.exitPoint ?? { x: state.gridSize - 1, z: Math.round(state.gridSize * 0.48) };
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);

    // 1. Check current target lot or search for a nearby vacant lot
    let destLot = w.destBuildingId ? byId.get(w.destBuildingId) : undefined;
    if (!destLot || destLot.type !== 'house' || destLot.houseTier !== 0 || destLot.onFire) {
      destLot = findNearbyVacantLotForEmigrant(state, gx, gz, byId, adj.length > 0) ?? undefined;
      if (destLot) {
        w.destBuildingId = destLot.id;
        w.destX = destLot.x;
        w.destZ = destLot.z;
        w.thought = 'A vacant plot stands nearby—we can rebuild our home here!';
      } else {
        w.destBuildingId = undefined;
        w.destX = xp.x;
        w.destZ = xp.z;
      }
    }

    if (destLot) {
      if (Math.max(Math.abs(gx - destLot.x), Math.abs(gz - destLot.z)) <= 2) {
        return { x: gx, z: gz };
      }
      if (adj.length > 0) {
        const lotStep = findNextRoadStepBfs(
          state,
          gx,
          gz,
          (rx, rz) => Math.max(Math.abs(rx - destLot!.x), Math.abs(rz - destLot!.z)) <= 2,
          EMIGRANT_VACANT_LOT_ROAD_STEPS + 6,
          byId,
        );
        if (lotStep) return lotStep;
      }
      const overlandLotStep = chooseOverlandStepToward(state, w, gx, gz, destLot.x, destLot.z, byId);
      if (overlandLotStep) return overlandLotStep;
    }

    // 2. Otherwise depart toward exitPoint
    if (Math.hypot(gx - xp.x, gz - xp.z) <= 2.2) return null;
    if (adj.length > 0) {
      const roadStep = findNextRoadStepBfs(
        state,
        gx,
        gz,
        (rx, rz) => Math.max(Math.abs(rx - xp.x), Math.abs(rz - xp.z)) <= 2,
        state.gridSize * 3,
        byId,
      );
      if (roadStep) return roadStep;
    }
    return chooseOverlandStepToward(state, w, gx, gz, xp.x, xp.z, byId);
  }

  if (adj.length === 0) return null;
  const nonBacktrack = adj.filter((r) => !(r.x === w.prevX && r.z === w.prevZ));
  const pool = nonBacktrack.length > 0 ? nonBacktrack : adj;

  // Roadblock-respecting BFS steering for Labor Seekers toward occupied housing
  if (w.role === 'labor_seeker') {
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);
    const n = state.gridSize;
    const hasOccupiedHouseNearRoad = (rx: number, rz: number): boolean => {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const hx = rx + dx;
          const hz = rz + dz;
          if (!inBounds(hx, hz, n)) continue;
          const bid = state.tiles[tileIndex(hx, hz, n)].buildingId;
          if (!bid) continue;
          const hb = byId.get(bid);
          if (hb && hb.type === 'house' && hb.houseTier >= 1 && hb.houseTier < PATRICIAN_MIN_TIER && hb.residents > 0) {
            return true;
          }
        }
      }
      return false;
    };
    const step = findNextRoadStepBfs(
      state,
      gx,
      gz,
      hasOccupiedHouseNearRoad,
      Math.max(1, w.stepsRemaining),
      byId,
      true,
    );
    if (step) return step;
  }

  // True road-graph BFS steering for entertainment school-to-venue feeder walkers (ignores roadblocks)
  if (w.feederType) {
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);
    const destVenue = w.destBuildingId ? byId.get(w.destBuildingId) : undefined;
    if (!destVenue || destVenue.onFire || !ENTERTAINMENT_VENUE_TYPES.has(destVenue.type)) {
      return null;
    }
    if (isRoadTileAdjacentToBuilding(gx, gz, destVenue)) {
      return { x: gx, z: gz };
    }
    return findNextRoadStepBfs(
      state,
      gx,
      gz,
      (rx, rz) => isRoadTileAdjacentToBuilding(rx, rz, destVenue),
      MAX_LOGISTICS_WALK_STEPS + 16,
      byId,
    );
  }

  // True road-graph BFS steering for Immigrants (ignores roadblocks)
  if (w.role === 'immigrant') {
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);
    const maxSteps = state.gridSize * 3;
    const isNear = (rx: number, rz: number, hx: number, hz: number, sz = 1) =>
      Math.max(0, hx - rx, rx - (hx + sz - 1)) <= 2 &&
      Math.max(0, hz - rz, rz - (hz + sz - 1)) <= 2;

    {
      let destHouse = w.destBuildingId ? byId.get(w.destBuildingId) : undefined;
      const destStillOpen =
        destHouse &&
        destHouse.type === 'house' &&
        (destHouse.houseTier === 0 || (destHouse.happiness >= 45 && destHouse.residents < getHouseMaxResidents(destHouse)));
      if (!destStillOpen) {
        const nextOpen = findReachableOpenHouse(state, gx, gz, byId);
        destHouse = nextOpen.target ?? undefined;
        if (destHouse) {
          w.destBuildingId = destHouse.id;
          w.destX = destHouse.x;
          w.destZ = destHouse.z;
        }
      }
      if (destHouse) {
        const sz = destHouse.size ?? 1;
        const hx = destHouse.x;
        const hz = destHouse.z;
        const step = findNextRoadStepBfs(
          state,
          gx,
          gz,
          (rx, rz) => isNear(rx, rz, hx, hz, sz),
          maxSteps,
          byId,
        );
        if (step) return step;
      } else if (w.destX !== undefined && w.destZ !== undefined) {
        const tx = w.destX;
        const tz = w.destZ;
        const step = findNextRoadStepBfs(
          state,
          gx,
          gz,
          (rx, rz) => Math.max(Math.abs(rx - tx), Math.abs(rz - tz)) <= 2,
          maxSteps,
          byId,
        );
        if (step) return step;
      }
      // If no open houses remain, steer toward the exit highway to depart cleanly
      const xp = state.exitPoint ?? { x: state.gridSize - 1, z: Math.round(state.gridSize * 0.48) };
      const exitStep = findNextRoadStepBfs(
        state,
        gx,
        gz,
        (rx, rz) => Math.max(Math.abs(rx - xp.x), Math.abs(rz - xp.z)) <= 2,
        maxSteps,
        byId,
      );
      if (exitStep) return exitStep;
    }
  }

  // True road-graph BFS steering for Cart Pushers and Market Buyers (ignores roadblocks, matches Caesar III logistics)
  if ((w.role === 'cart_pusher' || w.role === 'market_buyer') && w.destX !== undefined && w.destZ !== undefined) {
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);
    const destB = w.destBuildingId ? byId.get(w.destBuildingId) : undefined;
    if (destB && !destB.onFire) {
      if (isRoadTileAdjacentToBuilding(gx, gz, destB)) {
        return { x: gx, z: gz };
      }
      const step = findNextRoadStepBfs(
        state,
        gx,
        gz,
        (rx, rz) => isRoadTileAdjacentToBuilding(rx, rz, destB),
        MAX_LOGISTICS_WALK_STEPS + 20,
        byId,
        false,
      );
      return step;
    }
    let best = pool[0];
    let bestDist = Math.abs(best.x - w.destX) + Math.abs(best.z - w.destZ);
    for (let i = 1; i < pool.length; i++) {
      const d = Math.abs(pool[i].x - w.destX) + Math.abs(pool[i].z - w.destZ);
      if (d < bestDist) {
        best = pool[i];
        bestDist = d;
      }
    }
    return best;
  }

  // Smart road-BFS steering for Market Traders: route straight toward the hungriest/most under-supplied
  // houses within patrol range using actual Market stall inventory, ignoring arbitrary preferredTurn bias
  // and spreading out away from sibling traders on wide plazas!
  if (w.role === 'market_trader') {
    const byId = new Map<string, BuildingEntity>();
    for (const b of state.buildings) byId.set(b.id, b);
    const homeB = w.homeBuildingId ? byId.get(w.homeBuildingId) : undefined;
    if (homeB && !homeB.onFire && homeB.localInventory) {
      const mInv = homeB.localInventory;
      const step = findBestMarketTraderStep(state, w, gx, gz, homeB, mInv, byId);
      if (step) return step;
    }
  }

  // Smart roaming exploration for service walkers: anti-loop memory + bounded intersection lookahead
  if (pool.length === 1) return pool[0];

  const n = state.gridSize;
  const visited = new Set<number>(w.visitedTiles ?? []);
  const unvisited = pool.filter((r) => !visited.has(tileIndex(r.x, r.z, n)));
  if (unvisited.length === 1) return unvisited[0];

  const candidates = unvisited.length > 0 ? unvisited : pool;
  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);
  const homeB = w.homeBuildingId ? byId.get(w.homeBuildingId) : undefined;

  type NeedKey =
    | keyof NonNullable<TileData['serviceTimers']>
    | 'fire_crime'
    | 'collapse'
    | 'tax'
    | null;
  let needKey: NeedKey = null;
  if (w.role === 'market_trader') needKey = 'market';
  else if (w.role === 'priest') needKey = 'religion';
  else if (w.role === 'bath_attendant') needKey = 'bath';
  else if (w.role === 'schoolchild') needKey = 'school';
  else if (w.role === 'scholar') needKey = 'education';
  else if (w.role === 'doctor') {
    needKey =
      homeB?.type === 'barber' ? 'barber' : homeB?.type === 'hospital' ? 'hospital' : 'health';
  } else if (w.role === 'festival_dancer') needKey = 'entertainment';
  else if (w.role === 'actor' || w.role === 'gladiator' || w.role === 'lion_tamer') {
    needKey =
      homeB && GRAND_ENTERTAINMENT_VENUE_TYPES.has(homeB.type)
        ? 'grandEntertainment'
        : 'entertainment';
  } else if (w.role === 'prefect') needKey = 'fire_crime';
  else if (w.role === 'engineer') needKey = 'collapse';
  else if (w.role === 'tax_collector') needKey = 'tax';

  const curIdx = tileIndex(gx, gz, n);
  const prevDx = gx - w.prevX;
  const prevDz = gz - w.prevZ;
  const hasHeading = Math.abs(prevDx) + Math.abs(prevDz) === 1;
  const patrolSeed = w.patrolSeed ?? 0;
  const turnOffset = Math.abs(gx * 7 + gz * 13);
  const preferredTurn = (patrolSeed + turnOffset) % 3; // 0 = left, 1 = straight, 2 = right
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const probeBranch = (start: { x: number; z: number }): { unexploredRoads: number; branchNeed: number } => {
    const startIdx = tileIndex(start.x, start.z, n);
    const seenRoads = new Set<number>([curIdx, startIdx]);
    const seenBuildings = new Set<string>();
    const queue: { x: number; z: number; d: number }[] = [{ x: start.x, z: start.z, d: 1 }];
    let head = 0;
    let unexploredRoads = visited.has(startIdx) ? 0 : 1;
    let branchNeed = 0;
    let sawActiveFire = false;

    while (head < queue.length && head < 10) {
      const node = queue[head++];
      if (needKey) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            const hx = node.x + dx;
            const hz = node.z + dz;
            if (!inBounds(hx, hz, n)) continue;
            const bid = state.tiles[tileIndex(hx, hz, n)].buildingId;
            if (!bid || seenBuildings.has(bid)) continue;
            const hb = byId.get(bid);
            if (!hb) continue;
            seenBuildings.add(bid);

            if (needKey === 'fire_crime') {
              if (hb.onFire) {
                sawActiveFire = true;
                branchNeed += 45 / (1 + node.d * 0.2);
              } else if (hb.fireRisk + hb.crimeRisk > 45) {
                branchNeed += Math.min(10, (hb.fireRisk + hb.crimeRisk - 45) * 0.16) / (1 + node.d * 0.35);
              }
            } else if (needKey === 'collapse') {
              if (hb.collapseRisk > 40) {
                branchNeed += Math.min(10, (hb.collapseRisk - 40) * 0.18) / (1 + node.d * 0.35);
              }
            } else if (needKey === 'tax') {
              if (hb.type === 'house' && hb.houseTier >= 1) {
                branchNeed += (hb.taxPaidLastCycle <= 0 ? 3.5 : 0.5) / (1 + node.d * 0.35);
              }
            } else if (hb.type === 'house' && hb.houseTier >= 1) {
              const sz = hb.size ?? 1;
              let maxTimer = 0;
              for (let tz = 0; tz < sz; tz++) {
                for (let tx = 0; tx < sz; tx++) {
                  if (!inBounds(hb.x + tx, hb.z + tz, n)) continue;
                  const ft = state.tiles[tileIndex(hb.x + tx, hb.z + tz, n)];
                  const val = ft.serviceTimers?.[needKey] ?? 0;
                  if (val > maxTimer) maxTimer = val;
                }
              }
              if (maxTimer <= 0) {
                branchNeed += 4.5 / (1 + node.d * 0.35);
              } else if (maxTimer < 50) {
                branchNeed += (((50 - maxTimer) / 50) * 2.0) / (1 + node.d * 0.35);
              }
              // For Market Traders, also steer toward houses eligible for actual delivery from the Market's inventory
              if (needKey === 'market' && homeB?.localInventory) {
                if (getHouseMarketNeedScore(state, hb, homeB.localInventory) > 0) {
                  branchNeed += 3.5 / (1 + node.d * 0.35);
                }
              }
            }
          }
        }
        const maxNeed = sawActiveFire ? 60 : needKey === 'fire_crime' || needKey === 'collapse' ? 10 : 12;
        if (branchNeed > maxNeed) branchNeed = maxNeed;
      }

      if (node.d >= 4) continue;
      for (const [dx, dz] of dirs) {
        const nx = node.x + dx;
        const nz = node.z + dz;
        if (!inBounds(nx, nz, n)) continue;
        const nIdx = tileIndex(nx, nz, n);
        if (seenRoads.has(nIdx) || visited.has(nIdx)) continue;
        const bid = state.tiles[nIdx].buildingId;
        if (!bid) continue;
        const nb = byId.get(bid);
        if (!nb || !isWalkableRoadType(nb.type)) continue;
        if (respectBlocks && isBlockingRoadblock(nb)) continue;
        seenRoads.add(nIdx);
        unexploredRoads++;
        queue.push({ x: nx, z: nz, d: node.d + 1 });
      }
    }
    return { unexploredRoads, branchNeed };
  };

  let bestCand = candidates[0];
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const probe = probeBranch(cand);
    let score = probe.branchNeed + Math.min(probe.unexploredRoads, 6) * 0.65;

    const candDx = cand.x - gx;
    const candDz = cand.z - gz;
    if (hasHeading) {
      if (candDx === prevDx && candDz === prevDz) {
        score += 2.5;
        if (preferredTurn === 1) score += 6.5;
      } else if (candDx === prevDz && candDz === -prevDx) {
        if (preferredTurn === 0) score += 6.5;
      } else if (candDx === -prevDz && candDz === prevDx) {
        if (preferredTurn === 2) score += 6.5;
      }
    } else if (candidates.length > 1) {
      if (i === (patrolSeed % candidates.length)) score += 6.5;
    }

    // Non-repeating deterministic tiebreaker
    let h = Math.imul(patrolSeed + 1, 0x9e3779b1);
    h = Math.imul(h ^ (cand.x + 17), 0x85ebca6b);
    h = Math.imul(h ^ (cand.z + 31), 0xc2b2ae35);
    h = Math.imul(h ^ (w.stepsRemaining + 7), 0x27d4eb2f);
    score += ((h >>> 0) % 1000) * 0.0005;

    if (visited.has(tileIndex(cand.x, cand.z, n))) {
      score -= 100;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCand = cand;
    }
  }
  return bestCand;
}

function getMarketHouseFoodDeliveryParams(
  b: BuildingEntity,
  fRes: ResourceId,
  avail: number,
  totalMarketFood: number,
) {
  const popScale = getHouseDemandScale(b.residents);
  const baseFoodGain = fRes === 'bread' || fRes === 'meat' ? 75 : 60;
  const foodGain = Math.max(15, Math.round(baseFoodGain / popScale));
  const foodRefillAt = Math.min(72, Math.max(45, 100 - Math.round(foodGain * 0.75)));
  const currDef = HOUSING_TIERS[b.houseTier - 1];
  const nextDef = HOUSING_TIERS[b.houseTier];
  const wantedFoodTypes = Math.max(currDef?.minFoodTypes ?? 1, nextDef?.minFoodTypes ?? 1);
  const needsVarietyNow =
    totalMarketFood >= 6 &&
    avail > 3 &&
    !b.foodTypes.includes(fRes) &&
    b.foodTypes.length < wantedFoodTypes &&
    b.foodStock < 90;
  const needsBonusVariety = !b.foodTypes.includes(fRes) && avail > 5 && b.foodStock < 85;
  const effectiveFoodRefillAt =
    totalMarketFood < 6 || avail <= 3
      ? Math.min(25, foodRefillAt)
      : totalMarketFood < 10 || avail <= 5
        ? Math.min(45, foodRefillAt)
        : foodRefillAt;
  const canDeliver =
    avail >= 1 && (b.foodStock <= effectiveFoodRefillAt || needsVarietyNow || needsBonusVariety);
  return {
    foodGain,
    foodRefillAt,
    effectiveFoodRefillAt,
    wantedFoodTypes,
    needsVarietyNow,
    needsBonusVariety,
    canDeliver,
  };
}

function getMarketHouseGoodDeliveryParams(b: BuildingEntity, avail: number) {
  const popScale = getHouseDemandScale(b.residents);
  const goodGain = Math.max(15, Math.round(60 / popScale));
  const goodRefillAt = Math.min(72, Math.max(45, 100 - Math.round(goodGain * 0.75)));
  const threshold =
    avail <= 4
      ? Math.min(15, goodRefillAt)
      : avail <= 8
        ? Math.min(38, goodRefillAt)
        : goodRefillAt;
  return { goodGain, goodRefillAt, threshold };
}

function getHouseMarketNeedScore(
  state: GameState,
  hb: BuildingEntity,
  mInv: Partial<Record<ResourceId, number>>,
): number {
  if (hb.type !== 'house' || hb.houseTier < 1 || hb.onFire) return 0;
  const n = state.gridSize;
  const totalMarketFood = FOOD_RESOURCES.reduce((sum, f) => sum + (mInv[f] ?? 0), 0);
  let score = 0;

  if (totalMarketFood >= 1) {
    let canDeliverFoodRefill = false;
    let canDeliverVariety = false;
    let canDeliverBonusVariety = false;
    for (const fRes of FOOD_RESOURCES) {
      const avail = mInv[fRes] ?? 0;
      if (avail < 1) continue;
      const fp = getMarketHouseFoodDeliveryParams(hb, fRes, avail, totalMarketFood);
      if (hb.foodStock <= fp.effectiveFoodRefillAt) canDeliverFoodRefill = true;
      if (fp.needsVarietyNow) canDeliverVariety = true;
      if (fp.needsBonusVariety) canDeliverBonusVariety = true;
    }
    if (canDeliverFoodRefill) {
      if (hb.foodStock < 20) score += 60 + (20 - hb.foodStock);
      else if (hb.foodStock < 48) score += 24 + (48 - hb.foodStock) * 0.5;
      else score += 4;
    }
    if (canDeliverVariety) score += 22;
    else if (canDeliverBonusVariety) score += 8;
  }

  const scoreGood = (tierReq: number, stock: number, res: ResourceId) => {
    const avail = mInv[res] ?? 0;
    if (hb.houseTier < tierReq || avail < 1) return;
    const { threshold } = getMarketHouseGoodDeliveryParams(hb, avail);
    if (stock > threshold) return;
    if (stock < 15) score += 48 + (15 - stock);
    else if (stock < 35) score += 22 + (35 - stock) * 0.4;
    else score += 3;
  };
  scoreGood(4, hb.potteryStock, 'pottery');
  scoreGood(7, hb.furnitureStock ?? 0, 'furniture');
  scoreGood(8, hb.oilStock, 'olive_oil');
  scoreGood(9, hb.wineStock, 'wine');

  // Coverage timer boost (only if trader still carries stock to grant coverage)
  if (MARKET_ALL_RESOURCES.some((r) => (mInv[r] ?? 0) >= 1)) {
    const sz = hb.size ?? 1;
    let maxTimer = 0;
    for (let tz = 0; tz < sz; tz++) {
      for (let tx = 0; tx < sz; tx++) {
        if (!inBounds(hb.x + tx, hb.z + tz, n)) continue;
        const val = state.tiles[tileIndex(hb.x + tx, hb.z + tz, n)].serviceTimers?.market ?? 0;
        if (val > maxTimer) maxTimer = val;
      }
    }
    if (maxTimer <= 0) score += 16;
    else if (maxTimer < 45) score += 8;
  }

  return score;
}

function findBestMarketTraderStep(
  state: GameState,
  w: WalkerEntity,
  gx: number,
  gz: number,
  homeB: BuildingEntity,
  mInv: Partial<Record<ResourceId, number>>,
  byId: Map<string, BuildingEntity>,
): { x: number; z: number } | null {
  const n = state.gridSize;
  const maxSteps = Math.min(28, Math.max(8, w.stepsRemaining));
  const siblingTraders = state.walkers.filter(
    (ow) =>
      ow.id !== w.id &&
      ow.role === 'market_trader' &&
      ow.homeBuildingId === homeB.id &&
      !ow.koTimer,
  );
  const alreadyInRangeIds = new Set<string>();
  if (w.id !== '__spawn__') {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const hx = gx + dx;
        const hz = gz + dz;
        if (!inBounds(hx, hz, n)) continue;
        const bid = state.tiles[tileIndex(hx, hz, n)].buildingId;
        if (bid) alreadyInRangeIds.add(bid);
      }
    }
  }
  const visited = new Set<number>(w.visitedTiles ?? []);
  const startIdx = tileIndex(gx, gz, n);
  const seenRoads = new Set<number>([startIdx]);
  const bestNeedByBuilding = new Map<string, number>();
  const queue: { x: number; z: number; d: number; firstStep: { x: number; z: number } | null }[] = [
    { x: gx, z: gz, d: 0, firstStep: null },
  ];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let bestStep: { x: number; z: number } | null = null;
  let bestWeight = 0;
  let head = 0;
  const MAX_NODES = 160;

  while (head < queue.length && head < MAX_NODES) {
    const node = queue[head++];
    if (node.d >= 1 && node.firstStep && !visited.has(tileIndex(node.x, node.z, n))) {
      const stepMult = node.firstStep.x === w.prevX && node.firstStep.z === w.prevZ ? 0.92 : 1.0;
      let tileBestWeight = 0;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const hx = node.x + dx;
          const hz = node.z + dz;
          if (!inBounds(hx, hz, n)) continue;
          const bid = state.tiles[tileIndex(hx, hz, n)].buildingId;
          if (!bid || alreadyInRangeIds.has(bid)) continue;
          const hb = byId.get(bid);
          if (!hb || hb.type !== 'house' || hb.houseTier < 1) continue;
          let need = getHouseMarketNeedScore(state, hb, mInv);
          if (need <= 0) continue;
          // Spread sibling traders across opposite sides of wide plazas/blocks
          const hSz = hb.size ?? 1;
          const hcx = hb.x + (hSz - 1) * 0.5;
          const hcz = hb.z + (hSz - 1) * 0.5;
          for (const st of siblingTraders) {
            if (Math.hypot(st.x - hcx, st.z - hcz) <= 4.5) {
              need *= 0.25;
              break;
            }
          }
          const wScore = (need * stepMult) / (1 + node.d * 0.10);
          const prevBest = bestNeedByBuilding.get(bid) ?? 0;
          if (wScore > prevBest) {
            bestNeedByBuilding.set(bid, wScore);
            if (wScore > tileBestWeight) tileBestWeight = wScore;
          }
        }
      }
      if (tileBestWeight > bestWeight) {
        bestWeight = tileBestWeight;
        bestStep = node.firstStep;
      }
    }

    if (node.d >= maxSteps) continue;
    for (const [dx, dz] of dirs) {
      const nx = node.x + dx;
      const nz = node.z + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nIdx = tileIndex(nx, nz, n);
      if (seenRoads.has(nIdx)) continue;
      const bid = state.tiles[nIdx].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb || !isWalkableRoadType(nb.type) || isBlockingRoadblock(nb)) continue;
      seenRoads.add(nIdx);
      queue.push({
        x: nx,
        z: nz,
        d: node.d + 1,
        firstStep: node.firstStep ?? { x: nx, z: nz },
      });
    }
  }
  return bestStep;
}

function refreshTileServiceTimer(
  state: GameState,
  gx: number,
  gz: number,
  service: keyof NonNullable<TileData['serviceTimers']>,
  durationSec: number,
): void {
  const n = state.gridSize;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const tx = gx + dx;
      const tz = gz + dz;
      if (!inBounds(tx, tz, n)) continue;
      const t = state.tiles[tileIndex(tx, tz, n)];
      t.serviceTimers ??= {};
      t.serviceTimers[service] = Math.max(t.serviceTimers[service] ?? 0, durationSec);
      if (service === 'market') t.marketCoverage = true;
      else if (service === 'religion') t.religionCoverage = true;
      else if (service === 'health') t.healthCoverage = true;
      else if (service === 'barber') t.barberCoverage = true;
      else if (service === 'hospital') t.hospitalCoverage = true;
      else if (service === 'bath') t.bathCoverage = true;
      else if (service === 'school') t.schoolCoverage = true;
      else if (service === 'education') t.educationCoverage = true;
      else if (service === 'entertainment') t.entertainmentCoverage = true;
      else if (service === 'grandEntertainment') {
        t.entertainmentCoverage = true;
        t.grandEntertainmentCoverage = true;
      }
    }
  }
}

function completeWorkshopInputFetch(state: GameState, w: WalkerEntity): void {
  const res = w.carryingResource;
  if (!res || !w.destBuildingId || !w.homeBuildingId) return;
  const srcB = state.buildings.find((tb) => tb.id === w.destBuildingId && !tb.onFire);
  const homeB = state.buildings.find((hb) => hb.id === w.homeBuildingId && !hb.onFire);
  if (!srcB || !homeB) return;
  const avail = Math.floor(srcB.localInventory?.[res] ?? 0);
  const space = Math.max(0, 4 - homeB.inputBuffer);
  const pull = Math.min(3, avail, space);
  if (pull <= 0) return;
  if (srcB.localInventory) {
    srcB.localInventory[res] = Math.max(0, (srcB.localInventory[res] ?? 0) - pull);
  }
  state.stockpile[res] = Math.max(0, state.stockpile[res] - pull);
  homeB.inputBuffer += pull;
  w.destBuildingId = undefined;
}

function returnCargoToHome(state: GameState, w: WalkerEntity, res: ResourceId, amt: number): void {
  if (amt <= 0 || !w.homeBuildingId) return;
  const homeB = state.buildings.find((hb) => hb.id === w.homeBuildingId && !hb.onFire);
  if (!homeB) return;
  if (homeB.type === 'granary' || homeB.type === 'warehouse' || homeB.type === 'harbor') {
    homeB.localInventory ??= {};
    const cap = BUILDINGS[homeB.type].storageCapacity ?? 60;
    const room = Math.max(0, cap - getWarehouseTotalUnits(homeB));
    const put = Math.min(amt, room);
    if (put > 0) {
      homeB.localInventory[res] = (homeB.localInventory[res] ?? 0) + put;
      state.stockpile[res] = (state.stockpile[res] ?? 0) + put;
    }
  } else {
    homeB.outputBuffer = Math.min(10, homeB.outputBuffer + amt);
  }
}

function rescueMarketBuyerCargo(state: GameState, w: WalkerEntity): void {
  if (w.role !== 'market_buyer' || w.state !== 'returning' || !w.carryingBundle) return;
  for (const [resKey, qty] of Object.entries(w.carryingBundle) as [ResourceId, number][]) {
    if (qty > 0) {
      depositToStorage(state, resKey, qty);
    }
  }
  w.carryingBundle = undefined;
  w.carryingAmount = 0;
}

function completeCartOutputDelivery(state: GameState, w: WalkerEntity): void {
  if (w.cartTask === 'transfer_visual') {
    w.carryingAmount = 0;
    return;
  }
  const res = w.carryingResource;
  const amt = w.carryingAmount ?? 0;
  if (!res || amt <= 0) return;
  const destB = w.destBuildingId
    ? state.buildings.find((tb) => tb.id === w.destBuildingId && !tb.onFire)
    : null;
  const accepts =
    destB &&
    (destB.type === 'granary' || destB.type === 'warehouse' || destB.type === 'harbor') &&
    (destB.storageOrders?.[res] ?? 'accept') !== 'refuse' &&
    (destB.storageOrders?.[res] ?? 'accept') !== 'empty';
  if (destB && accepts) {
    destB.localInventory ??= {};
    const cap = BUILDINGS[destB.type].storageCapacity ?? 60;
    const room = Math.max(0, cap - getWarehouseTotalUnits(destB));
    const put = Math.min(amt, room);
    if (put > 0) {
      destB.localInventory[res] = (destB.localInventory[res] ?? 0) + put;
      state.stockpile[res] = (state.stockpile[res] ?? 0) + put;
    }
    const leftover = amt - put;
    if (leftover > 0) {
      returnCargoToHome(state, w, res, leftover);
    }
  } else {
    returnCargoToHome(state, w, res, amt);
  }
  w.carryingAmount = 0;
}

function applyWalkerRoadEffect(state: GameState, w: WalkerEntity): void {
  const gx = Math.round(w.x);
  const gz = Math.round(w.z);
  const freePortMult = hasEdict(state, 'free_port') ? 0.85 : 1.0;

  if (w.role === 'emigrant') {
    // Allow emigrants to settle into any nearby vacant residential lot (within 2 tiles)
    const nearbyLots = new Map<string, { b: BuildingEntity; distSq: number }>();
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const b = getBuildingAt(state, gx + dx, gz + dz);
        if (!b || b.type !== 'house' || b.houseTier !== 0 || b.onFire) continue;
        const dSq = dx * dx + dz * dz;
        const prev = nearbyLots.get(b.id);
        if (!prev || dSq < prev.distSq) {
          nearbyLots.set(b.id, { b, distSq: dSq });
        }
      }
    }
    if (nearbyLots.size > 0) {
      const ordered = Array.from(nearbyLots.values()).sort((a, c) => {
        if (a.b.id === w.destBuildingId) return -1;
        if (c.b.id === w.destBuildingId) return 1;
        return a.distSq - c.distSq;
      });
      let settledAny = false;
      for (const { b } of ordered) {
        const remaining = w.partySize ?? 4;
        if (remaining <= 0) break;
        b.houseTier = 1;
        const settled = Math.min(getHouseMaxResidents(b), remaining);
        b.residents = settled;
        b.happiness = 70;
        b.foodStock = 18;
        b.foodTypes = [];
        w.partySize = remaining - settled;
        settledAny = true;
        if (w.destBuildingId === b.id) {
          w.destBuildingId = undefined;
        }
        if (w.partySize <= 0) break;
      }
      if (settledAny) {
        for (const wb of state.buildings) {
          if (
            BUILDINGS[wb.type].workersRequired > 0 &&
            !ROAD_OPTIONAL_WORKPLACES.has(wb.type) &&
            !wb.hasLaborAccess
          ) {
            wb.laborSeekerCooldown = 0;
          }
        }
        allocateWorkforce(state);
        if ((w.partySize ?? 0) <= 0) {
          w.stepsRemaining = 0;
          return;
        }
      }
    }

    const xp = state.exitPoint ?? { x: state.gridSize - 1, z: Math.round(state.gridSize * 0.48) };
    if (!w.destBuildingId && Math.hypot(gx - xp.x, gz - xp.z) <= 2.2) {
      w.stepsRemaining = 0;
    }
    return;
  }

  // Complete point-to-point Cart Pusher delivery OR workshop raw-input fetch on physical arrival
  if (w.role === 'cart_pusher' && w.destX !== undefined && w.destZ !== undefined) {
    const destB = w.destBuildingId
      ? state.buildings.find((tb) => tb.id === w.destBuildingId && !tb.onFire)
      : null;
    const arrived = destB
      ? isRoadTileAdjacentToBuilding(gx, gz, destB)
      : Math.hypot(gx - w.destX, gz - w.destZ) <= 2.2;
    if (arrived) {
      if (w.cartTask === 'fetch_input' && w.carryingResource) {
        completeWorkshopInputFetch(state, w);
        w.stepsRemaining = 0;
        return;
      }
      if (w.cartTask === 'transfer_visual') {
        w.carryingAmount = 0;
        w.stepsRemaining = 0;
        return;
      }
      if (w.carryingResource && (w.carryingAmount ?? 0) > 0) {
        completeCartOutputDelivery(state, w);
      }
      w.stepsRemaining = 0;
      return;
    }
  }

  // Authentic Market Buyer round-trip: walk to target Granary/Warehouse, withdraw strictly from its stock,
  // carry provisions back along the road to homeMarket, and deposit only on physical return!
  if (w.role === 'market_buyer') {
    if (w.destX !== undefined && w.destZ !== undefined) {
      const destB = w.destBuildingId
        ? state.buildings.find((tb) => tb.id === w.destBuildingId && !tb.onFire)
        : null;
      const arrived = destB
        ? isRoadTileAdjacentToBuilding(gx, gz, destB)
        : Math.hypot(gx - w.destX, gz - w.destZ) <= 2.2;
      if (arrived) {
        const homeMarket = w.homeBuildingId
          ? state.buildings.find((mb) => mb.id === w.homeBuildingId && mb.type === 'market' && !mb.onFire)
          : null;
        if (w.state === 'returning') {
          if (homeMarket && w.carryingBundle) {
            const wasStocked = hasMarketStock(homeMarket);
            const hadFood = getMarketFoodTotal(homeMarket) >= 1;
            homeMarket.localInventory ??= {};
            for (const [resKey, qty] of Object.entries(w.carryingBundle) as [ResourceId, number][]) {
              if (qty > 0) {
                homeMarket.localInventory[resKey] = (homeMarket.localInventory[resKey] ?? 0) + qty;
              }
            }
            const nowStocked = hasMarketStock(homeMarket);
            const nowHasFood = getMarketFoodTotal(homeMarket) >= 1;
            if ((!wasStocked && nowStocked) || (!hadFood && nowHasFood)) {
              recomputeCityFields(state);
              homeMarket.walkerCooldown = Math.min(homeMarket.walkerCooldown, 0.5);
            }
          }
          w.carryingBundle = undefined;
          w.carryingAmount = 0;
          w.stepsRemaining = 0;
          return;
        }
        // Outbound arrival at target Granary/Warehouse/Harbor: pull ONLY from destB.localInventory and return to homeMarket
        // Total basket is capped proportionally to staffing (12 units at 100%) and split fairly round-robin across
        // available needed types so distant Granaries/Warehouses create meaningful restock pressure on busy blocks.
        if (
          homeMarket &&
          destB &&
          (destB.type === 'granary' || destB.type === 'warehouse' || destB.type === 'harbor')
        ) {
          const marketStaff = getBuildingStaffRatio(homeMarket);
          const totalBasketCap = Math.max(4, Math.round(12 * marketStaff));
          const stallFoodCap = Math.max(6, Math.round(18 * marketStaff));
          const stallGoodCap = Math.max(4, Math.round(12 * marketStaff));
          const bundle: Partial<Record<ResourceId, number>> = {};
          let totalPicked = 0;

          const wantList: { res: ResourceId; capLeft: number; projected: number }[] = [];
          if (destB.type === 'granary') {
            for (const fRes of FOOD_RESOURCES) {
              const cur = homeMarket.localInventory?.[fRes] ?? 0;
              const need = Math.max(0, stallFoodCap - cur);
              if (need > 0 && (destB.localInventory?.[fRes] ?? 0) >= 1) {
                wantList.push({ res: fRes, capLeft: need, projected: cur });
              }
            }
          } else {
            const neededGoods = getMarketNeededGoodResources(state, homeMarket);
            for (const gRes of neededGoods) {
              const cur = homeMarket.localInventory?.[gRes] ?? 0;
              const need = Math.max(0, stallGoodCap - cur);
              if (need > 0 && (destB.localInventory?.[gRes] ?? 0) >= 1) {
                wantList.push({ res: gRes, capLeft: need, projected: cur });
              }
            }
          }

          // Equalize by lowest projected stall stock first so a missing resource (e.g. pottery=0)
          // always receives priority over an already-stocked one (e.g. olive_oil=8) instead of splitting slots.
          while (totalPicked < totalBasketCap && wantList.length > 0) {
            let bestItem: (typeof wantList)[number] | null = null;
            for (const item of wantList) {
              if (item.capLeft <= 0) continue;
              if (!bestItem || item.projected < bestItem.projected) {
                bestItem = item;
              }
            }
            if (!bestItem) break;
            const pulled = withdrawFromSpecificStorage(state, destB, bestItem.res, 1);
            if (pulled > 0) {
              bundle[bestItem.res] = (bundle[bestItem.res] ?? 0) + pulled;
              bestItem.capLeft -= pulled;
              bestItem.projected += pulled;
              totalPicked += pulled;
            } else {
              bestItem.capLeft = 0;
            }
          }
          if (totalPicked > 0) {
            const mOff = ((homeMarket.size ?? BUILDINGS.market.footprint ?? 2) - 1) * 0.5;
            w.state = 'returning';
            w.carryingBundle = bundle;
            w.carryingAmount = totalPicked;
            w.destBuildingId = homeMarket.id;
            w.destX = homeMarket.x + mOff;
            w.destZ = homeMarket.z + mOff;
            w.stepsRemaining = Math.max(24, MAX_LOGISTICS_WALK_STEPS + 20);
            w.thought = 'Carrying fresh provisions back to the Market stall.';
            return;
          }
        }
        w.stepsRemaining = 0;
        return;
      }
    }
    return;
  }

  // School-to-venue performer delivery: refill venue supply timer on arrival and never grant en-route coverage
  if (w.feederType) {
    const destVenue = w.destBuildingId
      ? state.buildings.find(
          (vb) => vb.id === w.destBuildingId && !vb.onFire && ENTERTAINMENT_VENUE_TYPES.has(vb.type),
        )
      : null;
    if (destVenue && isRoadTileAdjacentToBuilding(gx, gz, destVenue)) {
      destVenue.venueSupplyTimers ??= {};
      destVenue.venueSupplyTimers[w.feederType] = Math.max(
        destVenue.venueSupplyTimers[w.feederType] ?? 0,
        VENUE_SUPPLY_DURATION_SEC,
      );
      const wasReady = destVenue.feederReady === true;
      destVenue.feederReady = isVenueFeederReady(destVenue);
      if (destVenue.feederReady && !wasReady) {
        recomputeCityFields(state);
      }
      w.stepsRemaining = 0;
    }
    return;
  }

  // Authentic Caesar 3 walker-driven service coverage: patrolling service walkers refresh tiles within 2 tiles!
  // Longer durations keep neighborhoods stable across larger 64×64–96×96 maps.
  const homeBuilding = w.homeBuildingId ? state.buildings.find((hb) => hb.id === w.homeBuildingId) : null;
  const isSchoolFeederWalker =
    Boolean(w.feederType) || (homeBuilding ? ENTERTAINMENT_SCHOOL_TYPES.has(homeBuilding.type) : false);
  const isVenueEntertainmentWalker =
    w.role === 'festival_dancer' ||
    (!isSchoolFeederWalker &&
      (w.role === 'actor' || w.role === 'gladiator' || w.role === 'lion_tamer') &&
      (homeBuilding ? ENTERTAINMENT_VENUE_TYPES.has(homeBuilding.type) : w.homeBuildingId === null));
  const isGrandVenueWalker =
    isVenueEntertainmentWalker &&
    w.role !== 'festival_dancer' &&
    (homeBuilding
      ? GRAND_ENTERTAINMENT_VENUE_TYPES.has(homeBuilding.type)
      : w.role === 'gladiator' || w.role === 'lion_tamer');
  const homeStaffRatio = homeBuilding ? getBuildingStaffRatio(homeBuilding) : 1;
  const coverageScale = 0.35 + 0.65 * homeStaffRatio;
  const potencyScale = 0.4 + 0.6 * homeStaffRatio;
  const scaledDur = (baseSec: number) => Math.max(30, Math.round(baseSec * coverageScale));

  if (w.role === 'market_trader') {
    if (homeBuilding && hasMarketStock(homeBuilding)) {
      refreshTileServiceTimer(state, gx, gz, 'market', scaledDur(220));
    }
  } else if (w.role === 'priest') refreshTileServiceTimer(state, gx, gz, 'religion', scaledDur(190));
  else if (w.role === 'bath_attendant') refreshTileServiceTimer(state, gx, gz, 'bath', scaledDur(190));
  else if (w.role === 'doctor') {
    if (homeBuilding?.type === 'barber') refreshTileServiceTimer(state, gx, gz, 'barber', scaledDur(190));
    else if (homeBuilding?.type === 'hospital') refreshTileServiceTimer(state, gx, gz, 'hospital', scaledDur(210));
    else refreshTileServiceTimer(state, gx, gz, 'health', scaledDur(190));
  } else if (w.role === 'scholar') {
    if (homeBuilding?.type === 'school') refreshTileServiceTimer(state, gx, gz, 'school', scaledDur(190));
    else refreshTileServiceTimer(state, gx, gz, 'education', scaledDur(200));
  } else if (w.role === 'schoolchild') {
    refreshTileServiceTimer(state, gx, gz, 'school', scaledDur(190));
  } else if (isVenueEntertainmentWalker) {
    refreshTileServiceTimer(state, gx, gz, 'entertainment', scaledDur(200));
    if (isGrandVenueWalker) {
      refreshTileServiceTimer(state, gx, gz, 'grandEntertainment', scaledDur(200));
    }
  }

  // Gather nearby buildings and sort fairly (closest to road first; for market_trader, hungriest & closest houses first!)
  // Prevents directional dz=-2 loop bias where back-row houses consumed all food before front-row houses beside the road!
  const nearbyMap = new Map<string, { b: BuildingEntity; distSq: number }>();
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const b = getBuildingAt(state, gx + dx, gz + dz);
      if (!b || isWalkableRoadType(b.type)) continue;
      const dSq = dx * dx + dz * dz;
      const prev = nearbyMap.get(b.id);
      if (!prev || dSq < prev.distSq) {
        nearbyMap.set(b.id, { b, distSq: dSq });
      }
    }
  }
  const nearbyList = Array.from(nearbyMap.values());
  if (w.role === 'market_trader') {
    const mInv = homeBuilding?.localInventory;
    const hasStock = (res: ResourceId) => Boolean(mInv && (mInv[res] ?? 0) >= 1);
    const getHouseSupplyUrgency = (h: BuildingEntity): { urgent: number; lowestStock: number } => {
      if (h.type !== 'house' || h.houseTier < 1) return { urgent: 2, lowestStock: 100 };
      let lowest = h.foodStock;
      let urgent = h.foodStock < 40 ? 0 : 1;
      if (h.houseTier >= 4 && hasStock('pottery')) {
        if (h.potteryStock < 25) urgent = 0;
        if (h.potteryStock < lowest) lowest = h.potteryStock;
      }
      if (h.houseTier >= 7 && hasStock('furniture')) {
        const fs = h.furnitureStock ?? 0;
        if (fs < 25) urgent = 0;
        if (fs < lowest) lowest = fs;
      }
      if (h.houseTier >= 8 && hasStock('olive_oil')) {
        if (h.oilStock < 25) urgent = 0;
        if (h.oilStock < lowest) lowest = h.oilStock;
      }
      if (h.houseTier >= 9 && hasStock('wine')) {
        if (h.wineStock < 25) urgent = 0;
        if (h.wineStock < lowest) lowest = h.wineStock;
      }
      return { urgent, lowestStock: lowest };
    };
    nearbyList.sort((a, c) => {
      const ua = getHouseSupplyUrgency(a.b);
      const uc = getHouseSupplyUrgency(c.b);
      if (ua.urgent !== uc.urgent) return ua.urgent - uc.urgent;
      if (ua.lowestStock !== uc.lowestStock) return ua.lowestStock - uc.lowestStock;
      return a.distSq - c.distSq;
    });
  } else {
    nearbyList.sort((a, c) => a.distSq - c.distSq);
  }

  for (const { b } of nearbyList) {

      if (w.role === 'prefect') {
        b.fireRisk = Math.max(0, b.fireRisk - Math.round(28 * potencyScale));
        b.crimeRisk = Math.max(0, b.crimeRisk - Math.round(42 * potencyScale));
        if (b.onFire) {
          b.onFire = false;
          pushChronicle(state, 'civic', `Prefects extinguished a fire at ${BUILDINGS[b.type].name}.`);
        }
      } else if (w.role === 'engineer') {
        b.collapseRisk = Math.max(0, b.collapseRisk - Math.round(32 * potencyScale));
        b.hp = Math.min(b.maxHp, b.hp + Math.round(18 * potencyScale));
      } else if (
        w.role === 'labor_seeker' &&
        b.type === 'house' &&
        b.houseTier >= 1 &&
        b.houseTier < PATRICIAN_MIN_TIER &&
        b.residents > 0
      ) {
        if (homeBuilding && !homeBuilding.onFire) {
          const maxLaborSteps = getMaxLaborWalkSteps(state.gridSize);
          const walked = Math.max(0, (w.maxSteps ?? maxLaborSteps) - w.stepsRemaining);
          homeBuilding.hasLaborAccess = true;
          homeBuilding.laborAccessTimer = LABOR_ACCESS_DURATION_SEC;
          homeBuilding.laborDistance = walked;
          homeBuilding.laborEfficiency = computeLaborEfficiency(walked, maxLaborSteps);
          allocateWorkforce(state);
        }
        w.stepsRemaining = 0;
        return;
      } else if ((w.role === 'priest' || w.role === 'bath_attendant') && b.type === 'house' && b.houseTier >= 1) {
        b.happiness = Math.min(100, b.happiness + 4);
      } else if (w.role === 'doctor' && b.type === 'house' && b.houseTier >= 1) {
        b.happiness = Math.min(100, b.happiness + 3);
        state.diseaseRisk = Math.max(0, state.diseaseRisk - 0.8 * potencyScale);
        if ((b.plagueSeverity ?? 0) > 0) {
          b.plagueSeverity = Math.max(0, (b.plagueSeverity ?? 0) - Math.round(45 * potencyScale));
        }
      } else if (
        (w.role === 'scholar' || w.role === 'schoolchild' || isVenueEntertainmentWalker) &&
        b.type === 'house' &&
        b.houseTier >= 1
      ) {
        b.happiness = Math.min(100, b.happiness + (w.role === 'festival_dancer' ? 7 : w.role === 'lion_tamer' ? 5 : 4));
      } else if (w.role === 'missionary' && b.type === 'native_hut') {
        state.nativeHarmony = Math.min(100, (state.nativeHarmony ?? 55) + 8);
        state.ratings.peace = Math.min(100, state.ratings.peace + 1);
      } else if (w.role === 'immigrant' && b.type === 'house') {
        const remaining = w.partySize ?? 4;
        if (remaining <= 0) {
          w.stepsRemaining = 0;
          return;
        }
        if (b.houseTier === 0) {
          b.houseTier = 1;
          const settled = Math.min(getHouseMaxResidents(b), remaining);
          b.residents = settled;
          b.happiness = 72;
          b.foodStock = 18;
          b.foodTypes = [];
          w.partySize = remaining - settled;
          for (const wb of state.buildings) {
            if (
              BUILDINGS[wb.type].workersRequired > 0 &&
              !ROAD_OPTIONAL_WORKPLACES.has(wb.type) &&
              !wb.hasLaborAccess
            ) {
              wb.laborSeekerCooldown = 0;
            }
          }
          allocateWorkforce(state);
          if (w.partySize <= 0) {
            w.stepsRemaining = 0;
            return;
          }
          continue;
        }
        const cap = getHouseMaxResidents(b);
        if (b.residents < cap && b.happiness >= 45) {
          const added = Math.min(cap - b.residents, remaining);
          b.residents += added;
          w.partySize = remaining - added;
          allocateWorkforce(state);
          if (w.partySize <= 0) {
            w.stepsRemaining = 0;
            return;
          }
        }
      } else if (w.role === 'rioter' && b.type === 'house' && b.houseTier >= 1) {
        b.crimeRisk = Math.min(100, b.crimeRisk + 12);
        b.happiness = Math.max(10, b.happiness - 4);
      } else if (w.role === 'tax_collector' && b.type === 'house' && b.houseTier >= 1) {
        if (state.taxRate > 0) {
          const tierDef = HOUSING_TIERS[b.houseTier - 1];
          const sizeMult = b.size === 2 ? 4 : 1;
          const rawTax = ((tierDef.taxPerMonth * sizeMult * state.taxRate) / 40) * freePortMult;
          const collected = Math.max(1, Math.round(rawTax * coverageScale));
          state.denarii += collected;
          b.taxPaidLastCycle += collected;
          state.ledger.taxIncome += collected;
        }
      } else if (w.role === 'market_trader' && b.type === 'house' && b.houseTier >= 1) {
        // Strictly distribute only what the trader's own home Market actually holds in localInventory
        const marketQty = (res: ResourceId): number => homeBuilding?.localInventory?.[res] ?? 0;
        const takeFromHomeMarket = (res: ResourceId): boolean => {
          if (homeBuilding?.localInventory && (homeBuilding.localInventory[res] ?? 0) >= 1) {
            homeBuilding.localInventory[res] = (homeBuilding.localInventory[res] ?? 0) - 1;
            return true;
          }
          return false;
        };
        const wasStocked = homeBuilding ? hasMarketStock(homeBuilding) : false;
        const totalMarketFood = homeBuilding ? getMarketFoodTotal(homeBuilding) : 0;
        for (const fRes of FOOD_RESOURCES) {
          const avail = marketQty(fRes);
          if (avail < 1) continue;
          const fp = getMarketHouseFoodDeliveryParams(b, fRes, avail, totalMarketFood);
          if (fp.canDeliver) {
            if (takeFromHomeMarket(fRes)) {
              b.foodStock = Math.min(100, b.foodStock + fp.foodGain);
              if (!b.foodTypes.includes(fRes)) {
                b.foodTypes.push(fRes);
              }
              // Large houses/villas can draw a second unit in one visit only when stall has ample surplus
              if (marketQty(fRes) >= 6 && totalMarketFood >= 10 && b.foodStock <= Math.min(50, fp.foodRefillAt - 12) && takeFromHomeMarket(fRes)) {
                b.foodStock = Math.min(100, b.foodStock + fp.foodGain);
              }
              if ((b.foodTypes.length >= fp.wantedFoodTypes && b.foodStock >= 68) || (b.foodTypes.length >= 4 && b.foodStock >= 84)) {
                break;
              }
            }
          }
        }
        // Fair goods distribution: 1 unit per visit (2x2 Patrician estates may draw a 2nd unit only when still < 20 with >= 8 stock),
        // rationing strictly when stock is low (<= 4: only houses <= 15; <= 8: only houses <= 38) so 0-stock shacks never get starved by Grand Insulae!
        const topUpGood = (current: number, res: ResourceId): number => {
          const avail = marketQty(res);
          if (avail < 1) return current;
          const gp = getMarketHouseGoodDeliveryParams(b, avail);
          let val = current;
          if (val <= gp.threshold && takeFromHomeMarket(res)) {
            val = Math.min(100, val + gp.goodGain);
            if ((b.size ?? 1) >= 2 && val < 20 && marketQty(res) >= 8 && takeFromHomeMarket(res)) {
              val = Math.min(100, val + gp.goodGain);
            }
          }
          return val;
        };
        if (b.houseTier >= 4) {
          b.potteryStock = topUpGood(b.potteryStock, 'pottery');
        }
        if (b.houseTier >= 7) {
          b.furnitureStock = topUpGood(b.furnitureStock ?? 0, 'furniture');
        }
        if (b.houseTier >= 8) {
          b.oilStock = topUpGood(b.oilStock, 'olive_oil');
        }
        if (b.houseTier >= 9) {
          b.wineStock = topUpGood(b.wineStock, 'wine');
        }
        if (wasStocked && homeBuilding && !hasMarketStock(homeBuilding)) {
          recomputeCityFields(state);
        }
      }
  }
}

const MAX_LOGISTICS_WALK_STEPS = 68;

function findRoadReachableBuilding(
  state: GameState,
  from: BuildingEntity,
  maxSteps: number,
  byId: Map<string, BuildingEntity>,
  predicate: (b: BuildingEntity) => boolean,
): { building: BuildingEntity; steps: number; startRoad: { x: number; z: number } } | null {
  const n = state.gridSize;
  const startRoads = getAdjacentRoadsForBuilding(state, from, false, byId);
  if (startRoads.length === 0) return null;

  const dist = new Map<number, number>();
  const origin = new Map<number, { x: number; z: number }>();
  const queue: number[] = [];
  for (const r of startRoads) {
    const idx = tileIndex(r.x, r.z, n);
    if (!dist.has(idx)) {
      dist.set(idx, 0);
      origin.set(idx, r);
      queue.push(idx);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let head = 0;
  while (head < queue.length) {
    const curIdx = queue[head++];
    const d = dist.get(curIdx) ?? 0;
    const orig = origin.get(curIdx) ?? startRoads[0];
    const cx = curIdx % n;
    const cz = (curIdx - cx) / n;

    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz, n)) continue;
      const nIdx = tileIndex(nx, nz, n);
      const bid = state.tiles[nIdx].buildingId;
      if (!bid) continue;
      const nb = byId.get(bid);
      if (!nb) continue;
      if (nb.id !== from.id && predicate(nb)) {
        return { building: nb, steps: d, startRoad: orig };
      }
      if (d < maxSteps && !dist.has(nIdx) && isWalkableRoadType(nb.type)) {
        dist.set(nIdx, d + 1);
        origin.set(nIdx, orig);
        queue.push(nIdx);
      }
    }
  }
  return null;
}

function stepWalkers(state: GameState, dt: number): void {
  // Advance flying Watchtower/Ballista bolts, archer arrows, and javelins
  for (let i = state.combatProjectiles.length - 1; i >= 0; i--) {
    const p = state.combatProjectiles[i];
    p.progress +=
      p.kind === 'arrow'
        ? dt * 3.8
        : p.kind === 'heavy_ballista'
          ? dt * 3.5
          : p.kind === 'javelin'
            ? dt * 3.3
            : dt * 3.2;
    if (p.progress >= 1) {
      state.combatProjectiles.splice(i, 1);
    }
  }

  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  // Dedicated Labor Seeker dispatch loop (never starved by service-walker cap or watchtower ballista cooldown)
  let activeLaborSeekers = state.walkers.filter((w) => w.role === 'labor_seeker' && !w.koTimer).length;
  const maxLaborStepsForMap = getMaxLaborWalkSteps(state.gridSize);
  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    if (b.onFire || def.workersRequired <= 0 || ROAD_OPTIONAL_WORKPLACES.has(b.type)) continue;
    b.laborSeekerCooldown = Math.max(0, (b.laborSeekerCooldown ?? 0) - dt);
    const needsSeeker = !b.hasLaborAccess || (b.laborAccessTimer ?? 0) <= LABOR_RENEWAL_THRESHOLD_SEC;
    if (!needsSeeker || b.laborSeekerCooldown > 0) continue;
    const hasOwnSeeker = state.walkers.some(
      (w) => w.role === 'labor_seeker' && w.homeBuildingId === b.id && !w.koTimer,
    );
    if (!hasOwnSeeker && activeLaborSeekers < MAX_ACTIVE_LABOR_SEEKERS) {
      const adj = getAdjacentRoadsForBuilding(state, b, true, byId);
      if (adj.length > 0) {
        spawnWalker(state, 'labor_seeker', adj[0].x, adj[0].z, b.id, {
          stepsRemaining: maxLaborStepsForMap,
          maxSteps: maxLaborStepsForMap,
        });
        activeLaborSeekers++;
      }
    }
    b.laborSeekerCooldown = b.hasLaborAccess ? 8 : 4;
  }

  // Spawn service, feeder, market-buyer, and immigrant walkers on road tiles
  const activeCount = state.walkers.filter((w) => !w.koTimer).length;
  if (activeCount < 140) {
    for (const b of state.buildings) {
      const def = BUILDINGS[b.type];
      if (b.onFire || b.type === 'watchtower' || b.type === 'ballista_tower') continue;

      // Authentic Caesar III: Market Buyer dispatch runs on its own buyerCooldown so an empty or food-starved
      // stall sends a buyer immediately instead of waiting on a patrolling Market Trader's walkerCooldown.
      if (b.type === 'market' && b.workers > 0) {
        b.buyerCooldown = Math.max(0, (b.buyerCooldown ?? 0) - dt);
        if (b.buyerCooldown <= 0) {
          const inv = b.localInventory ?? {};
          const marketStaff = getBuildingStaffRatio(b);
          const stallFoodCap = Math.max(6, Math.round(18 * marketStaff));
          const stallGoodCap = Math.max(4, Math.round(12 * marketStaff));
          const foodLowThresh = Math.min(8, stallFoodCap);
          const goodLowThresh = Math.min(5, stallGoodCap);
          const totalFood = FOOD_RESOURCES.reduce((sum, f) => sum + (inv[f] ?? 0), 0);
          const neededGoods = getMarketNeededGoodResources(state, b);
          const missingGoods = neededGoods.filter(
            (g) => (inv[g] ?? 0) < 1 && state.stockpile[g] >= 1,
          );
          const lowGoods = neededGoods.filter(
            (g) => (inv[g] ?? 0) < goodLowThresh && state.stockpile[g] >= 1,
          );
          const missingFoods = FOOD_RESOURCES.filter((f) => (inv[f] ?? 0) < 1 && state.stockpile[f] >= 1);
          const lowFoods = FOOD_RESOURCES.filter((f) => (inv[f] ?? 0) < foodLowThresh && state.stockpile[f] >= 1);
          const needsPickup = lowFoods.length > 0 || lowGoods.length > 0;
          const buyerOut = state.walkers.some(
            (w) => w.homeBuildingId === b.id && w.role === 'market_buyer' && !w.koTimer,
          );
          if (needsPickup && !buyerOut) {
            const findGranaryWith = (wanted: ResourceId[]) =>
              wanted.length > 0
                ? findRoadReachableBuilding(state, b, MAX_LOGISTICS_WALK_STEPS, byId, (sb) => {
                    if (sb.type !== 'granary' || sb.onFire || !sb.localInventory) return false;
                    return wanted.some((f) => (sb.localInventory![f] ?? 0) >= 1);
                  })
                : null;
            const findGoodsStorageWith = (wanted: ResourceId[]) =>
              wanted.length > 0
                ? findRoadReachableBuilding(state, b, MAX_LOGISTICS_WALK_STEPS, byId, (sb) => {
                    if ((sb.type !== 'warehouse' && sb.type !== 'harbor') || sb.onFire || !sb.localInventory) {
                      return false;
                    }
                    return wanted.some((g) => (sb.localInventory![g] ?? 0) >= 1);
                  })
                : null;

            // Balanced category & variety priority so a closer Granary never starves a Warehouse/Harbor (or vice versa),
            // unused goods never displace food/needed goods, and a single-food Granary never blocks variety collection:
            let reachableMatch: ReturnType<typeof findRoadReachableBuilding> = null;
            if (totalFood < 6) {
              // Food buffer emergency first; fall back to needed goods only if no Granary has food
              reachableMatch = findGranaryWith(lowFoods) ?? findGoodsStorageWith(lowGoods);
            } else if (missingGoods.length > 0) {
              // Market has comfortable food (>= 6) but is completely out of an actively needed good
              reachableMatch =
                findGoodsStorageWith(missingGoods) ??
                findGranaryWith(missingFoods) ??
                findGranaryWith(lowFoods) ??
                findGoodsStorageWith(lowGoods);
            } else if (missingFoods.length > 0) {
              // Gather missing food variety from another Granary before refilling already-held staples
              reachableMatch =
                findGranaryWith(missingFoods) ??
                findGoodsStorageWith(lowGoods) ??
                findGranaryWith(lowFoods);
            } else if (totalFood >= 8 && lowGoods.length > 0) {
              // Keep actively needed goods topped up before they run dry while food is still comfortable
              reachableMatch = findGoodsStorageWith(lowGoods) ?? findGranaryWith(lowFoods);
            } else {
              reachableMatch = findGranaryWith(lowFoods) ?? findGoodsStorageWith(lowGoods);
            }

            if (reachableMatch) {
              const dOff = ((reachableMatch.building.size ?? 1) - 1) * 0.5;
              spawnWalker(state, 'market_buyer', reachableMatch.startRoad.x, reachableMatch.startRoad.z, b.id, {
                state: 'delivering',
                destX: reachableMatch.building.x + dOff,
                destZ: reachableMatch.building.z + dOff,
                destBuildingId: reachableMatch.building.id,
                stepsRemaining: Math.max(24, reachableMatch.steps + 14),
                thought: `Fetching fresh provisions from ${BUILDINGS[reachableMatch.building.type].name}.`,
              });
              b.buyerCooldown = 1.0;
            } else {
              b.buyerCooldown = 2.0;
            }
          } else {
            b.buyerCooldown = buyerOut ? 0.5 : 1.0;
          }
        }
      }

      b.walkerCooldown -= dt;
      if (b.walkerCooldown > 0) continue;

      if (
        def.workersRequired > 0 &&
        !ROAD_OPTIONAL_WORKPLACES.has(b.type) &&
        b.workers < Math.max(1, Math.floor(def.workersRequired * 0.2))
      ) {
        b.walkerCooldown = 4;
        continue;
      }

      let role: WalkerRole | null = null;
      let walkStepsOverride: number | undefined;
      if (b.type === 'market') {
        if (!hasMarketStock(b)) {
          b.walkerCooldown = 3.5;
          continue;
        }
        role = 'market_trader';
      } else if (b.type === 'prefecture') role = 'prefect';
      else if (b.type === 'engineer_post') role = 'engineer';
      else if (b.type === 'bathhouse') {
        if (b.watered === false) {
          b.walkerCooldown = 6;
          continue;
        }
        role = 'bath_attendant';
      } else if (b.type === 'clinic' || b.type === 'hospital' || b.type === 'barber') role = 'doctor';
      else if (b.type === 'school') role = 'schoolchild';
      else if (b.type === 'academy') role = 'scholar';
      else if (b.type === 'theater' || b.type === 'amphitheater' || b.type === 'colosseum' || b.type === 'hippodrome') {
        if (!b.feederReady) {
          b.walkerCooldown = 6;
          continue;
        }
        if (b.type === 'amphitheater') {
          const hasActors = (b.venueSupplyTimers?.actor ?? 0) > 0;
          const hasGlads = (b.venueSupplyTimers?.gladiator ?? 0) > 0;
          role =
            hasGlads && !hasActors
              ? 'gladiator'
              : hasActors && !hasGlads
                ? 'actor'
                : Math.abs(Math.floor(state.simTime / 10) + b.x + b.z) % 2 === 0
                  ? 'actor'
                  : 'gladiator';
        } else if (b.type === 'colosseum') {
          role = Math.abs(Math.floor(state.simTime / 10) + b.x + b.z) % 2 === 0 ? 'gladiator' : 'lion_tamer';
        } else {
          role = 'actor';
        }
      } else if (ENTERTAINMENT_SCHOOL_TYPES.has(b.type)) {
        if (b.workers < 2 || b.onFire) {
          b.walkerCooldown = 5;
          continue;
        }
        role = SCHOOL_WALKER_ROLE[b.type] ?? null;
      }
      else if (b.type === 'mission_post') role = 'missionary';
      else if (b.type === 'senate' || b.type === 'forum') role = 'tax_collector';
      else if (b.type === 'temple' || b.type === 'oracle') role = 'priest';
      else if (def.produces && (b.outputBuffer >= 1 || (def.consumes && b.inputBuffer < 2))) {
        role = 'cart_pusher';
      }

      if (!role) continue;
      if (def.workersRequired > 0 && b.workers <= 0) {
        b.walkerCooldown = 5;
        continue;
      }
      const isSchool = ENTERTAINMENT_SCHOOL_TYPES.has(b.type);
      const isVenue = ENTERTAINMENT_VENUE_TYPES.has(b.type);
      const bStaffRatio = getBuildingStaffRatio(b);
      const maxSchoolchildren = bStaffRatio >= 0.65 ? 2 : 1;
      const alreadyOut =
        b.type === 'school'
          ? state.walkers.filter(
              (w) => w.homeBuildingId === b.id && w.role === 'schoolchild' && !w.koTimer,
            ).length >= maxSchoolchildren
          : state.walkers.some((w) => {
              if (w.homeBuildingId !== b.id || w.koTimer) return false;
              if (isSchool) return Boolean(w.feederType) || w.role === role;
              if (isVenue) return w.role === 'actor' || w.role === 'gladiator' || w.role === 'lion_tamer';
              return w.role === role;
            });
      if (alreadyOut) {
        b.walkerCooldown = 4;
        continue;
      }

      let destX: number | undefined;
      let destZ: number | undefined;
      let destBuildingId: string | undefined;
      let feederType: VenuePerformerType | undefined;
      let startRoadOverride: { x: number; z: number } | undefined;
      let customThought: string | undefined;

      if (isSchool) {
        const fType = SCHOOL_FEEDER_TYPE[b.type];
        if (!fType) {
          b.walkerCooldown = 6;
          continue;
        }
        const target = findReachableEntertainmentVenue(state, b, fType, MAX_LOGISTICS_WALK_STEPS, byId);
        if (!target) {
          b.walkerCooldown = 6;
          continue;
        }
        const vOff = ((target.building.size ?? 1) - 1) * 0.5;
        destX = target.building.x + vOff;
        destZ = target.building.z + vOff;
        destBuildingId = target.building.id;
        feederType = fType;
        startRoadOverride = target.startRoad;
        walkStepsOverride = Math.max(20, target.steps + 14);
        const venueName = BUILDINGS[target.building.type].name;
        customThought =
          fType === 'lion'
            ? `Escorting lions along the road to the ${venueName}.`
            : fType === 'gladiator'
              ? `Marching gladiators along the road to the ${venueName}.`
              : fType === 'chariot'
                ? `Delivering a racing chariot along the road to the ${venueName}.`
                : `Heading along the road to perform at the ${venueName}.`;
      }

      const respectBlocks = !isSchool && ROADBLOCK_FILTERED_ROLES.includes(role);
      const adjRoads = startRoadOverride
        ? [startRoadOverride]
        : getAdjacentRoadsForBuilding(state, b, respectBlocks, byId);
      if (adjRoads.length > 0) {
        // Rotate spawn road corner across multi-road perimeters; for Market Traders, start on the road edge
        // closest to the hungriest/most under-supplied houses (spreading away from sibling traders!).
        let spawnIdx =
          adjRoads.length > 1
            ? Math.abs(Math.floor(state.simTime) + b.x * 3 + b.z * 7 + state.nextEntitySeq) % adjRoads.length
            : 0;
        if (role === 'market_trader' && adjRoads.length > 1 && b.localInventory) {
          const mInv = b.localInventory;
          const siblings = state.walkers.filter(
            (ow) => ow.role === 'market_trader' && ow.homeBuildingId === b.id && !ow.koTimer,
          );
          let bestIdx = spawnIdx;
          let bestSpawnScore = -1;
          for (let ai = 0; ai < adjRoads.length; ai++) {
            const ar = adjRoads[ai];
            const probeStep = findBestMarketTraderStep(
              state,
              { id: '__spawn__', role: 'market_trader', homeBuildingId: b.id, stepsRemaining: 24, visitedTiles: [] } as unknown as WalkerEntity,
              ar.x,
              ar.z,
              b,
              mInv,
              byId,
            );
            let sc = probeStep ? 10 : 0;
            for (const sib of siblings) {
              if (Math.hypot(sib.x - ar.x, sib.z - ar.z) <= 3.5) sc -= 8;
            }
            // Mild preference for immediate needy neighbor next to this corner
            for (let dz = -2; dz <= 2; dz++) {
              for (let dx = -2; dx <= 2; dx++) {
                const hb = getBuildingAt(state, ar.x + dx, ar.z + dz);
                if (hb && hb.type === 'house' && hb.houseTier >= 1) {
                  sc += Math.min(20, getHouseMarketNeedScore(state, hb, mInv) * 0.25);
                }
              }
            }
            if (sc > bestSpawnScore) {
              bestSpawnScore = sc;
              bestIdx = ai;
            }
          }
          spawnIdx = bestIdx;
        }
        const start = adjRoads[spawnIdx];
        let cartTask: 'deliver_output' | 'fetch_input' | undefined;
        let carryingRes: ResourceId | undefined;
        let cargoAmt: number | undefined;

        if (role === 'cart_pusher' && def.produces) {
          const wantsFetch = Boolean(def.consumes && b.inputBuffer < 2);
          const wantsDeliver = b.outputBuffer >= 1;
          const tryDeliverFirst = wantsDeliver && (!wantsFetch || b.outputBuffer >= 6 || b.inputBuffer >= 1);

          const trySetupDeliver = (): boolean => {
            if (!wantsDeliver) return false;
            const outRes = def.produces!;
            const isFood = RESOURCES[outRes].isFood;
            const reachable = findRoadReachableBuilding(state, b, MAX_LOGISTICS_WALK_STEPS, byId, (t) =>
              !t.onFire &&
              (isFood ? t.type === 'granary' : t.type === 'warehouse' || t.type === 'harbor') &&
              (t.storageOrders?.[outRes] ?? 'accept') !== 'refuse' &&
              (t.storageOrders?.[outRes] ?? 'accept') !== 'empty' &&
              getWarehouseTotalUnits(t) < (BUILDINGS[t.type].storageCapacity ?? 60),
            );
            if (!reachable) return false;
            const dOff = ((reachable.building.size ?? 1) - 1) * 0.5;
            destX = reachable.building.x + dOff;
            destZ = reachable.building.z + dOff;
            destBuildingId = reachable.building.id;
            startRoadOverride = reachable.startRoad;
            walkStepsOverride = Math.max(24, reachable.steps + 14);
            cartTask = 'deliver_output';
            carryingRes = outRes;
            cargoAmt = Math.floor(b.outputBuffer);
            customThought = `Hauling ${cargoAmt} ${RESOURCES[outRes].name} by road to ${BUILDINGS[reachable.building.type].name}.`;
            return true;
          };

          const trySetupFetch = (): boolean => {
            if (!wantsFetch || !def.consumes) return false;
            const inRes = def.consumes;
            const isFoodIn = RESOURCES[inRes].isFood;
            const reachable = findRoadReachableBuilding(state, b, MAX_LOGISTICS_WALK_STEPS, byId, (t) =>
              !t.onFire &&
              (isFoodIn ? t.type === 'granary' : t.type === 'warehouse' || t.type === 'harbor') &&
              (t.localInventory?.[inRes] ?? 0) >= 1,
            );
            if (!reachable) return false;
            const fOff = ((reachable.building.size ?? 1) - 1) * 0.5;
            destX = reachable.building.x + fOff;
            destZ = reachable.building.z + fOff;
            destBuildingId = reachable.building.id;
            startRoadOverride = reachable.startRoad;
            walkStepsOverride = Math.max(24, reachable.steps + 14);
            cartTask = 'fetch_input';
            carryingRes = inRes;
            cargoAmt = 0;
            customThought = `Fetching raw ${RESOURCES[inRes].name} along the road for the ${def.name}.`;
            return true;
          };

          const ok = tryDeliverFirst ? trySetupDeliver() || trySetupFetch() : trySetupFetch() || trySetupDeliver();
          if (!ok) {
            b.walkerCooldown = 5;
            continue;
          }
        }
        const spawnStart = startRoadOverride ?? start;
        b.patrolSeq = ((b.patrolSeq ?? 0) + 1) % 1000;
        const baseRoamSteps =
          role === 'prefect' || role === 'engineer'
            ? 28
            : role === 'market_trader'
              ? 48
              : role === 'schoolchild'
                ? 36
                : 40;
        const scaledRoamSteps = Math.max(8, Math.round(baseRoamSteps * (0.45 + 0.55 * bStaffRatio)));
        const spawned = spawnWalker(state, role, spawnStart.x, spawnStart.z, b.id, {
          carryingResource: carryingRes,
          carryingAmount: cargoAmt,
          cartTask,
          destX,
          destZ,
          destBuildingId,
          feederType,
          patrolSeed: b.patrolSeq,
          ...(customThought ? { thought: customThought } : {}),
          stepsRemaining: walkStepsOverride ?? scaledRoamSteps,
          ...(role === 'prefect' ? { hp: 45, maxHp: 45, attack: 8 } : {}),
        });
        if (role === 'market_trader') {
          applyWalkerRoadEffect(state, spawned);
        }
        if (role === 'cart_pusher' && cartTask === 'deliver_output' && cargoAmt) {
          b.outputBuffer = Math.max(0, b.outputBuffer - cargoAmt);
        }
        const staffCooldownMult = def.workersRequired > 0 ? Math.max(0.2, bStaffRatio) : 1;
        const effDiv = Math.max(0.18, (b.laborEfficiency ?? 1) * staffCooldownMult);
        if (
          b.type === 'school' &&
          role === 'schoolchild' &&
          state.walkers.filter((w) => w.homeBuildingId === b.id && w.role === 'schoolchild' && !w.koTimer).length < maxSchoolchildren
        ) {
          b.walkerCooldown = 1.6 / effDiv;
        } else {
          b.walkerCooldown = (4.5 + (b.x % 3)) / effDiv;
        }
      } else {
        b.walkerCooldown = 5;
      }
    }

    // Spawn visible Immigrant parties from the Imperial Highway entry heading to road-reachable Vacant Lots or open houses!
    state.immigrantSpawnTimer = (state.immigrantSpawnTimer ?? 0) - dt;
    if (state.taxRate <= 14 && state.immigrantSpawnTimer <= 0) {
      const ep = state.entryPoint ?? { x: 0, z: Math.round(state.gridSize * 0.48) };
      let entryRoad: { x: number; z: number } | null = null;
      const entryTileB = getBuildingAt(state, ep.x, ep.z);
      if (entryTileB && isWalkableRoadType(entryTileB.type)) {
        entryRoad = ep;
      } else {
        // Fallback only within 3 tiles of entryPoint (never teleport onto disconnected isolated roads!)
        let bestDist = Infinity;
        for (let dz = -3; dz <= 3; dz++) {
          for (let dx = -3; dx <= 3; dx++) {
            const tx = ep.x + dx;
            const tz = ep.z + dz;
            if (!inBounds(tx, tz, state.gridSize)) continue;
            const nb = getBuildingAt(state, tx, tz);
            if (nb && isWalkableRoadType(nb.type)) {
              const d = Math.abs(dx) + Math.abs(dz);
              if (d < bestDist) {
                bestDist = d;
                entryRoad = { x: tx, z: tz };
              }
            }
          }
        }
      }

      if (entryRoad) {
        const reachable = findReachableOpenHouse(state, entryRoad.x, entryRoad.z, byId);
        if (reachable.target && reachable.openSlots > 0) {
          const activeImmigrants = state.walkers.filter((w) => w.role === 'immigrant' && !w.koTimer).length;
          const maxConcurrent = Math.min(12, Math.max(2, Math.ceil(reachable.openSlots / 8)));
          if (activeImmigrants < maxConcurrent) {
            const partySize = Math.min(8, Math.max(4, Math.ceil(reachable.openSlots / 4)));
            spawnWalker(state, 'immigrant', entryRoad.x, entryRoad.z, null, {
              speed: 3.1,
              partySize,
              destBuildingId: reachable.target.id,
              destX: reachable.target.x,
              destZ: reachable.target.z,
              stepsRemaining: state.gridSize * 3 + 24,
            });
          }
          state.immigrantSpawnTimer = hasEdict(state, 'grain_dole')
            ? 1.6
            : reachable.hasVacant || reachable.openSlots >= 24
              ? 1.2
              : 2.6;
        } else {
          state.immigrantSpawnTimer = 1.5;
        }
      } else {
        state.immigrantSpawnTimer = 1.5;
      }
    }
  }

  // Ensure garrisoned cohorts have visible patrolling soldiers matching their unit type
  const levyBonus = hasEdict(state, 'legion_levy') ? 1.18 : 1.0;
  for (const cohort of state.cohorts) {
    if (cohort.status === 'campaign' || cohort.soldiers <= 0) continue;
    const fort = state.buildings.find((b) => b.id === cohort.fortId);
    if (!fort) continue;
    const spec = COHORT_SPECS[cohort.type];
    const existing = state.walkers.filter((w) => w.cohortId === cohort.id && !w.koTimer);
    // Migrate legacy saves where all cohorts spawned as 'legionary'
    for (const ew of existing) {
      if (ew.role !== spec.walkerRole) {
        ew.role = spec.walkerRole;
      }
    }
    const desiredVisualSoldiers = Math.min(3, Math.ceil(cohort.soldiers / 5));
    if (existing.length < desiredVisualSoldiers) {
      const offset = existing.length * 0.7 - 0.7;
      const marsMult = state.gods.mars.mood >= 70 ? 1.15 : state.gods.mars.mood < 30 ? 0.88 : 1;
      const formationSpd =
        spec.baseSpeed *
        (cohort.formation === 'skirmish'
          ? 1.18
          : cohort.formation === 'wedge'
            ? cohort.type === 'equites'
              ? 1.15
              : 1.05
            : 0.85);
      spawnWalker(
        state,
        spec.walkerRole,
        Math.min(state.gridSize - 1, Math.max(0, fort.x + offset)),
        Math.min(state.gridSize - 1, Math.max(0, fort.z + 1)),
        fort.id,
        {
          cohortId: cohort.id,
          speed: formationSpd,
          hp: spec.baseHp + cohort.experience,
          maxHp: spec.baseHp + cohort.experience,
          attack: spec.baseAttack * marsMult * levyBonus,
          chargeReady: 0,
        },
      );
    }
  }

  // Watchtower (1×1 light) & Ballista Tower (2×2 heavy) defense against land raiders, siege rams, imperial legions, and naval pirate galleys
  const activeHostiles = state.walkers.filter((w) => isHostileRole(w.role) && !w.koTimer);
  const activePirates = (state.maritime ?? []).filter((m) => m.kind === 'pirate_galley' && (m.hp ?? 100) > 0);
  if (activeHostiles.length > 0 || activePirates.length > 0) {
    for (const b of state.buildings) {
      if ((b.type !== 'watchtower' && b.type !== 'ballista_tower') || b.workers < 2 || b.onFire) continue;
      b.walkerCooldown -= dt;
      if (b.walkerCooldown > 0) continue;
      const isHeavy = b.type === 'ballista_tower';
      const towerStaff = Math.max(0.35, getBuildingStaffRatio(b));
      const originX = isHeavy ? b.x + 0.5 : b.x;
      const originZ = isHeavy ? b.z + 0.5 : b.z;
      const landRange = isHeavy ? 9.5 : 6.2;
      const pirateRange = isHeavy ? 10.5 : 7.2;
      const landDmg = isHeavy ? 44 : 20;
      const pirateDmg = isHeavy ? 48 : 22;
      const baseCd = isHeavy ? 1.15 : 1.65;
      const projKind = isHeavy ? 'heavy_ballista' : 'ballista';
      const target = activeHostiles.find(
        (r) => !r.koTimer && r.hp > 0 && Math.hypot(r.x - originX, r.z - originZ) <= landRange,
      );
      if (target) {
        target.hp -= landDmg;
        b.walkerCooldown = baseCd / towerStaff;
        if (isHeavy) b.ballistaYaw = Math.atan2(target.x - originX, target.z - originZ);
        state.combatProjectiles.push({
          id: `proj_${state.nextEntitySeq++}`,
          fromX: originX,
          fromZ: originZ,
          toX: target.x,
          toZ: target.z,
          progress: 0,
          kind: projKind,
        });
        if (target.hp <= 0) target.koTimer = 0.45;
      } else if (activePirates.length > 0) {
        const pirate = activePirates.find(
          (p) => (p.hp ?? 100) > 0 && Math.hypot(p.x - originX, p.z - originZ) <= pirateRange,
        );
        if (pirate) {
          pirate.hp = (pirate.hp ?? 100) - pirateDmg;
          b.walkerCooldown = baseCd / towerStaff;
          if (isHeavy) b.ballistaYaw = Math.atan2(pirate.x - originX, pirate.z - originZ);
          state.combatProjectiles.push({
            id: `proj_${state.nextEntitySeq++}`,
            fromX: originX,
            fromZ: originZ,
            toX: pirate.x,
            toZ: pirate.z,
            progress: 0,
            kind: projKind,
          });
          if (pirate.hp <= 0) {
            state.denarii += 90;
            state.ratings.peace = Math.min(100, state.ratings.peace + 6);
            pushChronicle(
              state,
              'military',
              `${isHeavy ? 'Ballista Tower' : 'Coastal Watchtower'} sank a Pirate Galley! +90 Dn salvage & +6 Peace.`,
            );
          }
        }
      }
    }
  }

  // Ensure staffed 2×2 Ballista Towers deploy patrolling Rampart Sentinels along connected walls
  for (const b of state.buildings) {
    if (b.type !== 'ballista_tower' || b.workers < 2 || b.onFire) continue;
    const desiredSentinels = b.workers >= 6 ? 2 : 1;
    const existingSentinels = state.walkers.filter(
      (w) => w.role === 'sentinel' && w.homeBuildingId === b.id && !w.koTimer,
    );
    if (existingSentinels.length < desiredSentinels) {
      const idx = existingSentinels.length;
      const sx = idx === 0 ? b.x : b.x + 1;
      const sz = idx === 0 ? b.z : b.z + 1;
      spawnWalker(state, 'sentinel', sx, sz, b.id, {
        stepsRemaining: 24,
      });
    } else if (existingSentinels.length > desiredSentinels) {
      const excessIds = new Set(
        existingSentinels.slice(desiredSentinels).map((w) => w.id),
      );
      state.walkers = state.walkers.filter((w) => !excessIds.has(w.id));
    }
  }

  // Advance every walker safely over a snapshot so enemy razing or despawns never invalidate loop indices
  const walkerSnapshot = state.walkers.slice();
  const removeWalker = (target: WalkerEntity) => {
    const idx = state.walkers.indexOf(target);
    if (idx !== -1) state.walkers.splice(idx, 1);
  };
  for (const w of walkerSnapshot) {
    if (!state.walkers.includes(w)) continue;
    if (w.koTimer !== undefined) {
      w.koTimer -= dt;
      if (w.koTimer <= 0) removeWalker(w);
      continue;
    }

    w.attackCooldown = Math.max(0, w.attackCooldown - dt);

    // Classic Caesar 3 Prefect Vigiles: arrest rioters AND engage nearby enemy soldiers in limited melee combat!
    if (w.role === 'prefect') {
      const nearbyRioter = state.walkers.find(
        (other) => other.role === 'rioter' && !other.koTimer && Math.hypot(other.x - w.x, other.z - w.z) < 1.6,
      );
      if (nearbyRioter) {
        nearbyRioter.koTimer = 0.4;
        state.ratings.peace = Math.min(100, state.ratings.peace + 2);
        pushChronicle(state, 'civic', 'Prefect Vigiles arrested a street rioter and restored order!');
      }

      const nearbyHostile = state.walkers.find(
        (other) => isHostileRole(other.role) && !other.koTimer && Math.hypot(other.x - w.x, other.z - w.z) < 2.6,
      );
      if (nearbyHostile) {
        const hDist = Math.hypot(nearbyHostile.x - w.x, nearbyHostile.z - w.z);
        if (hDist < 1.25) {
          w.state = 'fighting';
          if (w.attackCooldown <= 0) {
            const prefectAtk = w.attack > 0 ? w.attack : 8;
            nearbyHostile.hp -= prefectAtk;
            w.attackCooldown = 1.05;
            if (nearbyHostile.hp <= 0) {
              nearbyHostile.koTimer = 0.45;
              state.ratings.peace = Math.min(100, state.ratings.peace + 2);
              pushChronicle(state, 'military', 'Brave Prefecture Vigiles felled an enemy raider in street combat!');
            }
          }
        } else {
          w.state = 'fighting';
          w.targetX = nearbyHostile.x;
          w.targetZ = nearbyHostile.z;
          w.x += ((nearbyHostile.x - w.x) / hDist) * w.speed * dt;
          w.z += ((nearbyHostile.z - w.z) / hDist) * w.speed * dt;
        }
        continue;
      }
    }

    if (isHostileRole(w.role)) {
      // 1. Engage nearby cohort soldiers or brave Prefects first!
      const nearbyDefender =
        state.walkers.find(
          (other) => isCohortSoldierRole(other.role) && !other.koTimer && Math.hypot(other.x - w.x, other.z - w.z) < 1.25,
        ) ??
        state.walkers.find(
          (other) => other.role === 'prefect' && !other.koTimer && Math.hypot(other.x - w.x, other.z - w.z) < 1.25,
        );
      if (nearbyDefender) {
        w.state = 'fighting';
        if (w.attackCooldown <= 0) {
          const coh = isCohortSoldierRole(nearbyDefender.role)
            ? state.cohorts.find((c) => c.id === nearbyDefender.cohortId)
            : undefined;
          const dmgReduction =
            coh?.formation === 'testudo'
              ? coh.type === 'hastati'
                ? 0.7
                : 0.85
              : coh?.type === 'velites' && coh.formation === 'skirmish'
                ? 0.9
                : 1.0;
          nearbyDefender.hp -= w.attack * dmgReduction;
          w.attackCooldown = 1.1;
          if (nearbyDefender.hp <= 0) {
            nearbyDefender.koTimer = 0.45;
            if (coh) coh.soldiers = Math.max(0, coh.soldiers - 3);
          }
        }
        continue;
      }

      const targetBuilding =
        state.buildings.find((b) => b.type === 'senate') ??
        state.buildings.find((b) => b.type === 'house') ??
        state.buildings.find((b) => b.type !== 'ruins');
      if (!targetBuilding) continue;

      const dx = targetBuilding.x - w.x;
      const dz = targetBuilding.z - w.z;
      const dist = Math.hypot(dx, dz);

      // 2. Check if a Fortified Wall or Gatehouse blocks the step ahead!
      const stepX = w.x + (dx / Math.max(0.01, dist)) * Math.min(dist, 0.85);
      const stepZ = w.z + (dz / Math.max(0.01, dist)) * Math.min(dist, 0.85);
      const blockingWall = getBuildingAt(state, Math.round(stepX), Math.round(stepZ));
      if (
        blockingWall &&
        (blockingWall.type === 'wall' || blockingWall.type === 'gatehouse' || blockingWall.type === 'ballista_tower')
      ) {
        w.state = 'fighting';
        if (w.attackCooldown <= 0) {
          const siegeDmg = w.role === 'siege_ram' ? w.attack * 2.1 : w.attack;
          blockingWall.hp -= siegeDmg;
          w.attackCooldown = 1.25;
          if (blockingWall.hp <= 0) {
            destroyBuildingByEnemy(state, blockingWall, false);
            pushChronicle(state, 'military', `Attackers breached a ${BUILDINGS[blockingWall.type].name}!`);
          }
        }
        continue;
      }

      if (dist < 1.1) {
        w.state = 'fighting';
        if (w.attackCooldown <= 0) {
          targetBuilding.hp -= w.role === 'siege_ram' ? 22 : 12;
          if (!FIREPROOF_BUILDINGS.has(targetBuilding.type) && BUILDINGS[targetBuilding.type].fireRiskRate > 0) {
            targetBuilding.fireRisk = Math.min(100, targetBuilding.fireRisk + 18);
          }
          state.ratings.peace = Math.max(10, state.ratings.peace - 2);
          w.attackCooldown = 1.4;
          if (targetBuilding.hp <= 0) {
            destroyBuildingByEnemy(state, targetBuilding, true);
            pushChronicle(state, 'military', `Enemy forces razed a ${BUILDINGS[targetBuilding.type].name}!`);
          }
        }
      } else {
        w.state = 'roaming';
        w.targetX = targetBuilding.x;
        w.targetZ = targetBuilding.z;
        w.x += (dx / dist) * w.speed * dt;
        w.z += (dz / dist) * w.speed * dt;
      }
      continue;
    }

    if (isCohortSoldierRole(w.role)) {
      const coh = state.cohorts.find((c) => c.id === w.cohortId);
      const cohortType: CohortType =
        coh?.type ??
        (w.role === 'eques'
          ? 'equites'
          : w.role === 'sagittarius'
            ? 'sagittarii'
            : w.role === 'veles'
              ? 'velites'
              : 'hastati');
      const spec = COHORT_SPECS[cohortType];
      const detectRange = cohortType === 'equites' ? 13 : cohortType === 'sagittarii' ? 11.5 : 10;

      let nearestEnemy: WalkerEntity | null = null;
      let bestDist = Infinity;
      for (const r of state.walkers) {
        if ((!isHostileRole(r.role) && r.role !== 'rioter') || r.koTimer) continue;
        const d = Math.hypot(r.x - w.x, r.z - w.z);
        if (d < bestDist) {
          bestDist = d;
          nearestEnemy = r;
        }
      }

      const moveSpd = coh
        ? spec.baseSpeed *
          (coh.formation === 'skirmish'
            ? 1.18
            : coh.formation === 'wedge'
              ? cohortType === 'equites'
                ? 1.15
                : 1.05
              : 0.85)
        : w.speed;

      if (nearestEnemy && bestDist < detectRange) {
        if (spec.projectileKind) {
          // Ranged units: Sagittarii (long bow) & Velites (mid-range javelin)
          const effectiveRange = spec.attackRange + (coh?.formation === 'skirmish' ? 0.6 : 0);
          const kiteDist = cohortType === 'sagittarii' ? 2.6 : 1.8;
          if (coh?.formation === 'skirmish' && bestDist < kiteDist && w.attackCooldown > 0.25) {
            const safeDist = Math.max(0.01, bestDist);
            const rx = (w.x - nearestEnemy.x) / safeDist;
            const rz = (w.z - nearestEnemy.z) / safeDist;
            const nextX = Math.max(1, Math.min(state.gridSize - 2, w.x + rx * moveSpd * dt));
            const nextZ = Math.max(1, Math.min(state.gridSize - 2, w.z + rz * moveSpd * dt));
            w.state = 'rallying';
            w.targetX = nextX;
            w.targetZ = nextZ;
            w.x = nextX;
            w.z = nextZ;
          } else if (bestDist <= effectiveRange) {
            w.state = 'fighting';
            w.targetX = nearestEnemy.x;
            w.targetZ = nearestEnemy.z;
            if (w.attackCooldown <= 0) {
              if (bestDist > 1.35) {
                state.combatProjectiles.push({
                  id: `proj_${state.nextEntitySeq++}`,
                  fromX: w.x,
                  fromZ: w.z,
                  toX: nearestEnemy.x,
                  toZ: nearestEnemy.z,
                  progress: 0,
                  kind: spec.projectileKind,
                });
                const formMult =
                  coh?.formation === 'skirmish' ? 1.12 : coh?.formation === 'wedge' ? 1.08 : 1.0;
                const ramMult =
                  nearestEnemy.role === 'siege_ram' && cohortType === 'sagittarii' ? 1.2 : 1.0;
                nearestEnemy.hp -= w.attack * formMult * ramMult;
                w.attackCooldown = spec.attackCooldown;
              } else {
                // Point-blank melee fallback
                nearestEnemy.hp -= w.attack * 0.72;
                w.attackCooldown = 1.05;
              }
              if (nearestEnemy.hp <= 0) {
                nearestEnemy.koTimer = 0.45;
                state.ratings.peace = Math.min(100, state.ratings.peace + 3);
                if (coh) coh.experience = Math.min(100, coh.experience + 4);
              }
            }
          } else {
            w.state = 'rallying';
            w.targetX = nearestEnemy.x;
            w.targetZ = nearestEnemy.z;
            const dx = nearestEnemy.x - w.x;
            const dz = nearestEnemy.z - w.z;
            w.x += (dx / bestDist) * moveSpd * dt;
            w.z += (dz / bestDist) * moveSpd * dt;
          }
        } else {
          // Melee units: Hastati heavy shield line & Equites shock cavalry
          if (bestDist < spec.attackRange) {
            w.state = 'fighting';
            w.targetX = nearestEnemy.x;
            w.targetZ = nearestEnemy.z;
            if (w.attackCooldown <= 0) {
              const wedgeMult = coh?.formation === 'wedge' ? 1.25 : 1.0;
              // Flanking bonus (+40% for Equites, +25% for infantry) when another defender engages this enemy
              const isFlanked = state.walkers.some(
                (ally) =>
                  ally.id !== w.id &&
                  !ally.koTimer &&
                  (isCohortSoldierRole(ally.role) || ally.role === 'prefect') &&
                  Math.hypot(ally.x - nearestEnemy!.x, ally.z - nearestEnemy!.z) < 1.85,
              );
              const flankMult = isFlanked ? (cohortType === 'equites' ? 1.4 : 1.25) : 1.0;
              const chargeMult =
                cohortType === 'equites' && (w.chargeReady ?? 0) >= 2.2 ? 1.5 : 1.0;
              if (chargeMult > 1) w.chargeReady = 0;
              nearestEnemy.hp -= w.attack * wedgeMult * flankMult * chargeMult;
              w.attackCooldown = spec.attackCooldown;
              if (nearestEnemy.hp <= 0) {
                nearestEnemy.koTimer = 0.45;
                state.ratings.peace = Math.min(100, state.ratings.peace + 3);
                if (coh) coh.experience = Math.min(100, coh.experience + 4);
              }
            }
          } else {
            w.state = 'rallying';
            w.targetX = nearestEnemy.x;
            w.targetZ = nearestEnemy.z;
            const dx = nearestEnemy.x - w.x;
            const dz = nearestEnemy.z - w.z;
            w.x += (dx / bestDist) * moveSpd * dt;
            w.z += (dz / bestDist) * moveSpd * dt;
            if (cohortType === 'equites') {
              w.chargeReady = Math.min(4, (w.chargeReady ?? 0) + moveSpd * dt);
            }
          }
        }
      } else {
        w.chargeReady = 0;
        const anchor = coh?.targetPos ?? state.rallyPoint ?? {
          x: state.buildings.find((b) => b.id === w.homeBuildingId)?.x ?? 15,
          z: (state.buildings.find((b) => b.id === w.homeBuildingId)?.z ?? 10) + 1,
        };
        const slotIdx = (parseInt(w.id.replace(/\D/g, ''), 10) || 0) % 3;
        const slotSpacing = cohortType === 'equites' ? 1.05 : 0.75;
        const goalX = anchor.x + (slotIdx - 1) * slotSpacing;
        const goalZ = anchor.z + ((slotIdx % 2) * 0.5 - 0.25);
        const dx = goalX - w.x;
        const dz = goalZ - w.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.15) {
          w.state = 'rallying';
          w.targetX = goalX;
          w.targetZ = goalZ;
          w.x += (dx / dist) * moveSpd * 0.85 * dt;
          w.z += (dz / dist) * moveSpd * 0.85 * dt;
        } else {
          w.state = 'roaming';
        }
      }
      continue;
    }

    // Rampart Sentinels patrol connected walls, gatehouses, and 2×2 Ballista Towers & hurl elevated javelins
    if (w.role === 'sentinel') {
      const n = state.gridSize;
      const home = w.homeBuildingId ? byId.get(w.homeBuildingId) : null;
      const isRampartTile = (gx: number, gz: number): boolean => {
        if (!inBounds(gx, gz, n)) return false;
        const bid = state.tiles[tileIndex(gx, gz, n)].buildingId;
        if (!bid) return false;
        const nb = byId.get(bid);
        return Boolean(nb && isRampartBuildingType(nb.type));
      };
      const curX = Math.round(w.x);
      const curZ = Math.round(w.z);
      if (!home || home.onFire || home.workers < 2 || !isRampartTile(curX, curZ)) {
        removeWalker(w);
        continue;
      }

      let nearestEnemy: WalkerEntity | null = null;
      let bestDist = Infinity;
      for (const r of state.walkers) {
        if ((!isHostileRole(r.role) && r.role !== 'rioter') || r.koTimer) continue;
        const d = Math.hypot(r.x - w.x, r.z - w.z);
        if (d < bestDist) {
          bestDist = d;
          nearestEnemy = r;
        }
      }

      if (nearestEnemy && bestDist <= 5.2) {
        w.state = 'fighting';
        w.targetX = nearestEnemy.x;
        w.targetZ = nearestEnemy.z;
        if (w.attackCooldown <= 0) {
          state.combatProjectiles.push({
            id: `proj_${state.nextEntitySeq++}`,
            fromX: w.x,
            fromZ: w.z,
            toX: nearestEnemy.x,
            toZ: nearestEnemy.z,
            progress: 0,
            kind: 'javelin',
            fromYOffset: 1.88 + 0.68,
          });
          nearestEnemy.hp -= w.attack;
          w.attackCooldown = 1.15;
          if (nearestEnemy.hp <= 0) {
            nearestEnemy.koTimer = 0.45;
            state.ratings.peace = Math.min(100, state.ratings.peace + 2);
          }
        }
        continue;
      }

      w.state = 'roaming';
      const tx = Math.round(w.targetX);
      const tz = Math.round(w.targetZ);
      const dxS = w.targetX - w.x;
      const dzS = w.targetZ - w.z;
      const distS = Math.hypot(dxS, dzS);
      if (distS > 0.08 && isRampartTile(tx, tz)) {
        const step = Math.min(distS, w.speed * dt);
        w.x += (dxS / distS) * step;
        w.z += (dzS / distS) * step;
        continue;
      }
      if (!isRampartTile(tx, tz)) {
        w.targetX = curX;
        w.targetZ = curZ;
      }

      w.x = curX;
      w.z = curZ;
      const curIdx = tileIndex(curX, curZ, n);
      w.visitedTiles ??= [];
      if (!w.visitedTiles.includes(curIdx)) w.visitedTiles.push(curIdx);
      w.stepsRemaining -= 1;

      const dirs4: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const homeCx = home.x + 0.5;
      const homeCz = home.z + 0.5;
      let neighbors = dirs4
        .map(([adx, adz]) => ({ x: curX + adx, z: curZ + adz }))
        .filter((p) => isRampartTile(p.x, p.z) && Math.abs(p.x - homeCx) + Math.abs(p.z - homeCz) <= 26);
      if (neighbors.length === 0) {
        w.targetX = curX;
        w.targetZ = curZ;
        continue;
      }
      let unvisited = neighbors.filter((p) => !w.visitedTiles!.includes(tileIndex(p.x, p.z, n)));
      if (w.stepsRemaining <= 0 || unvisited.length === 0) {
        w.visitedTiles = [curIdx];
        w.stepsRemaining = 24;
        unvisited = neighbors;
      }
      let pool = unvisited.filter((p) => !(p.x === w.prevX && p.z === w.prevZ));
      if (pool.length === 0) pool = unvisited;
      const pick = pool[(Math.abs(state.nextEntitySeq + curX * 7 + curZ * 13 + w.stepsRemaining)) % pool.length];
      w.prevX = curX;
      w.prevZ = curZ;
      w.targetX = pick.x;
      w.targetZ = pick.z;
      continue;
    }

    // Standard road-following civic walkers (with roadblock filtering!)
    const dx = w.targetX - w.x;
    const dz = w.targetZ - w.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= w.speed * dt + 0.04) {
      w.x = w.targetX;
      w.z = w.targetZ;
      const isRoamingService =
        !w.feederType &&
        w.role !== 'cart_pusher' &&
        w.role !== 'market_buyer' &&
        w.role !== 'immigrant' &&
        w.role !== 'emigrant' &&
        w.role !== 'labor_seeker';
      if (isRoamingService) {
        const curTileIdx = tileIndex(Math.round(w.x), Math.round(w.z), state.gridSize);
        w.visitedTiles ??= [];
        if (!w.visitedTiles.includes(curTileIdx)) {
          if (w.visitedTiles.length >= 96) w.visitedTiles.shift();
          w.visitedTiles.push(curTileIdx);
        }
      }
      applyWalkerRoadEffect(state, w);
      w.stepsRemaining -= 1;
      if (w.stepsRemaining <= 0) {
        if (
          w.role === 'cart_pusher' &&
          w.cartTask === 'deliver_output' &&
          w.carryingResource &&
          (w.carryingAmount ?? 0) > 0
        ) {
          returnCargoToHome(state, w, w.carryingResource, w.carryingAmount!);
          w.carryingAmount = 0;
        } else {
          rescueMarketBuyerCargo(state, w);
        }
        removeWalker(w);
        continue;
      }
      const next = chooseNextRoadTile(state, w);
      if (next) {
        w.prevX = Math.round(w.x);
        w.prevZ = Math.round(w.z);
        w.targetX = next.x;
        w.targetZ = next.z;
      } else {
        if (
          w.role === 'cart_pusher' &&
          w.cartTask === 'deliver_output' &&
          w.carryingResource &&
          (w.carryingAmount ?? 0) > 0
        ) {
          returnCargoToHome(state, w, w.carryingResource, w.carryingAmount!);
          w.carryingAmount = 0;
        } else {
          rescueMarketBuyerCargo(state, w);
        }
        removeWalker(w);
      }
    } else {
      w.x += (dx / dist) * w.speed * dt;
      w.z += (dz / dist) * w.speed * dt;
    }
  }
}

function stepStorageTransfers(state: GameState): void {
  const storageBuildings = state.buildings.filter(
    (b) => (b.type === 'warehouse' || b.type === 'granary') && b.workers >= 2 && !b.onFire,
  );
  if (storageBuildings.length < 2) return;

  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  let activeTransferCarts = state.walkers.filter((w) => {
    if (w.role !== 'cart_pusher' || w.koTimer || !w.homeBuildingId) return false;
    const hb = byId.get(w.homeBuildingId);
    return Boolean(hb && (hb.type === 'granary' || hb.type === 'warehouse'));
  }).length;
  if (activeTransferCarts >= 12) return;

  for (const src of storageBuildings) {
    if (activeTransferCarts >= 12) break;
    if (!src.localInventory) continue;
    const srcBusy = state.walkers.some(
      (w) => w.role === 'cart_pusher' && w.homeBuildingId === src.id && !w.koTimer,
    );
    if (srcBusy) continue;
    for (const res of RESOURCE_LIST) {
      const srcAmt = src.localInventory[res] ?? 0;
      if (srcAmt < 2) continue;
      const isFood = RESOURCES[res].isFood;
      const srcOrder = src.storageOrders?.[res] ?? 'accept';
      const reachable = findRoadReachableBuilding(state, src, MAX_LOGISTICS_WALK_STEPS, byId, (d) => {
        if (d.id === src.id || d.onFire || d.workers < 2) return false;
        if (isFood ? d.type !== 'granary' : d.type !== 'warehouse') return false;
        const dOrder = d.storageOrders?.[res] ?? 'accept';
        const cap = BUILDINGS[d.type].storageCapacity ?? 60;
        if (getWarehouseTotalUnits(d) >= cap) return false;
        if (srcOrder === 'empty') return dOrder === 'accept' || dOrder === 'get';
        return dOrder === 'get' && srcOrder !== 'get';
      });
      if (!reachable) continue;
      const dest = reachable.building;
      const destCap = BUILDINGS[dest.type].storageCapacity ?? 60;
      const room = Math.max(0, destCap - getWarehouseTotalUnits(dest));
      const move = Math.min(4, srcAmt, room);
      if (move <= 0) continue;
      src.localInventory[res] = srcAmt - move;
      state.stockpile[res] = Math.max(0, (state.stockpile[res] ?? 0) - move);
      const dOff = ((dest.size ?? 1) - 1) * 0.5;
      spawnWalker(state, 'cart_pusher', reachable.startRoad.x, reachable.startRoad.z, src.id, {
        carryingResource: res,
        carryingAmount: move,
        cartTask: 'deliver_output',
        destX: dest.x + dOff,
        destZ: dest.z + dOff,
        destBuildingId: dest.id,
        stepsRemaining: Math.max(24, reachable.steps + 14),
        thought: `Hauling ${move} ${RESOURCES[res].name} by road from (${src.x},${src.z}) to (${dest.x},${dest.z}).`,
      });
      activeTransferCarts++;
      break;
    }
  }
}

/**
 * Authentic Caesar III: 4 adjacent 1×1 Gardens merge into a 2×2 Grand Peristyle Garden,
 * and 4 adjacent 1×1 Plazas (same elevation, no aqueduct/bridge ramp) merge into a 2×2 Grand Forum Plaza!
 */
/**
 * Classic Caesar III: 4 adjacent 1×1 Walls at matching elevation (no aqueduct/ramp)
 * merge into a single 2×2 Thick Wall Bastion eligible for 2×2 Ballista Towers!
 */
export function tryMergeWalls(state: GameState): boolean {
  let mergedAny = false;
  const n = state.gridSize;
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const b00 = getBuildingAt(state, x, z);
      const b10 = getBuildingAt(state, x + 1, z);
      const b01 = getBuildingAt(state, x, z + 1);
      const b11 = getBuildingAt(state, x + 1, z + 1);
      if (!b00 || !b10 || !b01 || !b11) continue;
      const group = [b00, b10, b01, b11];
      if (new Set(group.map((b) => b.id)).size !== 4) continue;
      if (!group.every((b) => b.type === 'wall' && (b.size ?? 1) === 1)) continue;

      const t00 = state.tiles[tileIndex(x, z, n)];
      const t10 = state.tiles[tileIndex(x + 1, z, n)];
      const t01 = state.tiles[tileIndex(x, z + 1, n)];
      const t11 = state.tiles[tileIndex(x + 1, z + 1, n)];
      const baseElev = t00.elevation;
      if (![t00, t10, t01, t11].every((t) => Math.abs(t.elevation - baseElev) <= 0.08 && !t.hasAqueduct && t.terrain !== 'ramp')) {
        continue;
      }

      b00.size = 2;
      b00.maxHp = 620;
      b00.hp = Math.min(620, Math.round((b00.hp + b10.hp + b01.hp + b11.hp) * 0.65));
      const removeIds = new Set([b10.id, b01.id, b11.id]);
      state.buildings = state.buildings.filter((b) => !removeIds.has(b.id));
      t10.buildingId = b00.id;
      t01.buildingId = b00.id;
      t11.buildingId = b00.id;
      mergedAny = true;
    }
  }
  return mergedAny;
}

export function tryMergeBridges(state: GameState): boolean {
  let mergedAny = false;
  const n = state.gridSize;

  // Pass 1: Upgrade any 2×2 water block of identical bridge type (including existing 2×1/1×2 spans) into a 2×2 bridge
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const unique = new Map<string, BuildingEntity>();
      let targetType: BuildingType | null = null;
      let valid = true;
      for (let dz = 0; dz < 2 && valid; dz++) {
        for (let dx = 0; dx < 2; dx++) {
          const t = state.tiles[tileIndex(x + dx, z + dz, n)];
          if (t.terrain !== 'water' || t.hasAqueduct) {
            valid = false;
            break;
          }
          const b = getBuildingAt(state, x + dx, z + dz);
          if (!b || !BRIDGE_TYPES.has(b.type)) {
            valid = false;
            break;
          }
          if (targetType === null) targetType = b.type;
          else if (b.type !== targetType) {
            valid = false;
            break;
          }
          if (!unique.has(b.id)) {
            const fp = getBuildingFootprint(b);
            if (fp.w * fp.d >= 4 || b.x < x || b.z < z || b.x + fp.w > x + 2 || b.z + fp.d > z + 2) {
              valid = false;
              break;
            }
            unique.set(b.id, b);
          }
        }
      }
      if (!valid || unique.size < 2) continue;

      const anchor = getBuildingAt(state, x, z)!;
      anchor.x = x;
      anchor.z = z;
      anchor.size = 2;
      anchor.sizeX = undefined;
      anchor.sizeZ = undefined;
      const removeIds = new Set<string>();
      for (const id of unique.keys()) {
        if (id !== anchor.id) removeIds.add(id);
      }
      state.buildings = state.buildings.filter((b) => !removeIds.has(b.id));
      for (let dz = 0; dz < 2; dz++) {
        for (let dx = 0; dx < 2; dx++) {
          state.tiles[tileIndex(x + dx, z + dz, n)].buildingId = anchor.id;
        }
      }
      mergedAny = true;
    }
  }

  // Pass 2: Merge side-by-side 1×1 bridges of the same type perpendicular to their crossing axis into 2×1 (NS) or 1×2 (EW)
  // Never merges two end-to-end single-lane tiles crossing a river or a narrow canal!
  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  const scoreEdgeTile = (
    nx: number,
    nz: number,
    excludeA: string,
    excludeB: string,
  ): { total: number; built: number } => {
    if (!inBounds(nx, nz, n)) return { total: 0, built: 0 };
    const nt = state.tiles[tileIndex(nx, nz, n)];
    const nb = nt.buildingId ? byId.get(nt.buildingId) : null;
    if (nb && nb.id !== excludeA && nb.id !== excludeB) {
      if (BRIDGE_TYPES.has(nb.type)) return { total: 10, built: 10 };
      if (nb.type === 'road' || nb.type === 'plaza' || nb.type === 'gatehouse' || nb.type === 'roadblock') {
        return { total: 6, built: 6 };
      }
    }
    if (nt.terrain !== 'water') return { total: 2, built: 0 };
    return { total: 0, built: 0 };
  };

  // Horizontal side-by-side 2×1 (spans N–S across Z)
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n - 1; x++) {
      const t0 = state.tiles[tileIndex(x, z, n)];
      const t1 = state.tiles[tileIndex(x + 1, z, n)];
      if (t0.terrain !== 'water' || t1.terrain !== 'water' || t0.hasAqueduct || t1.hasAqueduct) continue;
      const b0 = t0.buildingId ? byId.get(t0.buildingId) : null;
      const b1 = t1.buildingId ? byId.get(t1.buildingId) : null;
      if (!b0 || !b1 || b0.id === b1.id || b0.type !== b1.type || !BRIDGE_TYPES.has(b0.type)) continue;
      const fp0 = getBuildingFootprint(b0);
      const fp1 = getBuildingFootprint(b1);
      if (fp0.w !== 1 || fp0.d !== 1 || fp1.w !== 1 || fp1.d !== 1) continue;

      const n0 = scoreEdgeTile(x, z - 1, b0.id, b1.id);
      const n1 = scoreEdgeTile(x + 1, z - 1, b0.id, b1.id);
      const s0 = scoreEdgeTile(x, z + 1, b0.id, b1.id);
      const s1 = scoreEdgeTile(x + 1, z + 1, b0.id, b1.id);
      const w0 = scoreEdgeTile(x - 1, z, b0.id, b1.id);
      const e1 = scoreEdgeTile(x + 2, z, b0.id, b1.id);

      // Both lanes must participate in the N–S crossing, with at least one full 2-lane edge supported
      const bothLanesNS =
        (n0.total > 0 || s0.total > 0) &&
        (n1.total > 0 || s1.total > 0) &&
        ((n0.total > 0 && n1.total > 0) || (s0.total > 0 && s1.total > 0));
      if (!bothLanesNS) continue;

      const nTotal = n0.total + n1.total;
      const sTotal = s0.total + s1.total;
      const nsScore = nTotal + sTotal + (nTotal > 0 && sTotal > 0 ? 10 : 0);
      const ewScore = w0.total + e1.total + (w0.total > 0 && e1.total > 0 ? 5 : 0);
      if (nsScore <= ewScore) continue;

      // If BOTH narrow E & W ends touch shore/road/bridge, require stronger built N–S road/bridge evidence
      // so a single-lane E–W bridge in a narrow canal never falsely merges into a 2×1 N–S span!
      const nsBuilt = n0.built + n1.built + s0.built + s1.built;
      const ewBuilt = w0.built + e1.built;
      if (w0.total > 0 && e1.total > 0 && nsBuilt <= ewBuilt) continue;

      b0.size = 1;
      b0.sizeX = 2;
      b0.sizeZ = 1;
      t1.buildingId = b0.id;
      byId.delete(b1.id);
      state.buildings = state.buildings.filter((b) => b.id !== b1.id);
      mergedAny = true;
    }
  }

  // Vertical side-by-side 1×2 (spans E–W across X)
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n; x++) {
      const t0 = state.tiles[tileIndex(x, z, n)];
      const t1 = state.tiles[tileIndex(x, z + 1, n)];
      if (t0.terrain !== 'water' || t1.terrain !== 'water' || t0.hasAqueduct || t1.hasAqueduct) continue;
      const b0 = t0.buildingId ? byId.get(t0.buildingId) : null;
      const b1 = t1.buildingId ? byId.get(t1.buildingId) : null;
      if (!b0 || !b1 || b0.id === b1.id || b0.type !== b1.type || !BRIDGE_TYPES.has(b0.type)) continue;
      const fp0 = getBuildingFootprint(b0);
      const fp1 = getBuildingFootprint(b1);
      if (fp0.w !== 1 || fp0.d !== 1 || fp1.w !== 1 || fp1.d !== 1) continue;

      const e0 = scoreEdgeTile(x + 1, z, b0.id, b1.id);
      const e1 = scoreEdgeTile(x + 1, z + 1, b0.id, b1.id);
      const w0 = scoreEdgeTile(x - 1, z, b0.id, b1.id);
      const w1 = scoreEdgeTile(x - 1, z + 1, b0.id, b1.id);
      const n0 = scoreEdgeTile(x, z - 1, b0.id, b1.id);
      const s1 = scoreEdgeTile(x, z + 2, b0.id, b1.id);

      const bothLanesEW =
        (e0.total > 0 || w0.total > 0) &&
        (e1.total > 0 || w1.total > 0) &&
        ((e0.total > 0 && e1.total > 0) || (w0.total > 0 && w1.total > 0));
      if (!bothLanesEW) continue;

      const eTotal = e0.total + e1.total;
      const wTotal = w0.total + w1.total;
      const ewScore = eTotal + wTotal + (eTotal > 0 && wTotal > 0 ? 10 : 0);
      const nsScore = n0.total + s1.total + (n0.total > 0 && s1.total > 0 ? 5 : 0);
      if (ewScore <= nsScore) continue;

      const ewBuilt = e0.built + e1.built + w0.built + w1.built;
      const nsBuilt = n0.built + s1.built;
      if (n0.total > 0 && s1.total > 0 && ewBuilt <= nsBuilt) continue;

      b0.size = 1;
      b0.sizeX = 1;
      b0.sizeZ = 2;
      t1.buildingId = b0.id;
      byId.delete(b1.id);
      state.buildings = state.buildings.filter((b) => b.id !== b1.id);
      mergedAny = true;
    }
  }

  return mergedAny;
}

export function tryMergeGardensAndPlazas(state: GameState): boolean {
  let mergedAny = false;
  const n = state.gridSize;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const touchesBridge = (tx: number, tz: number): boolean =>
    dirs.some(([dx, dz]) => {
      const nb = getBuildingAt(state, tx + dx, tz + dz);
      return Boolean(nb && BRIDGE_TYPES.has(nb.type));
    });

  // Gardens auto-merge with priority 3×3 > 2×2 > 2×1 / 1×2, allowing smaller gardens
  // fully contained inside a larger garden block to upgrade seamlessly into 2×2 or 3×3!
  const mergeGardenWindows = (winW: number, winD: number): void => {
    const targetArea = winW * winD;
    for (let z = 0; z <= n - winD; z++) {
      for (let x = 0; x <= n - winW; x++) {
        const baseElev = state.tiles[tileIndex(x, z, n)].elevation;
        const unique = new Map<string, BuildingEntity>();
        let valid = true;
        for (let dz = 0; dz < winD && valid; dz++) {
          for (let dx = 0; dx < winW; dx++) {
            const t = state.tiles[tileIndex(x + dx, z + dz, n)];
            if (Math.abs(t.elevation - baseElev) > 0.08 || t.hasAqueduct || t.terrain === 'ramp') {
              valid = false;
              break;
            }
            const gb = t.buildingId ? getBuildingAt(state, x + dx, z + dz) : null;
            if (!gb || gb.type !== 'garden') {
              valid = false;
              break;
            }
            if (!unique.has(gb.id)) {
              const fp = getBuildingFootprint(gb);
              const area = fp.w * fp.d;
              if (
                area >= targetArea ||
                gb.x < x ||
                gb.z < z ||
                gb.x + fp.w > x + winW ||
                gb.z + fp.d > z + winD
              ) {
                valid = false;
                break;
              }
              unique.set(gb.id, gb);
            }
          }
        }
        if (!valid || unique.size < 2) continue;

        const anchor = getBuildingAt(state, x, z)!;
        anchor.x = x;
        anchor.z = z;
        if (winW === winD) {
          anchor.size = winW;
          anchor.sizeX = undefined;
          anchor.sizeZ = undefined;
        } else {
          anchor.size = 1;
          anchor.sizeX = winW;
          anchor.sizeZ = winD;
        }
        const removeIds = new Set<string>();
        for (const id of unique.keys()) {
          if (id !== anchor.id) removeIds.add(id);
        }
        state.buildings = state.buildings.filter((b) => !removeIds.has(b.id));
        for (let dz = 0; dz < winD; dz++) {
          for (let dx = 0; dx < winW; dx++) {
            state.tiles[tileIndex(x + dx, z + dz, n)].buildingId = anchor.id;
          }
        }
        mergedAny = true;
      }
    }
  };

  mergeGardenWindows(3, 3);
  mergeGardenWindows(2, 2);
  mergeGardenWindows(2, 1);
  mergeGardenWindows(1, 2);

  // Plazas auto-merge into 2×2 Grand Plazas when none of the 4 tiles touches a bridge
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const b00 = getBuildingAt(state, x, z);
      const b10 = getBuildingAt(state, x + 1, z);
      const b01 = getBuildingAt(state, x, z + 1);
      const b11 = getBuildingAt(state, x + 1, z + 1);
      if (!b00 || !b10 || !b01 || !b11) continue;
      const group = [b00, b10, b01, b11];
      if (new Set(group.map((b) => b.id)).size !== 4) continue;
      if (!group.every((b) => b.type === 'plaza' && (b.size ?? 1) === 1)) continue;

      const t00 = state.tiles[tileIndex(x, z, n)];
      const t10 = state.tiles[tileIndex(x + 1, z, n)];
      const t01 = state.tiles[tileIndex(x, z + 1, n)];
      const t11 = state.tiles[tileIndex(x + 1, z + 1, n)];
      const tiles4 = [t00, t10, t01, t11];
      const baseElev = t00.elevation;
      if (!tiles4.every((t) => Math.abs(t.elevation - baseElev) <= 0.08 && !t.hasAqueduct && t.terrain !== 'ramp')) {
        continue;
      }
      if (tiles4.some((t) => touchesBridge(t.x, t.z))) {
        continue;
      }

      b00.size = 2;
      const removeIds = new Set([b10.id, b01.id, b11.id]);
      state.buildings = state.buildings.filter((b) => !removeIds.has(b.id));
      t10.buildingId = b00.id;
      t01.buildingId = b00.id;
      t11.buildingId = b00.id;
      mergedAny = true;
    }
  }
  return mergedAny;
}

export function tryMergePatricianEstates(state: GameState): boolean {
  let mergedAny = false;
  const n = state.gridSize;
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const h00 = getBuildingAt(state, x, z);
      const h10 = getBuildingAt(state, x + 1, z);
      const h01 = getBuildingAt(state, x, z + 1);
      const h11 = getBuildingAt(state, x + 1, z + 1);
      if (!h00 || !h10 || !h01 || !h11) continue;
      const group = [h00, h10, h01, h11];
      if (new Set(group.map((h) => h.id)).size !== 4) continue;
      const eligible = group.every((h) => h.type === 'house' && (h.size ?? 1) === 1 && h.houseTier >= PATRICIAN_MIN_TIER);
      if (!eligible) continue;

      // Merge 4 adjacent Grand Insulae/Villas into a single 2x2 Patrician Estate!
      const maxTier = Math.max(...group.map((h) => h.houseTier));
      h00.size = 2;
      h00.houseTier = Math.min(MAX_HOUSING_TIER, Math.max(PATRICIAN_MIN_TIER, maxTier));
      h00.residents = Math.min(
        getHouseMaxResidents(h00),
        group.reduce((s, h) => s + h.residents, 0),
      );
      h00.foodStock = Math.round(group.reduce((s, h) => s + h.foodStock, 0) / 4);
      h00.potteryStock = Math.round(group.reduce((s, h) => s + h.potteryStock, 0) / 4);
      h00.furnitureStock = Math.round(group.reduce((s, h) => s + (h.furnitureStock ?? 0), 0) / 4);
      h00.oilStock = Math.round(group.reduce((s, h) => s + h.oilStock, 0) / 4);
      h00.wineStock = Math.round(group.reduce((s, h) => s + h.wineStock, 0) / 4);
      const removeIds = new Set([h10.id, h01.id, h11.id]);
      state.buildings = state.buildings.filter((b) => !removeIds.has(b.id));
      state.tiles[tileIndex(x + 1, z, n)].buildingId = h00.id;
      state.tiles[tileIndex(x, z + 1, n)].buildingId = h00.id;
      state.tiles[tileIndex(x + 1, z + 1, n)].buildingId = h00.id;
      mergedAny = true;
      pushChronicle(
        state,
        'civic',
        `Four elite residences merged into a grand 2×2 ${HOUSING_TIERS[h00.houseTier - 1].name} estate!`,
      );
    }
  }
  return mergedAny;
}

export function splitDevolvedPatricianEstates(state: GameState, fromLiveDevolution = false): boolean {
  const n = state.gridSize;
  const estates = state.buildings.filter(
    (b) => b.type === 'house' && (b.size ?? 1) >= 2 && b.houseTier < PATRICIAN_MIN_TIER,
  );
  if (estates.length === 0) return false;

  let splitAny = false;
  for (const b of estates) {
    const oldSize = b.size ?? 2;
    const coords: [number, number][] = [];
    for (let dz = 0; dz < oldSize; dz++) {
      for (let dx = 0; dx < oldSize; dx++) {
        const tx = b.x + dx;
        const tz = b.z + dz;
        if (inBounds(tx, tz, n)) {
          coords.push([tx, tz]);
        }
      }
    }
    if (coords.length === 0) continue;

    const slotCount = coords.length;
    const cap1x1 = b.houseTier >= 1 ? (HOUSING_TIERS[b.houseTier - 1]?.maxResidents ?? 8) : 0;
    const keptTotal = Math.min(b.residents, cap1x1 * slotCount);
    const splitExcess = b.residents - keptTotal;
    if (splitExcess > 0) {
      spawnEmigrantsFromBuilding(state, b, splitExcess);
    }

    const baseRes = Math.floor(keptTotal / slotCount);
    const resRem = keptTotal % slotCount;
    const baseTax = Math.floor(b.taxPaidLastCycle / slotCount);
    const taxRem = b.taxPaidLastCycle % slotCount;
    const inheritedTimer = b.downgradeTimer ?? 0;
    const originRotation = b.rotation;
    const foodTypes = b.foodTypes ?? [];

    b.size = 1;
    b.residents = baseRes + (0 < resRem ? 1 : 0);
    b.taxPaidLastCycle = baseTax + (0 < taxRem ? 1 : 0);
    b.rotation = computeRoadFacingRotation(state, b.x, b.z, 1) ?? originRotation;
    b.roadConnected = isNearRoad(state, b.x, b.z, 2);
    state.tiles[tileIndex(b.x, b.z, n)].buildingId = b.id;

    const splitHouses: BuildingEntity[] = [b];
    for (let i = 1; i < coords.length; i++) {
      const [tx, tz] = coords[i];
      const child: BuildingEntity = {
        id: `b_${state.nextEntitySeq++}`,
        type: 'house',
        x: tx,
        z: tz,
        size: 1,
        rotation: computeRoadFacingRotation(state, tx, tz, 1) ?? originRotation,
        hp: b.hp,
        maxHp: b.maxHp,
        fireRisk: b.fireRisk,
        collapseRisk: b.collapseRisk,
        crimeRisk: b.crimeRisk,
        onFire: b.onFire,
        workers: 0,
        roadConnected: isNearRoad(state, tx, tz, 2),
        hasLaborAccess: false,
        houseTier: b.houseTier,
        residents: baseRes + (i < resRem ? 1 : 0),
        foodStock: b.foodStock,
        foodTypes: [...foodTypes],
        potteryStock: b.potteryStock,
        furnitureStock: b.furnitureStock ?? 0,
        oilStock: b.oilStock,
        wineStock: b.wineStock,
        happiness: b.happiness,
        taxPaidLastCycle: baseTax + (i < taxRem ? 1 : 0),
        plagueSeverity: b.plagueSeverity ?? 0,
        downgradeTimer: 0,
        productionProgress: 0,
        inputBuffer: 0,
        outputBuffer: 0,
        walkerCooldown: b.walkerCooldown,
      };
      state.tiles[tileIndex(tx, tz, n)].buildingId = child.id;
      state.buildings.push(child);
      splitHouses.push(child);
    }

    for (const h of splitHouses) {
      if (h.houseTier > 1 && getHouseDowngradeRisks(state, h).length > 0) {
        h.downgradeTimer = fromLiveDevolution
          ? HOUSE_DOWNGRADE_GRACE_SEC - HOUSE_DOWNGRADE_CASCADE_SEC
          : inheritedTimer;
      } else {
        h.downgradeTimer = 0;
      }
    }

    for (const wb of state.buildings) {
      if (
        BUILDINGS[wb.type].workersRequired > 0 &&
        !ROAD_OPTIONAL_WORKPLACES.has(wb.type) &&
        !wb.hasLaborAccess
      ) {
        wb.laborSeekerCooldown = 0;
      }
    }

    splitAny = true;
  }

  return splitAny;
}

function stepProductionAndHousing(state: GameState, dt: number): void {
  const seasonAgriMult =
    state.season === 'Summer' ? 1.25 : state.season === 'Autumn' ? 1.15 : state.season === 'Winter' ? 0.6 : 1.0;
  const ceresBonus = state.gods.ceres.mood >= 70 ? 1.25 : state.gods.ceres.mood < 30 ? 0.72 : 1.0;
  const jupiterRiskMult =
    (state.gods.jupiter.mood >= 70 ? 0.65 : state.gods.jupiter.mood < 30 ? 1.35 : 1.0) *
    (hasEdict(state, 'vigiles_charter') ? 0.6 : 1.0);
  const venusHappyBonus = state.gods.venus.mood >= 70 ? 8 : state.gods.venus.mood < 30 ? -8 : 0;
  const grainDoleBonus = hasEdict(state, 'grain_dole') ? 12 : 0;

  if (Math.floor(state.simTime * 10) % 25 === 0) {
    stepStorageTransfers(state);
  }
  if (Math.floor(state.simTime * 10) % 15 === 0) {
    refreshBuildingLogisticsStatuses(state);
  }

  // Decay walker-driven service coverage timers each tick and sync tile flags immediately on expiry
  // without wiping direct doorstep coverage provided by staffed, road-connected civic buildings.
  const hasDirectService = (tx: number, tz: number, key: keyof NonNullable<TileData['serviceTimers']>): boolean => {
    for (const b of state.buildings) {
      if (b.onFire) continue;
      const def = BUILDINGS[b.type];
      if (!def.serviceRadius && b.type !== 'market') continue;
      const matches =
        (key === 'market' && b.type === 'market' && hasMarketStock(b)) ||
        (key === 'religion' && (b.type === 'temple' || b.type === 'oracle')) ||
        (key === 'bath' && b.type === 'bathhouse' && b.watered !== false) ||
        (key === 'barber' && b.type === 'barber') ||
        (key === 'health' && (b.type === 'clinic' || b.type === 'hospital')) ||
        (key === 'hospital' && b.type === 'hospital') ||
        (key === 'school' && (b.type === 'school' || b.type === 'academy')) ||
        (key === 'education' && b.type === 'academy') ||
        (key === 'entertainment' &&
          (b.type === 'theater' || b.type === 'amphitheater' || b.type === 'colosseum' || b.type === 'hippodrome') &&
          Boolean(b.feederReady)) ||
        (key === 'grandEntertainment' &&
          (b.type === 'amphitheater' || b.type === 'colosseum' || b.type === 'hippodrome') &&
          Boolean(b.feederReady));
      if (!matches) continue;
      const sz = b.size ?? def.footprint ?? 1;
      const staffFactor = getBuildingStaffRatio(b);
      const doorstepR = getCivicDoorstepRadius(staffFactor);
      if (doorstepR <= 0) continue;
      if (tx >= b.x - doorstepR && tx <= b.x + sz - 1 + doorstepR && tz >= b.z - doorstepR && tz <= b.z + sz - 1 + doorstepR) {
        if (b.roadConnected) return true;
      }
    }
    return false;
  };

  for (const t of state.tiles) {
    if (!t.serviceTimers) continue;
    for (const key of Object.keys(t.serviceTimers) as (keyof NonNullable<TileData['serviceTimers']>)[]) {
      const nextVal = (t.serviceTimers[key] ?? 0) - dt;
      if (nextVal <= 0) {
        delete t.serviceTimers[key];
        if (hasDirectService(t.x, t.z, key)) continue;
        if (key === 'market') t.marketCoverage = false;
        else if (key === 'religion') t.religionCoverage = false;
        else if (key === 'health') t.healthCoverage = false;
        else if (key === 'barber') t.barberCoverage = false;
        else if (key === 'hospital') t.hospitalCoverage = false;
        else if (key === 'bath') t.bathCoverage = false;
        else if (key === 'school') t.schoolCoverage = false;
        else if (key === 'education') t.educationCoverage = false;
        else if (key === 'entertainment') t.entertainmentCoverage = false;
        else if (key === 'grandEntertainment') t.grandEntertainmentCoverage = false;
      } else {
        t.serviceTimers[key] = nextVal;
      }
    }
  }

  // Decay road-delivered entertainment venue supply timers; clear doorstep coverage immediately on expiry
  let venueReadinessChanged = false;
  for (const b of state.buildings) {
    if (!ENTERTAINMENT_VENUE_TYPES.has(b.type)) continue;
    const prevReady = Boolean(b.feederReady);
    if (b.onFire) {
      b.venueSupplyTimers = undefined;
      b.feederReady = false;
    } else if (b.venueSupplyTimers) {
      const keys = Object.keys(b.venueSupplyTimers) as VenuePerformerType[];
      let remainingKeys = 0;
      for (const k of keys) {
        const nextVal = (b.venueSupplyTimers[k] ?? 0) - dt;
        if (nextVal <= 0) {
          delete b.venueSupplyTimers[k];
        } else {
          b.venueSupplyTimers[k] = nextVal;
          remainingKeys++;
        }
      }
      if (remainingKeys === 0) {
        b.venueSupplyTimers = undefined;
      }
      b.feederReady = isVenueFeederReady(b);
    } else {
      b.feederReady = false;
    }
    if (Boolean(b.feederReady) !== prevReady) {
      venueReadinessChanged = true;
    }
  }
  if (venueReadinessChanged) {
    recomputeCityFields(state);
  }

  let houseChanged = false;
  let marketStockDepleted = false;
  let laborAccessExpired = false;
  const destroyedQueue: { building: BuildingEntity; reason: 'fire' | 'collapse' }[] = [];

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    const staffRatio = def.workersRequired > 0 ? b.workers / def.workersRequired : 1;
    if (b.laborAccessTimer && b.laborAccessTimer > 0) {
      b.laborAccessTimer = Math.max(0, b.laborAccessTimer - dt);
      if (b.laborAccessTimer === 0 && b.hasLaborAccess) {
        laborAccessExpired = true;
      }
    }

    // Vacant housing lots don't catch fire or collapse until settled
    const isVacantLot = b.type === 'house' && b.houseTier === 0;

    // Fire & Collapse Risk progression (rain dampens fires; arid provinces heighten fire hazard)
    const biomeFireMult =
      state.biome === 'arid'
        ? 1.25
        : state.biome === 'northern'
          ? state.alpineSubtype === 'icy'
            ? 0.75
            : 0.85
          : 1.0;
    const weatherFireMult = state.weather === 'rain' ? 0.25 : state.weather === 'sandstorm' ? 1.2 : 1.0;
    // Stone/water structures (reservoirs, fountains, wells, aqueducts, plazas, gardens, walls) are strictly fireproof!
    if (FIREPROOF_BUILDINGS.has(b.type)) {
      b.fireRisk = 0;
      b.onFire = false;
    } else if (!isVacantLot && def.fireRiskRate > 0) {
      b.fireRisk = Math.min(100, b.fireRisk + def.fireRiskRate * jupiterRiskMult * biomeFireMult * weatherFireMult * dt * 0.65);
      if (state.weather === 'rain') b.fireRisk = Math.max(0, b.fireRisk - dt * 1.4);
      if (b.fireRisk >= 98 && !b.onFire) {
        b.onFire = true;
        pushChronicle(state, 'civic', `Fire broke out at ${def.name}! Dispatch Prefects.`);
      }
    }
    if (!isVacantLot && def.collapseRiskRate > 0) {
      b.collapseRisk = Math.min(100, b.collapseRisk + def.collapseRiskRate * jupiterRiskMult * dt * 0.55);
    }
    if (!isVacantLot && b.collapseRisk >= 98) {
      b.hp -= dt * 6;
      if (b.hp <= 0) {
        destroyedQueue.push({ building: b, reason: 'collapse' });
        continue;
      }
    }
    if (b.onFire) {
      // Multi-tile perimeter fire spread around full sz × sz footprint + collapse to full-footprint ruins
      if (state.weather !== 'rain') {
        const sz = b.size ?? def.footprint ?? 1;
        const spreadSeen = new Set<string>();
        for (let dz = -1; dz <= sz; dz++) {
          for (let dx = -1; dx <= sz; dx++) {
            if (dx >= 0 && dx < sz && dz >= 0 && dz < sz) continue;
            // Only orthogonal perimeter neighbors (not diagonals)
            if ((dx < 0 || dx >= sz) && (dz < 0 || dz >= sz)) continue;
            const nb = getBuildingAt(state, b.x + dx, b.z + dz);
            if (!nb || nb.id === b.id || spreadSeen.has(nb.id) || nb.onFire) continue;
            if (FIREPROOF_BUILDINGS.has(nb.type)) continue;
            spreadSeen.add(nb.id);
            nb.fireRisk = Math.min(100, nb.fireRisk + dt * 16);
            if (nb.fireRisk >= 98) {
              nb.onFire = true;
              pushChronicle(state, 'civic', `Flames spread to adjacent ${BUILDINGS[nb.type].name}!`);
            }
          }
        }
      }
      b.hp -= dt * (state.weather === 'rain' ? 1.5 : 5.2);
      if (b.hp <= 0) {
        destroyedQueue.push({ building: b, reason: 'fire' });
        continue;
      }
    }

    // Production buildings (strictly hold finished goods in outputBuffer for Cart Pusher haulage — no teleport!)
    if (def.produces && def.productionRate && staffRatio > 0.15 && !b.onFire && b.outputBuffer < 10) {
      const isAgri = def.category === 'agriculture';
      const mult = isAgri ? seasonAgriMult * ceresBonus : 1.0;
      const laborEff = Math.max(0.35, b.laborEfficiency ?? 1);
      const deltaProgress = (def.productionRate / 10) * staffRatio * laborEff * mult * dt;
      const emitProduct = (qty: number) => {
        b.outputBuffer = Math.min(10, b.outputBuffer + qty);
      };

      if (def.consumes) {
        // Workshops convert 1 raw input into 1 finished good (no 1->2 duplication; requires matching raw supply)
        if (b.inputBuffer >= 1) {
          b.productionProgress += deltaProgress;
          if (b.productionProgress >= 1) {
            b.productionProgress -= 1;
            b.inputBuffer -= 1;
            emitProduct(1);
          }
        }
      } else {
        b.productionProgress += deltaProgress;
        if (b.productionProgress >= 1) {
          b.productionProgress -= 1;
          emitProduct(1);
        }
      }
    }

    // Housing consumption & 12-tier evolution (aggregates coverage across all 2×2 estate footprint tiles!)
    if (b.type === 'house') {
      if (b.houseTier === 0) {
        // Authentic Caesar 3: vacant lots remain empty until real immigrant walkers arrive along connected roads!
        continue;
      }

      const tile = state.tiles[tileIndex(b.x, b.z, state.gridSize)];
      const cov = getHouseCoverage(state, b);
      b.foodTypes ??= [];

      // Pantry drain balanced for high-tier Villa blocks (~90–130s food, ~350–385s goods):
      // rock-solid when Granary/Warehouse is within ~25 tiles, while distant ~58+ tile trips still create shortages.
      b.foodStock = Math.max(0, b.foodStock - dt * (0.72 + b.houseTier * 0.042));
      if (b.foodStock <= 0) {
        b.foodTypes = [];
      } else if (b.foodStock <= 2 && b.foodTypes.length > 1) {
        b.foodTypes = b.foodTypes.slice(0, b.foodTypes.length - 1);
      }
      if (b.houseTier >= 5) b.potteryStock = Math.max(0, b.potteryStock - dt * 0.26);
      if (b.houseTier >= 8) b.furnitureStock = Math.max(0, (b.furnitureStock ?? 0) - dt * 0.26);
      if (b.houseTier >= 9) b.oilStock = Math.max(0, b.oilStock - dt * 0.28);
      if (b.houseTier >= 10) b.wineStock = Math.max(0, b.wineStock - dt * 0.28);

      // Plague recovery or spread
      if ((b.plagueSeverity ?? 0) > 0) {
        if (cov.hospitalCoverage) {
          b.plagueSeverity = Math.max(0, (b.plagueSeverity ?? 0) - dt * 16);
        } else if (cov.healthCoverage) {
          b.plagueSeverity = Math.max(0, (b.plagueSeverity ?? 0) - dt * 5);
        } else {
          b.plagueSeverity = Math.min(100, (b.plagueSeverity ?? 0) + dt * 2.5);
        }
        if ((b.plagueSeverity ?? 0) <= 0) {
          const sz = b.size ?? BUILDINGS[b.type].footprint ?? 1;
          for (let dz = 0; dz < sz; dz++) {
            for (let dx = 0; dx < sz; dx++) {
              if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
                state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)].plagueInfected = false;
              }
            }
          }
        }
      }

      // Doorstep market supply: pulls strictly from an adjacent staffed Market's own localInventory (within 3 tiles),
      // never teleporting food or goods from remote markets or global storage!
      const currTierDef = HOUSING_TIERS[b.houseTier - 1];
      const nextTierPreview = HOUSING_TIERS[b.houseTier];
      const requiredFoodTypes = Math.max(currTierDef?.minFoodTypes ?? 1, nextTierPreview?.minFoodTypes ?? 1);
      const wantsVariety = b.foodTypes.length < requiredFoodTypes;
      if (cov.marketCoverage) {
        const hSz = b.size ?? 1;
        const takeNearbyMarketSupply = (res: ResourceId, minReserve = 1): boolean => {
          for (const mk of state.buildings) {
            if (
              mk.type === 'market' &&
              !mk.onFire &&
              mk.workers > 0 &&
              mk.roadConnected &&
              mk.localInventory &&
              (mk.localInventory[res] ?? 0) >= minReserve
            ) {
              const dRad = getCivicDoorstepRadius(getBuildingStaffRatio(mk));
              if (dRad <= 0) continue;
              const mSz = mk.size ?? BUILDINGS.market.footprint ?? 2;
              const inDoorstep =
                b.x + hSz - 1 >= mk.x - dRad &&
                b.x <= mk.x + mSz - 1 + dRad &&
                b.z + hSz - 1 >= mk.z - dRad &&
                b.z <= mk.z + mSz - 1 + dRad;
              if (!inDoorstep) continue;
              mk.localInventory[res] = (mk.localInventory[res] ?? 0) - 1;
              if (!hasMarketStock(mk)) marketStockDepleted = true;
              return true;
            }
          }
          return false;
        };
        const dPopScale = getHouseDemandScale(b.residents);
        const dGoodGain = Math.max(15, Math.round(60 / dPopScale));
        if (b.foodStock < 42 || wantsVariety) {
          const missingFoods = FOOD_RESOURCES.filter((f) => !b.foodTypes.includes(f));
          // Only fall back to already-held food types when the house actually needs food (< 42),
          // and leave the last 2 units for patrolling Market Traders unless this doorstep house is nearly empty (< 20).
          const order = b.foodStock < 42 ? [...missingFoods, ...FOOD_RESOURCES] : missingFoods;
          const foodReserve = b.foodStock < 20 ? 1 : 3;
          for (const f of order) {
            if (takeNearbyMarketSupply(f, foodReserve)) {
              const baseGain = f === 'bread' || f === 'meat' ? 75 : 60;
              b.foodStock = Math.min(100, b.foodStock + Math.max(15, Math.round(baseGain / dPopScale)));
              if (!b.foodTypes.includes(f)) b.foodTypes.push(f);
              break;
            }
          }
        }
        if (b.houseTier >= 4 && b.potteryStock < 28 && takeNearbyMarketSupply('pottery', b.potteryStock < 12 ? 1 : 3)) {
          b.potteryStock = Math.min(100, b.potteryStock + dGoodGain);
        }
        if (b.houseTier >= 7 && (b.furnitureStock ?? 0) < 28 && takeNearbyMarketSupply('furniture', (b.furnitureStock ?? 0) < 12 ? 1 : 3)) {
          b.furnitureStock = Math.min(100, (b.furnitureStock ?? 0) + dGoodGain);
        }
        if (b.houseTier >= 8 && b.oilStock < 28 && takeNearbyMarketSupply('olive_oil', b.oilStock < 12 ? 1 : 3)) {
          b.oilStock = Math.min(100, b.oilStock + dGoodGain);
        }
        if (b.houseTier >= 9 && b.wineStock < 28 && takeNearbyMarketSupply('wine', b.wineStock < 12 ? 1 : 3)) {
          b.wineStock = Math.min(100, b.wineStock + dGoodGain);
        }
      }

      const taxPenalty = Math.max(0, (state.taxRate - 8) * 3);
      const wageBonus = Math.max(-10, Math.min(12, (state.wageRate - 26) * 0.8));
      const diseasePenalty = state.diseaseRisk > 45 ? Math.round((state.diseaseRisk - 45) * 0.35) : 0;
      const plaguePenalty = (b.plagueSeverity ?? 0) > 0 ? Math.round((b.plagueSeverity ?? 0) * 0.32) : 0;
      const crimePenalty = b.crimeRisk > 45 ? Math.round((b.crimeRisk - 45) * 0.3) : 0;
      const needsBasicWater = b.houseTier >= 2;
      const needsBasicFood = b.houseTier >= 3;
      const serviceScore =
        (cov.waterCoverage > 15 ? 14 : needsBasicWater ? -6 : 0) +
        (b.foodStock > 15 ? 16 : needsBasicFood ? -8 : 0) +
        (cov.religionCoverage ? 6 : 0) +
        (cov.healthCoverage ? 6 : 0) +
        (cov.barberCoverage ? 4 : 0) +
        (cov.hospitalCoverage ? 6 : 0) +
        (cov.bathCoverage ? 6 : 0) +
        (cov.educationCoverage ? 6 : 0) +
        (cov.schoolCoverage ? 4 : 0) +
        (cov.entertainmentCoverage ? 7 : 0);

      const targetHappiness = Math.max(
        10,
        Math.min(
          100,
          52 +
            serviceScore +
            Math.min(16, cov.desirability * 0.65) +
            wageBonus -
            taxPenalty -
            diseasePenalty -
            plaguePenalty -
            crimePenalty +
            venusHappyBonus +
            grainDoleBonus,
        ),
      );
      b.happiness += (targetHappiness - b.happiness) * Math.min(1, dt * 0.6);

      // Crime & Unrest progression:
      // Tiny pioneer camps (< 48 pop) do not riot from temporary setup unemployment.
      const unempCrime =
        state.totalPopulation >= 48 && state.unemploymentRate > 25
          ? (state.unemploymentRate - 25) * 0.025
          : 0;
      const taxCrime = state.taxRate > 11 ? (state.taxRate - 11) * 0.14 : 0;
      const moodCrime =
        b.happiness < 45 ? (45 - b.happiness) * 0.028 : b.happiness >= 55 ? -0.65 : -0.2;
      const crimePressure = unempCrime + taxCrime + moodCrime;
      b.crimeRisk = Math.max(0, Math.min(100, b.crimeRisk + crimePressure * dt));
      if (b.crimeRisk >= 88 && state.totalPopulation >= 36) {
        const stolen = Math.min(35, Math.max(0, Math.floor(state.denarii * 0.03)));
        if (stolen > 0) state.denarii -= stolen;
        state.ratings.peace = Math.max(10, state.ratings.peace - 2);
        b.crimeRisk = 46;
        const activeRioters = state.walkers.filter((w) => w.role === 'rioter' && !w.koTimer).length;
        if (activeRioters < 3) {
          const road = getAdjacentRoads(state, b.x, b.z)[0] ?? { x: b.x, z: b.z };
          spawnWalker(state, 'rioter', road.x, road.z, b.id, {
            hp: 42,
            maxHp: 42,
            attack: 6,
            stepsRemaining: 14,
          });
        }
        pushChronicle(
          state,
          'civic',
          stolen > 0
            ? `Rioters pilfered ${stolen} Dn during unrest! Dispatch Prefects or ease taxes.`
            : 'Rioters took to the streets in a neglected district! Build a Prefecture.',
        );
      }

      // Check evolution up (up to Tier 12 Imperial Palace)
      const next = HOUSING_TIERS[b.houseTier];
      if (next) {
        const servedGods = getServedGodsCount(state);
        const nextLowTierPenalty = getAdjacentLowTierDesirabilityPenalty(state, b, next.tier).penalty;
        const nextDesirability = cov.baseDesirability - nextLowTierPenalty;
        const meetsAll =
          nextDesirability >= next.minDesirability &&
          (!next.needsWater || cov.waterCoverage > 15) &&
          (!next.needsFountainWater || cov.waterCoverage >= 55) &&
          (!next.needsFood || b.foodStock >= 20) &&
          b.foodTypes.length >= next.minFoodTypes &&
          (!next.needsReligion || cov.religionCoverage) &&
          servedGods >= next.minGods &&
          (!next.needsPottery || b.potteryStock >= 15) &&
          (!next.needsFurniture || (b.furnitureStock ?? 0) >= 15) &&
          (!next.needsHealth || cov.healthCoverage) &&
          (!next.needsBarber || cov.barberCoverage) &&
          (!next.needsHospital || cov.hospitalCoverage) &&
          (!next.needsBath || cov.bathCoverage) &&
          (!next.needsOil || b.oilStock >= 15) &&
          (!next.needsEducation || cov.educationCoverage) &&
          (!next.needsSchool || cov.schoolCoverage) &&
          (!next.needsEntertainment || cov.entertainmentCoverage) &&
          (!next.needsGrandEntertainment || cov.grandEntertainmentCoverage) &&
          (!next.needsWine || b.wineStock >= 15) &&
          (!next.requiresMerge || (b.size ?? 1) >= 2) &&
          (b.plagueSeverity ?? 0) < 10 &&
          b.crimeRisk < 55;

        if (meetsAll && b.happiness >= 60) {
          b.houseTier = next.tier;
          // Authentic Caesar 3: upgrading increases housing capacity; new residents arrive via immigrant walkers!
          houseChanged = true;
          if (next.tier === MAX_HOUSING_TIER) {
            pushChronicle(state, 'civic', 'An Imperial Palace has arisen in Aurelia!');
          }
        }
      }

      // Check devolution (downgrading): 12s initial grace, then 6s per subsequent tier while criteria stay unmet
      if (b.houseTier > 1) {
        const downgradeReasons = getHouseDowngradeRisks(state, b);
        if (downgradeReasons.length > 0) {
          b.downgradeTimer = (b.downgradeTimer ?? 0) + dt;
          if (b.downgradeTimer >= HOUSE_DOWNGRADE_GRACE_SEC) {
            const prevTier = b.houseTier;
            const prevResidents = b.residents;
            b.houseTier -= 1;
            b.residents = Math.min(b.residents, getHouseMaxResidents(b));
            const excess = prevResidents - b.residents;
            if (excess > 0) {
              spawnEmigrantsFromBuilding(state, b, excess);
            }
            const remainingRisks = getHouseDowngradeRisks(state, b);
            b.downgradeTimer =
              remainingRisks.length > 0 ? HOUSE_DOWNGRADE_GRACE_SEC - HOUSE_DOWNGRADE_CASCADE_SEC : 0;
            houseChanged = true;
            if (prevTier >= 7) {
              pushChronicle(
                state,
                'civic',
                `A ${HOUSING_TIERS[prevTier - 1].name} downgraded (${downgradeReasons[0]}).`,
              );
            }
          }
        } else {
          b.downgradeTimer = Math.max(0, (b.downgradeTimer ?? 0) - dt * 2.0);
        }
      } else {
        b.downgradeTimer = 0;
      }

      // Emigration under severe misery or plague (growth strictly arrives via immigrant walkers!)
      if (
        (b.happiness < 30 || (b.plagueSeverity ?? 0) >= 35) &&
        b.residents > 2 &&
        Math.floor(state.simTime * 10) % 18 === 0
      ) {
        b.residents = Math.max(2, b.residents - 1);
        spawnEmigrantsFromBuilding(state, b, 1);
        houseChanged = true;
      }
    }
  }

  for (const d of destroyedQueue) {
    convertBuildingToRuins(state, d.building, d.reason);
  }
  const splitAny = splitDevolvedPatricianEstates(state, true);
  if (houseChanged || destroyedQueue.length > 0 || splitAny) {
    tryMergePatricianEstates(state);
    if (destroyedQueue.length > 0 || splitAny || marketStockDepleted) recomputeCityFields(state);
    allocateWorkforce(state);
  } else if (marketStockDepleted) {
    recomputeCityFields(state);
  } else if (laborAccessExpired) {
    allocateWorkforce(state);
  }
}

function stepTradeRoutes(state: GameState, dt: number): void {
  const hasHarbor = state.buildings.some((b) => b.type === 'harbor' && b.workers >= 4 && !b.onFire);
  const freePortSpeed = hasEdict(state, 'free_port') ? 1.2 : 1.0;
  const freePortPrice = hasEdict(state, 'free_port') ? 1.22 : 1.0;
  const mercurySpeed = state.gods.mercury.mood >= 70 ? 1.25 : state.gods.mercury.mood < 30 ? 0.72 : 1.0;
  const mercuryPriceBonus = state.gods.mercury.mood >= 70 ? 1.12 : 1.0;
  const winterSeaMult = state.season === 'Winter' ? 0.72 : 1.0;

  for (const city of state.tradeCities) {
    if (city.tradeable === false || !city.isOpen) continue;
    if (city.routeType === 'sea' && !hasHarbor) continue;

    const rate = mercurySpeed * freePortSpeed * (city.routeType === 'sea' ? winterSeaMult : 1.0);
    city.nextCaravanTimer -= dt * rate;
    if (city.nextCaravanTimer > 0) continue;
    city.nextCaravanTimer = city.routeType === 'sea' ? 22 : 17;

    let tradedValue = 0;

    // City BUYS from us (our EXPORTS)
    for (const res of city.buys) {
      const policy = state.tradePolicies[res];
      if (policy.mode !== 'export') continue;
      const surplus = Math.floor(state.stockpile[res] - policy.threshold);
      if (surplus <= 0) continue;
      const desired = Math.min(surplus, city.routeType === 'sea' ? 14 : 8);
      const qty = withdrawFromStorage(state, res, desired);
      if (qty <= 0) continue;
      const unitPrice = Math.round(state.marketPrices[res] * city.priceModifier * mercuryPriceBonus * freePortPrice);
      const revenue = qty * unitPrice;
      state.denarii += revenue;
      state.ledger.exportIncome += revenue;
      tradedValue += revenue;
    }

    // City SELLS to us (our IMPORTS)
    for (const res of city.sells) {
      const policy = state.tradePolicies[res];
      if (policy.mode !== 'import') continue;
      const deficit = Math.floor(policy.threshold - state.stockpile[res]);
      if (deficit <= 0) continue;
      const unitPrice = Math.round(state.marketPrices[res] * 1.12);
      const affordable = Math.min(deficit, city.routeType === 'sea' ? 12 : 8, Math.floor(Math.max(0, state.denarii) / unitPrice));
      if (affordable <= 0) continue;
      const stored = depositToStorage(state, res, affordable);
      if (stored <= 0) continue;
      const cost = stored * unitPrice;
      state.denarii -= cost;
      state.ledger.importExpense += cost;
      tradedValue += cost;
    }

    if (tradedValue > 0) {
      city.tradeVolumeTotal += tradedValue;
      // Spawn a visible traveling merchant caravan on land routes or merchant galley on sea routes
      if (city.routeType === 'land') {
        const entryRoad =
          state.buildings.find((b) => b.type === 'gatehouse') ??
          state.buildings.find((b) => b.type === 'road');
        if (entryRoad && state.walkers.filter((w) => w.role === 'merchant').length < 3) {
          spawnWalker(state, 'merchant', entryRoad.x, entryRoad.z, null, {
            thought: `Merchant caravan from ${city.name} settled ${tradedValue} Dn in goods!`,
          });
        }
      } else {
        state.maritime ??= [];
        const activeGalleys = state.maritime.filter((m) => m.kind === 'galley').length;
        if (activeGalleys < 2) {
          let chosenRoute: { x: number; z: number }[] | null = null;
          for (const b of state.buildings) {
            if (b.type !== 'harbor' || b.onFire) continue;
            const r = findHarborWaterRoute(state, b, false, state.nextEntitySeq);
            if (r && r.length > 0) {
              chosenRoute = r;
              break;
            }
          }
          if (chosenRoute) {
            const start = chosenRoute[0];
            const end = chosenRoute[chosenRoute.length - 1];
            const nextIdx = chosenRoute.length > 1 ? 1 : 0;
            const nextWp = chosenRoute[nextIdx];
            state.maritime.push({
              id: `ship_${state.nextEntitySeq++}`,
              kind: 'galley',
              x: start.x,
              z: start.z,
              homeX: start.x,
              homeZ: start.z,
              targetX: end.x,
              targetZ: end.z,
              route: chosenRoute,
              routeIndex: nextIdx,
              heading: Math.atan2(nextWp.x - start.x, nextWp.z - start.z),
              phase: 'outbound',
              timer: 3.5,
              label: `${city.name} Galley (${tradedValue} Dn)`,
            });
          }
        }
      }
    }
  }
}

const WATER_PASSABLE_STRUCTURES = new Set<BuildingType>([
  'bridge',
  'covered_bridge',
  'low_bridge',
  'aqueduct',
]);

const WATER_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function isNavigableWaterTile(
  state: GameState,
  x: number,
  z: number,
  byId?: Map<string, BuildingEntity>,
): boolean {
  if (!inBounds(x, z, state.gridSize)) return false;
  const t = state.tiles[tileIndex(x, z, state.gridSize)];
  if (t.terrain !== 'water') return false;
  if (!t.buildingId) return true;
  const b = byId ? byId.get(t.buildingId) : state.buildings.find((item) => item.id === t.buildingId);
  return !b || WATER_PASSABLE_STRUCTURES.has(b.type);
}

function isShoreWaterTile(
  state: GameState,
  x: number,
  z: number,
  byId?: Map<string, BuildingEntity>,
): boolean {
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const nx = x + dx;
    const nz = z + dz;
    if (inBounds(nx, nz, state.gridSize) && !isNavigableWaterTile(state, nx, nz, byId)) {
      return true;
    }
  }
  return false;
}

function findDockWaterTiles(
  state: GameState,
  building: BuildingEntity,
  byId: Map<string, BuildingEntity>,
): { ring: number; tiles: { x: number; z: number }[] }[] {
  const n = state.gridSize;
  const sz = building.size ?? BUILDINGS[building.type].footprint ?? 1;
  const minX = building.x;
  const maxX = building.x + sz - 1;
  const minZ = building.z;
  const maxZ = building.z + sz - 1;
  const rings: { ring: number; tiles: { x: number; z: number }[] }[] = [];

  for (let ring = 1; ring <= 3; ring++) {
    const tiles: { x: number; z: number }[] = [];
    for (let z = minZ - ring; z <= maxZ + ring; z++) {
      for (let x = minX - ring; x <= maxX + ring; x++) {
        if (!inBounds(x, z, n)) continue;
        const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
        const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
        if (Math.max(dx, dz) !== ring) continue;
        if (isNavigableWaterTile(state, x, z, byId)) {
          tiles.push({ x, z });
        }
      }
    }
    if (tiles.length > 0) rings.push({ ring, tiles });
  }
  return rings;
}

function waterTileJitter(x: number, z: number, seed: number): number {
  const mix = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) >>> 0;
  return (((mix ^ (mix >>> 13)) >>> 0) % 1000) / 1000 * 0.22;
}

function getShipRadius(kind: MaritimeEntity['kind']): number {
  if (kind === 'pirate_galley') return 0.38;
  if (kind === 'galley') return 0.36;
  return 0.22;
}

function turnAngleToward(current: number, target: number, maxDelta: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function compressWaterRoute(pts: { x: number; z: number }[], maxRunLen = 4): { x: number; z: number }[] {
  if (pts.length <= 2) return pts;
  const out: { x: number; z: number }[] = [pts[0]];
  let runLen = 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;
    const collinear =
      Math.sign(dx1) === Math.sign(dx2) &&
      Math.sign(dz1) === Math.sign(dz2) &&
      dx1 * dz2 === dz1 * dx2;
    if (collinear && runLen < maxRunLen) {
      runLen += 1;
      continue;
    }
    out.push(curr);
    runLen = 1;
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function applyWaterRouteMeander(
  state: GameState,
  route: { x: number; z: number }[],
  variantSeed: number,
  byId: Map<string, BuildingEntity>,
): { x: number; z: number }[] {
  if (route.length <= 2) return route;
  const laneHash = ((Math.imul(variantSeed, 2654435761) >>> 0) % 1000) / 1000;
  const laneBias = (laneHash * 2 - 1) * 0.24;

  const isOffsetSafe = (px: number, pz: number): boolean => {
    if (!isNavigableWaterTile(state, Math.round(px), Math.round(pz), byId)) return false;
    return (
      isNavigableWaterTile(state, Math.round(px - 0.24), Math.round(pz - 0.24), byId) &&
      isNavigableWaterTile(state, Math.round(px + 0.24), Math.round(pz - 0.24), byId) &&
      isNavigableWaterTile(state, Math.round(px - 0.24), Math.round(pz + 0.24), byId) &&
      isNavigableWaterTile(state, Math.round(px + 0.24), Math.round(pz + 0.24), byId)
    );
  };

  const out: { x: number; z: number }[] = [route[0]];
  for (let i = 1; i < route.length - 1; i++) {
    const prev = route[i - 1];
    const curr = route[i];
    const next = route[i + 1];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz);
    if (tLen < 1e-4) {
      out.push(curr);
      continue;
    }
    const nx = -tz / tLen;
    const nz = tx / tLen;
    const wave = Math.sin(i * 1.15 + variantSeed * 1.7) * 0.12;
    const rawOff = Math.max(-0.28, Math.min(0.28, laneBias + wave));
    const fullX = curr.x + nx * rawOff;
    const fullZ = curr.z + nz * rawOff;
    if (isOffsetSafe(fullX, fullZ)) {
      out.push({ x: fullX, z: fullZ });
    } else {
      const halfX = curr.x + nx * (rawOff * 0.5);
      const halfZ = curr.z + nz * (rawOff * 0.5);
      if (isOffsetSafe(halfX, halfZ)) {
        out.push({ x: halfX, z: halfZ });
      } else {
        out.push(curr);
      }
    }
  }
  out.push(route[route.length - 1]);
  return out;
}

function createMinHeap() {
  const heap: { idx: number; cost: number }[] = [];
  return {
    get length() {
      return heap.length;
    },
    push(idx: number, cost: number) {
      heap.push({ idx, cost });
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p].cost <= heap[i].cost) break;
        const tmp = heap[p];
        heap[p] = heap[i];
        heap[i] = tmp;
        i = p;
      }
    },
    pop() {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        const len = heap.length;
        while (true) {
          let best = i;
          const l = i * 2 + 1;
          const r = l + 1;
          if (l < len && heap[l].cost < heap[best].cost) best = l;
          if (r < len && heap[r].cost < heap[best].cost) best = r;
          if (best === i) break;
          const tmp = heap[i];
          heap[i] = heap[best];
          heap[best] = tmp;
          i = best;
        }
      }
      return top;
    },
  };
}

export function findHarborWaterRoute(
  state: GameState,
  harbor: BuildingEntity,
  preferFarEdge = false,
  variantSeed = 0,
): { x: number; z: number }[] | null {
  const n = state.gridSize;
  const total = n * n;
  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  const dockRings = findDockWaterTiles(state, harbor, byId);
  for (const { tiles: startTiles } of dockRings) {
    const dist = new Float64Array(total);
    dist.fill(Infinity);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const heap = createMinHeap();

    for (const st of startTiles) {
      const idx = tileIndex(st.x, st.z, n);
      dist[idx] = 0;
      heap.push(idx, 0);
    }

    const edges: { idx: number; cost: number; shore: boolean }[] = [];
    while (heap.length > 0) {
      const cur = heap.pop();
      if (cur.cost > dist[cur.idx]) continue;
      const cx = cur.idx % n;
      const cz = (cur.idx / n) | 0;

      if (cx === 0 || cx === n - 1 || cz === 0 || cz === n - 1) {
        edges.push({ idx: cur.idx, cost: cur.cost, shore: isShoreWaterTile(state, cx, cz, byId) });
      }

      for (let d = 0; d < WATER_DIRS.length; d++) {
        const dx = WATER_DIRS[d][0];
        const dz = WATER_DIRS[d][1];
        const nx = cx + dx;
        const nz = cz + dz;
        if (!isNavigableWaterTile(state, nx, nz, byId)) continue;
        // Forbid diagonal corner-cutting across land/buildings
        if (dx !== 0 && dz !== 0) {
          if (!isNavigableWaterTile(state, cx + dx, cz, byId) || !isNavigableWaterTile(state, cx, cz + dz, byId)) {
            continue;
          }
        }
        const nIdx = tileIndex(nx, nz, n);
        const stepLen = dx !== 0 && dz !== 0 ? Math.SQRT2 : 1.0;
        const shorePenalty = isShoreWaterTile(state, nx, nz, byId) ? 0.48 : 0;
        const jitter = waterTileJitter(nx, nz, variantSeed);
        const nextCost = cur.cost + stepLen + shorePenalty + jitter;
        if (nextCost < dist[nIdx]) {
          dist[nIdx] = nextCost;
          parent[nIdx] = cur.idx;
          heap.push(nIdx, nextCost);
        }
      }
    }

    if (edges.length === 0) continue;

    let chosen = edges[0];
    const pickIdx = Math.abs(variantSeed * 7 + 3);
    if (!preferFarEdge) {
      let minCost = Infinity;
      for (const e of edges) {
        if (e.cost < minCost) minCost = e.cost;
      }
      const nearEdges = edges.filter((e) => e.cost <= minCost + Math.min(8, n * 0.14));
      const openNear = nearEdges.filter((e) => !e.shore);
      const pool = (openNear.length > 0 ? openNear : nearEdges).slice().sort((a, b) => a.cost - b.cost);
      chosen = pool[pickIdx % pool.length];
    } else {
      const capped = edges.filter((e) => e.cost <= n * 1.4);
      const sorted = (capped.length > 0 ? capped : edges).slice().sort((a, b) => a.cost - b.cost);
      const lo = Math.floor((sorted.length - 1) * 0.6);
      const hi = Math.max(lo, Math.floor((sorted.length - 1) * 0.9));
      const band = sorted.slice(lo, hi + 1);
      const openBand = band.filter((e) => !e.shore);
      const pool = openBand.length > 0 ? openBand : band;
      chosen = pool[pickIdx % pool.length];
    }

    // Reconstruct [edge, ..., dockTile]
    const path: { x: number; z: number }[] = [];
    let p = chosen.idx;
    while (p !== -1) {
      path.push({ x: p % n, z: (p / n) | 0 });
      p = parent[p];
    }
    return applyWaterRouteMeander(state, compressWaterRoute(path, 4), variantSeed, byId);
  }

  return null;
}

function findFishingWaterRoute(
  state: GameState,
  wharf: BuildingEntity,
  variantSeed: number,
): { x: number; z: number }[] | null {
  const n = state.gridSize;
  const total = n * n;
  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);

  const dockRings = findDockWaterTiles(state, wharf, byId);
  if (dockRings.length === 0) return null;
  const startTiles = dockRings[0].tiles;

  const dist = new Float64Array(total);
  dist.fill(Infinity);
  const parent = new Int32Array(total);
  parent.fill(-1);
  const originX = new Int16Array(total);
  const originZ = new Int16Array(total);
  const heap = createMinHeap();

  for (const st of startTiles) {
    const idx = tileIndex(st.x, st.z, n);
    dist[idx] = 0;
    originX[idx] = st.x;
    originZ[idx] = st.z;
    heap.push(idx, 0);
  }

  const reached: { idx: number; euclid: number; shore: boolean }[] = [];
  while (heap.length > 0) {
    const cur = heap.pop();
    if (cur.cost > dist[cur.idx]) continue;
    const cx = cur.idx % n;
    const cz = (cur.idx / n) | 0;
    reached.push({
      idx: cur.idx,
      euclid: Math.hypot(cx - originX[cur.idx], cz - originZ[cur.idx]),
      shore: isShoreWaterTile(state, cx, cz, byId),
    });

    if (cur.cost >= 8.0) continue;
    for (let d = 0; d < WATER_DIRS.length; d++) {
      const dx = WATER_DIRS[d][0];
      const dz = WATER_DIRS[d][1];
      const nx = cx + dx;
      const nz = cz + dz;
      if (!isNavigableWaterTile(state, nx, nz, byId)) continue;
      if (dx !== 0 && dz !== 0) {
        if (!isNavigableWaterTile(state, cx + dx, cz, byId) || !isNavigableWaterTile(state, cx, cz + dz, byId)) {
          continue;
        }
      }
      const nIdx = tileIndex(nx, nz, n);
      const stepLen = dx !== 0 && dz !== 0 ? Math.SQRT2 : 1.0;
      const shorePenalty = isShoreWaterTile(state, nx, nz, byId) ? 0.48 : 0;
      const jitter = waterTileJitter(nx, nz, variantSeed);
      const nextCost = cur.cost + stepLen + shorePenalty + jitter;
      if (nextCost <= 8.0 && nextCost < dist[nIdx]) {
        dist[nIdx] = nextCost;
        parent[nIdx] = cur.idx;
        originX[nIdx] = originX[cur.idx];
        originZ[nIdx] = originZ[cur.idx];
        heap.push(nIdx, nextCost);
      }
    }
  }

  let candidates = reached.filter((r) => r.euclid >= 2.2 && r.euclid <= 7.5);
  if (candidates.length === 0) candidates = reached.filter((r) => r.euclid >= 1.0);
  if (candidates.length === 0) candidates = reached;
  const openWater = candidates.filter((r) => !r.shore);
  const pool = openWater.length > 0 ? openWater : candidates;
  const pick = pool[Math.abs(variantSeed) % pool.length];

  // Reconstruct [dockTile, ..., fishingSpot]
  const rev: { x: number; z: number }[] = [];
  let p = pick.idx;
  while (p !== -1) {
    rev.push({ x: p % n, z: (p / n) | 0 });
    p = parent[p];
  }
  rev.reverse();
  return applyWaterRouteMeander(state, compressWaterRoute(rev, 4), variantSeed, byId);
}

export function triggerNavalPirateRaid(state: GameState): void {
  state.maritime ??= [];
  if (state.maritime.some((m) => m.kind === 'pirate_galley')) return;

  const candidates = [
    ...state.buildings.filter((b) => b.type === 'harbor' && !b.onFire),
    ...state.buildings.filter((b) => b.type === 'fishing_wharf' && !b.onFire),
  ];
  let chosenRoute: { x: number; z: number }[] | null = null;
  for (const b of candidates) {
    const r = findHarborWaterRoute(state, b, true, state.nextEntitySeq);
    if (r && r.length > 0) {
      chosenRoute = r;
      break;
    }
  }
  if (!chosenRoute) return;

  const start = chosenRoute[0];
  const end = chosenRoute[chosenRoute.length - 1];
  const nextIdx = chosenRoute.length > 1 ? 1 : 0;
  const nextWp = chosenRoute[nextIdx];
  state.maritime.push({
    id: `ship_${state.nextEntitySeq++}`,
    kind: 'pirate_galley',
    x: start.x,
    z: start.z,
    homeX: start.x,
    homeZ: start.z,
    targetX: end.x,
    targetZ: end.z,
    route: chosenRoute,
    routeIndex: nextIdx,
    heading: Math.atan2(nextWp.x - start.x, nextWp.z - start.z),
    phase: 'outbound',
    timer: 2.2,
    label: 'Cilician Pirate Galley',
    hp: 110,
    maxHp: 110,
  });
  pushChronicle(state, 'military', 'NAVAL RAID! A Cilician Pirate Galley approaches the Harbor—build coastal Watchtowers!');
}

export function stepMaritime(state: GameState, dt: number): void {
  state.maritime ??= [];
  if (state.maritime.length === 0) return;

  const byId = new Map<string, BuildingEntity>();
  for (const b of state.buildings) byId.set(b.id, b);
  const toRemove = new Set<string>();

  const handleArrival = (ship: MaritimeEntity): void => {
    if (ship.phase === 'outbound') {
      ship.phase = 'docked';
      ship.timer = ship.kind === 'galley' ? 3.5 : ship.kind === 'pirate_galley' ? 2.0 : 2.6;
      if (ship.kind === 'pirate_galley') {
        const plunder = Math.min(120, Math.max(0, Math.round(state.denarii)));
        state.denarii -= plunder;
        state.ratings.peace = Math.max(10, state.ratings.peace - 5);
        pushChronicle(state, 'military', `Pirate Galley raided the Harbor for ${plunder} Denarii before fleeing!`);
      }
      return;
    }

    if (ship.kind === 'galley' || ship.kind === 'pirate_galley') {
      // Galley completed its voyage off the horizon
      toRemove.add(ship.id);
      return;
    }

    // Fishing boat returned to wharf — verify wharf still exists before unloading catch
    const wharf = ship.homeBuildingId
      ? state.buildings.find((b) => b.id === ship.homeBuildingId && b.type === 'fishing_wharf')
      : state.buildings.find(
          (b) =>
            b.type === 'fishing_wharf' &&
            Math.abs(b.x - ship.homeX) < 1.2 &&
            Math.abs(b.z - ship.homeZ) < 1.8,
        );
    if (!wharf) {
      toRemove.add(ship.id);
      return;
    }
    if (wharf.workers > 0 && !wharf.onFire) {
      const catchAmt = Math.round(getBuildingStaffRatio(wharf) * 100) / 100;
      wharf.outputBuffer = Math.min(10, wharf.outputBuffer + catchAmt);
    }
    ship.phase = 'outbound';
    const nextRoute = findFishingWaterRoute(state, wharf, state.nextEntitySeq++);
    if (nextRoute && nextRoute.length > 0) {
      const start = nextRoute[0];
      const end = nextRoute[nextRoute.length - 1];
      const nextIdx = nextRoute.length > 1 ? 1 : 0;
      const nextWp = nextRoute[nextIdx];
      ship.x = start.x;
      ship.z = start.z;
      ship.homeX = start.x;
      ship.homeZ = start.z;
      ship.targetX = end.x;
      ship.targetZ = end.z;
      ship.route = nextRoute;
      ship.routeIndex = nextIdx;
      ship.heading = Math.atan2(nextWp.x - start.x, nextWp.z - start.z);
    } else {
      ship.route = undefined;
      ship.routeIndex = undefined;
      ship.targetX = ship.homeX;
      ship.targetZ = ship.homeZ;
    }
  };

  for (const ship of state.maritime) {
    if (ship.kind === 'pirate_galley' && (ship.hp ?? 100) <= 0) {
      toRemove.add(ship.id);
      continue;
    }

    const speed = ship.kind === 'pirate_galley' ? 1.45 : ship.kind === 'galley' ? 1.55 : 1.1;
    if (ship.phase === 'docked') {
      ship.timer -= dt;
      if (ship.timer <= 0) {
        ship.phase = 'returning';
        if (ship.route && ship.route.length > 0) {
          ship.routeIndex = Math.max(0, ship.route.length - 2);
        }
      }
      continue;
    }

    const isRouted = Boolean(ship.route && ship.route.length > 0);
    const goalX = ship.phase === 'outbound' ? ship.targetX : ship.homeX;
    const goalZ = ship.phase === 'outbound' ? ship.targetZ : ship.homeZ;
    const gdx = goalX - ship.x;
    const gdz = goalZ - ship.z;
    const goalDist = Math.hypot(gdx, gdz);
    const myRadius = getShipRadius(ship.kind);

    // Check docked-ship harbor occupancy so arriving ships wait/dock adjacent without clipping
    if (isRouted && ship.phase === 'outbound' && goalDist <= 1.05) {
      const blockedByDocked = state.maritime.some((other) => {
        if (other.id === ship.id || other.phase !== 'docked' || toRemove.has(other.id)) return false;
        const minSep = myRadius + getShipRadius(other.kind);
        const od = Math.hypot(other.x - goalX, other.z - goalZ);
        return od < minSep && goalDist <= minSep + 0.35;
      });
      if (blockedByDocked) {
        handleArrival(ship);
        continue;
      }
    }

    if (goalDist <= speed * dt + 0.08) {
      ship.x = goalX;
      ship.z = goalZ;
      handleArrival(ship);
      continue;
    }

    let dirX = gdx / goalDist;
    let dirZ = gdz / goalDist;

    if (isRouted && ship.route) {
      let idx = Math.max(
        0,
        Math.min(
          ship.route.length - 1,
          ship.routeIndex ?? (ship.phase === 'outbound' ? ship.route.length - 1 : 0),
        ),
      );
      // Advance smoothly past non-final waypoints within 0.62 tiles so sidestepping never loops back
      while (true) {
        const isFinal = ship.phase === 'outbound' ? idx >= ship.route.length - 1 : idx <= 0;
        const wpCheck = ship.route[idx];
        if (!isFinal && Math.hypot(wpCheck.x - ship.x, wpCheck.z - ship.z) <= 0.62) {
          idx = ship.phase === 'outbound' ? idx + 1 : idx - 1;
          ship.routeIndex = idx;
          continue;
        }
        break;
      }
      const wp = ship.route[idx];
      const wx = wp.x - ship.x;
      const wz = wp.z - ship.z;
      const wDist = Math.hypot(wx, wz);
      if (wDist <= speed * dt + 0.08) {
        const isFinal = ship.phase === 'outbound' ? idx >= ship.route.length - 1 : idx <= 0;
        if (isFinal) {
          ship.x = wp.x;
          ship.z = wp.z;
          handleArrival(ship);
          continue;
        }
        idx = ship.phase === 'outbound' ? idx + 1 : idx - 1;
        ship.routeIndex = idx;
      }
      const nextWp = ship.route[idx];
      const nwx = nextWp.x - ship.x;
      const nwz = nextWp.z - ship.z;
      const nwDist = Math.hypot(nwx, nwz);
      if (nwDist > 1e-4) {
        dirX = nwx / nwDist;
        dirZ = nwz / nwDist;
      }
    }

    // Legacy unrouted ships keep simple direct movement so mock tests stay untouched
    if (!isRouted) {
      ship.x += dirX * speed * dt;
      ship.z += dirZ * speed * dt;
      ship.heading = Math.atan2(dirX, dirZ);
      continue;
    }

    // Right-handed Y-up starboard normal: forward (dirX, 0, dirZ) x up (0, 1, 0) = (-dirZ, 0, dirX)
    const starX = -dirZ;
    const starZ = dirX;
    let avoidX = 0;
    let avoidZ = 0;
    let speedScale = 1.0;

    for (const other of state.maritime) {
      if (other.id === ship.id || toRemove.has(other.id)) continue;
      const rx = ship.x - other.x;
      const rz = ship.z - other.z;
      const d = Math.hypot(rx, rz);
      const minSep = myRadius + getShipRadius(other.kind);
      const detectDist = minSep * 2.6;
      if (d >= detectDist) continue;

      const ahead = -rx * dirX + -rz * dirZ;
      const latOffset = -rx * starX + -rz * starZ;
      let w = Math.pow(1 - d / detectDist, 1.35);
      if (d < minSep * 1.15) w *= 1.8;

      let pushX = 0;
      let pushZ = 0;
      if (d > 1e-4) {
        pushX = rx / d;
        pushZ = rz / d;
      } else {
        const sign = ship.id < other.id ? 1 : -1;
        pushX = starX * sign;
        pushZ = starZ * sign;
      }

      avoidX += pushX * w * 0.9;
      avoidZ += pushZ * w * 0.9;

      if (ahead > -0.2) {
        if (other.phase === 'docked') {
          const starClear = isNavigableWaterTile(
            state,
            Math.round(ship.x + starX * 0.9),
            Math.round(ship.z + starZ * 0.9),
            byId,
          );
          const portClear = isNavigableWaterTile(
            state,
            Math.round(ship.x - starX * 0.9),
            Math.round(ship.z - starZ * 0.9),
            byId,
          );
          const preferSide =
            starClear !== portClear ? (starClear ? 1 : -1) : latOffset >= 0 ? -1 : 1;
          avoidX += starX * preferSide * w * 1.25;
          avoidZ += starZ * preferSide * w * 1.25;
        } else {
          // Maritime starboard passing rule: oncoming ships both bear starboard (pass port-to-port)
          avoidX += starX * w * 1.25;
          avoidZ += starZ * w * 1.25;
        }
      }

      if (ahead > 0.15 && Math.abs(latOffset) < minSep * 0.7 && d < minSep * 1.4) {
        speedScale = Math.min(speedScale, Math.max(0.55, d / (minSep * 1.4)));
      }
    }

    const combX = dirX * speedScale + avoidX;
    const combZ = dirZ * speedScale + avoidZ;
    const combLen = Math.hypot(combX, combZ);
    const hasAvoid = Math.hypot(avoidX, avoidZ) > 0.05;
    let stepLen = speed * dt * Math.max(0.5, Math.min(1.1, speedScale));
    if (!hasAvoid && stepLen > goalDist) stepLen = goalDist;

    let moveX = combLen > 1e-4 ? (combX / combLen) * stepLen : dirX * stepLen;
    let moveZ = combLen > 1e-4 ? (combZ / combLen) * stepLen : dirZ * stepLen;

    const isWaterSafe = (nx: number, nz: number): boolean =>
      isNavigableWaterTile(state, Math.round(nx), Math.round(nz), byId);

    let nextX = ship.x;
    let nextZ = ship.z;
    const fwdComp = moveX * dirX + moveZ * dirZ;
    const latComp = moveX * starX + moveZ * starZ;
    const mirX = dirX * fwdComp - starX * latComp;
    const mirZ = dirZ * fwdComp - starZ * latComp;
    const slideSign = Math.abs(latComp) > 1e-4 ? Math.sign(latComp) : 1;
    const slideX = starX * slideSign * stepLen;
    const slideZ = starZ * slideSign * stepLen;
    const yieldX = dirX * stepLen * 0.55;
    const yieldZ = dirZ * stepLen * 0.55;

    if (isWaterSafe(ship.x + moveX, ship.z + moveZ)) {
      nextX = ship.x + moveX;
      nextZ = ship.z + moveZ;
    } else if (isWaterSafe(ship.x + mirX, ship.z + mirZ)) {
      nextX = ship.x + mirX;
      nextZ = ship.z + mirZ;
    } else if (isWaterSafe(ship.x + slideX, ship.z + slideZ)) {
      nextX = ship.x + slideX;
      nextZ = ship.z + slideZ;
    } else if (isWaterSafe(ship.x + yieldX, ship.z + yieldZ)) {
      nextX = ship.x + yieldX;
      nextZ = ship.z + yieldZ;
    }

    const actualDx = nextX - ship.x;
    const actualDz = nextZ - ship.z;
    const actualDist = Math.hypot(actualDx, actualDz);
    ship.x = nextX;
    ship.z = nextZ;
    if (actualDist > 1e-5) {
      const targetHeading = Math.atan2(actualDx, actualDz);
      const maxTurn = (ship.kind === 'fishing_boat' ? 5.2 : 3.4) * dt;
      ship.heading = turnAngleToward(ship.heading, targetHeading, maxTurn);
    }
  }

  // Post-step water-safe pair overlap guard (routed ships only)
  const active = state.maritime.filter((m) => m.route && m.route.length > 0 && !toRemove.has(m.id));
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (a.phase === 'docked' && b.phase === 'docked') continue;
      const rx = a.x - b.x;
      const rz = a.z - b.z;
      const d = Math.hypot(rx, rz);
      const minSep = getShipRadius(a.kind) + getShipRadius(b.kind);
      if (d >= minSep) continue;

      let nx = 0;
      let nz = 0;
      if (d > 1e-4) {
        nx = rx / d;
        nz = rz / d;
      } else {
        nx = -Math.cos(a.heading);
        nz = Math.sin(a.heading);
      }
      const overlap = minSep - d;
      const aDocked = a.phase === 'docked';
      const bDocked = b.phase === 'docked';
      const pushA = aDocked ? 0 : bDocked ? overlap : overlap * 0.52;
      const pushB = bDocked ? 0 : aDocked ? overlap : overlap * 0.52;

      if (pushA > 0) {
        const ax = a.x + nx * pushA;
        const az = a.z + nz * pushA;
        if (isNavigableWaterTile(state, Math.round(ax), Math.round(az), byId)) {
          a.x = ax;
          a.z = az;
        }
      }
      if (pushB > 0) {
        const bx = b.x - nx * pushB;
        const bz = b.z - nz * pushB;
        if (isNavigableWaterTile(state, Math.round(bx), Math.round(bz), byId)) {
          b.x = bx;
          b.z = bz;
        }
      }
    }
  }

  if (toRemove.size > 0) {
    state.maritime = state.maritime.filter((m) => !toRemove.has(m.id));
  }
}

export function stepWeather(state: GameState, dt: number): void {
  state.weatherTimer = (state.weatherTimer ?? 26) - dt;
  if (state.weatherTimer > 0) return;

  let next: WeatherType = 'clear';
  const roll = (state.year * 17 + state.month * 31 + Math.floor(state.simTime)) % 100;
  if (state.biome === 'northern' && state.alpineSubtype === 'icy') {
    if (state.season === 'Winter') next = roll < 82 ? 'snow' : 'clear';
    else if (state.season === 'Autumn') next = roll < 58 ? 'snow' : 'clear';
    else if (state.season === 'Spring') next = roll < 38 ? 'snow' : 'clear';
  } else if (state.biome === 'northern' && state.season === 'Winter') {
    next = roll < 70 ? 'snow' : 'clear';
  } else if (state.biome === 'arid' && (state.season === 'Summer' || state.season === 'Spring')) {
    next = roll < 52 ? 'sandstorm' : 'clear';
  } else if (state.biome === 'northern' && state.season === 'Autumn') {
    next = roll < 48 ? 'rain' : 'clear';
  } else if (state.season === 'Autumn' || state.season === 'Spring') {
    next = roll < 38 ? 'rain' : 'clear';
  }
  state.weather = next;
  state.weatherTimer = next === 'clear' ? 24 : 18;
}

const EARTHQUAKE_VULNERABLE_WATER: ReadonlySet<BuildingType> = new Set([
  'reservoir',
  'aqueduct',
  'fountain',
]);

export function triggerEarthquake(state: GameState): void {
  state.earthquakeShake = 1.0;
  let damagedCount = 0;
  for (const b of state.buildings) {
    if (BUILDINGS[b.type].collapseRiskRate > 0 || EARTHQUAKE_VULNERABLE_WATER.has(b.type)) {
      const dmg = b.collapseRisk > 45 ? 36 : 18;
      b.hp = Math.max(15, b.hp - dmg);
      b.collapseRisk = Math.min(100, b.collapseRisk + 24);
      if (b.collapseRisk > 65) damagedCount += 1;
    }
  }
  const desc =
    damagedCount > 0
      ? `Seismic shock rattled ${damagedCount} poorly engineered structures! Dispatch Engineers to inspect masonry.`
      : 'Seismic tremors shook the province, though well-engineered buildings held firm.';
  state.activeDisaster = {
    type: 'earthquake',
    title: 'Mediterranean Tremor',
    description: desc,
    remainingSec: 16,
  };
  pushChronicle(state, 'civic', `EARTHQUAKE! ${desc}`);
}

export function triggerPlagueOutbreak(state: GameState): void {
  const vulnerable = state.buildings.filter(
    (b) =>
      b.type === 'house' &&
      b.houseTier >= 1 &&
      !getHouseCoverage(state, b).hospitalCoverage,
  );
  if (vulnerable.length === 0) return;

  const targets = vulnerable.slice(0, Math.min(4, vulnerable.length));
  for (const h of targets) {
    h.plagueSeverity = Math.max(h.plagueSeverity ?? 0, 52);
    const sz = h.size ?? BUILDINGS[h.type].footprint ?? 1;
    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        if (inBounds(h.x + dx, h.z + dz, state.gridSize)) {
          state.tiles[tileIndex(h.x + dx, h.z + dz, state.gridSize)].plagueInfected = true;
        }
      }
    }
  }
  const desc = `${targets.length} residential blocks fell ill! Build a Grand Hospital or Doctor Clinics to cure the district.`;
  state.activeDisaster = {
    type: 'plague',
    title: 'Antonine Fever Outbreak',
    description: desc,
    remainingSec: 36,
  };
  pushChronicle(state, 'civic', `PLAGUE OUTBREAK! ${desc}`);
}

function stepDisasters(state: GameState, dt: number): void {
  if (state.earthquakeShake > 0) {
    state.earthquakeShake = Math.max(0, state.earthquakeShake - dt * 0.45);
  }
  if (!state.activeDisaster) return;
  state.activeDisaster.remainingSec -= dt;
  if (state.activeDisaster.type === 'plague') {
    const anyInfected = state.buildings.some((b) => b.type === 'house' && (b.plagueSeverity ?? 0) > 0);
    if (!anyInfected) {
      pushChronicle(state, 'civic', 'City physicians eradicated the fever outbreak!');
      state.activeDisaster = null;
      return;
    }
  }
  if (state.activeDisaster.remainingSec <= 0) {
    state.activeDisaster = null;
  }
}

function stepCampaignsAndRaids(state: GameState, dt: number): void {
  const scenario = SCENARIOS.find((s) => s.id === state.scenarioId) ?? SCENARIOS[0];
  const threat = state.sandboxConfig?.threatLevel ?? 'standard';
  const activeHostiles = state.walkers.some((w) => isHostileRole(w.role) && !w.koTimer);

  // Frontier raid timer (skipped in Sandbox Peaceful Builder mode)
  if (threat !== 'peaceful' && !activeHostiles) {
    state.raidTimer -= dt;
    state.raidWarningActive = state.raidTimer <= 16 && state.raidTimer > 0;
    if (state.raidTimer <= 0) {
      triggerRaidWave(state);
      if (state.raidWaveNumber >= 2) {
        triggerNavalPirateRaid(state);
      }
      const baseInterval = threat === 'siege' ? 65 : scenario.raidIntervalSec;
      state.raidTimer = Math.max(55, baseInterval - state.raidWaveNumber * 4);
      state.raidWarningActive = false;
    }
  }

  // Foreign military campaigns
  const levyBonus = hasEdict(state, 'legion_levy') ? 1.18 : 1.0;
  for (const camp of state.campaigns) {
    if (camp.status !== 'active') continue;
    camp.progressSec += dt;
    if (camp.progressSec < camp.durationSec) continue;

    const assigned = state.cohorts.filter((c) => camp.assignedCohortIds.includes(c.id));
    let romanPower = 0;
    for (const c of assigned) {
      const spec = COHORT_SPECS[c.type];
      let postureBonus = 1.0;
      if (camp.posture === 'flank' && c.type === 'equites') postureBonus = 1.3;
      if (camp.posture === 'siege' && c.type === 'sagittarii') postureBonus = 1.25;
      if ((camp.posture === 'flank' || camp.posture === 'siege') && c.type === 'velites') postureBonus = 1.15;
      if (camp.posture === 'assault' && c.type === 'hastati') postureBonus = 1.22;
      const marsBonus = state.gods.mars.mood >= 70 ? 1.18 : state.gods.mars.mood < 30 ? 0.86 : 1.0;
      romanPower +=
        spec.power * (c.soldiers / spec.maxSoldiers) * (0.7 + c.morale / 250) * postureBonus * marsBonus * levyBonus;
    }

    const won = romanPower >= camp.enemyStrength * 0.92;
    if (won) {
      camp.status = 'conquered';
      state.denarii += camp.rewardDenarii;
      state.ledger.tributeIncome += camp.rewardDenarii;
      state.ratings.favor = Math.min(100, state.ratings.favor + camp.rewardFavor);
      state.ratings.peace = Math.min(100, state.ratings.peace + 10);
      state.triumphalArchesEarned = (state.triumphalArchesEarned ?? 0) + 1;
      if (camp.rewardResource) {
        depositToStorage(state, camp.rewardResource.id, camp.rewardResource.amount);
      }
      camp.lastReport = `Decisive Victory! Spoils of ${camp.rewardDenarii} Denarii & 1 Triumphal Arch earned.`;
      pushChronicle(
        state,
        'military',
        `Victory in ${camp.name}! +${camp.rewardDenarii} Dn, +${camp.rewardFavor} Favor, & Triumphal Arch unlocked!`,
      );
      for (const c of assigned) {
        c.status = 'garrison';
        c.campaignId = null;
        c.experience = Math.min(100, c.experience + 24);
        c.morale = Math.min(100, c.morale + 10);
        c.soldiers = Math.min(c.soldiers, Math.max(4, c.soldiers - Math.max(1, Math.round(camp.difficulty * 1.5))));
      }
    } else {
      camp.status = 'available';
      camp.progressSec = 0;
      camp.lastReport = `Repulsed by ${camp.enemyName}. Send stronger or better-paired cohorts.`;
      state.ratings.favor = Math.max(0, state.ratings.favor - 6);
      pushChronicle(state, 'military', `Campaign ${camp.name} repulsed; surviving cohorts returned to fort.`);
      for (const c of assigned) {
        c.status = 'garrison';
        c.campaignId = null;
        c.morale = Math.max(30, c.morale - 15);
        c.soldiers = Math.min(c.soldiers, Math.max(1, Math.floor(c.soldiers * 0.55)));
      }
    }
    camp.assignedCohortIds = [];
  }

  // Garrison cohort recovery when weapons are available (zero-weapons auxiliaries recover from population)
  const recoveryMod = hasEdict(state, 'legion_levy') ? 35 : 60;
  for (const c of state.cohorts) {
    if (c.status === 'garrison' && c.soldiers < c.maxSoldiers && Math.floor(state.simTime * 10) % recoveryMod === 0) {
      if (COHORT_SPECS[c.type].weaponsCost === 0) {
        if (state.ratings.population >= 20) {
          c.soldiers = Math.min(c.maxSoldiers, c.soldiers + 1);
        }
      } else if (withdrawFromStorage(state, 'weapons', 1) >= 1) {
        c.soldiers = Math.min(c.maxSoldiers, c.soldiers + 2);
      }
    }
  }
}

export function triggerRaidWave(state: GameState): void {
  state.raidWaveNumber += 1;
  const count = Math.min(6, 2 + Math.floor(state.raidWaveNumber * 0.9));
  const midX = Math.floor(state.gridSize * 0.5);
  for (let i = 0; i < count; i++) {
    const rx = Math.max(2, Math.min(state.gridSize - 3, midX - 4 + ((i * 2 + state.raidWaveNumber) % 10)));
    spawnWalker(state, 'raider', rx, 1, null, {
      hp: 75 + state.raidWaveNumber * 12,
      maxHp: 75 + state.raidWaveNumber * 12,
      attack: 14 + state.raidWaveNumber * 2,
    });
  }
  const hasSiegeRam = state.raidWaveNumber >= 2;
  if (hasSiegeRam) {
    spawnWalker(state, 'siege_ram', midX, 1, null, {
      hp: 190 + state.raidWaveNumber * 18,
      maxHp: 190 + state.raidWaveNumber * 18,
      attack: 28,
      speed: 1.05,
    });
  }
  pushChronicle(
    state,
    'military',
    hasSiegeRam
      ? `Frontier siege! ${count} Raiders and a Battering Ram crossed the north ridge (Wave ${state.raidWaveNumber}).`
      : `Frontier alarm! ${count} Barbarian Raiders crossed the north ridge (Wave ${state.raidWaveNumber}).`,
  );
}

export function applyDivineInterventions(state: GameState, force = false): string | null {
  if (!force) {
    state.godInterventionTimer = (state.godInterventionTimer ?? 2) - 1;
    if (state.godInterventionTimer > 0) return null;
  }

  // Wrath takes priority if any Roman deity is severely neglected (mood <= 25) — angriest god curses first!
  const gods = state.gods;
  const angryGods = (['ceres', 'mercury', 'mars', 'jupiter', 'venus'] as GodId[])
    .filter((gid) => gods[gid].mood <= 25)
    .sort((a, b) => gods[a].mood - gods[b].mood);

  if (angryGods.length > 0) {
    const cursedGod = angryGods[0];
    state.godInterventionTimer = 3;

    if (cursedGod === 'ceres') {
      // Curse of Ceres: Harvest Blight — withers active farms and spoils 40% of stored food!
      let totalSpoiled = 0;
      for (const fRes of ['wheat', 'fruit', 'bread'] as ResourceId[]) {
        const spoiled = Math.floor(state.stockpile[fRes] * 0.4);
        if (spoiled > 0) {
          withdrawFromStorage(state, fRes, spoiled);
          totalSpoiled += spoiled;
        }
      }
      for (const b of state.buildings) {
        if (BUILDINGS[b.type].category === 'agriculture') {
          b.productionProgress = 0;
          b.outputBuffer = Math.floor(b.outputBuffer * 0.5);
        }
      }
      pushChronicle(
        state,
        'religion',
        `Curse of Ceres! Locust blight withered province farms and spoiled ${totalSpoiled} stored food!`,
      );
      return 'ceres_wrath';
    }

    if (cursedGod === 'mercury') {
      // Curse of Mercury: Sunken Trade & Looted Warehouses — ruins trade goods, delays caravans & drains coffers!
      let goodsLost = 0;
      for (const r of ['pottery', 'furniture', 'olive_oil', 'wine', 'marble'] as ResourceId[]) {
        const lost = Math.floor(state.stockpile[r] * 0.35);
        if (lost > 0) {
          withdrawFromStorage(state, r, lost);
          goodsLost += lost;
        }
      }
      for (const city of state.tradeCities) {
        if (city.isOpen) city.nextCaravanTimer += 18;
      }
      const goldLoss = Math.min(240, Math.floor(Math.max(0, state.denarii) * 0.12));
      if (goldLoss > 0) state.denarii -= goldLoss;
      pushChronicle(
        state,
        'religion',
        `Curse of Mercury! Storms ruined ${goodsLost} warehouse trade goods, delayed caravans, and cost ${goldLoss} Dn!`,
      );
      return 'mercury_wrath';
    }

    if (cursedGod === 'mars') {
      // Curse of Mars: Shattered Legions & Frontier Raiders!
      for (const c of state.cohorts) {
        c.morale = Math.max(15, c.morale - 25);
      }
      for (const b of state.buildings) {
        if (BUILDINGS[b.type].category === 'military') {
          b.collapseRisk = Math.min(90, b.collapseRisk + 25);
        }
      }
      if ((state.sandboxConfig?.threatLevel ?? 'standard') !== 'peaceful') {
        state.raidTimer = Math.min(state.raidTimer, 4);
        pushChronicle(
          state,
          'religion',
          'Curse of Mars! Legion morale collapses and furious barbarian raiders surge toward the city!',
        );
      } else {
        const lostWeapons = Math.floor(state.stockpile.weapons * 0.35);
        if (lostWeapons > 0) withdrawFromStorage(state, 'weapons', lostWeapons);
        pushChronicle(
          state,
          'religion',
          `Curse of Mars! Armories corrode (-${lostWeapons} Weapons) and garrison morale plummets!`,
        );
      }
      return 'mars_wrath';
    }

    if (cursedGod === 'jupiter') {
      // Curse of Jupiter: Thunderbolts from Clear Skies — ignites up to 3 buildings & slashes Imperial Favor!
      state.ratings.favor = Math.max(0, state.ratings.favor - 10);
      const targets = state.buildings.filter(
        (b) => !b.onFire && BUILDINGS[b.type].fireRiskRate > 0 && (b.type !== 'house' || b.houseTier > 0),
      );
      let struck = 0;
      for (let i = 0; i < Math.min(3, targets.length); i++) {
        const idx = (state.month * 7 + i * 13) % targets.length;
        const target = targets[idx];
        if (target && !target.onFire) {
          target.fireRisk = 100;
          target.onFire = true;
          struck += 1;
        }
      }
      pushChronicle(
        state,
        'religion',
        `Curse of Jupiter! Thunderbolts ignited ${struck || 1} district structures and darkened Caesar's Favor (-10)!`,
      );
      return 'jupiter_wrath';
    }

    // Curse of Venus: Pestilence, Despair & Street Riots!
    let infected = 0;
    let riotRoad: { x: number; z: number } | null = null;
    for (const b of state.buildings) {
      if (b.type === 'house' && b.houseTier >= 1) {
        b.happiness = Math.max(10, b.happiness - 18);
        b.crimeRisk = Math.min(100, b.crimeRisk + 28);
        if (infected < 4) {
          b.plagueSeverity = Math.min(100, (b.plagueSeverity ?? 0) + 45);
          const sz = b.size ?? BUILDINGS[b.type].footprint ?? 1;
          for (let dz = 0; dz < sz; dz++) {
            for (let dx = 0; dx < sz; dx++) {
              if (inBounds(b.x + dx, b.z + dz, state.gridSize)) {
                state.tiles[tileIndex(b.x + dx, b.z + dz, state.gridSize)].plagueInfected = true;
              }
            }
          }
          infected += 1;
        }
        if (!riotRoad) {
          const adj = getAdjacentRoads(state, b.x, b.z, false);
          if (adj.length > 0) riotRoad = adj[0];
        }
      }
    }
    state.diseaseRisk = Math.min(100, state.diseaseRisk + 20);
    if (riotRoad && state.walkers.filter((w) => w.role === 'rioter' && !w.koTimer).length < 4) {
      spawnWalker(state, 'rioter', riotRoad.x, riotRoad.z, null, {
        stepsRemaining: 24,
        thought: 'Venus has forsaken Aurelia! Fever and despair rule these streets!',
      });
    }
    pushChronicle(
      state,
      'religion',
      'Curse of Venus! Pestilence, gloom, and street unrest sweep through residential districts!',
    );
    return 'venus_wrath';
  }

  // Blessings for exalted deities (mood >= 82), rotated deterministically by month
  const blessingOrder: GodId[] = ['ceres', 'mercury', 'mars', 'jupiter', 'venus'];
  const startIdx = (state.year + state.month) % blessingOrder.length;
  for (let i = 0; i < blessingOrder.length; i++) {
    const gid = blessingOrder[(startIdx + i) % blessingOrder.length];
    if (gods[gid].mood < 82) continue;
    state.godInterventionTimer = 3;
    if (gid === 'ceres') {
      depositToStorage(state, 'wheat', 12);
      depositToStorage(state, 'fruit', 8);
      pushChronicle(state, 'religion', 'Blessing of Ceres! Bountiful harvest fills granaries (+12 Wheat, +8 Fruit).');
      return 'ceres_blessing';
    }
    if (gid === 'mercury') {
      state.denarii += 200;
      depositToStorage(state, 'olive_oil', 6);
      pushChronicle(state, 'religion', 'Blessing of Mercury! Prosperous winds yield +200 Dn & +6 Olive Oil.');
      return 'mercury_blessing';
    }
    if (gid === 'mars') {
      for (const c of state.cohorts) {
        c.morale = Math.min(100, c.morale + 15);
        c.experience = Math.min(100, c.experience + 10);
      }
      depositToStorage(state, 'weapons', 6);
      pushChronicle(state, 'religion', 'Blessing of Mars! Legions surge in zeal and armories gain +6 Weapons.');
      return 'mars_blessing';
    }
    if (gid === 'jupiter') {
      state.ratings.favor = Math.min(100, state.ratings.favor + 6);
      for (const b of state.buildings) {
        if (b.onFire) {
          b.onFire = false;
          b.fireRisk = 0;
        }
      }
      pushChronicle(state, 'religion', 'Blessing of Jupiter! Gentle rains quell flames and boost Favor +6.');
      return 'jupiter_blessing';
    }
    if (gid === 'venus') {
      for (const b of state.buildings) {
        if (b.type === 'house' && b.houseTier >= 1) {
          b.happiness = Math.min(100, b.happiness + 14);
          b.plagueSeverity = 0;
        }
      }
      state.diseaseRisk = Math.max(0, state.diseaseRisk - 12);
      pushChronicle(state, 'religion', 'Blessing of Venus! Joy and vigor fill the city (+14 Happiness, health restored).');
      return 'venus_blessing';
    }
  }
  return null;
}

function stepMonthlyCycle(state: GameState): void {
  state.month += 1;
  if (state.month > 12) {
    state.month = 1;
    state.year += 1;
  }
  state.season = getSeasonForMonth(state.month);

  // Grain Dole monthly food consumption
  if (hasEdict(state, 'grain_dole')) {
    const breadAvail = state.stockpile.bread ?? 0;
    const wheatAvail = state.stockpile.wheat ?? 0;
    if (breadAvail + wheatAvail >= 4) {
      const fromBread = withdrawFromStorage(state, 'bread', 4);
      if (fromBread < 4) {
        withdrawFromStorage(state, 'wheat', 4 - fromBread);
      }
    } else {
      state.activeEdicts = state.activeEdicts.filter((e) => e !== 'grain_dole');
      pushChronicle(state, 'civic', 'Granaries emptied—Cura Annonae Grain Dole suspended.');
    }
  }

  // Gentle monthly food-variety expiry: if a food type has 0 units in both stockpiles and staffed market stalls,
  // drop at most 1 unavailable variety per house per month so cutting off food supplies genuinely devolves high tiers.
  const availableFoodTypes = new Set<ResourceId>();
  for (const fRes of FOOD_RESOURCES) {
    if ((state.stockpile[fRes] ?? 0) > 0) {
      availableFoodTypes.add(fRes);
    }
  }
  for (const mk of state.buildings) {
    if (mk.type !== 'market' || mk.onFire || mk.workers <= 0 || !mk.localInventory) continue;
    for (const fRes of FOOD_RESOURCES) {
      if ((mk.localInventory[fRes] ?? 0) > 0) availableFoodTypes.add(fRes);
    }
  }
  for (const h of state.buildings) {
    if (h.type !== 'house' || h.houseTier < 1 || !h.foodTypes || h.foodTypes.length <= 1) continue;
    const staleIdx = h.foodTypes.findIndex((f) => !availableFoodTypes.has(f));
    if (staleIdx !== -1) {
      h.foodTypes.splice(staleIdx, 1);
    }
  }

  // Upkeep, Wages & Governor Salary
  const upkeepMult = hasEdict(state, 'vigiles_charter') ? 1.15 : 1.0;
  let upkeep = 0;
  for (const b of state.buildings) {
    upkeep += BUILDINGS[b.type].upkeep;
  }
  upkeep = Math.round(upkeep * upkeepMult);

  const wageCost = Math.round((state.totalWorkforce * state.wageRate) / 22) + state.governorSalary;
  state.personalDenarii += state.governorSalary;
  if (state.governorSalary <= 15) state.ratings.favor = Math.min(100, state.ratings.favor + 1);
  else if (state.governorSalary >= 55) state.ratings.favor = Math.max(0, state.ratings.favor - 1);

  const freePortTaxMult = hasEdict(state, 'free_port') ? 0.85 : 1.0;
  const baseTax = state.buildings
    .filter((b) => b.type === 'house' && b.houseTier >= 1)
    .reduce(
      (acc, h) =>
        acc +
        Math.round(
          ((HOUSING_TIERS[h.houseTier - 1].taxPerMonth * (h.size === 2 ? 4 : 1) * state.taxRate) / 14) *
            freePortTaxMult,
        ),
      0,
    );

  state.denarii += baseTax - upkeep - wageCost;
  state.ledger.taxIncome += baseTax;
  state.ledger.wageExpense = wageCost;
  state.ledger.upkeepExpense = upkeep;
  state.ledger.netBalance =
    state.ledger.taxIncome +
    state.ledger.exportIncome +
    state.ledger.tributeIncome -
    state.ledger.wageExpense -
    state.ledger.upkeepExpense -
    state.ledger.importExpense;

  state.ledger.history.push(Math.round(state.denarii));
  if (state.ledger.history.length > 14) state.ledger.history.shift();

  // Reset monthly rolling counters accurately (avoid double-counting next month's tax_collector revenue)
  state.ledger.taxIncome = 0;
  state.ledger.exportIncome = 0;
  state.ledger.tributeIncome = 0;
  state.ledger.importExpense = 0;

  // Dynamic Market Shocks
  if (state.activeShock) {
    state.activeShock.monthsRemaining -= 1;
    if (state.activeShock.monthsRemaining <= 0) {
      pushChronicle(state, 'trade', `Market stabilized: ${state.activeShock.title} has ended.`);
      state.activeShock = null;
    }
  } else if (state.month % 4 === 1) {
    const tpl = MARKET_SHOCK_TEMPLATES[(state.year + state.month) % MARKET_SHOCK_TEMPLATES.length];
    state.activeShock = { id: `shock_${state.nextEntitySeq++}`, ...tpl, monthsRemaining: 4 };
    pushChronicle(state, 'trade', `Market Shock: ${tpl.title} — ${tpl.description}`);
  }

  // Dynamic market price oscillation + active Market Shock multiplier
  for (let i = 0; i < RESOURCE_LIST.length; i++) {
    const r = RESOURCE_LIST[i];
    const base = RESOURCES[r].basePrice;
    const wave = Math.sin(state.year * 1.7 + state.month * 0.9 + i * 1.3) * 0.14;
    const scarcity = state.stockpile[r] < 8 ? 0.08 : state.stockpile[r] > 50 ? -0.06 : 0;
    const shockMult = state.activeShock && state.activeShock.resource === r ? state.activeShock.priceMultiplier : 1.0;
    state.marketPrices[r] = Math.max(8, Math.round(base * (1 + wave + scarcity) * shockMult));
  }

  // Periodic Provincial Dilemmas (Governor's Rulings)
  if (!state.activeDilemma && state.month % 5 === 3) {
    const tpl = DILEMMA_TEMPLATES[(state.year + state.month) % DILEMMA_TEMPLATES.length];
    state.activeDilemma = {
      id: `dil_${state.nextEntitySeq++}`,
      title: tpl.title,
      description: tpl.description,
      choices: tpl.choices,
    };
    pushChronicle(state, 'imperial', `Senate Petition awaits your ruling: ${tpl.title} (open Advisors).`);
  }

  // City Sanitation & Disease Risk calculation (Clinics, Barbers, Bathhouses, Grand Hospitals)
  const houses = state.buildings.filter((b) => b.type === 'house' && b.houseTier >= 1);
  const clinicsCovered = houses.filter((h) => state.tiles[tileIndex(h.x, h.z, state.gridSize)].healthCoverage).length;
  const barbersCovered = houses.filter((h) => state.tiles[tileIndex(h.x, h.z, state.gridSize)].barberCoverage).length;
  const hospitalsCovered = houses.filter((h) => state.tiles[tileIndex(h.x, h.z, state.gridSize)].hospitalCoverage).length;
  const bathsCovered = houses.filter((h) => state.tiles[tileIndex(h.x, h.z, state.gridSize)].bathCoverage).length;
  const healthPct =
    houses.length > 0
      ? Math.min(1, (clinicsCovered * 0.45 + bathsCovered * 0.3 + barbersCovered * 0.15 + hospitalsCovered * 0.4) / houses.length)
      : 1;
  const targetDisease = Math.max(4, Math.min(85, Math.round((1 - healthPct) * 65 + Math.max(0, state.totalPopulation - 180) * 0.06)));
  state.diseaseRisk = Math.round(state.diseaseRisk + (targetDisease - state.diseaseRisk) * 0.3);
  const disastersSetting = state.sandboxConfig?.disasters ?? 'standard';
  const plagueThreshold = disastersSetting === 'frequent' ? 42 : 58;
  if (disastersSetting !== 'off' && state.diseaseRisk >= plagueThreshold && !state.activeDisaster) {
    triggerPlagueOutbreak(state);
  } else if (state.diseaseRisk >= 68 && state.month % 3 === 0) {
    pushChronicle(state, 'civic', 'Aedile warning: Urban fever spreads in cramped Insulae. Build Doctor Clinics & Hospitals!');
  }

  // Deterministic seismic activity in Mediterranean & Arid provinces (respects Sandbox Disasters toggle)
  const quakeCadence = disastersSetting === 'frequent' ? 2 : 4;
  if (
    disastersSetting !== 'off' &&
    state.year > 112 &&
    state.month === 8 &&
    state.biome !== 'northern' &&
    !state.activeDisaster &&
    state.year % quakeCadence === 1
  ) {
    triggerEarthquake(state);
  }

  // Peaceful Frontier Native Tribute when Native Villages are pacified by Mission Posts
  const nativeHuts = state.buildings.filter((b) => b.type === 'native_hut').length;
  if (nativeHuts > 0 && (state.nativeHarmony ?? 55) >= 75 && state.month % 3 === 0) {
    depositToStorage(state, 'timber', 6);
    state.denarii += 75;
    pushChronicle(state, 'trade', 'Friendly Native Villages delivered frontier timber & 75 Dn tribute!');
  }

  // Population Age Demographics evolution (driven by health care, Grain Dole, and prosperity)
  const demo = state.demographics ?? {
    youthPct: 24,
    workerPct: 62,
    elderPct: 14,
    youthCount: 0,
    workerCount: 0,
    elderCount: 0,
    patricianCount: 0,
  };
  const targetYouth = Math.max(18, Math.min(30, 22 + (hasEdict(state, 'grain_dole') ? 4 : 0) + (hospitalsCovered > 0 ? 2 : 0)));
  const targetElder = Math.max(10, Math.min(22, 12 + (hospitalsCovered > 0 ? 4 : 0) + (state.diseaseRisk < 25 ? 2 : -2)));
  demo.youthPct = Math.round(demo.youthPct + (targetYouth - demo.youthPct) * 0.2);
  demo.elderPct = Math.round(demo.elderPct + (targetElder - demo.elderPct) * 0.2);
  demo.workerPct = Math.max(48, 100 - demo.youthPct - demo.elderPct);
  state.demographics = demo;
  allocateWorkforce(state);

  // Pantheon mood drift + Active Divine Blessings (mood >= 82) & Wrath (mood <= 20) for all 5 gods!
  for (const g of Object.values(state.gods)) {
    const target = Math.min(100, 48 + g.temples * 24);
    g.mood = Math.round(g.mood + (target - g.mood) * 0.25);
    g.festivalCooldown = Math.max(0, g.festivalCooldown - 1);
  }
  applyDivineInterventions(state);

  // Emperor Requests countdown & new dispatches
  for (const req of state.emperorRequests) {
    if (req.fulfilled) continue;
    req.daysRemaining -= 30;
    if (req.daysRemaining <= 0) {
      req.fulfilled = true;
      state.ratings.favor = Math.max(0, state.ratings.favor - req.penaltyFavor);
      pushChronicle(state, 'imperial', `Missed Emperor's request (${req.title}). Favor -${req.penaltyFavor}.`);
    }
  }
  const activeReqs = state.emperorRequests.filter((r) => !r.fulfilled);
  if (activeReqs.length === 0 && state.month % 4 === 0) {
    const pool: { title: string; resource: ResourceId; amount: number }[] = [
      { title: 'Legion Provisions', resource: 'bread', amount: 18 },
      { title: 'Imperial Amphora Tribute', resource: 'olive_oil', amount: 14 },
      { title: 'Forum Marble Shipment', resource: 'marble', amount: 12 },
      { title: 'Frontier Gladii Supply', resource: 'weapons', amount: 10 },
      { title: 'Senate Banquet Vintage', resource: 'wine', amount: 12 },
      { title: 'Mediterranean Orchard Tribute', resource: 'fruit', amount: 14 },
    ];
    const pick = pool[(state.year + state.month) % pool.length];
    state.emperorRequests.unshift({
      id: `req_${state.nextEntitySeq++}`,
      title: pick.title,
      resource: pick.resource,
      amount: pick.amount,
      daysRemaining: 180,
      rewardFavor: 14,
      penaltyFavor: 10,
      fulfilled: false,
    });
    pushChronicle(state, 'imperial', `Imperial dispatch: Rome requests ${pick.amount} ${RESOURCES[pick.resource].name}.`);
  }

  // Compute 5 Imperial Ratings (with Caesar 3 entertainment feeder bonuses!)
  const avgTier = houses.length > 0 ? houses.reduce((s, h) => s + h.houseTier, 0) / houses.length : 1;
  const avgHappy = houses.length > 0 ? houses.reduce((s, h) => s + h.happiness, 0) / houses.length : 50;
  const temples = state.buildings.filter((b) => b.type === 'temple').length;
  const oracles = state.buildings.filter((b) => b.type === 'oracle').length;
  const baths = state.buildings.filter((b) => b.type === 'bathhouse').length;
  const clinics = state.buildings.filter((b) => b.type === 'clinic').length;
  const barbers = state.buildings.filter((b) => b.type === 'barber').length;
  const hospitals = state.buildings.filter((b) => b.type === 'hospital').length;
  const schools = state.buildings.filter((b) => b.type === 'school').length;
  const academies = state.buildings.filter((b) => b.type === 'academy').length;
  const theaters = state.buildings.filter((b) => b.type === 'theater').length;
  const arenas = state.buildings.filter((b) => b.type === 'amphitheater').length;
  const colosseums = state.buildings.filter((b) => b.type === 'colosseum').length;
  const hippodromes = state.buildings.filter((b) => b.type === 'hippodrome').length;
  const suppliedTheaters = state.buildings.filter(
    (b) => b.type === 'theater' && !b.onFire && Boolean(b.feederReady),
  ).length;
  const suppliedArenasActors = state.buildings.filter(
    (b) => b.type === 'amphitheater' && !b.onFire && (b.venueSupplyTimers?.actor ?? 0) > 0,
  ).length;
  const suppliedArenasGlads = state.buildings.filter(
    (b) => b.type === 'amphitheater' && !b.onFire && (b.venueSupplyTimers?.gladiator ?? 0) > 0,
  ).length;
  const suppliedColosseums = state.buildings.filter(
    (b) => b.type === 'colosseum' && !b.onFire && Boolean(b.feederReady),
  ).length;
  const suppliedHippodromes = state.buildings.filter(
    (b) => b.type === 'hippodrome' && !b.onFire && Boolean(b.feederReady),
  ).length;
  const actorColonies = state.buildings.filter((b) => b.type === 'actor_colony' && b.workers >= 3 && !b.onFire).length;
  const gladiatorSchools = state.buildings.filter((b) => b.type === 'gladiator_school' && b.workers >= 4 && !b.onFire).length;
  const lionHouses = state.buildings.filter((b) => b.type === 'lion_house' && b.workers >= 4 && !b.onFire).length;
  const chariotMakers = state.buildings.filter((b) => b.type === 'chariot_maker' && b.workers >= 4 && !b.onFire).length;
  const monuments = state.buildings.filter((b) => b.type === 'monument').length;
  const triumphalArches = state.buildings.filter((b) => b.type === 'triumphal_arch').length;
  const governorVillas = state.buildings.filter((b) => b.type === 'governor_villa').length;
  const forums = state.buildings.filter((b) => b.type === 'forum').length;
  const senates = state.buildings.filter((b) => b.type === 'senate').length;

  const feederBonus =
    (suppliedTheaters + suppliedArenasActors > 0
      ? suppliedTheaters * 8 + suppliedArenasActors * 6 + actorColonies * 6
      : 0) +
    (suppliedArenasGlads + suppliedColosseums > 0
      ? (suppliedArenasGlads + suppliedColosseums) * 10 + gladiatorSchools * 8
      : 0) +
    (suppliedColosseums > 0 ? suppliedColosseums * 20 + lionHouses * 8 : 0) +
    (suppliedHippodromes > 0 ? suppliedHippodromes * 12 + chariotMakers * 6 : 0);

  state.ratings.population = state.totalPopulation;
  state.ratings.prosperity = Math.min(
    100,
    Math.round(
      avgTier * 7 +
        (state.ledger.netBalance > 0 ? 15 : 0) +
        (state.denarii > 2000 ? 12 : 4) +
        avgHappy * 0.2 +
        governorVillas * 8 +
        triumphalArches * 6,
    ),
  );
  state.ratings.culture = Math.min(
    100,
    Math.round(
      temples * 11 +
        oracles * 24 +
        baths * 13 +
        clinics * 8 +
        barbers * 5 +
        hospitals * 16 +
        schools * 10 +
        academies * 16 +
        theaters * 16 +
        arenas * 22 +
        colosseums * 30 +
        hippodromes * 24 +
        feederBonus +
        monuments * 18 +
        triumphalArches * 20 +
        forums * 4 +
        senates * 10,
    ),
  );
  // Update city crime rate & peace rating
  state.cityCrimeRate =
    houses.length > 0
      ? Math.round(houses.reduce((s, h) => s + h.crimeRisk, 0) / houses.length)
      : 0;
  const activeHostiles = state.walkers.filter((w) => isHostileRole(w.role) && !w.koTimer).length;
  if (activeHostiles === 0 && state.cityCrimeRate < 40) {
    state.ratings.peace = Math.min(100, state.ratings.peace + 3);
  } else if (state.cityCrimeRate >= 50) {
    state.ratings.peace = Math.max(10, state.ratings.peace - 2);
  }
  if (state.gods.jupiter.mood >= 75) {
    state.ratings.favor = Math.min(100, state.ratings.favor + 1);
  }

  // Caesar's Wrath Invasion (classic Caesar 3 low-favor punishment, skipped in Endless Sandbox)
  if (!state.endless && state.ratings.favor <= 14 && !state.caesarInvasionTriggered) {
    state.caesarInvasionTriggered = true;
    const midX = Math.floor(state.gridSize * 0.5);
    for (let i = 0; i < 3; i++) {
      spawnWalker(state, 'imperial_legion', Math.max(2, midX - 2 + i * 2), 1, null, {
        hp: 150,
        maxHp: 150,
        attack: 26,
        speed: 1.75,
      });
    }
    pushChronicle(
      state,
      'imperial',
      'CAESAR’S WRATH! Imperial Legions march from Rome to depose you—rally cohorts or appease Caesar!',
    );
  }

  // Temporary debt penalties (authentic Caesar 3): interest + Imperial Favor & morale pressure
  if (state.denarii < 0) {
    const interest = Math.max(10, Math.round(Math.abs(state.denarii) * DEBT_INTEREST_RATE));
    state.denarii -= interest;
    state.ledger.upkeepExpense += interest;
    state.monthsInDebt += 1;

    if (!state.endless) {
      const severeDebt = state.denarii < -500;
      const favorDrop = severeDebt ? 7 : 3;
      state.ratings.favor = Math.max(0, state.ratings.favor - favorDrop);
      if (state.denarii < -300) {
        for (const b of state.buildings) {
          if (b.type === 'house' && b.houseTier >= 1) {
            b.happiness = Math.max(15, b.happiness - 4);
          }
        }
      }
      if (state.monthsInDebt === 1) {
        pushChronicle(
          state,
          'imperial',
          `Treasury in debt (${Math.round(state.denarii)} Dn)! 5% monthly interest & Favor penalties apply.`,
        );
      } else if (severeDebt && state.monthsInDebt === 3) {
        pushChronicle(
          state,
          'imperial',
          'Rome warns: Prolonged heavy debt will end your governorship! Restore solvency.',
        );
      }
    }
  } else {
    state.monthsInDebt = 0;
  }

  // Endless Sandbox mode plays indefinitely without bankruptcy game-over or mission victory cutoff
  if (state.endless) return;

  // Prolonged bankruptcy defeat condition
  const deepBankruptcy = state.denarii < DEBT_LIMIT && state.monthsInDebt >= 2;
  const prolongedDebt = state.denarii < -500 && state.monthsInDebt >= 6;
  if (deepBankruptcy || prolongedDebt || state.ratings.favor <= 5) {
    state.screen = 'defeat';
    state.endSummary = {
      won: false,
      reason:
        state.ratings.favor <= 5
          ? 'Caesar recalled your governorship after Imperial Favor collapsed.'
          : 'Provincial treasury suffered prolonged bankruptcy.',
      population: state.totalPopulation,
      denarii: Math.round(state.denarii),
      favor: state.ratings.favor,
      yearsElapsed: state.year - 112,
      campaignsConquered: state.campaigns.filter((c) => c.status === 'conquered').length,
    };
    return;
  }

  // Victory check (only once per charter unless Endless)
  if (state.victoryAchieved || state.endless) return;
  const scenario = SCENARIOS.find((s) => s.id === state.scenarioId) ?? SCENARIOS[0];
  const t = scenario.targets;
  if (
    state.ratings.population >= t.population &&
    state.ratings.prosperity >= t.prosperity &&
    state.ratings.culture >= t.culture &&
    state.ratings.peace >= t.peace &&
    state.ratings.favor >= t.favor
  ) {
    state.victoryAchieved = true;
    state.screen = 'victory';
    state.endSummary = {
      won: true,
      reason: `You fulfilled all Imperial mandates for ${scenario.name} and earned a Roman Triumph!`,
      population: state.totalPopulation,
      denarii: Math.round(state.denarii),
      favor: state.ratings.favor,
      yearsElapsed: Math.max(1, state.year - 112),
      campaignsConquered: state.campaigns.filter((c) => c.status === 'conquered').length,
    };
    recordScenarioVictory(state);
  }
}

function stepWildAnimals(state: GameState, dt: number): void {
  const animals = state.animals;
  if (!animals || animals.length === 0) return;
  const gs = state.gridSize;

  const isPassable = (gx: number, gz: number, baseElev: number): boolean => {
    if (!inBounds(gx, gz, gs)) return false;
    const t = state.tiles[tileIndex(gx, gz, gs)];
    if (t.buildingId) return false;
    if (
      t.terrain === 'water' ||
      t.terrain === 'cliff' ||
      t.terrain === 'rock' ||
      t.terrain === 'glacier' ||
      t.terrain === 'dune'
    ) {
      return false;
    }
    return Math.abs(t.elevation - baseElev) <= 0.45;
  };

  for (let i = 0; i < animals.length; i++) {
    const a = animals[i];
    const curGx = Math.max(0, Math.min(gs - 1, Math.floor(a.x)));
    const curGz = Math.max(0, Math.min(gs - 1, Math.floor(a.z)));
    const curTile = state.tiles[tileIndex(curGx, curGz, gs)];

    // If a building was placed under the animal, nudge it out toward open meadow
    if (
      curTile.buildingId ||
      curTile.terrain === 'water' ||
      curTile.terrain === 'cliff' ||
      curTile.terrain === 'glacier' ||
      curTile.terrain === 'dune'
    ) {
      const hasPassableTarget =
        a.state === 'walk' && isPassable(Math.floor(a.targetX), Math.floor(a.targetZ), curTile.elevation);
      if (!hasPassableTarget) {
        a.state = 'graze';
        a.timer = 0;
      }
    }

    if (a.state === 'graze') {
      a.timer -= dt;
      if (a.timer <= 0) {
        // Pick a nearby open grass/fertile/forest destination
        let found = false;
        for (let tries = 0; tries < 8; tries++) {
          const angle = ((state.simTime * 1.7 + i * 2.3 + tries * 0.9) % (Math.PI * 2));
          const dist = 2.0 + ((i * 7 + tries * 3) % 4);
          const nx = Math.max(2, Math.min(gs - 3, a.x + Math.cos(angle) * dist));
          const nz = Math.max(2, Math.min(gs - 4, a.z + Math.sin(angle) * dist));
          if (isPassable(Math.floor(nx), Math.floor(nz), curTile.elevation)) {
            a.targetX = nx;
            a.targetZ = nz;
            a.state = 'walk';
            a.timer = 6;
            found = true;
            break;
          }
        }
        if (!found) {
          a.timer = 3;
        }
      }
    } else {
      const dx = a.targetX - a.x;
      const dz = a.targetZ - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.14 || a.timer <= 0) {
        a.state = 'graze';
        a.timer = 2.5 + ((i * 13) % 5);
      } else {
        const step = Math.min(dist, a.speed * dt);
        const nextX = a.x + (dx / dist) * step;
        const nextZ = a.z + (dz / dist) * step;
        if (isPassable(Math.floor(nextX), Math.floor(nextZ), curTile.elevation) || curTile.buildingId) {
          a.x = nextX;
          a.z = nextZ;
          a.facing = Math.atan2(dx, dz);
          a.timer -= dt;
        } else {
          a.state = 'graze';
          a.timer = 1.2;
        }
      }
    }
  }
}

export function stepSimulation(state: GameState, rawDt: number): void {
  if (state.screen !== 'playing' || state.speed === 0) return;
  const clamped = Math.min(Math.max(rawDt, 0), 0.05);
  const dt = clamped * state.speed;
  state.simTime += dt;

  stepWalkers(state, dt);
  stepWildAnimals(state, dt);
  stepMaritime(state, dt);
  stepWeather(state, dt);
  stepDisasters(state, dt);
  stepProductionAndHousing(state, dt);
  stepTradeRoutes(state, dt);
  stepCampaignsAndRaids(state, dt);

  // 1 month = 18 sim seconds at 1x speed
  state.dayProgress += dt / 18;
  if (state.dayProgress >= 1) {
    state.dayProgress -= 1;
    stepMonthlyCycle(state);
    recomputeCityFields(state);
  }
}

// --- Strategic Advisor & Action Handlers ---

export function setStorageOrder(
  state: GameState,
  buildingId: string,
  resource: ResourceId,
  order: StorageOrder,
): boolean {
  const b = state.buildings.find((x) => x.id === buildingId && (x.type === 'warehouse' || x.type === 'granary'));
  if (!b) return false;
  b.storageOrders ??= {};
  b.storageOrders[resource] = order;
  return true;
}

export function toggleRoadblock(state: GameState, buildingId: string, open?: boolean): boolean | null {
  const b = state.buildings.find((x) => x.id === buildingId && x.type === 'roadblock');
  if (!b) return null;
  const nextOpen = open !== undefined ? open : !b.roadblockOpen;
  b.roadblockOpen = nextOpen;
  if (nextOpen) {
    for (const wb of state.buildings) {
      if (
        BUILDINGS[wb.type].workersRequired > 0 &&
        !ROAD_OPTIONAL_WORKPLACES.has(wb.type) &&
        !wb.hasLaborAccess
      ) {
        wb.laborSeekerCooldown = 0;
      }
    }
  }
  recomputeCityFields(state);
  return nextOpen;
}

export function setCohortTarget(state: GameState, cohortId: string, x: number, z: number): boolean {
  if (!inBounds(x, z, state.gridSize)) return false;
  const c = state.cohorts.find((co) => co.id === cohortId);
  if (!c) return false;
  c.targetPos = { x, z };
  pushChronicle(state, 'military', `${c.name} ordered to hold position (${x}, ${z}).`);
  return true;
}

export function requestImperialBailout(state: GameState): { ok: boolean; reason?: string } {
  if (state.bailoutUsed) return { ok: false, reason: 'Rome grants only one emergency bailout per governorship' };
  if (state.denarii >= 500) return { ok: false, reason: 'Treasury must be below 500 Dn to petition Rome' };
  state.bailoutUsed = true;
  state.denarii += 1200;
  state.monthsInDebt = 0;
  state.ratings.favor = Math.max(0, state.ratings.favor - 15);
  pushChronicle(state, 'imperial', 'Imperial Bailout received: +1,200 Dn from Rome (Favor -15).');
  return { ok: true };
}

export function resolveDilemma(state: GameState, choiceId: string): { ok: boolean; reason?: string } {
  const dil = state.activeDilemma;
  if (!dil) return { ok: false, reason: 'No active dilemma' };
  const choice = dil.choices.find((c) => c.id === choiceId);
  if (!choice) return { ok: false, reason: 'Invalid choice' };

  const houses = state.buildings.filter((b) => b.type === 'house' && b.houseTier >= 1);
  switch (choiceId) {
    case 'welcome_refugees':
      withdrawFromStorage(state, 'wheat', 10);
      for (const h of houses.slice(0, 6)) {
        h.residents = Math.min(getHouseMaxResidents(h), h.residents + 3);
      }
      state.ratings.favor = Math.min(100, state.ratings.favor + 4);
      allocateWorkforce(state);
      break;
    case 'tax_entry':
      state.denarii += 140;
      for (const h of houses.slice(0, 4)) {
        h.residents = Math.min(getHouseMaxResidents(h), h.residents + 2);
      }
      for (const h of houses) h.happiness = Math.max(15, h.happiness - 4);
      allocateWorkforce(state);
      break;
    case 'grant_charter':
      state.denarii += 260;
      state.gods.mercury.mood = Math.min(100, state.gods.mercury.mood + 10);
      state.ratings.peace = Math.max(10, state.ratings.peace - 4);
      break;
    case 'uphold_law':
      state.ratings.favor = Math.min(100, state.ratings.favor + 6);
      state.ratings.peace = Math.min(100, state.ratings.peace + 5);
      break;
    case 'pay_gladiators':
      state.denarii -= 180;
      for (const h of houses) {
        h.happiness = Math.min(100, h.happiness + 10);
        h.crimeRisk = Math.max(0, h.crimeRisk - 15);
      }
      state.ratings.culture = Math.min(100, state.ratings.culture + 8);
      break;
    case 'refuse_gladiators':
      for (const h of houses) h.crimeRisk = Math.min(100, h.crimeRisk + 18);
      break;
    case 'quarantine_docks':
      state.denarii -= 150;
      state.diseaseRisk = Math.max(4, state.diseaseRisk - 25);
      state.ratings.favor = Math.min(100, state.ratings.favor + 5);
      break;
    case 'keep_open':
      state.denarii += 160;
      state.diseaseRisk = Math.min(90, state.diseaseRisk + 18);
      break;
  }

  state.activeDilemma = null;
  pushChronicle(state, 'imperial', `Governor ruled "${choice.label}" on ${dil.title}.`);
  return { ok: true };
}

export interface CityAlert {
  id: string;
  severity: 'critical' | 'warning';
  label: string;
  x: number;
  z: number;
}

export function getCityAlerts(state: GameState): CityAlert[] {
  const criticals: CityAlert[] = [];
  const warnings: CityAlert[] = [];

  if (state.activeDisaster) {
    criticals.push({
      id: `disaster_${state.activeDisaster.type}`,
      severity: 'critical',
      label: state.activeDisaster.title,
      x: Math.floor(state.gridSize / 2),
      z: Math.floor(state.gridSize / 2),
    });
  }

  for (const w of state.walkers) {
    if ((isHostileRole(w.role) || w.role === 'rioter') && !w.koTimer) {
      criticals.push({
        id: `threat_${w.id}`,
        severity: 'critical',
        label:
          w.role === 'siege_ram'
            ? 'Siege Ram approaching!'
            : w.role === 'imperial_legion'
              ? 'Caesar’s Legion attacking!'
              : w.role === 'rioter'
                ? 'Rioter in streets!'
                : 'Raider spotted!',
        x: Math.round(w.x),
        z: Math.round(w.z),
      });
    }
  }

  for (const b of state.buildings) {
    if (b.onFire) {
      criticals.push({ id: `fire_${b.id}`, severity: 'critical', label: `${BUILDINGS[b.type].name} on fire!`, x: b.x, z: b.z });
    } else if (b.type === 'house' && (b.plagueSeverity ?? 0) >= 20) {
      criticals.push({ id: `plague_${b.id}`, severity: 'critical', label: `Plague at (${b.x},${b.z})`, x: b.x, z: b.z });
    } else if (warnings.length < 6) {
      if (b.type === 'house' && b.crimeRisk >= 60) {
        warnings.push({ id: `crime_${b.id}`, severity: 'warning', label: `Unrest (${Math.round(b.crimeRisk)}%) at (${b.x},${b.z})`, x: b.x, z: b.z });
      } else if (BUILDINGS[b.type].produces && b.logisticsStatus && b.logisticsStatus !== 'ok' && (b.workers > 0 || b.logisticsStatus === 'no_road')) {
        const info = getBuildingLogisticsInfo(state, b);
        warnings.push({ id: `logistics_${b.id}`, severity: 'warning', label: `${BUILDINGS[b.type].name}: ${info.label.replace(/^Blocked · /, '')}`, x: b.x, z: b.z });
      } else if (BUILDINGS[b.type].workersRequired > 0 && b.workers === 0) {
        warnings.push({ id: `staff_${b.id}`, severity: 'warning', label: `${BUILDINGS[b.type].name} needs workers`, x: b.x, z: b.z });
      }
    }
  }

  if (state.demographics.patricianCount > 0 && state.totalJobsRequired > state.totalWorkforce && warnings.length < 6) {
    warnings.push({
      id: 'patrician_labor_deficit',
      severity: 'warning',
      label: 'Labor short: Villas (T10–12) give 0 workers',
      x: Math.floor(state.gridSize / 2),
      z: Math.floor(state.gridSize / 2),
    });
  }

  return [...criticals, ...warnings].slice(0, 6);
}

export function toggleEdict(state: GameState, edictId: EdictId): { ok: boolean; reason?: string } {
  if (state.activeEdicts.includes(edictId)) {
    state.activeEdicts = state.activeEdicts.filter((id) => id !== edictId);
    allocateWorkforce(state);
    pushChronicle(state, 'imperial', `Repealed Senate Edict: ${IMPERIAL_EDICTS[edictId].name}.`);
    return { ok: true };
  }
  if (state.activeEdicts.length >= 2) {
    return { ok: false, reason: 'At most 2 Senate Edicts may be active simultaneously' };
  }
  state.activeEdicts.push(edictId);
  allocateWorkforce(state);
  pushChronicle(state, 'imperial', `Enacted Senate Edict: ${IMPERIAL_EDICTS[edictId].name}.`);
  return { ok: true };
}

export function sendGiftToCaesar(
  state: GameState,
  giftId: (typeof CAESAR_GIFTS)[number]['id'],
): { ok: boolean; reason?: string } {
  const gift = CAESAR_GIFTS.find((g) => g.id === giftId);
  if (!gift) return { ok: false, reason: 'Unknown imperial gift' };
  if (state.personalDenarii < gift.cost) {
    return { ok: false, reason: `Need ${gift.cost} personal Denarii` };
  }
  state.personalDenarii -= gift.cost;
  state.ratings.favor = Math.min(100, state.ratings.favor + gift.favor);
  pushChronicle(state, 'imperial', `Sent ${gift.name} to Caesar from your personal estate! Favor +${gift.favor}.`);
  return { ok: true };
}

export function donatePersonalFunds(state: GameState, amount: number): { ok: boolean; reason?: string } {
  const amt = Math.min(Math.floor(state.personalDenarii), Math.max(0, Math.round(amount)));
  if (amt <= 0) return { ok: false, reason: 'No personal savings available to donate' };
  state.personalDenarii -= amt;
  state.denarii += amt;
  pushChronicle(state, 'civic', `Donated ${amt} personal Denarii to the provincial treasury.`);
  return { ok: true };
}

export function dedicateTemple(state: GameState, buildingId: string, godId: GodId): boolean {
  const b = state.buildings.find((x) => x.id === buildingId && x.type === 'temple');
  if (!b) return false;
  b.dedicatedGod = godId;
  recomputeCityFields(state);
  pushChronicle(state, 'religion', `Temple rededicated to ${state.gods[godId].name}.`);
  return true;
}

export function openTradeRoute(state: GameState, cityId: string): { ok: boolean; reason?: string } {
  const city = state.tradeCities.find((c) => c.id === cityId);
  if (!city) return { ok: false, reason: 'City not found' };
  if (city.tradeable === false) return { ok: false, reason: 'No trade route available' };
  if (city.isOpen) return { ok: false, reason: 'Route already open' };
  if (state.denarii - city.openCost < getDebtLimit(state)) {
    return { ok: false, reason: `Debt limit (${getDebtLimit(state)} Dn)` };
  }

  state.denarii -= city.openCost;
  city.isOpen = true;
  city.nextCaravanTimer = 8;
  pushChronicle(state, 'trade', `Trade charter signed with ${city.name} (${city.region}).`);
  return { ok: true };
}

export function setTradePolicy(
  state: GameState,
  resource: ResourceId,
  mode: TradePolicyMode,
  threshold?: number,
): void {
  state.tradePolicies[resource] = {
    mode,
    threshold:
      threshold !== undefined ? Math.max(0, Math.min(120, Math.round(threshold))) : state.tradePolicies[resource].threshold,
  };
}

export function recruitCohort(
  state: GameState,
  fortId: string,
  cohortType: CohortType,
): { ok: boolean; reason?: string } {
  const fort = state.buildings.find((b) => b.id === fortId && b.type === 'fort');
  if (!fort) return { ok: false, reason: 'No Legion Fort available' };
  const existingAtFort = state.cohorts.filter((c) => c.fortId === fortId);
  if (existingAtFort.length >= 2) return { ok: false, reason: 'Fort garrison is full (max 2 cohorts)' };

  const spec = COHORT_SPECS[cohortType];
  if (state.denarii - spec.costDenarii < getDebtLimit(state)) {
    return { ok: false, reason: `Debt limit (${getDebtLimit(state)} Dn)` };
  }
  if (spec.weaponsCost > 0 && state.stockpile.weapons < spec.weaponsCost) {
    return { ok: false, reason: `Need ${spec.weaponsCost} Gladii & Armor` };
  }

  state.denarii -= spec.costDenarii;
  if (spec.weaponsCost > 0) {
    withdrawFromStorage(state, 'weapons', spec.weaponsCost);
  }

  const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const name = `Legio ${numerals[state.cohorts.length % numerals.length]} ${spec.name.split(' ')[0]}`;
  state.cohorts.push({
    id: `c_${state.nextEntitySeq++}`,
    name,
    type: cohortType,
    formation:
      cohortType === 'equites'
        ? 'wedge'
        : cohortType === 'sagittarii' || cohortType === 'velites'
          ? 'skirmish'
          : 'testudo',
    soldiers: spec.maxSoldiers,
    maxSoldiers: spec.maxSoldiers,
    morale: 86,
    experience: 15,
    fortId,
    status: 'garrison',
    campaignId: null,
    targetPos: null,
  });
  pushChronicle(state, 'military', `Raised ${name} (${spec.name}) at garrison fort.`);
  return { ok: true };
}

export function setCohortFormation(state: GameState, cohortId: string, formation: FormationType): void {
  const c = state.cohorts.find((x) => x.id === cohortId);
  if (c) c.formation = formation;
}

export function dispatchCampaign(
  state: GameState,
  campaignId: string,
  cohortIds: string[],
  posture: CampaignPosture,
): { ok: boolean; reason?: string } {
  const camp = state.campaigns.find((c) => c.id === campaignId);
  if (!camp || camp.status !== 'available') return { ok: false, reason: 'Campaign unavailable' };
  const validCohorts = state.cohorts.filter(
    (c) => cohortIds.includes(c.id) && c.status === 'garrison' && c.soldiers > 0,
  );
  if (validCohorts.length === 0) return { ok: false, reason: 'Select at least one available cohort' };

  const supplyCost = validCohorts.length * 60;
  if (state.denarii - supplyCost < getDebtLimit(state)) {
    return { ok: false, reason: `Debt limit (${getDebtLimit(state)} Dn)` };
  }
  state.denarii -= supplyCost;

  camp.status = 'active';
  camp.posture = posture;
  camp.progressSec = 0;
  camp.assignedCohortIds = validCohorts.map((c) => c.id);
  camp.lastReport = `${validCohorts.length} cohort(s) marching on ${camp.region} (${posture}).`;

  for (const c of validCohorts) {
    c.status = 'campaign';
    c.campaignId = camp.id;
    state.walkers = state.walkers.filter((w) => w.cohortId !== c.id);
  }

  pushChronicle(state, 'military', `Dispatched ${validCohorts.length} cohort(s) to ${camp.name}.`);
  return { ok: true };
}

export function fulfillEmperorRequest(state: GameState, requestId: string): { ok: boolean; reason?: string } {
  const req = state.emperorRequests.find((r) => r.id === requestId && !r.fulfilled);
  if (!req) return { ok: false, reason: 'Request no longer active' };
  if (state.stockpile[req.resource] < req.amount) {
    return { ok: false, reason: `Need ${req.amount} ${RESOURCES[req.resource].name}` };
  }
  withdrawFromStorage(state, req.resource, req.amount);
  req.fulfilled = true;
  state.ratings.favor = Math.min(100, state.ratings.favor + req.rewardFavor);
  pushChronicle(state, 'imperial', `Fulfilled ${req.title}! Imperial Favor +${req.rewardFavor}.`);
  return { ok: true };
}

export function getTotalStoredFood(state: GameState): number {
  let total = 0;
  for (const f of FOOD_RESOURCES) {
    total += Math.floor(state.stockpile[f] ?? 0);
  }
  return total;
}

export function holdFestival(
  state: GameState,
  godId: GodId,
  size: FestivalSize = 'small',
): { ok: boolean; reason?: string } {
  const god = state.gods[godId];
  const tier = FESTIVAL_TIERS[size] ?? FESTIVAL_TIERS.small;
  if (!god) return { ok: false, reason: 'Unknown deity' };
  if (god.festivalCooldown > 0) return { ok: false, reason: `Wait ${god.festivalCooldown} month(s)` };
  if (state.denarii - tier.cost < getDebtLimit(state)) {
    return { ok: false, reason: `Debt limit (${getDebtLimit(state)} Dn)` };
  }
  const availableFood = getTotalStoredFood(state);
  if (tier.foodCost > 0 && availableFood < tier.foodCost) {
    return { ok: false, reason: `Need ${tier.foodCost} Food (have ${availableFood})` };
  }
  const availableWine = Math.floor(state.stockpile.wine ?? 0);
  if (tier.wineCost > 0 && availableWine < tier.wineCost) {
    return { ok: false, reason: `Need ${tier.wineCost} Wine (have ${availableWine})` };
  }

  state.denarii -= tier.cost;
  if (tier.foodCost > 0) {
    let rem = tier.foodCost;
    for (const f of FOOD_RESOURCES) {
      if (rem <= 0) break;
      const pulled = withdrawFromStorage(state, f, rem);
      rem -= pulled;
    }
  }
  if (tier.wineCost > 0) {
    withdrawFromStorage(state, 'wine', tier.wineCost);
  }

  god.mood = Math.min(100, god.mood + tier.moodGain);
  god.festivalCooldown = tier.cooldownMonths;
  if (tier.favorGain > 0) {
    state.ratings.favor = Math.min(100, state.ratings.favor + tier.favorGain);
  }
  for (const b of state.buildings) {
    if (b.type === 'house') {
      b.happiness = Math.min(100, b.happiness + tier.happinessGain);
      b.crimeRisk = Math.max(0, b.crimeRisk - tier.crimeReduction);
    }
  }
  // Launch celebratory Festival Parade dancers on Forum plazas/roads!
  const paradeOrigin =
    state.buildings.find((b) => b.type === 'plaza') ??
    state.buildings.find((b) => b.type === 'road');
  if (paradeOrigin) {
    for (let i = 0; i < tier.dancers; i++) {
      spawnWalker(state, 'festival_dancer', paradeOrigin.x, paradeOrigin.z, null, {
        stepsRemaining: 22 + (size === 'grand' ? 10 : size === 'large' ? 5 : 0),
        thought: `${tier.name} parade in honor of ${god.name}! Long live Aurelia!`,
      });
    }
  }
  pushChronicle(
    state,
    'religion',
    `${tier.name} held in honor of ${god.name}! (+${tier.moodGain}% Mood, +${tier.happinessGain} Happiness${tier.favorGain > 0 ? `, +${tier.favorGain} Favor` : ''}).`,
  );
  return { ok: true };
}

export function setRallyPoint(state: GameState, x: number, z: number): void {
  if (!inBounds(x, z, state.gridSize)) return;
  state.rallyPoint = { x, z };
}

const SAVE_SLOT_IDS = ['autosave', 'slot_1', 'slot_2', 'slot_3'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];

function slotStorageKey(slotId: string): string {
  return slotId === 'autosave' ? SAVE_KEY : `${SAVE_KEY}_${slotId}`;
}

function repairBlockedRiverMouths(state: GameState): void {
  const n = state.gridSize;
  const total = n * n;
  const compId = new Int32Array(total);
  compId.fill(-1);
  const queue = new Int32Array(total);
  const seaCompIds = new Set<number>();
  const northRiverCompIds = new Set<number>();
  let nextComp = 0;

  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const start = tileIndex(x, z, n);
      if (compId[start] !== -1 || state.tiles[start].terrain !== 'water') continue;
      const cid = nextComp++;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      compId[start] = cid;
      let touchesN = false;
      let touchesS = false;
      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % n;
        const cz = (cur - cx) / n;
        if (cz === 0) touchesN = true;
        if (cz === n - 1) touchesS = true;
        if (cx + 1 < n) {
          const ni = cur + 1;
          if (compId[ni] === -1 && state.tiles[ni].terrain === 'water') {
            compId[ni] = cid;
            queue[tail++] = ni;
          }
        }
        if (cx - 1 >= 0) {
          const ni = cur - 1;
          if (compId[ni] === -1 && state.tiles[ni].terrain === 'water') {
            compId[ni] = cid;
            queue[tail++] = ni;
          }
        }
        if (cz + 1 < n) {
          const ni = cur + n;
          if (compId[ni] === -1 && state.tiles[ni].terrain === 'water') {
            compId[ni] = cid;
            queue[tail++] = ni;
          }
        }
        if (cz - 1 >= 0) {
          const ni = cur - n;
          if (compId[ni] === -1 && state.tiles[ni].terrain === 'water') {
            compId[ni] = cid;
            queue[tail++] = ni;
          }
        }
      }
      if (touchesS) seaCompIds.add(cid);
      else if (touchesN) northRiverCompIds.add(cid);
    }
  }

  if (seaCompIds.size === 0 || northRiverCompIds.size === 0) return;

  for (let x = 0; x < n; x++) {
    let z = 1;
    while (z < n - 1) {
      const t = state.tiles[tileIndex(x, z, n)];
      if (t.terrain !== 'coast' || t.buildingId) {
        z++;
        continue;
      }
      const z0 = z;
      while (z < n - 1) {
        const cur = state.tiles[tileIndex(x, z, n)];
        if (cur.terrain !== 'coast' || cur.buildingId) break;
        z++;
      }
      const z1 = z - 1;
      const runLen = z1 - z0 + 1;
      if (runLen < 1 || runLen > 3) continue;

      let touchesRiverAbove = false;
      let touchesSeaBelow = false;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= n) continue;
        const aboveCid = compId[tileIndex(nx, z0 - 1, n)];
        if (northRiverCompIds.has(aboveCid)) touchesRiverAbove = true;
        const belowCid = compId[tileIndex(nx, z1 + 1, n)];
        if (seaCompIds.has(belowCid)) touchesSeaBelow = true;
      }
      if (touchesRiverAbove && touchesSeaBelow) {
        for (let rz = z0; rz <= z1; rz++) {
          const barTile = state.tiles[tileIndex(x, rz, n)];
          if (barTile.buildingId) continue;
          barTile.terrain = 'water';
          barTile.elevation = rz === z1 ? -0.32 : -0.28;
          barTile.desirability = 0;
        }
      }
    }
  }
}

function hydrateLoadedState(parsed: GameState): GameState | null {
  if (!parsed || !Array.isArray(parsed.tiles) || !Array.isArray(parsed.buildings)) return null;
  const gs = parsed.gridSize;
  if (typeof gs !== 'number' || !Number.isInteger(gs) || gs < 8 || parsed.tiles.length !== gs * gs) {
    return null;
  }
  const scen = SCENARIOS.find((s) => s.id === parsed.scenarioId) ?? SCENARIOS[0];
  parsed.biome ??= scen.biome;
  parsed.endless ??= parsed.scenarioId === 'sandbox';
  parsed.entryPoint ??= { x: 0, z: Math.round(gs * 0.48) };
  parsed.exitPoint ??= { x: gs - 1, z: Math.round(gs * 0.48) };
  parsed.walkers = Array.isArray(parsed.walkers) ? parsed.walkers : [];
  parsed.cohorts = Array.isArray(parsed.cohorts) ? parsed.cohorts : [];
  parsed.animals = Array.isArray(parsed.animals) ? parsed.animals : [];
  parsed.campaigns = Array.isArray(parsed.campaigns) ? parsed.campaigns : createInitialCampaigns();
  parsed.tradeCities = Array.isArray(parsed.tradeCities)
    ? parsed.tradeCities
    : createInitialTradeCities(parsed.scenarioId);
  parsed.emperorRequests = Array.isArray(parsed.emperorRequests) ? parsed.emperorRequests : [];
  parsed.chronicle = Array.isArray(parsed.chronicle) ? parsed.chronicle : [];
  parsed.combatProjectiles ??= [];
  parsed.maritime ??= [];
  parsed.stockpile ??= {} as Record<ResourceId, number>;
  parsed.marketPrices ??= {} as Record<ResourceId, number>;
  parsed.tradePolicies ??= {} as Record<ResourceId, TradePolicy>;
  parsed.gods ??= {} as Record<GodId, GodStatus>;
  parsed.ratings ??= { population: 0, prosperity: 20, culture: 10, peace: 70, favor: 55 };
  parsed.ledger ??= {
    taxIncome: 0,
    exportIncome: 0,
    tributeIncome: 0,
    wageExpense: 0,
    upkeepExpense: 0,
    importExpense: 0,
    netBalance: 0,
    history: [],
  };
  parsed.totalPopulation ??= 0;
  parsed.personalDenarii ??= 200;
  parsed.governorSalary ??= 30;
  parsed.activeEdicts ??= [];
  parsed.diseaseRisk ??= 10;
  parsed.cityCrimeRate ??= 5;
  parsed.bailoutUsed ??= false;
  parsed.caesarInvasionTriggered ??= false;
  parsed.activeShock ??= null;
  parsed.activeDilemma ??= null;
  parsed.activeDisaster ??= null;
  parsed.earthquakeShake ??= 0;
  parsed.weather ??= 'clear';
  parsed.weatherTimer ??= 26;
  parsed.nativeHarmony ??= 55;
  parsed.sectorPriority ??= {
    civic: 5,
    services: 5,
    logistics: 4,
    agriculture: 4,
    industry: 3,
    culture: 3,
    military: 4,
  };
  parsed.monthsInDebt ??= 0;
  parsed.victoryAchieved ??= false;
  parsed.triumphalArchesEarned ??= parsed.campaigns.filter((c) => c.status === 'conquered').length;
  parsed.onboardingDismissed ??= false;
  parsed.nextEntitySeq ??= parsed.buildings.length + parsed.cohorts.length + parsed.walkers.length + 100;
  parsed.demographics ??= {
    youthPct: 24,
    workerPct: 62,
    elderPct: 14,
    youthCount: Math.round(parsed.totalPopulation * 0.24),
    workerCount: Math.round(parsed.totalPopulation * 0.62),
    elderCount: Math.round(parsed.totalPopulation * 0.14),
    patricianCount: 0,
  };
  parsed.demographics.patricianCount ??= 0;
  for (const r of RESOURCE_LIST) {
    parsed.stockpile[r] ??= 0;
    parsed.marketPrices[r] ??= RESOURCES[r].basePrice;
    parsed.tradePolicies[r] ??= { mode: 'hold', threshold: 20 };
  }
  for (const b of parsed.buildings) {
    b.size ??= BUILDINGS[b.type]?.footprint ?? 1;
    b.crimeRisk ??= 0;
    b.furnitureStock ??= 0;
    b.plagueSeverity ??= 0;
    b.foodTypes ??= b.foodStock > 0 ? ['bread'] : [];
    // Ensure fireproof stone/water buildings (e.g. Reservoirs) never stay burning from older saves
    if (FIREPROOF_BUILDINGS.has(b.type)) {
      b.fireRisk = 0;
      b.onFire = false;
    }
    if (b.type === 'house' && b.houseTier > MAX_HOUSING_TIER) {
      b.houseTier = MAX_HOUSING_TIER;
    }
    if (ENTERTAINMENT_VENUE_TYPES.has(b.type) && b.feederReady === true && !b.venueSupplyTimers && !b.onFire) {
      if (b.type === 'theater' || b.type === 'amphitheater') {
        b.venueSupplyTimers = { actor: VENUE_SUPPLY_DURATION_SEC };
      } else if (b.type === 'colosseum') {
        b.venueSupplyTimers = { gladiator: VENUE_SUPPLY_DURATION_SEC, lion: VENUE_SUPPLY_DURATION_SEC };
      } else if (b.type === 'hippodrome') {
        b.venueSupplyTimers = { chariot: VENUE_SUPPLY_DURATION_SEC };
      }
    }
    if (
      (BUILDINGS[b.type]?.workersRequired ?? 0) > 0 &&
      !ROAD_OPTIONAL_WORKPLACES.has(b.type) &&
      b.hasLaborAccess === true &&
      (b.laborAccessTimer ?? 0) <= 0 &&
      b.workers > 0
    ) {
      b.laborAccessTimer = LABOR_ACCESS_DURATION_SEC;
    }
  }
  for (const c of parsed.cohorts) {
    c.targetPos ??= null;
  }
  for (const t of parsed.tiles) {
    t.aqueductPowered ??= false;
    t.reservoirPiped ??= false;
    t.healthCoverage ??= false;
    t.barberCoverage ??= false;
    t.hospitalCoverage ??= false;
    t.educationCoverage ??= false;
    t.schoolCoverage ??= false;
    t.grandEntertainmentCoverage ??= false;
    t.plagueInfected ??= false;
  }
  for (const id of Object.keys(GOD_TEMPLATES) as GodId[]) {
    if (!parsed.gods[id]) {
      parsed.gods[id] = {
        id,
        ...GOD_TEMPLATES[id],
        mood: 60,
        temples: 0,
        festivalCooldown: 0,
      };
    } else if (!parsed.gods[id].wrathText) {
      parsed.gods[id].wrathText = GOD_TEMPLATES[id].wrathText;
    }
  }
  repairBlockedRiverMouths(parsed);
  tryMergeBridges(parsed);
  tryMergeGardensAndPlazas(parsed);
  recomputeCityFields(parsed);
  if (splitDevolvedPatricianEstates(parsed, false)) {
    recomputeCityFields(parsed);
    allocateWorkforce(parsed);
  }
  const maritimeById = new Map<string, BuildingEntity>();
  for (const b of parsed.buildings) maritimeById.set(b.id, b);
  parsed.maritime = parsed.maritime.filter((ship) => {
    const onWater = isNavigableWaterTile(parsed, Math.round(ship.x), Math.round(ship.z), maritimeById);
    if (ship.kind === 'galley' || ship.kind === 'pirate_galley') {
      return Boolean(ship.route && ship.route.length > 0) || onWater;
    }
    if (!ship.route || ship.route.length === 0 || !onWater) {
      const wharf = ship.homeBuildingId
        ? maritimeById.get(ship.homeBuildingId)
        : parsed.buildings.find(
            (b) =>
              b.type === 'fishing_wharf' &&
              Math.abs(b.x - ship.homeX) < 1.2 &&
              Math.abs(b.z - ship.homeZ) < 1.8,
          );
      if (!wharf || wharf.type !== 'fishing_wharf') return false;
      const route = findFishingWaterRoute(parsed, wharf, parsed.nextEntitySeq++);
      if (!route || route.length === 0) return false;
      const start = route[0];
      const end = route[route.length - 1];
      const nextIdx = route.length > 1 ? 1 : 0;
      const nextWp = route[nextIdx];
      ship.x = start.x;
      ship.z = start.z;
      ship.homeX = start.x;
      ship.homeZ = start.z;
      ship.targetX = end.x;
      ship.targetZ = end.z;
      ship.route = route;
      ship.routeIndex = nextIdx;
      ship.phase = 'outbound';
      ship.heading = Math.atan2(nextWp.x - start.x, nextWp.z - start.z);
    }
    return true;
  });
  return parsed;
}

export function getScenarioDisplayName(
  scenarioId: string,
  biome?: ProvinceBiome,
  provinceName?: string,
): string {
  if (scenarioId === 'sandbox') {
    if (provinceName) {
      const label = biome === 'northern' ? 'Alpine' : biome === 'arid' ? 'Oasis' : 'Sandbox';
      return `${provinceName} (${label})`;
    }
    if (biome === 'northern') return 'Alpine Sandbox';
    if (biome === 'arid') return 'Oasis Sandbox';
    return 'Endless Sandbox';
  }
  return (SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]).name;
}

function buildSaveSlotMeta(state: GameState, slotId: SaveSlotId, label?: string): SaveSlotMeta {
  return {
    slotId,
    label: label ?? (slotId === 'autosave' ? 'Imperial Autosave' : `Province Charter ${slotId.replace('slot_', '')}`),
    scenarioId: state.scenarioId,
    scenarioName: getScenarioDisplayName(state.scenarioId, state.biome, state.provinceName),
    dateLabel: formatDate(state.year, state.month),
    population: state.totalPopulation,
    denarii: Math.round(state.denarii),
    savedAt: Date.now(),
  };
}

export function exportSaveFileJson(state: GameState, label?: string): { json: string; filename: string } {
  const meta = buildSaveSlotMeta(state, 'slot_1', label ?? 'Exported Charter');
  const envelope: SaveFileEnvelope = {
    format: 'aurelia-roman-city-save',
    version: 2,
    exportedAt: Date.now(),
    meta,
    payload: packGameStateCompact(state),
  };
  const safeScen = (state.scenarioId || 'aurelia').replace(/[^a-z0-9_-]/gi, '_');
  const safeDate = meta.dateLabel.replace(/[^a-z0-9_-]/gi, '_');
  return {
    json: JSON.stringify(envelope),
    filename: `aurelia_${safeScen}_${safeDate}.aurelia.json`,
  };
}

export function importSaveFileJson(jsonText: string): GameState | null {
  try {
    const raw = JSON.parse(jsonText) as unknown;
    const unpacked = unpackGameStateRaw(raw);
    if (!unpacked) return null;
    return hydrateLoadedState(unpacked);
  } catch {
    return null;
  }
}

export function saveGameToSlot(state: GameState, slotId: SaveSlotId = 'autosave', label?: string): boolean {
  const meta = buildSaveSlotMeta(state, slotId, label);
  const compact = packGameStateCompact(state);
  // Mirror into IndexedDB asynchronously when available (hundreds of MB quota!)
  void idbPutSave({ slotId, meta, payload: compact });
  try {
    localStorage.setItem(slotStorageKey(slotId), JSON.stringify(compact));
    localStorage.setItem(`${slotStorageKey(slotId)}_meta`, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}

export async function saveGameToSlotAsync(
  state: GameState,
  slotId: SaveSlotId = 'autosave',
  label?: string,
): Promise<boolean> {
  const meta = buildSaveSlotMeta(state, slotId, label);
  const compact = packGameStateCompact(state);
  const idbOk = await idbPutSave({ slotId, meta, payload: compact });
  let lsOk = false;
  try {
    localStorage.setItem(slotStorageKey(slotId), JSON.stringify(compact));
    localStorage.setItem(`${slotStorageKey(slotId)}_meta`, JSON.stringify(meta));
    lsOk = true;
  } catch {
    // Only clear stale localStorage payload if IndexedDB succeeded in storing the full archive
    if (idbOk) {
      try {
        localStorage.removeItem(slotStorageKey(slotId));
        localStorage.setItem(`${slotStorageKey(slotId)}_meta`, JSON.stringify(meta));
      } catch {
        // ignore
      }
    }
  }
  return idbOk || lsOk;
}

export function loadGameFromSlot(slotId: SaveSlotId = 'autosave'): GameState | null {
  try {
    const raw = localStorage.getItem(slotStorageKey(slotId));
    if (!raw) return null;
    const unpacked = unpackGameStateRaw(JSON.parse(raw));
    if (!unpacked) return null;
    return hydrateLoadedState(unpacked);
  } catch {
    return null;
  }
}

export async function loadGameFromSlotAsync(slotId: SaveSlotId = 'autosave'): Promise<GameState | null> {
  const idbRec = await idbGetSave(slotId);
  let lsSavedAt = -Infinity;
  try {
    const metaRaw = localStorage.getItem(`${slotStorageKey(slotId)}_meta`);
    if (metaRaw) {
      const meta = JSON.parse(metaRaw) as Partial<SaveSlotMeta>;
      if (typeof meta.savedAt === 'number') lsSavedAt = meta.savedAt;
    }
  } catch {
    // ignore corrupt meta
  }
  const idbSavedAt = idbRec?.meta?.savedAt ?? -Infinity;
  if (lsSavedAt > idbSavedAt) {
    const fromLs = loadGameFromSlot(slotId);
    if (fromLs) return fromLs;
  }
  if (idbRec?.payload) {
    const unpacked = unpackGameStateRaw(idbRec.payload);
    if (unpacked) {
      const hydrated = hydrateLoadedState(unpacked);
      if (hydrated) return hydrated;
    }
  }
  return loadGameFromSlot(slotId);
}

export function deleteSaveSlot(slotId: SaveSlotId): boolean {
  void idbDeleteSave(slotId);
  try {
    localStorage.removeItem(slotStorageKey(slotId));
    localStorage.removeItem(`${slotStorageKey(slotId)}_meta`);
    return true;
  } catch {
    return false;
  }
}

export async function deleteSaveSlotAsync(slotId: SaveSlotId): Promise<boolean> {
  const idbOk = await idbDeleteSave(slotId);
  let lsOk = false;
  try {
    localStorage.removeItem(slotStorageKey(slotId));
    localStorage.removeItem(`${slotStorageKey(slotId)}_meta`);
    lsOk = true;
  } catch {
    // ignore
  }
  return idbOk || lsOk;
}

export function listSaveSlots(): SaveSlotMeta[] {
  const results: SaveSlotMeta[] = [];
  for (const slotId of SAVE_SLOT_IDS) {
    try {
      const metaRaw = localStorage.getItem(`${slotStorageKey(slotId)}_meta`);
      if (metaRaw) {
        results.push(JSON.parse(metaRaw) as SaveSlotMeta);
      } else {
        const stateRaw = localStorage.getItem(slotStorageKey(slotId));
        if (stateRaw) {
          const parsed = unpackGameStateRaw(JSON.parse(stateRaw));
          if (!parsed) continue;
          results.push({
            slotId,
            label: slotId === 'autosave' ? 'Imperial Autosave' : `Province Charter ${slotId.replace('slot_', '')}`,
            scenarioId: parsed.scenarioId ?? 'tarraco',
            scenarioName: getScenarioDisplayName(parsed.scenarioId ?? 'tarraco', parsed.biome, parsed.provinceName),
            dateLabel: formatDate(parsed.year ?? 112, parsed.month ?? 4),
            population: parsed.totalPopulation ?? 0,
            denarii: Math.round(parsed.denarii ?? 0),
            savedAt: Date.now(),
          });
        }
      }
    } catch {
      continue;
    }
  }
  results.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  return results;
}

export async function listSaveSlotsAsync(): Promise<SaveSlotMeta[]> {
  const merged = new Map<string, SaveSlotMeta>();
  for (const m of listSaveSlots()) {
    merged.set(m.slotId, m);
  }
  const idbMetas = await idbListSaveMetas();
  for (const m of idbMetas) {
    const prev = merged.get(m.slotId);
    if (!prev || (m.savedAt ?? 0) >= (prev.savedAt ?? 0)) {
      merged.set(m.slotId, m);
    }
  }
  const list = Array.from(merged.values());
  list.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  return list;
}

export function saveGameToStorage(state: GameState): boolean {
  return saveGameToSlot(state, 'autosave');
}

export function loadGameFromStorage(): GameState | null {
  return loadGameFromSlot('autosave');
}

export function hasSavedGame(): boolean {
  return listSaveSlots().length > 0;
}

const DEFAULT_CAREER: CareerProfile = {
  completedScenarios: [],
  triumphs: 0,
  personalWealth: 260,
  highestRankIndex: 0,
  highestRankTitle: 'Citizen',
};

export function loadCareerProfile(): CareerProfile {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (!raw) return { ...DEFAULT_CAREER, completedScenarios: [] };
    const parsed = JSON.parse(raw) as Partial<CareerProfile>;
    return {
      completedScenarios: Array.isArray(parsed.completedScenarios) ? parsed.completedScenarios : [],
      triumphs: typeof parsed.triumphs === 'number' ? parsed.triumphs : 0,
      personalWealth: typeof parsed.personalWealth === 'number' ? parsed.personalWealth : 260,
      highestRankIndex: typeof parsed.highestRankIndex === 'number' ? parsed.highestRankIndex : 0,
      highestRankTitle: typeof parsed.highestRankTitle === 'string' ? parsed.highestRankTitle : 'Citizen',
    };
  } catch {
    return { ...DEFAULT_CAREER, completedScenarios: [] };
  }
}

export function saveCareerProfile(profile: CareerProfile): boolean {
  try {
    localStorage.setItem(CAREER_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function recordScenarioVictory(state: GameState): CareerProfile {
  const profile = loadCareerProfile();
  if (state.scenarioId !== 'sandbox' && !profile.completedScenarios.includes(state.scenarioId)) {
    profile.completedScenarios.push(state.scenarioId);
  }
  profile.triumphs += 1;
  profile.personalWealth = Math.max(profile.personalWealth, Math.round(state.personalDenarii));
  const rankIdx = getGovernorRankIndex(state);
  if (rankIdx >= profile.highestRankIndex) {
    profile.highestRankIndex = rankIdx;
    profile.highestRankTitle = getGovernorRank(state);
  }
  saveCareerProfile(profile);
  return profile;
}

export function getNextCareerScenarioId(currentScenarioId: string): string | null {
  const idx = SCENARIOS.findIndex((s) => s.id === currentScenarioId);
  if (idx === -1 || idx + 1 >= SCENARIOS.length) return null;
  return SCENARIOS[idx + 1].id;
}


