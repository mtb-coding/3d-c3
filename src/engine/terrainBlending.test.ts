import test from 'node:test';
import assert from 'node:assert/strict';
import type { TileData } from '../game/types';
import {
  WATER_BED_ELEVATION,
  paintBlendedTerrainPixels,
  paintBlendedTerrainRegion,
  prepareTerrainGridBuffers,
  sampleBlendedElevation,
  updateTerrainGridBufferTile,
} from './terrainBlending';

function makeTestGrid(gridSize: number): Pick<TileData, 'terrain' | 'elevation' | 'buildingId'>[] {
  const tiles: Pick<TileData, 'terrain' | 'elevation' | 'buildingId'>[] = [];
  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      let terrain: TileData['terrain'] = 'grass';
      let elevation = 0.05;
      if (z >= gridSize - 2) {
        terrain = 'water';
        elevation = -0.35;
      } else if (x < gridSize / 2 && z < gridSize / 2) {
        terrain = 'fertile';
        elevation = 0.04;
      } else if (x === Math.floor(gridSize * 0.75) && z === Math.floor(gridSize * 0.25)) {
        terrain = 'forest';
        elevation = 0.06;
      }
      tiles.push({
        terrain,
        elevation,
        buildingId: null,
      });
    }
  }
  return tiles;
}

test('sampleBlendedElevation stays dry on land and slopes smoothly into riverbed', () => {
  const gs = 12;
  const tiles = makeTestGrid(gs);
  const buffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');

  // Inland dry tile center
  const dryElev = sampleBlendedElevation(buffers, 3.5, 3.5);
  assert.ok(dryElev >= 0.03 && dryElev <= 0.07, `Expected dry land elevation, got ${dryElev}`);

  // Deep water row near south edge
  const waterElev = sampleBlendedElevation(buffers, 6.0, 11.5);
  assert.equal(waterElev, WATER_BED_ELEVATION);

  // Mid-shore transition should lie strictly between dry land and riverbed
  const shoreElev = sampleBlendedElevation(buffers, 6.0, 9.95);
  assert.ok(
    shoreElev > WATER_BED_ELEVATION && shoreElev < dryElev,
    `Expected sloped bank between ${WATER_BED_ELEVATION} and ${dryElev}, got ${shoreElev}`,
  );
});

test('paintBlendedTerrainPixels blends fertile-to-grass seams smoothly without hard step discontinuity', () => {
  const gs = 12;
  const tiles = makeTestGrid(gs);
  const buffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');
  const texSize = 120; // 10 px per tile
  const pixels = new Uint8ClampedArray(texSize * texSize * 4);
  paintBlendedTerrainPixels(buffers, 'mediterranean', texSize, pixels);

  // Measure max adjacent pixel RGB jump across the fertile/grass border at x=6 (px=55..65, py=30)
  const py = 30;
  let maxStepDelta = 0;
  for (let px = 55; px < 65; px++) {
    const i1 = (py * texSize + px) * 4;
    const i2 = (py * texSize + px + 1) * 4;
    const d =
      Math.abs(pixels[i2] - pixels[i1]) +
      Math.abs(pixels[i2 + 1] - pixels[i1 + 1]) +
      Math.abs(pixels[i2 + 2] - pixels[i1 + 2]);
    if (d > maxStepDelta) maxStepDelta = d;
  }
  assert.ok(maxStepDelta < 28, `Expected smooth feathered transition across biome seam, max step was ${maxStepDelta}`);

  // Verify north-to-south orientation: py=115 (south) is water teal, py=20 (north-west) is fertile green
  const southIdx = (115 * texSize + 60) * 4;
  assert.ok(
    pixels[southIdx + 2] > pixels[southIdx],
    `Expected south water pixel to be blue-dominant, got RGB(${pixels[southIdx]},${pixels[southIdx + 1]},${pixels[southIdx + 2]})`,
  );
  const northIdx = (20 * texSize + 20) * 4;
  assert.ok(
    pixels[northIdx + 1] > pixels[northIdx + 2] + 25,
    `Expected north fertile pixel to be green-dominant, got RGB(${pixels[northIdx]},${pixels[northIdx + 1]},${pixels[northIdx + 2]})`,
  );
});

test('cleared forest tile under a building blends as natural grass', () => {
  const gs = 12;
  const tiles = makeTestGrid(gs);
  const forestIdx = Math.floor(gs * 0.25) * gs + Math.floor(gs * 0.75);
  tiles[forestIdx].buildingId = 'b_house_1';
  const buffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');
  assert.equal(buffers.forest[forestIdx], 0);
});

