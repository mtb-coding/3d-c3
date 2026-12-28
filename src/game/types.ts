export type GameScreen = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type TerrainType =
  | 'grass'
  | 'fertile'
  | 'water'
  | 'coast'
  | 'rock'
  | 'forest'
  | 'cliff'
  | 'ramp'
  | 'glacier'
  | 'dune'
  | 'maquis';

export type LightingMood = 'noon' | 'golden' | 'dusk';

export type ProvinceBiome = 'mediterranean' | 'northern' | 'arid';

export type AlpineSubtype = 'temperate' | 'icy';

export type WeatherType = 'clear' | 'rain' | 'snow' | 'sandstorm';

export type ResourceId =
  | 'wheat'
  | 'fruit'
  | 'fish'
  | 'meat'
  | 'olives'
  | 'grapes'
  | 'clay'
  | 'iron'
  | 'marble'
  | 'timber'
  | 'bread'
  | 'olive_oil'
  | 'wine'
  | 'pottery'
  | 'furniture'
  | 'weapons';

export type BuildingCategory =
  | 'civic'
  | 'agriculture'
  | 'industry'
  | 'logistics'
  | 'services'
  | 'culture'
  | 'military';

export type BuildingType =
  | 'road'
  | 'plaza'
  | 'roadblock'
  | 'low_bridge'
  | 'bridge'
  | 'covered_bridge'
  | 'garden'
  | 'house'
  | 'reservoir'
  | 'aqueduct'
  | 'fountain'
  | 'well'
  | 'wheat_farm'
  | 'fruit_orchard'
  | 'pig_farm'
  | 'fishing_wharf'
  | 'olive_grove'
  | 'vineyard'
  | 'clay_pit'
  | 'iron_mine'
  | 'marble_quarry'
  | 'timber_yard'
  | 'bakery'
  | 'oil_press'
  | 'winery'
  | 'pottery_workshop'
  | 'furniture_workshop'
  | 'weaponsmith'
  | 'granary'
  | 'warehouse'
  | 'market'
  | 'harbor'
  | 'prefecture'
  | 'engineer_post'
  | 'barber'
  | 'clinic'
  | 'hospital'
  | 'temple'
  | 'oracle'
  | 'bathhouse'
  | 'school'
  | 'academy'
  | 'theater'
  | 'actor_colony'
  | 'gladiator_school'
  | 'lion_house'
  | 'amphitheater'
  | 'colosseum'
  | 'chariot_maker'
  | 'hippodrome'
  | 'monument'
  | 'triumphal_arch'
  | 'governor_villa'
  | 'forum'
  | 'senate'
  | 'mission_post'
  | 'native_hut'
  | 'ruins'
  | 'wall'
  | 'gatehouse'
  | 'barracks'
  | 'fort'
  | 'watchtower'
  | 'ballista_tower';

export type OverlayMode = 'none' | 'water' | 'desirability' | 'labor' | 'culture' | 'risk' | 'crime' | 'tax';

export type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export type GodId = 'jupiter' | 'ceres' | 'mars' | 'mercury' | 'venus';

export type FestivalSize = 'small' | 'large' | 'grand';

export type EdictId = 'grain_dole' | 'free_port' | 'vigiles_charter' | 'legion_levy';

export type StorageOrder = 'accept' | 'get' | 'refuse' | 'empty';

export type AdvisorTab =
  | 'chief'
  | 'labor'
  | 'finance'
  | 'trade'
  | 'military'
  | 'health'
  | 'education'
  | 'entertainment'
  | 'religion'
  | 'population';

export type TradePolicyMode = 'hold' | 'export' | 'import';

export type CohortType = 'hastati' | 'velites' | 'sagittarii' | 'equites';

export type FormationType = 'testudo' | 'wedge' | 'skirmish';

export type CampaignPosture = 'assault' | 'siege' | 'flank';

export interface BuildingDef {
  type: BuildingType;
  name: string;
  latinName: string;
  category: BuildingCategory;
  cost: number;
  upkeep: number;
  workersRequired: number;
  desirability: number;
  desirabilityRadius: number;
  serviceRadius: number;
  fireRiskRate: number;
  collapseRiskRate: number;
  hotkey?: string;
  shortDesc: string;
  requiresTerrain?: TerrainType[];
  produces?: ResourceId;
  consumes?: ResourceId;
  productionRate?: number; // units per 10 sim seconds at 100% staffing
  storageCapacity?: number;
  maxHp?: number;
  footprint?: 1 | 2 | 3 | 4 | 5;
  buildable?: boolean;
}

