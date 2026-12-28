import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDINGS,
  BUILDING_CATEGORIES,
  computeGeographicRouteType,
  createInitialTradeCities,
  createSandboxProvinceAndTradeCities,
  DILEMMA_TEMPLATES,
  FESTIVAL_TIERS,
  FESTIVAL_TIER_ORDER,
  FOOD_RESOURCES,
  HOUSING_TIERS,
  MAX_HOUSING_TIER,
  RESOURCES,
  ROMAN_CITIES,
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

  it('validates ROMAN_CITIES uniqueness, geographic route types, spacing, and decorative distant cities', () => {
    const ids = new Set(ROMAN_CITIES.map((c) => c.id));
    assert.equal(ids.size, ROMAN_CITIES.length, 'ROMAN_CITIES ids must be unique');
    assert.ok(ROMAN_CITIES.length >= 30);
    for (const biome of ['mediterranean', 'northern', 'arid'] as const) {
      assert.ok(
        ROMAN_CITIES.filter((c) => c.id !== 'rome' && c.biome === biome).length >= 7,
        `${biome} should have at least 7 distinct Roman cities`,
      );
    }

    // Geographic route types with water access
    assert.equal(computeGeographicRouteType('capua', 'rome', true), 'land');
    assert.equal(computeGeographicRouteType('mediolanum', 'rome', true), 'land');
    assert.equal(computeGeographicRouteType('tarraco', 'rome', true), 'sea');
    assert.equal(computeGeographicRouteType('carthago', 'rome', true), 'sea');
    assert.equal(computeGeographicRouteType('syracusae', 'rome', true), 'sea');
    assert.equal(computeGeographicRouteType('corinthus', 'ephesus', true), 'sea');

    // Unrealistic landlocked routes return null; nearby overland routes return 'land'
    assert.equal(computeGeographicRouteType('palmyra', 'rome', false), null);
    assert.equal(computeGeographicRouteType('carthago', 'rome', false), null);
    assert.equal(computeGeographicRouteType('corinthus', 'ephesus', false), null);
    assert.equal(computeGeographicRouteType('palmyra', 'antiochia', false), 'land');
    assert.equal(computeGeographicRouteType('palmyra', 'alexandria', false), 'land');
    assert.equal(computeGeographicRouteType('vindobona', 'rome', false), 'land');

    // Every non-island city finds at least 3 reachable partners even without water access
    for (const from of ROMAN_CITIES) {
      if (from.id === 'rome' || from.landmass === 'britannia' || from.landmass === 'sicilia') continue;
      const reachableLand = ROMAN_CITIES.filter(
        (to) => to.id !== from.id && computeGeographicRouteType(from.id, to.id, false) !== null,
      );
      assert.ok(
        reachableLand.length >= 3,
        `${from.id} should have >= 3 reachable land trade partners, got ${reachableLand.length}`,
      );
    }

    let seed = 1;
    const seqRand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const byId = new Map(ROMAN_CITIES.map((c) => [c.id, c]));
    for (const biome of ['mediterranean', 'northern', 'arid'] as const) {
      for (const hasWater of [true, false]) {
        for (let sample = 0; sample < 4; sample++) {
          const { city, tradeCities } = createSandboxProvinceAndTradeCities(biome, seqRand, hasWater, hasWater);
          assert.equal(city.biome, biome);
          if (hasWater) assert.equal(city.seaPort, true, `${biome} coastal map should pick a port city`);
          const tradeable = tradeCities.filter((c) => c.tradeable !== false);
          const decorative = tradeCities.filter((c) => c.tradeable === false);
          assert.ok(tradeable.length >= 3 && tradeable.length <= 5, `expected 3-5 tradeable cities, got ${tradeable.length}`);
          assert.ok(decorative.length >= 4 && decorative.length <= 5, `expected 4-5 decorative cities, got ${decorative.length}`);
          const partnerIds = new Set(tradeCities.map((c) => c.id));
          assert.equal(partnerIds.size, tradeCities.length);
          assert.equal(partnerIds.has(city.id), false);
          assert.equal(partnerIds.has('rome'), true, 'Roma must always appear on the map');

          // Anti-crowding check among tradeable partners (>= 52px apart)
          for (let i = 0; i < tradeable.length; i++) {
            const ci = byId.get(tradeable[i].id)!;
            assert.ok(Math.hypot(ci.svgX - city.svgX, ci.svgY - city.svgY) >= 52);
            for (let j = i + 1; j < tradeable.length; j++) {
              const cj = byId.get(tradeable[j].id)!;
              assert.ok(
                Math.hypot(ci.svgX - cj.svgX, ci.svgY - cj.svgY) >= 52,
                `${tradeable[i].id} and ${tradeable[j].id} too crowded`,
              );
            }
          }

          assert.ok(
            tradeable.some((c) => c.isOpen && c.routeType === 'land') || tradeable.some((c) => c.isOpen),
            `${biome} (hasWater=${hasWater}) must start with an open trade route`,
          );
          assert.ok(
            decorative.every((c) => !c.isOpen && c.buys.length === 0 && c.sells.length === 0),
            'decorative cities must never be open or carry trade goods',
          );
          if (!hasWater) {
            assert.ok(
              tradeable.every((c) => c.routeType === 'land'),
              `${biome} landlocked map must only generate land trade routes`,
            );
          }
          if (city.id === 'palmyra' && !hasWater) {
            assert.equal(decorative.some((c) => c.id === 'rome'), true, 'Palmyra must list Roma as non-tradeable');
          }
        }
      }
    }
  });
});