test('updateTerrainGridBufferTile + paintBlendedTerrainRegion matches full repaint byte-for-byte', () => {
  const gs = 12;
  const texSize = 120;
  const tiles = makeTestGrid(gs);
  const incBuffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');
  const incPixels = new Uint8ClampedArray(texSize * texSize * 4);
  paintBlendedTerrainPixels(incBuffers, 'mediterranean', texSize, incPixels);

  // Clear one forest tile
  const fx = Math.floor(gs * 0.75);
  const fz = Math.floor(gs * 0.25);
  const forestIdx = fz * gs + fx;
  tiles[forestIdx].buildingId = 'b_wall_1';
  tiles[forestIdx].terrain = 'grass';
  tiles[forestIdx].elevation = 0.02;

  updateTerrainGridBufferTile(incBuffers, tiles[forestIdx], forestIdx, 'mediterranean');
  const minPx = Math.max(0, Math.floor(((fx - 2.2) / gs) * texSize));
  const maxPx = Math.min(texSize - 1, Math.ceil(((fx + 1 + 2.2) / gs) * texSize));
  const minPy = Math.max(0, Math.floor(((fz - 2.2) / gs) * texSize));
  const maxPy = Math.min(texSize - 1, Math.ceil(((fz + 1 + 2.2) / gs) * texSize));
  paintBlendedTerrainRegion(incBuffers, 'mediterranean', texSize, incPixels, minPx, minPy, maxPx, maxPy);

  const fullBuffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');
  const fullPixels = new Uint8ClampedArray(texSize * texSize * 4);
  paintBlendedTerrainPixels(fullBuffers, 'mediterranean', texSize, fullPixels);

  assert.deepEqual(incPixels, fullPixels, 'Regional repaint with +-2.2 tile margin must match full repaint byte-for-byte');
});

test('pavedPad flattens cliff-adjacent and water-adjacent road tiles reversibly without mutating tile elevation', () => {
  const gs = 12;
  const tiles = makeTestGrid(gs);
  // Put a cliff wall at (5, 4) with elevation 1.15 directly North of flat road tile (5, 5)
  tiles[4 * gs + 5] = { terrain: 'cliff', elevation: 1.15, buildingId: null };
  tiles[5 * gs + 5] = { terrain: 'grass', elevation: 0.02, buildingId: null };
  // Also test riverfront tile (5, 9) directly North of water row z=10
  tiles[9 * gs + 5] = { terrain: 'grass', elevation: 0.02, buildingId: null };

  const buffers = prepareTerrainGridBuffers(tiles, gs, 'mediterranean');

  // Record natural un-cut elevations before placing roads
  const naturalNearCliff = sampleBlendedElevation(buffers, 5.5, 5.15);
  const naturalNearWater = sampleBlendedElevation(buffers, 5.5, 9.85);
  assert.ok(naturalNearCliff > 0.25, `Natural slope near cliff should spill onto tile (5,5), got ${naturalNearCliff}`);

  // Place paved roads at (5,5) and (5,9) via reversible pavedPad flag
  tiles[5 * gs + 5].buildingId = 'b_road_cliff';
  tiles[9 * gs + 5].buildingId = 'b_road_river';
  updateTerrainGridBufferTile(buffers, tiles[5 * gs + 5], 5 * gs + 5, 'mediterranean', 'temperate', true);
  updateTerrainGridBufferTile(buffers, tiles[9 * gs + 5], 9 * gs + 5, 'mediterranean', 'temperate', true);

  // Entire road interior stays level right up to the cliff seam and waterfront edge
  const cutCliffNearEdge = sampleBlendedElevation(buffers, 5.5, 5.05);
  const cutCliffCenter = sampleBlendedElevation(buffers, 5.5, 5.5);
  const cutRiverEdge = sampleBlendedElevation(buffers, 5.5, 9.92);
  const cutRiverWater = sampleBlendedElevation(buffers, 5.5, 10.12);
  assert.ok(Math.abs(cutCliffNearEdge - 0.006) < 0.005, `Road near cliff should stay flat, got ${cutCliffNearEdge}`);
  assert.ok(Math.abs(cutCliffCenter - 0.006) < 0.005, `Road center should stay flat, got ${cutCliffCenter}`);
  assert.ok(Math.abs(cutRiverEdge - 0.006) < 0.005, `Riverside road should stay flat, got ${cutRiverEdge}`);
  assert.equal(cutRiverWater, WATER_BED_ELEVATION, 'Water immediately outside quay should drop cleanly to riverbed');

  // Demolish roads -> pavedPad cleared -> exact original natural slopes restored!
  tiles[5 * gs + 5].buildingId = null;
  tiles[9 * gs + 5].buildingId = null;
  updateTerrainGridBufferTile(buffers, tiles[5 * gs + 5], 5 * gs + 5, 'mediterranean', 'temperate', false);
  updateTerrainGridBufferTile(buffers, tiles[9 * gs + 5], 9 * gs + 5, 'mediterranean', 'temperate', false);

  assert.equal(sampleBlendedElevation(buffers, 5.5, 5.15), naturalNearCliff);
  assert.equal(sampleBlendedElevation(buffers, 5.5, 9.85), naturalNearWater);
});

