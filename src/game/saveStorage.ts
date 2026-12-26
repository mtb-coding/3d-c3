import type { GameState, SaveSlotMeta, TerrainType, TileData } from './types';

const IDB_NAME = 'aurelia_imperial_saves_v1';
const IDB_STORE = 'saves';
const IDB_VERSION = 1;

const TERRAIN_TO_CODE: Record<TerrainType, string> = {
  grass: 'g',
  fertile: 'f',
  water: 'w',
  coast: 'c',
  rock: 'r',
  forest: 'o',
  cliff: 'l',
  ramp: 'm',
};

const CODE_TO_TERRAIN: Record<string, TerrainType> = {
  g: 'grass',
  f: 'fertile',
  w: 'water',
  c: 'coast',
  r: 'rock',
  o: 'forest',
  l: 'cliff',
  m: 'ramp',
};

export interface CompactSavePayload {
  __aureliaSaveV: 2;
  state: Omit<GameState, 'tiles'>;
  terrainStr: string;
  elevs: number[];
  ramps?: [number, 'n' | 's' | 'e' | 'w'][];
  aqueducts?: number[];
  timers?: [number, NonNullable<TileData['serviceTimers']>][];
}

export interface SaveFileEnvelope {
  format: 'aurelia-roman-city-save';
  version: 2;
  exportedAt: number;
  meta: SaveSlotMeta;
  payload: CompactSavePayload;
}

export interface StoredSaveRecord {
  slotId: string;
  meta: SaveSlotMeta;
  payload: CompactSavePayload;
}

/**
 * Compresses GameState by 50x-100x by packing grid terrain into a 1-char string,
 * storing sparse ramps/aqueducts/serviceTimers, and omitting tile.buildingId +
 * recomputable coverage fields that hydrate cleanly from buildings[] + recomputeCityFields.
 */
export function packGameStateCompact(state: GameState): CompactSavePayload {
  const { tiles, ...rest } = state;
  const len = tiles.length;
  const terrainChars = new Array<string>(len);
  const elevs = new Array<number>(len);
  const ramps: [number, 'n' | 's' | 'e' | 'w'][] = [];
  const aqueducts: number[] = [];
  const timers: [number, NonNullable<TileData['serviceTimers']>][] = [];

  for (let i = 0; i < len; i++) {
    const t = tiles[i];
    terrainChars[i] = TERRAIN_TO_CODE[t.terrain] ?? 'g';
    elevs[i] = Math.round((t.elevation ?? 0) * 100) / 100;
    if (t.rampDir) ramps.push([i, t.rampDir]);
    if (t.hasAqueduct) aqueducts.push(i);
    if (t.serviceTimers) {
      const compactTimer: NonNullable<TileData['serviceTimers']> = {};
      let hasAny = false;
      for (const [k, v] of Object.entries(t.serviceTimers)) {
        if (typeof v === 'number' && v > 0) {
          (compactTimer as Record<string, number>)[k] = Math.round(v);
          hasAny = true;
        }
      }
      if (hasAny) timers.push([i, compactTimer]);
    }
  }

  return {
    __aureliaSaveV: 2,
    state: rest,
    terrainStr: terrainChars.join(''),
    elevs,
    ...(ramps.length > 0 ? { ramps } : {}),
    ...(aqueducts.length > 0 ? { aqueducts } : {}),
    ...(timers.length > 0 ? { timers } : {}),
  };
}

/**
 * Unpacks either a v2 CompactSavePayload, a SaveFileEnvelope, or a legacy raw GameState.
 */
