import {
  BUILDINGS,
  createInitialCampaigns,
  createInitialTradeCities,
  createSandboxProvinceAndTradeCities,
  GOD_TEMPLATES,
  GRID_SIZE,
  RESOURCE_LIST,
  RESOURCES,
  SANDBOX_GRID_SIZE,
  SCENARIOS,
} from './catalog';
import type {
  AlpineSubtype,
  AnimalKind,
  BuildingEntity,
  BuildingType,
  GameState,
  GodId,
  GodStatus,
  ProvinceBiome,
  ResourceId,
  SandboxConfig,
  TerrainType,
  TileData,
  TradeCity,
  TradePolicy,
  WildAnimalEntity,
} from './types';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function tileIndex(x: number, z: number, gridSize = GRID_SIZE): number {
  return z * gridSize + x;
}

export function inBounds(x: number, z: number, gridSize = GRID_SIZE): boolean {
  return x >= 0 && z >= 0 && x < gridSize && z < gridSize;
}

/** Carve an elevated hill plateau surrounded by impassable rock cliffs with a single 2-tile natural stone staircase. */
function carveHillPlateau(
  tiles: TileData[],
  gridSize: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  plateauElev: number,
  stairSide: 's' | 'n' | 'w' | 'e',
  phase: number,
): void {
  const minX = Math.max(2, Math.floor(cx - rx - 3));
  const maxX = Math.min(gridSize - 3, Math.ceil(cx + rx + 3));
  const minZ = Math.max(2, Math.floor(cz - rz - 3));
  const maxZ = Math.min(gridSize - 6, Math.ceil(cz + rz + 3));

  const plateauMask = new Uint8Array(gridSize * gridSize); // 0 = outside, 1 = cliff ring, 2 = flat hilltop
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = tileIndex(x, z, gridSize);
      if (tiles[idx].terrain === 'water' || tiles[idx].terrain === 'coast') continue;
      const dx = (x - cx) / rx;
      const dz = (z - cz) / rz;
      const angle = Math.atan2(dz, dx);
      const wobble = 1 + Math.sin(angle * 3 + phase) * 0.1 + Math.cos(angle * 2 - phase) * 0.08;
      const d = Math.hypot(dx, dz) / wobble;
      if (d <= 0.72) {
        plateauMask[idx] = 2;
      } else if (d <= 1.0) {
        plateauMask[idx] = 1;
      }
    }
  }

  // Ensure every hilltop tile (2) has a cliff tile (1) on all 4 sides unless it's also hilltop
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = tileIndex(x, z, gridSize);
      if (plateauMask[idx] !== 2) continue;
      for (const [adx, adz] of dirs) {
        const nx = x + adx;
        const nz = z + adz;
        if (!inBounds(nx, nz, gridSize)) continue;
        const nIdx = tileIndex(nx, nz, gridSize);
        if (plateauMask[nIdx] === 0 && tiles[nIdx].terrain !== 'water') {
          plateauMask[nIdx] = 1;
        }
      }
    }
  }

  // Apply plateau geometry to tiles
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = tileIndex(x, z, gridSize);
      const m = plateauMask[idx];
      if (m === 0) continue;
      const t = tiles[idx];
      if (t.terrain === 'water' || t.terrain === 'coast') continue;
      if (m === 2) {
        // Flat buildable hilltop with high desirability (classic Caesar 3 Acropolis/villa plateau)
        const nearBackEdge =
          (stairSide === 's' && z < cz - rz * 0.42) ||
          (stairSide === 'w' && x > cx + rx * 0.42);
        t.terrain = nearBackEdge && ((x * 5 + z * 3) % 4 === 0) ? 'rock' : 'grass';
        t.elevation = plateauElev;
        t.desirability = 6;
        t.rampDir = undefined;
      } else if (m === 1) {
        t.terrain = 'cliff';
        t.elevation = plateauElev * 0.78;
        t.desirability = 2;
        t.rampDir = undefined;
      }
    }
  }

  // Carve ONE single 2-tile-wide natural stone staircase entrance through the cliff wall
  const rxInt = Math.round(rx);
  const rzInt = Math.round(rz);
  const cxInt = Math.round(cx);
  const czInt = Math.round(cz);

  if (stairSide === 's' || stairSide === 'n') {
    const dirZ = stairSide === 's' ? 1 : -1;
    const climbDir: 'n' | 's' = stairSide === 's' ? 'n' : 's';
    // Find cliff tiles along columns cxInt and cxInt+1 moving outward from center
    for (let lane = 0; lane < 2; lane++) {
      const sx = cxInt + lane;
      let cliffOuterZ = -1;
      let cliffInnerZ = -1;
      for (let step = 1; step <= rzInt + 3; step++) {
        const tz = czInt + dirZ * step;
        if (!inBounds(sx, tz, gridSize)) break;
        const m = plateauMask[tileIndex(sx, tz, gridSize)];
        if (m === 1) {
          if (cliffInnerZ === -1) cliffInnerZ = tz;
          cliffOuterZ = tz;
        }
      }
      if (cliffOuterZ !== -1) {
        // Make 2-tile ramp smoothly bridging lowland -> hilltop
        const rampOuter = cliffOuterZ;
        const rampInner = cliffInnerZ === cliffOuterZ ? cliffOuterZ - dirZ : cliffInnerZ;
        const tOuter = tiles[tileIndex(sx, rampOuter, gridSize)];
        tOuter.terrain = 'ramp';
        tOuter.elevation = plateauElev * 0.36;
        tOuter.rampDir = climbDir;
        tOuter.desirability = 2;

        if (inBounds(sx, rampInner, gridSize)) {
          const tInner = tiles[tileIndex(sx, rampInner, gridSize)];
          tInner.terrain = 'ramp';
          tInner.elevation = plateauElev * 0.74;
          tInner.rampDir = climbDir;
          tInner.desirability = 3;
        }
        // Clear any remaining cliff tiles between rampInner and hilltop center
        for (let z = rampInner - dirZ; (z - czInt) * dirZ > 0; z -= dirZ) {
          if (!inBounds(sx, z, gridSize)) break;
          const mid = tiles[tileIndex(sx, z, gridSize)];
          if (mid.terrain === 'cliff' || mid.terrain === 'rock') {
            mid.terrain = 'grass';
            mid.elevation = plateauElev;
          }
        }
        // Ensure flat open grass landing outside the stairs
        for (let out = 1; out <= 2; out++) {
          const lz = rampOuter + dirZ * out;
          if (inBounds(sx, lz, gridSize)) {
            const lt = tiles[tileIndex(sx, lz, gridSize)];
            if (lt.terrain !== 'water') {
              lt.terrain = 'grass';
              lt.elevation = 0.03;
              lt.rampDir = undefined;
            }
          }
        }
      }
    }
  } else {
    const dirX = stairSide === 'e' ? 1 : -1;
    const climbDir: 'w' | 'e' = stairSide === 'e' ? 'w' : 'e';
    for (let lane = 0; lane < 2; lane++) {
      const sz = czInt + lane;
      let cliffOuterX = -1;
      let cliffInnerX = -1;
      for (let step = 1; step <= rxInt + 3; step++) {
        const tx = cxInt + dirX * step;
        if (!inBounds(tx, sz, gridSize)) break;
        const m = plateauMask[tileIndex(tx, sz, gridSize)];
        if (m === 1) {
          if (cliffInnerX === -1) cliffInnerX = tx;
          cliffOuterX = tx;
        }
      }
      if (cliffOuterX !== -1) {
        const rampOuter = cliffOuterX;
        const rampInner = cliffInnerX === cliffOuterX ? cliffOuterX - dirX : cliffInnerX;
        const tOuter = tiles[tileIndex(rampOuter, sz, gridSize)];
        tOuter.terrain = 'ramp';
        tOuter.elevation = plateauElev * 0.36;
        tOuter.rampDir = climbDir;
        tOuter.desirability = 2;

        if (inBounds(rampInner, sz, gridSize)) {
          const tInner = tiles[tileIndex(rampInner, sz, gridSize)];
          tInner.terrain = 'ramp';
          tInner.elevation = plateauElev * 0.74;
          tInner.rampDir = climbDir;
          tInner.desirability = 3;
        }
        for (let x = rampInner - dirX; (x - cxInt) * dirX > 0; x -= dirX) {
          if (!inBounds(x, sz, gridSize)) break;
          const mid = tiles[tileIndex(x, sz, gridSize)];
          if (mid.terrain === 'cliff' || mid.terrain === 'rock') {
            mid.terrain = 'grass';
            mid.elevation = plateauElev;
          }
        }
        for (let out = 1; out <= 2; out++) {
          const lx = rampOuter + dirX * out;
          if (inBounds(lx, sz, gridSize)) {
            const lt = tiles[tileIndex(lx, sz, gridSize)];
            if (lt.terrain !== 'water') {
              lt.terrain = 'grass';
              lt.elevation = 0.03;
              lt.rampDir = undefined;
            }
          }
        }
      }
    }
  }
}

