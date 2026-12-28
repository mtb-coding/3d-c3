import React from 'react';
import { AlertTriangle, Check, Droplets, Flame, Lock, MessageSquareQuote, Shield, Unlock, Wrench, X } from 'lucide-react';
import { BUILDINGS, COHORT_SPECS, FOOD_RESOURCES, GOD_TEMPLATES, HOUSING_TIERS, RESOURCE_LIST, RESOURCES } from '../game/catalog';
import {
  getBuildingLogisticsInfo,
  getGovernorRank,
  getHouseCoverage,
  getHouseDowngradeRisks,
  getHouseMaxResidents,
  getMarketFoodTotal,
  getMarketGoodsTotal,
  getNextHouseRequirements,
  getWarehouseTotalUnits,
  HOUSE_DOWNGRADE_GRACE_SEC,
  ROAD_OPTIONAL_WORKPLACES,
} from '../game/simulation';
import type { CohortType, FormationType, GameState, GodId, ResourceId, StorageOrder, WalkerRole } from '../game/types';
import { tileIndex } from '../game/worldGen';

interface TileInspectorProps {
  state: GameState;
  selectedTile: { x: number; z: number } | null;
  selectedWalkerId: string | null;
  onClose: () => void;
  onDemolish: (x: number, z: number) => void;
  onDedicateTemple: (buildingId: string, godId: GodId) => void;
  onSetStorageOrder: (buildingId: string, resource: ResourceId, order: StorageOrder) => void;
  onToggleRoadblock: (buildingId: string) => void;
  onRecruitCohort: (fortId: string, type: CohortType) => void;
  onSetCohortFormation: (cohortId: string, formation: FormationType) => void;
  onOrderCohortTarget: (cohortId: string) => void;
}

const STORAGE_ORDER_CYCLE: StorageOrder[] = ['accept', 'get', 'refuse', 'empty'];

const WALKER_ROLE_LABELS: Record<WalkerRole, { title: string; latin: string }> = {
  immigrant: { title: 'Immigrant', latin: 'Advena' },
  emigrant: { title: 'Emigrant', latin: 'Profugus' },
  labor_seeker: { title: 'Labor Seeker', latin: 'Operarius' },
  prefect: { title: 'Prefect', latin: 'Vigiles' },
  engineer: { title: 'Engineer', latin: 'Architectus' },
  market_trader: { title: 'Market Trader', latin: 'Mercator' },
  market_buyer: { title: 'Market Buyer', latin: 'Emptor' },
  bath_attendant: { title: 'Bath Attendant', latin: 'Balneator' },
  cart_pusher: { title: 'Cart Pusher', latin: 'Plaustrum' },
  merchant: { title: 'Merchant', latin: 'Negotiator' },
  tax_collector: { title: 'Tax Collector', latin: 'Publicanus' },
  priest: { title: 'Priest', latin: 'Sacerdos' },
  doctor: { title: 'Doctor', latin: 'Medicus' },
  scholar: { title: 'Teacher', latin: 'Rhetor' },
  schoolchild: { title: 'Schoolchild', latin: 'Discipulus' },
  actor: { title: 'Actor', latin: 'Histrio' },
  gladiator: { title: 'Gladiator', latin: 'Gladiator' },
  lion_tamer: { title: 'Lion Tamer', latin: 'Bestiarius' },
  missionary: { title: 'Missionary', latin: 'Legatus' },
  festival_dancer: { title: 'Reveler', latin: 'Saltator' },
  legionary: { title: 'Legionary', latin: 'Miles' },
  veles: { title: 'Velites Skirmisher', latin: 'Veles' },
  sagittarius: { title: 'Archer', latin: 'Sagittarius' },
  eques: { title: 'Cavalry', latin: 'Eques' },
  sentinel: { title: 'Wall Sentinel', latin: 'Vigil Muri' },
  raider: { title: 'Raider', latin: 'Barbarus' },
  rioter: { title: 'Rioter', latin: 'Tumultuarius' },
  siege_ram: { title: 'Siege Ram', latin: 'Aries' },
  imperial_legion: { title: 'Praetorian', latin: 'Legio' },
};

const GOD_IDS: GodId[] = ['jupiter', 'ceres', 'mars', 'mercury', 'venus'];

