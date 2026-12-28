import assert from 'node:assert/strict';
import test from 'node:test';
import { TILE_SIZE } from '../game/catalog';
import { createInitialGameState } from '../game/worldGen';
import { prepareTerrainGridBuffers, sampleBlendedElevation } from './terrainBlending';
import {
  mapUnifiedAxisCoord,
  sampleUnifiedWorldElevation,
  type BoundaryTerrainConfig,
} from './worldBoundary';

test('mapUnifiedAxisCoord maps inner playable band linearly and stretches borders smoothly', () => {
  const halfWorld = 64;
  const borderSpan = 72;
  const br = 0.2;

  assert.equal(mapUnifiedAxisCoord(0, halfWorld, borderSpan, br), -halfWorld - borderSpan);
  assert.equal(mapUnifiedAxisCoord(br, halfWorld, borderSpan, br), -halfWorld);
  assert.equal(mapUnifiedAxisCoord(0.5, halfWorld, borderSpan, br), 0);
  assert.equal(mapUnifiedAxisCoord(1 - br, halfWorld, borderSpan, br), halfWorld);
  assert.equal(mapUnifiedAxisCoord(1, halfWorld, borderSpan, br), halfWorld + borderSpan);

  // Strictly monotonic across [0, 1]
  let prev = -Infinity;
  for (let i = 0; i <= 100; i++) {
    const v = mapUnifiedAxisCoord(i / 100, halfWorld, borderSpan, br);
    assert.ok(v > prev, `Expected strictly increasing coord at step ${i}`);
    prev = v;
  }
});

test('sampleUnifiedWorldElevation is continuous across all 4 playable edges and rises into mountains beyond', () => {
  const state = createInitialGameState('tarraco');
  const buffers = prepareTerrainGridBuffers(state.tiles, state.gridSize, state.biome ?? 'mediterranean');
  const halfWorld = (state.gridSize * TILE_SIZE) / 2;
  const cfg: BoundaryTerrainConfig = {
    gridSize: state.gridSize,
    borderSpan: 76,
    entryZ: state.entryPoint?.z,
    exitZ: state.exitPoint?.z,
    seedOffset: 17,
  };

  // Sample right inside vs right outside all 4 borders (0.02 world units apart): zero cliff step!
  for (let i = 4; i < state.gridSize - 4; i += 6) {
    const coord = (i + 0.5) * TILE_SIZE - halfWorld;
    // West border
    const inW = sampleUnifiedWorldElevation(buffers, -halfWorld + 0.01, coord, cfg);
    const outW = sampleUnifiedWorldElevation(buffers, -halfWorld - 0.01, coord, cfg);
    assert.ok(Math.abs(inW - outW) < 0.08, `West edge discontinuity at z=${coord}: ${inW} vs ${outW}`);

    // East border
    const inE = sampleUnifiedWorldElevation(buffers, halfWorld - 0.01, coord, cfg);
    const outE = sampleUnifiedWorldElevation(buffers, halfWorld + 0.01, coord, cfg);
    assert.ok(Math.abs(inE - outE) < 0.08, `East edge discontinuity at z=${coord}: ${inE} vs ${outE}`);

    // North border
    const inN = sampleUnifiedWorldElevation(buffers, coord, -halfWorld + 0.01, cfg);
    const outN = sampleUnifiedWorldElevation(buffers, coord, -halfWorld - 0.01, cfg);
    assert.ok(Math.abs(inN - outN) < 0.08, `North edge discontinuity at x=${coord}: ${inN} vs ${outN}`);

    // South border
    const inS = sampleUnifiedWorldElevation(buffers, coord, halfWorld - 0.01, cfg);
    const outS = sampleUnifiedWorldElevation(buffers, coord, halfWorld + 0.01, cfg);
    assert.ok(Math.abs(inS - outS) < 0.08, `South edge discontinuity at x=${coord}: ${inS} vs ${outS}`);
  }

  // Far northern mountains rise prominently above valley floor
  let maxNorthPeak = -Infinity;
  for (let wx = -halfWorld; wx <= halfWorld; wx += 4) {
    const h = sampleUnifiedWorldElevation(buffers, wx, -halfWorld - 62, cfg);
    if (h > maxNorthPeak) maxNorthPeak = h;
  }
  assert.ok(maxNorthPeak > 8.5, `Expected sculpted northern mountain peaks > 8.5, got ${maxNorthPeak}`);

  // Far southern horizon submerges cleanly into the Mediterranean Sea
  const farSouthSea = sampleUnifiedWorldElevation(buffers, 0, halfWorld + 40, cfg);
  assert.ok(farSouthSea < -0.4, `Expected southern sea bed < -0.4, got ${farSouthSea}`);

  // Inside playable map matches sampleBlendedElevation identically
  const innerSample = sampleUnifiedWorldElevation(buffers, 12.5, -6.2, cfg);
  const directSample = sampleBlendedElevation(
    buffers,
    (12.5 + halfWorld) / TILE_SIZE,
    (-6.2 + halfWorld) / TILE_SIZE,
  );
  assert.equal(innerSample, directSample);
});

test('sampleUnifiedWorldElevation raises southern mountains seamlessly when hasSouthSea is false', () => {
  const state = createInitialGameState('sandbox', {
    biome: 'arid',
    seed: 123,
    startingDenarii: 4000,
    threatLevel: 'peaceful',
    disasters: 'off',
    mapSize: 64,
  });
  const buffers = prepareTerrainGridBuffers(state.tiles, state.gridSize, state.biome ?? 'arid');
  const halfWorld = (state.gridSize * TILE_SIZE) / 2;
  const landlockedCfg: BoundaryTerrainConfig = {
    gridSize: state.gridSize,
    borderSpan: 76,
    entryZ: state.entryPoint?.z,
    exitZ: state.exitPoint?.z,
    seedOffset: 412,
    hasSouthSea: false,
  };

  for (let i = 4; i < state.gridSize - 4; i += 6) {
    const coord = (i + 0.5) * TILE_SIZE - halfWorld;
    const inS = sampleUnifiedWorldElevation(buffers, coord, halfWorld - 0.01, landlockedCfg);
    const outS = sampleUnifiedWorldElevation(buffers, coord, halfWorld + 0.01, landlockedCfg);
    assert.ok(Math.abs(inS - outS) < 0.08, `Landlocked south discontinuity at x=${coord}: ${inS} vs ${outS}`);
  }

  let maxSouthPeak = -Infinity;
  for (let wx = -halfWorld; wx <= halfWorld; wx += 4) {
    const h = sampleUnifiedWorldElevation(buffers, wx, halfWorld + 62, landlockedCfg);
    if (h > maxSouthPeak) maxSouthPeak = h;
  }
  assert.ok(maxSouthPeak > 4.0, `Expected southern landlocked mountain peaks > 4.0, got ${maxSouthPeak}`);
});
