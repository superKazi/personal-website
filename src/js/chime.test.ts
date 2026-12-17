import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "./config.ts";
import { freshChimeState, notesForLengths, planChimes } from "./chime.ts";

const settings = {
  ...config.chime,
  notes: 5,
  minSpeed: 0,
  maxSpeed: 10,
};

void test("plans Panel pitches, smoothed strengths and Chimes spread across a frame", () => {
  const plan = planChimes(freshChimeState(), {
    panelNotes: notesForLengths([1, 0.75, 0.5], settings.notes),
    crossings: [
      { panel: 0, speed: -1 },
      { panel: 1, speed: 5 },
      { panel: 2, speed: 20 },
    ],
    now: 10,
    frameDuration: 0.06,
    available: true,
    settings,
  });

  assert.deepEqual(
    plan.chimes.map(({ voiceId, note, strength, scalePosition }) => ({
      voiceId,
      note,
      strength,
      scalePosition,
    })),
    [
      { voiceId: 0, note: 0, strength: 0, scalePosition: 0 },
      { voiceId: 1, note: 2, strength: 0.125, scalePosition: 0.5 },
      { voiceId: 2, note: 4, strength: 0.34375, scalePosition: 1 },
    ],
  );
  [10.03, 10.05, 10.07].forEach((start, i) =>
    assert.ok(Math.abs(plan.chimes[i].start - start) < 1e-9),
  );
  assert.deepEqual(plan.releases, []);
  assert.ok(Math.abs(plan.nextState.lastStart - 10.07) < 1e-9);
  assert.equal(plan.nextState.strike, 0.34375);
});

void test("gap-rejected crossings smooth strength without producing feedback", () => {
  const input = {
    panelNotes: notesForLengths([1, 0.875, 0.75, 0.625, 0.5], settings.notes),
    crossings: [0, 1, 2, 3, 4].map((panel) => ({ panel, speed: 10 })),
    now: 0,
    frameDuration: 0.021,
    available: true,
    settings,
  };
  const first = planChimes(freshChimeState(), input);
  assert.deepEqual(
    first.chimes.map(({ note, strength }) => ({ note, strength })),
    [
      { note: 0, strength: 0.25 },
      { note: 3, strength: 0.68359375 },
    ],
  );

  const rejected = planChimes(first.nextState, {
    ...input,
    crossings: [{ panel: 0, speed: 0 }],
    now: 0.024,
    frameDuration: 0.016,
  });
  assert.deepEqual(rejected.chimes, []);
  assert.equal(rejected.nextState.strike, 0.572021484375);

  const accepted = planChimes(rejected.nextState, {
    ...input,
    crossings: [{ panel: 0, speed: 0 }],
    now: 0.025,
    frameDuration: 0.016,
  });
  assert.equal(accepted.chimes.length, 1);
  assert.equal(accepted.chimes[0].strength, 0.42901611328125);
});

void test("the 12 ms minimum gap rejects closer Chimes and admits later ones", () => {
  const input = {
    panelNotes: notesForLengths([1], settings.notes),
    crossings: [{ panel: 0, speed: 10 }],
    frameDuration: 0.016,
    available: true,
    settings,
  };
  const first = planChimes(freshChimeState(), { ...input, now: 0 });
  assert.equal(
    planChimes(first.nextState, { ...input, now: 0.011999 }).chimes.length,
    0,
  );
  assert.equal(
    planChimes(first.nextState, { ...input, now: 0.012001 }).chimes.length,
    1,
  );

  // Subtracting scheduled starts rounds a nominal 12 ms gap differently at different clock times.
  assert.equal(
    planChimes(first.nextState, { ...input, now: 0.012 }).chimes.length,
    0,
  );
  const later = planChimes(freshChimeState(), { ...input, now: 1 });
  assert.equal(
    planChimes(later.nextState, { ...input, now: 1.012 }).chimes.length,
    1,
  );
});