export const TileInspector: React.FC<TileInspectorProps> = ({
  state,
  selectedTile,
  selectedWalkerId,
  onClose,
  onDemolish,
  onDedicateTemple,
  onSetStorageOrder,
  onToggleRoadblock,
  onRecruitCohort,
  onSetCohortFormation,
  onOrderCohortTarget,
}) => {
  if (selectedWalkerId) {
    const walker = state.walkers.find((w) => w.id === selectedWalkerId && !w.koTimer);
    if (walker) {
      const meta = WALKER_ROLE_LABELS[walker.role];
      const walkerCohort = walker.cohortId
        ? state.cohorts.find((c) => c.id === walker.cohortId) ?? null
        : null;
      return (
        <div
          className="fixed left-3 bottom-3 z-20 pointer-events-auto w-[290px] roman-panel-elevated rounded-sm overflow-hidden"
          data-testid="walker-inspector"
        >
          <div className="px-3 py-2 bg-[#1b1611] border-b border-[#c89d4a]/28 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-[#f3ece1] truncate">
                {meta.title}
              </div>
              <div className="text-[11px] text-[#c89d4a]">{meta.latin}</div>
            </div>
            <button
              type="button"
              aria-label="Close citizen inspector"
              onClick={onClose}
              className="p-1 rounded text-[#b7aa94] hover:text-[#f3ece1] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="p-3 flex flex-col gap-2.5 text-xs text-[#d7cab4]">
            <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded-sm p-2.5 flex items-start gap-2">
              <MessageSquareQuote className="w-4 h-4 text-[#e4bc69] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="italic text-[#f3ece1] leading-snug">&ldquo;{walker.thought}&rdquo;</p>
            </div>
            {walkerCohort && (
              <div className="bg-[#16120e] border border-[#c89d4a]/22 rounded-sm px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <div className="font-semibold text-[#f5ebd6] truncate">{walkerCohort.name}</div>
                  <div className="text-[10px] text-[#c2b298]">
                    {COHORT_SPECS[walkerCohort.type].roleLabel} · {walkerCohort.soldiers}/{walkerCohort.maxSoldiers}
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded-sm bg-[#c89d4a]/20 text-[#e4bc69] font-mono-num text-[10px] uppercase font-semibold shrink-0">
                  {walkerCohort.formation}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 font-mono-num">
              <div className="bg-[#16120e] px-2 py-1 rounded-sm border border-[#c89d4a]/18">
                <div className="text-[10px] text-[#a89a82] uppercase">HP</div>
                <div className="text-xs text-[#7ac479] font-semibold">
                  {Math.round(walker.hp)}/{walker.maxHp}
                </div>
              </div>
              <div className="bg-[#16120e] px-2 py-1 rounded-sm border border-[#c89d4a]/18">
                <div className="text-[10px] text-[#a89a82] uppercase">Task</div>
                <div className="text-xs text-[#e4bc69] font-semibold capitalize">{walker.state}</div>
              </div>
            </div>
          </div>
        </div>
      );
    }
  }

  if (!selectedTile) return null;
  const tile = state.tiles[tileIndex(selectedTile.x, selectedTile.z, state.gridSize)];
  if (!tile) return null;
  const building = tile.buildingId
    ? state.buildings.find((b) => b.id === tile.buildingId) ?? null
    : null;
  const def = building ? BUILDINGS[building.type] : null;
  const isVacantLot = building?.type === 'house' && building.houseTier === 0;
  const houseCov =
    building?.type === 'house' && building.houseTier >= 1 ? getHouseCoverage(state, building) : null;
  const effectiveDesirability = houseCov ? houseCov.desirability : tile.desirability;
  const houseNext =
    building?.type === 'house' && building.houseTier >= 1 ? getNextHouseRequirements(state, building) : null;
  const houseRisks =
    building?.type === 'house' && building.houseTier >= 1 ? getHouseDowngradeRisks(state, building) : [];
  const logisticsInfo =
    building && def?.produces ? getBuildingLogisticsInfo(state, building) : null;
  const isWaterInfra =
    building &&
    (building.type === 'reservoir' ||
      building.type === 'aqueduct' ||
      building.type === 'fountain' ||
      building.type === 'well' ||
      building.type === 'bathhouse');

  const bW = building ? building.sizeX ?? building.size ?? def?.footprint ?? 1 : 1;
  const bD = building ? building.sizeZ ?? building.size ?? def?.footprint ?? 1 : 1;
  const isMerged2x1Garden = building && building.type === 'garden' && bW * bD === 2;
  const isMerged3x3Garden = building && building.type === 'garden' && bW === 3 && bD === 3;
  const isMergedDecor =
    building && bW === 2 && bD === 2 && (building.type === 'garden' || building.type === 'plaza');
  const isMergedBridge =
    building &&
    bW * bD >= 2 &&
    (building.type === 'low_bridge' || building.type === 'bridge' || building.type === 'covered_bridge');
  const isThickWall = building && building.type === 'wall' && building.size === 2;

  const headerTitle =
    building && def
      ? building.type === 'house'
        ? isVacantLot
          ? 'Vacant Housing Lot'
          : `${building.size === 2 ? '2×2 ' : ''}${HOUSING_TIERS[Math.min(HOUSING_TIERS.length - 1, Math.max(0, building.houseTier - 1))].name}`
        : isMerged3x3Garden
          ? 'Imperial Botanical Garden (3×3)'
          : isMerged2x1Garden
            ? `Promenade Garden (${bW}×${bD})`
            : isMergedDecor
              ? `Grand ${def.name} (2×2)`
              : isMergedBridge
                ? `Double ${def.name} (${bW}×${bD})`
                : isThickWall
                  ? 'Thick Wall (2×2)'
                  : building.type === 'roadblock' && building.onPlaza
                    ? 'Roadblock on Plaza (1×1)'
                    : building.type === 'temple'
                      ? `Temple of ${GOD_TEMPLATES[building.dedicatedGod ?? 'jupiter'].name} (${bW}×${bD})`
                      : `${def.name} (${bW}×${bD})`
      : `Plot (${tile.x}, ${tile.z})`;

  return (
    <div
      className="fixed left-3 bottom-3 z-20 pointer-events-auto w-[296px] roman-panel-elevated rounded-sm overflow-hidden"
      data-testid="tile-inspector"
    >
      {/* Header */}
      <div className="px-3 py-2 bg-[#1b1611] border-b border-[#c89d4a]/28 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display text-sm font-semibold text-[#f3ece1] truncate">
            {headerTitle}
          </div>
          <div className="text-[11px] text-[#c89d4a] capitalize">
            {building && def
              ? def.latinName
              : tile.terrain === 'glacier'
                ? 'Glacier'
                : tile.terrain === 'dune'
                  ? 'Sand Dunes'
                  : tile.terrain === 'maquis'
                    ? 'Mediterranean Scrub'
                    : tile.terrain}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close inspector"
          onClick={onClose}
          className="p-1 rounded text-[#b7aa94] hover:text-[#f3ece1] cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="p-3 flex flex-col gap-2.5 text-xs text-[#d7cab4] max-h-[54vh] overflow-y-auto roman-scroll">
        {!building && (tile.terrain === 'glacier' || tile.terrain === 'dune' || tile.terrain === 'maquis') && (
          <div className="bg-[#16120e] px-2.5 py-1.5 rounded-sm border border-[#c89d4a]/22 text-[11px] text-[#d7cab4]">
            {tile.terrain === 'glacier'
              ? 'Solid glacial ice — impassable and unbuildable; boosts nearby appeal.'
              : tile.terrain === 'dune'
                ? 'Shifting sand dunes — roads, walls, aqueducts, watchtowers, and roadblocks only.'
                : 'Aromatic scrubland — buildable (+4 appeal), ideal for olive groves & vineyards.'}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 font-mono-num">
          <div className="bg-[#16120e] px-2.5 py-1 rounded-sm border border-[#c89d4a]/18">
            <div className="text-[10px] text-[#a89a82] uppercase">Water</div>
            <div className="text-xs text-[#6bc2e8] font-semibold">
              {tile.waterCoverage === 0 && tile.reservoirPiped ? '0% (Piped)' : `${tile.waterCoverage}%`}
            </div>
          </div>
          <div className="bg-[#16120e] px-2.5 py-1 rounded-sm border border-[#c89d4a]/18">
            <div className="text-[10px] text-[#a89a82] uppercase">Desirability</div>
            <div
              className={`text-xs font-semibold ${
                effectiveDesirability >= 6
                  ? 'text-[#7ac479]'
                  : effectiveDesirability < 0
                    ? 'text-[#e0665e]'
                    : 'text-[#e4bc69]'
              }`}
            >
              {effectiveDesirability >= 0 ? `+${effectiveDesirability}` : effectiveDesirability}
            </div>
            {houseCov && houseCov.lowTierNeighborPenalty > 0 && (
              <div
                className="text-[10px] text-[#e0665e] leading-tight mt-0.5"
                data-testid="low-tier-appeal-penalty"
              >
                -{houseCov.lowTierNeighborPenalty} nearby{' '}
                {houseCov.lowTierNeighborCount === 1 ? 'tent/shack' : 'tents/shacks'}
              </div>
            )}
          </div>
        </div>

        {building && def && (
          <>
            <div className="flex flex-col gap-1.5">
              {def.workersRequired > 0 && (() => {
                const roadOptional = ROAD_OPTIONAL_WORKPLACES.has(building.type);
                const missingRoad = !roadOptional && !building.roadConnected;
                const missingLabor = !roadOptional && !building.hasLaborAccess;
                const seekingLabor =
                  !missingRoad &&
                  missingLabor &&
                  state.walkers.some(
                    (w) => w.role === 'labor_seeker' && w.homeBuildingId === building.id && !w.koTimer,
                  );
                const eff = building.laborEfficiency ?? 1;
                const effPct = Math.round(eff * 100);
                const dist = building.laborDistance ?? 0;
                return (
                  <>
                    <div className="flex items-center justify-between font-mono-num">
                      <span className="text-[#b7aa94]">Employees</span>
                      <span
                        className={
                          seekingLabor
                            ? 'text-[#e4bc69] font-medium'
                            : missingRoad || missingLabor || (roadOptional && building.workers === 0)
                              ? 'text-[#e0665e] font-semibold'
                              : building.workers < def.workersRequired
                                ? 'text-[#e4bc69] font-medium'
                                : 'text-[#7ac479] font-medium'
                        }
                      >
                        {missingRoad
                          ? 'No Road'
                          : seekingLabor
                            ? 'Seeking Workers…'
                            : missingLabor
                              ? 'No Labor Access'
                              : building.workers > 0 && building.workers < def.workersRequired
                                ? `${building.workers} / ${def.workersRequired} (${Math.round((building.workers / def.workersRequired) * 100)}%)`
                                : `${building.workers} / ${def.workersRequired}`}
                      </span>
                    </div>
                    {!roadOptional && !missingRoad && !missingLabor && (
                      <div className="flex items-center justify-between font-mono-num text-[11px]">
                        <span className="text-[#a89a82]">Labor Commute</span>
                        <span
                          className={
                            effPct >= 85
                              ? 'text-[#7ac479]'
                              : effPct >= 60
                                ? 'text-[#e4bc69]'
                                : 'text-[#e0665e]'
                          }
                        >
                          {dist <= 14 ? `${dist} rd · 100%` : `${dist} rd · ${effPct}% eff.`}
                        </span>
                      </div>
                    )}
                    {building.localLaborLimited && (
                      <div
                        data-testid="local-labor-hint"
                        className="text-[11px] text-[#e4bc69]/90 leading-snug"
                      >
                        Limited by nearby plebeian housing (within 44 road tiles).
                      </div>
                    )}
                  </>
                );
              })()}

              {building.type === 'ballista_tower' && (() => {
                const activeSentinels = state.walkers.filter(
                  (w) => w.role === 'sentinel' && w.homeBuildingId === building.id && !w.koTimer,
                ).length;
                const desiredSentinels = building.onFire
                  ? 0
                  : building.workers >= 6
                    ? 2
                    : building.workers >= 2
                      ? 1
                      : 0;
                return (
                  <>
                    <div className="flex items-center justify-between font-mono-num">
                      <span className="text-[#b7aa94]">Sentinels</span>
                      <span className={desiredSentinels > 0 ? 'text-[#e4bc69] font-medium' : 'text-[#e0665e] font-medium'}>
                        {activeSentinels} / {desiredSentinels}
                      </span>
                    </div>
                    {building.workers < 2 && (
                      <div className="text-[11px] text-[#e4bc69]/90 leading-snug">
                        Needs ≥2 workers to fire &amp; patrol
                      </div>
                    )}
                  </>
                );
              })()}

              {tile.hasAqueduct && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Aqueduct Arch</span>
                  <span className={tile.aqueductPowered ? 'text-[#6bc2e8] font-medium' : 'text-[#e4bc69]'}>
                    {tile.aqueductPowered ? 'Flowing' : 'Dry'}
                  </span>
                </div>
              )}

              {isWaterInfra && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94] flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-[#6bc2e8]" aria-hidden="true" />
                    Supply
                  </span>
                  <span
                    className={
                      building.type === 'well' || building.watered || tile.aqueductPowered
                        ? 'text-[#6bc2e8] font-medium'
                        : 'text-[#e0665e]'
                    }
                  >
                    {building.type === 'well'
                      ? 'Well Active'
                      : building.watered || tile.aqueductPowered
                        ? 'Pressurized'
                        : building.type === 'reservoir'
                          ? 'Dry (Need River/Aqueduct)'
                          : 'Dry (Need Reservoir)'}
                  </span>
                </div>
              )}

              {(building.type === 'theater' ||
                building.type === 'amphitheater' ||
                building.type === 'colosseum' ||
                building.type === 'hippodrome') && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Performers</span>
                  <span className={building.feederReady ? 'text-[#7ac479] font-medium' : 'text-[#e0665e]'}>
                    {building.feederReady
                      ? 'Staging Shows'
                      : building.type === 'theater'
                        ? 'Awaiting Actors (road)'
                        : building.type === 'amphitheater'
                          ? 'Awaiting Actors/Gladiators'
                          : building.type === 'colosseum'
                            ? (building.venueSupplyTimers?.gladiator ?? 0) > 0
                              ? 'Awaiting Lions (road)'
                              : (building.venueSupplyTimers?.lion ?? 0) > 0
                                ? 'Awaiting Gladiators (road)'
                                : 'Needs Gladiators & Lions'
                            : 'Awaiting Charioteers (road)'}
                  </span>
                </div>
              )}

              {building.type === 'governor_villa' && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Rank</span>
                  <span className="text-[#e4bc69] font-medium">{getGovernorRank(state)}</span>
                </div>
              )}

              {building.type === 'native_hut' && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Tribal Harmony</span>
                  <span className="text-[#e4bc69] font-medium">{Math.round(state.nativeHarmony ?? 50)}%</span>
                </div>
              )}

              {isVacantLot && (
                <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded-sm px-2.5 py-1.5 text-[11px] text-[#e4bc69]">
                  Awaiting immigrants along the Imperial Highway.
                </div>
              )}

              {building.type === 'house' && !isVacantLot && (
                <>
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-[#b7aa94]">Residents</span>
                    <span className="text-[#f3ece1] font-medium">
                      {building.residents} / {getHouseMaxResidents(building)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-[#b7aa94]">Happiness</span>
                    <span className="text-[#e4bc69] font-medium">{Math.round(building.happiness)}%</span>
                  </div>
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-[#b7aa94]">Food / Goods</span>
                    <span className="text-[#f3ece1]">
                      {Math.round(building.foodStock)} · {Math.round(building.potteryStock)}P ·{' '}
                      {Math.round(building.furnitureStock ?? 0)}F · {Math.round(building.oilStock)}O ·{' '}
                      {Math.round(building.wineStock)}W
                    </span>
                  </div>
                  {(building.plagueSeverity ?? 0) > 0 && (
                    <div className="bg-[#4a1833] border border-[#d46ca6]/55 rounded-sm px-2 py-1 text-[11px] text-[#f5d8ea]">
                      Plague ({Math.round(building.plagueSeverity ?? 0)}%)
                    </div>
                  )}
                </>
              )}

              {building.type === 'market' && (() => {
                const foodUnits = Math.floor(getMarketFoodTotal(building));
                const goodUnits = Math.floor(getMarketGoodsTotal(building));
                const hasFood = foodUnits >= 1;
                const hasGoods = goodUnits >= 1;
                const activeBuyer = state.walkers.find(
                  (w) => w.role === 'market_buyer' && w.homeBuildingId === building.id && !w.koTimer,
                );
                const stockClass = hasFood
                  ? 'text-[#7ac479] font-medium'
                  : hasGoods
                    ? 'text-[#e4b357] font-medium'
                    : 'text-[#e0665e] font-medium';
                return (
                  <div
                    className="bg-[#16120e] border border-[#c89d4a]/22 rounded-sm px-2.5 py-1.5 flex flex-col gap-1 font-mono-num text-[11px]"
                    data-testid="market-stock-panel"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[#b7aa94]">Stall Stock</span>
                      <span className={stockClass}>
                        {foodUnits} Food · {goodUnits} Goods
                      </span>
                    </div>
                    <div className="text-[10px] text-[#a89a82] leading-snug">
                      {activeBuyer
                        ? activeBuyer.state === 'returning'
                          ? 'Buyer returning with provisions.'
                          : 'Buyer walking to Granary / Warehouse.'
                        : hasFood
                          ? 'Stall stocked — trader distributing to homes.'
                          : hasGoods
                            ? 'No food in stall — goods only until buyer returns from a Granary.'
                            : 'Empty — needs a stocked Granary or Warehouse within road range.'}
                    </div>
                  </div>
                );
              })()}

              {(building.type === 'granary' || building.type === 'warehouse') && (
                <div className="pt-1.5 border-t border-[#c89d4a]/18 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span className="text-[#e4bc69] font-medium">Storage Orders</span>
                    <span className="text-[#d7cab4]">
                      {Math.round(getWarehouseTotalUnits(building))}/{def.storageCapacity ?? 60}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 max-h-[140px] overflow-y-auto roman-scroll pr-0.5">
                    {(building.type === 'granary'
                      ? FOOD_RESOURCES
                      : RESOURCE_LIST.filter((r) => !RESOURCES[r].isFood)
                    ).map((res) => {
                      const stored = Math.floor(building.localInventory?.[res] ?? 0);
                      const order: StorageOrder = building.storageOrders?.[res] ?? 'accept';
                      const nextOrder =
                        STORAGE_ORDER_CYCLE[(STORAGE_ORDER_CYCLE.indexOf(order) + 1) % STORAGE_ORDER_CYCLE.length];
                      return (
                        <div
                          key={res}
                          className="flex items-center justify-between gap-1.5 bg-[#16120e] px-2 py-1 rounded-sm border border-[#c89d4a]/15 text-[11px]"
                        >
                          <span className="text-[#f3ece1] truncate">{RESOURCES[res].name}</span>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono-num">
                            <span className="text-[#b7aa94]">{stored}</span>
                            <button
                              type="button"
                              onClick={() => onSetStorageOrder(building.id, res, nextOrder)}
                              className={`px-1.5 py-0.5 rounded-sm capitalize text-[10px] font-medium cursor-pointer ${
                                order === 'get'
                                  ? 'bg-[#2c5d7a] text-[#f3ece1]'
                                  : order === 'refuse'
                                    ? 'bg-[#6b2626] text-[#f5d8d6]'
                                    : order === 'empty'
                                      ? 'bg-[#6b4d1d] text-[#f5e3ba]'
                                      : 'bg-[#2c4a34] text-[#dcefe0]'
                              }`}
                            >
                              {order}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {def.produces && (
                <>
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-[#b7aa94]">Output</span>
                    <span className="text-[#e4bc69]">
                      {RESOURCES[def.produces].name} ({Math.round(building.productionProgress * 100)}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span className="text-[#b7aa94]">Cart Buffer</span>
                    <span className={building.outputBuffer >= 10 ? 'text-[#e0665e] font-semibold' : 'text-[#d7cab4]'}>
                      {Math.floor(building.outputBuffer)} / 10
                    </span>
                  </div>
                  {def.consumes && (
                    <div className="flex items-center justify-between font-mono-num text-[11px]">
                      <span className="text-[#b7aa94]">Input ({RESOURCES[def.consumes].name})</span>
                      <span className={building.inputBuffer < 1 ? 'text-[#e4bc69] font-semibold' : 'text-[#7ac479]'}>
                        {Math.floor(building.inputBuffer)} / 4
                      </span>
                    </div>
                  )}
                  {logisticsInfo && (
                    <div
                      data-testid="logistics-status-badge"
                      data-status={logisticsInfo.status}
                      className={`rounded-sm px-2.5 py-1.5 text-[11px] border ${
                        logisticsInfo.status === 'ok'
                          ? 'bg-[#1a2b1d] border-[#5ea862]/45 text-[#b5e8b8]'
                          : 'bg-[#3d1c16] border-[#e07a3b]/65 text-[#f8d7c4]'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        {logisticsInfo.status !== 'ok' && (
                          <AlertTriangle className="w-3.5 h-3.5 text-[#f09b4a] shrink-0" aria-hidden="true" />
                        )}
                        <span>{logisticsInfo.label}</span>
                      </div>
                      {logisticsInfo.detail && (
                        <div className="text-[10px] opacity-90 mt-0.5 leading-snug">
                          {logisticsInfo.detail}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {building.type === 'temple' && (
                <div className="pt-1.5 border-t border-[#c89d4a]/18 flex flex-col gap-1.5">
                  <div className="text-[11px] text-[#b7aa94]">Deity</div>
                  <div className="grid grid-cols-5 gap-1">
                    {GOD_IDS.map((gid) => (
                      <button
                        key={gid}
                        type="button"
                        onClick={() => onDedicateTemple(building.id, gid)}
                        className={`py-1 rounded-sm text-[10px] font-medium cursor-pointer ${
                          building.dedicatedGod === gid
                            ? 'bg-[#c89d4a] text-[#17130e] font-semibold'
                            : 'bg-[#261f17] text-[#d7cab4] hover:bg-[#352b20]'
                        }`}
                      >
                        {GOD_TEMPLATES[gid].name.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {building.type === 'roadblock' && (
                <div className="bg-[#16120e] border border-[#c89d4a]/25 rounded-sm p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className="text-[#b7aa94]">Gate Status</span>
                    <span
                      data-testid="roadblock-status"
                      className={`font-semibold ${
                        building.roadblockOpen ? 'text-[#7ac479]' : 'text-[#e4bc69]'
                      }`}
                    >
                      {building.roadblockOpen ? 'Open — Passing' : 'Closed — Blocking'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#a89a82] leading-snug">
                    {building.roadblockOpen
                      ? 'Gate is raised — service patrols and labor seekers pass freely.'
                      : 'Gate is lowered — turns back service patrols and labor seekers; carts & military pass.'}
                  </p>
                  <button
                    type="button"
                    data-testid="roadblock-toggle-btn"
                    onClick={() => onToggleRoadblock(building.id)}
                    className={`w-full py-1.5 px-2.5 rounded-sm text-xs font-medium flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                      building.roadblockOpen
                        ? 'bg-[#3a2b14] hover:bg-[#4d391b] text-[#f3dfb0] border-[#c89d4a]/50'
                        : 'bg-[#1f3622] hover:bg-[#2a4a2e] text-[#d5f0d4] border-[#7ac479]/50'
                    }`}
                  >
                    {building.roadblockOpen ? (
                      <>
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        Close Roadblock
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        Open Roadblock
                      </>
                    )}
                  </button>
                </div>
              )}

              {building.type === 'fort' && (() => {
                const fortCohorts = state.cohorts.filter((c) => c.fortId === building.id);
                return (
                  <div
                    className="bg-[#16120e] border border-[#c89d4a]/25 rounded-sm p-2.5 flex flex-col gap-2"
                    data-testid="fort-garrison-panel"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-num">
                      <span className="text-[#b7aa94] uppercase tracking-wider">Fort Garrison</span>
                      <span className="text-[#e4bc69] font-semibold">
                        {fortCohorts.length}/2 Cohorts · {Math.floor(state.stockpile.weapons)} Wpn
                      </span>
                    </div>
                    {fortCohorts.map((c) => {
                      const isAvail = c.status === 'garrison' && c.soldiers > 0;
                      return (
                        <div
                          key={c.id}
                          className="bg-[#1f1913] border border-[#c89d4a]/20 rounded-sm p-1.5 flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="px-1 rounded-sm bg-[#c89d4a]/25 text-[#f3d48c] font-mono-num text-[9px] font-bold shrink-0">
                                {COHORT_SPECS[c.type].shortTag}
                              </span>
                              <span className="font-semibold text-[#f5ebd6] truncate">{c.name}</span>
                            </div>
                            <span className="font-mono-num text-[10px] text-[#c2b298] shrink-0">
                              {c.soldiers}/{c.maxSoldiers} · {c.status}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {(['testudo', 'wedge', 'skirmish'] as FormationType[]).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => onSetCohortFormation(c.id, f)}
                                className={`flex-1 py-0.5 rounded-sm text-[9px] capitalize font-semibold cursor-pointer ${
                                  c.formation === f
                                    ? 'bg-[#c89d4a] text-[#17130e]'
                                    : 'bg-[#2a2219] text-[#d7cab4] hover:bg-[#382e22]'
                                }`}
                              >
                                {f}
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={!isAvail}
                              onClick={() => onOrderCohortTarget(c.id)}
                              className={`px-1.5 py-0.5 rounded-sm text-[9px] font-semibold ${
                                isAvail
                                  ? 'bg-[#5d201c] text-[#f7ebd4] hover:bg-[#772a25] cursor-pointer'
                                  : 'bg-[#2a2219] text-[#8d806e] opacity-50 cursor-not-allowed'
                              }`}
                            >
                              Order Pos
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {fortCohorts.length < 2 && (
                      <div className="grid grid-cols-2 gap-1">
                        {(['hastati', 'velites', 'sagittarii', 'equites'] as CohortType[]).map((ct) => {
                          const spec = COHORT_SPECS[ct];
                          return (
                            <button
                              key={ct}
                              type="button"
                              onClick={() => onRecruitCohort(building.id, ct)}
                              className="bg-[#261f17] hover:bg-[#352b20] border border-[#c89d4a]/25 rounded-sm px-1.5 py-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center justify-between text-[10px] font-semibold text-[#f5ebd6]">
                                <span>{spec.name.split(' ')[0]}</span>
                                <span className="text-[9px] text-[#e4bc69] font-mono-num">{spec.shortTag}</span>
                              </div>
                              <div className="text-[9px] font-mono-num text-[#c2b298]">
                                {spec.costDenarii} Dn ·{' '}
                                <span className={spec.weaponsCost === 0 ? 'text-[#7ac479]' : ''}>
                                  {spec.weaponsCost === 0 ? '0 Wpn' : `${spec.weaponsCost} Wpn`}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {building.type !== 'road' && building.type !== 'plaza' && building.type !== 'roadblock' && !isVacantLot && (
                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] font-mono-num">
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <Shield className="w-3 h-3 text-[#7ac479]" aria-hidden="true" />
                    <span>HP {Math.round(building.hp)}/{building.maxHp}</span>
                  </div>
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <Flame className={`w-3 h-3 ${def.fireRiskRate <= 0 ? 'text-[#6bc2e8]' : 'text-[#e07a3b]'}`} aria-hidden="true" />
                    <span>{def.fireRiskRate <= 0 ? 'Fireproof' : `Fire ${Math.round(building.fireRisk)}%`}</span>
                  </div>
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <Wrench className="w-3 h-3 text-[#c89d4a]" aria-hidden="true" />
                    <span>Damage {Math.round(building.collapseRisk)}%</span>
                  </div>
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <AlertTriangle
                      className={`w-3 h-3 ${building.crimeRisk >= 45 ? 'text-[#e0665e]' : 'text-[#b7aa94]'}`}
                      aria-hidden="true"
                    />
                    <span>Crime {Math.round(building.crimeRisk)}%</span>
                  </div>
                </div>
              )}
            </div>

            {houseRisks.length > 0 && (
              <div className="bg-[#3d1a18] border border-[#e0665e]/55 rounded-sm px-2.5 py-1.5 text-[11px] text-[#f5d8d6]">
                <div className="font-semibold text-[#f5b4ae] mb-0.5">
                  Devolving (in {Math.max(1, Math.ceil(HOUSE_DOWNGRADE_GRACE_SEC - (building.downgradeTimer ?? 0)))}s)
                </div>
                {houseRisks.map((r) => (
                  <div key={r}>· {r}</div>
                ))}
              </div>
            )}

            {houseNext && houseNext.nextTierName && (
              <div className="pt-1.5 border-t border-[#c89d4a]/20 flex flex-col gap-1">
                <div className="text-[11px] font-medium text-[#e4bc69]">
                  Next: {houseNext.nextTierName}
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {houseNext.checks.map((c) => (
                    <div
                      key={c.label}
                      className={`flex items-center gap-1 text-[11px] ${
                        c.met ? 'text-[#7ac479]' : 'text-[#b7aa94]'
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 shrink-0 ${c.met ? 'opacity-100' : 'opacity-30'}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-1.5 border-t border-[#c89d4a]/20 flex justify-end">
              <button
                type="button"
                onClick={() => onDemolish(selectedTile.x, selectedTile.z)}
                className="px-2.5 py-1 rounded-sm text-[11px] font-medium bg-[#4a1a1a] hover:bg-[#692222] text-[#f5d8d6] border border-[#e0665e]/45 cursor-pointer"
              >
                {tile.hasAqueduct
                  ? `Clear Aqueduct (+${Math.round(BUILDINGS.aqueduct.cost * 0.4)} Dn)`
                  : building.type === 'ballista_tower'
                    ? `Clear Tower (+${Math.round(def.cost * 0.4)} Dn) · keeps wall`
                    : building.type === 'roadblock' && building.onPlaza
                      ? `Clear Roadblock (+${Math.round(def.cost * 0.4)} Dn)`
                      : `Clear (+${Math.round(def.cost * (isMergedDecor || isThickWall ? 4 : 1) * 0.4)} Dn)`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
