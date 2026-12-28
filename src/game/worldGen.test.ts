import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState, inBounds, tileIndex } from './worldGen';
import { SCENARIOS } from './catalog';

describe('World generation & coordinate helpers', () => {
  it('validates inBounds and tileIndex edge cases', () => {
    assert.equal(inBounds(0, 0, 64), true);
    assert.equal(inBounds(63, 63, 64), true);
    assert.equal(inBounds(-1, 0, 64), false);
    assert.equal(inBounds(0, 64, 64), false);
    assert.equal(tileIndex(0, 0, 64), 0);
    assert.equal(tileIndex(5, 2, 64), 133);
    assert.equal(tileIndex(63, 63, 64), 4095);
  });

  it('produces deterministic maps for the same seed and handles seed 0 and negative seeds', () => {
    const baseCfg = { startingDenarii: 3000, threatLevel: 'standard' as const, disasters: 'standard' as const, mapSize: 64 as const };
    const a = createInitialGameState('sandbox', { ...baseCfg, biome: 'mediterranean', seed: 12345 });
    const b = createInitialGameState('sandbox', { ...baseCfg, biome: 'mediterranean', seed: 12345 });
    const c = createInitialGameState('sandbox', { ...baseCfg, biome: 'mediterranean', seed: 54321 });
    assert.equal(
      a.tiles.map((t) => `${t.terrain}:${t.elevation}`).join(','),
      b.tiles.map((t) => `${t.terrain}:${t.elevation}`).join(','),
    );
    assert.notEqual(
      a.tiles.map((t) => `${t.terrain}:${t.elevation}`).join(','),
      c.tiles.map((t) => `${t.terrain}:${t.elevation}`).join(','),
    );

    const zero = createInitialGameState('sandbox', { ...baseCfg, biome: 'arid', seed: 0 });
    const neg = createInitialGameState('sandbox', { ...baseCfg, biome: 'northern', seed: -77 });
    assert.equal(zero.tiles.length, 64 * 64);
    assert.equal(neg.tiles.length, 64 * 64);
  });

  it('generates all 5 campaign scenarios plus sandbox biomes and sizes (64/80/96)', () => {
    for (const s of SCENARIOS) {
      const st = createInitialGameState(s.id);
      assert.equal(st.tiles.length, st.gridSize * st.gridSize);

      // Verify Imperial Highway continuity from entry to exit
      const roadAtEntry = st.tiles[tileIndex(st.entryPoint.x, st.entryPoint.z, st.gridSize)].buildingId;
      const roadAtExit = st.tiles[tileIndex(st.exitPoint.x, st.exitPoint.z, st.gridSize)].buildingId;
      assert.ok(roadAtEntry, `${s.id} entry point must have road`);
      assert.ok(roadAtExit, `${s.id} exit point must have road`);

      // Verify hilltop plateaus have elevation >= 1.0 and desirability >= 6
      const plateauTiles = st.tiles.filter((t) => t.terrain === 'grass' && t.elevation >= 1.0);
      for (const pt of plateauTiles) {
        assert.ok(pt.desirability >= 6, `${s.id} plateau tile (${pt.x},${pt.z}) should have desirability >= 6, got ${pt.desirability}`);
      }

      // Verify wildlife spawns only on non-water/non-cliff tiles
      for (const a of st.animals ?? []) {
        const ax = Math.max(0, Math.min(st.gridSize - 1, Math.floor(a.x)));
        const az = Math.max(0, Math.min(st.gridSize - 1, Math.floor(a.z)));
        const tile = st.tiles[tileIndex(ax, az, st.gridSize)];
        assert.notEqual(tile.terrain, 'water', `${s.id} wildlife must not spawn on water`);
        assert.notEqual(tile.terrain, 'cliff', `${s.id} wildlife must not spawn on cliff`);
      }

      // Frontier scenarios should include native_hut settlements
      if (s.id === 'lutetia' || s.id === 'londinium') {
        assert.ok(
          st.buildings.some((b) => b.type === 'native_hut'),
          `${s.id} frontier map should spawn native_hut buildings`,
        );
      }
    }

    for (const [biome, mapSize] of [
      ['mediterranean', 64],
      ['northern', 80],
      ['arid', 96],
    ] as const) {
      const sb = createInitialGameState('sandbox', {
        biome,
        seed: 99,
        startingDenarii: 3000,
        threatLevel: 'standard',
        disasters: 'standard',
        mapSize,
      });
      assert.equal(sb.gridSize, mapSize);
      assert.equal(sb.biome, biome);
      assert.equal(sb.tiles.length, mapSize * mapSize);
    }
  });

  it('connects all rivers continuously through the coastal band into the sea', () => {
    const getWaterComponents = (st: ReturnType<typeof createInitialGameState>) => {
      const n = st.gridSize;
      const visited = new Uint8Array(n * n);
      const comps: { touchesN: boolean; touchesS: boolean; touchesW: boolean; touchesE: boolean; size: number }[] = [];
      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          const idx = tileIndex(x, z, n);
          if (visited[idx] || st.tiles[idx].terrain !== 'water') continue;
          const q = [idx];
          visited[idx] = 1;
          let head = 0;
          let touchesN = false;
          let touchesS = false;
          let touchesW = false;
          let touchesE = false;
          while (head < q.length) {
            const cur = q[head++];
            const cx = cur % n;
            const cz = (cur - cx) / n;
            if (cz === 0) touchesN = true;
            if (cz === n - 1) touchesS = true;
            if (cx === 0) touchesW = true;
            if (cx === n - 1) touchesE = true;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = cx + dx;
              const nz = cz + dz;
              if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
              const ni = tileIndex(nx, nz, n);
              if (!visited[ni] && st.tiles[ni].terrain === 'water') {
                visited[ni] = 1;
                q.push(ni);
              }
            }
          }
          comps.push({ touchesN, touchesS, touchesW, touchesE, size: q.length });
        }
      }
      return comps;
    };

    for (const scenId of ['tarraco', 'massilia', 'lutetia', 'alexandria_nova'] as const) {
      const st = createInitialGameState(scenId);
      const comps = getWaterComponents(st);
      const northComps = comps.filter((c) => c.touchesN);
      assert.ok(northComps.length >= 1, `${scenId} must have at least one river touching the north edge`);
      for (const c of northComps) {
        assert.equal(c.touchesS, true, `${scenId}: north river component (size=${c.size}) must reach the southern sea`);
      }
      if (scenId === 'tarraco' || scenId === 'lutetia') {
        const inlandLakes = comps.filter((c) => !c.touchesN && !c.touchesS && !c.touchesW && !c.touchesE);
        assert.ok(inlandLakes.length >= 1, `${scenId} inland lake must remain separate from the sea`);
      }
    }

    const londinium = createInitialGameState('londinium');
    const lComps = getWaterComponents(londinium);
    assert.ok(
      lComps.some((c) => c.touchesW && c.touchesE && !c.touchesS),
      'londinium Thames must connect West edge to East edge independently of the southern coast',
    );

    // Multi-seed procedural sandbox diversity & invariants (96x96)
    const sampleSeeds = [101, 202, 303, 404, 505, 606, 707, 808, 909, 1010];
    const isCoastal = (st: ReturnType<typeof createInitialGameState>) => {
      let southW = 0;
      const off = (st.gridSize - 1) * st.gridSize;
      for (let x = 0; x < st.gridSize; x++) {
        if (st.tiles[off + x].terrain === 'water') southW++;
      }
      return southW >= Math.floor(st.gridSize * 0.4);
    };

    const northWaterSigs = new Set<string>();
    const northCityNames = new Set<string>();
    const northHighways = new Set<string>();
    let medCoastalCount = 0;
    let northLandlockedCount = 0;
    let aridLandlockedCount = 0;
    let randomSawIcy = false;
    let randomSawTemperate = false;

    for (const seed of sampleSeeds) {
      const nSb = createInitialGameState('sandbox', {
        biome: 'northern',
        alpineSubtype: 'random',
        mapSize: 96,
        seed,
        startingDenarii: 10000,
        threatLevel: 'peaceful',
        disasters: 'off',
      });
      if (nSb.alpineSubtype === 'icy') randomSawIcy = true;
      if (nSb.alpineSubtype === 'temperate') randomSawTemperate = true;
      if (!isCoastal(nSb)) northLandlockedCount++;
      northCityNames.add(nSb.provinceName ?? '');
      northHighways.add(`${nSb.entryPoint.z}->${nSb.exitPoint.z}`);
      northWaterSigs.add(nSb.tiles.map((t) => (t.terrain === 'water' ? '1' : '0')).join(''));

      const mSb = createInitialGameState('sandbox', {
        biome: 'mediterranean',
        mapSize: 96,
        seed,
        startingDenarii: 10000,
        threatLevel: 'peaceful',
        disasters: 'off',
      });
      if (isCoastal(mSb)) {
        medCoastalCount++;
        const comps = getWaterComponents(mSb);
        for (const c of comps.filter((comp) => comp.touchesN)) {
          assert.equal(c.touchesS, true, `coastal med seed ${seed}: north river must connect to sea`);
        }
      }
      assert.ok(mSb.tiles.some((t) => t.terrain === 'maquis'), `med seed ${seed} should include maquis`);

      const aSb = createInitialGameState('sandbox', {
        biome: 'arid',
        mapSize: 96,
        seed,
        startingDenarii: 10000,
        threatLevel: 'peaceful',
        disasters: 'off',
      });
      if (!isCoastal(aSb)) aridLandlockedCount++;
      assert.ok(aSb.tiles.some((t) => t.terrain === 'dune'), `arid seed ${seed} should include dunes`);

      // Playability guardrails across all 3 biomes
      for (const st of [nSb, mSb, aSb]) {
        assert.ok(st.provinceName && st.provinceCityId, 'sandbox must pick a Roman province city');
        assert.ok(st.tiles.some((t) => t.terrain === 'water'), 'sandbox must include water');
        assert.ok(st.tiles.filter((t) => t.terrain === 'fertile').length >= 60, 'sandbox needs >= 60 fertile tiles');
        assert.ok(
          st.tiles.filter((t) => t.terrain === 'rock' || t.terrain === 'cliff').length >= 24,
          'sandbox needs >= 24 rock/cliff tiles',
        );
        assert.ok(st.tiles.filter((t) => t.terrain === 'forest').length >= 30, 'sandbox needs >= 30 forest tiles');
        assert.ok(st.tiles[tileIndex(st.entryPoint.x, st.entryPoint.z, st.gridSize)].buildingId, 'entry road missing');
        assert.ok(st.tiles[tileIndex(st.exitPoint.x, st.exitPoint.z, st.gridSize)].buildingId, 'exit road missing');
        for (const a of st.animals ?? []) {
          const tile = st.tiles[tileIndex(Math.floor(a.x), Math.floor(a.z), st.gridSize)];
          assert.ok(
            tile.terrain !== 'water' && tile.terrain !== 'cliff' && tile.terrain !== 'glacier' && tile.terrain !== 'dune',
            `wildlife must not spawn on ${tile.terrain}`,
          );
        }
      }
    }

    assert.equal(northWaterSigs.size, sampleSeeds.length, 'each northern seed should produce a unique water layout');
    assert.ok(northCityNames.size >= 3, `expected varied northern Roman cities, got ${[...northCityNames].join(', ')}`);
    assert.ok(northHighways.size >= 4, 'expected varied highway entry/exit routes');
    assert.ok(medCoastalCount >= 3, 'mediterranean should generate coastal sea maps');
    assert.ok(northLandlockedCount >= 3, 'northern should generate landlocked sea-free maps');
    assert.ok(aridLandlockedCount >= 4, 'arid should generate landlocked sea-free maps');
    assert.ok(randomSawIcy && randomSawTemperate, 'random alpineSubtype must produce both icy and temperate maps');

    // Explicit alpine subtype determinism
    const icySb = createInitialGameState('sandbox', {
      biome: 'northern',
      alpineSubtype: 'icy',
      mapSize: 96,
      seed: 4242,
      startingDenarii: 10000,
      threatLevel: 'peaceful',
      disasters: 'off',
    });
    assert.equal(icySb.alpineSubtype, 'icy');
    assert.ok(icySb.tiles.some((t) => t.terrain === 'glacier'), 'icy alpine map must generate glacier tiles');

    const tempSb = createInitialGameState('sandbox', {
      biome: 'northern',
      alpineSubtype: 'temperate',
      mapSize: 96,
      seed: 4242,
      startingDenarii: 10000,
      threatLevel: 'peaceful',
      disasters: 'off',
    });
    assert.equal(tempSb.alpineSubtype, 'temperate');
    assert.equal(tempSb.tiles.filter((t) => t.terrain === 'glacier').length, 0, 'temperate alpine must have 0 glaciers');
  });
});