void test("unavailable playback returns no feedback but preserves strike smoothing", () => {
  const input = {
    panelNotes: notesForLengths([1], settings.notes),
    crossings: [{ panel: 0, speed: 10 }],
    now: 0,
    frameDuration: 0.016,
    settings,
  };
  const unavailable = planChimes(freshChimeState(), {
    ...input,
    available: false,
  });
  assert.deepEqual(unavailable.chimes, []);
  assert.deepEqual(unavailable.releases, []);
  assert.equal(unavailable.nextState.strike, 0.25);
  assert.equal(unavailable.nextState.lastStart, -Infinity);
  assert.deepEqual(unavailable.nextState.voices, []);

  const available = planChimes(unavailable.nextState, {
    ...input,
    available: true,
  });
  assert.equal(available.chimes[0].strength, 0.4375);
});

void test("equal lengths share the root and reversed crossings retain travel order", () => {
  const input = {
    now: 0,
    frameDuration: 0.12,
    available: true,
    settings,
  };
  const equal = planChimes(freshChimeState(), {
    ...input,
    panelNotes: notesForLengths([0.75, 0.75], settings.notes),
    crossings: [
      { panel: 0, speed: 10 },
      { panel: 1, speed: 10 },
    ],
  });
  assert.deepEqual(
    equal.chimes.map(({ note, scalePosition }) => ({ note, scalePosition })),
    [
      { note: 0, scalePosition: 0 },
      { note: 0, scalePosition: 0 },
    ],
  );

  const reversed = planChimes(freshChimeState(), {
    ...input,
    panelNotes: notesForLengths([1, 0.75, 0.5], settings.notes),
    crossings: [
      { panel: 2, speed: 10 },
      { panel: 1, speed: 10 },
      { panel: 0, speed: 10 },
    ],
  });
  assert.deepEqual(
    reversed.chimes.map(({ note }) => note),
    [4, 2, 0],
  );
});

void test("a fresh session has no timing, strength or voice history", () => {
  assert.deepEqual(freshChimeState(), {
    voices: [],
    lastStart: -Infinity,
    strike: 0,
    nextVoiceId: 0,
  });
});

void test("repeated pitches give way before the oldest voice at capacity", () => {
  const input = {
    panelNotes: notesForLengths([1, 0.875, 0.75, 0.625, 0.5], settings.notes),
    now: 0,
    frameDuration: 0.4,
    available: true,
    settings: { ...settings, voices: 3 },
  };
  const full = planChimes(freshChimeState(), {
    ...input,
    crossings: [0, 1, 2, 3].map((panel) => ({ panel, speed: 10 })),
  });
  assert.equal(full.releases.length, 1);
  assert.equal(full.releases[0].voiceId, 0);
  assert.ok(Math.abs(full.releases[0].at - 0.33) < 1e-9);
  assert.deepEqual(
    full.nextState.voices.map(({ voiceId, note }) => ({ voiceId, note })),
    [
      { voiceId: 1, note: 1 },
      { voiceId: 2, note: 2 },
      { voiceId: 3, note: 3 },
    ],
  );

  const repeated = planChimes(full.nextState, {
    ...input,
    crossings: [{ panel: 3, speed: 10 }],
    now: 0.5,
    frameDuration: 0.016,
  });
  assert.deepEqual(repeated.releases, [{ voiceId: 3, at: 0.53 }]);
  assert.deepEqual(
    repeated.nextState.voices.map(({ voiceId }) => voiceId),
    [1, 2, 4],
  );

  const overflow = planChimes(repeated.nextState, {
    ...input,
    crossings: [{ panel: 4, speed: 10 }],
    now: 0.6,
    frameDuration: 0.016,
  });
  assert.deepEqual(overflow.releases, [{ voiceId: 1, at: 0.63 }]);
  assert.deepEqual(
    overflow.nextState.voices.map(({ voiceId }) => voiceId),
    [2, 4, 5],
  );
});

void test("expired voices disappear without a release", () => {
  const input = {
    panelNotes: notesForLengths([1], settings.notes),
    crossings: [{ panel: 0, speed: 10 }],
    now: 0,
    frameDuration: 0.016,
    available: true,
    settings: { ...settings, ring: 0.1 },
  };
  const first = planChimes(freshChimeState(), input);
  assert.ok(Math.abs(first.nextState.voices[0].end - 0.195) < 1e-9);
  const next = planChimes(first.nextState, { ...input, now: 0.2 });
  assert.deepEqual(next.releases, []);
  assert.deepEqual(next.expired, [0]);
  assert.deepEqual(
    next.nextState.voices.map(({ voiceId }) => voiceId),
    [1],
  );
});
