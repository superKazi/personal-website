/** Hirajoshi, a pentatonic scale, as semitones above the root: no two notes clash, in any order. */
const HIRAJOSHI = [0, 2, 3, 7, 8] as const;

/**
 * Bamboo's overtone recipe: frequency ratios and loudness of each partial, and how long it rings.
 * A hollow tube: a strong fundamental and a few quick-fading overtones.
 */
export const BAMBOO = {
  ratios: [1, 2.02, 3.9],
  levels: [1, 0.28, 0.08],
  ring: 1,
} as const;

/** Frequency of note `n` counted up the scale from the root, wrapping into higher octaves. */
export const frequency = (n: number, root: number) => {
  const octave = Math.floor(n / HIRAJOSHI.length);
  const semitone = HIRAJOSHI[n % HIRAJOSHI.length] + 12 * octave;
  return root * 2 ** (semitone / 12);
};

export interface ChimeVoice {
  readonly voiceId: number;
  readonly note: number;
  readonly end: number;
}

export interface ChimeState {
  readonly voices: readonly ChimeVoice[];
  readonly lastStart: number;
  readonly strike: number;
  readonly nextVoiceId: number;
}

export interface ChimeSettings {
  readonly notes: number;
  readonly minSpeed: number;
  readonly maxSpeed: number;
  readonly strike: number;
  readonly ring: number;
  readonly voices: number;
}

export interface PlannedChime {
  readonly voiceId: number;
  readonly note: number;
  readonly start: number;
  readonly end: number;
  readonly strength: number;
  readonly scalePosition: number;
}

export interface VoiceRelease {
  readonly voiceId: number;
  readonly at: number;
}

export const freshChimeState = (): ChimeState => ({
  voices: [],
  lastStart: -Infinity,
  strike: 0,
  nextVoiceId: 0,
});

// Firefox's coarse clock can make a Chime due now already late on the audio thread.
const LOOKAHEAD = 0.03;
// Closer Chimes blur together anyway; skipping them keeps the audio thread light.
const MIN_GAP = 0.012;

/** Replay ordered crossings as Chime decisions without reading a clock or Web Audio. */
export const planChimes = (
  previous: Readonly<ChimeState>,
  {
    lengths,
    crossings,
    now,
    frameDuration,
    available,
    settings,
  }: Readonly<{
    lengths: readonly number[];
    crossings: readonly { panel: number; speed: number }[];
    now: number;
    frameDuration: number;
    available: boolean;
    settings: Readonly<ChimeSettings>;
  }>,
) => {
  const nextState = { ...previous, voices: [...previous.voices] };
  const chimes: PlannedChime[] = [];
  const releases: VoiceRelease[] = [];
  const expired: number[] = [];
  const shortest = Math.min(...lengths);
  const longest = Math.max(...lengths);
  crossings.forEach((crossing, i) => {
    const note = noteForLength(
      lengths[crossing.panel],
      shortest,
      longest,
      settings.notes,
    );
    const target = Math.min(
      1,
      Math.max(
        0,
        (crossing.speed - settings.minSpeed) /
          (settings.maxSpeed - settings.minSpeed),
      ),
    );
    // Smooth uneven pointer speed in crossing order, even when this Chime is rejected.
    nextState.strike += (target - nextState.strike) * 0.25;
    if (!available) return;
    // Preserve travel order by spreading a frame's Chimes over its duration.
    const start = now + LOOKAHEAD + (i / crossings.length) * frameDuration;
    if (start - nextState.lastStart < MIN_GAP) return;
    nextState.lastStart = start;
    nextState.voices.forEach((voice) => {
      if (voice.end <= now) expired.push(voice.voiceId);
    });
    nextState.voices = nextState.voices.filter((voice) => voice.end > now);
    const same = nextState.voices.findIndex((voice) => voice.note === note);
    if (same >= 0) {
      const replaced = nextState.voices.splice(same, 1)[0];
      releases.push({ voiceId: replaced.voiceId, at: start });
    }
    while (nextState.voices.length >= settings.voices) {
      const oldest = nextState.voices.shift();
      if (oldest) releases.push({ voiceId: oldest.voiceId, at: start });
    }
    const voiceId = nextState.nextVoiceId++;
    const end = start + settings.strike + settings.ring * BAMBOO.ring * 1.6;
    nextState.voices.push({ voiceId, note, end });
    chimes.push({
      voiceId,
      note,
      start,
      end,
      strength: nextState.strike,
      scalePosition: note / Math.max(1, settings.notes - 1),
    });
  });
  return { nextState, chimes, releases, expired };
};

/**
 * A Panel's note from its length, like a real chime: the longest rings the root,
 * the shortest `notes - 1` steps up the scale.
 */
export const noteForLength = (
  length: number,
  min: number,
  max: number,
  notes: number,
) => (max > min ? Math.round(((max - length) / (max - min)) * (notes - 1)) : 0);
