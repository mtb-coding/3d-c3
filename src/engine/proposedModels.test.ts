import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { S } from './archHelpers';
import type { MaterialPalette } from './materials';
import {
  buildCoveredBridge2x1Mesh,
  buildCoveredBridge2x2Mesh,
  buildGarden2x1Mesh,
  buildGarden3x3Mesh,
  buildLowBridge2x1Mesh,
  buildLowBridge2x2Mesh,
  buildStoneBridge2x1Mesh,
  buildStoneBridge2x2Mesh,
} from './proposedModels';
import {
  COVERED_BRIDGE_DECK_Y,
  LOW_BRIDGE_DECK_Y,
  STONE_BRIDGE_DECK_Y,
} from './bridgeElevation';

function makeMockPalette(): MaterialPalette {
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  return new Proxy(
    {
      dispose: () => {
        for (const m of cache.values()) m.dispose();
      },
    } as unknown as MaterialPalette,
    {
      get(target, prop: string) {
        if (prop in target) return (target as unknown as Record<string, unknown>)[prop];
        let mat = cache.get(prop);
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({ color: 0xccbbaa });
          cache.set(prop, mat);
        }
        return mat;
      },
    },
  );
}

function inspectGroup(group: THREE.Group) {
  let meshCount = 0;
  let waterJetCount = 0;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshCount++;
      assert.ok(Number.isFinite(obj.position.x), 'mesh x finite');
      assert.ok(Number.isFinite(obj.position.y), 'mesh y finite');
      assert.ok(Number.isFinite(obj.position.z), 'mesh z finite');
    }
    if (obj.name === 'waterJet') waterJetCount++;
  });
  const size = new THREE.Vector3();
  box.getSize(size);
  return { meshCount, waterJetCount, box, size };
}

test('Proposed 2x1 and 3x3 Garden models fit exact footprints, sit flush on y=0, and include animated waterJets', () => {
  const mat = makeMockPalette();
  try {
    const g2x1 = buildGarden2x1Mesh(mat);
    const s2x1 = inspectGroup(g2x1);
    assert.ok(s2x1.meshCount >= 35, `2x1 garden should be rich composite geometry (got ${s2x1.meshCount})`);
    assert.equal(s2x1.waterJetCount, 2, '2x1 garden should have twin fountain waterJets');
    assert.ok(s2x1.box.min.y >= -0.01 && s2x1.box.min.y <= 0.02, `2x1 garden sits flush on y=0 (minY=${s2x1.box.min.y})`);
    assert.ok(s2x1.size.x > S * 1.85 && s2x1.size.x <= S * 2.02, `2x1 garden spans 2 tiles on X (sizeX=${s2x1.size.x})`);
    assert.ok(s2x1.size.z > S * 0.85 && s2x1.size.z <= S * 1.02, `2x1 garden spans 1 tile on Z (sizeZ=${s2x1.size.z})`);

    const g3x3 = buildGarden3x3Mesh(mat);
    const s3x3 = inspectGroup(g3x3);
    assert.ok(s3x3.meshCount >= 80, `3x3 garden should be rich composite geometry (got ${s3x3.meshCount})`);
    assert.equal(s3x3.waterJetCount, 4, '3x3 garden should have 4 moat fountain waterJets');
    assert.ok(s3x3.box.min.y >= -0.01 && s3x3.box.min.y <= 0.02, `3x3 garden sits flush on y=0 (minY=${s3x3.box.min.y})`);
    assert.ok(s3x3.size.x > S * 2.85 && s3x3.size.x <= S * 3.05, `3x3 garden spans 3 tiles on X (sizeX=${s3x3.size.x})`);
    assert.ok(s3x3.size.z > S * 2.85 && s3x3.size.z <= S * 3.05, `3x3 garden spans 3 tiles on Z (sizeZ=${s3x3.size.z})`);
  } finally {
    mat.dispose();
  }
});

