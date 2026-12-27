import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  audioEngine,
  CITY_AMBIENCE_MIN_DELAY_MS,
  CITY_AMBIENCE_SOLO_COOLDOWN_MS,
  CITY_AMBIENCE_VOICE_COOLDOWN_MS,
  computeNextCityAmbienceDelayMs,
  FOREGROUND_SFX_QUIET_MS,
  getBuildingAmbienceVoice,
  pickAmbientCityCue,
  type BuildingAmbienceVoice,
} from './audio';
import type { BuildingEntity, BuildingType } from './types';

const origWindow = (globalThis as Record<string, unknown>).window;

function makeBuilding(type: BuildingType, overrides?: Partial<BuildingEntity>): BuildingEntity {
  return {
    id: `test_${type}_${overrides?.x ?? 0}_${overrides?.z ?? 0}`,
    type,
    x: 10,
    z: 10,
    size: 1,
    rotation: 0,
    hp: 100,
    maxHp: 100,
    fireRisk: 0,
    collapseRisk: 0,
    crimeRisk: 0,
    onFire: false,
    workers: 5,
    watered: true,
    feederReady: true,
    houseTier: 1,
    residents: 10,
    foodStock: 0,
    foodTypes: [],
    potteryStock: 0,
    furnitureStock: 0,
    oilStock: 0,
    wineStock: 0,
    happiness: 75,
    taxPaidLastCycle: 0,
    productionProgress: 0,
    inputBuffer: 0,
    outputBuffer: 0,
    walkerCooldown: 0,
    ...overrides,
  };
}

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

function resetEngine() {
  audioEngine.stopAmbient();
  audioEngine.setMuted(false);
  audioEngine.setVolume(0.75);
  const internal = audioEngine as unknown as {
    ctx: unknown;
    masterGain: unknown;
    masterGainCtx: unknown;
    compressor: unknown;
    cachedNoiseBuffer: unknown;
    cachedNoiseCtx: unknown;
    cachedAmbienceNoiseBuffer: unknown;
    cachedAmbienceNoiseCtx: unknown;
    lastForegroundSfxMs: number;
  };
  internal.ctx = null;
  internal.masterGain = null;
  internal.masterGainCtx = null;
  internal.compressor = null;
  internal.cachedNoiseBuffer = null;
  internal.cachedNoiseCtx = null;
  internal.cachedAmbienceNoiseBuffer = null;
  internal.cachedAmbienceNoiseCtx = null;
  internal.lastForegroundSfxMs = -Infinity;
}

function restoreWindow() {
  resetEngine();
  if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
  else (globalThis as Record<string, unknown>).window = origWindow;
}

afterEach(restoreWindow);

function createMockAudioContext(opts?: {
  initialState?: 'running' | 'suspended';
  throwCtor?: boolean;
  asyncResume?: boolean;
}) {
  const stats = {
    created: 0,
    resumed: 0,
    sourcesStarted: 0,
    sourcesStopped: 0,
    sourcesDisconnected: 0,
    filtersDisconnected: 0,
    gainsDisconnected: 0,
    oscillatorsStarted: 0,
    oscillatorsDisconnected: 0,
    oscillatorStartTimes: [] as number[],
    gainValues: [] as number[],
    panValues: [] as number[],
    pannersDisconnected: 0,
    buffersCreated: [] as Float32Array[],
  };

  let pendingResolve: (() => void) | null = null;
  let activeInstance: MockAudioContext | null = null;

  class MockAudioContext {
    state: 'running' | 'suspended' = opts?.initialState ?? 'running';
    sampleRate = 48000;
    currentTime = 1.0;
    destination = {};
    constructor() {
      if (opts?.throwCtor) throw new Error('AudioContext blocked');
      stats.created++;
      activeInstance = this;
    }
    resume(): Promise<void> {
      stats.resumed++;
      if (opts?.asyncResume) {
        return new Promise<void>((resolve) => {
          pendingResolve = () => {
            this.state = 'running';
            this.currentTime = 2.5;
            resolve();
          };
        });
      }
      this.state = 'running';
      return Promise.resolve();
    }
    createStereoPanner() {
      return {
        pan: {
          setValueAtTime: (val: number) => {
            stats.panValues.push(val);
          },
        },
        connect: () => {},
        disconnect: () => {
          stats.pannersDisconnected++;
        },
      };
    }
    createDynamicsCompressor() {
      return {
        threshold: { setValueAtTime: () => {} },
        knee: { setValueAtTime: () => {} },
        ratio: { setValueAtTime: () => {} },
        attack: { setValueAtTime: () => {} },
        release: { setValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
      };
    }
    createBuffer(_ch: number, len: number, _sr: number) {
      const buf = new Float32Array(len);
      stats.buffersCreated.push(buf);
      return { getChannelData: () => buf };
    }
    createBufferSource() {
      const node = {
        buffer: null as unknown,
        loop: false,
        onended: null as (() => void) | null,
        connect: () => {},
        start: () => {
          stats.sourcesStarted++;
        },
        stop: () => {
          stats.sourcesStopped++;
        },
        disconnect: () => {
          stats.sourcesDisconnected++;
        },
      };
      return node;
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {
          stats.filtersDisconnected++;
        },
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: (val: number) => {
            stats.gainValues.push(val);
          },
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {
          stats.gainsDisconnected++;
        },
      };
    }
    createOscillator() {
      const node = {
        type: 'sine',
        onended: null as (() => void) | null,
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {
          stats.oscillatorsDisconnected++;
        },
        start: (when?: number) => {
          stats.oscillatorsStarted++;
          stats.oscillatorStartTimes.push(when ?? this.currentTime);
        },
        stop: () => {},
      };
      return node;
    }
  }

  return {
    MockAudioContext,
    stats,
    resolveResume: () => {
      pendingResolve?.();
      pendingResolve = null;
    },
    getInstance: () => activeInstance,
  };
}

