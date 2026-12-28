import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BUILDINGS, getBuildingFootprint } from './catalog';
import {
  demolishTile,
  exportSaveFileJson,
  importSaveFileJson,
  isNavigableWaterTile,
  placeBuilding,
  recomputeCityFields,
} from './simulation';
import type { GameState } from './types';
import { applyUndoSnapshot, captureUndoSnapshot, finalizeUndoSnapshot } from './undo';
import { createInitialGameState, tileIndex } from './worldGen';
import {
  COVERED_BRIDGE_DECK_Y,
  getBridgeSpanAxis,
  getRoadBehindPairedRampInfo,
  getRoadBridgeRampInfo,
  LOW_BRIDGE_DECK_Y,
  sampleWalkableElevation,
  STONE_BRIDGE_DECK_Y,
} from '../engine/bridgeElevation';
import { createBuildingMesh } from '../engine/buildingMeshes';
import type { MaterialPalette } from '../engine/materials';
import { extractBuildingRenderData } from '../engine/meshOptimizer';

function makeMockPalette(): MaterialPalette {
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  return new Proxy({} as MaterialPalette, {
    get(_target, prop: string) {
      if (!matCache.has(prop)) {
        matCache.set(prop, new THREE.MeshStandardMaterial({ color: 0xd0c4b0 }));
      }
      return matCache.get(prop)!;
    },
  });
}

function clearArea(state: GameState, x0: number, z0: number, w: number, h: number, terrain: 'grass' | 'water' = 'grass') {
  for (let z = z0; z < z0 + h; z++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = state.tiles[tileIndex(x, z, state.gridSize)];
      t.buildingId = null;
      t.terrain = terrain;
      t.elevation = 0;
      t.hasAqueduct = false;
      t.rampDir = undefined;
    }
  }
  state.buildings = state.buildings.filter(
    (b) => b.x < x0 || b.x >= x0 + w || b.z < z0 || b.z >= z0 + h,
  );
}

