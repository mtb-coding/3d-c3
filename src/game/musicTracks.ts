// Multi-track procedural Roman soundtrack definitions (zero external audio assets).
// Each composition uses a 64-step (8-bar A/B) form with its own mode, tempo,
// instrument pairing, harmonic bed, and optional frame-drum percussion.

export type MusicInstrument = 'lyre' | 'tibia' | 'harp' | 'pad';
export type DrumHit = 'dum' | 'tak' | null;

export interface MusicTrack {
  id: string;
  title: string;
  subtitle: string;
  stepMs: number;
  restStepsAfter: number;
  leadInstrument: MusicInstrument;
  leadGain: number;
  leadDurSec: number;
  counterInstrument?: MusicInstrument;
  counterGain?: number;
  counterDurSec?: number;
  harmonyInstrument: MusicInstrument;
  harmonyGain: number;
  harmonyDurSec: number;
  droneInstrument: MusicInstrument;
  droneGain: number;
  melody: readonly (number | null)[];
  counterMelody?: readonly (number | null)[];
  harmony: readonly (number | null)[];
  drones: readonly [number, number][];
  drums?: readonly DrumHit[];
}

// Equal-temperament pitch table (A4 = 440 Hz)
const N = {
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
} as const;

const _ = null;

export const MUSIC_TRACKS: readonly MusicTrack[] = [
  // 1. Forum at Dawn — D Dorian / Aeolian pastoral cithara with B-section wooden tibia duet
  {
    id: 'forum_dawn',
    title: 'Forum at Dawn',
    subtitle: 'D Dorian · Cithara & Tibia',
    stepMs: 820,
    restStepsAfter: 4,
    leadInstrument: 'lyre',
    leadGain: 0.38,
    leadDurSec: 2.35,
    counterInstrument: 'tibia',
    counterGain: 0.23,
    counterDurSec: 2.4,
    harmonyInstrument: 'lyre',
    harmonyGain: 0.2,
    harmonyDurSec: 1.95,
    droneInstrument: 'pad',
    droneGain: 0.19,
    drones: [
      [N.D3, N.A3],
      [N.C3, N.G3],
      [N.F3, N.C4],
      [N.A2, N.E3],
      [N.Bb2, N.F3],
      [N.C3, N.G3],
      [N.D3, N.A3],
      [N.A2, N.E3],
    ],
    melody: [
      // Section A (bars 1–4)
      N.D4, N.F4, N.A4, _, N.G4, N.F4, N.E4, _,
      N.E4, N.G4, N.A4, N.G4, N.F4, N.E4, N.C4, _,
      N.F4, N.A4, N.C5, _, N.D5, N.C5, N.A4, N.G4,
      N.E4, N.G4, N.A4, N.F4, N.E4, N.D4, _, _,
      // Section B (bars 5–8)
      N.F4, N.A4, N.Bb4, _, N.A4, N.G4, N.F4, N.D4,
      N.E4, N.G4, N.C5, _, N.A4, N.G4, N.E4, N.G4,
      N.A4, N.C5, N.D5, N.C5, N.A4, N.F4, N.G4, N.A4,
      N.G4, N.F4, N.E4, _, N.E4, N.D4, _, _,
    ],
    counterMelody: [
      // Quiet in Section A; answers the lyre warmly in Section B
      _, _, _, _, _, _, _, _,
      _, _, _, _, _, _, _, _,
      _, _, _, _, _, _, _, _,
      _, _, _, _, _, _, _, _,
      N.D4, _, _, N.F4, _, _, N.D4, _,
      N.C4, _, _, N.E4, _, _, N.G4, _,
      N.F4, _, _, N.A4, _, _, N.F4, _,
      N.E4, _, _, N.C4, _, N.D4, _, _,
    ],
    harmony: [
      _, N.A3, _, N.D4, _, N.A3, _, N.C4,
      _, N.G3, _, N.C4, _, N.G3, _, N.A3,
      _, N.C4, _, N.F4, _, N.C4, _, N.A3,
      _, N.A3, _, N.G3, _, N.A3, N.D3, _,
      _, N.F3, _, N.D4, _, N.Bb3, _, N.F3,
      _, N.G3, _, N.C4, _, N.E4, _, N.C4,
      _, N.A3, _, N.D4, _, N.A3, _, N.F3,
      _, N.E3, _, N.A3, _, N.F3, N.D3, _,
    ],
  },

  // 2. Via Aurelia — E Phrygian sunlit caravan road with tibia flute, crisp harp & gentle frame drum
  {
    id: 'via_aurelia',
    title: 'Via Aurelia',
    subtitle: 'E Phrygian · Tibia & Drum',
    stepMs: 620,
    restStepsAfter: 5,
    leadInstrument: 'tibia',
    leadGain: 0.34,
    leadDurSec: 1.75,
    harmonyInstrument: 'harp',
    harmonyGain: 0.21,
    harmonyDurSec: 1.45,
    droneInstrument: 'pad',
    droneGain: 0.17,
    drones: [
      [N.E3, N.B3],
      [N.F3, N.C4],
      [N.G3, N.D4],
      [N.E3, N.B3],
      [N.A2, N.E3],
      [N.G3, N.D4],
      [N.F3, N.C4],
      [N.E3, N.B3],
    ],
    melody: [
      // Section A (bars 1–4)
      N.E4, N.G4, N.A4, N.B4, _, N.C5, N.B4, N.A4,
      N.A4, N.G4, N.F4, N.E4, N.F4, N.G4, N.A4, _,
      N.G4, N.B4, N.D5, _, N.C5, N.B4, N.A4, N.G4,
      N.F4, _, N.G4, N.F4, N.E4, _, _, _,
      // Section B (bars 5–8)
      N.A4, N.C5, N.E5, _, N.D5, N.C5, N.B4, N.A4,
      N.B4, N.D5, N.C5, N.B4, N.A4, N.G4, N.A4, _,
      N.C5, N.B4, N.A4, N.G4, N.F4, N.G4, N.A4, N.F4,
      N.G4, N.F4, N.E4, _, N.D4, N.E4, _, _,
    ],
    harmony: [
      N.B3, _, N.E4, _, N.G4, _, N.E4, _,
      N.C4, _, N.F4, _, N.A4, _, N.F4, _,
      N.D4, _, N.G4, _, N.B4, _, N.G4, _,
      N.B3, _, N.E4, _, N.B3, _, N.E3, _,
      N.E4, _, N.A4, _, N.C5, _, N.A4, _,
      N.D4, _, N.G4, _, N.B4, _, N.G4, _,
      N.C4, _, N.F4, _, N.A4, _, N.C4, _,
      N.B3, _, N.F4, _, N.E4, _, N.B3, _,
    ],
    drums: [
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', 'dum', _, _, _,
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', _, 'dum', 'tak', _,
      'dum', _, _, 'tak', 'dum', _, _, _,
    ],
  },

  // 3. Baths of Neptune — C Ionian / Lydian marble twilight with singing flute, flowing harp & string pads
  {
    id: 'baths_neptune',
    title: 'Baths of Neptune',
    subtitle: 'C Lydian · Harp & Flute',
    stepMs: 920,
    restStepsAfter: 4,
    leadInstrument: 'tibia',
    leadGain: 0.34,
    leadDurSec: 2.8,
    harmonyInstrument: 'harp',
    harmonyGain: 0.22,
    harmonyDurSec: 2.3,
    droneInstrument: 'pad',
    droneGain: 0.2,
    drones: [
      [N.C3, N.G3],
      [N.G3, N.D4],
      [N.A2, N.E3],
      [N.F3, N.C4],
      [N.D3, N.A3],
      [N.E3, N.B3],
      [N.F3, N.C4],
      [N.G3, N.D4],
    ],
    melody: [
      // Section A (bars 1–4)
      N.E4, _, N.G4, _, N.C5, _, N.B4, N.G4,
      N.A4, _, N.G4, _, N.E4, _, N.D4, _,
      N.E4, _, N.A4, N.C5, N.D5, _, N.C5, N.B4,
      N.A4, _, N.G4, N.F4, N.E4, _, N.C4, _,
      // Section B (bars 5–8)
      N.F4, _, N.A4, _, N.D5, _, N.C5, N.A4,
      N.G4, _, N.B4, _, N.E5, _, N.D5, N.B4,
      N.C5, _, N.A4, N.G4, N.F4, _, N.G4, N.A4,
      N.B4, _, N.G4, _, N.E4, N.D4, N.C4, _,
    ],
    harmony: [
      N.C4, N.E4, N.G4, N.B4, N.G4, N.E4, N.C4, _,
      N.G3, N.B3, N.D4, N.Fs4, N.D4, N.B3, N.G3, _,
      N.A3, N.C4, N.E4, N.G4, N.E4, N.C4, N.A3, _,
      N.F3, N.A3, N.C4, N.E4, N.C4, N.A3, N.F3, _,
      N.D3, N.F3, N.A3, N.C4, N.A3, N.F3, N.D3, _,
      N.E3, N.G3, N.B3, N.D4, N.B3, N.G3, N.E3, _,
      N.F3, N.A3, N.C4, N.E4, N.C4, N.A3, N.F3, _,
      N.G3, N.B3, N.D4, N.G4, N.D4, N.B3, N.C4, _,
    ],
  },

  // 4. March of the Legions — A Aeolian / Heroic Dorian civic theme with cithara, tibia & ceremonial tympanum
  {
    id: 'march_legions',
    title: 'March of the Legions',
    subtitle: 'A Dorian · Horn & Drums',
    stepMs: 680,
    restStepsAfter: 5,
    leadInstrument: 'lyre',
    leadGain: 0.38,
    leadDurSec: 2.0,
    counterInstrument: 'tibia',
    counterGain: 0.25,
    counterDurSec: 2.1,
    harmonyInstrument: 'harp',
    harmonyGain: 0.19,
    harmonyDurSec: 1.65,
    droneInstrument: 'pad',
    droneGain: 0.21,
    drones: [
      [N.A2, N.E3],
      [N.G3, N.D4],
      [N.F3, N.C4],
      [N.E3, N.B3],
      [N.C3, N.G3],
      [N.G3, N.D4],
      [N.D3, N.A3],
      [N.E3, N.B3],
    ],
    melody: [
      // Section A (bars 1–4)
      N.A4, _, N.E4, N.A4, N.B4, N.C5, N.B4, N.A4,
      N.G4, _, N.D4, N.G4, N.A4, N.B4, N.A4, N.G4,
      N.F4, N.A4, N.C5, _, N.D5, N.C5, N.B4, N.A4,
      N.B4, _, N.G4, _, N.E4, _, N.G4, N.B4,
      // Section B (bars 5–8 — triumphant Dorian lift)
      N.C5, _, N.G4, N.C5, N.D5, N.E5, N.D5, N.C5,
      N.D5, _, N.B4, N.G4, N.A4, N.B4, N.C5, N.D5,
      N.E5, N.D5, N.C5, N.A4, N.Fs4, N.A4, N.D5, N.C5,
      N.B4, N.A4, N.G4, N.E4, N.A4, _, _, _,
    ],
    counterMelody: [
      N.E4, _, _, _, N.A4, _, _, _,
      N.D4, _, _, _, N.G4, _, _, _,
      N.C4, _, _, _, N.A4, _, _, _,
      N.E4, _, _, _, N.B3, _, _, _,
      N.G4, _, _, _, N.C5, _, _, _,
      N.G4, _, _, _, N.B4, _, _, _,
      N.A4, _, _, _, N.D4, _, N.Fs4, _,
      N.E4, _, _, _, N.A3, _, _, _,
    ],
    harmony: [
      _, N.C4, _, N.E4, _, N.C4, _, N.E4,
      _, N.B3, _, N.D4, _, N.B3, _, N.D4,
      _, N.A3, _, N.C4, _, N.A3, _, N.C4,
      _, N.G3, _, N.B3, _, N.E3, _, _,
      _, N.E4, _, N.G4, _, N.E4, _, N.G4,
      _, N.D4, _, N.G4, _, N.D4, _, N.B3,
      _, N.A3, _, N.D4, _, N.Fs4, _, N.A3,
      _, N.G3, _, N.B3, _, N.E3, N.A3, _,
    ],
    drums: [
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, 'tak', _, 'dum', _, _, _,
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, _, _, 'dum', _, 'tak', _,
      'dum', _, 'tak', _, 'dum', _, _, _,
    ],
  },
];

export function getNextMusicTrackIndex(currentIndex: number, totalTracks = MUSIC_TRACKS.length): number {
  if (totalTracks <= 1) return 0;
  return (Math.max(0, Math.floor(currentIndex)) + 1) % totalTracks;
}
