import { TILE_SIZE } from '../game/catalog';
import {
  sampleBlendedElevation,
  smoothstep01,
  type TerrainGridBuffers,
  valueNoise2D,
  WATER_BED_ELEVATION,
} from './terrainBlending';

export interface BoundaryTerrainConfig {
  gridSize: number;
  borderSpan: number; // world units outside playable map on each side
  entryZ?: number; // grid Z of West Imperial Highway entry
  exitZ?: number; // grid Z of East Imperial Highway exit
  seedOffset: number;
  hasSouthSea?: boolean; // default true for legacy/coastal maps; false raises southern hills/mountains
}

/** Smooth 4-octave fractal Brownian motion in [0, 1]. */
export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.49;
  }
  return sum / norm;
}

/** Sharp alpine ridged multifractal noise in [0, 1] for craggy mountain ranges & foothills. */
export function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(x * freq + i * 19.3, z * freq + i * 37.1);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal = signal * signal * weight;
    weight = Math.max(0.25, Math.min(1.0, signal * 1.8));
    sum += signal * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return Math.min(1, sum / norm);
}

/**
 * Piecewise-smooth 1D coordinate mapping for a unified terrain mesh with zero seams:
 * - u in [0, borderRatio]       -> [-halfWorld - borderSpan, -halfWorld] (stretched gently outward)
 * - u in [borderRatio, 1-br]    -> [-halfWorld, +halfWorld] (uniform high-res playable grid)
 * - u in [1-borderRatio, 1]     -> [+halfWorld, +halfWorld + borderSpan] (stretched gently outward)
 */
export function mapUnifiedAxisCoord(
  u: number,
  halfWorld: number,
  borderSpan: number,
  borderRatio: number,
): number {
  if (u <= borderRatio) {
    const t = 1 - u / borderRatio; // 0 at playable edge -> 1 at outer rim
    // Smooth quadratic stretch: dense right next to playable edge, wider far out in mountains
    const dist = borderSpan * (0.28 * t + 0.72 * t * t);
    return -halfWorld - dist;
  }
  if (u >= 1 - borderRatio) {
    const t = (u - (1 - borderRatio)) / borderRatio; // 0 at playable edge -> 1 at outer rim
    const dist = borderSpan * (0.28 * t + 0.72 * t * t);
    return halfWorld + dist;
  }
  const innerT = (u - borderRatio) / (1 - 2 * borderRatio);
  return -halfWorld + innerT * (halfWorld * 2);
}

/**
 * Sample seamless world elevation anywhere on or outside the playable province.
 * Guarantees exact C0 continuity (zero height step or water gap) across all 4 map borders,
 * continues rivers & highway passes naturally into rolling foothills, and rises into
 * realistic multi-octave sculpted mountain ridges around the West, North, and East horizons
 * (and around the South horizon too when hasSouthSea is false).
 */