test('Gardens auto-merge progressively 1x1 -> 2x1 / 1x2 -> 2x2 -> 3x3 with scaling desirability, refunds, undo, and save/load', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 50000;
  clearArea(state, 12, 12, 20, 14, 'grass');

  // 1. Horizontal 2x1 garden merge
  placeBuilding(state, 'garden', 14, 14);
  placeBuilding(state, 'garden', 15, 14);
  const g2x1 = state.buildings.find((b) => b.type === 'garden' && b.x === 14 && b.z === 14);
  assert.ok(g2x1, '2x1 garden anchor must exist');
  assert.deepEqual(getBuildingFootprint(g2x1!), { w: 2, d: 1 });
  assert.equal(state.tiles[tileIndex(15, 14, state.gridSize)].buildingId, g2x1!.id);

  // 2. Vertical 1x2 garden merge
  placeBuilding(state, 'garden', 18, 14);
  placeBuilding(state, 'garden', 18, 15);
  const g1x2 = state.buildings.find((b) => b.type === 'garden' && b.x === 18 && b.z === 14);
  assert.ok(g1x2, '1x2 garden anchor must exist');
  assert.deepEqual(getBuildingFootprint(g1x2!), { w: 1, d: 2 });
  assert.equal(state.tiles[tileIndex(18, 15, state.gridSize)].buildingId, g1x2!.id);

  // 3. Upgrade 2x1 -> 2x2 -> 3x3 row by row
  placeBuilding(state, 'garden', 14, 15);
  placeBuilding(state, 'garden', 15, 15);
  const g2x2 = state.buildings.find((b) => b.type === 'garden' && b.x === 14 && b.z === 14);
  assert.ok(g2x2 && g2x2.size === 2, 'Adding 2 gardens below 2x1 must upgrade to 2x2 Grand Garden');
  assert.deepEqual(getBuildingFootprint(g2x2!), { w: 2, d: 2 });

  // Add the remaining 5 tiles to complete a 3x3 block (14..16, 14..16)
  placeBuilding(state, 'garden', 16, 14);
  placeBuilding(state, 'garden', 16, 15);
  placeBuilding(state, 'garden', 14, 16);
  placeBuilding(state, 'garden', 15, 16);
  const snapBefore3x3 = captureUndoSnapshot(state, '9th Garden');
  placeBuilding(state, 'garden', 16, 16);
  finalizeUndoSnapshot(snapBefore3x3, state);

  const g3x3 = state.buildings.find((b) => b.type === 'garden' && b.x === 14 && b.z === 14);
  assert.ok(g3x3 && g3x3.size === 3, 'Completing a 3x3 block of gardens must upgrade into a 3x3 Imperial Botanical Garden');
  assert.deepEqual(getBuildingFootprint(g3x3!), { w: 3, d: 3 });
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      assert.equal(state.tiles[tileIndex(14 + dx, 14 + dz, state.gridSize)].buildingId, g3x3!.id);
    }
  }

  // 4. Desirability scales monotonically: 3x3 > 2x1
  recomputeCityFields(state);
  const dNear3x3 = state.tiles[tileIndex(15, 13, state.gridSize)].desirability;
  assert.ok(dNear3x3 >= 16, `3x3 garden must project strong desirability nearby, got ${dNear3x3}`);

  // 5. Compact save/load round-trip preserves both 3x3 and 1x2 gardens and all tile links
  const exported = exportSaveFileJson(state);
  const loaded = importSaveFileJson(exported.json);
  assert.ok(loaded, 'Compact save import must succeed');
  const loaded3x3 = loaded!.buildings.find((b) => b.type === 'garden' && b.x === 14 && b.z === 14);
  const loaded1x2 = loaded!.buildings.find((b) => b.type === 'garden' && b.x === 18 && b.z === 14);
  assert.ok(loaded3x3 && loaded3x3.size === 3);
  assert.ok(loaded1x2 && loaded1x2.sizeX === 1 && loaded1x2.sizeZ === 2);
  assert.equal(loaded!.tiles[tileIndex(16, 16, loaded!.gridSize)].buildingId, loaded3x3!.id);
  assert.equal(loaded!.tiles[tileIndex(18, 15, loaded!.gridSize)].buildingId, loaded1x2!.id);

  // 6. Undo reverts 3x3 back cleanly
  applyUndoSnapshot(state, snapBefore3x3);
  assert.equal(state.tiles[tileIndex(16, 16, state.gridSize)].buildingId, null);
  const reverted2x2 = state.buildings.find((b) => b.type === 'garden' && b.x === 14 && b.z === 14);
  assert.equal(reverted2x2?.size, 2);

  // 7. Re-place 9th garden and verify demolition clears all 9 tiles and refunds 9x
  placeBuilding(state, 'garden', 16, 16);
  const demo3x3 = demolishTile(state, 15, 15);
  assert.equal(demo3x3.ok, true);
  assert.equal(demo3x3.refund, Math.round(BUILDINGS.garden.cost * 0.4 * 9));
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      assert.equal(state.tiles[tileIndex(14 + dx, 14 + dz, state.gridSize)].buildingId, null);
    }
  }

  // Verify 1x2 demolition clears both tiles and refunds 2x
  const demo1x2 = demolishTile(state, 18, 15);
  assert.equal(demo1x2.ok, true);
  assert.equal(demo1x2.refund, Math.round(BUILDINGS.garden.cost * 0.4 * 2));
  assert.equal(state.tiles[tileIndex(18, 14, state.gridSize)].buildingId, null);
  assert.equal(state.tiles[tileIndex(18, 15, state.gridSize)].buildingId, null);
});