function mixSeed32(seed: number, biome: ProvinceBiome, gridSize: number, subtypeTag = ''): number {
  let h = (Math.trunc(seed) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  const tag = `${biome}:${gridSize}:${subtypeTag}`;
  for (let i = 0; i < tag.length; i++) {
    h = Math.imul(h ^ tag.charCodeAt(i), 0x27d4eb2d) >>> 0;
    h = ((h << 13) | (h >>> 19)) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSeededNoise2D(seed: number): (x: number, z: number) => number {
  const s = seed | 0;
  const hash = (ix: number, iz: number): number => {
    let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(s, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x: number, z: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);
    const n00 = hash(ix, iz);
    const n10 = hash(ix + 1, iz);
    const n01 = hash(ix, iz + 1);
    const n11 = hash(ix + 1, iz + 1);
    const nx0 = n00 + (n10 - n00) * u;
    const nx1 = n01 + (n11 - n01) * u;
    return nx0 + (nx1 - nx0) * v;
  };
}

function makeSeededFbm2D(seed: number): (x: number, z: number, octaves?: number) => number {
  const vn = makeSeededNoise2D(seed);
  return (x: number, z: number, octaves = 3) => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += vn(x * freq + i * 17.3, z * freq + i * 29.1) * amp;
      norm += amp;
      freq *= 2.02;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

type SandboxHydrology =
  | 'meandering_river'
  | 'forking_delta'
  | 'multi_river'
  | 'diagonal_river'
  | 'great_lake_island'
  | 'multi_lake'
  | 'mostly_land_oasis';

type CoastArchetype = 'tilted_shore' | 'deep_bay' | 'peninsula' | 'twin_coves' | 'estuary';

interface LakeSpec {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  rot: number;
  phase: number;
  islands: { dx: number; dz: number; rx: number; rz: number; hasHill: boolean }[];
}

function pickWeighted<T>(items: readonly [T, number][], rand: () => number): T {
  let total = 0;
  for (const [, w] of items) total += w;
  let r = rand() * total;
  for (const [val, w] of items) {
    r -= w;
    if (r <= 0) return val;
  }
  return items[items.length - 1][0];
}

function detectHasNavigableWaterEdge(tiles: TileData[], n: number): boolean {
  const hasRunOnEdge = (getIdx: (i: number) => number): boolean => {
    let run = 0;
    for (let i = 0; i < n; i++) {
      if (tiles[getIdx(i)].terrain === 'water') {
        run++;
        if (run >= 2) return true;
      } else {
        run = 0;
      }
    }
    return false;
  };
  return (
    hasRunOnEdge((x) => tileIndex(x, n - 1, n)) ||
    hasRunOnEdge((x) => tileIndex(x, 0, n)) ||
    hasRunOnEdge((z) => tileIndex(0, z, n)) ||
    hasRunOnEdge((z) => tileIndex(n - 1, z, n))
  );
}

interface SandboxGenResult {
  tiles: TileData[];
  buildings: BuildingEntity[];
  entryPoint: { x: number; z: number };
  exitPoint: { x: number; z: number };
  rallyPoint: { x: number; z: number };
  alpineSubtype?: AlpineSubtype;
  boundarySeedOffset: number;
  cityName: string;
  provinceCityId: string;
  tradeCities: TradeCity[];
  seq: number;
  rand: () => number;
}

function generateSandboxMap(cfg: SandboxConfig, gridSize: number): SandboxGenResult {
  const biome = cfg.biome;
  const hSeed = mixSeed32(cfg.seed, biome, gridSize, cfg.alpineSubtype ?? 'random');
  const rand = mulberry32(hSeed);
  const fbmA = makeSeededFbm2D((hSeed ^ 0x51a7b3) | 0);
  const fbmB = makeSeededFbm2D((hSeed ^ 0x2c9e17) | 0);
  const fbmC = makeSeededFbm2D((hSeed ^ 0x73f14d) | 0);
  const boundarySeedOffset = 120 + Math.floor(rand() * 4800);

  const alpineSubtype: AlpineSubtype | undefined =
    biome === 'northern'
      ? cfg.alpineSubtype === 'temperate' || cfg.alpineSubtype === 'icy'
        ? cfg.alpineSubtype
        : rand() < 0.5
          ? 'icy'
          : 'temperate'
      : undefined;
  const isIcyAlpine = biome === 'northern' && alpineSubtype === 'icy';

  // Hydrology archetype weighted strongly by biome & subtype for authentic Caesar III variety
  const hydrology: SandboxHydrology =
    biome === 'mediterranean'
      ? pickWeighted<SandboxHydrology>(
          [
            ['meandering_river', 24],
            ['forking_delta', 18],
            ['multi_river', 14],
            ['diagonal_river', 14],
            ['great_lake_island', 12],
            ['multi_lake', 10],
            ['mostly_land_oasis', 8],
          ],
          rand,
        )
      : isIcyAlpine
        ? pickWeighted<SandboxHydrology>(
            [
              ['meandering_river', 20],
              ['great_lake_island', 22],
              ['multi_lake', 18],
              ['multi_river', 16],
              ['diagonal_river', 10],
              ['forking_delta', 6],
              ['mostly_land_oasis', 8],
            ],
            rand,
          )
        : biome === 'northern'
          ? pickWeighted<SandboxHydrology>(
              [
                ['meandering_river', 20],
                ['multi_river', 18],
                ['diagonal_river', 16],
                ['great_lake_island', 18],
                ['multi_lake', 14],
                ['forking_delta', 6],
                ['mostly_land_oasis', 8],
              ],
              rand,
            )
          : pickWeighted<SandboxHydrology>(
              [
                ['mostly_land_oasis', 28],
                ['meandering_river', 18],
                ['forking_delta', 10],
                ['multi_lake', 14],
                ['great_lake_island', 10],
                ['diagonal_river', 12],
                ['multi_river', 8],
              ],
              rand,
            );

  // Biome-authentic southern sea probability (never force a sea on mostly_land_oasis or multi_lake!)
  const seaChance =
    hydrology === 'mostly_land_oasis' || hydrology === 'multi_lake'
      ? 0
      : biome === 'mediterranean'
        ? 0.75
        : isIcyAlpine
          ? 0.25
          : biome === 'northern'
            ? 0.22
            : 0.15;
  const hasSouthSea = rand() < seaChance;

  const coastArchetype: CoastArchetype = pickWeighted<CoastArchetype>(
    [
      ['tilted_shore', 24],
      ['deep_bay', 22],
      ['peninsula', 20],
      ['twin_coves', 18],
      ['estuary', 16],
    ],
    rand,
  );
  const coastBaseZ = Math.round(gridSize * (0.78 + rand() * 0.11));
  const coastTilt = (rand() - 0.5) * gridSize * 0.12;
  const bayCenter = 0.26 + rand() * 0.48;
  const bayDepth = gridSize * (0.09 + rand() * 0.08);
  const bayWidth = 0.12 + rand() * 0.08;
  const coveA = 0.18 + rand() * 0.2;
  const coveB = 0.62 + rand() * 0.2;
  const pA = rand() * Math.PI * 2;
  const pB = rand() * Math.PI * 2;
  const pC = rand() * Math.PI * 2;
  const mainMouthEstuaryX = 0.2 + rand() * 0.6;

  const coastZAt = new Int16Array(gridSize);
  for (let x = 0; x < gridSize; x++) {
    if (!hasSouthSea) {
      coastZAt[x] = gridSize + 12;
      continue;
    }
    const nx = x / Math.max(1, gridSize - 1);
    let cz = coastBaseZ + Math.sin(x * (0.08 + pA * 0.01) + pA) * (2.6 + (gridSize / 80)) + Math.cos(x * 0.05 + pB) * 1.9;
    if (coastArchetype === 'tilted_shore') {
      cz += (nx - 0.5) * coastTilt * 1.8;
    } else if (coastArchetype === 'deep_bay') {
      cz -= Math.exp(-Math.pow((nx - bayCenter) / bayWidth, 2)) * bayDepth;
    } else if (coastArchetype === 'peninsula') {
      cz += Math.exp(-Math.pow((nx - bayCenter) / 0.15, 2)) * (gridSize * 0.085);
      cz -= Math.exp(-Math.pow((nx - Math.max(0.1, bayCenter - 0.26)) / 0.12, 2)) * (gridSize * 0.06);
      cz -= Math.exp(-Math.pow((nx - Math.min(0.9, bayCenter + 0.26)) / 0.12, 2)) * (gridSize * 0.06);
    } else if (coastArchetype === 'twin_coves') {
      cz -= Math.exp(-Math.pow((nx - coveA) / 0.12, 2)) * (gridSize * 0.075);
      cz -= Math.exp(-Math.pow((nx - coveB) / 0.12, 2)) * (gridSize * 0.075);
      cz += Math.exp(-Math.pow((nx - 0.5) / 0.13, 2)) * (gridSize * 0.045);
    } else if (coastArchetype === 'estuary') {
      cz -= Math.exp(-Math.pow((nx - mainMouthEstuaryX) / 0.11, 2)) * (gridSize * 0.1);
    }
    coastZAt[x] = Math.max(Math.round(gridSize * 0.66), Math.min(gridSize - 5, Math.round(cz)));
  }

  // Initialize base tile array
  const tiles: TileData[] = new Array<TileData>(gridSize * gridSize);
  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      tiles[tileIndex(x, z, gridSize)] = {
        x,
        z,
        terrain: 'grass',
        elevation: 0.02,
        buildingId: null,
        waterCoverage: 0,
        aqueductPowered: false,
        desirability: 0,
        religionCoverage: false,
        bathCoverage: false,
        barberCoverage: false,
        healthCoverage: false,
        hospitalCoverage: false,
        schoolCoverage: false,
        educationCoverage: false,
        entertainmentCoverage: false,
        marketCoverage: false,
        plagueInfected: false,
      };
    }
  }

  // Helper flags so hydrology, lakes, dunes, plateaus, and roads cooperate cleanly
  const riverMask = new Uint8Array(gridSize * gridSize);
  const lakeWaterMask = new Uint8Array(gridSize * gridSize);
  const islandMask = new Uint8Array(gridSize * gridSize);
  const seaMask = new Uint8Array(gridSize * gridSize);
  const fertileHalo = new Uint8Array(gridSize * gridSize);

  const carveRiverPolyline = (
    pts: { x: number; z: number }[],
    baseHalfWidth: number,
    widenAtEnd: boolean,
    carveFjordWalls: boolean,
  ) => {
    const dense: { x: number; z: number; hw: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2.2));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const globalT = (i + f) / Math.max(1, pts.length - 1);
        const flare = widenAtEnd && hasSouthSea && globalT > 0.78 ? ((globalT - 0.78) / 0.22) * 1.4 : 0;
        dense.push({
          x: a.x + (b.x - a.x) * f,
          z: a.z + (b.z - a.z) * f,
          hw: baseHalfWidth + flare,
        });
      }
    }
    for (const p of dense) {
      const rad = Math.ceil(p.hw + 1.5);
      const px = Math.round(p.x);
      const pz = Math.round(p.z);
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const tx = px + dx;
          const tz = pz + dz;
          if (!inBounds(tx, tz, gridSize)) continue;
          const dist = Math.hypot(tx - p.x, tz - p.z);
          const idx = tileIndex(tx, tz, gridSize);
          if (dist <= p.hw) {
            riverMask[idx] = 1;
          } else if (
            carveFjordWalls &&
            dist >= p.hw + 1.5 &&
            dist <= p.hw + 3.2 &&
            tz < gridSize * 0.45 &&
            fbmC(tx * 0.14, tz * 0.14, 2) > 0.52
          ) {
            const t = tiles[idx];
            if (t.terrain === 'grass' && riverMask[idx] === 0) {
              t.terrain = 'cliff';
              t.elevation = 0.85;
            }
          } else if (dist <= p.hw + 4.8) {
            fertileHalo[idx] = 1;
          }
        }
      }
    }
  };

  const makeMeanderLine = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    amp: number,
    freq: number,
    phase: number,
  ): { x: number; z: number }[] => {
    const out: { x: number; z: number }[] = [];
    const segs = 14;
    const len = Math.max(1, Math.hypot(x1 - x0, z1 - z0));
    const nx = -(z1 - z0) / len;
    const nz = (x1 - x0) / len;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const env = Math.sin(t * Math.PI);
      const off =
        (Math.sin(t * Math.PI * freq + phase) * amp + Math.cos(t * Math.PI * (freq * 0.55) - phase) * amp * 0.45) *
        (0.25 + 0.75 * env);
      out.push({
        x: Math.max(0, Math.min(gridSize - 1, x0 + (x1 - x0) * t + nx * off)),
        z: Math.max(0, Math.min(gridSize - 1, z0 + (z1 - z0) * t + nz * off)),
      });
    }
    return out;
  };

  // Carve primary hydrology
  const fjordCandidate = biome === 'northern' && (isIcyAlpine ? rand() < 0.7 : rand() < 0.4);
  const lakes: LakeSpec[] = [];

  if (hydrology === 'meandering_river') {
    const xStart = Math.round(gridSize * (0.16 + rand() * 0.68));
    const xEnd = hasSouthSea
      ? coastArchetype === 'estuary'
        ? Math.round(gridSize * mainMouthEstuaryX)
        : Math.round(gridSize * (0.16 + rand() * 0.68))
      : Math.round(gridSize * (0.16 + rand() * 0.68));
    const startEdge = !hasSouthSea && rand() < 0.25 ? (rand() < 0.5 ? 'w' : 'e') : 'n';
    const pts =
      startEdge === 'n'
        ? makeMeanderLine(xStart, 0, xEnd, gridSize - 1, 4 + rand() * 6, 2 + rand() * 2.2, pA)
        : makeMeanderLine(
            startEdge === 'w' ? 0 : gridSize - 1,
            Math.round(gridSize * (0.16 + rand() * 0.3)),
            xEnd,
            gridSize - 1,
            3.5 + rand() * 5,
            1.8 + rand() * 2,
            pB,
          );
    carveRiverPolyline(pts, 1.15 + rand() * 0.85, true, fjordCandidate);
  } else if (hydrology === 'forking_delta') {
    const trunkX = Math.round(gridSize * (0.28 + rand() * 0.44));
    const splitZ = Math.round(gridSize * (0.24 + rand() * 0.22));
    const splitX = Math.max(10, Math.min(gridSize - 10, trunkX + Math.round((rand() - 0.5) * gridSize * 0.14)));
    carveRiverPolyline(
      makeMeanderLine(trunkX, 0, splitX, splitZ, 3 + rand() * 3.5, 1.8, pA),
      1.3 + rand() * 0.5,
      false,
      fjordCandidate,
    );
    const spread = gridSize * (0.14 + rand() * 0.1);
    const westEnd = Math.max(4, Math.round(splitX - spread));
    const eastEnd = Math.min(gridSize - 5, Math.round(splitX + spread));
    const rejoin = !hasSouthSea && rand() < 0.4;
    if (rejoin) {
      const joinZ = Math.round(gridSize * (0.7 + rand() * 0.12));
      carveRiverPolyline(
        [
          { x: splitX, z: splitZ },
          { x: westEnd, z: (splitZ + joinZ) * 0.5 },
          { x: splitX, z: joinZ },
          { x: splitX + Math.round((rand() - 0.5) * 6), z: gridSize - 1 },
        ],
        1.05 + rand() * 0.45,
        false,
        false,
      );
      carveRiverPolyline(
        [
          { x: splitX, z: splitZ },
          { x: eastEnd, z: (splitZ + joinZ) * 0.5 },
          { x: splitX, z: joinZ },
        ],
        1.05 + rand() * 0.45,
        false,
        false,
      );
    } else {
      carveRiverPolyline(
        makeMeanderLine(splitX, splitZ, westEnd, gridSize - 1, 2.5 + rand() * 3, 1.8, pB),
        1.15 + rand() * 0.55,
        true,
        false,
      );
      carveRiverPolyline(
        makeMeanderLine(splitX, splitZ, eastEnd, gridSize - 1, 2.5 + rand() * 3, 1.8, pC),
        1.15 + rand() * 0.55,
        true,
        false,
      );
    }
  } else if (hydrology === 'multi_river') {
    const useTributary = rand() < 0.5;
    if (useTributary) {
      const mainX0 = Math.round(gridSize * (0.3 + rand() * 0.4));
      const mainX1 = Math.round(gridSize * (0.22 + rand() * 0.56));
      carveRiverPolyline(
        makeMeanderLine(mainX0, 0, mainX1, gridSize - 1, 3.8 + rand() * 4.5, 2.2, pA),
        1.25 + rand() * 0.65,
        true,
        fjordCandidate,
      );
      const fromWest = mainX0 > gridSize * 0.45;
      const tribZ = Math.round(gridSize * (0.16 + rand() * 0.24));
      const joinZ = Math.round(gridSize * (0.36 + rand() * 0.24));
      const joinX = Math.round(mainX0 + ((mainX1 - mainX0) * joinZ) / gridSize);
      carveRiverPolyline(
        makeMeanderLine(fromWest ? 0 : gridSize - 1, tribZ, joinX, joinZ, 2.4 + rand() * 3, 1.7, pB),
        1.0 + rand() * 0.35,
        false,
        false,
      );
    } else {
      const count = gridSize >= 96 && rand() < 0.3 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const bandLo = 0.12 + (i / count) * 0.72;
        const bandHi = bandLo + 0.58 / count;
        const x0 = Math.round(gridSize * (bandLo + rand() * (bandHi - bandLo)));
        const x1 = Math.max(4, Math.min(gridSize - 5, x0 + Math.round((rand() - 0.5) * gridSize * 0.14)));
        carveRiverPolyline(
          makeMeanderLine(x0, 0, x1, gridSize - 1, 2.8 + rand() * 3.8, 1.9 + rand() * 1.3, pA + i * 2.1),
          1.05 + rand() * 0.5,
          true,
          fjordCandidate && i === 0,
        );
      }
    }
  } else if (hydrology === 'diagonal_river') {
    const zMax = hasSouthSea ? Math.round(gridSize * 0.6) : Math.round(gridSize * 0.78);
    const zStart = Math.round(gridSize * 0.18 + rand() * (zMax - gridSize * 0.18));
    const zEnd = Math.round(gridSize * 0.18 + rand() * (zMax - gridSize * 0.18));
    carveRiverPolyline(
      makeMeanderLine(0, zStart, gridSize - 1, zEnd, 3.8 + rand() * 5.2, 2.0 + rand() * 1.6, pA),
      1.35 + rand() * 0.7,
      false,
      fjordCandidate,
    );
    if (rand() < 0.5) {
      const tx = Math.round(gridSize * (0.28 + rand() * 0.44));
      const joinZ = Math.round(zStart + ((zEnd - zStart) * tx) / gridSize);
      carveRiverPolyline(
        makeMeanderLine(tx, 0, tx + Math.round((rand() - 0.5) * 8), joinZ, 2 + rand() * 2.8, 1.6, pB),
        1.0 + rand() * 0.35,
        false,
        false,
      );
    }
  } else if (hydrology === 'great_lake_island') {
    const maxCz = hasSouthSea ? coastBaseZ - gridSize * 0.24 : gridSize * 0.62;
    const cx = Math.round(gridSize * (0.34 + rand() * 0.32));
    const cz = Math.round(Math.max(gridSize * 0.28, Math.min(maxCz, gridSize * (0.34 + rand() * 0.28))));
    const rx = gridSize * (0.16 + rand() * 0.06);
    const rz = gridSize * (0.14 + rand() * 0.06);
    const islandCount = rand() < 0.4 && gridSize >= 80 ? 2 : 1;
    const islands: LakeSpec['islands'] = [];
    if (islandCount === 1) {
      const iRx = Math.max(3.6, rx * (0.36 + rand() * 0.12));
      const iRz = Math.max(3.4, rz * (0.36 + rand() * 0.12));
      islands.push({
        dx: (rand() - 0.5) * rx * 0.18,
        dz: (rand() - 0.5) * rz * 0.18,
        rx: iRx,
        rz: iRz,
        hasHill: rand() < 0.45,
      });
    } else {
      islands.push(
        { dx: -rx * 0.36, dz: -rz * 0.1, rx: Math.max(3.2, rx * 0.25), rz: Math.max(3.0, rz * 0.28), hasHill: rand() < 0.35 },
        { dx: rx * 0.34, dz: rz * 0.14, rx: Math.max(3.0, rx * 0.23), rz: Math.max(2.8, rz * 0.26), hasHill: false },
      );
    }
    lakes.push({ cx, cz, rx, rz, rot: (rand() - 0.5) * 1.1, phase: pA, islands });
    // Optional river feeding or draining the great lake
    if (rand() < 0.55) {
      const feederX = Math.max(4, Math.min(gridSize - 5, cx + Math.round((rand() - 0.5) * rx * 0.7)));
      carveRiverPolyline(makeMeanderLine(feederX, 0, cx, cz, 2.5, 1.8, pB), 1.05 + rand() * 0.45, false, fjordCandidate);
    }
    if (hasSouthSea && rand() < 0.65) {
      const outX = Math.max(4, Math.min(gridSize - 5, cx + Math.round((rand() - 0.5) * rx * 0.6)));
      carveRiverPolyline(makeMeanderLine(cx, cz, outX, gridSize - 1, 2.5, 1.6, pC), 1.15 + rand() * 0.45, true, false);
    }
  } else if (hydrology === 'multi_lake') {
    const lakeCount = 2 + Math.floor(rand() * 3); // 2..4 lakes
    for (let i = 0; i < lakeCount; i++) {
      for (let attempt = 0; attempt < 25; attempt++) {
        const cx = Math.round(gridSize * (0.14 + rand() * 0.72));
        const cz = Math.round(gridSize * (0.14 + rand() * 0.72));
        const rx = gridSize * (0.065 + rand() * 0.065);
        const rz = gridSize * (0.055 + rand() * 0.055);
        if (lakes.some((lk) => Math.hypot(lk.cx - cx, lk.cz - cz) < lk.rx + rx + 6)) continue;
        const islands: LakeSpec['islands'] =
          rx > gridSize * 0.105 && rand() < 0.55
            ? [{ dx: 0, dz: 0, rx: Math.max(2.6, rx * 0.34), rz: Math.max(2.4, rz * 0.34), hasHill: false }]
            : [];
        lakes.push({ cx, cz, rx, rz, rot: (rand() - 0.5) * Math.PI, phase: rand() * 6.28, islands });
        break;
      }
    }
  } else {
    // mostly_land_oasis: 92-97% dry buildable land with 1-2 natural spring/oasis pools
    const oasisCount = rand() < 0.55 ? 2 : 1;
    for (let i = 0; i < oasisCount; i++) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const cx = Math.round(gridSize * (0.18 + rand() * 0.64));
        const cz = Math.round(gridSize * (0.18 + rand() * 0.64));
        const rx = 2.6 + rand() * 1.4;
        const rz = 2.2 + rand() * 1.2;
        if (lakes.some((lk) => Math.hypot(lk.cx - cx, lk.cz - cz) < 18)) continue;
        lakes.push({ cx, cz, rx, rz, rot: rand() * Math.PI, phase: rand() * 6.28, islands: [] });
        break;
      }
    }
  }

  // Optional 0-3 extra inland lakes on river/coastal maps
  if (hydrology !== 'multi_lake' && hydrology !== 'mostly_land_oasis') {
    const extraLakes = Math.floor(rand() * 3.2); // 0..3
    for (let i = 0; i < extraLakes; i++) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const cx = Math.round(gridSize * (0.14 + rand() * 0.72));
        const maxZ = hasSouthSea ? coastBaseZ - gridSize * 0.16 : gridSize * 0.82;
        const cz = Math.round(gridSize * 0.14 + rand() * Math.max(8, maxZ - gridSize * 0.14));
        const rx = gridSize * (0.045 + rand() * 0.045);
        const rz = gridSize * (0.038 + rand() * 0.04);
        if (riverMask[tileIndex(cx, cz, gridSize)]) continue;
        if (lakes.some((lk) => Math.hypot(lk.cx - cx, lk.cz - cz) < lk.rx + rx + 8)) continue;
        lakes.push({
          cx,
          cz,
          rx,
          rz,
          rot: (rand() - 0.5) * Math.PI,
          phase: rand() * 6.28,
          islands: rx > gridSize * 0.075 && rand() < 0.35
            ? [{ dx: 0, dz: 0, rx: Math.max(2.2, rx * 0.32), rz: Math.max(2.0, rz * 0.32), hasHill: false }]
            : [],
        });
        break;
      }
    }
  }

  // Stamp lakes & stranded islands into masks
  for (const lk of lakes) {
    const cosR = Math.cos(lk.rot);
    const sinR = Math.sin(lk.rot);
    const pad = Math.ceil(Math.max(lk.rx, lk.rz) + 6);
    for (let z = Math.max(1, Math.floor(lk.cz - pad)); z <= Math.min(gridSize - 2, Math.ceil(lk.cz + pad)); z++) {
      for (let x = Math.max(1, Math.floor(lk.cx - pad)); x <= Math.min(gridSize - 2, Math.ceil(lk.cx + pad)); x++) {
        const dx0 = x - lk.cx;
        const dz0 = z - lk.cz;
        const lx = dx0 * cosR - dz0 * sinR;
        const lz = dx0 * sinR + dz0 * cosR;
        const ang = Math.atan2(lz, lx);
        const wob = 1 + Math.sin(ang * 3 + lk.phase) * 0.12 + Math.cos(ang * 5 - lk.phase) * 0.06;
        const d = Math.hypot(lx / lk.rx, lz / lk.rz) / wob;
        const idx = tileIndex(x, z, gridSize);
        if (d <= 1.0) {
          let onIsland = false;
          for (const isl of lk.islands) {
            const idist = Math.hypot((lx - isl.dx) / isl.rx, (lz - isl.dz) / isl.rz);
            if (idist <= 1.0 + Math.sin(ang * 2 + lk.phase) * 0.08) {
              onIsland = true;
              break;
            }
          }
          if (onIsland) {
            islandMask[idx] = 1;
            fertileHalo[idx] = 1;
          } else {
            lakeWaterMask[idx] = 1;
          }
        } else if (d <= 1.48) {
          fertileHalo[idx] = 1;
        }
      }
    }
  }

  // Apply sea, coast, river, lakes, organic fBM forests/farmland, and biome-unique terrains
  const highlandNorth = rand() < 0.72;
  const highlandEast = rand() < 0.52;
  const highlandWest = rand() < 0.45;
  const duneAngle = rand() * Math.PI;
  const duneCos = Math.cos(duneAngle);
  const duneSin = Math.sin(duneAngle);
  const forestScale = 0.065 + rand() * 0.03;
  const rockScale = 0.08 + rand() * 0.035;
  const fertileThresh = biome === 'arid' ? 0.56 : 0.58;
  const forestThresh = biome === 'arid' ? 0.68 : biome === 'northern' ? 0.51 : 0.55;

  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      const idx = tileIndex(x, z, gridSize);
      const t = tiles[idx];
      const coastZ = coastZAt[x];
      const isSea = hasSouthSea && z >= coastZ + 2;
      const isCoastBand = hasSouthSea && z >= coastZ && z <= coastZ + 1;

      if (isSea) {
        seaMask[idx] = 1;
        t.terrain = 'water';
        t.elevation = -0.35;
        continue;
      }

      if (riverMask[idx]) {
        t.terrain = 'water';
        t.elevation = isCoastBand ? (z >= coastZ + 1 ? -0.32 : -0.28) : -0.24;
        continue;
      }

      if (lakeWaterMask[idx] && !isCoastBand) {
        t.terrain = 'water';
        t.elevation = -0.24;
        continue;
      }

      if (islandMask[idx]) {
        t.terrain = fbmB(x * 0.14, z * 0.14, 2) > 0.52 ? 'fertile' : 'grass';
        t.elevation = 0.04;
        continue;
      }

      if (isCoastBand) {
        t.terrain = 'coast';
        t.elevation = 0.02;
        t.desirability = 4;
        continue;
      }

      if (t.terrain === 'cliff') continue; // preserve fjord cliff faces carved along northern river

      // Domain-warped organic fBM coordinates
      const wx = x + (fbmC(x * 0.05, z * 0.05, 2) - 0.5) * 14;
      const wz = z + (fbmB(x * 0.05 + 31.4, z * 0.05 + 12.8, 2) - 0.5) * 14;
      const rNoise = fbmA(wx * rockScale, wz * rockScale, 3);
      const fNoise = fbmB(wx * forestScale, wz * forestScale, 3);
      const gNoise = fbmC(wx * 0.06 + 14.2, wz * 0.06 + 9.1, 3);

      const nearEdgeBorder =
        (highlandNorth && z <= Math.round(gridSize * 0.12)) ||
        (highlandEast && x >= Math.round(gridSize * 0.87) && z <= Math.round(gridSize * 0.72)) ||
        (highlandWest && x <= Math.round(gridSize * 0.13) && z <= Math.round(gridSize * 0.72));

      if (fertileHalo[idx]) {
        t.terrain = 'fertile';
        t.elevation = 0.03;
      } else if (isIcyAlpine && ((z <= Math.round(gridSize * 0.16) && gNoise > 0.44) || (nearEdgeBorder && rNoise > 0.52))) {
        t.terrain = 'glacier';
        t.elevation = 0.24 + (gNoise - 0.4) * 0.55;
      } else if (nearEdgeBorder && rNoise > 0.57) {
        t.terrain = 'rock';
        t.elevation = rNoise > 0.7 ? 0.36 : 0.18;
      } else if (biome === 'arid' && gNoise > 0.54) {
        // Sweeping wind-sculpted desert sand dunes
        const along = x * duneCos + z * duneSin;
        const crest = Math.sin(along * 0.42 + fbmA(x * 0.09, z * 0.09, 2) * 3.1) * 0.5 + 0.5;
        t.terrain = 'dune';
        t.elevation = 0.18 + crest * 0.28;
      } else if (biome === 'mediterranean' && gNoise > 0.56 && fNoise < forestThresh + 0.06) {
        t.terrain = 'maquis';
        t.elevation = 0.04;
      } else if (fNoise > forestThresh && rand() > 0.18) {
        t.terrain = 'forest';
        t.elevation = 0.03;
      } else if (gNoise < 1 - fertileThresh + 0.05 && fNoise < 0.54 && biome !== 'arid') {
        t.terrain = 'fertile';
        t.elevation = 0.03;
      } else {
        t.terrain = 'grass';
        t.elevation = 0.02;
      }
      t.desirability =
        t.terrain === 'maquis' ? 4 : t.terrain === 'glacier' ? 3 : t.terrain === 'fertile' ? 3 : t.terrain === 'forest' ? 3 : 0;
    }
  }

  // Add descending glacier tongues on Icy Alpine maps
  if (isIcyAlpine) {
    const tongueCount = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < tongueCount; i++) {
      const gx0 = Math.round(gridSize * (0.14 + rand() * 0.72));
      const gz0 = 0;
      const gx1 = Math.max(6, Math.min(gridSize - 7, gx0 + Math.round((rand() - 0.5) * gridSize * 0.18)));
      const gz1 = Math.round(gridSize * (0.18 + rand() * 0.16));
      const pts = makeMeanderLine(gx0, gz0, gx1, gz1, 2.2, 1.5, rand() * 6.28);
      for (const p of pts) {
        const rad = 2 + Math.floor(rand() * 2);
        for (let dz = -rad; dz <= rad; dz++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const tx = Math.round(p.x + dx);
            const tz = Math.round(p.z + dz);
            if (!inBounds(tx, tz, gridSize)) continue;
            const d = Math.hypot(dx, dz);
            if (d > rad + 0.3) continue;
            const t = tiles[tileIndex(tx, tz, gridSize)];
            if (t.terrain === 'water' || t.terrain === 'coast' || t.terrain === 'cliff') continue;
            t.terrain = 'glacier';
            t.elevation = 0.28 + (1 - d / (rad + 0.5)) * 0.26;
            t.desirability = 3;
          }
        }
      }
    }
  }

  // Carve 0-3 randomized interior rock ridges
  const ridgeCount = hydrology === 'mostly_land_oasis' ? 1 + Math.floor(rand() * 3) : 2 + Math.floor(rand() * 4);
  for (let i = 0; i < ridgeCount; i++) {
    const rx0 = Math.round(gridSize * (0.12 + rand() * 0.76));
    const rz0 = Math.round(gridSize * (0.12 + rand() * (hasSouthSea ? 0.56 : 0.72)));
    const ang = rand() * Math.PI * 2;
    const len = gridSize * (0.09 + rand() * 0.11);
    const rx1 = Math.max(4, Math.min(gridSize - 5, Math.round(rx0 + Math.cos(ang) * len)));
    const rz1 = Math.max(4, Math.min(gridSize - 5, Math.round(rz0 + Math.sin(ang) * len)));
    const width = 1.6 + rand() * 1.1;
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const rx = rx0 + (rx1 - rx0) * f + Math.sin(f * Math.PI * 2 + pA + i) * 1.2;
      const rz = rz0 + (rz1 - rz0) * f + Math.cos(f * Math.PI * 1.5 + pB - i) * 1.0;
      const rad = Math.ceil(width + 1);
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const tx = Math.round(rx + dx);
          const tz = Math.round(rz + dz);
          if (!inBounds(tx, tz, gridSize)) continue;
          const idx = tileIndex(tx, tz, gridSize);
          const t = tiles[idx];
          if (t.terrain === 'water' || t.terrain === 'coast' || t.terrain === 'glacier') continue;
          if (Math.hypot(tx - rx, tz - rz) <= width) {
            t.terrain = 'rock';
            t.elevation = Math.hypot(tx - rx, tz - rz) <= width * 0.5 ? 0.42 : 0.22;
            t.desirability = 1;
          }
        }
      }
    }
  }

  // Choose randomized independent Imperial Highway entryZ & exitZ safely inland on dry ground
  const roadZMin = Math.round(gridSize * (hasSouthSea ? 0.24 : 0.2));
  const roadZMax = Math.round(gridSize * (hasSouthSea ? 0.56 : 0.78));
  const scoreRoadEdge = (xStart: number, z: number): number => {
    let bad = 0;
    for (let dx = 0; dx < 4; dx++) {
      const tx = Math.max(0, Math.min(gridSize - 1, xStart + dx));
      const ter = tiles[tileIndex(tx, z, gridSize)].terrain;
      if (ter === 'water' || ter === 'glacier') bad++;
    }
    return bad;
  };
  const pickDryRoadZ = (xStart: number): number => {
    let bestZ = Math.max(6, Math.min(gridSize - 8, Math.round(roadZMin + rand() * (roadZMax - roadZMin))));
    let bestScore = scoreRoadEdge(xStart, bestZ);
    if (bestScore === 0) return bestZ;
    for (let attempt = 0; attempt < 24; attempt++) {
      const cand = Math.max(6, Math.min(gridSize - 8, Math.round(roadZMin + rand() * (roadZMax - roadZMin))));
      const sc = scoreRoadEdge(xStart, cand);
      if (sc < bestScore) {
        bestScore = sc;
        bestZ = cand;
        if (bestScore === 0) break;
      }
    }
    return bestZ;
  };
  const entryZ = pickDryRoadZ(0);
  const exitZ = pickDryRoadZ(gridSize - 4);
  const entryPoint = { x: 0, z: entryZ };
  const exitPoint = { x: gridSize - 1, z: exitZ };

  // Helper scoring a vertical bend column for water tiles & dry corner tiles
  const isWet = (x: number, z: number): boolean =>
    tiles[tileIndex(Math.max(0, Math.min(gridSize - 1, x)), Math.max(0, Math.min(gridSize - 1, z)), gridSize)]
      .terrain === 'water';
  const scoreBendCol = (bx: number, z0: number, z1: number): number => {
    const lo = Math.min(z0, z1);
    const hi = Math.max(z0, z1);
    let score = 0;
    if (isWet(bx, z0) || isWet(bx, z1)) score += 100;
    for (let z = lo; z <= hi; z++) {
      if (isWet(bx, z)) score += 1;
    }
    return score;
  };
  const pickBendX = (loFrac: number, hiFrac: number, z0: number, z1: number): { x: number; score: number } => {
    const minX = Math.max(6, Math.round(gridSize * loFrac));
    const maxX = Math.min(gridSize - 7, Math.round(gridSize * hiFrac));
    let bestX = Math.round(minX + rand() * Math.max(1, maxX - minX));
    let bestScore = scoreBendCol(bestX, z0, z1);
    for (let attempt = 0; attempt < 24 && bestScore > 0; attempt++) {
      const cand = Math.round(minX + rand() * Math.max(1, maxX - minX));
      const sc = scoreBendCol(cand, z0, z1);
      if (sc < bestScore) {
        bestScore = sc;
        bestX = cand;
      }
    }
    return { x: bestX, score: bestScore };
  };

  // Build highway coordinate path with 0, 1, or 2 gentle orthogonal bends (dry corners only)
  const highwayTiles: { x: number; z: number }[] = [];
  const pushLine = (x0: number, z0: number, x1: number, z1: number) => {
    let cx = x0;
    let cz = z0;
    if (highwayTiles.length === 0) highwayTiles.push({ x: cx, z: cz });
    while (cx !== x1) {
      cx += Math.sign(x1 - cx);
      highwayTiles.push({ x: cx, z: cz });
    }
    while (cz !== z1) {
      cz += Math.sign(z1 - cz);
      highwayTiles.push({ x: cx, z: cz });
    }
  };
  if (Math.abs(exitZ - entryZ) <= 2 && rand() < 0.55) {
    pushLine(0, entryZ, gridSize - 1, exitZ);
  } else {
    const wantTwoBends = rand() < 0.45 && Math.abs(exitZ - entryZ) < gridSize * 0.28;
    const bend1 = pickBendX(0.22, wantTwoBends ? 0.56 : 0.78, entryZ, exitZ);
    if (wantTwoBends) {
      const midZ = Math.max(roadZMin, Math.min(roadZMax, Math.round((entryZ + exitZ) * 0.5 + (rand() - 0.5) * 14)));
      const b1 = pickBendX(0.22, 0.54, entryZ, midZ);
      const b2 = pickBendX(Math.min(0.76, b1.x / gridSize + 0.14), 0.78, midZ, exitZ);
      if (b1.score < 100 && b2.score < 100 && b2.x > b1.x + 4) {
        pushLine(0, entryZ, b1.x, entryZ);
        pushLine(b1.x, entryZ, b1.x, midZ);
        pushLine(b1.x, midZ, b2.x, midZ);
        pushLine(b2.x, midZ, b2.x, exitZ);
        pushLine(b2.x, exitZ, gridSize - 1, exitZ);
      } else if (bend1.score < 100) {
        pushLine(0, entryZ, bend1.x, entryZ);
        pushLine(bend1.x, entryZ, bend1.x, exitZ);
        pushLine(bend1.x, exitZ, gridSize - 1, exitZ);
      } else {
        pushLine(0, entryZ, gridSize - 1, entryZ);
      }
    } else if (bend1.score < 100) {
      pushLine(0, entryZ, bend1.x, entryZ);
      pushLine(bend1.x, entryZ, bend1.x, exitZ);
      pushLine(bend1.x, exitZ, gridSize - 1, exitZ);
    } else {
      pushLine(0, entryZ, gridSize - 1, entryZ);
    }
  }
  const nearHighway = (x: number, z: number, pad: number): boolean =>
    highwayTiles.some((hp) => Math.abs(hp.x - x) <= pad && Math.abs(hp.z - z) <= pad);

  // Carve 0-3 randomized elevated hill plateaus clear of water, glaciers, highway, and each other
  const plateauTarget = Math.floor(rand() * 3.3); // 0..3
  const placedPlateaus: { cx: number; cz: number; r: number }[] = [];
  for (let p = 0; p < plateauTarget; p++) {
    const rx = Math.max(5.5, Math.round(gridSize * (0.08 + rand() * 0.045)));
    const rz = Math.max(4.5, Math.round(gridSize * (0.068 + rand() * 0.038)));
    for (let attempt = 0; attempt < 28; attempt++) {
      const cx = Math.round(gridSize * (0.16 + rand() * 0.68));
      const maxCz = hasSouthSea ? coastBaseZ - rz - 8 : gridSize - rz - 8;
      const cz = Math.round(rz + 6 + rand() * Math.max(4, maxCz - rz - 6));
      if (nearHighway(cx, cz, Math.ceil(Math.max(rx, rz)) + 3)) continue;
      if (placedPlateaus.some((pl) => Math.hypot(pl.cx - cx, pl.cz - cz) < pl.r + Math.max(rx, rz) + 6)) continue;
      let blocked = false;
      for (let dz = -Math.ceil(rz); dz <= Math.ceil(rz) && !blocked; dz += 2) {
        for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx += 2) {
          const tx = cx + dx;
          const tz = cz + dz;
          if (!inBounds(tx, tz, gridSize)) {
            blocked = true;
            break;
          }
          const ter = tiles[tileIndex(tx, tz, gridSize)].terrain;
          if (ter === 'water' || ter === 'coast' || ter === 'glacier') {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
      const sides: ('s' | 'n' | 'w' | 'e')[] = ['s', 'n', 'w', 'e'].filter((sd) => {
        const tx = sd === 'e' ? cx + rx + 4 : sd === 'w' ? cx - rx - 4 : cx;
        const tz = sd === 's' ? cz + rz + 4 : sd === 'n' ? cz - rz - 4 : cz;
        if (!inBounds(Math.round(tx), Math.round(tz), gridSize)) return false;
        const st = tiles[tileIndex(Math.round(tx), Math.round(tz), gridSize)].terrain;
        return st !== 'water' && st !== 'cliff';
      }) as ('s' | 'n' | 'w' | 'e')[];
      const stairSide = sides.length > 0 ? sides[Math.floor(rand() * sides.length)] : 's';
      carveHillPlateau(tiles, gridSize, cx, cz, rx, rz, 1.45 + rand() * 0.45, stairSide, rand() * 6.28);
      placedPlateaus.push({ cx, cz, r: Math.max(rx, rz) });
      break;
    }
  }

  // Place Imperial Highway road + bridges cleanly and clear a central starter shoulder
  let seq = 1;
  const buildings: BuildingEntity[] = [];
  const placeFeature = (type: BuildingType, x: number, z: number, rotation = 0) => {
    if (!inBounds(x, z, gridSize)) return null;
    const tile = tiles[tileIndex(x, z, gridSize)];
    if (tile.buildingId) return null;
    if (type === 'bridge') {
      tile.terrain = 'water';
      tile.elevation = -0.24;
    } else if (
      tile.terrain === 'rock' ||
      tile.terrain === 'forest' ||
      tile.terrain === 'cliff' ||
      tile.terrain === 'glacier' ||
      tile.terrain === 'dune' ||
      tile.terrain === 'maquis'
    ) {
      tile.terrain = 'grass';
      tile.elevation = 0.02;
      tile.rampDir = undefined;
    }
    const id = `b_${seq++}`;
    const maxHp = BUILDINGS[type].maxHp ?? 100;
    const entity: BuildingEntity = {
      id,
      type,
      x,
      z,
      size: BUILDINGS[type].footprint ?? 1,
      rotation,
      hp: maxHp,
      maxHp,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      onFire: false,
      workers: 0,
      roadConnected: true,
      hasLaborAccess: false,
      houseTier: 0,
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
      walkerCooldown: 2,
    };
    tile.buildingId = id;
    buildings.push(entity);
    return entity;
  };

  if (highwayTiles.length > 0) {
    exitPoint.x = highwayTiles[highwayTiles.length - 1].x;
    exitPoint.z = highwayTiles[highwayTiles.length - 1].z;
  }

  for (let i = 0; i < highwayTiles.length; i++) {
    const hp = highwayTiles[i];
    const t = tiles[tileIndex(hp.x, hp.z, gridSize)];
    if (t.terrain === 'water') {
      const prev = i > 0 ? highwayTiles[i - 1] : undefined;
      const next = i + 1 < highwayTiles.length ? highwayTiles[i + 1] : undefined;
      const isVertical = (!prev || prev.x === hp.x) && (!next || next.x === hp.x);
      placeFeature('bridge', hp.x, hp.z, isVertical ? 0 : 1);
    } else {
      placeFeature('road', hp.x, hp.z, 0);
    }
    if (hp.x >= Math.round(gridSize * 0.34) && hp.x <= Math.round(gridSize * 0.66)) {
      for (let dz = -4; dz <= 4; dz++) {
        if (dz === 0) continue;
        const nz = hp.z + dz;
        if (!inBounds(hp.x, nz, gridSize)) continue;
        const nt = tiles[tileIndex(hp.x, nz, gridSize)];
        if (
          nt.terrain === 'rock' ||
          nt.terrain === 'forest' ||
          nt.terrain === 'cliff' ||
          nt.terrain === 'glacier' ||
          nt.terrain === 'dune'
        ) {
          nt.terrain = 'grass';
          nt.elevation = 0.02;
          nt.rampDir = undefined;
        }
      }
    }
  }

  // Playability guardrails: guarantee water source, fertile soil, forest, and mineable rock exist
  let waterCnt = 0;
  let fertileCnt = 0;
  let rockCnt = 0;
  let forestCnt = 0;
  for (let i = 0; i < tiles.length; i++) {
    const ter = tiles[i].terrain;
    if (ter === 'water') waterCnt++;
    else if (ter === 'fertile') fertileCnt++;
    else if (ter === 'rock' || ter === 'cliff') rockCnt++;
    else if (ter === 'forest') forestCnt++;
  }
  if (waterCnt === 0) {
    const wx = Math.round(gridSize * 0.35);
    const wz = Math.max(4, Math.min(gridSize - 5, Math.round(gridSize * 0.3)));
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.hypot(dx, dz) <= 2.2 && inBounds(wx + dx, wz + dz, gridSize)) {
          const wt = tiles[tileIndex(wx + dx, wz + dz, gridSize)];
          if (!wt.buildingId) {
            wt.terrain = 'water';
            wt.elevation = -0.24;
          }
        }
      }
    }
  }
  const sprinkleTerrain = (target: TerrainType, need: number, elev: number, appeal: number) => {
    for (let attempt = 0; attempt < 200 && need > 0; attempt++) {
      const cx = Math.floor(4 + rand() * (gridSize - 8));
      const cz = Math.floor(4 + rand() * (gridSize - 8));
      for (let dz = -3; dz <= 3 && need > 0; dz++) {
        for (let dx = -3; dx <= 3 && need > 0; dx++) {
          if (Math.hypot(dx, dz) > 3.1 || !inBounds(cx + dx, cz + dz, gridSize)) continue;
          const nt = tiles[tileIndex(cx + dx, cz + dz, gridSize)];
          if (nt.buildingId || nt.terrain !== 'grass') continue;
          nt.terrain = target;
          nt.elevation = elev;
          nt.desirability = appeal;
          need--;
        }
      }
    }
  };
  if (fertileCnt < 60) sprinkleTerrain('fertile', 60 - fertileCnt, 0.03, 3);
  if (rockCnt < 24) sprinkleTerrain('rock', 24 - rockCnt, 0.22, 1);
  if (forestCnt < 30) sprinkleTerrain('forest', 30 - forestCnt, 0.03, 3);

  // Pick a biome-matched Roman city & geographic trade partners
  const hasNavigableWaterEdge = detectHasNavigableWaterEdge(tiles, gridSize);
  const { city, tradeCities } = createSandboxProvinceAndTradeCities(
    biome,
    rand,
    hasNavigableWaterEdge,
    hasSouthSea,
  );

  const midHighway = highwayTiles[Math.floor(highwayTiles.length * 0.5)] ?? {
    x: Math.round(gridSize * 0.5),
    z: entryZ,
  };
  const rallyPoint = { x: midHighway.x, z: Math.max(2, midHighway.z - 4) };

  return {
    tiles,
    buildings,
    entryPoint,
    exitPoint,
    rallyPoint,
    alpineSubtype,
    boundarySeedOffset,
    cityName: city.name,
    provinceCityId: city.id,
    tradeCities,
    seq,
    rand,
  };
}

