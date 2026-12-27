import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { audioEngine } from './audio';

const origWindow = (globalThis as Record<string, unknown>).window;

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
  };
  internal.ctx = null;
  internal.masterGain = null;
  internal.masterGainCtx = null;
  internal.compressor = null;
  internal.cachedNoiseBuffer = null;
  internal.cachedNoiseCtx = null;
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
});