test('2x2 and 2x1 Bridges auto-merge progressively per type, reject mixed merges, orient paired dual-lane ramps, support ship passage, split on upgrade, and undo/save cleanly', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 80000;
  // Create a horizontal river strip (z = 20..21) across x = 14..32 with grass shores at z = 19 and z = 22
  clearArea(state, 14, 18, 20, 6, 'grass');
  clearArea(state, 14, 20, 20, 2, 'water');

  const specs: { type: 'low_bridge' | 'bridge' | 'covered_bridge'; x0: number; deckY: number }[] = [
    { type: 'low_bridge', x0: 16, deckY: LOW_BRIDGE_DECK_Y },
    { type: 'bridge', x0: 21, deckY: STONE_BRIDGE_DECK_Y },
    { type: 'covered_bridge', x0: 26, deckY: COVERED_BRIDGE_DECK_Y },
  ];

  for (const { type, x0, deckY } of specs) {
    // Dual-lane north and south approach roads (2 deep on south so we verify paired ramp apron too)
    placeBuilding(state, 'road', x0, 19);
    placeBuilding(state, 'road', x0 + 1, 19);
    placeBuilding(state, 'road', x0, 22);
    placeBuilding(state, 'road', x0 + 1, 22);
    placeBuilding(state, 'road', x0, 23);
    placeBuilding(state, 'road', x0 + 1, 23);

    // Placing first side-by-side pair merges immediately into 2x1
    assert.equal(placeBuilding(state, type, x0, 20).ok, true);
    assert.equal(placeBuilding(state, type, x0 + 1, 20).ok, true);
    const merged2x1 = state.buildings.find((b) => b.type === type && b.x === x0 && b.z === 20);
    assert.ok(merged2x1, `Two side-by-side ${type} tiles must merge into 2x1`);
    assert.deepEqual(getBuildingFootprint(merged2x1!), { w: 2, d: 1 });

    // Adding the second row upgrades 2x1 -> 2x2 cleanly
    assert.equal(placeBuilding(state, type, x0, 21).ok, true);
    const snap = captureUndoSnapshot(state, `4th ${type}`);
    assert.equal(placeBuilding(state, type, x0 + 1, 21).ok, true);
    finalizeUndoSnapshot(snap, state);

    const merged = state.buildings.find((b) => b.type === type && b.x === x0 && b.z === 20);
    assert.ok(merged && merged.size === 2, `Four ${type} tiles must upgrade into a 2x2 bridge`);
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        assert.equal(state.tiles[tileIndex(x0 + dx, 20 + dz, state.gridSize)].buildingId, merged!.id);
      }
    }

    const byId = new Map(state.buildings.map((b) => [b.id, b]));
    assert.equal(getBridgeSpanAxis(state, merged!, byId), 'NS', `2x2 ${type} spanning N-S river must orient NS`);

    // Both parallel approach lanes must pair cleanly (zero inner side-road flag!)
    const rampSL = getRoadBridgeRampInfo(state, x0, 22, byId);
    const rampSR = getRoadBridgeRampInfo(state, x0 + 1, 22, byId);
    assert.equal(rampSL?.dir, 'N');
    assert.equal(rampSL?.targetDeckY, deckY);
    assert.equal(rampSL?.pairedSide, 'right');
    assert.equal(rampSL?.hasRight, false, 'Partner ramp must NOT be treated as a perpendicular side road');
    assert.equal(rampSL?.hasLeft, false);
    assert.equal(rampSR?.dir, 'N');
    assert.equal(rampSR?.pairedSide, 'left');
    assert.equal(rampSR?.hasLeft, false, 'Partner ramp must NOT be treated as a perpendicular side road');
    assert.equal(rampSR?.hasRight, false);

    // Flat roads behind the paired ramp must detect pairedRampApron to fill the inner corner cleanly
    const apronL = getRoadBehindPairedRampInfo(state, x0, 23, byId);
    const apronR = getRoadBehindPairedRampInfo(state, x0 + 1, 23, byId);
    assert.deepEqual(apronL, { dir: 'N', pairedSide: 'right' });
    assert.deepEqual(apronR, { dir: 'N', pairedSide: 'left' });

    for (const laneX of [x0, x0 + 1]) {
      const rampN = getRoadBridgeRampInfo(state, laneX, 19, byId);
      assert.equal(rampN?.dir, 'S');
      assert.equal(rampN?.targetDeckY, deckY);
      assert.ok(rampN?.pairedSide === 'left' || rampN?.pairedSide === 'right');
      assert.equal(sampleWalkableElevation(state, laneX, 20, byId), deckY);
      assert.equal(sampleWalkableElevation(state, laneX, 21, byId), deckY);
      assert.equal(isNavigableWaterTile(state, laneX, 20, byId), true, 'Ships must navigate under 2x2 bridges');
    }

    // Undo reverts 2x2 bridge cleanly back to 2x1 + 1x1 (2 buildings covering 3 tiles)
    applyUndoSnapshot(state, snap);
    assert.equal(state.tiles[tileIndex(x0 + 1, 21, state.gridSize)].buildingId, null);
    const afterUndo = state.buildings.filter((b) => b.type === type && b.x >= x0 && b.x <= x0 + 1 && b.z >= 20 && b.z <= 21);
    assert.equal(afterUndo.length, 2, 'Undoing 4th bridge tile must restore 2x1 + 1x1 cleanly');
    // Re-place to keep merged for remaining checks
    placeBuilding(state, type, x0 + 1, 21);
  }

  // Mixed bridge types in a 2x2 block MUST NOT merge into 2x2 or mix mismatched pairs
  placeBuilding(state, 'low_bridge', 30, 20);
  placeBuilding(state, 'bridge', 31, 20);
  placeBuilding(state, 'low_bridge', 30, 21);
  placeBuilding(state, 'low_bridge', 31, 21);
  const mixed = state.buildings.filter((b) => b.x >= 30 && b.x <= 31 && b.z >= 20 && b.z <= 21);
  assert.ok(mixed.every((b) => (b.size ?? 1) === 1), 'Mixed bridge types must never merge into 2x2');
  // Top row (low_bridge + bridge) stays separate 1x1; bottom row (two low_bridges) cleanly merges into 2x1
  const topLeft = state.buildings.find((b) => b.x === 30 && b.z === 20);
  const topRight = state.buildings.find((b) => b.x === 31 && b.z === 20);
  const botPair = state.buildings.find((b) => b.x === 30 && b.z === 21);
  assert.deepEqual(getBuildingFootprint(topLeft!), { w: 1, d: 1 });
  assert.deepEqual(getBuildingFootprint(topRight!), { w: 1, d: 1 });
  assert.deepEqual(getBuildingFootprint(botPair!), { w: 2, d: 1 });

  // Upgrading 1 tile of a 2x2 low_bridge splits cleanly (remaining pair on row 21 merges to 2x1),
  // and upgrading all 4 tiles re-merges into 2x2 bridge!
  assert.equal(placeBuilding(state, 'bridge', 16, 20).ok, true);
  assert.equal(state.buildings.find((b) => b.x === 16 && b.z === 20)?.type, 'bridge');
  assert.equal(state.buildings.find((b) => b.x === 17 && b.z === 20)?.type, 'low_bridge');
  const remRow = state.buildings.find((b) => b.x === 16 && b.z === 21);
  assert.ok(remRow && remRow.type === 'low_bridge' && remRow.sizeX === 2 && remRow.sizeZ === 1);
  placeBuilding(state, 'bridge', 17, 20);
  placeBuilding(state, 'bridge', 16, 21);
  placeBuilding(state, 'bridge', 17, 21);
  const remerged = state.buildings.find((b) => b.type === 'bridge' && b.x === 16 && b.z === 20);
  assert.ok(remerged && remerged.size === 2, 'Upgrading all 4 tiles to the same bridge type must re-merge into 2x2');

  // Demolition of a 2x2 bridge clears all 4 tiles and refunds 4x
  const demo = demolishTile(state, 26, 21);
  assert.equal(demo.ok, true);
  assert.equal(demo.refund, Math.round(BUILDINGS.covered_bridge.cost * 0.4 * 4));
  for (let dz = 0; dz < 2; dz++) {
    for (let dx = 0; dx < 2; dx++) {
      assert.equal(state.tiles[tileIndex(26 + dx, 20 + dz, state.gridSize)].buildingId, null);
    }
  }
});

