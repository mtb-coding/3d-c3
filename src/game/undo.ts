import type {
  BuildingEntity,
  BuildingType,
  CohortEntity,
  GameState,
  GodId,
  MaritimeEntity,
  ResourceId,
  TerrainType,
  WalkerEntity,
} from './types';

interface TileDelta {
  index: number;
  buildingIdBefore: string | null;
  hasAqueductBefore: boolean;
  terrainBefore: TerrainType;
  elevationBefore: number;
  rampDirBefore?: 'n' | 's' | 'e' | 'w';
}

interface BuildingStructuralBefore {
  id: string;
  type: BuildingType;
  x: number;
  z: number;
  size?: number;
  sizeX?: number;
  sizeZ?: number;
  rotation: number;
  dedicatedGod?: GodId;
  onPlaza?: boolean;
}

export interface UndoSnapshot {
  label: string;
  denariiBefore: number;
  denariiDelta: number;
  nativeHarmonyBefore: number;
  nativeHarmonyDelta: number;
  favorBefore: number;
  favorDelta: number;
  peaceBefore: number;
  peaceDelta: number;
  godMoodDeltas: Partial<Record<GodId, number>>;
  stockpileDeltas: Partial<Record<ResourceId, number>>;
  // Populated by finalizeUndoSnapshot using exact before/after diffs so later
  // simulation ticks (stockpile gains, walker/cohort movement, combat, etc.)
  // are never overwritten when undoing an earlier build/demolish action.
  addedBuildingIds: string[];
  removedBuildings: BuildingEntity[];
  modifiedBuildingsBefore: BuildingStructuralBefore[];
  addedCohortIds: string[];
  removedCohorts: CohortEntity[];
  addedWalkerIds: string[];
  removedWalkers: WalkerEntity[];
  addedMaritimeIds: string[];
  removedMaritime: MaritimeEntity[];
  tileDeltas: TileDelta[];
  // Temporary pre-action baselines cleared by finalizeUndoSnapshot
  _godMoodsBefore?: Partial<Record<GodId, number>>;
  _stockpileBefore?: Partial<Record<ResourceId, number>>;
  _buildingsBefore?: BuildingEntity[];
  _cohortsBefore?: CohortEntity[];
  _walkersBefore?: WalkerEntity[];
  _maritimeBefore?: MaritimeEntity[];
  _tilesBefore?: {
    buildingId: string | null;
    hasAqueduct: boolean;
    terrain: TerrainType;
    elevation: number;
    rampDir?: 'n' | 's' | 'e' | 'w';
  }[];
}

function cloneBuilding(b: BuildingEntity): BuildingEntity {
  return {
    ...b,
    foodTypes: b.foodTypes ? [...b.foodTypes] : [],
    localInventory: b.localInventory ? { ...b.localInventory } : undefined,
    storageOrders: b.storageOrders ? { ...b.storageOrders } : undefined,
    venueSupplyTimers: b.venueSupplyTimers ? { ...b.venueSupplyTimers } : undefined,
  };
}

function cloneCohort(c: CohortEntity): CohortEntity {
  return {
    ...c,
    targetPos: c.targetPos ? { ...c.targetPos } : null,
  };
}

function cloneWalker(w: WalkerEntity): WalkerEntity {
  return { ...w };
}

function cloneMaritime(m: MaritimeEntity): MaritimeEntity {
  return { ...m, route: m.route ? m.route.map((p) => ({ ...p })) : undefined };
}

