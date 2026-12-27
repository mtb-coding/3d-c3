import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, tileIndex } from '../game/worldGen';
import { placeBuilding } from '../game/simulation';
import {
  COVERED_BRIDGE_DECK_Y,
  getBridgeSpanAxis,
  getRoadBridgeRampInfo,
  LOW_BRIDGE_DECK_Y,
  PLAZA_DECK_Y,
  ROAD_DECK_Y,
  sampleOffsetWalkableElevation,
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

test('Turn, T-junction, and 4-way bridge ramps report side connections and interpolate smoothly', () => {
  // Helper builds an isolated N-facing covered_bridge at (20, 15) with approach tile (20, 16)
  const makeNorthApproach = (neighbors: { back?: boolean; left?: boolean; right?: boolean; plaza?: boolean }) => {
    const state = createInitialGameState('tarraco');
    state.denarii = 50000;
    for (let z = 12; z <= 19; z++) {
      for (let x = 17; x <= 23; x++) {
        const t = state.tiles[tileIndex(x, z, state.gridSize)];
        t.buildingId = null;
        t.terrain = z <= 15 && z >= 13 ? 'water' : 'grass';
        t.elevation = z <= 15 && z >= 13 ? -0.4 : 0;
      }
    }
    state.buildings = state.buildings.filter((b) => b.x < 17 || b.x > 23 || b.z < 12 || b.z > 19);

    placeBuilding(state, 'covered_bridge', 20, 13);
    placeBuilding(state, 'covered_bridge', 20, 14);
    placeBuilding(state, 'covered_bridge', 20, 15);
    placeBuilding(state, 'road', 20, 16);
    if (neighbors.plaza) placeBuilding(state, 'plaza', 20, 16);
    if (neighbors.back) placeBuilding(state, 'road', 20, 17);
    if (neighbors.left) placeBuilding(state, 'road', 19, 16);
    if (neighbors.right) placeBuilding(state, 'road', 21, 16);
    const byId = new Map(state.buildings.map((b) => [b.id, b]));
    return { state, byId };
  };

  // 1. 90° L-turn Right (no back, right only)
  const lTurn = makeNorthApproach({ right: true });
  const lInfo = getRoadBridgeRampInfo(lTurn.state, 20, 16, lTurn.byId);
  assert.ok(lInfo);
  assert.equal(lInfo.dir, 'N');
  assert.equal(lInfo.hasBack, false);
  assert.equal(lInfo.hasLeft, false);
  assert.equal(lInfo.hasRight, true);
  assert.ok(Math.abs(sampleWalkableElevation(lTurn.state, 20.499, 16, lTurn.byId) - ROAD_DECK_Y) < 0.02);
  const lMid = sampleWalkableElevation(lTurn.state, 20, 16, lTurn.byId);
  assert.ok(lMid > ROAD_DECK_Y + 0.3 && lMid < COVERED_BRIDGE_DECK_Y - 0.3);
  assert.ok(Math.abs(sampleWalkableElevation(lTurn.state, 20, 15.5, lTurn.byId) - COVERED_BRIDGE_DECK_Y) < 0.01);

  // 2. Back+Right T-junction with plaza (matches user screenshot)
  const tBR = makeNorthApproach({ back: true, right: true, plaza: true });
  const tBRInfo = getRoadBridgeRampInfo(tBR.state, 20, 16, tBR.byId);
  assert.ok(tBRInfo);
  assert.equal(tBRInfo.dir, 'N');
  assert.equal(tBRInfo.hasBack, true);
  assert.equal(tBRInfo.hasLeft, false);
  assert.equal(tBRInfo.hasRight, true);
  const yStartPlaza = 0.135;
  assert.ok(Math.abs(sampleWalkableElevation(tBR.state, 20.499, 16, tBR.byId) - yStartPlaza) < 0.02);
  assert.ok(Math.abs(sampleWalkableElevation(tBR.state, 20, 16.499, tBR.byId) - yStartPlaza) < 0.02);
  const hubY = sampleWalkableElevation(tBR.state, 20, 16, tBR.byId);
  assert.ok(hubY > yStartPlaza + 0.15 && hubY < COVERED_BRIDGE_DECK_Y - 0.4);
  assert.ok(Math.abs(sampleWalkableElevation(tBR.state, 20, 15.5, tBR.byId) - COVERED_BRIDGE_DECK_Y) < 0.01);

  // 3. Left+Right shoreline T-junction
  const tLR = makeNorthApproach({ left: true, right: true });
  const tLRInfo = getRoadBridgeRampInfo(tLR.state, 20, 16, tLR.byId);
  assert.ok(tLRInfo);
  assert.equal(tLRInfo.hasBack, false);
  assert.equal(tLRInfo.hasLeft, true);
  assert.equal(tLRInfo.hasRight, true);
  assert.ok(Math.abs(sampleWalkableElevation(tLR.state, 19.501, 16, tLR.byId) - ROAD_DECK_Y) < 0.02);
  assert.ok(Math.abs(sampleWalkableElevation(tLR.state, 20.499, 16, tLR.byId) - ROAD_DECK_Y) < 0.02);
  assert.ok(Math.abs(sampleWalkableElevation(tLR.state, 20, 15.5, tLR.byId) - COVERED_BRIDGE_DECK_Y) < 0.01);

  // 4. 4-Way Crossroads
  const cross = makeNorthApproach({ back: true, left: true, right: true });
  const crossInfo = getRoadBridgeRampInfo(cross.state, 20, 16, cross.byId);
  assert.ok(crossInfo);
  assert.equal(crossInfo.hasBack, true);
  assert.equal(crossInfo.hasLeft, true);
  assert.equal(crossInfo.hasRight, true);
  assert.ok(Math.abs(sampleWalkableElevation(cross.state, 20, 15.5, cross.byId) - COVERED_BRIDGE_DECK_Y) < 0.01);

  // 5. E-facing L-turn (local left = N, local right = S)
  const eastState = makeBridgeTestState();
  placeBuilding(eastState, 'bridge', 17, 16);
  placeBuilding(eastState, 'bridge', 18, 16);
  placeBuilding(eastState, 'bridge', 19, 16);
  placeBuilding(eastState, 'road', 16, 16);
  placeBuilding(eastState, 'road', 16, 15); // North = local left when facing East
  const eById = new Map(eastState.buildings.map((b) => [b.id, b]));
  const eInfo = getRoadBridgeRampInfo(eastState, 16, 16, eById);
  assert.ok(eInfo);
  assert.equal(eInfo.dir, 'E');
  assert.equal(eInfo.hasBack, false);
  assert.equal(eInfo.hasLeft, true);
  assert.equal(eInfo.hasRight, false);
  assert.ok(Math.abs(sampleWalkableElevation(eastState, 16, 15.501, eById) - ROAD_DECK_Y) < 0.02);
  assert.ok(Math.abs(sampleWalkableElevation(eastState, 16.499, 16, eById) - STONE_BRIDGE_DECK_Y) < 0.02);
});

test('Roadblocks (plain and onPlaza) detect bridge ramps and interpolate elevation across all variants and directions', () => {
  const dirs = [
    { dir: 'N' as const, dx: 0, dz: -1 },
    { dir: 'E' as const, dx: 1, dz: 0 },
    { dir: 'S' as const, dx: 0, dz: 1 },
    { dir: 'W' as const, dx: -1, dz: 0 },
  ];

  const makeDirState = (
    dir: 'N' | 'E' | 'S' | 'W',
    opts: { back?: boolean; left?: boolean; right?: boolean; plaza?: boolean },
  ) => {
    const state = createInitialGameState('tarraco');
    state.denarii = 50000;
    const cx = 20;
    const cz = 20;
    for (let z = cz - 5; z <= cz + 5; z++) {
      for (let x = cx - 5; x <= cx + 5; x++) {
        const t = state.tiles[tileIndex(x, z, state.gridSize)];
        t.buildingId = null;
        t.terrain = 'grass';
        t.elevation = 0;
      }
    }
    state.buildings = state.buildings.filter(
      (b) => b.x < cx - 5 || b.x > cx + 5 || b.z < cz - 5 || b.z > cz + 5,
    );

    const d = dirs.find((entry) => entry.dir === dir)!;
    // Left/right unit vectors relative to facing (dx, dz) toward bridge
    const rx = -d.dz;
    const rz = d.dx;
    const lx = d.dz;
    const lz = -d.dx;

    for (let step = 1; step <= 3; step++) {
      const bx = cx + d.dx * step;
      const bz = cz + d.dz * step;
      const t = state.tiles[tileIndex(bx, bz, state.gridSize)];
      t.terrain = 'water';
      t.elevation = -0.4;
      placeBuilding(state, 'bridge', bx, bz);
    }

    placeBuilding(state, 'road', cx, cz);
    if (opts.plaza) placeBuilding(state, 'plaza', cx, cz);
    placeBuilding(state, 'roadblock', cx, cz);
    if (opts.back) placeBuilding(state, 'road', cx - d.dx, cz - d.dz);
    if (opts.left) placeBuilding(state, 'road', cx + lx, cz + lz);
    if (opts.right) placeBuilding(state, 'road', cx + rx, cz + rz);

    const byId = new Map(state.buildings.map((b) => [b.id, b]));
    return { state, byId, cx, cz, d, rx, rz, lx, lz };
  };

  for (const onPlaza of [false, true]) {
    const startY = onPlaza ? PLAZA_DECK_Y : ROAD_DECK_Y;
    for (const dInfo of dirs) {
      // Straight
      const straight = makeDirState(dInfo.dir, { back: true, plaza: onPlaza });
      const sRamp = getRoadBridgeRampInfo(straight.state, straight.cx, straight.cz, straight.byId);
      assert.ok(sRamp, `straight/${dInfo.dir}/onPlaza=${onPlaza} should detect ramp`);
      assert.equal(sRamp.dir, dInfo.dir);
      assert.equal(sRamp.hasBack, true);
      assert.equal(sRamp.hasLeft, false);
      assert.equal(sRamp.hasRight, false);
      const sLow = sampleWalkableElevation(
        straight.state,
        straight.cx - straight.d.dx * 0.499,
        straight.cz - straight.d.dz * 0.499,
        straight.byId,
      );
      const sHigh = sampleWalkableElevation(
        straight.state,
        straight.cx + straight.d.dx * 0.499,
        straight.cz + straight.d.dz * 0.499,
        straight.byId,
      );
      assert.ok(Math.abs(sLow - startY) < 0.02, `straight/${dInfo.dir} low=${sLow} expected=${startY}`);
      assert.ok(Math.abs(sHigh - STONE_BRIDGE_DECK_Y) < 0.02, `straight/${dInfo.dir} high=${sHigh}`);

      // 90° L-Turn Right
      const turn = makeDirState(dInfo.dir, { right: true, plaza: onPlaza });
      const tRamp = getRoadBridgeRampInfo(turn.state, turn.cx, turn.cz, turn.byId);
      assert.ok(tRamp, `L-right/${dInfo.dir}/onPlaza=${onPlaza} should detect ramp`);
      assert.equal(tRamp.hasBack, false);
      assert.equal(tRamp.hasLeft, false);
      assert.equal(tRamp.hasRight, true);
      const tSide = sampleWalkableElevation(
        turn.state,
        turn.cx + turn.rx * 0.499,
        turn.cz + turn.rz * 0.499,
        turn.byId,
      );
      const tMid = sampleWalkableElevation(turn.state, turn.cx, turn.cz, turn.byId);
      assert.ok(Math.abs(tSide - startY) < 0.02, `L-right/${dInfo.dir} side=${tSide}`);
      assert.ok(tMid > startY + 0.25 && tMid < STONE_BRIDGE_DECK_Y - 0.25, `L-right/${dInfo.dir} mid=${tMid}`);

      // T-Junction (Back + Left)
      const tj = makeDirState(dInfo.dir, { back: true, left: true, plaza: onPlaza });
      const tjRamp = getRoadBridgeRampInfo(tj.state, tj.cx, tj.cz, tj.byId);
      assert.ok(tjRamp, `T-BL/${dInfo.dir}/onPlaza=${onPlaza} should detect ramp`);
      assert.equal(tjRamp.hasBack, true);
      assert.equal(tjRamp.hasLeft, true);
      assert.equal(tjRamp.hasRight, false);
      const tjHub = sampleWalkableElevation(tj.state, tj.cx, tj.cz, tj.byId);
      assert.ok(tjHub > startY + 0.15 && tjHub < STONE_BRIDGE_DECK_Y - 0.35, `T-BL/${dInfo.dir} hub=${tjHub}`);

      // 4-Way Crossroads
      const cross = makeDirState(dInfo.dir, { back: true, left: true, right: true, plaza: onPlaza });
      const cRamp = getRoadBridgeRampInfo(cross.state, cross.cx, cross.cz, cross.byId);
      assert.ok(cRamp, `cross/${dInfo.dir}/onPlaza=${onPlaza} should detect ramp`);
      assert.equal(cRamp.hasBack, true);
      assert.equal(cRamp.hasLeft, true);
      assert.equal(cRamp.hasRight, true);
      const cHigh = sampleWalkableElevation(
        cross.state,
        cross.cx + cross.d.dx * 0.499,
        cross.cz + cross.d.dz * 0.499,
        cross.byId,
      );
      assert.ok(Math.abs(cHigh - STONE_BRIDGE_DECK_Y) < 0.02, `cross/${dInfo.dir} high=${cHigh}`);
    }
  }
});

test('sampleOffsetWalkableElevation tracks cart, lion, and market helper offsets across headings and guards unbridged water', () => {
  const s = makeBridgeTestState();
  // Road west of E-W stone bridge at (16, 16) ramping East (+X) from x=15.5 -> 16.5
  placeBuilding(s, 'road', 15, 16);
  placeBuilding(s, 'road', 16, 16);
  placeBuilding(s, 'bridge', 17, 16);
  placeBuilding(s, 'bridge', 18, 16);
  placeBuilding(s, 'bridge', 19, 16);
  const byId = new Map(s.buildings.map((b) => [b.id, b]));

  const centerY = sampleWalkableElevation(s, 16.0, 16.0, byId);

  // Facing East (+X): yaw = Math.PI / 2 (dx=+1, dz=0)
  const yawE = Math.PI / 2;
  const cartUpY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawE, 0, 0.48, byId, centerY);
  const lionFrontUpY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawE, 0, -0.33, byId, centerY);
  const lionBackUpY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawE, 0, -0.55, byId, centerY);
  const helper1UpY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawE, -0.19, -0.44, byId, centerY);
  const helper2UpY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawE, 0.18, -0.62, byId, centerY);

  assert.ok(cartUpY > centerY + 0.15, `Uphill cart should rise above center (${cartUpY} vs ${centerY})`);
  assert.ok(lionFrontUpY < centerY - 0.10 && lionBackUpY < lionFrontUpY - 0.05, 'Uphill lion paws should step cleanly downward behind tamer');
  assert.ok(helper1UpY < centerY - 0.12 && helper2UpY < helper1UpY - 0.04, 'Uphill market helpers should step lower behind trader');

  // Facing West (-X): yaw = -Math.PI / 2 (going downhill)
  const yawW = -Math.PI / 2;
  const cartDownY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawW, 0, 0.48, byId, centerY);
  const helper2DownY = sampleOffsetWalkableElevation(s, 16.0, 16.0, yawW, 0.18, -0.62, byId, centerY);
  assert.ok(cartDownY < centerY - 0.15, `Downhill cart should drop below center (${cartDownY} vs ${centerY})`);
  assert.ok(helper2DownY > centerY + 0.15, `Downhill trailing helper should stay higher up ramp (${helper2DownY} vs ${centerY})`);

  // Water guard: on bridge tile (18, 16), unbridged water is North (z=15) and South (z=17).
  // A large sideways offset into water must safely fall back to centerY instead of plunging to water bed.
  const bridgeCenterY = sampleWalkableElevation(s, 18.0, 16.0, byId);
  const overWaterY = sampleOffsetWalkableElevation(s, 18.0, 16.0, yawE, -1.8, 0, byId, bridgeCenterY);
  assert.equal(overWaterY, bridgeCenterY, 'Unbridged water offset must safely fall back to walker center elevation');

  // Heading North (yaw = Math.PI) & South (yaw = 0) on N-S ramp
  const nsState = createInitialGameState('tarraco');
  nsState.denarii = 50000;
  for (let z = 14; z <= 19; z++) {
    for (let x = 19; x <= 21; x++) {
      const t = nsState.tiles[tileIndex(x, z, nsState.gridSize)];
      t.buildingId = null;
      t.terrain = z <= 16 ? 'water' : 'grass';
      t.elevation = z <= 16 ? -0.4 : 0;
    }
  }
  nsState.buildings = nsState.buildings.filter((b) => b.x < 19 || b.x > 21 || b.z < 14 || b.z > 19);
  placeBuilding(nsState, 'bridge', 20, 15);
  placeBuilding(nsState, 'bridge', 20, 16);
  placeBuilding(nsState, 'road', 20, 17);
  placeBuilding(nsState, 'road', 20, 18);
  const nsById = new Map(nsState.buildings.map((b) => [b.id, b]));
  const nsCenterY = sampleWalkableElevation(nsState, 20.0, 17.0, nsById);
  assert.ok(sampleOffsetWalkableElevation(nsState, 20.0, 17.0, Math.PI, 0, 0.48, nsById, nsCenterY) > nsCenterY + 0.15);
  assert.ok(sampleOffsetWalkableElevation(nsState, 20.0, 17.0, 0, 0, 0.48, nsById, nsCenterY) < nsCenterY - 0.15);
});