test('Odd 3-tile river merges into 2x2 + 2x1 without single-lane false merges, preserves 1x2 EW spans, save/load, and continuous paired ramp elevation', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 80000;
  // 3-tile-wide horizontal river (z = 20..22) for N-S crossings
  clearArea(state, 10, 17, 24, 9, 'grass');
  clearArea(state, 10, 20, 24, 3, 'water');

  // 1. Double-lane 3-tile Covered Bridge (x = 14..15, z = 20..22) -> 2x2 at (14,20) + 2x1 at (14,22)
  placeBuilding(state, 'road', 14, 19);
  placeBuilding(state, 'road', 15, 19);
  placeBuilding(state, 'road', 14, 23);
  placeBuilding(state, 'road', 15, 23);
  // Add an asymmetric riverbank side road ONLY on the right flank (16, 23) to verify seam continuity!
  placeBuilding(state, 'road', 16, 23);
  for (let z = 20; z <= 22; z++) {
    placeBuilding(state, 'covered_bridge', 14, z);
    placeBuilding(state, 'covered_bridge', 15, z);
  }
  const b2x2 = state.buildings.find((b) => b.type === 'covered_bridge' && b.x === 14 && b.z === 20);
  const b2x1 = state.buildings.find((b) => b.type === 'covered_bridge' && b.x === 14 && b.z === 22);
  assert.ok(b2x2 && b2x2.size === 2, 'First 4 tiles of 3-tile double bridge must form 2x2');
  assert.ok(b2x1 && b2x1.sizeX === 2 && b2x1.sizeZ === 1, 'Remaining 2 tiles of 3-tile double bridge must form 2x1');

  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  assert.equal(getBridgeSpanAxis(state, b2x1!, byId), 'NS');

  // Paired ramps abutting the 2x1 segment must pair cleanly and have IDENTICAL walkable elevation along their shared seam (x = 14.5)!
  const rampL = getRoadBridgeRampInfo(state, 14, 23, byId);
  const rampR = getRoadBridgeRampInfo(state, 15, 23, byId);
  assert.equal(rampL?.pairedSide, 'right');
  assert.equal(rampL?.partnerHasOuter, true);
  assert.equal(rampR?.pairedSide, 'left');
  assert.equal(rampR?.hasRight, true);
  for (const dz of [-0.45, -0.2, 0, 0.2, 0.45]) {
    const yLeftSeam = sampleWalkableElevation(state, 14.49, 23 + dz, byId);
    const yRightSeam = sampleWalkableElevation(state, 14.51, 23 + dz, byId);
    assert.ok(
      Math.abs(yLeftSeam - yRightSeam) < 0.005,
      `Paired ramp shared seam at dz=${dz} must have zero vertical step (left=${yLeftSeam}, right=${yRightSeam})`,
    );
  }

  // 2. Single-lane 3-tile N-S bridge (x = 20, z = 20..22) MUST NOT merge into 1x2!
  placeBuilding(state, 'road', 20, 19);
  placeBuilding(state, 'road', 20, 23);
  placeBuilding(state, 'bridge', 20, 20);
  placeBuilding(state, 'bridge', 20, 21);
  placeBuilding(state, 'bridge', 20, 22);
  const singleLane = state.buildings.filter((b) => b.x === 20 && b.z >= 20 && b.z <= 22);
  assert.equal(singleLane.length, 3, 'Single-lane 3-tile N-S bridge must stay three 1x1 bridges');
  assert.ok(singleLane.every((b) => getBuildingFootprint(b).w === 1 && getBuildingFootprint(b).d === 1));

  // 3. Vertical 1-tile river strip (x = 28, z = 18..22) for E-W 1x2 bridge
  clearArea(state, 26, 18, 5, 5, 'grass');
  clearArea(state, 28, 18, 1, 5, 'water');
  placeBuilding(state, 'road', 27, 20);
  placeBuilding(state, 'road', 27, 21);
  placeBuilding(state, 'road', 29, 20);
  placeBuilding(state, 'road', 29, 21);
  placeBuilding(state, 'bridge', 28, 20);
  placeBuilding(state, 'bridge', 28, 21);
  const ew1x2 = state.buildings.find((b) => b.type === 'bridge' && b.x === 28 && b.z === 20);
  assert.ok(ew1x2 && ew1x2.sizeX === 1 && ew1x2.sizeZ === 2, 'Side-by-side E-W crossing must merge into 1x2');
  const byId2 = new Map(state.buildings.map((b) => [b.id, b]));
  assert.equal(getBridgeSpanAxis(state, ew1x2!, byId2), 'EW');
  const rampW0 = getRoadBridgeRampInfo(state, 27, 20, byId2);
  const rampW1 = getRoadBridgeRampInfo(state, 27, 21, byId2);
  assert.equal(rampW0?.dir, 'E');
  assert.equal(rampW0?.pairedSide, 'right');
  assert.equal(rampW1?.dir, 'E');
  assert.equal(rampW1?.pairedSide, 'left');

  // 4. Compact save/load preserves both 2x1 and 1x2 bridges and tile links
  const exported = exportSaveFileJson(state);
  const loaded = importSaveFileJson(exported.json);
  assert.ok(loaded, 'Save round-trip with 2x1 and 1x2 bridges must succeed');
  const l2x1 = loaded!.buildings.find((b) => b.type === 'covered_bridge' && b.x === 14 && b.z === 22);
  const l1x2 = loaded!.buildings.find((b) => b.type === 'bridge' && b.x === 28 && b.z === 20);
  assert.ok(l2x1 && l2x1.sizeX === 2 && l2x1.sizeZ === 1);
  assert.ok(l1x2 && l1x2.sizeX === 1 && l1x2.sizeZ === 2);
  assert.equal(loaded!.tiles[tileIndex(15, 22, loaded!.gridSize)].buildingId, l2x1!.id);
  assert.equal(loaded!.tiles[tileIndex(28, 21, loaded!.gridSize)].buildingId, l1x2!.id);

  // 5. Demolition of a 2x1 bridge clears both tiles and refunds 2x
  const demo2x1 = demolishTile(state, 15, 22);
  assert.equal(demo2x1.ok, true);
  assert.equal(demo2x1.refund, Math.round(BUILDINGS.covered_bridge.cost * 0.4 * 2));
  assert.equal(state.tiles[tileIndex(14, 22, state.gridSize)].buildingId, null);
  assert.equal(state.tiles[tileIndex(15, 22, state.gridSize)].buildingId, null);
});

