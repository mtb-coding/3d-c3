import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBorderRockVariant,
  computeBorderTreeVariant,
  computeRockVariant,
  computeTreeVariant,
} from './terrainProps';

describe('Deterministic terrain prop spatial seeding', () => {
  it('computes identical tree variants from (tx, tz, subSlot) regardless of neighboring removals', () => {
    const a1 = computeTreeVariant(12, 34, 0, 'mediterranean');
    const a2 = computeTreeVariant(12, 34, 0, 'mediterranean');
    const b = computeTreeVariant(12, 34, 1, 'mediterranean');
    assert.deepEqual(a1, a2);
    assert.notDeepEqual(a1, b, 'Different sub-slots on same tile should vary');

    const cypressSeen = new Set<boolean>();
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 4; z++) {
        cypressSeen.add(computeTreeVariant(x, z, 0, 'mediterranean').isCypress);
      }
    }
    assert.equal(cypressSeen.size, 2, 'Mediterranean forests should include both cypress and pine trees');
    assert.equal(computeTreeVariant(5, 5, 0, 'northern').isCypress, false);
    assert.equal(computeTreeVariant(5, 5, 0, 'arid').isCypress, false);
  });

  it('computes stable rock and border variants keyed solely on coordinates or sample index', () => {
    assert.deepEqual(computeRockVariant(7, 9), computeRockVariant(7, 9));
    assert.notDeepEqual(computeRockVariant(7, 9), computeRockVariant(8, 9));
    assert.deepEqual(computeBorderTreeVariant(42, 'mediterranean'), computeBorderTreeVariant(42, 'mediterranean'));
    assert.deepEqual(computeBorderRockVariant(42), computeBorderRockVariant(42));
  });
});
