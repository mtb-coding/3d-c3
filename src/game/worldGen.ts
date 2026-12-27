import {
  BUILDINGS,
  createInitialCampaigns,
  createInitialTradeCities,
  GOD_TEMPLATES,
  GRID_SIZE,
  RESOURCE_LIST,
  RESOURCES,
  SANDBOX_GRID_SIZE,
  SCENARIOS,
} from './catalog';
import type {
  AnimalKind,
  BuildingEntity,
  BuildingType,
  GameState,
  GodId,
  GodStatus,
  ResourceId,
  SandboxConfig,
  TerrainType,
  TileData,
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

  const rand = seededRandom(scenario.seed);
  const tiles: TileData[] = [];

  // Smooth multi-frequency noise for natural Caesar 3 river valleys, golden farmland, forests & ridges
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const phaseC = rand() * Math.PI * 2;

  const scenId = isSandbox ? 'sandbox' : scenario.id;
  const riverBaseX = Math.round(gridSize * 0.27);
  const coastBaseZ =
    scenId === 'massilia'
      ? Math.round(gridSize * 0.85)
      : scenId === 'londinium'
        ? Math.round(gridSize * 0.9)
        : Math.round(gridSize * 0.87);
  const roadZ = scenId === 'massilia' ? Math.round(gridSize * 0.56) : Math.round(gridSize * 0.48);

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

  let seq = 1;
  const buildings: BuildingEntity[] = [];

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
  const entryPoint = { x: 0, z: roadZ };
  const exitPoint = { x: gridSize - 1, z: roadZ };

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
        (t.terrain === 'grass' || t.terrain === 'fertile' || t.terrain === 'forest') &&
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
      if (t.terrain === 'water' || t.terrain === 'cliff' || t.terrain === 'rock' || t.buildingId) continue;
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
    tradeCities: createInitialTradeCities(scenario.id),
    cohorts: [],
    campaigns: createInitialCampaigns(),
    rallyPoint: { x: Math.round(gridSize * 0.5), z: Math.max(2, roadZ - 4) },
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
        message: `Charter granted for ${scenario.name}. Zone housing lots along the Imperial Road to draw settlers.`,
      },
    ],
    nextEntitySeq: seq,
    monthsInDebt: 0,
  };

  return state;
}
