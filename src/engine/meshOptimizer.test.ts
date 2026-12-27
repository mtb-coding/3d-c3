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
});
