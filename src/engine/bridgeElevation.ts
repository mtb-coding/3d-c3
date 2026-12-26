import type { BuildingEntity, BuildingType, GameState } from '../game/types';
import { inBounds, tileIndex } from '../game/worldGen';

export type CardinalDir = 'N' | 'E' | 'S' | 'W';

export const BRIDGE_TYPE_SET: ReadonlySet<BuildingType> = new Set([
  'low_bridge',
  'bridge',
  'covered_bridge',
]);

export const RAMPABLE_ROAD_SET: ReadonlySet<BuildingType> = new Set(['road', 'plaza']);

export const ROAD_DECK_Y = 0.09;
export const PLAZA_DECK_Y = 0.135;
export const LOW_BRIDGE_DECK_Y = 0.505;
export const STONE_BRIDGE_DECK_Y = 1.03;
export const COVERED_BRIDGE_DECK_Y = 1.06;

export interface BridgeRampInfo {
  /** Direction from this road tile toward the connected bridge ('N' = -Z, 'E' = +X, 'S' = +Z, 'W' = -X) */
  dir: CardinalDir;
  /** Deck top Y height of the connected bridge in world units */
  targetDeckY: number;
  /** Type of the connected bridge */
  bridgeType: BuildingType;
  /** Base ground elevation of this road tile */
  baseGroundY: number;
}

/** Exact top roadway surface Y (world units) for any bridge type */
export function getBridgeDeckY(type: BuildingType): number {
  if (type === 'low_bridge') return LOW_BRIDGE_DECK_Y;
  if (type === 'covered_bridge') return COVERED_BRIDGE_DECK_Y;
  return STONE_BRIDGE_DECK_Y;
}

/**
 * Determines whether a bridge tile at (b.x, b.z) spans East–West ('EW') or North–South ('NS').
 * Matches the exact continuity heuristic used by RomanScene so bridge orientation,
 * approach ramps, and walker elevation always agree 100%.
 */
export function getBridgeSpanAxis(
  state: GameState,
  b: BuildingEntity,
  byId: Map<string, BuildingEntity>,
): 'EW' | 'NS' {
  const scoreDir = (dx: number, dz: number): number => {
    const nx = b.x + dx;
    const nz = b.z + dz;
    if (!inBounds(nx, nz, state.gridSize)) return 0;
    const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
    const nb = nt.buildingId ? byId.get(nt.buildingId) : null;
    if (nb) {
      if (nb.type === b.type) return 10;
      if (
        !BRIDGE_TYPE_SET.has(nb.type) &&
        (nb.type === 'road' ||
          nb.type === 'plaza' ||
          nb.type === 'gatehouse' ||
          nb.type === 'roadblock')
      ) {
        return 6;
      }
    }
    if (nt.terrain !== 'water') return 2;
    return 0;
  };
  const nScore = scoreDir(0, -1);
  const sScore = scoreDir(0, 1);
  const eScore = scoreDir(1, 0);
  const wScore = scoreDir(-1, 0);
  const nsScore = nScore + sScore + (nScore > 0 && sScore > 0 ? 5 : 0);
  const ewScore = eScore + wScore + (eScore > 0 && wScore > 0 ? 5 : 0);
  return ewScore >= nsScore ? 'EW' : 'NS';
}

/**
 * Checks if a road/plaza tile at (x, z) directly abuts the approach end of a bridge
 * aligned along that axis, and if so returns the ramp direction & target bridge deck height.
 */
export function getRoadBridgeRampInfo(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): BridgeRampInfo | null {
  if (!inBounds(x, z, state.gridSize)) return null;
  const tile = state.tiles[tileIndex(x, z, state.gridSize)];
  if (!tile || !tile.buildingId) return null;
  const selfB = byId.get(tile.buildingId);
  if (!selfB || !RAMPABLE_ROAD_SET.has(selfB.type)) return null;

  const baseGroundY = Math.max(0, tile.elevation ?? 0);
  const candidates: { dir: CardinalDir; dx: number; dz: number; requiredAxis: 'EW' | 'NS' }[] = [
    { dir: 'N', dx: 0, dz: -1, requiredAxis: 'NS' },
    { dir: 'E', dx: 1, dz: 0, requiredAxis: 'EW' },
    { dir: 'S', dx: 0, dz: 1, requiredAxis: 'NS' },
    { dir: 'W', dx: -1, dz: 0, requiredAxis: 'EW' },
  ];

  let best: BridgeRampInfo | null = null;
  for (const c of candidates) {
    const nx = x + c.dx;
    const nz = z + c.dz;
    if (!inBounds(nx, nz, state.gridSize)) continue;
    const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
    const nb = nt?.buildingId ? byId.get(nt.buildingId) : null;
    if (!nb || !BRIDGE_TYPE_SET.has(nb.type)) continue;

    // Only ramp when the bridge's roadway actually enters from this direction
    const axis = getBridgeSpanAxis(state, nb, byId);
    if (axis !== c.requiredAxis) continue;

    const targetDeckY = getBridgeDeckY(nb.type);
    if (!best || targetDeckY > best.targetDeckY) {
      best = {
        dir: c.dir,
        targetDeckY,
        bridgeType: nb.type,
        baseGroundY,
      };
    }
  }

  return best;
}

/**
 * Returns the exact continuous vertical Y surface height for a walker at grid coordinates (wx, wz).
 * - On bridge tiles: returns exact bridge deck height (`low_bridge`, `bridge`, `covered_bridge`)
 * - On road/plaza tiles forming a bridge approach ramp: smoothly interpolates from flat road up to bridge deck
 * - On flat roads/plazas/ground: returns terrain elevation + deck thickness
 */
export function sampleWalkableElevation(
  state: GameState,
  wx: number,
  wz: number,
  byIdArg?: Map<string, BuildingEntity>,
): number {
  const n = state.gridSize;
  const gx = Math.max(0, Math.min(n - 1, Math.round(wx)));
  const gz = Math.max(0, Math.min(n - 1, Math.round(wz)));
  const tile = state.tiles[tileIndex(gx, gz, n)];
  if (!tile) return 0.09;

  const byId = byIdArg ?? new Map(state.buildings.map((b) => [b.id, b]));
  const b = tile.buildingId ? byId.get(tile.buildingId) : null;

  if (b && BRIDGE_TYPE_SET.has(b.type)) {
    return getBridgeDeckY(b.type);
  }

  const groundY = Math.max(0, tile.elevation ?? 0);

  if (b && RAMPABLE_ROAD_SET.has(b.type)) {
    const startY = groundY + (b.type === 'plaza' ? PLAZA_DECK_Y : ROAD_DECK_Y);
    const ramp = getRoadBridgeRampInfo(state, gx, gz, byId);
    if (ramp && ramp.targetDeckY > startY) {
      // Local offset within tile [-0.5, +0.5] mapped to t in [0, 1] toward the bridge edge
      const fx = wx - gx;
      const fz = wz - gz;
      let t = 0.5;
      if (ramp.dir === 'E') t = fx + 0.5;
      else if (ramp.dir === 'W') t = 0.5 - fx;
      else if (ramp.dir === 'S') t = fz + 0.5;
      else if (ramp.dir === 'N') t = 0.5 - fz;
      t = Math.max(0, Math.min(1, t));
      return startY + (ramp.targetDeckY - startY) * t;
    }
    return startY;
  }

  return groundY + 0.08;
}