export function sampleUnifiedWorldElevation(
  buffers: TerrainGridBuffers,
  wx: number,
  wz: number,
  cfg: BoundaryTerrainConfig,
): number {
  const hasSouthSea = cfg.hasSouthSea !== false;
  const worldSpan = cfg.gridSize * TILE_SIZE;
  const halfWorld = worldSpan * 0.5;
  const fx = (wx + halfWorld) / TILE_SIZE;
  const fz = (wz + halfWorld) / TILE_SIZE;

  // Inside playable province: exact gameplay terrain elevation
  if (fx >= 0 && fx <= cfg.gridSize && fz >= 0 && fz <= cfg.gridSize) {
    return sampleBlendedElevation(buffers, fx, fz);
  }

  // Distance outside playable bounds (in world units)
  const dxOut = fx < 0 ? -wx - halfWorld : fx > cfg.gridSize ? wx - halfWorld : 0;
  const dzOut = fz < 0 ? -wz - halfWorld : fz > cfg.gridSize ? wz - halfWorld : 0;
  const distOut = Math.hypot(dxOut, dzOut);

  // Sample exact clamped edge elevation & water presence for 100% seamless edge stitching
  const edgeFx = Math.max(0, Math.min(cfg.gridSize, fx));
  const edgeFz = Math.max(0, Math.min(cfg.gridSize, fz));
  const edgeElev = sampleBlendedElevation(buffers, edgeFx, edgeFz);

  // Southern horizon opens out into the sea on coastal maps
  if (hasSouthSea && fz > cfg.gridSize && dxOut <= dzOut * 1.15) {
    const seaT = smoothstep01(dzOut / 12.0);
    // Keep gentle sandy coast transition on flanks while submerging cleanly below sea level
    const seabed = WATER_BED_ELEVATION - 0.55 - seaT * 1.4;
    if (dxOut > 0) {
      // Southeast/Southwest headlands taper gradually down into sea cliffs & water
      const flankHeadland = smoothstep01((dxOut - 6) / 34) * (1 - smoothstep01(dzOut / 42));
      const coastalRidge = ridgedFbm2D((wx + cfg.seedOffset) * 0.022, (wz + cfg.seedOffset) * 0.022, 3);
      return edgeElev * (1 - seaT) + seabed * seaT + flankHeadland * coastalRidge * 9.5;
    }
    return edgeElev + (seabed - edgeElev) * seaT;
  }

  // Check if a river crosses the map border nearby — carve a winding valley canyon off-map!
  const gs = buffers.gridSize;
  const maxIdx = gs - 1;
  const sfx = Math.max(0, Math.min(maxIdx, Math.floor(edgeFx)));
  const sfz = Math.max(0, Math.min(maxIdx, Math.floor(edgeFz)));

  // Check shifted meander coordinate so the continuing river curves gently instead of running ruler-straight
  const meander = (valueNoise2D(wx * 0.032 + cfg.seedOffset * 0.13, wz * 0.032 + 9.4) - 0.5) * 4.2;
  const riverMaskDist = smoothstep01(distOut / 10.0);
  const shiftedFx = Math.max(0, Math.min(gs, edgeFx + (dzOut > dxOut ? meander * riverMaskDist : 0)));
  const shiftedFz = Math.max(0, Math.min(gs, edgeFz + (dxOut >= dzOut ? meander * riverMaskDist : 0)));
  const riverEdgeElev = sampleBlendedElevation(buffers, shiftedFx, shiftedFz);
  const isRiverChannel = riverEdgeElev < -0.02;

  // Check if the Imperial Highway enters/exits near this West or East edge -> carve natural mountain pass
  let highwayPass = 0;
  if (cfg.entryZ !== undefined && fx < 0) {
    const entryWz = (cfg.entryZ + 0.5) * TILE_SIZE - halfWorld;
    const roadDist = Math.abs(wz - entryWz);
    highwayPass = Math.max(highwayPass, 1 - smoothstep01((roadDist - 3.5) / 14.0));
  }
  if (cfg.exitZ !== undefined && fx > cfg.gridSize) {
    const exitWz = (cfg.exitZ + 0.5) * TILE_SIZE - halfWorld;
    const roadDist = Math.abs(wz - exitWz);
    highwayPass = Math.max(highwayPass, 1 - smoothstep01((roadDist - 3.5) / 14.0));
  }

  // Also damp mountain height smoothly near southern coastal edge so coastline meets sea naturally
  const southCoastTaper =
    hasSouthSea && wz > halfWorld - 14
      ? 1 - smoothstep01((wz - (halfWorld - 14)) / 32.0)
      : 1.0;

  // River canyon depression: smoothly widens & keeps riverbed submerged below water level (-0.10)
  const nearWaterMask = isRiverChannel
    ? smoothstep01((-riverEdgeElev - 0.01) / 0.18)
    : 0;

  // Check broader river valley influence (6 tiles either side of river edge) so banks slope gently into foothills
  let riverBankDamp = nearWaterMask;
  if (dzOut > 0 && fx >= 0 && fx <= gs) {
    for (let ox = -4; ox <= 4; ox += 2) {
      const cx = Math.max(0, Math.min(maxIdx, sfx + ox));
      if (buffers.water[sfz * gs + cx] > 0.5) {
        riverBankDamp = Math.max(riverBankDamp, 1 - Math.abs(ox) / 6.0);
      }
    }
  } else if (dxOut > 0 && fz >= 0 && fz <= gs) {
    for (let oz = -4; oz <= 4; oz += 2) {
      const cz = Math.max(0, Math.min(maxIdx, sfz + oz));
      if (buffers.water[cz * gs + sfx] > 0.5) {
        riverBankDamp = Math.max(riverBankDamp, 1 - Math.abs(oz) / 6.0);
      }
    }
  }

  // Multi-scale sculpted terrain outside the map:
  // 1) Gentle rolling pasturelands right outside the border (0..12 units)
  const sx = (wx + cfg.seedOffset * 7.3) * 0.017;
  const sz = (wz + cfg.seedOffset * 11.1) * 0.017;
  const rolling = fbm2D(sx * 1.45, sz * 1.45, 3);
  const ridges = ridgedFbm2D(sx, sz, 4);
  const fineCrag = ridgedFbm2D(sx * 2.7 + 41.2, sz * 2.7 + 17.8, 3);

  const pastureBlend = smoothstep01(distOut / 14.0);
  const foothillBlend = smoothstep01((distOut - 6.0) / 28.0);
  const alpineBlend = smoothstep01((distOut - 18.0) / Math.max(24.0, cfg.borderSpan * 0.65));

  // Corner & northern ranges rise highest for majestic alpine framing
  const northBoost = wz < -halfWorld ? 1.18 : 1.0;
  const valleyClear = Math.max(0, 1 - highwayPass * 0.88) * Math.max(0, 1 - riverBankDamp * 0.92);

  const rollingH = (rolling - 0.38) * 2.2 * pastureBlend * valleyClear * southCoastTaper;
  const foothillH = (rolling * 4.8 + ridges * 7.2) * foothillBlend * valleyClear * southCoastTaper;
  const alpineH = (ridges * 22.0 + fineCrag * 6.5) * alpineBlend * northBoost * valleyClear * southCoastTaper;

  // Base ground seamlessly inherits exact edgeElev (flattened toward 0.08 slowly as hills take over)
  const baseGround = edgeElev * (1 - pastureBlend * 0.65) + Math.max(0.06, edgeElev) * (pastureBlend * 0.65);

  if (nearWaterMask > 0.01) {
    const channelElev = WATER_BED_ELEVATION - 0.06;
    const landElev = Math.max(0.04, baseGround + rollingH + foothillH + alpineH);
    return landElev + (channelElev - landElev) * nearWaterMask;
  }

  // Keep slight positive clearance above water (-0.10) on dry foothills so water never pokes through
  const result = baseGround + Math.max(0, rollingH) + foothillH + alpineH;
  return edgeElev >= 0 ? Math.max(0.02, result) : result;
}
