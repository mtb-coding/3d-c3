import type { BuildingEntity, BuildingType, GameState } from '../game/types';
import { inBounds, tileIndex } from '../game/worldGen';

export type CardinalDir = 'N' | 'E' | 'S' | 'W';

export const BRIDGE_TYPE_SET: ReadonlySet<BuildingType> = new Set([
  'low_bridge',
  'bridge',
  'covered_bridge',
]);

export const RAMPABLE_ROAD_SET: ReadonlySet<BuildingType> = new Set(['road', 'plaza', 'roadblock']);

export const ROAD_DECK_Y = 0.09;
export const PLAZA_DECK_Y = 0.135;
export const LOW_BRIDGE_DECK_Y = 0.505;
export const STONE_BRIDGE_DECK_Y = 1.03;
export const COVERED_BRIDGE_DECK_Y = 1.06;

export const RAMP_JUNCTION_HUB_RATIO = 0.28;
export const RAMP_HUB_HALF_X = 0.59;
export const RAMP_HUB_FRONT_Z = -0.10;
export const RAMP_HUB_BACK_Z = 0.59;

export interface BridgeRampInfo {
  /** Direction from this road tile toward the connected bridge ('N' = -Z, 'E' = +X, 'S' = +Z, 'W' = -X) */
  dir: CardinalDir;
  /** Deck top Y height of the connected bridge in world units */
  targetDeckY: number;
  /** Type of the connected bridge */
  bridgeType: BuildingType;
  /** Base ground elevation of this road tile */
  baseGroundY: number;
  /** Local road/plaza connections relative to facing the bridge (-Z): back (+Z), left (-X), right (+X) */
  hasBack?: boolean;
  hasLeft?: boolean;
  hasRight?: boolean;
}

/**
 * Resolves road/plaza connections into ramp-local back/left/right flags relative
 * to facing the connected bridge along -Z, using connMask bits N=1, E=2, S=4, W=8.
 */
