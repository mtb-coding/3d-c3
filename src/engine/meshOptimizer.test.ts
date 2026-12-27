import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BUILDINGS } from '../game/catalog';
import type { BuildingType } from '../game/types';
import { createAlertBeacon, createBuildingMesh, createFireIndicator } from './buildingMeshes';
import {
  buildMergedChunkGroup,
  disposeStaticBuckets,
  extractBuildingRenderData,
} from './meshOptimizer';
import type { MaterialPalette } from './materials';

function createHeadlessPalette(): MaterialPalette {
  const mk = (color: number) => new THREE.MeshStandardMaterial({ color });
  return {
    travertine: mk(0xd8ccb5),
    marble: mk(0xf0eadf),
    stuccoWarm: mk(0xdfb888),
    stuccoCream: mk(0xeee2cc),
    terracotta: mk(0xc46039),
    terracottaDark: mk(0x8c3c22),
    timber: mk(0x885c37),
    timberDark: mk(0x4f3520),
    stoneDark: mk(0x6e6a62),
    roadStone: mk(0x8f887b),
    gold: mk(0xe0b646),
    bronze: mk(0x9b743c),
    crimson: mk(0xa82a2a),
    clothCream: mk(0xf4ead8),
    waterPool: mk(0x3ba3c4),
    wheatGold: mk(0xdcb448),
    foliageOlive: mk(0x607a44),
    foliageCypress: mk(0x3a5b32),
    vinePurple: mk(0x6e3768),
    ironMetal: mk(0x525a63),
    clayEarth: mk(0xb85f3c),
    sandArena: mk(0xdcc292),
    fireGlow: mk(0xff6b21),
    windowDark: mk(0x221d18),
    brickRed: mk(0xa84f37),
    plasterOchre: mk(0xd49a52),
    copperPatina: mk(0x4c8273),
    timberPlank: mk(0x996d3f),
    coalDark: mk(0x2a2826),
    canvasBlue: mk(0x2c5c84),
    canvasGold: mk(0xcf9b38),
    contactShadow: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    buildingShadow: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    grassTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    fertileTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    sandTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    roadTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    terrainGrainTex: new THREE.Texture() as unknown as THREE.CanvasTexture,
    dispose: () => {},
  };
}

