import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AnimalKind } from '../game/types';
import { createAnimalMesh, createSculptedLionMesh } from './animalMeshes';

const ALL_KINDS: AnimalKind[] = ['sheep', 'deer', 'boar', 'wolf', 'gazelle'];

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshes.push(obj);
      const pos = obj.geometry.attributes.position;
      assert.ok(pos && pos.count > 0);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      }
    }
  });
  return meshes;
}

describe('Procedural 3D animal and lion meshes', () => {
  it('builds sculpted hip-pivoted wildlife with tailGroup, contactShadow, and shared cached geometries for all 5 AnimalKinds', () => {
    for (const kind of ALL_KINDS) {
      const a = createAnimalMesh(kind);
      const b = createAnimalMesh(kind);

      assert.equal(a.userData.kind, kind);
      assert.equal(a.userData.sharedGeometries, true, `${kind} must mark sharedGeometries = true`);

      for (const nodeName of ['animalBody', 'contactShadow', 'headGroup', 'tailGroup']) {
        assert.ok(a.getObjectByName(nodeName), `${kind} must include ${nodeName}`);
      }

      for (const legName of ['legFL', 'legFR', 'legBL', 'legBR']) {
        const leg = a.getObjectByName(legName);
        assert.ok(leg instanceof THREE.Group, `${kind} ${legName} must be a hip-pivoted Group`);
        let legMeshes = 0;
        leg!.traverse((obj) => {
          if (obj instanceof THREE.Mesh) legMeshes++;
        });
        assert.ok(legMeshes >= 3, `${kind} ${legName} must include upper, lower, and hoof/paw (>=3 meshes, got ${legMeshes})`);
      }

      const meshesA = collectMeshes(a);
      const meshesB = collectMeshes(b);
      assert.equal(meshesA.length, meshesB.length);
      for (let i = 0; i < meshesA.length; i++) {
        assert.equal(meshesA[i].geometry, meshesB[i].geometry, `${kind} mesh ${i} must reuse cached BufferGeometry`);
      }
    }
  });

  it('builds unified sculpted Roman lions with shared/fresh geometry modes and standing/lounging poses', () => {
    const sharedA = createSculptedLionMesh({ scale: 0.8, sharedGeos: true, pose: 'standing' });
    const sharedB = createSculptedLionMesh({ scale: 1.0, sharedGeos: true, pose: 'standing' });
    assert.equal(sharedA.userData.sharedGeometries, true);
    assert.equal(sharedB.userData.sharedGeometries, true);

    for (const nodeName of ['animalBody', 'lionLegFL', 'lionLegFR', 'lionLegBL', 'lionLegBR', 'lionHead', 'lionTail']) {
      assert.ok(sharedA.getObjectByName(nodeName), `sculpted lion must include ${nodeName}`);
    }

    const meshesA = collectMeshes(sharedA);
    const meshesB = collectMeshes(sharedB);
    assert.ok(meshesA.length >= 18, `sculpted lion must have >=18 meshes, got ${meshesA.length}`);
    assert.equal(meshesA.length, meshesB.length);
    for (let i = 0; i < meshesA.length; i++) {
      assert.equal(meshesA[i].geometry, meshesB[i].geometry, `shared lion mesh ${i} must reuse geometry`);
    }

    const freshA = createSculptedLionMesh({ sharedGeos: false, pose: 'standing' });
    const freshB = createSculptedLionMesh({ sharedGeos: false, pose: 'lounging' });
    assert.equal(Boolean(freshA.userData.sharedGeometries), false);
    assert.equal(Boolean(freshB.userData.sharedGeometries), false);

    const freshMeshesA = collectMeshes(freshA);
    const freshMeshesB = collectMeshes(freshB);
    assert.equal(freshMeshesA.length, freshMeshesB.length);
    assert.notEqual(freshMeshesA[0].geometry, freshMeshesB[0].geometry, 'sharedGeos: false must allocate independent BufferGeometries');

    // Standing vs lounging poses must produce distinct leg & head orientations
    assert.notEqual(
      freshA.getObjectByName('lionLegFL')!.rotation.x,
      freshB.getObjectByName('lionLegFL')!.rotation.x,
      'lounging pose must extend front legs forward',
    );
    assert.notEqual(
      freshA.getObjectByName('lionHead')!.rotation.y,
      freshB.getObjectByName('lionHead')!.rotation.y,
      'lounging pose must turn head slightly',
    );
  });
});
