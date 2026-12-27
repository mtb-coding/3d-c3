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
  MUSIC_TRACKS,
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
  audioEngine.setMusicVolume(0.75);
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
    musicTrackIndex: number;
    musicStep: number;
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
  internal.musicTrackIndex = 0;
  internal.musicStep = 0;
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
    oscillatorsStopped: 0,
    oscillatorsDisconnected: 0,
    oscillatorStartTimes: [] as number[],
    filtersCreated: [] as { type: string; frequency: number }[],
    gainValues: [] as number[],
    gainRampPeaks: [] as number[],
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
      const rec = { type: 'lowpass', frequency: 0 };
      stats.filtersCreated.push(rec);
      const node = {
        get type() {
          return rec.type;
        },
        set type(val: string) {
          rec.type = val;
        },
        Q: { setValueAtTime: () => {} },
        frequency: {
          setValueAtTime: (val: number) => {
            rec.frequency = val;
          },
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        disconnect: () => {
          stats.filtersDisconnected++;
        },
      };
      return node;
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: (val: number) => {
            stats.gainValues.push(val);
          },
          linearRampToValueAtTime: (val: number) => {
            stats.gainRampPeaks.push(val);
          },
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
        stop: () => {
          stats.oscillatorsStopped++;
        },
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

  it('builds a seamless modulated pink-noise breeze and audible Roman music mix', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.startAmbient();
    assert.ok(stats.buffersCreated.length >= 1, 'Expected ambient wind buffer to be created');
    const windBuf = stats.buffersCreated[0];
    assert.equal(windBuf.length, 48000 * 6);

    // Check loop seam continuity matches normal interior pink-noise step size (no pop/discontinuity)
    let maxInteriorStep = 0;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < windBuf.length; i++) {
      const sample = windBuf[i];
      sum += sample;
      sumSq += sample * sample;
      if (i > 0) {
        const step = Math.abs(sample - windBuf[i - 1]);
        if (step > maxInteriorStep) maxInteriorStep = step;
      }
    }
    const mean = sum / windBuf.length;
    assert.ok(Math.abs(mean) < 0.02, `Expected near-zero DC offset (<0.02), got ${mean.toFixed(4)}`);

    const seamDelta = Math.abs(windBuf[windBuf.length - 1] - windBuf[0]);
    assert.ok(
      seamDelta <= Math.max(0.08, maxInteriorStep * 1.25),
      `Expected seamless loop boundary (<= ${Math.max(0.08, maxInteriorStep * 1.25).toFixed(4)}), got ${seamDelta.toFixed(4)}`,
    );

    const bufRms = Math.sqrt(sumSq / windBuf.length);
    assert.ok(
      bufRms >= 0.25 && bufRms <= 0.35,
      `Expected normalized pink-noise RMS near 0.30, got ${bufRms.toFixed(3)}`,
    );

    // Wind chain must use highpass + bandpass filters (no sub-bass lowpass rumble)
    const hpFilter = stats.filtersCreated.find((f) => f.type === 'highpass');
    const bpFilter = stats.filtersCreated.find((f) => f.type === 'bandpass');
    assert.ok(hpFilter && hpFilter.frequency >= 300, 'Expected highpass filter >= 300 Hz to cut rumble');
    assert.ok(
      bpFilter && bpFilter.frequency >= 500 && bpFilter.frequency <= 1000,
      'Expected bandpass filter between 500 and 1000 Hz for airy breeze',
    );

    // Music bus and melody peak levels should sit clearly above the gentle breeze
    assert.ok(
      stats.gainValues.some((v) => v >= 0.6 && v < 0.75),
      `Expected music bus gain >= 0.6, got ${stats.gainValues.join(',')}`,
    );
    assert.ok(
      stats.gainRampPeaks.some((v) => v >= 0.3),
      `Expected melody note peak ramp >= 0.3, got ${stats.gainRampPeaks.join(',')}`,
    );

    const stopsBefore = stats.oscillatorsStopped;
    const discBefore = stats.oscillatorsDisconnected;
    audioEngine.stopAmbient();
    assert.ok(stats.oscillatorsStopped - stopsBefore >= 2, 'Expected both wind LFO oscillators to stop');
    assert.ok(stats.oscillatorsDisconnected - discBefore >= 2, 'Expected both wind LFO oscillators to disconnect');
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
    assert.equal(computeNextCityAmbienceDelayMs(0, () => 0.5), 3500);
    assert.equal(computeNextCityAmbienceDelayMs(2, () => 0), 6000);
    assert.equal(computeNextCityAmbienceDelayMs(2, () => 1), 10000);
    assert.equal(computeNextCityAmbienceDelayMs(10, () => 0), 4500);
    assert.equal(computeNextCityAmbienceDelayMs(10, () => 1), 8000);
    assert.equal(computeNextCityAmbienceDelayMs(500, () => 0), CITY_AMBIENCE_MIN_DELAY_MS);
    assert.ok(computeNextCityAmbienceDelayMs(500, () => 0.5) >= CITY_AMBIENCE_MIN_DELAY_MS);
    assert.equal(computeNextCityAmbienceDelayMs(500, () => 1), CITY_AMBIENCE_MIN_DELAY_MS + 2700);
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
    const gainsBefore = stats.gainValues.length;
    const rampsBefore = stats.gainRampPeaks.length;
    for (let i = 0; i < voices.length; i++) {
      audioEngine.playBuildingAmbience(voices[i], { intensity: 0.7, pan: i % 2 === 0 ? 0.35 : -0.35 });
    }
    assert.ok(stats.oscillatorsStarted - oscBefore >= voices.length, 'Every ambience voice must schedule oscillators');
    assert.ok(stats.panValues.some((p) => p > 0) && stats.panValues.some((p) => p < 0), 'Stereo panner should apply pan');
    assert.ok(
      stats.gainValues.slice(gainsBefore).some((v) => v >= 0.6 && v <= 0.7),
      'Building ambience cueGain at intensity 0.7 should be ~0.665 (0.95 * 0.7)',
    );
    assert.ok(
      stats.gainRampPeaks.slice(rampsBefore).some((v) => v >= 0.25),
      'Building ambience voices should ramp tones to >= 0.25 peak',
    );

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

  it('plays roadblock open and close toggle SFX cleanly and skips when muted', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.setMuted(false);
    const oscBefore = stats.oscillatorsStarted;
    const gainsBefore = stats.gainValues.length;
    audioEngine.playRoadblockToggle(true);
    audioEngine.playRoadblockToggle(false);
    assert.equal(
      stats.oscillatorsStarted - oscBefore,
      4,
      'Open and close roadblock cues should each schedule a boom and latch oscillator',
    );
    assert.ok(
      stats.gainValues.slice(gainsBefore).some((v) => v >= 0.14),
      'Roadblock toggle SFX should schedule audible gain peaks',
    );

    audioEngine.setMuted(true);
    const oscMuted = stats.oscillatorsStarted;
    assert.doesNotThrow(() => {
      audioEngine.playRoadblockToggle(true);
      audioEngine.playRoadblockToggle(false);
    });
    assert.equal(stats.oscillatorsStarted, oscMuted, 'Muted engine must not schedule roadblock toggle SFX');
  });

  it('controls music volume independently from sound/ambience volume and persists both separately', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    const mockLs = createMockStorage();
    (globalThis as Record<string, unknown>).window = {
      AudioContext: MockAudioContext,
      localStorage: mockLs.storage,
    };

    // Music volume updates and persists independently of sound volume
    audioEngine.setVolume(0.5);
    audioEngine.setMusicVolume(0.25);
    assert.equal(audioEngine.getVolume(), 0.5);
    assert.equal(audioEngine.getMusicVolume(), 0.25);
    assert.equal(mockLs.map.get('aurelia_audio_volume_v1'), '0.500');
    assert.equal(mockLs.map.get('aurelia_music_volume_v1'), '0.250');

    // Music bus connects directly to limiter (not masterGain), so setting sound volume to 0 does not silence music
    audioEngine.startAmbient();
    const internal = audioEngine as unknown as {
      masterGain: { gain: unknown } | null;
      musicGain: { gain: unknown } | null;
      tickMusic: () => void;
    };
    assert.ok(internal.masterGain && internal.musicGain, 'Both sound and music buses must exist');

    const gainsBeforeSoundZero = stats.gainValues.length;
    audioEngine.setVolume(0);
    assert.equal(audioEngine.getVolume(), 0);
    assert.equal(audioEngine.getMusicVolume(), 0.25, 'Zeroing sound must not change music volume');
    assert.equal(audioEngine.canPlayCityAmbience(Date.now() + 5000), false, 'City ambience pauses when sound volume is 0');
    assert.ok(stats.gainValues.slice(gainsBeforeSoundZero).includes(0), 'Sound bus gain should drop to 0');

    const oscBeforeMusicTick = stats.oscillatorsStarted;
    internal.tickMusic();
    assert.ok(
      stats.oscillatorsStarted > oscBeforeMusicTick,
      'Music must keep playing even when sound volume is 0',
    );

    // Zeroing music volume silences music ticks while leaving sound/SFX audible
    audioEngine.setVolume(0.8);
    const gainsBeforeMusicZero = stats.gainValues.length;
    audioEngine.setMusicVolume(0);
    assert.equal(audioEngine.getMusicVolume(), 0);
    assert.equal(audioEngine.getVolume(), 0.8, 'Zeroing music must not change sound volume');
    assert.ok(stats.gainValues.slice(gainsBeforeMusicZero).includes(0), 'Music bus gain should drop to 0');

    const oscMutedMusic = stats.oscillatorsStarted;
    internal.tickMusic();
    assert.equal(stats.oscillatorsStarted, oscMutedMusic, 'Music volume 0 must skip scheduling lyre notes');

    audioEngine.playClick();
    assert.equal(stats.oscillatorsStarted, oscMutedMusic + 1, 'SFX must still play when music volume is 0');

    // Global mute silences both; raising music volume while muted unmutes cleanly
    audioEngine.setMuted(true);
    assert.equal(audioEngine.muted, true);
    audioEngine.setMusicVolume(0.6);
    assert.equal(audioEngine.muted, false, 'Raising music volume while muted should unmute');
    assert.equal(audioEngine.getMusicVolume(), 0.6);

    audioEngine.stopAmbient();
  });

  it('rotates through multiple distinct Roman music tracks with breathing rests, distinct instruments, and manual track skipping', () => {
    assert.ok(MUSIC_TRACKS.length >= 4, `Expected at least 4 music tracks, got ${MUSIC_TRACKS.length}`);
    const ids = new Set(MUSIC_TRACKS.map((t) => t.id));
    const titles = new Set(MUSIC_TRACKS.map((t) => t.title));
    const tempos = new Set(MUSIC_TRACKS.map((t) => t.stepMs));
    assert.equal(ids.size, MUSIC_TRACKS.length, 'Every track must have a unique id');
    assert.equal(titles.size, MUSIC_TRACKS.length, 'Every track must have a unique title');
    assert.ok(tempos.size >= 3, 'Tracks must vary in tempo');
    for (const t of MUSIC_TRACKS) {
      assert.equal(t.melody.length, 64, `${t.id} should be a 64-step (8-bar A/B) composition`);
      assert.equal(t.harmony.length, 64, `${t.id} harmony should be 64 steps`);
      assert.equal(t.drones.length, 8, `${t.id} should define 8 bar-level modal drones`);
      assert.ok(t.restStepsAfter >= 3, `${t.id} should leave a brief breathing rest before the next track`);
      if (t.drums) assert.equal(t.drums.length, 64, `${t.id} drums should be 64 steps`);
      if (t.counterMelody) assert.equal(t.counterMelody.length, 64, `${t.id} counter-melody should be 64 steps`);
    }

    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'running' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    const seenTransitions: string[] = [];
    const unsubscribe = audioEngine.subscribeMusicTrack((track) => {
      seenTransitions.push(track.id);
    });

    audioEngine.startAmbient();
    const internal = audioEngine as unknown as {
      tickMusic: () => void;
      musicStep: number;
      musicTimerId: unknown;
    };

    // Start ambient already played step 0 of track 0
    assert.equal(audioEngine.getCurrentMusicTrackIndex(), 0);
    assert.equal(audioEngine.getCurrentMusicTrack().id, MUSIC_TRACKS[0].id);

    // Play remaining melody steps of Track 0, then verify breathing rest schedules 0 oscillators, then auto-rotates to Track 1
    const track0 = MUSIC_TRACKS[0];
    for (let s = 1; s < track0.melody.length; s++) {
      internal.tickMusic();
    }
    const oscBeforeRest = stats.oscillatorsStarted;
    for (let r = 0; r < track0.restStepsAfter; r++) {
      internal.tickMusic();
    }
    assert.equal(stats.oscillatorsStarted, oscBeforeRest, 'Breathing rest steps between tracks should stay silent');
    assert.equal(audioEngine.getCurrentMusicTrackIndex(), 1, 'Completing track 0 + rest must auto-advance to track 1');
    assert.equal(internal.musicStep, 0, 'Advancing to next track must reset step to 0');

    // Step through every step of every remaining track to confirm all voices (tibia, harp, pad, drums) schedule cleanly and wrap around
    for (let tIdx = 1; tIdx < MUSIC_TRACKS.length; tIdx++) {
      const tr = MUSIC_TRACKS[tIdx];
      const oscBeforeTrack = stats.oscillatorsStarted;
      for (let s = 0; s < tr.melody.length + tr.restStepsAfter; s++) {
        internal.tickMusic();
      }
      assert.ok(
        stats.oscillatorsStarted - oscBeforeTrack >= 40,
        `Track ${tr.id} must schedule full melodic/harmonic instrumentation`,
      );
    }
    assert.equal(audioEngine.getCurrentMusicTrackIndex(), 0, 'Playlist must cycle cleanly back to track 0 after the last track');
    assert.deepEqual(
      seenTransitions,
      [MUSIC_TRACKS[1].id, MUSIC_TRACKS[2].id, MUSIC_TRACKS[3].id, MUSIC_TRACKS[0].id],
      'Track listeners should receive every automatic rotation in order',
    );

    // Manual nextMusicTrack() immediately advances and schedules the new track's opening notes
    const oscBeforeSkip = stats.oscillatorsStarted;
    const skipped = audioEngine.nextMusicTrack();
    assert.equal(skipped.id, MUSIC_TRACKS[1].id);
    assert.equal(audioEngine.getCurrentMusicTrackIndex(), 1);
    assert.ok(stats.oscillatorsStarted > oscBeforeSkip, 'Skipping track while playing must immediately begin the new track');

    // Manual selectMusicTrack wraps cleanly
    const selected = audioEngine.selectMusicTrack(3);
    assert.equal(selected.id, MUSIC_TRACKS[3].id);
    assert.equal(audioEngine.getCurrentMusicTrackIndex(), 3);

    unsubscribe();
    audioEngine.stopAmbient();
    assert.equal(internal.musicTimerId, null, 'Stopping ambient must clear dynamic music timeout');
  });
});

