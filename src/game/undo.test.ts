import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, tileIndex } from './worldGen';
import { demolishTile, placeBuilding } from './simulation';
import { applyUndoSnapshot, captureUndoSnapshot, finalizeUndoSnapshot } from './undo';
import type { GameState } from './types';

function clearGrass(state: GameState, x0: number, z0: number, w: number, h: number) {
  for (let z = z0; z < z0 + h; z++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = state.tiles[tileIndex(x, z, state.gridSize)];
      t.buildingId = null;
      t.terrain = 'grass';
      t.elevation = 0;
      t.hasAqueduct = false;
      t.rampDir = undefined;
    }
  }
  state.buildings = state.buildings.filter(
    (b) => b.x < x0 || b.x >= x0 + w || b.z < z0 || b.z >= z0 + h,
  );
}

describe('Delta undo snapshots', () => {
  it('reverts 2x2 merged garden and plaza back to 1x1 entities and restores all 4 tiles', () => {
    const state = createInitialGameState('tarraco');
    state.denarii = 20000;
    clearGrass(state, 16, 16, 10, 10);

    // Seed 3 gardens first
    placeBuilding(state, 'garden', 17, 17);
    placeBuilding(state, 'garden', 18, 17);
    placeBuilding(state, 'garden', 17, 18);
    const snapG = captureUndoSnapshot(state, '4th Garden');
    placeBuilding(state, 'garden', 18, 18);
    finalizeUndoSnapshot(snapG, state);

    const mergedG = state.buildings.find((b) => b.type === 'garden' && b.x === 17 && b.z === 17);
    assert.equal(mergedG?.size, 2);

    applyUndoSnapshot(state, snapG);
    const revertedG = state.buildings.find((b) => b.type === 'garden' && b.x === 17 && b.z === 17);
    assert.equal(revertedG?.size ?? 1, 1, 'Top-left garden size must revert to 1');
    assert.equal(revertedG?.sizeX, 2, 'Top-left garden must revert back to its 2x1 merged footprint');
    assert.equal(revertedG?.sizeZ, 1);
    assert.equal(state.buildings.filter((b) => b.type === 'garden' && b.x >= 17 && b.x <= 18 && b.z >= 17 && b.z <= 18).length, 2);
    assert.equal(state.tiles[tileIndex(18, 17, state.gridSize)].buildingId, revertedG!.id);
    assert.equal(state.tiles[tileIndex(18, 18, state.gridSize)].buildingId, null);

    // Seed 4 roads and upgrade 3 to plaza, then undo 4th plaza merge
    for (const [x, z] of [[21, 17], [22, 17], [21, 18], [22, 18]]) {
      placeBuilding(state, 'road', x, z);
    }
    placeBuilding(state, 'plaza', 21, 17);
    placeBuilding(state, 'plaza', 22, 17);
    placeBuilding(state, 'plaza', 21, 18);
    const snapP = captureUndoSnapshot(state, '4th Plaza');
    placeBuilding(state, 'plaza', 22, 18);
    finalizeUndoSnapshot(snapP, state);
    assert.equal(state.buildings.find((b) => b.type === 'plaza' && b.x === 21 && b.z === 17)?.size, 2);

    applyUndoSnapshot(state, snapP);
    assert.equal(state.buildings.find((b) => b.type === 'plaza' && b.x === 21 && b.z === 17)?.size ?? 1, 1);
    const cornerRoad = state.buildings.find((b) => b.x === 22 && b.z === 18);
    assert.equal(cornerRoad?.type, 'road');
  });

  it('reverses Favor, god mood, fishing boat, native hut peace/harmony, and filled warehouse stockpile deltas', () => {
    const state = createInitialGameState('tarraco');
    state.denarii = 50000;
    const gs = state.gridSize;
    clearGrass(state, 16, 16, 16, 12);

    // Favor delta (monument)
    const favorBefore = state.ratings.favor;
    const snapMon = captureUndoSnapshot(state, 'Monument');
    placeBuilding(state, 'monument', 18, 18);
    finalizeUndoSnapshot(snapMon, state);
    applyUndoSnapshot(state, snapMon);
    assert.equal(state.ratings.favor, favorBefore);

    // God mood delta (oracle)
    const moodsBefore = Object.fromEntries(Object.entries(state.gods).map(([k, v]) => [k, v.mood]));
    const snapOracle = captureUndoSnapshot(state, 'Oracle');
    placeBuilding(state, 'oracle', 18, 18);
    finalizeUndoSnapshot(snapOracle, state);
    applyUndoSnapshot(state, snapOracle);
    for (const [k, v] of Object.entries(state.gods)) {
      assert.equal(v.mood, moodsBefore[k], `God ${k} mood must revert on undo`);
    }

    // Fishing wharf boat reversal (2x2 footprint occupies z=20..21, touching water along z=22)
    for (let x = 22; x <= 26; x++) {
      const wt = state.tiles[tileIndex(x, 22, gs)];
      wt.terrain = 'water';
      wt.elevation = -0.4;
      wt.buildingId = null;
    }
    const boatsBefore = (state.maritime ?? []).length;
    const snapWharf = captureUndoSnapshot(state, 'Wharf');
    const wharfRes = placeBuilding(state, 'fishing_wharf', 23, 20);
    assert.equal(wharfRes.ok, true);
    finalizeUndoSnapshot(snapWharf, state);
    assert.equal((state.maritime ?? []).length, boatsBefore + 1);
    applyUndoSnapshot(state, snapWharf);
    assert.equal((state.maritime ?? []).length, boatsBefore);

    // Demolishing native_hut reverses Peace/Harmony and removes spawned raiders
    state.buildings.push({
      id: 'hut_test',
      type: 'native_hut',
      x: 20,
      z: 24,
      rotation: 0,
      houseTier: 0,
      residents: 0,
      workers: 0,
      hp: 40,
      maxHp: 40,
      onFire: false,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      happiness: 50,
      foodStock: 0,
      foodTypes: [],
      potteryStock: 0,
      furnitureStock: 0,
      oilStock: 0,
      wineStock: 0,
      inputBuffer: 0,
      outputBuffer: 0,
      taxPaidLastCycle: 0,
      walkerCooldown: 0,
      productionProgress: 0,
    });
    state.tiles[tileIndex(20, 24, gs)].buildingId = 'hut_test';
    const peaceBefore = state.ratings.peace;
    const harmonyBefore = state.nativeHarmony;
    const walkersBefore = state.walkers.length;
    const snapHut = captureUndoSnapshot(state, 'Demolish Hut');
    demolishTile(state, 20, 24);
    finalizeUndoSnapshot(snapHut, state);
    applyUndoSnapshot(state, snapHut);
    assert.equal(state.ratings.peace, peaceBefore);
    assert.equal(state.nativeHarmony, harmonyBefore);
    assert.equal(state.walkers.length, walkersBefore);
    assert.ok(state.buildings.some((b) => b.id === 'hut_test'));

    // Filled warehouse demolition stockpile delta (3x3 on cleared grass at 28..30, 17..19)
    const wh = placeBuilding(state, 'warehouse', 28, 17).building!;
    wh.localInventory = { clay: 9 };
    state.stockpile.clay = 9;
    const snapWh = captureUndoSnapshot(state, 'Demolish Warehouse');
    demolishTile(state, wh.x, wh.z);
    finalizeUndoSnapshot(snapWh, state);
    assert.equal(state.stockpile.clay, 0);
    // Simulate interleaved income before undoing
    state.denarii += 500;
    applyUndoSnapshot(state, snapWh);
    assert.equal(state.stockpile.clay, 9, 'Undo must restore clay deducted by warehouse demolition');
  });

  it('restores forest terrain, elevated aqueducts, batch drag actions, and prunes orphaned ruins', () => {
    const state = createInitialGameState('tarraco');
    state.denarii = 20000;
    const gs = state.gridSize;
    clearGrass(state, 16, 16, 8, 8);
    state.tiles[tileIndex(17, 17, gs)].terrain = 'forest';

    // Batch drag: demolish forest + place road + elevated aqueduct
    const snapBatch = captureUndoSnapshot(state, 'Batch Drag');
    state.tiles[tileIndex(17, 17, gs)].terrain = 'grass';
    placeBuilding(state, 'road', 18, 17);
    placeBuilding(state, 'road', 19, 17);
    state.tiles[tileIndex(18, 17, gs)].hasAqueduct = true;
    // Orphaned ruins placed on tile (19,18) that gets reverted back to null
    state.buildings.push({
      id: 'ruin_orphan',
      type: 'ruins',
      x: 19,
      z: 18,
      rotation: 0,
      houseTier: 0,
      residents: 0,
      workers: 0,
      hp: 10,
      maxHp: 10,
      onFire: false,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      happiness: 0,
      foodStock: 0,
      foodTypes: [],
      potteryStock: 0,
      furnitureStock: 0,
      oilStock: 0,
      wineStock: 0,
      inputBuffer: 0,
      outputBuffer: 0,
      taxPaidLastCycle: 0,
      walkerCooldown: 0,
      productionProgress: 0,
    });
    state.tiles[tileIndex(19, 18, gs)].buildingId = 'ruin_orphan';
    finalizeUndoSnapshot(snapBatch, state);

    applyUndoSnapshot(state, snapBatch);
    assert.equal(state.tiles[tileIndex(17, 17, gs)].terrain, 'forest');
    assert.equal(state.tiles[tileIndex(18, 17, gs)].hasAqueduct, false);
    assert.equal(state.buildings.some((b) => b.id === 'ruin_orphan'), false, 'Orphaned ruins entity must be pruned on undo');
  });
});