describe('Spatial chunk mesh optimizer', () => {
  const mat = createHeadlessPalette();

  it('extracts static geometry buckets cleanly for all 63 building types', () => {
    const types = Object.keys(BUILDINGS) as BuildingType[];
    assert.equal(types.length, 63);

    for (const type of types) {
      const fp = BUILDINGS[type].footprint ?? 1;
      const g = createBuildingMesh(type, mat, type === 'house' ? 9 : 1, 'jupiter', 5, 0.8, fp, 3, {
        watered: true,
        hasAqueduct: false,
      });
      const data = extractBuildingRenderData(g);
      assert.ok(data.staticBuckets.length >= 1, `${type} should produce >= 1 static geometry bucket`);
      for (const b of data.staticBuckets) {
        assert.ok(b.geometry.boundingSphere && Number.isFinite(b.geometry.boundingSphere.radius));
      }
      if (type === 'senate') {
        assert.ok(data.staticBuckets.length <= 28, `senate buckets should be <= 28 (vs 321 raw), got ${data.staticBuckets.length}`);
      }
      if (type === 'house') {
        assert.ok(data.staticBuckets.length <= 15, `house T9 buckets should be <= 15, got ${data.staticBuckets.length}`);
      }
      if (type === 'road') {
        assert.ok(data.staticBuckets.length <= 3, `straight road buckets should be <= 3, got ${data.staticBuckets.length}`);
      }
      disposeStaticBuckets(data.staticBuckets);
    }
  });

  it('preserves animated subtrees and userData inside dynamicGroup', () => {
    const ftn = createBuildingMesh('fountain', mat, 1, undefined, 0, 0, 1, 0, { watered: true });
    ftn.add(createFireIndicator(mat, 1));
    ftn.add(createAlertBeacon('crime', mat, 1));
    const ftnData = extractBuildingRenderData(ftn);
    assert.ok(ftnData.dynamicGroup?.getObjectByName('waterJet'));
    assert.ok(ftnData.dynamicGroup?.getObjectByName('fire_fx'));
    assert.ok(ftnData.dynamicGroup?.getObjectByName('alert_beacon'));
    disposeStaticBuckets(ftnData.staticBuckets);

    const wheat = createBuildingMesh('wheat_farm', mat, 1, undefined, 0, 0, BUILDINGS.wheat_farm.footprint ?? 3);
    const wheatData = extractBuildingRenderData(wheat);
    const cropGrowth = wheatData.dynamicGroup?.getObjectByName('cropGrowth');
    assert.ok(cropGrowth && cropGrowth.userData.cropMat instanceof THREE.Material);
    disposeStaticBuckets(wheatData.staticBuckets);

    const orchard = createBuildingMesh('fruit_orchard', mat, 1, undefined, 0, 0, BUILDINGS.fruit_orchard.footprint ?? 3);
    const orchardData = extractBuildingRenderData(orchard);
    assert.ok(orchardData.dynamicGroup?.getObjectByName('cropBlossoms'));
    assert.ok(orchardData.dynamicGroup?.getObjectByName('cropBasketFill'));
    const cropFruits = orchardData.dynamicGroup?.getObjectByName('cropFruits');
    assert.ok(cropFruits && cropFruits.userData.fruitMat instanceof THREE.Material);
    disposeStaticBuckets(orchardData.staticBuckets);

    const colosseum = createBuildingMesh('colosseum', mat, 1, undefined, 0, 0, BUILDINGS.colosseum.footprint ?? 5);
    const colData = extractBuildingRenderData(colosseum);
    const venueShow = colData.dynamicGroup?.getObjectByName('venueShow');
    assert.ok(venueShow);
    assert.ok(venueShow.getObjectByName('venueGladiators'));
    assert.ok(venueShow.getObjectByName('venueLions'));
    assert.ok(venueShow.getObjectByName('venueCrowd'));
    disposeStaticBuckets(colData.staticBuckets);

    const theater = createBuildingMesh('theater', mat, 1, undefined, 0, 0, BUILDINGS.theater.footprint ?? 3);
    const thData = extractBuildingRenderData(theater);
    assert.ok(thData.dynamicGroup?.getObjectByName('venueShow')?.getObjectByName('venueActors'));
    disposeStaticBuckets(thData.staticBuckets);

    const roadblock = createBuildingMesh('roadblock', mat, 1, undefined, 0, 0, 1);
    const rbData = extractBuildingRenderData(roadblock);
    assert.ok(rbData.staticBuckets.length >= 1, 'roadblock should retain static pier/road buckets');
    const rbArm = rbData.dynamicGroup?.getObjectByName('roadblockArm');
    assert.ok(rbArm, 'roadblockArm must be preserved in dynamicGroup');
    assert.ok(Math.abs(rbArm.position.x - -0.54) < 1e-4 && Math.abs(rbArm.position.y - 0.58) < 1e-4, 'roadblockArm pivot must stay at left pier hinge');
    disposeStaticBuckets(rbData.staticBuckets);

    for (const [connMask, expectedArms, label] of [
      [11, 3, 'T-intersection'],
      [15, 4, '4-way crossroads'],
    ] as const) {
      const m = createBuildingMesh('roadblock', mat, 1, undefined, connMask, 0, 1);
      const d = extractBuildingRenderData(m);
      assert.ok(d.staticBuckets.length >= 1, `${label} roadblock should retain static buckets`);
      let foundArms = 0;
      d.dynamicGroup?.traverse((o) => {
        if (o.name === 'roadblockArm') foundArms++;
      });
      assert.equal(foundArms, expectedArms, `${label} roadblock must preserve ${expectedArms} roadblockArm nodes in dynamicGroup`);
      disposeStaticBuckets(d.staticBuckets);
    }
  });

  it('merges 12 buildings into a single spatial chunk with valid bounding spheres', () => {
    const items = [];
    let individualBucketSum = 0;
    for (let i = 0; i < 12; i++) {
      const type: BuildingType = i % 3 === 0 ? 'house' : i % 3 === 1 ? 'road' : 'wall';
      const g = createBuildingMesh(type, mat, type === 'house' ? 5 : 1, undefined, type === 'road' ? 5 : 10, 0, 1);
      const data = extractBuildingRenderData(g);
      individualBucketSum += data.staticBuckets.length;
      const matrix = new THREE.Matrix4().makeTranslation(i * 2.4, 0, (i % 4) * 2.4);
      items.push({ buckets: data.staticBuckets, matrix });
    }

    const chunk = buildMergedChunkGroup(items);
    assert.ok(chunk.children.length < individualBucketSum, `Expected chunk meshes (${chunk.children.length}) < individual sum (${individualBucketSum})`);
    for (const child of chunk.children) {
      assert.ok(child instanceof THREE.Mesh);
      assert.ok(child.geometry.boundingSphere && child.geometry.boundingSphere.radius > 0 && Number.isFinite(child.geometry.boundingSphere.radius));
    }
    for (const item of items) {
      disposeStaticBuckets(item.buckets);
    }
  });

  it('extracts valid static buckets for curved L-turn and T-junction bridge approach ramps', () => {
    const configs = [
      {
        label: 'L-turn left',
        connMask: 9,
        bridgeRamp: { dir: 'N' as const, targetDeckY: 1.03, baseGroundY: 0, bridgeType: 'bridge' as const, hasBack: false, hasLeft: true, hasRight: false },
      },
      {
        label: 'L-turn right',
        connMask: 3,
        bridgeRamp: { dir: 'N' as const, targetDeckY: 0.505, baseGroundY: 0, bridgeType: 'low_bridge' as const, hasBack: false, hasLeft: false, hasRight: true },
      },
      {
        label: 'T-junction back+right',
        connMask: 7,
        bridgeRamp: { dir: 'N' as const, targetDeckY: 1.06, baseGroundY: 0, bridgeType: 'covered_bridge' as const, hasBack: true, hasLeft: false, hasRight: true },
      },
      {
        label: '4-way crossroads',
        connMask: 15,
        bridgeRamp: { dir: 'N' as const, targetDeckY: 1.03, baseGroundY: 0, bridgeType: 'bridge' as const, hasBack: true, hasLeft: true, hasRight: true },
      },
    ];
    for (const cfg of configs) {
      const g = createBuildingMesh('road', mat, 1, undefined, cfg.connMask, 0, 1, 0, {
        bridgeRamp: cfg.bridgeRamp,
      });
      const data = extractBuildingRenderData(g);
      assert.ok(data.staticBuckets.length >= 2, `${cfg.label} should emit multiple static material buckets`);
      for (const b of data.staticBuckets) {
        assert.ok(b.geometry.boundingSphere && Number.isFinite(b.geometry.boundingSphere.radius));
      }
      disposeStaticBuckets(data.staticBuckets);
    }
  });

  it('preserves YXZ Euler order and upward open swing for all flat and bridge-ramp roadblockArm nodes', () => {
    const assertArmsSwingProperly = (label: string, group: THREE.Group, expectedCount: number) => {
      const data = extractBuildingRenderData(group);
      const dyn = data.dynamicGroup;
      assert.ok(dyn, `${label} must produce dynamicGroup`);
      const arms: THREE.Object3D[] = [];
      dyn.traverse((o) => {
        if (o.name === 'roadblockArm') arms.push(o);
      });
      assert.equal(arms.length, expectedCount, `${label} expected ${expectedCount} roadblockArm(s), got ${arms.length}`);

      const hinge = new THREE.Vector3();
      const tip = new THREE.Vector3();
      for (let idx = 0; idx < arms.length; idx++) {
        const arm = arms[idx];
        assert.equal(arm.rotation.order, 'YXZ', `${label}[${idx}] must use YXZ Euler order`);
        assert.ok(Math.abs(arm.rotation.x) < 1e-4, `${label}[${idx}] flipped rx=${arm.rotation.x}`);

        let maxLocalX = 0;
        for (const ch of arm.children) {
          if (ch instanceof THREE.Mesh && ch.position.x > maxLocalX) maxLocalX = ch.position.x;
        }
        assert.ok(maxLocalX > 0.5, `${label}[${idx}] expected positive boom span, got ${maxLocalX}`);

        // Closed state: horizontal boom strictly inside tile bounds
        arm.rotation.z = 0;
        dyn.updateMatrixWorld(true);
        hinge.set(0, 0, 0).applyMatrix4(arm.matrixWorld);
        tip.set(maxLocalX, 0, 0).applyMatrix4(arm.matrixWorld);
        assert.ok(Math.abs(tip.y - hinge.y) < 1e-4, `${label}[${idx}] closed arm not horizontal: dy=${tip.y - hinge.y}`);
        assert.ok(
          tip.x >= -1.22 && tip.x <= 1.22 && tip.z >= -1.22 && tip.z <= 1.22,
          `${label}[${idx}] closed tip outside tile bounds: (${tip.x.toFixed(3)}, ${tip.z.toFixed(3)})`,
        );

        // Open state: swings strictly upward
        arm.rotation.z = Math.PI * 0.44;
        dyn.updateMatrixWorld(true);
        hinge.set(0, 0, 0).applyMatrix4(arm.matrixWorld);
        tip.set(maxLocalX, 0, 0).applyMatrix4(arm.matrixWorld);
        assert.ok(tip.y > hinge.y + 0.5, `${label}[${idx}] open arm did not swing upward: dy=${(tip.y - hinge.y).toFixed(3)}`);
      }
      disposeStaticBuckets(data.staticBuckets);
    };

    // Flat roadblocks including |yaw| > PI/2 (South arm & NW/SW turns)
    const flatCases: [number, number, string][] = [
      [3, 1, 'flat-turn-NE'],
      [6, 1, 'flat-turn-ES'],
      [12, 1, 'flat-turn-SW'],
      [9, 1, 'flat-turn-WN'],
      [7, 3, 'flat-T-NES'],
      [14, 3, 'flat-T-ESW'],
      [13, 3, 'flat-T-SWN'],
      [11, 3, 'flat-T-WNE'],
      [15, 4, 'flat-crossroads'],
    ];
    for (const [mask, expected, label] of flatCases) {
      assertArmsSwingProperly(label, createBuildingMesh('roadblock', mat, 1, undefined, mask, 0, 1), expected);
    }

    // Bridge-ramp roadblocks across all 4 cardinal directions
    const rampVariants = [
      { label: 'straight', hasBack: true, hasLeft: false, hasRight: false, expected: 1 },
      { label: 'L-left', hasBack: false, hasLeft: true, hasRight: false, expected: 1 },
      { label: 'L-right', hasBack: false, hasLeft: false, hasRight: true, expected: 1 },
      { label: 'T-back-right', hasBack: true, hasLeft: false, hasRight: true, expected: 3 },
      { label: 'crossroads', hasBack: true, hasLeft: true, hasRight: true, expected: 4 },
    ];
    for (const dir of ['N', 'E', 'S', 'W'] as const) {
      for (const v of rampVariants) {
        const g = createBuildingMesh('roadblock', mat, 1, undefined, 0, 0, 1, 0, {
          bridgeRamp: {
            dir,
            targetDeckY: 1.03,
            baseGroundY: 0,
            bridgeType: 'bridge',
            hasBack: v.hasBack,
            hasLeft: v.hasLeft,
            hasRight: v.hasRight,
          },
        });
        assertArmsSwingProperly(`ramp/${dir}/${v.label}`, g, v.expected);
      }
    }
  });
});
