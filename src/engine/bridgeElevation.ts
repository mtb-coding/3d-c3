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
  /**
   * When two adjacent road/plaza/roadblock tiles abut the twin approach lanes of a double-width bridge
   * (2×2, 2×1, or 1×2), indicates which ramp-local side ('left' = -X or 'right' = +X) faces the partner ramp.
   */
  pairedSide?: 'left' | 'right';
  /** True when the paired partner ramp connects to a perpendicular road on its outer flank */
  partnerHasOuter?: boolean;
  /** True when the paired partner ramp connects to a road/plaza directly behind it */
  partnerHasBack?: boolean;
}

export interface PairedRampApronInfo {
  /** Cardinal direction toward the paired bridge approach ramp */
  dir: CardinalDir;
  /** Ramp-local side ('left' | 'right') facing the partner lane */
  pairedSide: 'left' | 'right';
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
  const w = b.sizeX ?? b.size ?? 1;
  const d = b.sizeZ ?? b.size ?? 1;
  if (w === 2 && d === 1) return 'NS';
  if (w === 1 && d === 2) return 'EW';

  const scoreTile = (nx: number, nz: number): number => {
    if (!inBounds(nx, nz, state.gridSize)) return 0;
    const nt = state.tiles[tileIndex(nx, nz, state.gridSize)];
    const nb = nt.buildingId ? byId.get(nt.buildingId) : null;
    if (nb && nb.id !== b.id) {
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
  let nScore = 0;
  let sScore = 0;
  let eScore = 0;
  let wScore = 0;
  for (let i = 0; i < w; i++) {
    nScore += scoreTile(b.x + i, b.z - 1);
    sScore += scoreTile(b.x + i, b.z + d);
  }
  for (let i = 0; i < d; i++) {
    eScore += scoreTile(b.x + w, b.z + i);
    wScore += scoreTile(b.x - 1, b.z + i);
  }
  const nsScore = nScore + sScore + (nScore > 0 && sScore > 0 ? 5 * w : 0);
  const ewScore = eScore + wScore + (eScore > 0 && wScore > 0 ? 5 * d : 0);
  return ewScore >= nsScore ? 'EW' : 'NS';
}

const RAMP_CANDIDATES: { dir: CardinalDir; dx: number; dz: number; bit: number; requiredAxis: 'EW' | 'NS' }[] = [
  { dir: 'N', dx: 0, dz: -1, bit: 1, requiredAxis: 'NS' },
  { dir: 'E', dx: 1, dz: 0, bit: 2, requiredAxis: 'EW' },
  { dir: 'S', dx: 0, dz: 1, bit: 4, requiredAxis: 'NS' },
  { dir: 'W', dx: -1, dz: 0, bit: 8, requiredAxis: 'EW' },
];

function getRampRightVector(dir: CardinalDir): [number, number] {
  if (dir === 'N') return [1, 0];
  if (dir === 'E') return [0, 1];
  if (dir === 'S') return [-1, 0];
  return [0, -1];
}

function findBestBridgeAtRoadTile(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): {
  dir: CardinalDir;
  dx: number;
  dz: number;
  targetDeckY: number;
  bridge: BuildingEntity;
  baseGroundY: number;
} | null {
  if (!inBounds(x, z, state.gridSize)) return null;
  const tile = state.tiles[tileIndex(x, z, state.gridSize)];
  if (!tile || !tile.buildingId) return null;
  const selfB = byId.get(tile.buildingId);
  if (!selfB || !RAMPABLE_ROAD_SET.has(selfB.type) || (selfB.size ?? 1) !== 1) return null;

  const baseGroundY = Math.max(0, tile.elevation ?? 0);
  let best: {
    dir: CardinalDir;
    dx: number;
    dz: number;
    targetDeckY: number;
    bridge: BuildingEntity;
    baseGroundY: number;
  } | null = null;

  for (const c of RAMP_CANDIDATES) {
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
        dx: c.dx,
        dz: c.dz,
        targetDeckY,
        bridge: nb,
        baseGroundY,
      };
    }
  }
  return best;
}

