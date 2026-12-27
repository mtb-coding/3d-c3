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

    const sandboxConfigs = [
      { biome: 'mediterranean' as const, mapSize: 64 as const, seed: 7741 },
      { biome: 'northern' as const, mapSize: 80 as const, seed: 99 },
      { biome: 'arid' as const, mapSize: 96 as const, seed: 1234 },
      { biome: 'mediterranean' as const, mapSize: 96 as const, seed: 54321 },
    ];
    for (const cfg of sandboxConfigs) {
      const sb = createInitialGameState('sandbox', {
        ...cfg,
        startingDenarii: 10000,
        threatLevel: 'peaceful',
        disasters: 'off',
      });
      const comps = getWaterComponents(sb);
      const northComps = comps.filter((c) => c.touchesN);
      assert.ok(northComps.length >= 1, `sandbox-${cfg.mapSize}-${cfg.seed} must have a north river`);
      for (const c of northComps) {
        assert.equal(
          c.touchesS,
          true,
          `sandbox-${cfg.mapSize}-${cfg.seed} river must connect 4-directionally to the southern sea`,
        );
      }
      assert.ok(
        comps.some((c) => !c.touchesN && !c.touchesS && !c.touchesW && !c.touchesE),
        `sandbox-${cfg.mapSize}-${cfg.seed} inland lake must remain isolated`,
      );
    }
  });
});
