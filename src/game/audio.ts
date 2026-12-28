// Procedural Web Audio engine (zero external audio dependencies)
// Includes seamless Mediterranean breeze ambience, soft Roman cithara (lyre) music,
// rate-limited viewport-aware building ambience, speaker-audible SFX, master gain bus
// with limiter, and reliable autoplay unlock.

import { BUILDINGS } from './catalog';
import {
  getNextMusicTrackIndex,
  MUSIC_TRACKS,
  type DrumHit,
  type MusicInstrument,
  type MusicTrack,
} from './musicTracks';
import type { BuildingEntity } from './types';

export { MUSIC_TRACKS, type MusicTrack };

export type BuildingAmbienceVoice =
  | 'theater'
  | 'arena'
  | 'lion'
  | 'temple'
  | 'forge'
  | 'workshop'
  | 'education'
  | 'fort'
  | 'market'
  | 'water'
  | 'harbor'
  | 'farm'
  | 'medical';

export const CITY_AMBIENCE_MIN_DELAY_MS = 3800;
export const CITY_AMBIENCE_VOICE_COOLDOWN_MS = 18000;
export const CITY_AMBIENCE_SOLO_COOLDOWN_MS = 12000;
export const FOREGROUND_SFX_QUIET_MS = 1200;

export interface AmbientCityCue {
  voice: BuildingAmbienceVoice;
  building: BuildingEntity;
  proximityGain: number;
  pan: number;
}

const AUDIO_MUTED_KEY = 'aurelia_audio_muted_v1';
const AUDIO_VOLUME_KEY = 'aurelia_audio_volume_v1';
const AUDIO_MUSIC_VOLUME_KEY = 'aurelia_music_volume_v1';
const DEFAULT_VOLUME = 0.75;
const DEFAULT_MUSIC_VOLUME = 0.75;

const AMBIENT_GAIN = 0.13;
const AMBIENT_GUST_DEPTH = 0.075;
const AMBIENT_TARGET_RMS = 0.30;
const MUSIC_GAIN = 0.85;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampVolume(value: number, fallback = DEFAULT_VOLUME): number {
  if (!Number.isFinite(value)) return fallback;
  return clamp(value, 0, 1);
}

export function getBuildingAmbienceVoice(b: BuildingEntity): BuildingAmbienceVoice | null {
  if (b.onFire) return null;
  const def = BUILDINGS[b.type];
  if ((def?.workersRequired ?? 0) > 0 && b.workers <= 0) return null;
  if ((b.type === 'bathhouse' || b.type === 'fountain') && b.watered === false) return null;
  if (
    (b.type === 'theater' || b.type === 'amphitheater' || b.type === 'colosseum' || b.type === 'hippodrome') &&
    !b.feederReady
  ) {
    return null;
  }

  switch (b.type) {
    case 'theater':
    case 'actor_colony':
      return 'theater';
    case 'amphitheater':
    case 'colosseum':
    case 'hippodrome':
    case 'gladiator_school':
    case 'chariot_maker':
      return 'arena';
    case 'lion_house':
      return 'lion';
    case 'temple':
    case 'oracle':
      return 'temple';
    case 'weaponsmith':
    case 'iron_mine':
    case 'marble_quarry':
      return 'forge';
    case 'pottery_workshop':
    case 'furniture_workshop':
    case 'timber_yard':
    case 'clay_pit':
    case 'bakery':
    case 'oil_press':
    case 'winery':
      return 'workshop';
    case 'school':
    case 'academy':
      return 'education';
    case 'fort':
    case 'barracks':
    case 'prefecture':
    case 'ballista_tower':
      return 'fort';
    case 'market':
    case 'forum':
    case 'senate':
    case 'granary':
    case 'warehouse':
      return 'market';
    case 'bathhouse':
    case 'fountain':
      return 'water';
    case 'harbor':
    case 'fishing_wharf':
      return 'harbor';
    case 'wheat_farm':
    case 'fruit_orchard':
    case 'pig_farm':
    case 'olive_grove':
    case 'vineyard':
      return 'farm';
    case 'clinic':
    case 'hospital':
    case 'barber':
    case 'engineer_post':
      return 'medical';
    default:
      return null;
  }
}

export function computeNextCityAmbienceDelayMs(
  visibleEligibleCount: number,
  rng: () => number = Math.random,
): number {
  if (visibleEligibleCount <= 0) return 3500;
  if (visibleEligibleCount <= 3) return 6000 + rng() * 4000;
  if (visibleEligibleCount <= 15) return 4500 + rng() * 3500;
  return CITY_AMBIENCE_MIN_DELAY_MS + rng() * 2700;
}

