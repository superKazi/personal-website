import {
  BAMBOO,
  freshChimeState,
  frequency,
  notesForLengths,
  planChimes,
  type PlannedChime,
} from "./chime.ts";
import type { Config } from "./config.ts";
import type { Panel } from "./panel.ts";
import type { Crossing } from "./rustle.ts";

interface Voice {
  readonly gain: GainNode;
  readonly sources: readonly AudioScheduledSourceNode[];
}

/**
 * The page's active AudioContext. Browsers only let audio start inside a user
 * gesture, so `enable` must be called from the Sound toggle's press.
 * Respects the iOS silent switch: we never override the audio session type.
 */
export const createAudio = (
  panels: readonly Pick<Panel, "length">[],
  { chime: c }: Readonly<Config>,
) => {
  // eslint-disable-next-line functional/no-let
  let ctx: AudioContext | undefined;
  // eslint-disable-next-line functional/no-let
  let enabled = false;
  // eslint-disable-next-line functional/no-let
  let dry: GainNode | undefined;
  // eslint-disable-next-line functional/no-let
  let wet: GainNode | undefined;
  const voices = new Map<number, Voice>();
  // eslint-disable-next-line functional/no-let
  let chimeState = freshChimeState();
  const panelNotes = notesForLengths(
    panels.map((p) => p.length),
    c.notes,
  );

  /** A soft room: decaying stereo noise as a reverb impulse, no audio files. */
  const room = (c: AudioContext, seconds: number) => {
    const length = Math.floor(c.sampleRate * seconds);
    const impulse = c.createBuffer(2, length, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++)
        data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    const reverb = c.createConvolver();
    reverb.buffer = impulse;
    return reverb;
  };

  /**
   * Rounds peaks off smoothly (tanh) instead of chopping them, so the output can
   * never crackle past full scale. A WaveShaper clamps its input to ±1, so the
   * signal is halved first: quiet sound passes unchanged, overs up to 2× stay smooth.
   */
  const softClip = (c: AudioContext) => {
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++)
      curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 2);
    const input = new GainNode(c, { gain: 0.5 });
    const output = new WaveShaperNode(c, { curve, oversample: "2x" });
    input.connect(output);
    return { input, output };
  };

  /** Fade a voice out fast and stop its sources, freeing it for a new note. */
  const silence = (v: Voice, t: number) => {
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, 0.01);
    v.sources.forEach((s) => {
      try {
        s.stop(t + 0.05);
      } catch {
        // already stopped
      }
    });
  };

  /** Create the live nodes for one accepted Chime. */
  const chime = ({
    voiceId,
    note,
    start: t,
    end,
    strength: s,
  }: Readonly<PlannedChime>) => {
    if (!ctx || !dry || !wet) return false;
    const ring = c.ring * BAMBOO.ring;
    // each voice gets an equal share of the volume; the soft clipper handles rare pile-ups.
    // Every gain starts at its scheduled level, not the default 1: Safari sometimes plays a
    // new voice at that default, ~16x too loud (`pnpm run audio-check webkit` catches it).
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(
      (c.volume / c.voices) * (1 - c.dynamics + c.dynamics * s),
      t + c.strike,
    );
    gain.gain.setTargetAtTime(0, t + c.strike, ring / 4);
    gain.connect(dry);
    gain.connect(wet);

    const total = BAMBOO.levels.reduce((a, b) => a + b, 0);
    const freq = frequency(note, c.root);
    const sources = BAMBOO.ratios.map((ratio, i) => {
      const osc = new OscillatorNode(ctx as AudioContext, {
        // a few cents of random detune keeps repeated notes alive
        frequency:
          freq * ratio * 2 ** (((Math.random() - 0.5) * c.detune) / 1200),
      });
      // higher partials fade faster and come in with brightness and a harder strike
      const bright = i === 0 ? 1 : c.brightness * (0.3 + 0.7 * s);
      const level = (BAMBOO.levels[i] * bright) / total;
      const partial = new GainNode(ctx as AudioContext, { gain: level });
      partial.gain.setValueAtTime(level, t);
      partial.gain.setTargetAtTime(0, t, ring / (4 * (1 + i * 1.5)));
      osc.connect(partial).connect(gain);
      osc.start(t);
      osc.stop(end);
      return osc;
    });

    voices.set(voiceId, { gain, sources });
    return true;
  };

  /** Accepted Chimes only: the caller can draw feedback without knowing playback policy. */
  const play = (crossings: readonly Crossing[], dt: number) => {
    if (!enabled) return [];
    const available = Boolean(ctx && dry && wet && ctx.state === "running");
    const plan = planChimes(chimeState, {
      panelNotes,
      crossings,
      now: ctx?.currentTime ?? 0,
      frameDuration: dt,
      available,
      settings: c,
    });
    chimeState = plan.nextState;
    if (!available) return [];
    const feedback = plan.chimes.flatMap((planned) =>
      chime(planned)
        ? [
            {
              strength: planned.strength,
              scalePosition: planned.scalePosition,
            },
          ]
        : [],
    );
    plan.releases.forEach(({ voiceId, at }) => {
      const released = voices.get(voiceId);
      if (released) silence(released, at);
      voices.delete(voiceId);
    });
    plan.expired.forEach((voiceId) => voices.delete(voiceId));
    return feedback;
  };

  const enable = async () => {
    enabled = true;
    if (!ctx) {
      ctx = new AudioContext();
      const clip = softClip(ctx);
      clip.output.connect(ctx.destination);
      const out = clip.input;
      dry = new GainNode(ctx, { gain: 1 });
      dry.connect(out);
      wet = new GainNode(ctx, { gain: c.reverb });
      wet.connect(room(ctx, 1.4)).connect(out);
    }
    await ctx.resume();
  };

  const disable = async () => {
    enabled = false;
    const closing = ctx;
    // Suspending freezes ringing notes and reverb, so a later resume would replay them.
    ctx = dry = wet = undefined;
    voices.clear();
    chimeState = freshChimeState();
    await closing?.close();
  };

  return { enable, disable, play };
};