export interface TileData {
  x: number;
  z: number;
  terrain: TerrainType;
  elevation: number;
  rampDir?: 'n' | 's' | 'e' | 'w'; // direction climbing UP onto a hill plateau
  buildingId: string | null;
  waterCoverage: number; // 0..100
  aqueductPowered: boolean;
  reservoirPiped?: boolean; // within 10 tiles of a watered reservoir (powers fountains/baths, not house water directly)
  hasAqueduct?: boolean; // elevated aqueduct arch spanning over a road/plaza
  desirability: number; // -30..+60
  religionCoverage: boolean;
  bathCoverage: boolean;
  barberCoverage: boolean;
  healthCoverage: boolean;
  hospitalCoverage: boolean;
  schoolCoverage: boolean;
  educationCoverage: boolean;
  entertainmentCoverage: boolean;
  grandEntertainmentCoverage?: boolean;
  marketCoverage: boolean;
  plagueInfected?: boolean;
  serviceTimers?: {
    religion?: number;
    bath?: number;
    barber?: number;
    health?: number;
    hospital?: number;
    school?: number;
    education?: number;
    entertainment?: number;
    grandEntertainment?: number;
    market?: number;
  };
}

export type BuildingLogisticsStatus =
  | 'ok'
  | 'no_road'
  | 'no_storage'
  | 'storage_full'
  | 'no_input';

export type VenuePerformerType = 'actor' | 'gladiator' | 'lion' | 'chariot';

export interface BuildingEntity {
  id: string;
  type: BuildingType;
  x: number;
  z: number;
  size?: number; // 1..5 square footprint (matches Caesar 3 1x1 through 5x5)
  sizeX?: number; // optional X-axis footprint for non-square merged structures (e.g. 2x1 / 1x2 gardens)
  sizeZ?: number; // optional Z-axis footprint for non-square merged structures (e.g. 2x1 / 1x2 gardens)
  rotation: number; // 0..3 quarter turns
  hp: number;
  maxHp: number;
  fireRisk: number; // 0..100
  collapseRisk: number; // 0..100
  crimeRisk: number; // 0..100
  onFire: boolean;
  workers: number;
  roadConnected?: boolean;
  hasLaborAccess?: boolean;
  laborAccessTimer?: number;
  laborSeekerCooldown?: number;
  buyerCooldown?: number;
  laborDistance?: number; // shortest road-network steps to populated housing
  laborEfficiency?: number; // 0.35..1.00 efficiency scaled by road distance to workers
  localLaborLimited?: boolean; // true when partial staffing is bounded by nearby plebeian housing despite citywide surplus
  watered?: boolean; // true for river-fed reservoirs, piped fountains, watered bathhouses
  feederReady?: boolean; // true when entertainment venue has active road-delivered performer supply
  venueSupplyTimers?: Partial<Record<VenuePerformerType, number>>; // seconds remaining per delivered performer troupe
  // Housing-specific
  houseTier: number; // 0 = Vacant Lot, 1..12 = Small Tent .. Imperial Palace
  residents: number;
  foodStock: number; // 0..100
  foodTypes: ResourceId[]; // distinct food varieties stocked in home
  potteryStock: number; // 0..100
  furnitureStock: number; // 0..100
  oilStock: number; // 0..100
  wineStock: number; // 0..100
  happiness: number; // 0..100
  taxPaidLastCycle: number;
  plagueSeverity?: number; // 0..100
  downgradeTimer?: number; // seconds of sustained unmet requirement before devolving
  // Production/storage-specific
  productionProgress: number; // 0..1
  inputBuffer: number;
  outputBuffer: number;
  walkerCooldown: number;
  patrolSeq?: number;
  localInventory?: Partial<Record<ResourceId, number>>;
  storageOrders?: Partial<Record<ResourceId, StorageOrder>>;
  logisticsStatus?: BuildingLogisticsStatus;
  // Temple specific
  dedicatedGod?: GodId;
  // Roadblock specific
  roadblockOpen?: boolean; // false/undefined = closed (blocks service walkers), true = open (all walkers pass)
  onPlaza?: boolean; // true when roadblock sits on plaza paving (keeps plaza visual & appeal)
  // Wall-mounted Ballista Tower specific
  ballistaYaw?: number;
}

export type WalkerRole =
  | 'immigrant'
  | 'emigrant'
  | 'labor_seeker'
  | 'market_trader'
  | 'market_buyer'
  | 'bath_attendant'
  | 'cart_pusher'
  | 'merchant'
  | 'prefect'
  | 'engineer'
  | 'doctor'
  | 'scholar'
  | 'schoolchild'
  | 'actor'
  | 'gladiator'
  | 'lion_tamer'
  | 'missionary'
  | 'festival_dancer'
  | 'tax_collector'
  | 'priest'
  | 'rioter'
  | 'legionary'
  | 'veles'
  | 'sagittarius'
  | 'eques'
  | 'sentinel'
  | 'raider'
  | 'siege_ram'
  | 'imperial_legion';

