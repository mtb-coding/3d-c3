import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AnimalKind } from '../game/types';
import { createAnimalMesh } from './animalMeshes';

const ALL_KINDS: AnimalKind[] = ['sheep', 'deer', 'boar', 'wolf', 'gazelle'];

describe('Procedural 3D animal meshes', () => {
  it('builds valid non-NaN groups with named limbs and shared cached geometries for all 5 AnimalKinds', () => {
    for (const kind of ALL_KINDS) {
      const a = createAnimalMesh(kind);
      const b = createAnimalMesh(kind);

      assert.equal(a.userData.kind, kind);
      assert.equal(a.userData.sharedGeometries, true, `${kind} must mark sharedGeometries = true`);

      for (const nodeName of ['legFL', 'legFR', 'legBL', 'legBR', 'headGroup']) {
        assert.ok(a.getObjectByName(nodeName), `${kind} must include ${nodeName}`);
      }

      const geosA: THREE.BufferGeometry[] = [];
      const geosB: THREE.BufferGeometry[] = [];
      a.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          geosA.push(obj.geometry);
          const pos = obj.geometry.attributes.position;
          assert.ok(pos && pos.count > 0);
          for (let i = 0; i < pos.count; i++) {
            assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
          }
        }
      });
      b.traverse((obj) => {
        if (obj instanceof THREE.Mesh) geosB.push(obj.geometry);
      });

      assert.equal(geosA.length, geosB.length);
      for (let i = 0; i < geosA.length; i++) {
        assert.equal(geosA[i], geosB[i], `${kind} mesh ${i} must reuse cached BufferGeometry`);
      }
    }
  });
});
