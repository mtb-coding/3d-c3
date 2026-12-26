import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { audioEngine } from './audio';

const origWindow = (globalThis as Record<string, unknown>).window;

function restoreWindow() {
  if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
  else (globalThis as Record<string, unknown>).window = origWindow;
  audioEngine.stopAmbient();
  audioEngine.muted = false;
  (audioEngine as unknown as { ctx: unknown }).ctx = null;
}

afterEach(restoreWindow);

function createMockAudioContext(opts?: { initialState?: 'running' | 'suspended'; throwCtor?: boolean }) {
  const stats = {
    created: 0,
    resumed: 0,
    sourcesStarted: 0,
    sourcesStopped: 0,
    sourcesDisconnected: 0,
    filtersDisconnected: 0,
    gainsDisconnected: 0,
    oscillatorsStarted: 0,
  };

  class MockAudioContext {
    state: 'running' | 'suspended' = opts?.initialState ?? 'running';
    sampleRate = 48000;
    currentTime = 1.0;
    destination = {};
    constructor() {
      if (opts?.throwCtor) throw new Error('AudioContext blocked');
      stats.created++;
    }
    resume() {
      stats.resumed++;
      this.state = 'running';
      return Promise.resolve();
    }
    createBuffer(_ch: number, len: number, _sr: number) {
      const buf = new Float32Array(len);
      return { getChannelData: () => buf };
    }
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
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
          setValueAtTime: () => {},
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
      return {
        type: 'sine',
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: () => {},
        start: () => {
          stats.oscillatorsStarted++;
        },
        stop: () => {},
      };
    }
  }

  return { MockAudioContext, stats };
}

describe('RomanAudioEngine', () => {
  it('degrades gracefully when window or AudioContext is missing or throws', () => {
    delete (globalThis as Record<string, unknown>).window;
    assert.doesNotThrow(() => {
      audioEngine.startAmbient();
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
      audioEngine.startAmbient();
      audioEngine.playBuild();
    });
  });

  it('handles muting, ambient idempotency, stopAmbient cleanup, suspended resume, and all play* methods', () => {
    const { MockAudioContext, stats } = createMockAudioContext({ initialState: 'suspended' });
    (globalThis as Record<string, unknown>).window = { AudioContext: MockAudioContext };

    audioEngine.startAmbient();
    audioEngine.startAmbient(); // idempotent second call
    assert.equal(stats.created, 1);
    assert.equal(stats.resumed, 1, 'Suspended AudioContext should resume');
    assert.equal(stats.sourcesStarted, 1, 'Ambient loop should start only once');

    // All sound effects play oscillators when unmuted
    audioEngine.playBuild();
    audioEngine.playDemolish();
    audioEngine.playUndo();
    audioEngine.playPipette();
    audioEngine.playClash();
    audioEngine.playAlarm();
    audioEngine.playCoin();
    audioEngine.playHorn();
    audioEngine.playFanfare();
    assert.equal(stats.oscillatorsStarted, 1 + 1 + 1 + 1 + 1 + 2 + 2 + 2 + 4);

    // Muting stops and disconnects source, filter, and gain nodes
    audioEngine.setMuted(true);
    assert.equal(audioEngine.muted, true);
    assert.equal(stats.sourcesStopped, 1);
    assert.equal(stats.sourcesDisconnected, 1);
    assert.equal(stats.filtersDisconnected, 1);
    assert.equal(stats.gainsDisconnected, 1);

    const oscBeforeMuted = stats.oscillatorsStarted;
    audioEngine.playBuild();
    audioEngine.playDemolish();
    audioEngine.playFanfare();
    assert.equal(stats.oscillatorsStarted, oscBeforeMuted, 'Muted engine must not schedule oscillators');

    // Unmuting restarts ambient
    audioEngine.setMuted(false);
    assert.equal(stats.sourcesStarted, 2);
  });
});