export interface WalkerEntity {
  id: string;
  role: WalkerRole;
  x: number; // continuous grid coords
  z: number;
  targetX: number;
  targetZ: number;
  prevX: number;
  prevZ: number;
  homeBuildingId: string | null;
  speed: number;
  stepsRemaining: number;
  maxSteps?: number;
  visitedTiles?: number[];
  patrolSeed?: number;
  partySize?: number;
  carryingResource?: ResourceId;
  carryingAmount?: number;
  carryingBundle?: Partial<Record<ResourceId, number>>;
  cartTask?: 'deliver_output' | 'fetch_input' | 'transfer_visual';
  destX?: number;
  destZ?: number;
  destBuildingId?: string;
  feederType?: VenuePerformerType;
  hp: number;
  maxHp: number;
  attack: number;
  attackCooldown: number;
  chargeReady?: number;
  cohortId?: string;
  state: 'roaming' | 'delivering' | 'fighting' | 'returning' | 'rallying';
  thought?: string;
  koTimer?: number; // brief KO dissolve timer
}

export interface MaritimeEntity {
  id: string;
  kind: 'galley' | 'fishing_boat' | 'pirate_galley';
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  homeX: number;
  homeZ: number;
  homeBuildingId?: string;
  heading: number;
  phase: 'outbound' | 'docked' | 'returning';
  timer: number;
  label: string;
  hp?: number;
  maxHp?: number;
  route?: { x: number; z: number }[];
  routeIndex?: number;
}

export interface PopulationDemographics {
  youthPct: number;
  workerPct: number;
  elderPct: number;
  youthCount: number;
  workerCount: number;
  elderCount: number;
  patricianCount: number;
}

export type AnimalKind = 'sheep' | 'boar' | 'deer' | 'wolf' | 'gazelle';

export interface WildAnimalEntity {
  id: string;
  kind: AnimalKind;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  facing: number;
  state: 'graze' | 'walk';
  timer: number;
  speed: number;
}

export interface SandboxConfig {
  biome: ProvinceBiome;
  alpineSubtype?: 'random' | AlpineSubtype;
  seed: number;
  startingDenarii: number;
  threatLevel: 'peaceful' | 'standard' | 'siege';
  disasters: 'off' | 'standard' | 'frequent';
  mapSize?: 64 | 80 | 96;
}

export interface CareerProfile {
  completedScenarios: string[];
  triumphs: number;
  personalWealth: number;
  highestRankIndex: number;
  highestRankTitle: string;
}

export interface ActiveDisaster {
  type: 'earthquake' | 'plague';
  title: string;
  description: string;
  remainingSec: number;
}

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  scenarioId: string;
  scenarioName: string;
  dateLabel: string;
  population: number;
  denarii: number;
  savedAt: number;
}

export interface CombatProjectile {
  id: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  progress: number; // 0..1
  kind?: 'ballista' | 'heavy_ballista' | 'arrow' | 'javelin';
  fromYOffset?: number;
}

export interface TradeCity {
  id: string;
  name: string;
  region: string;
  mapX: number; // 0..100 SVG map coords
  mapY: number; // 0..100
  routeType: 'sea' | 'land';
  openCost: number;
  isOpen: boolean;
  tradeable?: boolean; // defaults to true when omitted (legacy saves & campaigns)
  buys: ResourceId[];
  sells: ResourceId[];
  priceModifier: number; // dynamic empire demand multiplier
  tradeVolumeTotal: number;
  nextCaravanTimer: number; // seconds until next trade visit
}

export interface TradePolicy {
  mode: TradePolicyMode;
  threshold: number; // export above this, import up to this
}

export interface CohortEntity {
  id: string;
  name: string;
  type: CohortType;
  formation: FormationType;
  soldiers: number;
  maxSoldiers: number;
  morale: number; // 0..100
  experience: number; // 0..100
  fortId: string;
  status: 'garrison' | 'patrolling' | 'campaign' | 'recovering';
  campaignId: string | null;
  targetPos?: { x: number; z: number } | null; // per-cohort battlefield target
}

export interface MilitaryCampaign {
  id: string;
  name: string;
  region: string;
  enemyName: string;
  difficulty: number; // 1..5
  enemyStrength: number;
  durationSec: number;
  progressSec: number;
  status: 'available' | 'active' | 'conquered';
  assignedCohortIds: string[];
  posture: CampaignPosture;
  rewardDenarii: number;
  rewardFavor: number;
  rewardResource?: { id: ResourceId; amount: number };
  lastReport: string;
}

export interface EmperorRequest {
  id: string;
  title: string;
  resource: ResourceId;
  amount: number;
  daysRemaining: number;
  rewardFavor: number;
  penaltyFavor: number;
  fulfilled: boolean;
}

