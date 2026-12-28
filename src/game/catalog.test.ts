import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDINGS,
  BUILDING_CATEGORIES,
  createInitialTradeCities,
  DILEMMA_TEMPLATES,
  FESTIVAL_TIERS,
  FESTIVAL_TIER_ORDER,
  FOOD_RESOURCES,
  HOUSING_TIERS,
  MAX_HOUSING_TIER,
  RESOURCES,
  SCENARIOS,
} from './catalog';
import { FIREPROOF_BUILDINGS } from './simulation';
import type { BuildingType, ResourceId } from './types';

describe('Game catalog invariants', () => {
  it('defines valid catalog entries for all 64 BuildingTypes and aligns FIREPROOF_BUILDINGS with fireRiskRate === 0', () => {
    const keys = Object.keys(BUILDINGS) as BuildingType[];
    assert.equal(keys.length, 64);
    const validCategories = new Set(BUILDING_CATEGORIES.map((c) => c.id));

    for (const type of keys) {
      const def = BUILDINGS[type];
      assert.ok(def.name.length > 0, `${type} must have a name`);
      assert.ok(def.cost >= 0, `${type} cost must be >= 0`);
      assert.ok(Number.isInteger(def.footprint ?? 1) && (def.footprint ?? 1) >= 1, `${type} footprint must be >= 1`);
      assert.ok(validCategories.has(def.category), `${type} category "${def.category}" must be valid`);
      assert.ok(def.fireRiskRate >= 0, `${type} fireRiskRate must be >= 0`);
      if (FIREPROOF_BUILDINGS.has(type)) {
        assert.equal(def.fireRiskRate, 0, `Fireproof building ${type} must have fireRiskRate === 0`);
      }
    }
    assert.equal(BUILDINGS.gatehouse.fireRiskRate, 0, 'gatehouse must have fireRiskRate === 0');
    assert.equal(BUILDINGS.ballista_tower.fireRiskRate, 0, 'ballista_tower must have fireRiskRate === 0');
    assert.equal(BUILDINGS.ballista_tower.footprint, 2, 'ballista_tower must have footprint 2');
    assert.ok(
      BUILDINGS.watchtower.cost < BUILDINGS.ballista_tower.cost,
      '1×1 watchtower must cost less than 2×2 ballista_tower',
    );
    assert.equal(BUILDINGS.granary.storageCapacity, 240, 'granary storageCapacity must be 240');
    assert.equal(BUILDINGS.warehouse.storageCapacity, 270, 'warehouse storageCapacity must be 270');
  });

  it('matches FOOD_RESOURCES exactly with RESOURCES[id].isFood', () => {
    const expectedFoods = (Object.keys(RESOURCES) as ResourceId[]).filter((r) => RESOURCES[r].isFood).sort();
    assert.deepEqual([...FOOD_RESOURCES].sort(), expectedFoods);
  });

  it('keeps HOUSING_TIERS tax, desirability, and per-class resident capacities monotonic across tiers 1..12', () => {
    assert.equal(HOUSING_TIERS.length, MAX_HOUSING_TIER);
    assert.equal(MAX_HOUSING_TIER, 12);
    for (let i = 0; i < HOUSING_TIERS.length; i++) {
      assert.equal(HOUSING_TIERS[i].tier, i + 1);
      if (i > 0) {
        assert.ok(
          HOUSING_TIERS[i].taxPerMonth > HOUSING_TIERS[i - 1].taxPerMonth,
          `Tier ${i + 1} taxPerMonth must exceed tier ${i}`,
        );
        assert.ok(
          HOUSING_TIERS[i].minDesirability >= HOUSING_TIERS[i - 1].minDesirability,
          `Tier ${i + 1} minDesirability must be >= tier ${i}`,
        );
        // Plebeian apartments (1..9) and low-density Patrician villas (10..12) each scale monotonically
        if (i !== 9) {
          assert.ok(
            HOUSING_TIERS[i].maxResidents > HOUSING_TIERS[i - 1].maxResidents,
            `Tier ${i + 1} maxResidents must exceed tier ${i}`,
          );
        }
      }
    }
  });

  it('creates 8 non-self trade partners for all 5 scenarios including alexandria_nova swapping alexandria for tarraco', () => {
    assert.equal(SCENARIOS.length, 5);
    for (const s of SCENARIOS) {
      const partners = createInitialTradeCities(s.id);
      assert.equal(partners.length, 8, `${s.id} should have 8 trade partners`);
      const ids = new Set(partners.map((p) => p.id));
      assert.equal(ids.size, 8, `${s.id} trade partners must be unique`);
      assert.equal(ids.has(s.id), false, `${s.id} must not trade with itself`);
      if (s.id === 'alexandria_nova') {
        assert.equal(ids.has('alexandria'), false, 'alexandria_nova must replace alexandria');
        assert.equal(ids.has('tarraco'), true, 'alexandria_nova must include tarraco');
      }
    }
  });

  it('orders FESTIVAL_TIERS monotonically and keeps DILEMMA_TEMPLATES well-formed', () => {
    assert.deepEqual(FESTIVAL_TIER_ORDER, ['small', 'large', 'grand']);
    assert.ok(FESTIVAL_TIERS.small.cost < FESTIVAL_TIERS.large.cost);
    assert.ok(FESTIVAL_TIERS.large.cost < FESTIVAL_TIERS.grand.cost);
    assert.ok(FESTIVAL_TIERS.grand.wineCost > 0);
    assert.ok(FESTIVAL_TIERS.small.moodGain < FESTIVAL_TIERS.grand.moodGain);

    assert.ok(DILEMMA_TEMPLATES.length >= 1);
    for (const d of DILEMMA_TEMPLATES) {
      assert.ok(d.title.length > 0);
      assert.ok(d.choices.length >= 2, `Dilemma "${d.title}" must have >= 2 choices`);
      for (const c of d.choices) {
        assert.ok(c.id.length > 0 && c.label.length > 0);
      }
    }
  });
});