export function unpackGameStateRaw(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (obj.format === 'aurelia-roman-city-save' && obj.payload) {
    return unpackGameStateRaw(obj.payload);
  }

  if (obj.__aureliaSaveV === 2 && obj.state && typeof obj.terrainStr === 'string' && Array.isArray(obj.elevs)) {
    const payload = obj as unknown as CompactSavePayload;
    const gs = payload.state.gridSize;
    if (typeof gs !== 'number' || !Number.isInteger(gs) || gs < 8) return null;
    const expected = gs * gs;
    if (payload.terrainStr.length !== expected || payload.elevs.length !== expected) return null;

    const tiles: TileData[] = new Array<TileData>(expected);
    for (let i = 0; i < expected; i++) {
      const x = i % gs;
      const z = (i - x) / gs;
      tiles[i] = {
        x,
        z,
        terrain: CODE_TO_TERRAIN[payload.terrainStr[i]] ?? 'grass',
        elevation: typeof payload.elevs[i] === 'number' ? payload.elevs[i] : 0,
        buildingId: null,
        waterCoverage: 0,
        aqueductPowered: false,
        desirability: 0,
        religionCoverage: false,
        bathCoverage: false,
        barberCoverage: false,
        healthCoverage: false,
        hospitalCoverage: false,
        schoolCoverage: false,
        educationCoverage: false,
        entertainmentCoverage: false,
        grandEntertainmentCoverage: false,
        marketCoverage: false,
      };
    }

    if (Array.isArray(payload.ramps)) {
      for (const [idx, dir] of payload.ramps) {
        if (tiles[idx]) tiles[idx].rampDir = dir;
      }
    }
    if (Array.isArray(payload.aqueducts)) {
      for (const idx of payload.aqueducts) {
        if (tiles[idx]) tiles[idx].hasAqueduct = true;
      }
    }
    if (Array.isArray(payload.timers)) {
      for (const [idx, st] of payload.timers) {
        const t = tiles[idx];
        if (!t || !st) continue;
        t.serviceTimers = { ...st };
        t.religionCoverage = (st.religion ?? 0) > 0;
        t.bathCoverage = (st.bath ?? 0) > 0;
        t.barberCoverage = (st.barber ?? 0) > 0;
        t.healthCoverage = (st.health ?? 0) > 0;
        t.hospitalCoverage = (st.hospital ?? 0) > 0;
        t.schoolCoverage = (st.school ?? 0) > 0;
        t.educationCoverage = (st.education ?? 0) > 0;
        t.entertainmentCoverage = (st.entertainment ?? 0) > 0;
        t.grandEntertainmentCoverage = (st.grandEntertainment ?? 0) > 0;
        t.marketCoverage = (st.market ?? 0) > 0;
      }
    }

    // Reconstruct tile.buildingId occupancy map from buildings[]
    const buildings = Array.isArray(payload.state.buildings) ? payload.state.buildings : [];
    for (const b of buildings) {
      const sz = b.size ?? 1;
      for (let dz = 0; dz < sz; dz++) {
        for (let dx = 0; dx < sz; dx++) {
          const tx = b.x + dx;
          const tz = b.z + dz;
          if (tx >= 0 && tz >= 0 && tx < gs && tz < gs) {
            tiles[tz * gs + tx].buildingId = b.id;
          }
        }
      }
    }

    return {
      ...payload.state,
      tiles,
    } as GameState;
  }

  // Legacy uncompressed GameState JSON
  if (Array.isArray(obj.tiles) && Array.isArray(obj.buildings)) {
    return obj as unknown as GameState;
  }
  return null;
}

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openSavesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'slotId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function idbPutSave(record: StoredSaveRecord): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const db = await openSavesDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function idbGetSave(slotId: string): Promise<StoredSaveRecord | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openSavesDb();
    return await new Promise<StoredSaveRecord | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(slotId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredSaveRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function idbDeleteSave(slotId: string): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  try {
    const db = await openSavesDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(slotId);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function idbListSaveMetas(): Promise<SaveSlotMeta[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openSavesDb();
    return await new Promise<SaveSlotMeta[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        const records = (req.result as StoredSaveRecord[] | undefined) ?? [];
        const metas = records.map((r) => r.meta).filter(Boolean);
        metas.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
        resolve(metas);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export function triggerSaveFileDownload(jsonText: string, filename: string): void {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