function computeRoadRampConnMask(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): number {
  let connMask = 0;
  for (const c of RAMP_CANDIDATES) {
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
  return connMask;
}

/**
 * Checks if a road/plaza tile at (x, z) directly abuts the approach end of a bridge
 * aligned along that axis, and if so returns the ramp direction, target bridge deck
 * height, ramp-local side/back road connections, and paired 2×1 ramp metadata.
 */
export function getRoadBridgeRampInfo(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): BridgeRampInfo | null {
  const best = findBestBridgeAtRoadTile(state, x, z, byId);
  if (!best) return null;

  const connMask = computeRoadRampConnMask(state, x, z, byId);
  const sideConns = resolveRampSideConnections(best.dir, connMask);

  // Detect whether this tile pairs with an adjacent ramp tile across a double-width bridge mouth (2×2, 2×1, or 1×2)
  const bw = best.bridge.sizeX ?? best.bridge.size ?? 1;
  const bd = best.bridge.sizeZ ?? best.bridge.size ?? 1;
  const isDoubleWideMouth =
    (best.dir === 'N' || best.dir === 'S') ? bw === 2 : bd === 2;

  let pairedSide: 'left' | 'right' | undefined;
  let partnerHasOuter = false;
  let partnerHasBack = false;

  if (isDoubleWideMouth) {
    const [rx, rz] = getRampRightVector(best.dir);
    for (const [side, sx, sz] of [
      ['right', rx, rz],
      ['left', -rx, -rz],
    ] as ['right' | 'left', number, number][]) {
      // Partner's bridge-facing neighbor must belong to the exact same double-width bridge
      const pbx = x + sx + best.dx;
      const pbz = z + sz + best.dz;
      if (
        pbx < best.bridge.x ||
        pbx >= best.bridge.x + bw ||
        pbz < best.bridge.z ||
        pbz >= best.bridge.z + bd
      ) {
        continue;
      }
      const px = x + sx;
      const pz = z + sz;
      const partnerBest = findBestBridgeAtRoadTile(state, px, pz, byId);
      if (
        partnerBest &&
        partnerBest.bridge.id === best.bridge.id &&
        partnerBest.dir === best.dir &&
        Math.abs(partnerBest.baseGroundY - best.baseGroundY) <= 0.08
      ) {
        pairedSide = side;
        // Partner is our merged sibling, never a perpendicular side road
        if (side === 'right') sideConns.hasRight = false;
        else sideConns.hasLeft = false;

        const partnerMask = computeRoadRampConnMask(state, px, pz, byId);
        const partnerSides = resolveRampSideConnections(best.dir, partnerMask);
        partnerHasOuter = side === 'right' ? partnerSides.hasRight : partnerSides.hasLeft;
        partnerHasBack = partnerSides.hasBack;
        break;
      }
    }
  }

  return {
    dir: best.dir,
    targetDeckY: best.targetDeckY,
    bridgeType: best.bridge.type,
    baseGroundY: best.baseGroundY,
    ...sideConns,
    ...(pairedSide ? { pairedSide, partnerHasOuter, partnerHasBack } : {}),
  };
}

/**
 * Checks if a flat 1×1 road tile sits directly behind one half of a paired 2×1 bridge ramp
 * (and has a sibling flat road beside it), so its inner ramp-facing corner can pave smoothly
 * into the wide merged ramp without leaving a grass cutout or curb tooth.
 */
export function getRoadBehindPairedRampInfo(
  state: GameState,
  x: number,
  z: number,
  byId: Map<string, BuildingEntity>,
): PairedRampApronInfo | null {
  if (!inBounds(x, z, state.gridSize)) return null;
  const tile = state.tiles[tileIndex(x, z, state.gridSize)];
  if (!tile || !tile.buildingId) return null;
  const selfB = byId.get(tile.buildingId);
  if (!selfB || selfB.type !== 'road' || (selfB.size ?? 1) !== 1) return null;
  const baseGroundY = Math.max(0, tile.elevation ?? 0);

  for (const c of RAMP_CANDIDATES) {
    const nx = x + c.dx;
    const nz = z + c.dz;
    const ramp = getRoadBridgeRampInfo(state, nx, nz, byId);
    if (!ramp || !ramp.pairedSide || ramp.dir !== c.dir) continue;
    if (ramp.targetDeckY <= ramp.baseGroundY + 0.13) continue;
    if (Math.abs(ramp.baseGroundY - baseGroundY) > 0.08) continue;

    // Require a matching flat sibling road/plaza/roadblock on our partner side so we only fill an interior double-lane boulevard seam
    const [rx, rz] = getRampRightVector(c.dir);
    const sx = ramp.pairedSide === 'right' ? rx : -rx;
    const sz = ramp.pairedSide === 'right' ? rz : -rz;
    const px = x + sx;
    const pz = z + sz;
    if (!inBounds(px, pz, state.gridSize)) continue;
    const pt = state.tiles[tileIndex(px, pz, state.gridSize)];
    const pb = pt?.buildingId ? byId.get(pt.buildingId) : null;
    if (!pb || !RAMPABLE_ROAD_SET.has(pb.type)) continue;
    if (Math.abs(Math.max(0, pt.elevation ?? 0) - baseGroundY) > 0.08) continue;

    return { dir: c.dir, pairedSide: ramp.pairedSide };
  }
  return null;
}

/**
 * Returns the exact continuous vertical Y surface height for a walker at grid coordinates (wx, wz).
 * - On bridge tiles: returns exact bridge deck height (`low_bridge`, `bridge`, `covered_bridge`)
 * - On road/plaza tiles forming a bridge approach ramp: smoothly interpolates across straight,
 *   paired 2×1, 90° L-turn, T-junction, or 4-way crossroads ramps up to exact bridge deck height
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

      // Paired 2×1 bridge approach ramp: both lanes share an identical Y(z) profile across their inner seam
      if (ramp.pairedSide) {
        const hasOuter = ramp.pairedSide === 'right' ? hasLeft : hasRight;
        const anyOuter = hasOuter || Boolean(ramp.partnerHasOuter);
        if (!anyOuter) {
          const t = Math.max(0, Math.min(1, 0.5 - lz));
          return startY + (ramp.targetDeckY - startY) * t;
        }
        const hubY = startY + (ramp.targetDeckY - startY) * RAMP_JUNCTION_HUB_RATIO;
        const hubHalfX = RAMP_HUB_HALF_X / 2.4;
        const hubFrontZ = RAMP_HUB_FRONT_Z / 2.4;
        const hubBackZ = RAMP_HUB_BACK_Z / 2.4;
        const outerSign = ramp.pairedSide === 'right' ? -1 : 1;
        if (hasOuter && lx * outerSign > hubHalfX) {
          const uSide = Math.max(0, Math.min(1, (0.5 - Math.abs(lx)) / (0.5 - hubHalfX)));
          return startY + (hubY - startY) * uSide;
        }
        if (lz < hubFrontZ) {
          const uBridge = Math.max(0, Math.min(1, (hubFrontZ - lz) / (0.5 + hubFrontZ)));
          return hubY + (ramp.targetDeckY - hubY) * uBridge;
        }
        if ((hasBack || ramp.partnerHasBack) && lz > hubBackZ) {
          const uBack = Math.max(0, Math.min(1, (0.5 - lz) / (0.5 - hubBackZ)));
          return startY + (hubY - startY) * uBack;
        }
        return hubY;
      }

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