export function captureUndoSnapshot(state: GameState, label: string): UndoSnapshot {
  const godMoodsBefore: Partial<Record<GodId, number>> = {};
  if (state.gods) {
    for (const [id, god] of Object.entries(state.gods)) {
      if (god) godMoodsBefore[id as GodId] = god.mood;
    }
  }
  const stockpileBefore: Partial<Record<ResourceId, number>> = {};
  if (state.stockpile) {
    for (const [res, amt] of Object.entries(state.stockpile)) {
      stockpileBefore[res as ResourceId] = amt ?? 0;
    }
  }
  return {
    label,
    denariiBefore: state.denarii,
    denariiDelta: 0,
    nativeHarmonyBefore: state.nativeHarmony ?? 55,
    nativeHarmonyDelta: 0,
    favorBefore: state.ratings?.favor ?? 50,
    favorDelta: 0,
    peaceBefore: state.ratings?.peace ?? 50,
    peaceDelta: 0,
    godMoodDeltas: {},
    stockpileDeltas: {},
    addedBuildingIds: [],
    removedBuildings: [],
    modifiedBuildingsBefore: [],
    addedCohortIds: [],
    removedCohorts: [],
    addedWalkerIds: [],
    removedWalkers: [],
    addedMaritimeIds: [],
    removedMaritime: [],
    tileDeltas: [],
    _godMoodsBefore: godMoodsBefore,
    _stockpileBefore: stockpileBefore,
    _buildingsBefore: state.buildings.map(cloneBuilding),
    _cohortsBefore: state.cohorts.map(cloneCohort),
    _walkersBefore: state.walkers.map(cloneWalker),
    _maritimeBefore: (state.maritime ?? []).map(cloneMaritime),
    _tilesBefore: state.tiles.map((t) => ({
      buildingId: t.buildingId,
      hasAqueduct: Boolean(t.hasAqueduct),
      terrain: t.terrain,
      elevation: t.elevation,
      rampDir: t.rampDir,
    })),
  };
}