export interface GodStatus {
  id: GodId;
  name: string;
  domain: string;
  mood: number; // 0..100
  temples: number;
  blessingText: string;
  wrathText: string;
  festivalCooldown: number;
}

export interface EdictDef {
  id: EdictId;
  name: string;
  latinName: string;
  benefit: string;
  tradeoff: string;
}

export interface MarketShock {
  id: string;
  title: string;
  description: string;
  resource: ResourceId;
  priceMultiplier: number; // e.g. 1.45 or 0.75
  monthsRemaining: number;
}

export interface DilemmaChoice {
  id: string;
  label: string;
  summary: string;
}

export interface ProvincialDilemma {
  id: string;
  title: string;
  description: string;
  choices: DilemmaChoice[];
}

export interface EconomyLedger {
  taxIncome: number;
  exportIncome: number;
  tributeIncome: number;
  wageExpense: number;
  upkeepExpense: number;
  importExpense: number;
  netBalance: number;
  history: number[]; // last 14 months treasury balance
}

export interface Ratings {
  population: number;
  prosperity: number; // 0..100
  culture: number; // 0..100
  peace: number; // 0..100
  favor: number; // 0..100
}

export interface ScenarioDef {
  id: string;
  name: string;
  subtitle: string;
  region: string;
  biome: ProvinceBiome;
  difficulty: 'Governor' | 'Aedile' | 'Proconsul' | 'Legatus' | 'Imperator' | 'Endless';
  gridSize: number;
  endless?: boolean;
  startingDenarii: number;
  seed: number;
  targets: Ratings;
  description: string;
  raidIntervalSec: number;
}

export interface ChronicleEvent {
  id: string;
  dateLabel: string;
  category: 'trade' | 'military' | 'civic' | 'imperial' | 'religion';
  message: string;
}

export interface SectorPriority {
  civic: number; // 1..5
  agriculture: number;
  industry: number;
  logistics: number;
  services: number;
  culture: number;
  military: number;
}

export interface GameState {
  screen: GameScreen;
  scenarioId: string;
  endless?: boolean;
  biome: ProvinceBiome;
  alpineSubtype?: AlpineSubtype;
  provinceCityId?: string;
  provinceName?: string;
  boundarySeedOffset?: number;
  gridSize: number;
  entryPoint: { x: number; z: number };
  exitPoint: { x: number; z: number };
  tiles: TileData[]; // length = gridSize * gridSize
  buildings: BuildingEntity[];
  walkers: WalkerEntity[];
  animals: WildAnimalEntity[];
  maritime: MaritimeEntity[];
  combatProjectiles: CombatProjectile[];
  denarii: number;
  personalDenarii: number;
  governorSalary: number; // 15 | 30 | 55
  activeEdicts: EdictId[];
  diseaseRisk: number; // 0..100
  cityCrimeRate: number; // 0..100
  bailoutUsed: boolean;
  caesarInvasionTriggered: boolean;
  activeShock: MarketShock | null;
  activeDilemma: ProvincialDilemma | null;
  activeDisaster: ActiveDisaster | null;
  earthquakeShake: number; // 0..1 decaying tremor intensity
  weather: WeatherType;
  weatherTimer: number;
  nativeHarmony: number; // 0..100 frontier diplomacy with native settlements
  sandboxConfig?: SandboxConfig;
  triumphalArchesEarned: number;
  demographics: PopulationDemographics;
  onboardingDismissed?: boolean;
  year: number;
  month: number; // 1..12
  dayProgress: number; // 0..1
  season: Season;
  simTime: number;
  speed: 0 | 1 | 2 | 4;
  taxRate: number; // 0..20 (%)
  wageRate: number; // 10..50 (denarii per worker band)
  stockpile: Record<ResourceId, number>;
  marketPrices: Record<ResourceId, number>;
  tradePolicies: Record<ResourceId, TradePolicy>;
  tradeCities: TradeCity[];
  cohorts: CohortEntity[];
  campaigns: MilitaryCampaign[];
  rallyPoint: { x: number; z: number } | null;
  raidTimer: number;
  raidWarningActive: boolean;
  raidWaveNumber: number;
  emperorRequests: EmperorRequest[];
  gods: Record<GodId, GodStatus>;
  godInterventionTimer?: number;
  immigrantSpawnTimer?: number;
  sectorPriority: SectorPriority;
  ledger: EconomyLedger;
  ratings: Ratings;
  totalPopulation: number;
  totalWorkforce: number;
  totalJobsRequired: number;
  unemploymentRate: number;
  chronicle: ChronicleEvent[];
  nextEntitySeq: number;
  monthsInDebt: number;
  victoryAchieved?: boolean;
  endSummary?: {
    won: boolean;
    reason: string;
    population: number;
    denarii: number;
    favor: number;
    yearsElapsed: number;
    campaignsConquered: number;
  };
}
