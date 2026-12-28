import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from './catalog';
import { createInitialGameState, tileIndex } from './worldGen';
import {
  idbDeleteSave,
  idbGetSave,
  idbListSaveMetas,
  idbPutSave,
  packGameStateCompact,
  triggerSaveFileDownload,
  unpackGameStateRaw,
  type SaveFileEnvelope,
  type StoredSaveRecord,
} from './saveStorage';
import {
  deleteSaveSlotAsync,
  exportSaveFileJson,
  getScenarioDisplayName,
  listSaveSlots,
  listSaveSlotsAsync,
  loadGameFromSlotAsync,
  saveGameToSlot,
  saveGameToSlotAsync,
} from './simulation';
import type { TerrainType } from './types';

const origLocalStorage = (globalThis as Record<string, unknown>).localStorage;
const origIndexedDB = (globalThis as Record<string, unknown>).indexedDB;
const origDocument = (globalThis as Record<string, unknown>).document;
const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

function restoreGlobals() {
  if (origLocalStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
  else (globalThis as Record<string, unknown>).localStorage = origLocalStorage;

  if (origIndexedDB === undefined) delete (globalThis as Record<string, unknown>).indexedDB;
  else (globalThis as Record<string, unknown>).indexedDB = origIndexedDB;

  if (origDocument === undefined) delete (globalThis as Record<string, unknown>).document;
  else (globalThis as Record<string, unknown>).document = origDocument;

  URL.createObjectURL = origCreateObjectURL;
  URL.revokeObjectURL = origRevokeObjectURL;
}

afterEach(restoreGlobals);

function createMemoryLocalStorage(opts?: { throwOnSet?: boolean }) {
  const store = new Map<string, string>();
  return {
    store,
    get length() {
      return store.size;
    },
    key(i: number) {
      return [...store.keys()][i] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      if (opts?.throwOnSet) throw new Error('QuotaExceededError');
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
}

function createMockIndexedDB(opts?: {
  failOpen?: boolean;
  blockOpen?: boolean;
  failTx?: 'onerror' | 'onabort';
  throwTx?: boolean;
}) {
  const records = new Map<string, StoredSaveRecord>();
  let closeCalls = 0;

  const mockIdb = {
    records,
    get closeCalls() {
      return closeCalls;
    },
    open() {
      const req: Record<string, unknown> = {
        result: null,
        error: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
        onupgradeneeded: null,
      };
      queueMicrotask(() => {
        if (opts?.blockOpen) {
          (req.onblocked as (() => void) | null)?.();
          return;
        }
        if (opts?.failOpen) {
          req.error = new Error('IDB open failed');
          (req.onerror as (() => void) | null)?.();
          return;
        }
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          close: () => {
            closeCalls++;
          },
          transaction: () => {
            if (opts?.throwTx) throw new Error('tx creation failed');
            const tx: Record<string, unknown> = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: (rec: StoredSaveRecord) => {
                  queueMicrotask(() => {
                    if (opts?.failTx) {
                      (tx[opts.failTx] as (() => void) | null)?.();
                      return;
                    }
                    records.set(rec.slotId, rec);
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                },
                delete: (slotId: string) => {
                  queueMicrotask(() => {
                    if (opts?.failTx) {
                      (tx[opts.failTx] as (() => void) | null)?.();
                      return;
                    }
                    records.delete(slotId);
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                },
                get: (slotId: string) => {
                  const gReq: Record<string, unknown> = { result: undefined, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    if (opts?.failTx) {
                      (tx[opts.failTx] as (() => void) | null)?.();
                      return;
                    }
                    gReq.result = records.get(slotId);
                    (gReq.onsuccess as (() => void) | null)?.();
                  });
                  return gReq;
                },
                getAll: () => {
                  const aReq: Record<string, unknown> = { result: [], onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    if (opts?.failTx) {
                      (tx[opts.failTx] as (() => void) | null)?.();
                      return;
                    }
                    aReq.result = [...records.values()];
                    (aReq.onsuccess as (() => void) | null)?.();
                  });
                  return aReq;
                },
              }),
            };
            return tx;
          },
        };
        req.result = db;
        (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  };
  return mockIdb;
}

describe('saveStorage compact serialization & validation', () => {
  it('round-trips all 8 terrains, elevations, ramps, aqueducts, sub-0.5 timers, and multi-tile occupancy', () => {
    const state = createInitialGameState('tarraco');
    const gs = state.gridSize;
    const allTerrains: TerrainType[] = ['grass', 'fertile', 'water', 'coast', 'rock', 'forest', 'cliff', 'ramp'];

    for (let i = 0; i < allTerrains.length; i++) {
      const t = state.tiles[i];
      t.terrain = allTerrains[i];
      t.elevation = i * 0.25;
      t.rampDir = allTerrains[i] === 'ramp' ? 'e' : undefined;
      t.hasAqueduct = i === 0;
    }
    const timerTile = state.tiles[tileIndex(4, 4, gs)];
    timerTile.serviceTimers = { religion: 0.2, bath: 12.6, school: 0 };

    // Add a multi-tile building with explicit size and one without size (falls back to catalog footprint)
    state.buildings.push(
      {
        id: 'b_explicit',
        type: 'house',
        x: 10,
        z: 10,
        rotation: 0,
        size: 2,
        houseTier: 10,
        residents: 20,
        workers: 0,
        hp: 100,
        maxHp: 100,
        onFire: false,
        fireRisk: 0,
        collapseRisk: 0,
        crimeRisk: 0,
        happiness: 75,
        foodStock: 50,
        foodTypes: ['wheat'],
        potteryStock: 0,
        furnitureStock: 0,
        oilStock: 0,
        wineStock: 0,
        inputBuffer: 0,
        outputBuffer: 0,
        taxPaidLastCycle: 0,
        walkerCooldown: 1,
        productionProgress: 0,
      },
      {
        id: 'b_implicit',
        type: 'warehouse',
        x: 15,
        z: 10,
        rotation: 0,
        houseTier: 0,
        residents: 0,
        workers: 4,
        hp: 100,
        maxHp: 100,
        onFire: false,
        fireRisk: 0,
        collapseRisk: 0,
        crimeRisk: 0,
        happiness: 50,
        foodStock: 0,
        foodTypes: [],
        potteryStock: 0,
        furnitureStock: 0,
        oilStock: 0,
        wineStock: 0,
        inputBuffer: 0,
        outputBuffer: 0,
        taxPaidLastCycle: 0,
        walkerCooldown: 1,
        productionProgress: 0,
      },
    );

    const packed = packGameStateCompact(state);
    // Mutating live state after packing must not mutate the packed snapshot
    state.denarii = -99999;
    state.stockpile.wheat = 99999;

    const unpacked = unpackGameStateRaw(packed);
    assert.ok(unpacked);
    assert.notEqual(unpacked!.denarii, -99999, 'Packed state must be deep-cloned');
    assert.notEqual(unpacked!.stockpile.wheat, 99999, 'Packed stockpile must be deep-cloned');

    for (let i = 0; i < allTerrains.length; i++) {
      assert.equal(unpacked!.tiles[i].terrain, allTerrains[i]);
      assert.equal(unpacked!.tiles[i].elevation, i * 0.25);
    }
    assert.equal(unpacked!.tiles[7].rampDir, 'e');
    assert.equal(unpacked!.tiles[0].hasAqueduct, true);

    const restoredTimer = unpacked!.tiles[tileIndex(4, 4, gs)];
    assert.equal(restoredTimer.serviceTimers?.religion, 1, 'Positive sub-0.5 timer must clamp to >= 1');
    assert.equal(restoredTimer.serviceTimers?.bath, 13);
    assert.equal(restoredTimer.religionCoverage, true);
    assert.equal(restoredTimer.schoolCoverage, false);

    // Multi-tile occupancy reconstruction
    assert.equal(unpacked!.tiles[tileIndex(11, 11, gs)].buildingId, 'b_explicit');
    const whFp = BUILDINGS.warehouse.footprint ?? 3;
    assert.equal(unpacked!.tiles[tileIndex(15 + whFp - 1, 10 + whFp - 1, gs)].buildingId, 'b_implicit');
  });

  it('unpacks SaveFileEnvelope and legacy raw states, and rejects malformed payloads', () => {
    const state = createInitialGameState('tarraco');
    const packed = packGameStateCompact(state);
    const envelope: SaveFileEnvelope = {
      format: 'aurelia-roman-city-save',
      version: 2,
      exportedAt: Date.now(),
      meta: {
        slotId: 'slot_1',
        label: 'Test',
        scenarioId: 'tarraco',
        scenarioName: 'Tarraco',
        dateLabel: 'Jan 112 AD',
        population: 0,
        denarii: state.denarii,
        savedAt: Date.now(),
      },
      payload: packed,
    };
    assert.ok(unpackGameStateRaw(envelope));
    assert.ok(unpackGameStateRaw({ tiles: [], buildings: [] }), 'Legacy raw state should unpack');

    // Reject malformed payloads
    assert.equal(unpackGameStateRaw(null), null);
    assert.equal(unpackGameStateRaw('bad'), null);
    assert.equal(unpackGameStateRaw({ __aureliaSaveV: 2, state: [], terrainStr: '', elevs: [] }), null);
    assert.equal(unpackGameStateRaw({ __aureliaSaveV: 2, state: { gridSize: 4 }, terrainStr: 'g'.repeat(16), elevs: new Array(16).fill(0) }), null);

    // Non-finite elevations fall back to 0 and malformed sparse entries are skipped
    const corrupted = {
      ...packed,
      elevs: packed.elevs.map((v, i) => (i === 0 ? NaN : v)),
      ramps: ['bad' as unknown as [number, 'n']],
      timers: [[5, null] as unknown as [number, NonNullable<unknown>]],
    };
    const safe = unpackGameStateRaw(corrupted);
    assert.ok(safe);
    assert.equal(safe!.tiles[0].elevation, 0);
  });

  it('exports valid JSON and triggers Blob download with .aurelia.json filename', async () => {
    const state = createInitialGameState('tarraco');
    const exported = exportSaveFileJson(state, 'My City');
    assert.ok(exported.filename.endsWith('.aurelia.json'));
    const parsed = JSON.parse(exported.json) as SaveFileEnvelope;
    assert.equal(parsed.format, 'aurelia-roman-city-save');

    let capturedBlob = null as Blob | null;
    let clickedDownload = '';
    const appended: unknown[] = [];

    URL.createObjectURL = (blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:test-save';
    };
    URL.revokeObjectURL = () => {};
    (globalThis as Record<string, unknown>).document = {
      createElement: () => ({
        href: '',
        download: '',
        click() {
          clickedDownload = this.download;
        },
      }),
      body: {
        appendChild: (el: unknown) => appended.push(el),
        removeChild: () => {},
      },
    };

    triggerSaveFileDownload(exported.json, exported.filename);
    assert.equal(appended.length, 1);
    assert.equal(clickedDownload, exported.filename);
    assert.ok(capturedBlob);
    assert.equal(capturedBlob.size, Buffer.byteLength(exported.json, 'utf8'));
    assert.equal(await capturedBlob.text(), exported.json);
  });
});

describe('saveStorage IndexedDB and slot APIs', () => {
  it('performs CRUD via mocked IndexedDB and closes handles on error/abort/throw', async () => {
    const mockIdb = createMockIndexedDB();
    (globalThis as Record<string, unknown>).indexedDB = mockIdb;

    const state = createInitialGameState('tarraco');
    const rec: StoredSaveRecord = {
      slotId: 'slot_1',
      meta: {
        slotId: 'slot_1',
        label: 'Save 1',
        scenarioId: 'tarraco',
        scenarioName: 'Tarraco',
        dateLabel: 'Jan 112 AD',
        population: 0,
        denarii: 1000,
        savedAt: 1000,
      },
      payload: packGameStateCompact(state),
    };

    assert.equal(await idbPutSave(rec), true);
    assert.equal((await idbGetSave('slot_1'))?.slotId, 'slot_1');
    assert.equal((await idbListSaveMetas()).length, 1);
    assert.equal(await idbDeleteSave('slot_1'), true);
    assert.equal(await idbGetSave('slot_1'), null);
    assert.ok(mockIdb.closeCalls >= 5);

    // Blocked open fails gracefully
    (globalThis as Record<string, unknown>).indexedDB = createMockIndexedDB({ blockOpen: true });
    assert.equal(await idbPutSave(rec), false);

    // Transaction error & abort close db and resolve safely
    for (const failMode of ['onerror', 'onabort'] as const) {
      const failDb = createMockIndexedDB({ failTx: failMode });
      (globalThis as Record<string, unknown>).indexedDB = failDb;
      assert.equal(await idbPutSave(rec), false);
      assert.equal(await idbGetSave('slot_1'), null);
      assert.equal(await idbDeleteSave('slot_1'), false);
      assert.deepEqual(await idbListSaveMetas(), []);
      assert.equal(failDb.closeCalls, 4);
    }

    // Thrown transaction creation closes db and resolves safely
    const throwDb = createMockIndexedDB({ throwTx: true });
    (globalThis as Record<string, unknown>).indexedDB = throwDb;
    assert.equal(await idbPutSave(rec), false);
    assert.equal(throwDb.closeCalls, 1);
  });

  it('handles quota fallback, corrupted localStorage slots, sandbox names, and timestamp precedence', async () => {
    const ls = createMemoryLocalStorage();
    const idb = createMockIndexedDB();
    (globalThis as Record<string, unknown>).localStorage = ls;
    (globalThis as Record<string, unknown>).indexedDB = idb;

    const state = createInitialGameState('sandbox', {
      biome: 'northern',
      seed: 42,
      startingDenarii: 3000,
      threatLevel: 'standard',
      disasters: 'standard',
      mapSize: 64,
    });
    assert.ok(getScenarioDisplayName('sandbox', 'northern').length > 0);
    assert.equal(await saveGameToSlotAsync(state, 'slot_1', 'North'), true);

    // Corrupt slot_2 in localStorage — listSaveSlots must still succeed and return slot_1
    ls.setItem('aurelia_roman_save_v1_slot_2', '{not-json');
    const slotsSync = listSaveSlots();
    assert.ok(slotsSync.some((s) => s.slotId === 'slot_1'));

    // Quota exceeded in localStorage still succeeds when IndexedDB succeeds
    (globalThis as Record<string, unknown>).localStorage = createMemoryLocalStorage({ throwOnSet: true });
    assert.equal(await saveGameToSlotAsync(state, 'slot_3', 'IDB Only'), true);
    assert.equal((await loadGameFromSlotAsync('slot_3'))?.scenarioId, 'sandbox');

    // Quota exceeded in localStorage AND IndexedDB failing returns false
    (globalThis as Record<string, unknown>).indexedDB = createMockIndexedDB({ failOpen: true });
    assert.equal(await saveGameToSlotAsync(state, 'slot_3', 'Fail Both'), false);

    // Timestamp precedence: newer localStorage save beats older IDB save
    const lsNew = createMemoryLocalStorage();
    const idbOld = createMockIndexedDB();
    (globalThis as Record<string, unknown>).localStorage = lsNew;
    (globalThis as Record<string, unknown>).indexedDB = idbOld;

    const older = createInitialGameState('tarraco');
    older.denarii = 1111;
    await idbPutSave({
      slotId: 'autosave',
      meta: {
        slotId: 'autosave',
        label: 'Old IDB',
        scenarioId: 'tarraco',
        scenarioName: 'Tarraco',
        dateLabel: 'Jan 112 AD',
        population: 0,
        denarii: 1111,
        savedAt: 100,
      },
      payload: packGameStateCompact(older),
    });

    const newer = createInitialGameState('tarraco');
    newer.denarii = 7777;
    assert.equal(saveGameToSlot(newer, 'autosave', 'New LS'), true);
    const loaded = await loadGameFromSlotAsync('autosave');
    assert.equal(loaded?.denarii, 7777, 'Newer localStorage snapshot must take precedence over older IDB snapshot');

    const metas = await listSaveSlotsAsync();
    assert.ok(metas.some((m) => m.slotId === 'autosave'));
    assert.equal(await deleteSaveSlotAsync('autosave'), true);
  });

  it('round-trips glacier, dune, and maquis terrain codes and preserves legacy sandbox saves', () => {
    const state = createInitialGameState('sandbox', {
      biome: 'northern',
      alpineSubtype: 'icy',
      seed: 108,
      startingDenarii: 5000,
      threatLevel: 'peaceful',
      disasters: 'off',
      mapSize: 64,
    });
    state.provinceCityId = 'vindobona';
    state.provinceName = 'Vindobona';
    state.boundarySeedOffset = 1337;
    state.tiles[0].terrain = 'glacier';
    state.tiles[1].terrain = 'dune';
    state.tiles[2].terrain = 'maquis';
    const decoCity = state.tradeCities.find((c) => c.tradeable === false);
    assert.ok(decoCity, 'expected at least one non-tradeable decorative city on sandbox save');

    const packed = packGameStateCompact(state);
    const unpacked = unpackGameStateRaw(packed);
    assert.ok(unpacked);
    assert.equal(unpacked.tiles[0].terrain, 'glacier');
    assert.equal(unpacked.tiles[1].terrain, 'dune');
    assert.equal(unpacked.tiles[2].terrain, 'maquis');
    assert.equal(unpacked.alpineSubtype, 'icy');
    assert.equal(unpacked.provinceCityId, 'vindobona');
    assert.equal(unpacked.provinceName, 'Vindobona');
    assert.equal(unpacked.boundarySeedOffset, 1337);
    assert.equal(unpacked.tradeCities.find((c) => c.id === decoCity.id)?.tradeable, false);
    assert.equal(getScenarioDisplayName('sandbox', 'northern', 'Vindobona'), 'Vindobona (Alpine)');

    // Legacy sandbox save without new optional metadata fields unpacks untouched with legacy display label
    const legacy = createInitialGameState('sandbox', {
      biome: 'arid',
      seed: 77,
      startingDenarii: 4000,
      threatLevel: 'peaceful',
      disasters: 'off',
      mapSize: 64,
    });
    delete legacy.alpineSubtype;
    delete legacy.provinceCityId;
    delete legacy.provinceName;
    delete legacy.boundarySeedOffset;
    legacy.tradeCities = legacy.tradeCities.map((c) => {
      const copy = { ...c };
      delete copy.tradeable;
      return copy;
    });
    const legacyTradeIds = legacy.tradeCities.map((c) => c.id);
    const legacyUnpacked = unpackGameStateRaw(packGameStateCompact(legacy));
    assert.ok(legacyUnpacked);
    assert.equal(legacyUnpacked.alpineSubtype, undefined);
    assert.equal(legacyUnpacked.provinceCityId, undefined);
    assert.equal(legacyUnpacked.provinceName, undefined);
    assert.equal(legacyUnpacked.boundarySeedOffset, undefined);
    assert.deepEqual(legacyUnpacked.tradeCities.map((c) => c.id), legacyTradeIds);
    assert.ok(legacyUnpacked.tradeCities.every((c) => c.tradeable === undefined));
    assert.equal(getScenarioDisplayName('sandbox', 'arid'), 'Oasis Sandbox');
    assert.equal(getScenarioDisplayName('sandbox', 'northern'), 'Alpine Sandbox');
    assert.equal(getScenarioDisplayName('sandbox', 'mediterranean'), 'Endless Sandbox');
  });
});
