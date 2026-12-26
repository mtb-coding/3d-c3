import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, tileIndex } from '../game/worldGen';
import { placeBuilding } from '../game/simulation';
import {
  COVERED_BRIDGE_DECK_Y,
  getBridgeSpanAxis,
  getRoadBridgeRampInfo,
  LOW_BRIDGE_DECK_Y,
  ROAD_DECK_Y,
  sampleWalkableElevation,
  STONE_BRIDGE_DECK_Y,
} from './bridgeElevation';

function makeBridgeTestState() {
  const state = createInitialGameState('tarraco');
  state.denarii = 50000;
  // Clear a clean strip around z=16, x=14..22 with water at x=17..19
  for (let z = 14; z <= 18; z++) {
    for (let x = 14; x <= 22; x++) {
      const t = state.tiles[tileIndex(x, z, state.gridSize)];
      t.buildingId = null;
      t.terrain = x >= 17 && x <= 19 ? 'water' : 'grass';
      t.elevation = x >= 17 && x <= 19 ? -0.4 : 0;
    }
  }
  state.buildings = state.buildings.filter((b) => b.x < 14 || b.x > 22 || b.z < 14 || b.z > 18);
  return state;
}

test('Roads adjacent to bridge ends become ramps oriented toward the bridge', () => {
  const state = makeBridgeTestState();
  assert.equal(placeBuilding(state, 'road', 15, 16).ok, true);
  assert.equal(placeBuilding(state, 'road', 16, 16).ok, true);
  assert.equal(placeBuilding(state, 'bridge', 17, 16).ok, true);
  assert.equal(placeBuilding(state, 'bridge', 18, 16).ok, true);
  assert.equal(placeBuilding(state, 'bridge', 19, 16).ok, true);
  assert.equal(placeBuilding(state, 'road', 20, 16).ok, true);
  assert.equal(placeBuilding(state, 'road', 21, 16).ok, true);

  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  // Far roads stay flat
  assert.equal(getRoadBridgeRampInfo(state, 15, 16, byId), null);
  assert.equal(getRoadBridgeRampInfo(state, 21, 16, byId), null);

  // West approach road ramps East up to Stone Ship Bridge
  const westRamp = getRoadBridgeRampInfo(state, 16, 16, byId);
  assert.ok(westRamp);
  assert.equal(westRamp.dir, 'E');
  assert.equal(westRamp.targetDeckY, STONE_BRIDGE_DECK_Y);

  // East approach road ramps West up to Stone Ship Bridge
  const eastRamp = getRoadBridgeRampInfo(state, 20, 16, byId);
  assert.ok(eastRamp);
  assert.equal(eastRamp.dir, 'W');
  assert.equal(eastRamp.targetDeckY, STONE_BRIDGE_DECK_Y);
});

test('sampleWalkableElevation smoothly climbs approach ramp and rides on top of bridge deck', () => {
  const state = makeBridgeTestState();
  placeBuilding(state, 'road', 16, 16);
  placeBuilding(state, 'bridge', 17, 16);
  placeBuilding(state, 'bridge', 18, 16);
  placeBuilding(state, 'bridge', 19, 16);
  placeBuilding(state, 'road', 20, 16);

  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  const yStart = sampleWalkableElevation(state, 15.5, 16, byId);
  const yMidRamp = sampleWalkableElevation(state, 16.0, 16, byId);
  const yTopRamp = sampleWalkableElevation(state, 16.5, 16, byId);
  const yOnBridge = sampleWalkableElevation(state, 18.0, 16, byId);
  const yDownMid = sampleWalkableElevation(state, 20.0, 16, byId);
  const yDownEnd = sampleWalkableElevation(state, 20.499, 16, byId);

  assert.ok(Math.abs(yStart - ROAD_DECK_Y) < 0.001);
  assert.ok(yMidRamp > yStart + 0.3 && yMidRamp < STONE_BRIDGE_DECK_Y - 0.3);
  assert.ok(Math.abs(yTopRamp - STONE_BRIDGE_DECK_Y) < 0.001);
  assert.ok(Math.abs(yOnBridge - STONE_BRIDGE_DECK_Y) < 0.001);
  assert.ok(Math.abs(yDownMid - yMidRamp) < 0.001);
  assert.ok(Math.abs(yDownEnd - ROAD_DECK_Y) < 0.01);
});

test('Low wooden bridges and covered viaducts report their distinct deck elevations', () => {
  const state = makeBridgeTestState();
  placeBuilding(state, 'low_bridge', 17, 16);
  placeBuilding(state, 'covered_bridge', 18, 16);
  const byId = new Map(state.buildings.map((b) => [b.id, b]));

  assert.equal(sampleWalkableElevation(state, 17, 16, byId), LOW_BRIDGE_DECK_Y);
  assert.equal(sampleWalkableElevation(state, 18, 16, byId), COVERED_BRIDGE_DECK_Y);
});

test('N-S bridges detect NS span axis across mixed bridge types, and 2x2 merged plaza returns null ramp info', () => {
  const state = createInitialGameState('tarraco');
  state.denarii = 50000;
  // Clear a vertical strip x=26..30, z=14..22 with water at z=17..19
  for (let z = 14; z <= 22; z++) {
    for (let x = 26; x <= 30; x++) {
      const t = state.tiles[tileIndex(x, z, state.gridSize)];
      t.buildingId = null;
      t.terrain = z >= 17 && z <= 19 ? 'water' : 'grass';
      t.elevation = z >= 17 && z <= 19 ? -0.4 : 0;
    }
  }
  state.buildings = state.buildings.filter((b) => b.x < 26 || b.x > 30 || b.z < 14 || b.z > 22);

  // Merge 2x2 plaza before placing bridges (touching bridges intentionally blocks plaza merging)
  for (const [px, pz] of [[28, 15], [29, 15], [28, 16], [29, 16]]) {
    placeBuilding(state, 'road', px, pz);
  }
  for (const [px, pz] of [[28, 15], [29, 15], [28, 16], [29, 16]]) {
    placeBuilding(state, 'plaza', px, pz);
  }
  const mergedPlaza = state.buildings.find((b) => b.type === 'plaza' && b.x === 28 && b.z === 15);
  assert.equal(mergedPlaza?.size, 2);

  const b1 = placeBuilding(state, 'low_bridge', 28, 17).building!;
  const b2 = placeBuilding(state, 'bridge', 28, 18).building!;
  const b3 = placeBuilding(state, 'covered_bridge', 28, 19).building!;
  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  assert.equal(getBridgeSpanAxis(state, b1, byId), 'NS');
  assert.equal(getBridgeSpanAxis(state, b2, byId), 'NS');
  assert.equal(getBridgeSpanAxis(state, b3, byId), 'NS');
  assert.equal(getRoadBridgeRampInfo(state, 28, 16, byId), null, 'Merged 2x2 plaza must not ramp toward a bridge');
});