export function resolveRampSideConnections(
  dir: CardinalDir,
  connMask: number,
): { hasBack: boolean; hasLeft: boolean; hasRight: boolean } {
  if (dir === 'N') {
    return {
      hasBack: (connMask & 4) !== 0,
      hasLeft: (connMask & 8) !== 0,
      hasRight: (connMask & 2) !== 0,
    };
  }
  if (dir === 'E') {
    return {
      hasBack: (connMask & 8) !== 0,
      hasLeft: (connMask & 1) !== 0,
      hasRight: (connMask & 4) !== 0,
    };
  }
  if (dir === 'S') {
    return {
      hasBack: (connMask & 1) !== 0,
      hasLeft: (connMask & 2) !== 0,
      hasRight: (connMask & 8) !== 0,
    };
  }
  return {
    hasBack: (connMask & 2) !== 0,
    hasLeft: (connMask & 4) !== 0,
    hasRight: (connMask & 1) !== 0,
  };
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
      if (BRIDGE_TYPE_SET.has(nb.type)) return 10;
      if (
        nb.type === 'road' ||
        nb.type === 'plaza' ||
        nb.type === 'gatehouse' ||
        nb.type === 'roadblock'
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
 * aligned along that axis, and if so returns the ramp direction, target bridge deck
 * height, and ramp-local side/back road connections.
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
  if (!selfB || !RAMPABLE_ROAD_SET.has(selfB.type) || (selfB.size ?? 1) !== 1) return null;

  const baseGroundY = Math.max(0, tile.elevation ?? 0);
  const candidates: { dir: CardinalDir; dx: number; dz: number; bit: number; requiredAxis: 'EW' | 'NS' }[] = [
    { dir: 'N', dx: 0, dz: -1, bit: 1, requiredAxis: 'NS' },
    { dir: 'E', dx: 1, dz: 0, bit: 2, requiredAxis: 'EW' },
    { dir: 'S', dx: 0, dz: 1, bit: 4, requiredAxis: 'NS' },
    { dir: 'W', dx: -1, dz: 0, bit: 8, requiredAxis: 'EW' },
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

  if (!best) return null;

  let connMask = 0;
  for (const c of candidates) {
    const nx = x + c.dx;
    const nz = z + c.dz;
    if (!inBounds(nx, nz, state.gridSize)) continue;
    const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
    const nb = nt?.buildingId ? byId.get(nt.buildingId) : null;
    if (!nb) continue;
    if (
      nb.type === 'road' ||
      nb.type === 'plaza' ||
      nb.type === 'gatehouse' ||
      nb.type === 'roadblock' ||
      (BRIDGE_TYPE_SET.has(nb.type) && getBridgeSpanAxis(state, nb, byId) === c.requiredAxis)
    ) {
      connMask |= c.bit;
    }
  }

  return {
    ...best,
    ...resolveRampSideConnections(best.dir, connMask),
  };
}

/**
 * Returns the exact continuous vertical Y surface height for a walker at grid coordinates (wx, wz).
 * - On bridge tiles: returns exact bridge deck height (`low_bridge`, `bridge`, `covered_bridge`)
 * - On road/plaza tiles forming a bridge approach ramp: smoothly interpolates across straight,
 *   90° L-turn, T-junction, or 4-way crossroads ramps up to exact bridge deck height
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
    const startY =
      groundY + (b.type === 'plaza' || (b.type === 'roadblock' && b.onPlaza) ? PLAZA_DECK_Y : ROAD_DECK_Y);
    const ramp = getRoadBridgeRampInfo(state, gx, gz, byId);
    if (ramp && ramp.targetDeckY > startY) {
      // Local offset within tile [-0.5, +0.5] rotated so -0.5 Z faces the bridge
      const fx = wx - gx;
      const fz = wz - gz;
      let lx = fx;
      let lz = fz;
      if (ramp.dir === 'E') {
        lx = fz;
        lz = -fx;
      } else if (ramp.dir === 'S') {
        lx = -fx;
        lz = -fz;
      } else if (ramp.dir === 'W') {
        lx = -fz;
        lz = fx;
      }

      const hasBack = Boolean(ramp.hasBack);
      const hasLeft = Boolean(ramp.hasLeft);
      const hasRight = Boolean(ramp.hasRight);

      // Straight ramp
      if (!hasLeft && !hasRight) {
        const t = Math.max(0, Math.min(1, 0.5 - lz));
        return startY + (ramp.targetDeckY - startY) * t;
      }

      // 90° L-turn ramp
      if (!hasBack && hasLeft !== hasRight) {
        const sx = hasLeft ? -1 : 1;
        const dx = Math.max(0, 0.5 - lx * sx);
        const dz = Math.max(0, lz + 0.5);
        const t = Math.max(0, Math.min(1, Math.atan2(dx, dz) / (Math.PI / 2)));
        return startY + (ramp.targetDeckY - startY) * t;
      }

      // T-junction / 4-way crossroads ramp
      const hubY = startY + (ramp.targetDeckY - startY) * RAMP_JUNCTION_HUB_RATIO;
      const hubHalfX = RAMP_HUB_HALF_X / 2.4;
      const hubFrontZ = RAMP_HUB_FRONT_Z / 2.4;
      const hubBackZ = RAMP_HUB_BACK_Z / 2.4;
      if ((hasLeft && lx < -hubHalfX) || (hasRight && lx > hubHalfX)) {
        const uSide = Math.max(0, Math.min(1, (0.5 - Math.abs(lx)) / (0.5 - hubHalfX)));
        return startY + (hubY - startY) * uSide;
      }
      if (lz < hubFrontZ) {
        const uBridge = Math.max(0, Math.min(1, (hubFrontZ - lz) / (0.5 + hubFrontZ)));
        return hubY + (ramp.targetDeckY - hubY) * uBridge;
      }
      if (hasBack && lz > hubBackZ) {
        const uBack = Math.max(0, Math.min(1, (0.5 - lz) / (0.5 - hubBackZ)));
        return startY + (hubY - startY) * uBack;
      }
      return hubY;
    }
    return startY;
  }

  return groundY + 0.08;
}

/**
 * Samples the continuous walkable surface Y at a local world-unit offset (localX, localZ)
 * relative to a walker at grid (wx, wz) facing yaw (+Z forward, +X right).
 * Falls back safely to the walker's center elevation over unbridged water and clamps vertical deltas.
 */
export function sampleOffsetWalkableElevation(
  state: GameState,
  wx: number,
  wz: number,
  yaw: number,
  localX: number,
  localZ: number,
  byIdArg?: Map<string, BuildingEntity>,
  fallbackY?: number,
): number {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const ox = wx + (localX * cosY + localZ * sinY) / 2.4;
  const oz = wz + (-localX * sinY + localZ * cosY) / 2.4;
  const n = state.gridSize;
  const gx = Math.max(0, Math.min(n - 1, Math.round(ox)));
  const gz = Math.max(0, Math.min(n - 1, Math.round(oz)));
  const tile = state.tiles[tileIndex(gx, gz, n)];
  const base = fallbackY ?? sampleWalkableElevation(state, wx, wz, byIdArg);
  if (!tile || (tile.terrain === 'water' && !tile.buildingId)) {
    return base;
  }
  const y = sampleWalkableElevation(state, ox, oz, byIdArg);
  if (fallbackY !== undefined) {
    const clampedDelta = Math.max(-0.55, Math.min(0.55, y - fallbackY));
    return fallbackY + clampedDelta;
  }
  return y;
}

export const WALL_RAMPART_Y = 1.88;
export const GATEHOUSE_RAMPART_Y = 1.98;

/**
 * Returns the exact rampart deck Y for a Wall Sentinel at continuous grid coordinates (wx, wz).
 * Stands atop walls, 2×2 ballista_tower terraces, and gatehouse parapet bridges.
 */
export function sampleRampartElevation(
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
  const groundY = Math.max(0, tile.elevation ?? 0);
  if (b && (b.type === 'wall' || b.type === 'ballista_tower')) {
    return groundY + WALL_RAMPART_Y;
  }
  if (b && b.type === 'gatehouse') {
    return groundY + GATEHOUSE_RAMPART_Y;
  }
  return sampleWalkableElevation(state, wx, wz, byId);
}