export function pickAmbientCityCue(
  buildings: BuildingEntity[],
  viewport: { cx: number; cz: number; span: number } | null,
  lastPlayedByVoice: ReadonlyMap<BuildingAmbienceVoice, number>,
  nowMs: number,
  rng: () => number = Math.random,
): { cue: AmbientCityCue | null; visibleEligibleCount: number } {
  const halfSpan = viewport ? Math.max(10, viewport.span * 1.15) : Infinity;
  const groups = new Map<
    BuildingAmbienceVoice,
    { count: number; nearest: BuildingEntity; nearestDist: number }
  >();
  let visibleEligibleCount = 0;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const voice = getBuildingAmbienceVoice(b);
    if (!voice) continue;
    const halfSize = ((b.size ?? BUILDINGS[b.type]?.footprint ?? 1) - 1) * 0.5;
    const bx = b.x + halfSize;
    const bz = b.z + halfSize;
    let dist = 0;
    if (viewport) {
      const dx = bx - viewport.cx;
      const dz = bz - viewport.cz;
      if (Math.max(Math.abs(dx), Math.abs(dz)) > halfSpan) continue;
      dist = Math.hypot(dx, dz);
    }
    visibleEligibleCount++;
    const existing = groups.get(voice);
    if (!existing) {
      groups.set(voice, { count: 1, nearest: b, nearestDist: dist });
    } else {
      existing.count++;
      if (dist < existing.nearestDist) {
        existing.nearest = b;
        existing.nearestDist = dist;
      }
    }
  }

  if (visibleEligibleCount === 0) {
    return { cue: null, visibleEligibleCount: 0 };
  }

  const cooldownMs =
    groups.size >= 2 ? CITY_AMBIENCE_VOICE_COOLDOWN_MS : CITY_AMBIENCE_SOLO_COOLDOWN_MS;
  const eligible: { voice: BuildingAmbienceVoice; weight: number; nearest: BuildingEntity; nearestDist: number }[] = [];
  let totalWeight = 0;

  for (const [voice, entry] of groups.entries()) {
    const lastAt = lastPlayedByVoice.get(voice);
    if (lastAt !== undefined && nowMs - lastAt < cooldownMs) continue;
    const weight = Math.sqrt(entry.count);
    totalWeight += weight;
    eligible.push({ voice, weight, nearest: entry.nearest, nearestDist: entry.nearestDist });
  }

  if (eligible.length === 0 || totalWeight <= 0) {
    return { cue: null, visibleEligibleCount };
  }

  let pick = rng() * totalWeight;
  let chosen = eligible[eligible.length - 1];
  for (let i = 0; i < eligible.length; i++) {
    pick -= eligible[i].weight;
    if (pick <= 0) {
      chosen = eligible[i];
      break;
    }
  }

  let proximityGain = 0.85;
  let pan = 0;
  if (viewport) {
    const zoomFactor = clamp(1 - Math.max(0, viewport.span - 16) / 70, 0.58, 1);
    const distFactor = clamp(1 - (chosen.nearestDist / halfSpan) * 0.35, 0.62, 1);
    proximityGain = zoomFactor * distFactor;
    const halfSize = ((chosen.nearest.size ?? BUILDINGS[chosen.nearest.type]?.footprint ?? 1) - 1) * 0.5;
    const bx = chosen.nearest.x + halfSize;
    pan = clamp((bx - viewport.cx) / Math.max(6, viewport.span * 0.65), -0.55, 0.55);
  }

  return {
    cue: { voice: chosen.voice, building: chosen.nearest, proximityGain, pan },
    visibleEligibleCount,
  };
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
  private ambientHighpass: BiquadFilterNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientPitchLfo: OscillatorNode | null = null;
  private ambientPitchLfoGain: GainNode | null = null;
  private ambientGustLfo: OscillatorNode | null = null;
  private ambientGustLfoGain: GainNode | null = null;
  private ambientWanted = false;
  private musicGain: GainNode | null = null;
  private musicTimerId: ReturnType<typeof setTimeout> | null = null;
  private musicTrackIndex = 0;
  private musicStep = 0;
  private musicTrackListeners = new Set<(track: MusicTrack, index: number) => void>();
  private cachedNoiseBuffer: AudioBuffer | null = null;
  private cachedNoiseCtx: AudioContext | null = null;
  private cachedAmbienceNoiseBuffer: AudioBuffer | null = null;
  private cachedAmbienceNoiseCtx: AudioContext | null = null;
  private lastForegroundSfxMs = -Infinity;
  private resumePromise: Promise<void> | null = null;
  private resumeCtx: AudioContext | null = null;
  private pendingResumeCallbacks: (() => void)[] = [];
  private volume = DEFAULT_VOLUME;
  private musicVolume = DEFAULT_MUSIC_VOLUME;
  public muted = false;

  constructor() {
    const savedMuted = readStorage(AUDIO_MUTED_KEY);
    if (savedMuted === 'true') this.muted = true;
    const savedVol = readStorage(AUDIO_VOLUME_KEY);
    if (savedVol !== null) {
      const parsed = Number(savedVol);
      if (Number.isFinite(parsed)) this.volume = clampVolume(parsed, DEFAULT_VOLUME);
    }
    const savedMusicVol = readStorage(AUDIO_MUSIC_VOLUME_KEY);
    if (savedMusicVol !== null) {
      const parsed = Number(savedMusicVol);
      if (Number.isFinite(parsed)) this.musicVolume = clampVolume(parsed, DEFAULT_MUSIC_VOLUME);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  getMusicTracks(): readonly MusicTrack[] {
    return MUSIC_TRACKS;
  }

  getCurrentMusicTrackIndex(): number {
    return this.musicTrackIndex;
  }

  getCurrentMusicTrack(): MusicTrack {
    return MUSIC_TRACKS[this.musicTrackIndex] ?? MUSIC_TRACKS[0];
  }

  subscribeMusicTrack(listener: (track: MusicTrack, index: number) => void): () => void {
    this.musicTrackListeners.add(listener);
    return () => {
      this.musicTrackListeners.delete(listener);
    };
  }

  private notifyMusicTrackListeners(): void {
    const track = this.getCurrentMusicTrack();
    for (const listener of this.musicTrackListeners) {
      try {
        listener(track, this.musicTrackIndex);
      } catch {
        // Ignore listener errors
      }
    }
  }

  selectMusicTrack(index: number): MusicTrack {
    const total = MUSIC_TRACKS.length;
    const normalized = total > 0 ? ((Math.floor(index) % total) + total) % total : 0;
    this.musicTrackIndex = normalized;
    this.musicStep = 0;
    this.notifyMusicTrackListeners();
    if (this.ambientSource && this.musicGain && !this.muted && this.ctx && this.ctx.state === 'running') {
      if (this.musicTimerId !== null) {
        globalThis.clearTimeout(this.musicTimerId);
        this.musicTimerId = null;
      }
      this.tickMusic();
      this.scheduleNextMusicStep();
    }
    return this.getCurrentMusicTrack();
  }

  nextMusicTrack(): MusicTrack {
    return this.selectMusicTrack(getNextMusicTrackIndex(this.musicTrackIndex, MUSIC_TRACKS.length));
  }

  isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  canPlayCityAmbience(nowMs = Date.now()): boolean {
    return (
      !this.muted &&
      this.volume > 0 &&
      this.isUnlocked() &&
      nowMs - this.lastForegroundSfxMs >= FOREGROUND_SFX_QUIET_MS
    );
  }

  private markForegroundSfx(): void {
    this.lastForegroundSfxMs = Date.now();
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      this.masterGain = null;
      this.masterGainCtx = null;
      this.compressor = null;
      this.cachedNoiseBuffer = null;
      this.cachedNoiseCtx = null;
      this.cachedAmbienceNoiseBuffer = null;
      this.cachedAmbienceNoiseCtx = null;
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

  private getLimiterDestination(ctx: AudioContext): AudioNode {
    this.ensureOutputNode(ctx);
    return this.compressor ?? ctx.destination;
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
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setValueAtTime(nextMuted ? 0 : MUSIC_GAIN * this.musicVolume, this.ctx.currentTime);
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
    const clamped = clampVolume(nextVolume, DEFAULT_VOLUME);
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

  setMusicVolume(nextVolume: number): void {
    const clamped = clampVolume(nextVolume, DEFAULT_MUSIC_VOLUME);
    this.musicVolume = clamped;
    writeStorage(AUDIO_MUSIC_VOLUME_KEY, clamped.toFixed(3));
    if (clamped > 0 && this.muted) {
      this.setMuted(false);
      return;
    }
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setValueAtTime(this.muted ? 0 : MUSIC_GAIN * this.musicVolume, this.ctx.currentTime);
    }
    if (clamped > 0 && !this.muted && this.ambientWanted && !this.ambientSource) {
      this.startAmbient();
    }
  }

  private createSeamlessWindBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 6;
    const fadeLen = Math.min(Math.floor(ctx.sampleRate * 0.35), Math.floor(len / 4));
    const totalLen = len + fadeLen;
    const raw = new Float32Array(totalLen);
    // Paul Kellet 7-state pink noise filter for airy wind texture without sub-bass rumble
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let sum = 0;
    for (let i = 0; i < totalLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = pink;
      if (i < len) sum += pink;
    }
    const mean = sum / len;
    let sumSq = 0;
    for (let i = 0; i < totalLen; i++) {
      const centered = raw[i] - mean;
      raw[i] = centered;
      if (i < len) sumSq += centered * centered;
    }
    const rms = Math.sqrt(sumSq / len) || 1;
    const norm = AMBIENT_TARGET_RMS / rms;

    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.max(-0.98, Math.min(0.98, raw[i] * norm));
    }
    // Equal-power crossfade the extra tail into the opening samples so looping is click-free
    for (let i = 0; i < fadeLen; i++) {
      const a = (i / fadeLen) * Math.PI * 0.5;
      const tailSample = Math.max(-0.98, Math.min(0.98, raw[len + i] * norm));
      data[i] = data[i] * Math.sin(a) + tailSample * Math.cos(a);
    }
    return buf;
  }

  private playLyreNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    level: number,
    attack = 0.014,
  ): void {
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
    filter.frequency.setValueAtTime(Math.min(3400, freq * 6.5), now);
    if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
      filter.frequency.exponentialRampToValueAtTime(Math.max(650, freq * 2.1), now + dur * 0.85);
    }

    overtoneGain.gain.setValueAtTime(0.26, now);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(level, now + attack);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.36), now + dur * 0.45);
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

  private playTibiaNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    level: number,
  ): void {
    // Soft breathy Roman wooden flute (tibia) — smooth attack, gentle 3rd partial warmth
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const partial = ctx.createOscillator();
    const partialGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const noteGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    partial.type = 'triangle';
    partial.frequency.setValueAtTime(freq * 3, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2600, freq * 4.2), now);
    if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
      filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 2.2), now + dur * 0.9);
    }

    partialGain.gain.setValueAtTime(0.08, now);
    const attack = Math.min(0.11, dur * 0.14);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(level, now + attack);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.62), now + dur * 0.68);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    partial.connect(partialGain);
    partialGain.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(dest);

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(partial);
      safeDisconnect(partialGain);
      safeDisconnect(filter);
      safeDisconnect(noteGain);
    };

    osc.start(now);
    partial.start(now);
    osc.stop(now + dur + 0.03);
    partial.stop(now + dur + 0.03);
  }

  private playHarpNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    level: number,
  ): void {
    // Crisp shimmering Mediterranean harp arpeggio pluck
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const harmonicGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const noteGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4200, freq * 7.5), now);
    if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
      filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.4), now + dur * 0.78);
    }

    harmonicGain.gain.setValueAtTime(0.22, now);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(level, now + 0.009);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.28), now + dur * 0.42);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(dest);

    osc.onended = () => {
      safeDisconnect(osc);
      safeDisconnect(harmonic);
      safeDisconnect(harmonicGain);
      safeDisconnect(filter);
      safeDisconnect(noteGain);
    };

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + dur + 0.03);
    harmonic.stop(now + dur + 0.03);
  }

  private playPadNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    level: number,
  ): void {
    // Lush slow-blooming warm string / Roman horn drone bed
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const mixB = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const noteGain = ctx.createGain();

    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(freq, now);
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq * 1.003, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1100, freq * 3.2), now);

    mixB.gain.setValueAtTime(0.24, now);
    const attack = Math.min(0.45, dur * 0.16);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(level, now + attack);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.72), now + dur * 0.75);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    oscA.connect(filter);
    oscB.connect(mixB);
    mixB.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(dest);

    oscA.onended = () => {
      safeDisconnect(oscA);
      safeDisconnect(oscB);
      safeDisconnect(mixB);
      safeDisconnect(filter);
      safeDisconnect(noteGain);
    };

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + dur + 0.04);
    oscB.stop(now + dur + 0.04);
  }

  private playFrameDrum(ctx: AudioContext, dest: AudioNode, hit: Exclude<DrumHit, null>): void {
    // Subtle Roman tympanum hand drum pulse
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (hit === 'dum') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(112, now);
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(56, now + 0.2);
      }
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(filter);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(248, now);
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(142, now + 0.085);
      }
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.onended = () => {
        safeDisconnect(osc);
        safeDisconnect(filter);
        safeDisconnect(gain);
      };
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  private playMusicInstrument(
    ctx: AudioContext,
    dest: AudioNode,
    instrument: MusicInstrument,
    freq: number,
    dur: number,
    level: number,
  ): void {
    switch (instrument) {
      case 'tibia':
        this.playTibiaNote(ctx, dest, freq, dur, level);
        break;
      case 'harp':
        this.playHarpNote(ctx, dest, freq, dur, level);
        break;
      case 'pad':
        this.playPadNote(ctx, dest, freq, dur, level);
        break;
      case 'lyre':
      default:
        this.playLyreNote(ctx, dest, freq, dur, level);
        break;
    }
  }

  private scheduleNextMusicStep(): void {
    if (this.musicTimerId !== null) {
      globalThis.clearTimeout(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (!this.ambientSource || this.muted) return;
    const track = this.getCurrentMusicTrack();
    this.musicTimerId = globalThis.setTimeout(() => {
      this.musicTimerId = null;
      this.tickMusic();
      if (this.ambientSource && !this.muted) {
        this.scheduleNextMusicStep();
      }
    }, track.stepMs);
  }

  private tickMusic(): void {
    if (this.muted || this.musicVolume <= 0 || !this.ctx || this.ctx.state !== 'running' || !this.musicGain) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const ctx = this.ctx;
    const dest = this.musicGain;
    const track = this.getCurrentMusicTrack();
    const phraseLen = track.melody.length;
    const totalSteps = phraseLen + track.restStepsAfter;
    const step = this.musicStep % totalSteps;
    this.musicStep = step + 1;

    if (this.musicStep >= totalSteps) {
      this.musicTrackIndex = getNextMusicTrackIndex(this.musicTrackIndex, MUSIC_TRACKS.length);
      this.musicStep = 0;
      this.notifyMusicTrackListeners();
    }

    // Brief breathing rest between tracks so the breeze and city ambience shine through
    if (step >= phraseLen) return;

    try {
      // Bar-level modal fifth drone every 8 steps
      if (step % 8 === 0) {
        const barIdx = Math.floor(step / 8) % track.drones.length;
        const [rootFreq, fifthFreq] = track.drones[barIdx];
        const barDurSec = (track.stepMs * 8) / 1000;
        this.playMusicInstrument(ctx, dest, track.droneInstrument, rootFreq, barDurSec * 0.96, track.droneGain);
        this.playMusicInstrument(ctx, dest, track.droneInstrument, fifthFreq, barDurSec * 0.9, track.droneGain * 0.68);
      }
      const freq = track.melody[step];
      if (freq !== null && freq !== undefined) {
        this.playMusicInstrument(ctx, dest, track.leadInstrument, freq, track.leadDurSec, track.leadGain);
      }
      const counterFreq = track.counterMelody?.[step];
      if (counterFreq !== null && counterFreq !== undefined && track.counterInstrument) {
        this.playMusicInstrument(
          ctx,
          dest,
          track.counterInstrument,
          counterFreq,
          track.counterDurSec ?? 2.2,
          track.counterGain ?? 0.22,
        );
      }
      const harmonyFreq = track.harmony[step];
      if (harmonyFreq !== null && harmonyFreq !== undefined) {
        this.playMusicInstrument(ctx, dest, track.harmonyInstrument, harmonyFreq, track.harmonyDurSec, track.harmonyGain);
      }
      const drumHit = track.drums?.[step];
      if (drumHit) {
        this.playFrameDrum(ctx, dest, drumHit);
      }
    } catch {
      // Ignore transient scheduling errors
    }
  }

  private startAmbientNodes(ctx: AudioContext): void {
    if (this.muted || this.ambientSource) return;
    try {
      const now = ctx.currentTime;
      const out = this.ensureOutputNode(ctx);
      const buf = this.createSeamlessWindBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      // High-pass removes sub-bass rumble; bandpass shapes an airy Mediterranean breeze
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(360, now);
      if (highpass.Q && typeof highpass.Q.setValueAtTime === 'function') {
        highpass.Q.setValueAtTime(0.7, now);
      }

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(780, now);
      if (filter.Q && typeof filter.Q.setValueAtTime === 'function') {
        filter.Q.setValueAtTime(1.6, now);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(AMBIENT_GAIN, now);

      src.connect(highpass);
      highpass.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(now);

      // Slow LFO sweeps bandpass center (500 Hz <-> 1060 Hz)
      const pitchLfo = ctx.createOscillator();
      const pitchLfoGain = ctx.createGain();
      pitchLfo.type = 'sine';
      pitchLfo.frequency.setValueAtTime(0.095, now);
      pitchLfoGain.gain.setValueAtTime(280, now);
      pitchLfo.connect(pitchLfoGain);
      pitchLfoGain.connect(filter.frequency);
      pitchLfo.start(now);

      // Slow gust LFO gently swells breeze volume (0.055 <-> 0.205)
      const gustLfo = ctx.createOscillator();
      const gustLfoGain = ctx.createGain();
      gustLfo.type = 'sine';
      gustLfo.frequency.setValueAtTime(0.061, now);
      gustLfoGain.gain.setValueAtTime(AMBIENT_GUST_DEPTH, now);
      gustLfo.connect(gustLfoGain);
      gustLfoGain.connect(gain.gain);
      gustLfo.start(now);

      this.ambientSource = src;
      this.ambientHighpass = highpass;
      this.ambientFilter = filter;
      this.ambientGain = gain;
      this.ambientPitchLfo = pitchLfo;
      this.ambientPitchLfoGain = pitchLfoGain;
      this.ambientGustLfo = gustLfo;
      this.ambientGustLfoGain = gustLfoGain;

      // Multi-track procedural Roman soundtrack bed (independent of SFX/ambience volume)
      const musicBus = ctx.createGain();
      musicBus.gain.setValueAtTime(this.muted ? 0 : MUSIC_GAIN * this.musicVolume, now);
      musicBus.connect(this.getLimiterDestination(ctx));
      this.musicGain = musicBus;
      this.tickMusic();
      this.scheduleNextMusicStep();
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
      globalThis.clearTimeout(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (this.ambientPitchLfo) {
      try {
        this.ambientPitchLfo.stop();
      } catch {
        // already stopped
      }
      safeDisconnect(this.ambientPitchLfo);
      this.ambientPitchLfo = null;
    }
    if (this.ambientPitchLfoGain) {
      safeDisconnect(this.ambientPitchLfoGain);
      this.ambientPitchLfoGain = null;
    }
    if (this.ambientGustLfo) {
      try {
        this.ambientGustLfo.stop();
      } catch {
        // already stopped
      }
      safeDisconnect(this.ambientGustLfo);
      this.ambientGustLfo = null;
    }
    if (this.ambientGustLfoGain) {
      safeDisconnect(this.ambientGustLfoGain);
      this.ambientGustLfoGain = null;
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
    if (this.ambientHighpass) {
      safeDisconnect(this.ambientHighpass);
      this.ambientHighpass = null;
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

  private getAmbienceNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.cachedAmbienceNoiseBuffer && this.cachedAmbienceNoiseCtx === ctx) {
      return this.cachedAmbienceNoiseBuffer;
    }
    if (typeof ctx.createBuffer !== 'function') return null;
    try {
      const len = Math.max(1024, Math.floor(ctx.sampleRate * 0.7));
      const raw = new Float32Array(len);
      // Paul Kellet pink noise so bandpass swells carry balanced mid/high energy
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let sum = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        raw[i] = pink;
        sum += pink;
      }
      const mean = sum / len;
      let sumSq = 0;
      for (let i = 0; i < len; i++) {
        const c = raw[i] - mean;
        raw[i] = c;
        sumSq += c * c;
      }
      const rms = Math.sqrt(sumSq / len) || 1;
      const norm = 0.45 / rms;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.max(-0.98, Math.min(0.98, raw[i] * norm));
      }
      this.cachedAmbienceNoiseBuffer = buf;
      this.cachedAmbienceNoiseCtx = ctx;
      return buf;
    } catch {
      return null;
    }
  }

  playBuildingAmbience(
    voice: BuildingAmbienceVoice,
    opts?: { intensity?: number; pan?: number },
  ): void {
    if (this.muted) return;
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const intensity = clamp(opts?.intensity ?? 0.85, 0.15, 1.0);
      const pan = clamp(opts?.pan ?? 0, -0.55, 0.55);

      const cueGain = ctx.createGain();
      cueGain.gain.setValueAtTime(0.95 * intensity, now);
      let panner: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
        try {
          panner = ctx.createStereoPanner();
          panner.pan.setValueAtTime(pan, now);
          cueGain.connect(panner);
          panner.connect(out);
        } catch {
          panner = null;
          cueGain.connect(out);
        }
      } else {
        cueGain.connect(out);
      }

      const busCleanupNodes: { disconnect?: () => void }[] = [cueGain];
      if (panner) busCleanupNodes.push(panner);
      let cleanupAttached = false;
      const attachBusCleanup = (node: { onended: ((ev: Event) => unknown) | null }, extra: { disconnect?: () => void }[]) => {
        const isLast = !cleanupAttached;
        if (isLast) cleanupAttached = true;
        node.onended = () => {
          for (const n of extra) safeDisconnect(n);
          if (isLast) {
            for (const bn of busCleanupNodes) safeDisconnect(bn);
          }
        };
      };

      const scheduleTone = (
        type: OscillatorType,
        freqStart: number,
        freqEnd: number | null,
        offset: number,
        dur: number,
        peak: number,
        attack = 0.012,
        lpfHz?: number,
        isBusOwner = false,
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const st = now + offset;
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, st);
        if (freqEnd !== null) {
          osc.frequency.exponentialRampToValueAtTime(freqEnd, st + dur);
        }
        gain.gain.setValueAtTime(0.0001, st);
        gain.gain.linearRampToValueAtTime(peak, st + attack);
        const mid = st + attack + Math.max(0.01, (dur - attack) * 0.52);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.38), mid);
        gain.gain.exponentialRampToValueAtTime(0.0001, st + dur);

        const cleanup: { disconnect?: () => void }[] = [osc, gain];
        if (lpfHz !== undefined) {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(lpfHz, st);
          osc.connect(filter);
          filter.connect(gain);
          cleanup.push(filter);
        } else {
          osc.connect(gain);
        }
        gain.connect(cueGain);
        if (isBusOwner) attachBusCleanup(osc, cleanup);
        else {
          osc.onended = () => {
            for (const n of cleanup) safeDisconnect(n);
          };
        }
        osc.start(st);
        osc.stop(st + dur + 0.03);
      };

      const scheduleNoiseSwell = (
        offset: number,
        dur: number,
        bandHz: number,
        peak: number,
        attack = 0.08,
        isBusOwner = false,
      ) => {
        const buf = this.getAmbienceNoiseBuffer(ctx);
        if (!buf) return false;
        const src = ctx.createBufferSource();
        const bp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const st = now + offset;
        src.buffer = buf;
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(bandHz, st);
        gain.gain.setValueAtTime(0.0001, st);
        gain.gain.linearRampToValueAtTime(peak, st + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(cueGain);
        const cleanup = [src, bp, gain];
        if (isBusOwner) attachBusCleanup(src, cleanup);
        else {
          src.onended = () => {
            for (const n of cleanup) safeDisconnect(n);
          };
        }
        src.start(st);
        src.stop(st + Math.min(dur + 0.03, 0.69));
        return true;
      };

      switch (voice) {
        case 'theater': {
          // 3 plucked harp notes + distant applause swell
          const notes = Math.random() < 0.5 ? [293.66, 349.23, 440.0] : [440.0, 349.23, 293.66];
          notes.forEach((f, i) => {
            scheduleTone('triangle', f, null, i * 0.18, 0.58, 0.26, 0.012, 2200, i === notes.length - 1);
          });
          scheduleNoiseSwell(0.24, 0.52, 950, 0.24, 0.09);
          break;
        }
        case 'arena': {
          // Stadium cheer swell + brass fifth
          scheduleNoiseSwell(0, 0.64, 680, 0.30, 0.12);
          scheduleTone('sawtooth', 293.66, null, 0.06, 0.72, 0.22, 0.09, 1150, false);
          scheduleTone('sawtooth', 440.0, null, 0.06, 0.78, 0.18, 0.09, 1150, true);
          break;
        }
        case 'lion': {
          // Resonant feline roar + breath swell
          scheduleNoiseSwell(0.02, 0.52, 320, 0.20, 0.09);
          scheduleTone('sawtooth', 145, 88, 0, 0.54, 0.28, 0.06, 560, false);
          scheduleTone('sawtooth', 290, 165, 0, 0.50, 0.16, 0.06, 560, true);
          break;
        }
        case 'temple': {
          // Resonant bronze bell with harmonic shimmer
          scheduleTone('sine', 1046.5, null, 0, 0.75, 0.10, 0.012, 3000, false);
          scheduleTone('triangle', 783.99, null, 0, 1.05, 0.16, 0.012, 2600, false);
          scheduleTone('sine', 523.25, null, 0, 1.4, 0.28, 0.014, 2400, true);
          break;
        }
        case 'forge': {
          // 2-3 rhythmic anvil/chisel strikes
          const hits = Math.random() < 0.5 ? 2 : 3;
          for (let i = 0; i < hits; i++) {
            const off = i * 0.26;
            scheduleTone('sine', 2360 + (i % 2) * 80, 2280, off, 0.16, 0.16, 0.005);
            scheduleTone('triangle', 1180 + (i % 2) * 45, 1140, off, 0.18, 0.26, 0.005, undefined, i === hits - 1);
          }
          break;
        }
        case 'workshop': {
          // 3 crisp woody mallet/craft knocks
          for (let i = 0; i < 3; i++) {
            const off = i * 0.19;
            scheduleTone('triangle', 880 + (i % 2) * 40, 520, off, 0.075, 0.14, 0.005, 1800, false);
            scheduleTone('triangle', 420 + (i % 2) * 32, 230, off, 0.11, 0.28, 0.006, 1300, i === 2);
          }
          break;
        }
        case 'education': {
          // Clear two-note school bell
          scheduleTone('sine', 659.25, null, 0, 0.65, 0.25, 0.012);
          scheduleTone('sine', 493.88, null, 0.24, 0.85, 0.26, 0.012, undefined, true);
          break;
        }
        case 'fort': {
          // Marching double drum + distant brass bugle
          scheduleTone('sine', 155, 78, 0, 0.19, 0.30, 0.008);
          scheduleTone('sine', 145, 74, 0.22, 0.21, 0.30, 0.008);
          scheduleTone('sawtooth', 392.0, 523.25, 0.26, 0.62, 0.22, 0.06, 1350, true);
          break;
        }
        case 'market': {
          // Airy bazaar bustle + bright coin clink
          scheduleNoiseSwell(0, 0.48, 850, 0.22, 0.09);
          scheduleTone('sine', 1320, null, 0.12, 0.2, 0.22, 0.006);
          scheduleTone('sine', 1760, null, 0.19, 0.26, 0.20, 0.006, undefined, true);
          break;
        }
        case 'water': {
          // Fountain splash + 3 sparkling water droplets
          scheduleNoiseSwell(0, 0.56, 1500, 0.22, 0.08);
          scheduleTone('sine', 900, 1350, 0, 0.095, 0.20, 0.008);
          scheduleTone('sine', 1100, 1580, 0.14, 0.095, 0.20, 0.008);
          scheduleTone('sine', 840, 1240, 0.28, 0.1, 0.20, 0.008, undefined, true);
          break;
        }
        case 'harbor': {
          // Resonant bronze ship's bell + gull glide
          scheduleTone('sine', 880, null, 0, 0.8, 0.14, 0.012);
          scheduleTone('sine', 1850, 1320, 0.32, 0.36, 0.13, 0.04);
          scheduleTone('sine', 440, null, 0, 1.2, 0.28, 0.014, undefined, true);
          break;
        }
        case 'farm': {
          // Countryside twin birdsong chirps
          scheduleTone('sine', 2150, 2780, 0, 0.095, 0.18, 0.01);
          scheduleTone('sine', 2780, 2180, 0.095, 0.095, 0.16, 0.008);
          scheduleTone('sine', 2180, 2760, 0.26, 0.095, 0.18, 0.01);
          scheduleTone('sine', 2760, 2180, 0.355, 0.105, 0.16, 0.008, undefined, true);
          break;
        }
        case 'medical': {
          // Clear double ceramic/bronze chime
          scheduleTone('sine', 1280, null, 0, 0.28, 0.20, 0.008);
          scheduleTone('sine', 1640, null, 0.16, 0.34, 0.22, 0.008, undefined, true);
          break;
        }
      }
    });
  }

  playBuild(): void {
    if (this.muted) return;
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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

  playRoadblockToggle(open: boolean): void {
    this.markForegroundSfx();
    this.runWithContext((ctx, out) => {
      const now = ctx.currentTime;
      const boomOsc = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boomOsc.type = 'triangle';
      boomOsc.frequency.setValueAtTime(open ? 210 : 310, now);
      boomOsc.frequency.exponentialRampToValueAtTime(open ? 350 : 140, now + 0.14);
      boomGain.gain.setValueAtTime(0.18, now);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      boomOsc.connect(boomGain);
      boomGain.connect(out);
      boomOsc.onended = () => {
        safeDisconnect(boomOsc);
        safeDisconnect(boomGain);
      };
      boomOsc.start(now);
      boomOsc.stop(now + 0.18);

      const latchOsc = ctx.createOscillator();
      const latchGain = ctx.createGain();
      latchOsc.type = 'sine';
      const latchStart = now + 0.11;
      latchOsc.frequency.setValueAtTime(open ? 640 : 150, latchStart);
      latchOsc.frequency.exponentialRampToValueAtTime(open ? 820 : 95, latchStart + 0.055);
      latchGain.gain.setValueAtTime(0.0001, now);
      latchGain.gain.setValueAtTime(0.14, latchStart);
      latchGain.gain.exponentialRampToValueAtTime(0.001, latchStart + 0.07);
      latchOsc.connect(latchGain);
      latchGain.connect(out);
      latchOsc.onended = () => {
        safeDisconnect(latchOsc);
        safeDisconnect(latchGain);
      };
      latchOsc.start(latchStart);
      latchOsc.stop(latchStart + 0.08);
    });
  }

  playPipette(): void {
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
    this.markForegroundSfx();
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