export function finalizeUndoSnapshot(snap: UndoSnapshot, stateAfter: GameState): void {
  snap.denariiDelta = stateAfter.denarii - snap.denariiBefore;
  snap.nativeHarmonyDelta = (stateAfter.nativeHarmony ?? 55) - snap.nativeHarmonyBefore;
  snap.favorDelta = (stateAfter.ratings?.favor ?? 50) - snap.favorBefore;
  snap.peaceDelta = (stateAfter.ratings?.peace ?? 50) - snap.peaceBefore;

  snap.godMoodDeltas = {};
  const godMoodsBefore = snap._godMoodsBefore ?? {};
  if (stateAfter.gods) {
    for (const [id, god] of Object.entries(stateAfter.gods)) {
      const gid = id as GodId;
      const before = godMoodsBefore[gid];
      if (god && typeof before === 'number' && god.mood !== before) {
        snap.godMoodDeltas[gid] = god.mood - before;
      }
    }
  }

  snap.stockpileDeltas = {};
  const stockpileBefore = snap._stockpileBefore ?? {};
  if (stateAfter.stockpile) {
    for (const [res, amt] of Object.entries(stateAfter.stockpile)) {
      const rid = res as ResourceId;
      const before = stockpileBefore[rid] ?? 0;
      const after = amt ?? 0;
      if (after !== before) {
        snap.stockpileDeltas[rid] = after - before;
      }
    }
  }

  const buildingsBefore = snap._buildingsBefore ?? [];
  const beforeBuildingMap = new Map(buildingsBefore.map((b) => [b.id, b]));
  const afterBuildingIds = new Set(stateAfter.buildings.map((b) => b.id));
  snap.addedBuildingIds = stateAfter.buildings
    .filter((b) => !beforeBuildingMap.has(b.id))
    .map((b) => b.id);
  snap.removedBuildings = buildingsBefore.filter((b) => !afterBuildingIds.has(b.id));
  snap.modifiedBuildingsBefore = [];
  for (const afterB of stateAfter.buildings) {
    const beforeB = beforeBuildingMap.get(afterB.id);
    if (!beforeB) continue;
    if (
      beforeB.type !== afterB.type ||
      beforeB.x !== afterB.x ||
      beforeB.z !== afterB.z ||
      beforeB.size !== afterB.size ||
      beforeB.sizeX !== afterB.sizeX ||
      beforeB.sizeZ !== afterB.sizeZ ||
      beforeB.rotation !== afterB.rotation ||
      beforeB.dedicatedGod !== afterB.dedicatedGod ||
      beforeB.onPlaza !== afterB.onPlaza
    ) {
      snap.modifiedBuildingsBefore.push({
        id: beforeB.id,
        type: beforeB.type,
        x: beforeB.x,
        z: beforeB.z,
        size: beforeB.size,
        sizeX: beforeB.sizeX,
        sizeZ: beforeB.sizeZ,
        rotation: beforeB.rotation,
        dedicatedGod: beforeB.dedicatedGod,
        onPlaza: beforeB.onPlaza,
      });
    }
  }

  const cohortsBefore = snap._cohortsBefore ?? [];
  const beforeCohortIds = new Set(cohortsBefore.map((c) => c.id));
  const afterCohortIds = new Set(stateAfter.cohorts.map((c) => c.id));
  snap.addedCohortIds = stateAfter.cohorts
    .filter((c) => !beforeCohortIds.has(c.id))
    .map((c) => c.id);
  snap.removedCohorts = cohortsBefore.filter((c) => !afterCohortIds.has(c.id));

  const walkersBefore = snap._walkersBefore ?? [];
  const beforeWalkerIds = new Set(walkersBefore.map((w) => w.id));
  const afterWalkerIds = new Set(stateAfter.walkers.map((w) => w.id));
  snap.addedWalkerIds = stateAfter.walkers
    .filter((w) => !beforeWalkerIds.has(w.id))
    .map((w) => w.id);
  snap.removedWalkers = walkersBefore.filter((w) => !afterWalkerIds.has(w.id));

  const maritimeBefore = snap._maritimeBefore ?? [];
  const maritimeAfter = stateAfter.maritime ?? [];
  const beforeMaritimeIds = new Set(maritimeBefore.map((m) => m.id));
  const afterMaritimeIds = new Set(maritimeAfter.map((m) => m.id));
  snap.addedMaritimeIds = maritimeAfter
    .filter((m) => !beforeMaritimeIds.has(m.id))
    .map((m) => m.id);
  snap.removedMaritime = maritimeBefore.filter((m) => !afterMaritimeIds.has(m.id));

  const tilesBefore = snap._tilesBefore ?? [];
  snap.tileDeltas = [];
  for (let i = 0; i < stateAfter.tiles.length && i < tilesBefore.length; i++) {
    const before = tilesBefore[i];
    const after = stateAfter.tiles[i];
    if (
      before.buildingId !== after.buildingId ||
      before.hasAqueduct !== Boolean(after.hasAqueduct) ||
      before.terrain !== after.terrain ||
      before.elevation !== after.elevation ||
      before.rampDir !== after.rampDir
    ) {
      snap.tileDeltas.push({
        index: i,
        buildingIdBefore: before.buildingId,
        hasAqueductBefore: before.hasAqueduct,
        terrainBefore: before.terrain,
        elevationBefore: before.elevation,
        rampDirBefore: before.rampDir,
      });
    }
  }

  // Release temporary full-state baselines once diffs are computed
  delete snap._godMoodsBefore;
  delete snap._stockpileBefore;
  delete snap._buildingsBefore;
  delete snap._cohortsBefore;
  delete snap._walkersBefore;
  delete snap._maritimeBefore;
  delete snap._tilesBefore;
}