describe('RomanAudioEngine', () => {
  it('degrades gracefully when window or AudioContext is missing or throws', () => {
    delete (globalThis as Record<string, unknown>).window;
    assert.doesNotThrow(() => {
      audioEngine.unlock();
      audioEngine.startAmbient();
      audioEngine.playClick();
      audioEngine.playBuild();
      audioEngine.playDemolish();
      audioEngine.playUndo();
      audioEngine.playPipette();
      audioEngine.playClash();
      audioEngine.playAlarm();
      audioEngine.playCoin();
      audioEngine.playHorn();
      audioEngine.playFanfare();
      audioEngine.stopAmbient();
    });

    const { MockAudioContext } = createMockAudioContext({ throwCtor: true });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };
    assert.doesNotThrow(() => {
      audioEngine.unlock();
      audioEngine.startAmbient();
      audioEngine.playBuild();
    });
  });

  it('handles muting, volume persistence, ambient idempotency, stopAmbient cleanup, and all play* methods', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'suspended' });
    const mockLs = createMockStorage();
    (globalThis as Record<string, unknown>).window = {
      AudioContext: MockAudioContext,
      localStorage: mockLs.storage,
    };

    audioEngine.startAmbient();
    audioEngine.startAmbient(); // idempotent second call
    assert.equal(stats.created, 1);
    assert.equal(stats.resumed, 1, 'Suspended AudioContext should resume');
    assert.equal(stats.sourcesStarted, 1, 'Ambient wind loop should start only once');
    assert.ok(stats.oscillatorsStarted >= 2, 'Opening Roman lyre drone/note should start with ambient');
    assert.equal(audioEngine.isUnlocked(), true);

    // Every SFX method schedules oscillators/noise when unmuted
    const oscBeforeSfx = stats.oscillatorsStarted;
    const srcBeforeSfx = stats.sourcesStarted;
    audioEngine.playClick(); // 1 osc
    audioEngine.playBuild(); // 2 osc (body + mid tap)
    audioEngine.playDemolish(); // 1 osc + 1 noise buffer source
    audioEngine.playUndo(); // 1 osc
    audioEngine.playPipette(); // 1 osc
    audioEngine.playClash(); // 2 osc (core + metallic overtone)
    audioEngine.playAlarm(); // 2 osc
    audioEngine.playCoin(); // 2 osc
    audioEngine.playHorn(); // 2 osc
    audioEngine.playFanfare(); // 4 osc
    assert.equal(
      stats.oscillatorsStarted - oscBeforeSfx,
      1 + 2 + 1 + 1 + 1 + 2 + 2 + 2 + 2 + 4,
      'All SFX methods should schedule expected oscillator counts',
    );
    assert.equal(stats.sourcesStarted - srcBeforeSfx, 1, 'Demolish should layer filtered noise burst');

    // Volume control updates and persists
    audioEngine.setVolume(0.4);
    assert.equal(audioEngine.getVolume(), 0.4);
    assert.equal(mockLs.map.get('aurelia_audio_volume_v1'), '0.400');
    assert.ok(stats.gainValues.includes(0.4), 'Master gain should update to 0.4');

    // Muting persists, zeroes master gain, stops ambient + music timer, and disconnects nodes
    audioEngine.setMuted(true);
    assert.equal(audioEngine.muted, true);
    assert.equal(mockLs.map.get('aurelia_audio_muted_v1'), 'true');
    assert.ok(stats.gainValues.includes(0), 'Master gain should drop to 0 when muted');
    assert.equal(stats.sourcesStopped, 2, 'Demolish noise burst and ambient loop should both stop');
    assert.ok(stats.sourcesDisconnected >= 1);
    assert.ok(stats.filtersDisconnected >= 1);
    assert.ok(stats.gainsDisconnected >= 2, 'Both ambientGain and musicGain must disconnect');
    assert.equal(
      (audioEngine as unknown as { musicTimerId: unknown }).musicTimerId,
      null,
      'Music interval timer must be cleared when muted',
    );

    const oscBeforeMuted = stats.oscillatorsStarted;
    audioEngine.playBuild();
    audioEngine.playDemolish();
    audioEngine.playFanfare();
    assert.equal(stats.oscillatorsStarted, oscBeforeMuted, 'Muted engine must not schedule oscillators');

    // Setting volume > 0 while muted automatically unmutes and restarts ambient
    audioEngine.setVolume(0.6);
    assert.equal(audioEngine.muted, false);
    assert.equal(audioEngine.getVolume(), 0.6);
    assert.equal(stats.sourcesStarted, 3, 'Unmuting via volume slider should restart ambient loop');

    audioEngine.stopAmbient();
    assert.equal((audioEngine as unknown as { musicTimerId: unknown }).musicTimerId, null);
  });

  it('queues ambient and one-shot SFX until async AudioContext.resume() resolves', async () => {
    const { MockAudioContext, stats, resolveResume } = createMockAudioContext({
      initialState: 'suspended',
      asyncResume: true,
    });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.startAmbient();
    audioEngine.playBuild();
    assert.equal(stats.resumed, 1, 'Concurrent calls while suspended must coalesce into a single resume()');
    // Before resume resolves, nothing should have started on a suspended clock
    assert.equal(stats.sourcesStarted, 0, 'Ambient must wait for async resume');
    assert.equal(stats.oscillatorsStarted, 0, 'One-shot SFX must wait for async resume');
    assert.equal(audioEngine.isUnlocked(), false);

    // Resolve resume and flush microtasks
    resolveResume();
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(audioEngine.isUnlocked(), true);
    assert.equal(stats.sourcesStarted, 1, 'Pending ambient must start once resume resolves');
    assert.ok(stats.oscillatorsStarted >= 2, 'Queued playBuild SFX must play after resume resolves');
    assert.ok(
      stats.oscillatorStartTimes.every((t) => t === 2.5),
      `Expected queued sounds to schedule at post-resume currentTime (2.5), got ${stats.oscillatorStartTimes.join(',')}`,
    );

    audioEngine.stopAmbient();
  });

  it('builds a seamless wind ambient buffer at an audible RMS level', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.startAmbient();
    assert.ok(stats.buffersCreated.length >= 1, 'Expected ambient wind buffer to be created');
    const windBuf = stats.buffersCreated[0];
    assert.equal(windBuf.length, 48000 * 4);

    // Check loop seam continuity matches normal interior brown-noise step size (no pop/discontinuity)
    let maxInteriorStep = 0;
    for (let i = 1; i < windBuf.length; i++) {
      const step = Math.abs(windBuf[i] - windBuf[i - 1]);
      if (step > maxInteriorStep) maxInteriorStep = step;
    }
    const seamDelta = Math.abs(windBuf[windBuf.length - 1] - windBuf[0]);
    assert.ok(
      seamDelta <= Math.max(0.05, maxInteriorStep * 1.25),
      `Expected seamless loop boundary (<= ${Math.max(0.05, maxInteriorStep * 1.25).toFixed(4)}), got ${seamDelta.toFixed(4)}`,
    );

    // Compute RMS output level after ambientGain (0.095)
    let sumSq = 0;
    for (let i = 0; i < windBuf.length; i++) sumSq += windBuf[i] * windBuf[i];
    const bufRms = Math.sqrt(sumSq / windBuf.length);
    const outDbFs = 20 * Math.log10(bufRms * 0.095);
    assert.ok(
      outDbFs >= -36 && outDbFs <= -22,
      `Expected audible ambient RMS between -36 and -22 dBFS, got ${outDbFs.toFixed(1)} dBFS`,
    );

    audioEngine.stopAmbient();
  });

  it('maps active non-residential buildings to distinct ambience voices and excludes silent structures', () => {
    const activeCases: [BuildingType, BuildingAmbienceVoice][] = [
      ['theater', 'theater'],
      ['temple', 'temple'],
      ['weaponsmith', 'forge'],
      ['pottery_workshop', 'workshop'],
      ['school', 'education'],
      ['fort', 'fort'],
      ['market', 'market'],
      ['bathhouse', 'water'],
      ['harbor', 'harbor'],
      ['wheat_farm', 'farm'],
      ['clinic', 'medical'],
      ['lion_house', 'lion'],
      ['colosseum', 'arena'],
    ];
    for (const [type, expected] of activeCases) {
      assert.equal(getBuildingAmbienceVoice(makeBuilding(type)), expected, `${type} should map to ${expected}`);
    }

    const excludedTypes: BuildingType[] = [
      'house',
      'road',
      'wall',
      'garden',
      'reservoir',
      'aqueduct',
      'ruins',
      'monument',
    ];
    for (const type of excludedTypes) {
      assert.equal(getBuildingAmbienceVoice(makeBuilding(type)), null, `${type} must stay silent`);
    }

    assert.equal(getBuildingAmbienceVoice(makeBuilding('temple', { onFire: true })), null, 'Burning buildings stay silent');
    assert.equal(getBuildingAmbienceVoice(makeBuilding('weaponsmith', { workers: 0 })), null, 'Unstaffed workplaces stay silent');
    assert.equal(getBuildingAmbienceVoice(makeBuilding('fountain', { watered: false })), null, 'Dry fountain stays silent');
    assert.equal(getBuildingAmbienceVoice(makeBuilding('bathhouse', { watered: false })), null, 'Dry bathhouse stays silent');
    assert.equal(getBuildingAmbienceVoice(makeBuilding('theater', { feederReady: false })), null, 'Unsupplied theater stays silent');
    assert.equal(getBuildingAmbienceVoice(makeBuilding('colosseum', { feederReady: false })), null, 'Unsupplied colosseum stays silent');
  });

  it('rate-limits city ambience delay across small and massive cities', () => {
    assert.equal(computeNextCityAmbienceDelayMs(0, () => 0.5), 4500);
    assert.equal(computeNextCityAmbienceDelayMs(2, () => 0), 8000);
    assert.equal(computeNextCityAmbienceDelayMs(2, () => 1), 14000);
    assert.equal(computeNextCityAmbienceDelayMs(10, () => 0), 5500);
    assert.equal(computeNextCityAmbienceDelayMs(10, () => 1), 10500);
    assert.equal(computeNextCityAmbienceDelayMs(500, () => 0), CITY_AMBIENCE_MIN_DELAY_MS);
    assert.ok(computeNextCityAmbienceDelayMs(500, () => 0.5) >= CITY_AMBIENCE_MIN_DELAY_MS);
    assert.equal(computeNextCityAmbienceDelayMs(500, () => 1), CITY_AMBIENCE_MIN_DELAY_MS + 3700);
  });

  it('selects visible cues with per-voice cooldowns, sqrt weighting, proximity attenuation, and stereo pan', () => {
    const vp = { cx: 20, cz: 20, span: 20 };
    const farTemple = makeBuilding('temple', { x: 55, z: 55 });
    const emptyPick = pickAmbientCityCue([farTemple], vp, new Map(), 50_000, () => 0.2);
    assert.equal(emptyPick.visibleEligibleCount, 0);
    assert.equal(emptyPick.cue, null, 'Buildings far outside viewport must be ignored');

    // Solo voice cooldown (12s)
    const soloTheater = makeBuilding('theater', { x: 24, z: 20 });
    const lastSolo = new Map<BuildingAmbienceVoice, number>([['theater', 50_000]]);
    assert.equal(
      pickAmbientCityCue([soloTheater], vp, lastSolo, 50_000 + CITY_AMBIENCE_SOLO_COOLDOWN_MS - 1).cue,
      null,
      'Solo voice must respect 12s cooldown',
    );
    const soloReady = pickAmbientCityCue([soloTheater], vp, lastSolo, 50_000 + CITY_AMBIENCE_SOLO_COOLDOWN_MS);
    assert.equal(soloReady.cue?.voice, 'theater');
    assert.ok(soloReady.cue!.pan > 0 && soloReady.cue!.pan <= 0.55);

    // Multi-voice cooldown (18s)
    const nearTemple = makeBuilding('temple', { x: 16, z: 20 });
    const lastMulti = new Map<BuildingAmbienceVoice, number>([['theater', 50_000]]);
    const multiPick = pickAmbientCityCue(
      [soloTheater, nearTemple],
      vp,
      lastMulti,
      50_000 + CITY_AMBIENCE_VOICE_COOLDOWN_MS - 1,
      () => 0.99,
    );
    assert.equal(multiPick.cue?.voice, 'temple', 'Voice on 18s cooldown must be skipped in favor of ready voice');
    assert.ok(multiPick.cue!.pan < 0 && multiPick.cue!.pan >= -0.55);

    // Sublinear sqrt weighting: 1 theater alongside 40 workshops still gets selected
    const crowded = [soloTheater];
    for (let i = 0; i < 40; i++) {
      crowded.push(makeBuilding('pottery_workshop', { id: `ws_${i}`, x: 18 + (i % 5), z: 18 + Math.floor(i / 5) }));
    }
    const sawVoices = new Set<BuildingAmbienceVoice>();
    for (let i = 0; i < 20; i++) {
      const res = pickAmbientCityCue(crowded, vp, new Map(), 100_000, () => i / 20);
      if (res.cue) sawVoices.add(res.cue.voice);
    }
    assert.equal(sawVoices.has('theater'), true, 'Single theater must not be drowned out by 40 workshops');
    assert.equal(sawVoices.has('workshop'), true);

    // Proximity attenuation when zoomed out and off-center
    const closeCue = pickAmbientCityCue([makeBuilding('temple', { x: 20, z: 20 })], { cx: 20, cz: 20, span: 14 }, new Map(), 100_000).cue!;
    const farZoomedOutCue = pickAmbientCityCue([makeBuilding('temple', { x: 5, z: 5 })], { cx: 20, cz: 20, span: 65 }, new Map(), 100_000).cue!;
    assert.ok(farZoomedOutCue.proximityGain < closeCue.proximityGain, 'Zoomed-out off-center cue must be quieter');
  });

  it('plays all 13 building ambience voices safely, applies stereo panning, respects mute, and ducks foreground SFX', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.startAmbient();
    const voices: BuildingAmbienceVoice[] = [
      'theater',
      'arena',
      'lion',
      'temple',
      'forge',
      'workshop',
      'education',
      'fort',
      'market',
      'water',
      'harbor',
      'farm',
      'medical',
    ];
    const oscBefore = stats.oscillatorsStarted;
    for (let i = 0; i < voices.length; i++) {
      audioEngine.playBuildingAmbience(voices[i], { intensity: 0.7, pan: i % 2 === 0 ? 0.35 : -0.35 });
    }
    assert.ok(stats.oscillatorsStarted - oscBefore >= voices.length, 'Every ambience voice must schedule oscillators');
    assert.ok(stats.panValues.some((p) => p > 0) && stats.panValues.some((p) => p < 0), 'Stereo panner should apply pan');

    // Foreground SFX suppresses city ambience briefly
    const nowMs = Date.now();
    audioEngine.playBuild();
    assert.equal(audioEngine.canPlayCityAmbience(nowMs), false, 'Ambience must wait after foreground playBuild');
    assert.equal(audioEngine.canPlayCityAmbience(nowMs + FOREGROUND_SFX_QUIET_MS + 10), true);

    // Muted engine schedules zero nodes
    audioEngine.setMuted(true);
    const oscMuted = stats.oscillatorsStarted;
    audioEngine.playBuildingAmbience('temple', { intensity: 1, pan: 0 });
    assert.equal(stats.oscillatorsStarted, oscMuted, 'Muted engine must not schedule building ambience');
    assert.equal(audioEngine.canPlayCityAmbience(nowMs + 5000), false);
  });
});
