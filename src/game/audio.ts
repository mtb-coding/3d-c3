// Procedural Web Audio engine (zero external audio dependencies)
// Includes seamless Mediterranean breeze ambience, soft Roman cithara (lyre) music,
// speaker-audible SFX, master gain bus with limiter, and reliable autoplay unlock.

const AUDIO_MUTED_KEY = 'aurelia_audio_muted_v1';
const AUDIO_VOLUME_KEY = 'aurelia_audio_volume_v1';
const DEFAULT_VOLUME = 0.75;

const AMBIENT_GAIN = 0.095;
const AMBIENT_TARGET_RMS = 0.35;
const MUSIC_GAIN = 0.34;
const MUSIC_STEP_MS = 1350;

// D Dorian / Aeolian Roman pastoral scale
const LYRE_MELODY: (number | null)[] = [
  293.66, null, 440.0, null, 392.0, 349.23, 329.63, null,
  293.66, null, 329.63, null, 349.23, null, 261.63, null,
  293.66, 349.23, 440.0, null, 523.25, null, 440.0, 392.0,
  349.23, null, 329.63, null, 293.66, null, null, null,
];

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.max(0, Math.min(1, value));
}

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const ls = (globalThis as { localStorage?: Storage }).localStorage;
      return ls ? ls.getItem(key) : null;
    }
  } catch {
    // Ignore storage access errors (private browsing / restricted sandboxes)
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const ls = (globalThis as { localStorage?: Storage }).localStorage;
      if (ls) ls.setItem(key, value);
    }
  } catch {
    // Ignore storage quota/access errors
  }
}

function safeDisconnect(node: { disconnect?: () => void } | null | undefined): void {
  if (!node || typeof node.disconnect !== 'function') return;
  try {
    node.disconnect();
  } catch {
    // Already disconnected
  }
}

class RomanAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterGainCtx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientWanted = false;
  private musicGain: GainNode | null = null;
  private musicTimerId: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private cachedNoiseBuffer: AudioBuffer | null = null;
  private cachedNoiseCtx: AudioContext | null = null;
  private resumePromise: Promise<void> | null = null;
  private resumeCtx: AudioContext | null = null;
  private pendingResumeCallbacks: (() => void)[] = [];
  private volume = DEFAULT_VOLUME;
  public muted = false;

  constructor() {
    const savedMuted = readStorage(AUDIO_MUTED_KEY);
    if (savedMuted === 'true') this.muted = true;
    const savedVol = readStorage(AUDIO_VOLUME_KEY);
    if (savedVol !== null) {
      const parsed = Number(savedVol);
      if (Number.isFinite(parsed)) this.volume = clampVolume(parsed);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      this.masterGain = null;
      this.masterGainCtx = null;
      this.compressor = null;
      this.cachedNoiseBuffer = null;
      this.cachedNoiseCtx = null;
      this.resumePromise = null;
      this.resumeCtx = null;
      this.pendingResumeCallbacks = [];
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    this.ensureOutputNode(this.ctx);
    return this.ctx;
  }

  private ensureOutputNode(ctx: AudioContext): AudioNode {
    if (!this.masterGain || this.masterGainCtx !== ctx) {
      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : this.volume, ctx.currentTime);
      let comp: DynamicsCompressorNode | null = null;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          comp = ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-12, ctx.currentTime);
          comp.knee.setValueAtTime(18, ctx.currentTime);
          comp.ratio.setValueAtTime(4, ctx.currentTime);
          comp.attack.setValueAtTime(0.005, ctx.currentTime);
          comp.release.setValueAtTime(0.12, ctx.currentTime);
          master.connect(comp);
          comp.connect(ctx.destination);
        } catch {
          comp = null;
          master.connect(ctx.destination);
        }
      } else {
        master.connect(ctx.destination);
      }
      this.masterGain = master;
      this.masterGainCtx = ctx;
      this.compressor = comp;
    }
    return this.masterGain;
  }

  private getShortNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.cachedNoiseBuffer && this.cachedNoiseCtx === ctx) {
      return this.cachedNoiseBuffer;
    }
    if (typeof ctx.createBuffer !== 'function') return null;
    try {
      const len = Math.max(256, Math.floor(ctx.sampleRate * 0.18));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.cachedNoiseBuffer = buf;
      this.cachedNoiseCtx = ctx;
      return buf;
    } catch {
      return null;
    }
  }

  private tryResumeContext(ctx: AudioContext, onRunning: () => void): void {
    if (ctx.state === 'running') {
      onRunning();
      return;
    }
    if (ctx.state !== 'suspended' || typeof ctx.resume !== 'function') {
      return;
    }
    if (this.resumeCtx !== ctx) {
      this.resumePromise = null;
      this.resumeCtx = ctx;
      this.pendingResumeCallbacks = [];
    }
    this.pendingResumeCallbacks.push(onRunning);
    if (this.resumePromise) return;

    let promise: Promise<void> | undefined;
    try {
      promise = ctx.resume();
    } catch {
      this.pendingResumeCallbacks = [];
      return;
    }
    const flush = () => {
      this.resumePromise = null;
      this.resumeCtx = null;
      const queued = this.pendingResumeCallbacks;
      this.pendingResumeCallbacks = [];
      if (!this.muted && this.ctx === ctx && ctx.state === 'running') {
        for (const cb of queued) cb();
      }
    };
    // Some synchronous mocks transition state immediately during resume()
    if ((ctx.state as string) === 'running') {
      flush();
      return;
    }
    if (promise && typeof promise.then === 'function') {
      this.resumePromise = promise;
      promise.then(flush).catch(() => {
        this.resumePromise = null;
        this.resumeCtx = null;
        this.pendingResumeCallbacks = [];
      });
    } else {
      this.pendingResumeCallbacks = [];
    }
  }

  private runWithContext(fn: (ctx: AudioContext, out: AudioNode) => void): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tryResumeContext(ctx, () => {
      try {
        fn(ctx, this.ensureOutputNode(ctx));
      } catch {
        // Ignore transient Web Audio scheduling failures
      }
    });
  }

  unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    if (this.ctx && this.ctx.state === 'running' && (!this.ambientWanted || this.ambientSource)) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tryResumeContext(ctx, () => {
      if (this.ambientWanted && !this.ambientSource) {
        this.startAmbientNodes(ctx);
      }
    });
  }

  setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    writeStorage(AUDIO_MUTED_KEY, String(nextMuted));
    if (this.ctx && this.masterGain && this.masterGainCtx === this.ctx) {
      this.masterGain.gain.setValueAtTime(nextMuted ? 0 : this.volume, this.ctx.currentTime);
    }
    if (nextMuted) {
      this.stopAmbientNodes();
    } else {
      this.unlock();
      if (this.ambientWanted) {
        this.startAmbient();
      }
    }
  }

  setVolume(nextVolume: number): void {
    const clamped = clampVolume(nextVolume);
    this.volume = clamped;
    writeStorage(AUDIO_VOLUME_KEY, clamped.toFixed(3));
    if (clamped > 0 && this.muted) {
      this.setMuted(false);
      return;
    }
    if (this.ctx && this.masterGain && this.masterGainCtx === this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
  }

  private createSeamlessWindBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 4;
    const fadeLen = Math.min(Math.floor(ctx.sampleRate * 0.25), Math.floor(len / 4));
    const totalLen = len + fadeLen;
    const raw = new Float32Array(totalLen);
    let last = 0;
    let sumSq = 0;
    for (let i = 0; i < totalLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.032 * white) / 1.032;
      raw[i] = last;
      if (i < len) sumSq += last * last;
    }
    const rms = Math.sqrt(sumSq / len) || 1;
    const norm = AMBIENT_TARGET_RMS / rms;

    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.max(-0.98, Math.min(0.98, raw[i] * norm));
    }
    // Crossfade the extra tail smoothly into the opening samples so looping is click-free
    for (let i = 0; i < fadeLen; i++) {
      const w = i / fadeLen;
      const tailSample = Math.max(-0.98, Math.min(0.98, raw[len + i] * norm));
      data[i] = data[i] * w + tailSample * (1 - w);
    }
    return buf;
  }

  private playLyreNote(ctx: AudioContext, dest: AudioNode, freq: number, dur: number, level: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const noteGain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1900, now);

    overtoneGain.gain.setValueAtTime(0.22, now);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(level, now + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    osc2.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(dest);

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(osc2);
      safeDisconnect(overtoneGain);
      safeDisconnect(filter);
      safeDisconnect(noteGain);
    };

    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.03);
    osc2.stop(now + dur + 0.03);
  }

  private tickMusic(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.musicGain) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const ctx = this.ctx;
    const dest = this.musicGain;
    const step = this.musicStep % LYRE_MELODY.length;
    this.musicStep = (this.musicStep + 1) % LYRE_MELODY.length;

    try {
      // Gentle pastoral fifth drone alternating every 8 steps (D3/A3 -> C3/G3)
      if (step % 8 === 0) {
        const useC = (step / 8) % 2 === 1;
        this.playLyreNote(ctx, dest, useC ? 130.81 : 146.83, 5.2, 0.085);
        this.playLyreNote(ctx, dest, useC ? 196.0 : 220.0, 4.8, 0.055);
      }
      const freq = LYRE_MELODY[step];
      if (freq !== null) {
        this.playLyreNote(ctx, dest, freq, 1.9, 0.14);
      }
    } catch {
      // Ignore transient scheduling errors
    }
  }

  private startAmbientNodes(ctx: AudioContext): void {
    if (this.muted || this.ambientSource) return;
    try {
      const out = this.ensureOutputNode(ctx);
      const buf = this.createSeamlessWindBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(560, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(AMBIENT_GAIN, ctx.currentTime);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start();

      this.ambientSource = src;
      this.ambientFilter = filter;
      this.ambientGain = gain;

      // Soft procedural Roman cithara (lyre) & drone ambient music bed
      const musicBus = ctx.createGain();
      musicBus.gain.setValueAtTime(MUSIC_GAIN, ctx.currentTime);
      musicBus.connect(out);
      this.musicGain = musicBus;
      this.tickMusic();
      this.musicTimerId = globalThis.setInterval(() => this.tickMusic(), MUSIC_STEP_MS);
    } catch {
      // Ignore Web Audio autoplay restriction until next user interaction
    }
  }

  startAmbient(): void {
    this.ambientWanted = true;
    if (this.muted || this.ambientSource) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tryResumeContext(ctx, () => {
      if (this.ambientWanted && !this.ambientSource) {
        this.startAmbientNodes(ctx);
      }
    });
  }

  private stopAmbientNodes(): void {
    if (this.musicTimerId !== null) {
      globalThis.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {
        // already stopped
      }
      safeDisconnect(this.ambientSource);
      this.ambientSource = null;
    }
    if (this.ambientFilter) {
      safeDisconnect(this.ambientFilter);
      this.ambientFilter = null;
    }
    if (this.ambientGain) {
      safeDisconnect(this.ambientGain);
      this.ambientGain = null;
    }
    if (this.musicGain) {
      safeDisconnect(this.musicGain);
      this.musicGain = null;
    }
  }

  stopAmbient(): void {
    this.ambientWanted = false;
    this.stopAmbientNodes();
  }

  playBuild(): void {
    if (this.muted) return;
    this.startAmbient();
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      // Low stone placement thud
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      const base = 170 + (Math.random() * 20 - 10);
      bodyOsc.frequency.setValueAtTime(base, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(72, now + 0.13);
      bodyGain.gain.setValueAtTime(0.3, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(out);
      bodyOsc.onended = () => {
        safeDisconnect(bodyOsc);
        safeDisconnect(bodyGain);
      };
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.16);

      // Crisp mid-range wood/stone tap audible on laptop speakers
      const tapOsc = ctx.createOscillator();
      const tapGain = ctx.createGain();
      tapOsc.type = 'triangle';
      tapOsc.frequency.setValueAtTime(640 + (Math.random() * 60 - 30), now);
      tapOsc.frequency.exponentialRampToValueAtTime(310, now + 0.055);
      tapGain.gain.setValueAtTime(0.16, now);
      tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      tapOsc.connect(tapGain);
      tapGain.connect(out);
      tapOsc.onended = () => {
        safeDisconnect(tapOsc);
        safeDisconnect(tapGain);
      };
      tapOsc.start(now);
      tapOsc.stop(now + 0.075);
    });
  }

  playDemolish(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.22);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(filter);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.25);

      const noiseBuf = this.getShortNoiseBuffer(ctx);
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        const bp = ctx.createBiquadFilter();
        const nGain = ctx.createGain();
        src.buffer = noiseBuf;
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, now);
        nGain.gain.setValueAtTime(0.2, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        src.connect(bp);
        bp.connect(nGain);
        nGain.connect(out);
        src.onended = () => {
          safeDisconnect(src);
          safeDisconnect(bp);
          safeDisconnect(nGain);
        };
        src.start(now);
        src.stop(now + 0.17);
      }
    });
  }

  playClick(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.06);
    });
  }

  playUndo(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.17);
    });
  }

  playPipette(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.12);
    });
  }

  playClash(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(780 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(out);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.13);

      // Metallic gladius overtone
      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1420 + Math.random() * 180, now);
      ring.frequency.exponentialRampToValueAtTime(620, now + 0.1);
      ringGain.gain.setValueAtTime(0.12, now);
      ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      ring.connect(ringGain);
      ringGain.connect(out);
      ring.onended = () => {
        safeDisconnect(ring);
        safeDisconnect(ringGain);
      };
      ring.start(now);
      ring.stop(now + 0.12);
    });
  }

  playAlarm(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      [440, 349.23].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const st = now + idx * 0.14;
        osc.frequency.setValueAtTime(freq, st);
        gain.gain.setValueAtTime(0.24, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
        osc.connect(gain);
        gain.connect(out);
        osc.onended = () => {
          safeDisconnect(osc);
          safeDisconnect(gain);
        };
        osc.start(st);
        osc.stop(st + 0.19);
      });
    });
  }

  playCoin(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      [1046.5, 1396.9].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const st = now + idx * 0.06;
        osc.frequency.setValueAtTime(freq, st);
        gain.gain.setValueAtTime(0.22, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
        osc.connect(gain);
        gain.connect(out);
        osc.onended = () => {
          safeDisconnect(osc);
          safeDisconnect(gain);
        };
        osc.start(st);
        osc.stop(st + 0.17);
      });
    });
  }

  playHorn(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      [220, 330].forEach((freq) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(920, now);
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.22, now + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        osc.onended = () => {
          safeDisconnect(osc);
          safeDisconnect(filter);
          safeDisconnect(gain);
        };
        osc.start(now);
        osc.stop(now + 0.9);
      });
    });
  }

  playFanfare(): void {
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const notes = [392, 523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const start = now + i * 0.09;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.24, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        osc.connect(gain);
        gain.connect(out);
        osc.onended = () => {
          safeDisconnect(osc);
          safeDisconnect(gain);
        };
        osc.start(start);
        osc.stop(start + 0.36);
      });
    });
  }
}

export const audioEngine = new RomanAudioEngine();