export function applyUndoSnapshot(state: GameState, snap: UndoSnapshot): void {
  // Reverse only this action's deltas so later taxes, trade, stockpiles,
  // movement, combat, and unrelated building updates remain intact.
  state.denarii -= snap.denariiDelta;
  state.nativeHarmony = Math.max(
    0,
    Math.min(100, (state.nativeHarmony ?? 55) - snap.nativeHarmonyDelta),
  );
  if (state.ratings) {
    state.ratings.favor = Math.max(0, Math.min(100, state.ratings.favor - snap.favorDelta));
    state.ratings.peace = Math.max(0, Math.min(100, state.ratings.peace - snap.peaceDelta));
  }
  if (state.gods) {
    for (const [id, delta] of Object.entries(snap.godMoodDeltas)) {
      const god = state.gods[id as GodId];
      if (god && typeof delta === 'number') {
        god.mood = Math.max(0, Math.min(100, god.mood - delta));
      }
    }
  }
  if (state.stockpile) {
    for (const [res, delta] of Object.entries(snap.stockpileDeltas)) {
      const rid = res as ResourceId;
      if (typeof delta === 'number') {
        state.stockpile[rid] = Math.max(0, (state.stockpile[rid] ?? 0) - delta);
      }
    }
  }

  if (snap.addedBuildingIds.length > 0) {
    const addedSet = new Set(snap.addedBuildingIds);
    state.buildings = state.buildings.filter((b) => !addedSet.has(b.id));
  }
  if (snap.removedBuildings.length > 0) {
    const existingIds = new Set(state.buildings.map((b) => b.id));
    for (const b of snap.removedBuildings) {
      if (!existingIds.has(b.id)) {
        state.buildings.push(cloneBuilding(b));
        existingIds.add(b.id);
      }
    }
  }
  if (snap.modifiedBuildingsBefore.length > 0) {
    const liveById = new Map(state.buildings.map((b) => [b.id, b]));
    for (const prevB of snap.modifiedBuildingsBefore) {
      const live = liveById.get(prevB.id);
      if (!live) continue;
      live.type = prevB.type;
      live.x = prevB.x;
      live.z = prevB.z;
      live.size = prevB.size;
      live.sizeX = prevB.sizeX;
      live.sizeZ = prevB.sizeZ;
      live.rotation = prevB.rotation;
      live.dedicatedGod = prevB.dedicatedGod;
      live.onPlaza = prevB.onPlaza;
    }
  }

  if (snap.addedCohortIds.length > 0) {
    const addedSet = new Set(snap.addedCohortIds);
    state.cohorts = state.cohorts.filter((c) => !addedSet.has(c.id));
  }
  if (snap.removedCohorts.length > 0) {
    const existingIds = new Set(state.cohorts.map((c) => c.id));
    for (const c of snap.removedCohorts) {
      if (!existingIds.has(c.id)) {
        state.cohorts.push(cloneCohort(c));
        existingIds.add(c.id);
      }
    }
  }

  if (snap.addedWalkerIds.length > 0) {
    const addedSet = new Set(snap.addedWalkerIds);
    state.walkers = state.walkers.filter((w) => !addedSet.has(w.id));
  }
  if (snap.removedWalkers.length > 0) {
    const existingIds = new Set(state.walkers.map((w) => w.id));
    for (const w of snap.removedWalkers) {
      if (!existingIds.has(w.id)) {
        state.walkers.push(cloneWalker(w));
        existingIds.add(w.id);
      }
    }
  }

  state.maritime ??= [];
  if (snap.addedMaritimeIds.length > 0) {
    const addedSet = new Set(snap.addedMaritimeIds);
    state.maritime = state.maritime.filter((m) => !addedSet.has(m.id));
  }
  if (snap.removedMaritime.length > 0) {
    const existingIds = new Set(state.maritime.map((m) => m.id));
    for (const m of snap.removedMaritime) {
      if (!existingIds.has(m.id)) {
        state.maritime.push(cloneMaritime(m));
        existingIds.add(m.id);
      }
    }
  }

  const overwrittenIds = new Set<string>();
  for (const td of snap.tileDeltas) {
    const t = state.tiles[td.index];
    if (!t) continue;
    if (t.buildingId && t.buildingId !== td.buildingIdBefore) {
      overwrittenIds.add(t.buildingId);
    }
    t.buildingId = td.buildingIdBefore;
    t.hasAqueduct = td.hasAqueductBefore;
    t.terrain = td.terrainBefore;
    t.elevation = td.elevationBefore;
    t.rampDir = td.rampDirBefore;
  }

  // Remove any orphaned ruins entities whose tiles were restored to pre-action owners
  if (overwrittenIds.size > 0) {
    const referencedIds = new Set<string>();
    for (const t of state.tiles) {
      if (t.buildingId && overwrittenIds.has(t.buildingId)) {
        referencedIds.add(t.buildingId);
      }
    }
    state.buildings = state.buildings.filter(
      (b) => !(b.type === 'ruins' && overwrittenIds.has(b.id) && !referencedIds.has(b.id)),
    );
  }
}
