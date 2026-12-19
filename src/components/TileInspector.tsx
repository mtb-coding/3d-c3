import React from 'react';
import { AlertTriangle, Check, Droplets, Flame, MessageSquareQuote, Shield, Wrench, X } from 'lucide-react';
import { BUILDINGS, FOOD_RESOURCES, GOD_TEMPLATES, HOUSING_TIERS, RESOURCE_LIST, RESOURCES } from '../game/catalog';
import {
  getGovernorRank,
  getHouseDowngradeRisks,
  getHouseMaxResidents,
  getNextHouseRequirements,
  getWarehouseTotalUnits,
} from '../game/simulation';
import type { GameState, GodId, ResourceId, StorageOrder, WalkerRole } from '../game/types';
import { tileIndex } from '../game/worldGen';

interface TileInspectorProps {
  state: GameState;
  selectedTile: { x: number; z: number } | null;
  selectedWalkerId: string | null;
  onClose: () => void;
  onDemolish: (x: number, z: number) => void;
  onDedicateTemple: (buildingId: string, godId: GodId) => void;
  onSetStorageOrder: (buildingId: string, resource: ResourceId, order: StorageOrder) => void;
}

const STORAGE_ORDER_CYCLE: StorageOrder[] = ['accept', 'get', 'refuse', 'empty'];

const WALKER_ROLE_LABELS: Record<WalkerRole, { title: string; latin: string }> = {
  immigrant: { title: 'Immigrant', latin: 'Advena' },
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
  actor: { title: 'Actor', latin: 'Histrio' },
  gladiator: { title: 'Gladiator', latin: 'Gladiator' },
  lion_tamer: { title: 'Lion Tamer', latin: 'Bestiarius' },
  missionary: { title: 'Missionary', latin: 'Legatus' },
  festival_dancer: { title: 'Reveler', latin: 'Saltator' },
  legionary: { title: 'Legionary', latin: 'Miles' },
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
}) => {
  if (selectedWalkerId) {
    const walker = state.walkers.find((w) => w.id === selectedWalkerId && !w.koTimer);
    if (walker) {
      const meta = WALKER_ROLE_LABELS[walker.role];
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
  const houseNext =
    building?.type === 'house' && building.houseTier >= 1 ? getNextHouseRequirements(state, building) : null;
  const houseRisks =
    building?.type === 'house' && building.houseTier >= 1 ? getHouseDowngradeRisks(state, building) : [];
  const isWaterInfra =
    building &&
    (building.type === 'reservoir' ||
      building.type === 'aqueduct' ||
      building.type === 'fountain' ||
      building.type === 'well' ||
      building.type === 'bathhouse');

  const headerTitle =
    building && def
      ? building.type === 'house'
        ? isVacantLot
          ? 'Vacant Housing Lot'
          : `${building.size === 2 ? '2×2 ' : ''}${HOUSING_TIERS[Math.max(0, building.houseTier - 1)].name}`
        : `${def.name} (${building.size ?? def.footprint ?? 1}×${building.size ?? def.footprint ?? 1})`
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
            {building && def ? def.latinName : tile.terrain}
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
        <div className="grid grid-cols-2 gap-2 font-mono-num">
          <div className="bg-[#16120e] px-2.5 py-1 rounded-sm border border-[#c89d4a]/18">
            <div className="text-[10px] text-[#a89a82] uppercase">Water</div>
            <div className="text-xs text-[#6bc2e8] font-semibold">{tile.waterCoverage}%</div>
          </div>
          <div className="bg-[#16120e] px-2.5 py-1 rounded-sm border border-[#c89d4a]/18">
            <div className="text-[10px] text-[#a89a82] uppercase">Desirability</div>
            <div
              className={`text-xs font-semibold ${
                tile.desirability >= 6
                  ? 'text-[#7ac479]'
                  : tile.desirability < 0
                    ? 'text-[#e0665e]'
                    : 'text-[#e4bc69]'
              }`}
            >
              {tile.desirability >= 0 ? `+${tile.desirability}` : tile.desirability}
            </div>
          </div>
        </div>

        {building && def && (
          <>
            <div className="flex flex-col gap-1.5">
              {def.workersRequired > 0 && (
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Employees</span>
                  <span
                    className={
                      !building.roadConnected || !building.hasLaborAccess
                        ? 'text-[#e0665e] font-semibold'
                        : building.workers < def.workersRequired
                          ? 'text-[#e4bc69] font-medium'
                          : 'text-[#7ac479] font-medium'
                    }
                  >
                    {!building.roadConnected
                      ? 'No Road'
                      : !building.hasLaborAccess
                        ? 'No Labor Access'
                        : `${building.workers} / ${def.workersRequired}`}
                  </span>
                </div>
              )}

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
                  <span className={building.feederReady !== false ? 'text-[#7ac479] font-medium' : 'text-[#e0665e]'}>
                    {building.feederReady !== false
                      ? 'Staging Shows'
                      : building.type === 'theater'
                        ? 'Needs Actor Colony'
                        : building.type === 'amphitheater'
                          ? 'Needs Actors/Gladiators'
                          : building.type === 'colosseum'
                            ? 'Needs Gladiators/Lions'
                            : 'Needs Chariot Maker'}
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

              {(building.type === 'granary' || building.type === 'warehouse') && (
                <div className="pt-1.5 border-t border-[#c89d4a]/18 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono-num text-[11px]">
                    <span className="text-[#e4bc69] font-medium">Storage Orders</span>
                    <span className="text-[#d7cab4]">
                      {Math.round(getWarehouseTotalUnits(building))}/{def.storageCapacity ?? 60}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 max-h-[140px] overflow-y-auto roman-scroll pr-0.5">
                    {(building.type === 'granary' ? FOOD_RESOURCES : RESOURCE_LIST).map((res) => {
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
                <div className="flex items-center justify-between font-mono-num">
                  <span className="text-[#b7aa94]">Output</span>
                  <span className="text-[#e4bc69]">
                    {RESOURCES[def.produces].name} ({Math.round(building.productionProgress * 100)}%)
                  </span>
                </div>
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

              {building.type !== 'road' && building.type !== 'plaza' && building.type !== 'roadblock' && !isVacantLot && (
                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] font-mono-num">
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <Shield className="w-3 h-3 text-[#7ac479]" aria-hidden="true" />
                    <span>HP {Math.round(building.hp)}/{building.maxHp}</span>
                  </div>
                  <div className="flex items-center gap-1 text-[#d7cab4]">
                    <Flame className="w-3 h-3 text-[#e07a3b]" aria-hidden="true" />
                    <span>Fire {Math.round(building.fireRisk)}%</span>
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
                <div className="font-semibold text-[#f5b4ae] mb-0.5">Devolving</div>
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
                onClick={() => onDemolish(building.x, building.z)}
                className="px-2.5 py-1 rounded-sm text-[11px] font-medium bg-[#4a1a1a] hover:bg-[#692222] text-[#f5d8d6] border border-[#e0665e]/45 cursor-pointer"
              >
                Clear (+{Math.round(def.cost * 0.4)} Dn)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
