import type {
  BuildingEntity,
  CohortEntity,
  GameState,
  TerrainType,
  WalkerEntity,
} from './types';

interface TileDelta {
  index: number;
  buildingIdBefore: string | null;
  hasAqueductBefore: boolean;
  terrainBefore: TerrainType;
  elevationBefore: number;
}

export interface UndoSnapshot {
  label: string;
  denariiBefore: number;
  denariiDelta: number;
  nativeHarmonyBefore: number;
  nativeHarmonyDelta: number;
  // Populated by finalizeUndoSnapshot using exact before/after diffs so later
  // simulation ticks (stockpile gains, walker/cohort movement, combat, etc.)
  // are never overwritten when undoing an earlier build/demolish action.
  addedBuildingIds: string[];
  removedBuildings: BuildingEntity[];
  addedCohortIds: string[];
  removedCohorts: CohortEntity[];
  addedWalkerIds: string[];
  removedWalkers: WalkerEntity[];
  tileDeltas: TileDelta[];
  // Temporary pre-action baselines cleared by finalizeUndoSnapshot
  _buildingsBefore?: BuildingEntity[];
  _cohortsBefore?: CohortEntity[];
  _walkersBefore?: WalkerEntity[];
  _tilesBefore?: {
    buildingId: string | null;
    hasAqueduct: boolean;
    terrain: TerrainType;
    elevation: number;
  }[];
}

function cloneBuilding(b: BuildingEntity): BuildingEntity {
  return {
    ...b,
    foodTypes: b.foodTypes ? [...b.foodTypes] : [],
    localInventory: b.localInventory ? { ...b.localInventory } : undefined,
    storageOrders: b.storageOrders ? { ...b.storageOrders } : undefined,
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

export function captureUndoSnapshot(state: GameState, label: string): UndoSnapshot {
  return {
    label,
    denariiBefore: state.denarii,
    denariiDelta: 0,
    nativeHarmonyBefore: state.nativeHarmony ?? 55,
    nativeHarmonyDelta: 0,
    addedBuildingIds: [],
    removedBuildings: [],
    addedCohortIds: [],
    removedCohorts: [],
    addedWalkerIds: [],
    removedWalkers: [],
    tileDeltas: [],
    _buildingsBefore: state.buildings.map(cloneBuilding),
    _cohortsBefore: state.cohorts.map(cloneCohort),
    _walkersBefore: state.walkers.map(cloneWalker),
    _tilesBefore: state.tiles.map((t) => ({
      buildingId: t.buildingId,
      hasAqueduct: Boolean(t.hasAqueduct),
      terrain: t.terrain,
      elevation: t.elevation,
    })),
  };
}

export function finalizeUndoSnapshot(snap: UndoSnapshot, stateAfter: GameState): void {
  snap.denariiDelta = stateAfter.denarii - snap.denariiBefore;
  snap.nativeHarmonyDelta = (stateAfter.nativeHarmony ?? 55) - snap.nativeHarmonyBefore;

  const buildingsBefore = snap._buildingsBefore ?? [];
  const beforeBuildingIds = new Set(buildingsBefore.map((b) => b.id));
  const afterBuildingIds = new Set(stateAfter.buildings.map((b) => b.id));
  snap.addedBuildingIds = stateAfter.buildings
    .filter((b) => !beforeBuildingIds.has(b.id))
    .map((b) => b.id);
  snap.removedBuildings = buildingsBefore.filter((b) => !afterBuildingIds.has(b.id));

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

  const tilesBefore = snap._tilesBefore ?? [];
  snap.tileDeltas = [];
  for (let i = 0; i < stateAfter.tiles.length && i < tilesBefore.length; i++) {
    const before = tilesBefore[i];
    const after = stateAfter.tiles[i];
    if (
      before.buildingId !== after.buildingId ||
      before.hasAqueduct !== Boolean(after.hasAqueduct) ||
      before.terrain !== after.terrain ||
      before.elevation !== after.elevation
    ) {
      snap.tileDeltas.push({
        index: i,
        buildingIdBefore: before.buildingId,
        hasAqueductBefore: before.hasAqueduct,
        terrainBefore: before.terrain,
        elevationBefore: before.elevation,
      });
    }
  }

  // Release temporary full-state baselines once diffs are computed
  delete snap._buildingsBefore;
  delete snap._cohortsBefore;
  delete snap._walkersBefore;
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

  for (const td of snap.tileDeltas) {
    const t = state.tiles[td.index];
    if (!t) continue;
    t.buildingId = td.buildingIdBefore;
    t.hasAqueduct = td.hasAqueductBefore;
    t.terrain = td.terrainBefore;
    t.elevation = td.elevationBefore;
  }
}