test('Proposed 2x2 Bridge models match exact 2*S longitudinal span and deck top Y constants', () => {
  const mat = makeMockPalette();
  try {
    const low = buildLowBridge2x2Mesh(mat);
    const sLow = inspectGroup(low);
    assert.ok(sLow.meshCount >= 55, `2x2 low bridge should be rich composite geometry (got ${sLow.meshCount})`);
    assert.ok(Math.abs(sLow.size.z - S * 2) <= 0.08, `2x2 low bridge Z span flush with 2*S (${sLow.size.z})`);
    assert.ok(sLow.size.x > S * 1.65 && sLow.size.x <= S * 2.05, `2x2 low bridge spans 2 lanes on X (${sLow.size.x})`);
    // Check plank deck top matches LOW_BRIDGE_DECK_Y and no pilings poke through the deck
    let foundLowDeck = false;
    low.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        if (Math.abs(o.position.y - (LOW_BRIDGE_DECK_Y - 0.045)) < 0.002) {
          foundLowDeck = true;
        }
        if ((o as THREE.Mesh).geometry.type === 'CylinderGeometry') {
          const b = new THREE.Box3().setFromObject(o);
          const cx = (b.min.x + b.max.x) * 0.5;
          if (Math.abs(cx) < 1.85) {
            assert.ok(
              b.max.y <= LOW_BRIDGE_DECK_Y - 0.05,
              `Timber piling must stay strictly below plank deck (maxY=${b.max.y})`,
            );
          }
        }
      }
    });
    assert.equal(foundLowDeck, true, '2x2 low bridge planks must top out at LOW_BRIDGE_DECK_Y');

    const stone = buildStoneBridge2x2Mesh(mat);
    const sStone = inspectGroup(stone);
    assert.ok(sStone.meshCount >= 55, `2x2 stone bridge should be rich composite geometry (got ${sStone.meshCount})`);
    assert.ok(Math.abs(sStone.size.z - S * 2) <= 0.08, `2x2 stone bridge Z span flush with 2*S (${sStone.size.z})`);
    let foundStoneDeck = false;
    stone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && Math.abs(o.position.y - (STONE_BRIDGE_DECK_Y - 0.04)) < 0.002) {
        foundStoneDeck = true;
      }
    });
    assert.equal(foundStoneDeck, true, '2x2 stone bridge carriageway must top out at STONE_BRIDGE_DECK_Y');

    const covered = buildCoveredBridge2x2Mesh(mat);
    const sCovered = inspectGroup(covered);
    assert.ok(sCovered.meshCount >= 80, `2x2 covered bridge should be rich composite geometry (got ${sCovered.meshCount})`);
    assert.ok(Math.abs(sCovered.size.z - S * 2) <= 0.08, `2x2 covered bridge Z span flush with 2*S (${sCovered.size.z})`);
    let foundCoveredDeck = false;
    covered.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && Math.abs(o.position.y - (COVERED_BRIDGE_DECK_Y - 0.015)) < 0.002) {
        foundCoveredDeck = true;
      }
    });
    assert.equal(foundCoveredDeck, true, '2x2 covered bridge deck must top out at COVERED_BRIDGE_DECK_Y');
  } finally {
    mat.dispose();
  }
});

test('Proposed 2x1 Half-Length Bridge models match exact S span, 2-lane width, and exact 2x2 deck Y constants', () => {
  const mat = makeMockPalette();
  try {
    const low = buildLowBridge2x1Mesh(mat);
    const sLow = inspectGroup(low);
    assert.ok(sLow.meshCount >= 35, `2x1 low bridge should be rich composite geometry (got ${sLow.meshCount})`);
    assert.ok(Math.abs(sLow.size.z - S) <= 0.08, `2x1 low bridge Z span flush with S (${sLow.size.z})`);
    assert.ok(sLow.size.x > S * 1.65 && sLow.size.x <= S * 2.05, `2x1 low bridge spans 2 lanes on X (${sLow.size.x})`);
    let foundLowDeck = false;
    low.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        if (Math.abs(o.position.y - (LOW_BRIDGE_DECK_Y - 0.045)) < 0.002) foundLowDeck = true;
        if ((o as THREE.Mesh).geometry.type === 'CylinderGeometry') {
          const b = new THREE.Box3().setFromObject(o);
          const cx = (b.min.x + b.max.x) * 0.5;
          if (Math.abs(cx) < 1.85) {
            assert.ok(b.max.y <= LOW_BRIDGE_DECK_Y - 0.05, `2x1 timber piling must stay strictly below deck (${b.max.y})`);
          }
        }
      }
    });
    assert.equal(foundLowDeck, true, '2x1 low bridge planks must top out at LOW_BRIDGE_DECK_Y');

    const stone = buildStoneBridge2x1Mesh(mat);
    const sStone = inspectGroup(stone);
    assert.ok(sStone.meshCount >= 35, `2x1 stone bridge should be rich composite geometry (got ${sStone.meshCount})`);
    assert.ok(Math.abs(sStone.size.z - S) <= 0.08, `2x1 stone bridge Z span flush with S (${sStone.size.z})`);
    let foundStoneDeck = false;
    stone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && Math.abs(o.position.y - (STONE_BRIDGE_DECK_Y - 0.04)) < 0.002) {
        foundStoneDeck = true;
      }
    });
    assert.equal(foundStoneDeck, true, '2x1 stone bridge carriageway must top out at STONE_BRIDGE_DECK_Y');

    const covered = buildCoveredBridge2x1Mesh(mat);
    const sCovered = inspectGroup(covered);
    assert.ok(sCovered.meshCount >= 55, `2x1 covered bridge should be rich composite geometry (got ${sCovered.meshCount})`);
    assert.ok(Math.abs(sCovered.size.z - S) <= 0.08, `2x1 covered bridge Z span flush with S (${sCovered.size.z})`);
    let foundCoveredDeck = false;
    covered.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && Math.abs(o.position.y - (COVERED_BRIDGE_DECK_Y - 0.015)) < 0.002) {
        foundCoveredDeck = true;
      }
    });
    assert.equal(foundCoveredDeck, true, '2x1 covered bridge deck must top out at COVERED_BRIDGE_DECK_Y');
  } finally {
    mat.dispose();
  }
});