test('createBuildingMesh dispatches all 2x1/1x2/2x2 bridges, gardens, paired ramps, and ramp aprons with valid chunk-mergeable geometry', () => {
  const mat = makeMockPalette();
  const cases: {
    label: string;
    mesh: THREE.Group;
    expectedW: number;
    expectedD: number;
    expectWaterJet?: boolean;
  }[] = [
    {
      label: '2x1 Garden',
      mesh: createBuildingMesh('garden', mat, 1, undefined, 0, 0, 1, 0, { sizeX: 2, sizeZ: 1 }),
      expectedW: 4.8,
      expectedD: 2.4,
      expectWaterJet: true,
    },
    {
      label: '1x2 Garden',
      mesh: createBuildingMesh('garden', mat, 1, undefined, 0, 0, 1, 0, { sizeX: 1, sizeZ: 2 }),
      expectedW: 2.4,
      expectedD: 4.8,
      expectWaterJet: true,
    },
    {
      label: '3x3 Garden',
      mesh: createBuildingMesh('garden', mat, 1, undefined, 0, 0, 3, 0, { sizeX: 3, sizeZ: 3 }),
      expectedW: 7.2,
      expectedD: 7.2,
      expectWaterJet: true,
    },
    {
      label: '2x2 Low Bridge (NS)',
      mesh: createBuildingMesh('low_bridge', mat, 1, undefined, 5, 0, 2, 0, { sizeX: 2, sizeZ: 2 }),
      expectedW: 4.8,
      expectedD: 4.8,
    },
    {
      label: '2x1 Low Bridge (NS)',
      mesh: createBuildingMesh('low_bridge', mat, 1, undefined, 5, 0, 1, 0, { sizeX: 2, sizeZ: 1 }),
      expectedW: 4.8,
      expectedD: 2.4,
    },
    {
      label: '1x2 Stone Bridge (EW)',
      mesh: createBuildingMesh('bridge', mat, 1, undefined, 10, 0, 1, 0, { sizeX: 1, sizeZ: 2 }),
      expectedW: 2.4,
      expectedD: 5.3,
    },
    {
      label: '2x2 Stone Bridge (EW)',
      mesh: createBuildingMesh('bridge', mat, 1, undefined, 10, 0, 2, 0, { sizeX: 2, sizeZ: 2 }),
      expectedW: 4.8,
      expectedD: 5.3,
    },
    {
      label: '2x1 Covered Bridge (NS)',
      mesh: createBuildingMesh('covered_bridge', mat, 1, undefined, 5, 0, 1, 0, { sizeX: 2, sizeZ: 1 }),
      expectedW: 5.5,
      expectedD: 2.4,
    },
    {
      label: '2x2 Covered Bridge (NS)',
      mesh: createBuildingMesh('covered_bridge', mat, 1, undefined, 5, 0, 2, 0, { sizeX: 2, sizeZ: 2 }),
      expectedW: 5.5,
      expectedD: 4.8,
    },
    {
      label: 'Paired Straight Ramp (Road Left)',
      mesh: createBuildingMesh('road', mat, 1, undefined, 7, 0, 1, 0, {
        bridgeRamp: {
          dir: 'N',
          targetDeckY: COVERED_BRIDGE_DECK_Y,
          bridgeType: 'covered_bridge',
          baseGroundY: 0,
          hasBack: true,
          hasLeft: false,
          hasRight: false,
          pairedSide: 'right',
          partnerHasOuter: false,
          partnerHasBack: true,
        },
      }),
      expectedW: 2.5,
      expectedD: 2.5,
    },
    {
      label: 'Paired Junction Ramp (Road Right w/ Outer)',
      mesh: createBuildingMesh('road', mat, 1, undefined, 15, 0, 1, 0, {
        bridgeRamp: {
          dir: 'N',
          targetDeckY: STONE_BRIDGE_DECK_Y,
          bridgeType: 'bridge',
          baseGroundY: 0,
          hasBack: true,
          hasLeft: false,
          hasRight: true,
          pairedSide: 'left',
          partnerHasOuter: false,
          partnerHasBack: true,
        },
      }),
      expectedW: 2.5,
      expectedD: 2.5,
    },
    {
      label: 'Paired Roadblock Ramp',
      mesh: createBuildingMesh('roadblock', mat, 1, undefined, 7, 0, 1, 0, {
        bridgeRamp: {
          dir: 'N',
          targetDeckY: COVERED_BRIDGE_DECK_Y,
          bridgeType: 'covered_bridge',
          baseGroundY: 0,
          hasBack: true,
          hasLeft: false,
          hasRight: false,
          pairedSide: 'right',
          partnerHasOuter: false,
          partnerHasBack: true,
        },
      }),
      expectedW: 2.6,
      expectedD: 2.5,
    },
    {
      label: 'Flat Road w/ Paired Ramp Apron',
      mesh: createBuildingMesh('road', mat, 1, undefined, 3, 0, 1, 0, {
        pairedRampApron: { dir: 'N', pairedSide: 'right' },
      }),
      expectedW: 2.5,
      expectedD: 2.5,
    },
  ];

  for (const c of cases) {
    assert.deepEqual(c.mesh.scale.toArray(), [1, 1, 1], `${c.label} must not be post-hoc scaled`);
    c.mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(c.mesh);
    const sz = box.getSize(new THREE.Vector3());
    assert.ok(sz.x <= c.expectedW + 0.12, `${c.label} X extent ${sz.x.toFixed(2)} exceeds ${c.expectedW}`);
    assert.ok(sz.z <= c.expectedD + 0.12, `${c.label} Z extent ${sz.z.toFixed(2)} exceeds ${c.expectedD}`);
    if (c.expectWaterJet) {
      assert.ok(c.mesh.getObjectByName('waterJet'), `${c.label} must expose animated waterJet`);
    }
    const extracted = extractBuildingRenderData(c.mesh);
    assert.ok(extracted.staticBuckets.length > 0, `${c.label} must produce static merged buckets`);
  }
});