export function createInitialGameState(
  scenarioId = 'tarraco',
  sandboxConfig?: SandboxConfig,
): GameState {
  const isSandbox = scenarioId === 'sandbox' || Boolean(sandboxConfig);
  const baseScenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
  const cfg: SandboxConfig | undefined = isSandbox
    ? sandboxConfig ?? {
        biome: 'mediterranean',
        seed: 7741,
        startingDenarii: 10000,
        threatLevel: 'peaceful',
        disasters: 'off',
        mapSize: SANDBOX_GRID_SIZE,
      }
    : undefined;

  const gridSize = isSandbox
    ? cfg?.mapSize ?? SANDBOX_GRID_SIZE
    : baseScenario.gridSize ?? GRID_SIZE;
  const scenario = cfg
    ? {
        ...baseScenario,
        id: 'sandbox',
        name:
          cfg.biome === 'northern'
            ? 'Alpine Sandbox'
            : cfg.biome === 'arid'
              ? 'Oasis Sandbox'
              : 'Endless Sandbox',
        biome: cfg.biome,
        difficulty: 'Endless' as const,
        gridSize,
        endless: true,
        seed: cfg.seed,
        startingDenarii: cfg.startingDenarii,
        raidIntervalSec:
          cfg.threatLevel === 'peaceful' ? 999999 : cfg.threatLevel === 'siege' ? 95 : 180,
      }
    : { ...baseScenario, gridSize, endless: false };

  let sb: SandboxGenResult | undefined;
  let rand: () => number;
  let tiles: TileData[] = [];
  let buildings: BuildingEntity[] = [];
  let seq = 1;
  let roadZ = Math.round(gridSize * 0.48);
  let entryPoint = { x: 0, z: roadZ };
  let exitPoint = { x: gridSize - 1, z: roadZ };
  let rallyPoint = { x: Math.round(gridSize * 0.5), z: Math.max(2, roadZ - 4) };

  if (isSandbox && cfg) {
    sb = generateSandboxMap(cfg, gridSize);
    tiles = sb.tiles;
    buildings = sb.buildings;
    entryPoint = sb.entryPoint;
    exitPoint = sb.exitPoint;
    rallyPoint = sb.rallyPoint;
    seq = sb.seq;
    rand = sb.rand;
  } else {
  rand = seededRandom(scenario.seed);
  tiles = [];

  // Smooth multi-frequency noise for natural Caesar 3 river valleys, golden farmland, forests & ridges
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const phaseC = rand() * Math.PI * 2;

  const scenId = scenario.id;
  const riverBaseX = Math.round(gridSize * 0.27);
  const coastBaseZ =
    scenId === 'massilia'
      ? Math.round(gridSize * 0.85)
      : scenId === 'londinium'
        ? Math.round(gridSize * 0.9)
        : Math.round(gridSize * 0.87);
  roadZ = scenId === 'massilia' ? Math.round(gridSize * 0.56) : Math.round(gridSize * 0.48);

  const riverCenterAt = (z: number) =>
    riverBaseX +
    Math.round(Math.sin(z * 0.11 + phaseB) * 3.6 + Math.cos(z * 0.05 + phaseC) * 1.8);

  // Province-specific river channels
  const massiliaWestStreamX = (z: number) =>
    Math.round(gridSize * 0.19) + Math.round(Math.sin(z * 0.12 + phaseA) * 2.4);
  const massiliaEastStreamX = (z: number) =>
    Math.round(gridSize * 0.81) + Math.round(Math.cos(z * 0.11 + phaseB) * 2.4);

  // Londinium: wide meandering Thames flowing diagonally across the province so the Imperial Highway bridges it centrally
  const thamesZAt = (x: number) =>
    Math.round(
      gridSize * (0.31 + (x / gridSize) * 0.34) +
        Math.sin(x * 0.12 + phaseB) * 3.2 +
        Math.cos(x * 0.06 + phaseA) * 1.7,
    );

  // Nova Alexandria: Nile splits at z ≈ 0.34*gridSize into twin delta channels framing a lush oasis island
  const nileDeltaChannels = (z: number): number[] => {
    const splitZ = gridSize * 0.32;
    const stemX = Math.round(gridSize * 0.38 + Math.sin(z * 0.09 + phaseA) * 2.2);
    if (z <= splitZ) return [stemX];
    const t = Math.min(1, (z - splitZ) / (gridSize * 0.52));
    const westX = Math.round(stemX - t * gridSize * 0.17 + Math.sin(z * 0.11 + phaseB) * 2.1);
    const eastX = Math.round(stemX + t * gridSize * 0.21 + Math.cos(z * 0.1 + phaseC) * 2.1);
    return [westX, eastX];
  };

  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      let terrain: TerrainType = 'grass';
      let elevation = 0.02;

      const rockNoise =
        Math.sin(x * 0.19 + phaseA) * Math.cos(z * 0.19 + phaseC) +
        0.5 * Math.sin((x + z) * 0.11 + phaseB);
      const forestNoise =
        Math.cos(x * 0.17 - phaseB) * Math.sin(z * 0.17 + phaseA) +
        0.4 * Math.cos((x - z) * 0.1 + phaseC);
      const fertileNoise =
        Math.sin(x * 0.12 + phaseC) * Math.cos(z * 0.12 - phaseA) +
        0.35 * Math.cos((x + z) * 0.08 + phaseB);

      // Province-specific coastline curve
      let coastCurve =
        coastBaseZ +
        Math.round(Math.sin(x * 0.13 + phaseA) * 2.6 + Math.cos(x * 0.06 + phaseB) * 1.5);
      if (scenId === 'massilia') {
        // Dramatic twin Mediterranean harbor coves flanking a central rocky promontory
        const nx = x / gridSize;
        const coveWest = Math.exp(-Math.pow((nx - 0.24) / 0.13, 2)) * 5.2;
        const coveEast = Math.exp(-Math.pow((nx - 0.76) / 0.13, 2)) * 4.8;
        const headland = Math.exp(-Math.pow((nx - 0.5) / 0.12, 2)) * 3.4;
        coastCurve = Math.round(
          coastBaseZ - coveWest - coveEast + headland + Math.sin(x * 0.16 + phaseA) * 1.4,
        );
      } else if (scenId === 'londinium') {
        coastCurve = Math.round(coastBaseZ + Math.sin(x * 0.1 + phaseA) * 1.8);
      }

      if (z >= coastCurve + 2) {
        terrain = 'water';
        elevation = -0.35;
      } else {
        const isCoastBand = z >= coastCurve && z <= coastCurve + 1;
        const mouthFlare = z >= coastCurve + 1 ? 0.75 : z === coastCurve ? 0.35 : 0;
        const mouthElev = z >= coastCurve + 1 ? -0.32 : z === coastCurve ? -0.28 : -0.24;

        if (scenId === 'massilia') {
          const wDist = Math.abs(x - massiliaWestStreamX(z));
          const eDist = Math.abs(x - massiliaEastStreamX(z));
          const streamDist = Math.min(wDist, eDist);
          const streamHW = (z > coastCurve - 6 ? 1.55 : 1.05) + mouthFlare;
          if (streamDist <= streamHW) {
            terrain = 'water';
            elevation = mouthElev;
          } else if (isCoastBand) {
            terrain = 'coast';
            elevation = 0.02;
          } else if (streamDist <= streamHW + 4.8 && z >= 3 && z < coastCurve - 1) {
            terrain = 'fertile';
            elevation = 0.03;
          } else {
            const n = rand();
            const onHeadland =
              z >= coastCurve - 5 &&
              z < coastCurve &&
              Math.abs(x - gridSize * 0.5) < gridSize * 0.11 &&
              rockNoise > -0.1;
            const inNorthRidge = z <= Math.round(gridSize * 0.11) && rockNoise > 0.14;
            if (onHeadland || inNorthRidge) {
              terrain = 'rock';
              elevation = rockNoise > 0.55 ? 0.34 : 0.18;
            } else if (forestNoise > 0.28 && n > 0.28) {
              terrain = 'forest';
              elevation = 0.03;
            }
          }
        } else if (scenId === 'londinium') {
          const tZ = thamesZAt(x);
          const tDist = Math.abs(z - tZ);
          const thamesHW = x > gridSize * 0.65 ? 2.25 : 1.75;
          if (tDist <= thamesHW) {
            terrain = 'water';
            elevation = isCoastBand ? mouthElev : -0.26;
          } else if (isCoastBand) {
            terrain = 'coast';
            elevation = 0.02;
          } else if (tDist <= thamesHW + 5.8 && z >= 3 && z < coastCurve - 1) {
            terrain = 'fertile';
            elevation = 0.03;
          } else {
            const n = rand();
            const inNorthHighlands = z <= Math.round(gridSize * 0.24) && rockNoise > 0.18;
            if (inNorthHighlands) {
              terrain = 'rock';
              elevation = rockNoise > 0.6 ? 0.36 : 0.18;
            } else if (
              z > tZ + thamesHW + 2 &&
              z < coastCurve - 3 &&
              fertileNoise > 0.14
            ) {
              terrain = 'fertile';
              elevation = 0.03;
            } else if (forestNoise > 0.14 && n > 0.22) {
              // Dense northern pine woods of Britannia
              terrain = 'forest';
              elevation = 0.03;
            }
          }
        } else if (scenId === 'alexandria_nova') {
          const channels = nileDeltaChannels(z);
          const minDist = Math.min(...channels.map((cx) => Math.abs(x - cx)));
          const deltaHW = (z > coastCurve - 7 ? 1.85 : 1.25) + mouthFlare;
          const onDeltaIsland =
            channels.length === 2 && x > channels[0] + deltaHW && x < channels[1] - deltaHW && z < coastCurve - 1;
          if (minDist <= deltaHW) {
            terrain = 'water';
            elevation = mouthElev;
          } else if (isCoastBand) {
            terrain = 'coast';
            elevation = 0.02;
          } else if ((minDist <= deltaHW + 5.2 || onDeltaIsland) && z >= 3 && z < coastCurve - 1) {
            terrain = 'fertile';
            elevation = 0.03;
          } else {
            const n = rand();
            const inOuterMesas =
              (x >= Math.round(gridSize * 0.82) || z <= Math.round(gridSize * 0.12)) && rockNoise > 0.14;
            if (inOuterMesas) {
              terrain = 'rock';
              elevation = rockNoise > 0.6 ? 0.36 : 0.18;
            } else if (forestNoise > 0.42 && n > 0.34) {
              // Sparse desert oasis palm groves
              terrain = 'forest';
              elevation = 0.03;
            }
          }
        } else {
          const riverCenter = riverCenterAt(z);
          const riverHalfWidth = (z > coastCurve - 7 ? 1.85 : 1.15) + mouthFlare;
          const lakeCx = Math.round(gridSize * 0.56);
          const lakeCz = Math.round(gridSize * 0.66);
          const lakeRx = Math.max(2.6, gridSize * 0.055);
          const lakeRz = Math.max(2.1, gridSize * 0.042);
          const lakeDist = Math.hypot((x - lakeCx) / lakeRx, (z - lakeCz) / lakeRz);
          const inInlandLake = lakeDist <= 1.0 + Math.sin(x * 0.7 + z * 0.5 + phaseC) * 0.14;
          const inRiver = Math.abs(x - riverCenter) <= riverHalfWidth;
          if (inRiver || (!isCoastBand && inInlandLake)) {
            terrain = 'water';
            elevation = inRiver ? mouthElev : -0.24;
          } else if (isCoastBand) {
            terrain = 'coast';
            elevation = 0.02;
          } else if (
            (Math.abs(x - riverCenter) <= riverHalfWidth + 6.2 && z >= 3 && z < coastCurve - 1) ||
            lakeDist <= 1.55
          ) {
            // Broad golden river-valley & lakeside farmland plains (plenty of room for 3x3 farms + river/lake pottery shops!)
            terrain = 'fertile';
            elevation = 0.03;
          } else {
            const n = rand();
            const inNorthRidge = z <= Math.round(gridSize * 0.13) && rockNoise > 0.16;
            const inEastRidge =
              x >= Math.round(gridSize * 0.84) && z <= Math.round(gridSize * 0.48) && rockNoise > 0.18;
            if (inNorthRidge || inEastRidge) {
              terrain = 'rock';
              elevation = rockNoise > 0.65 ? 0.34 : 0.16;
            } else if (
              x >= Math.round(gridSize * 0.38) &&
              x <= Math.round(gridSize * 0.72) &&
              z >= Math.round(gridSize * 0.54) &&
              z <= Math.round(gridSize * 0.79) &&
              fertileNoise > 0.16
            ) {
              // Southern inland golden farmland basin
              terrain = 'fertile';
              elevation = 0.03;
            } else if (forestNoise > 0.3 && n > 0.26) {
              terrain = 'forest';
              elevation = 0.03;
            }
          }
        }
      }

      tiles.push({
        x,
        z,
        terrain,
        elevation,
        buildingId: null,
        waterCoverage: 0,
        aqueductPowered: false,
        desirability: terrain === 'coast' ? 4 : terrain === 'fertile' ? 3 : terrain === 'forest' ? 3 : 0,
        religionCoverage: false,
        bathCoverage: false,
        barberCoverage: false,
        healthCoverage: false,
        hospitalCoverage: false,
        schoolCoverage: false,
        educationCoverage: false,
        entertainmentCoverage: false,
        marketCoverage: false,
        plagueInfected: false,
      });
    }
  }

  // Carve authentic interior rock/mountain barriers (creating chokepoints & Iron Mine sites!)
  const interiorRidges: { x0: number; z0: number; x1: number; z1: number; width: number }[] =
    scenId === 'massilia'
      ? [
          {
            x0: Math.round(gridSize * 0.27),
            z0: Math.round(gridSize * 0.15),
            x1: Math.round(gridSize * 0.34),
            z1: Math.round(gridSize * 0.32),
            width: 2.1,
          },
          {
            x0: Math.round(gridSize * 0.67),
            z0: Math.round(gridSize * 0.15),
            x1: Math.round(gridSize * 0.73),
            z1: Math.round(gridSize * 0.34),
            width: 2.1,
          },
        ]
      : scenId === 'londinium'
        ? [
            {
              x0: Math.round(gridSize * 0.32),
              z0: Math.round(gridSize * 0.14),
              x1: Math.round(gridSize * 0.46),
              z1: Math.round(gridSize * 0.25),
              width: 2.4,
            },
            {
              x0: Math.round(gridSize * 0.78),
              z0: Math.round(gridSize * 0.42),
              x1: Math.round(gridSize * 0.88),
              z1: Math.round(gridSize * 0.56),
              width: 2.1,
            },
          ]
        : [
            {
              x0: Math.round(gridSize * 0.44),
              z0: Math.round(gridSize * 0.16),
              x1: Math.round(gridSize * 0.54),
              z1: Math.round(gridSize * 0.34),
              width: 2.3,
            },
            {
              x0: Math.round(gridSize * 0.48),
              z0: Math.round(gridSize * 0.64),
              x1: Math.round(gridSize * 0.61),
              z1: Math.round(gridSize * 0.74),
              width: 2.1,
            },
            {
              x0: Math.round(gridSize * 0.1),
              z0: Math.round(gridSize * 0.62),
              x1: Math.round(gridSize * 0.19),
              z1: Math.round(gridSize * 0.75),
              width: 2.0,
            },
          ];

  for (const ridge of interiorRidges) {
    const steps = 22;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const rx = ridge.x0 + (ridge.x1 - ridge.x0) * f + Math.sin(f * Math.PI * 2 + phaseA) * 1.4;
      const rz = ridge.z0 + (ridge.z1 - ridge.z0) * f + Math.cos(f * Math.PI * 1.5 + phaseB) * 1.1;
      const rad = Math.ceil(ridge.width + 1);
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const tx = Math.round(rx + dx);
          const tz = Math.round(rz + dz);
          if (!inBounds(tx, tz, gridSize)) continue;
          if (Math.abs(tz - roadZ) <= 4) continue; // never block the Imperial Highway
          const t = tiles[tileIndex(tx, tz, gridSize)];
          if (t.terrain === 'water' || t.terrain === 'coast') continue;
          if (scenId !== 'londinium' && scenId !== 'massilia' && Math.abs(tx - riverCenterAt(tz)) <= 4) continue;
          const dist = Math.hypot(tx - rx, tz - rz);
          if (dist <= ridge.width) {
            t.terrain = 'rock';
            t.elevation = dist <= ridge.width * 0.55 ? 0.42 : 0.22;
            t.desirability = 1;
          }
        }
      }
    }
  }

  // Carve province-distinct Elevated Hill Plateaus enclosed by rock cliffs with ONE natural stone staircase!
  if (scenId === 'massilia') {
    // Monumental Central Acropolis Plateau overlooking the harbor & valley
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.5),
      Math.round(gridSize * 0.27),
      Math.max(8, Math.round(gridSize * 0.145)),
      Math.max(6, Math.round(gridSize * 0.105)),
      1.85,
      's',
      phaseA,
    );
    // Southwestern coastal vineyard terrace
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.36),
      Math.round(gridSize * 0.71),
      Math.max(5.5, Math.round(gridSize * 0.088)),
      Math.max(4.5, Math.round(gridSize * 0.07)),
      1.45,
      'e',
      phaseB + 0.9,
    );
  } else if (scenId === 'londinium') {
    // Northern Legate Hill-Fort overlooking the Thames crossing
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.68),
      Math.round(gridSize * 0.22),
      Math.max(7, Math.round(gridSize * 0.12)),
      Math.max(5.5, Math.round(gridSize * 0.09)),
      1.8,
      's',
      phaseA + 0.5,
    );
    // Southwestern watch-ridge south of the Thames
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.2),
      Math.round(gridSize * 0.69),
      Math.max(5.5, Math.round(gridSize * 0.092)),
      Math.max(4.5, Math.round(gridSize * 0.075)),
      1.55,
      'e',
      phaseC + 1.1,
    );
  } else if (scenId === 'alexandria_nova') {
    // Eastern sandstone citadel mesas overlooking the twin-channel Nile Oasis Delta
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.77),
      Math.round(gridSize * 0.25),
      Math.max(7, Math.round(gridSize * 0.115)),
      Math.max(5.5, Math.round(gridSize * 0.088)),
      1.8,
      's',
      phaseA,
    );
    carveHillPlateau(
      tiles,
      gridSize,
      Math.round(gridSize * 0.78),
      Math.round(gridSize * 0.7),
      Math.max(6, Math.round(gridSize * 0.095)),
      Math.max(4.8, Math.round(gridSize * 0.075)),
      1.6,
      'w',
      phaseB + 1.4,
    );
  } else {
    const plateau1Cx = Math.round(gridSize * 0.67);
    const plateau1Cz = Math.round(gridSize * 0.24);
    carveHillPlateau(
      tiles,
      gridSize,
      plateau1Cx,
      plateau1Cz,
      Math.max(6, Math.round(gridSize * 0.115)),
      Math.max(5, Math.round(gridSize * 0.088)),
      1.75,
      's',
      phaseA,
    );

    const plateau2Cx = Math.round(gridSize * 0.78);
    const plateau2Cz = Math.round(gridSize * 0.68);
    carveHillPlateau(
      tiles,
      gridSize,
      plateau2Cx,
      plateau2Cz,
      Math.max(5.5, Math.round(gridSize * 0.095)),
      Math.max(4.5, Math.round(gridSize * 0.075)),
      1.55,
      'w',
      phaseB + 1.2,
    );
  }

  seq = 1;
  buildings = [];

  const placeFeature = (type: BuildingType, x: number, z: number, rotation = 0) => {
    if (!inBounds(x, z, gridSize)) return null;
    const tile = tiles[tileIndex(x, z, gridSize)];
    if (tile.buildingId) return null;
    if (type === 'bridge') {
      tile.terrain = 'water';
      tile.elevation = -0.24;
    } else if (tile.terrain === 'rock' || tile.terrain === 'forest' || tile.terrain === 'cliff') {
      tile.terrain = 'grass';
      tile.elevation = 0.02;
      tile.rampDir = undefined;
    }
    const id = `b_${seq++}`;
    const maxHp = BUILDINGS[type].maxHp ?? 100;
    const entity: BuildingEntity = {
      id,
      type,
      x,
      z,
      size: BUILDINGS[type].footprint ?? 1,
      rotation,
      hp: maxHp,
      maxHp,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      onFire: false,
      workers: 0,
      roadConnected: true,
      hasLaborAccess: false,
      houseTier: 0,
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
      walkerCooldown: 2,
    };
    tile.buildingId = id;
    buildings.push(entity);
    return entity;
  };

  // Authentic Caesar 3 Empty-Map Start:
  // ONLY the Imperial Highway running from the province entry edge to the exit edge (with river bridge).
  entryPoint = { x: 0, z: roadZ };
  exitPoint = { x: gridSize - 1, z: roadZ };

  for (let x = 0; x < gridSize; x++) {
    const t = tiles[tileIndex(x, roadZ, gridSize)];
    if (t.terrain === 'water') {
      placeFeature('bridge', x, roadZ, 1);
    } else {
      placeFeature('road', x, roadZ, 0);
    }
    // Clear an inviting flat grassy shoulder beside the central section of the Imperial Highway
    if (x >= Math.round(gridSize * 0.36) && x <= Math.round(gridSize * 0.66)) {
      for (let dz = -4; dz <= 4; dz++) {
        if (dz === 0) continue;
        const nz = roadZ + dz;
        if (inBounds(x, nz, gridSize)) {
          const nt = tiles[tileIndex(x, nz, gridSize)];
          if (nt.terrain === 'rock' || nt.terrain === 'forest' || nt.terrain === 'cliff') {
            nt.terrain = 'grass';
            nt.elevation = 0.02;
            nt.rampDir = undefined;
          }
        }
      }
    }
  }

  // Optional distant indigenous settlement on Northern/Arid campaign provinces (far from center)
  if (!isSandbox && scenario.biome !== 'mediterranean') {
    const baseNx = Math.round(gridSize * 0.1);
    const baseNz = Math.round(gridSize * 0.22);
    for (const [dx, dz] of [
      [0, 0],
      [1, 0],
      [0, 1],
    ] as [number, number][]) {
      const nx = baseNx + dx;
      const nz = baseNz + dz;
      if (inBounds(nx, nz, gridSize)) {
        const nt = tiles[tileIndex(nx, nz, gridSize)];
        if (nt.terrain !== 'water' && !nt.buildingId) {
          nt.terrain = 'grass';
          nt.elevation = 0.02;
          nt.rampDir = undefined;
          placeFeature('native_hut', nx, nz);
        }
      }
    }
  }

  rallyPoint = { x: Math.round(gridSize * 0.5), z: Math.max(2, roadZ - 4) };
  }

  // Spawn roaming province wildlife herds across open meadows & woodland edges (classic Caesar 3!)
  const animals: WildAnimalEntity[] = [];
  const biomeKinds: AnimalKind[] =
    scenario.biome === 'northern'
      ? ['deer', 'wolf', 'sheep', 'deer', 'wolf']
      : scenario.biome === 'arid'
        ? ['gazelle', 'sheep', 'gazelle', 'boar', 'gazelle']
        : ['sheep', 'deer', 'boar', 'sheep', 'deer'];

  const herdCount = Math.min(7, Math.max(5, Math.floor(gridSize / 12)));
  for (let h = 0; h < herdCount; h++) {
    const kind = biomeKinds[h % biomeKinds.length];
    let anchorX = -1;
    let anchorZ = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const cx = Math.floor(4 + rand() * (gridSize - 8));
      const cz = Math.floor(4 + rand() * (gridSize - 12));
      const t = tiles[tileIndex(cx, cz, gridSize)];
      if (
        !t.buildingId &&
        (t.terrain === 'grass' || t.terrain === 'fertile' || t.terrain === 'forest' || t.terrain === 'maquis') &&
        t.elevation < 0.5
      ) {
        anchorX = cx;
        anchorZ = cz;
        break;
      }
    }
    if (anchorX === -1) continue;
    const herdSize = kind === 'sheep' || kind === 'gazelle' ? 4 : 3;
    for (let m = 0; m < herdSize; m++) {
      const ax = Math.max(2, Math.min(gridSize - 3, anchorX + (rand() - 0.5) * 4));
      const az = Math.max(2, Math.min(gridSize - 4, anchorZ + (rand() - 0.5) * 4));
      const t = tiles[tileIndex(Math.floor(ax), Math.floor(az), gridSize)];
      if (
        t.terrain === 'water' ||
        t.terrain === 'cliff' ||
        t.terrain === 'rock' ||
        t.terrain === 'glacier' ||
        t.terrain === 'dune' ||
        t.buildingId
      ) {
        continue;
      }
      animals.push({
        id: `ani_${seq++}`,
        kind,
        x: ax,
        z: az,
        targetX: ax,
        targetZ: az,
        facing: rand() * Math.PI * 2,
        state: m % 2 === 0 ? 'graze' : 'walk',
        timer: 1 + rand() * 4,
        speed: kind === 'wolf' || kind === 'gazelle' ? 1.15 : kind === 'deer' ? 0.95 : 0.62,
      });
    }
  }

  const stockpile = {} as Record<ResourceId, number>;
  const marketPrices = {} as Record<ResourceId, number>;
  const tradePolicies = {} as Record<ResourceId, TradePolicy>;

  for (const r of RESOURCE_LIST) {
    stockpile[r] = 0;
    marketPrices[r] = RESOURCES[r].basePrice;
    tradePolicies[r] = { mode: 'hold', threshold: 20 };
  }

  const gods = {} as Record<GodId, GodStatus>;
  (Object.keys(GOD_TEMPLATES) as GodId[]).forEach((id) => {
    gods[id] = {
      id,
      name: GOD_TEMPLATES[id].name,
      domain: GOD_TEMPLATES[id].domain,
      blessingText: GOD_TEMPLATES[id].blessingText,
      wrathText: GOD_TEMPLATES[id].wrathText,
      mood: 62,
      temples: 0,
      festivalCooldown: 0,
    };
  });

  const state: GameState = {
    screen: 'title',
    scenarioId: scenario.id,
    endless: scenario.endless,
    biome: scenario.biome,
    gridSize,
    entryPoint,
    exitPoint,
    tiles,
    buildings,
    walkers: [],
    animals,
    maritime: [],
    combatProjectiles: [],
    denarii: scenario.startingDenarii,
    personalDenarii: 200,
    governorSalary: 30,
    activeEdicts: [],
    diseaseRisk: 4,
    cityCrimeRate: 0,
    bailoutUsed: false,
    caesarInvasionTriggered: false,
    activeShock: null,
    activeDilemma: null,
    activeDisaster: null,
    earthquakeShake: 0,
    weather: 'clear',
    weatherTimer: 30,
    nativeHarmony: 60,
    sandboxConfig: cfg,
    alpineSubtype: sb?.alpineSubtype,
    provinceCityId: sb?.provinceCityId,
    provinceName: sb?.cityName,
    boundarySeedOffset: sb?.boundarySeedOffset,
    triumphalArchesEarned: 0,
    demographics: {
      youthPct: 24,
      workerPct: 62,
      elderPct: 14,
      youthCount: 0,
      workerCount: 0,
      elderCount: 0,
      patricianCount: 0,
    },
    onboardingDismissed: true,
    year: 112,
    month: 4,
    dayProgress: 0,
    season: 'Spring',
    simTime: 0,
    speed: 1,
    taxRate: 7,
    wageRate: 28,
    stockpile,
    marketPrices,
    tradePolicies,
    tradeCities: sb ? sb.tradeCities : createInitialTradeCities(scenario.id),
    cohorts: [],
    campaigns: createInitialCampaigns(),
    rallyPoint,
    raidTimer: scenario.raidIntervalSec,
    raidWarningActive: false,
    raidWaveNumber: 0,
    emperorRequests: isSandbox
      ? []
      : [
          {
            id: `req_${seq++}`,
            title: 'Imperial Grain Levy',
            resource: 'wheat',
            amount: 16,
            daysRemaining: 360,
            rewardFavor: 12,
            penaltyFavor: 8,
            fulfilled: false,
          },
        ],
    gods,
    sectorPriority: {
      civic: 5,
      services: 5,
      logistics: 4,
      agriculture: 4,
      industry: 3,
      culture: 3,
      military: 4,
    },
    ledger: {
      taxIncome: 0,
      exportIncome: 0,
      tributeIncome: 0,
      wageExpense: 0,
      upkeepExpense: 0,
      importExpense: 0,
      netBalance: 0,
      history: [scenario.startingDenarii],
    },
    ratings: {
      population: 0,
      prosperity: 0,
      culture: 0,
      peace: 50,
      favor: 50,
    },
    totalPopulation: 0,
    totalWorkforce: 0,
    totalJobsRequired: 0,
    unemploymentRate: 0,
    chronicle: [
      {
        id: `ev_${seq++}`,
        dateLabel: 'Apr 112 AD',
        category: 'imperial',
        message: `Charter granted for ${sb ? sb.cityName : scenario.name}. Zone housing lots along the Imperial Road to draw settlers.`,
      },
    ],
    nextEntitySeq: seq,
    monthsInDebt: 0,
  };

  return state;
}