test('Loading an older save automatically merges eligible bridges, gardens, and plazas while keeping single-lane bridges untouched', () => {
  const state = createInitialGameState('tarraco');
  state.screen = 'playing';
  state.denarii = 80000;
  clearArea(state, 10, 12, 26, 16, 'grass');
  clearArea(state, 10, 20, 26, 3, 'water');

  // Helper to inject raw unmerged 1x1 buildings directly (simulating a pre-update save)
  const addRaw1x1 = (type: GameState['buildings'][number]['type'], x: number, z: number, size = 1) => {
    const id = `legacy_${type}_${x}_${z}`;
    state.buildings.push({
      id,
      type,
      x,
      z,
      size,
      rotation: 0,
      hp: 100,
      maxHp: 100,
      fireRisk: 0,
      collapseRisk: 0,
      crimeRisk: 0,
      onFire: false,
      workers: 0,
      houseTier: 0,
      residents: 0,
      foodStock: 0,
      foodTypes: [],
      potteryStock: 0,
      furnitureStock: 0,
      oilStock: 0,
      wineStock: 0,
      happiness: 70,
      taxPaidLastCycle: 0,
      productionProgress: 0,
      inputBuffer: 0,
      outputBuffer: 0,
      walkerCooldown: 0,
    });
    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        state.tiles[tileIndex(x + dx, z + dz, state.gridSize)].buildingId = id;
      }
    }
  };

  // 1. Legacy 3-tile double Covered Bridge: 2x2 at (14,20) + two unmerged 1x1 at (14,22) and (15,22)
  addRaw1x1('road', 14, 19);
  addRaw1x1('road', 15, 19);
  addRaw1x1('road', 14, 23);
  addRaw1x1('road', 15, 23);
  addRaw1x1('covered_bridge', 14, 20, 2);
  addRaw1x1('covered_bridge', 14, 22, 1);
  addRaw1x1('covered_bridge', 15, 22, 1);

  // 2. Legacy 2x2 unmerged 1x1 Stone Bridges at (19..20, 20..21)
  addRaw1x1('road', 19, 19);
  addRaw1x1('road', 20, 19);
  addRaw1x1('bridge', 19, 20);
  addRaw1x1('bridge', 20, 20);
  addRaw1x1('bridge', 19, 21);
  addRaw1x1('bridge', 20, 21);

  // 3. Legacy single-lane 3-tile Stone Bridge at (24, 20..22) — MUST stay three 1x1 spans
  addRaw1x1('road', 24, 19);
  addRaw1x1('road', 24, 23);
  addRaw1x1('bridge', 24, 20);
  addRaw1x1('bridge', 24, 21);
  addRaw1x1('bridge', 24, 22);

  // 4. Legacy unmerged 3x3 gardens (12..14, 13..15), 2x1 gardens (17..18, 13), standalone 1x1 garden (21, 13)
  for (let dz = 0; dz < 3; dz++) {
    for (let dx = 0; dx < 3; dx++) {
      addRaw1x1('garden', 12 + dx, 13 + dz);
    }
  }
  addRaw1x1('garden', 17, 13);
  addRaw1x1('garden', 18, 13);
  addRaw1x1('garden', 21, 13);

  // 5. Legacy unmerged 2x2 plazas (24..25, 13..14)
  addRaw1x1('plaza', 24, 13);
  addRaw1x1('plaza', 25, 13);
  addRaw1x1('plaza', 24, 14);
  addRaw1x1('plaza', 25, 14);

  const exported = exportSaveFileJson(state);
  const loaded = importSaveFileJson(exported.json);
  assert.ok(loaded, 'Legacy save import must succeed');

  // Verify bridges merged properly
  const cov2x2 = loaded!.buildings.find((b) => b.type === 'covered_bridge' && b.x === 14 && b.z === 20);
  const cov2x1 = loaded!.buildings.find((b) => b.type === 'covered_bridge' && b.x === 14 && b.z === 22);
  assert.ok(cov2x2 && cov2x2.size === 2);
  assert.ok(cov2x1 && cov2x1.sizeX === 2 && cov2x1.sizeZ === 1, 'Legacy twin 1x1 covered bridges must auto-merge to 2x1 on load');
  assert.equal(loaded!.tiles[tileIndex(15, 22, loaded!.gridSize)].buildingId, cov2x1!.id);

  const stone2x2 = loaded!.buildings.find((b) => b.type === 'bridge' && b.x === 19 && b.z === 20);
  assert.ok(stone2x2 && stone2x2.size === 2, 'Legacy 2x2 unmerged stone bridges must auto-merge to 2x2 on load');

  const singleLane = loaded!.buildings.filter((b) => b.type === 'bridge' && b.x === 24 && b.z >= 20 && b.z <= 22);
  assert.equal(singleLane.length, 3, 'Single-lane bridge in legacy save must remain three 1x1 bridges');

  // Verify paired ramps detect merged 2x1 covered bridge immediately on load
  const byId = new Map(loaded!.buildings.map((b) => [b.id, b]));
  assert.equal(getRoadBridgeRampInfo(loaded!, 14, 23, byId)?.pairedSide, 'right');
  assert.equal(getRoadBridgeRampInfo(loaded!, 15, 23, byId)?.pairedSide, 'left');

  // Verify gardens & plazas auto-merged properly and desirability updated
  const g3x3 = loaded!.buildings.find((b) => b.type === 'garden' && b.x === 12 && b.z === 13);
  const g2x1 = loaded!.buildings.find((b) => b.type === 'garden' && b.x === 17 && b.z === 13);
  const g1x1 = loaded!.buildings.find((b) => b.type === 'garden' && b.x === 21 && b.z === 13);
  const p2x2 = loaded!.buildings.find((b) => b.type === 'plaza' && b.x === 24 && b.z === 13);
  assert.ok(g3x3 && g3x3.size === 3, 'Legacy 3x3 gardens must auto-merge on load');
  assert.ok(g2x1 && g2x1.sizeX === 2 && g2x1.sizeZ === 1, 'Legacy 2x1 gardens must auto-merge on load');
  assert.ok(g1x1 && getBuildingFootprint(g1x1).w === 1 && getBuildingFootprint(g1x1).d === 1);
  assert.ok(p2x2 && p2x2.size === 2, 'Legacy 2x2 plazas must auto-merge on load');
  assert.ok(
    loaded!.tiles[tileIndex(13, 12, loaded!.gridSize)].desirability >= 16,
    'Desirability must be recomputed after load-time garden merging',
  );
});

