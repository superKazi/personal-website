import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "./config.ts";
import { createRustle, resetPointerHistory, step } from "./rustle.ts";

// a Panel one cap height tall
const panel = (x: number) => ({ x, pieces: [{ y0: 0, y1: 1 }] });

// 100 Panels spaced like the real word
const panels = Array.from({ length: 100 }, (_, i) => panel(i * 0.04));

// a pointer straight through the middle of every sheet
const ray = {
  y: 0.5,
  z: config.panels.depth / 2,
  slopeY: 0,
  slopeZ: 0,
  source: "pointer" as const,
};

void test("a resting pointer settles the bend, stops uploads and retains crossings", () => {
  const r = createRustle([panel(0)], config);
  const p = { ...ray, x: -0.01, z: config.panels.depth / 4, vx: 0 };
  step(r, p, 1 / 60);
  assert.equal(r.changed, true);
  for (let i = 0; i < 120; i++) step(r, p, 1 / 60);
  assert.equal(r.bend[0], 0.25);
  assert.equal(r.changed, false);
  assert.equal(step(r, { ...p, x: 0.01, vx: 1 }, 1 / 60).length, 1);
  assert.equal(r.changed, true);
});

void test("resize resets pointer crossings but keeps keyboard sweeps", () => {
  for (const source of ["pointer", "keyboard"] as const) {
    const r = createRustle([panel(0)], config);
    const p = { ...ray, source, vx: 1 };
    step(r, { ...p, x: -0.01 }, 1 / 60);
    resetPointerHistory(r);
    const crossings = step(r, { ...p, x: 0.01 }, 1 / 60);
    assert.equal(crossings.length, source === "keyboard" ? 1 : 0);
  }
});

const run = (frameMs: number) => {
  const rustle = createRustle(panels, config);
  const dt = frameMs / 1000;
  // a fast swipe across the whole word, then let go
  const swipe = Math.max(1, Math.round(0.4 / dt));
  // the pointer's velocity, as GSAP Observer reports it
  const vx = 4 / (swipe * dt);
  for (let i = 0; i <= swipe; i++)
    step(rustle, { ...ray, x: (i / swipe) * 4, vx }, dt);
  const peak = Math.max(...rustle.angle.map(Math.abs));
  // six simulated seconds; steps are capped at 50 ms, so count frames, not wall time
  const settle = Math.ceil(6 / Math.min(dt, 0.05));
  for (let i = 0; i < settle; i++) step(rustle, null, dt);
  return { rustle, peak };
};

for (const frameMs of [8, 33, 5000]) {
  void test(`shipped settings stay bounded and settle at ${frameMs} ms frames`, () => {
    const { rustle, peak } = run(frameMs);
    // after a very long frame the push is calm by design, so only real frame rates must move
    if (frameMs < 100)
      assert.ok(peak > 0.05, `a push should move Panels (peak ${peak})`);
    for (const a of rustle.angle) {
      assert.ok(Number.isFinite(a));
      assert.ok(Math.abs(a) <= config.rustle.maxAngle);
      assert.ok(Math.abs(a) < 1e-3, `should settle to rest (angle ${a})`);
    }
    assert.equal(rustle.moving, false);
  });
}

void test("Panels at rest stay at rest without a push", () => {
  const rustle = createRustle(panels, config);
  for (let i = 0; i < 100; i++) step(rustle, null, 0.016);
  assert.ok(rustle.angle.every((a) => a === 0));
});

void test("crossing a Panel reports it once", () => {
  const rustle = createRustle(panels, config);
  step(rustle, { ...ray, x: 0.01, vx: 2.5 }, 0.016);
  const crossed = step(rustle, { ...ray, x: 0.05, vx: 2.5 }, 0.016);
  assert.deepEqual(
    crossed.map((c) => c.panel),
    [1],
  );
});

void test("the same timed swipe bends equally at 30, 60 and 120 FPS", () => {
  const peaks = [30, 60, 120].map((fps) => {
    const r = createRustle([panel(0)], config);
    const angles: number[] = [];
    for (let f = 0; f < fps * 2; f++) {
      step(r, { ...ray, x: -0.1 + (0.1 * f) / fps, vx: 0.1 }, 1 / fps);
      angles.push(Math.abs(r.angle[0]));
    }
    return Math.max(...angles);
  });
  assert.ok(Math.max(...peaks) / Math.min(...peaks) < 1.05);
});

void test("fast oblique sweeps report crossings in travel order", () => {
  for (const [from, to, expected] of [
    [-0.1, 0.6, [0, 1, 2]],
    [0.6, -0.1, [2, 1, 0]],
  ] as const) {
    const r = createRustle([0, 0.04, 0.08].map(panel), config);
    const p = { ...ray, slopeZ: -1.428, vx: 10 };
    step(r, { ...p, x: from }, 0.05);
    assert.deepEqual(
      step(r, { ...p, x: to }, 0.05).map((c) => c.panel),
      expected,
    );
  }
});

void test("a fast oblique swipe bends the Panels it crosses between frames", () => {
  for (const fps of [30, 60, 120]) {
    const r = createRustle([0, 0.04, 0.08].map(panel), config);
    const p = { ...ray, slopeY: 1, slopeZ: -1.428, vx: 0.8 * fps };
    step(r, { ...p, x: -0.36 }, 1 / fps);
    assert.equal(step(r, { ...p, x: 0.44 }, 1 / fps).length, 3);
    assert.ok(r.angle.every((angle) => angle > 0));
  }
});

void test("holes between panel pieces neither bend nor chime", () => {
  const r = createRustle(
    [
      {
        x: 0.04,
        pieces: [
          { y0: 0, y1: 0.2 },
          { y0: 0.8, y1: 1 },
        ],
      },
    ],
    config,
  );
  step(r, { ...ray, x: 0.03, vx: 2 }, 0.016);
  assert.deepEqual(step(r, { ...ray, x: 0.05, vx: 2 }, 0.016), []);
  assert.equal(r.angle[0], 0);
  assert.equal(r.moving, false);
});

void test("reused pointer objects retain the previous crossing position", () => {
  const r = createRustle(panels, config);
  const p = { ...ray, x: 0.01, vx: 2 };
  step(r, p, 0.016);
  p.x = 0.05;
  assert.deepEqual(
    step(r, p, 0.016).map((c) => c.panel),
    [1],
  );
});

void test("reversing at a column does not count the same endpoint twice", () => {
  const r = createRustle(panels, config);
  const p = { ...ray, vx: 2 };
  step(r, { ...p, x: 0.03 }, 0.016);
  assert.equal(step(r, { ...p, x: 0.04 }, 0.016).length, 1);
  assert.equal(step(r, { ...p, x: 0.03 }, 0.016).length, 0);
});

void test("handing off between the keyboard and a real pointer is a jump, not a sweep", () => {
  const r = createRustle(panels, config);
  // the keyboard Rustle ends past the word while the mouse rests at its start
  step(r, { ...ray, x: 4.04, vx: 2, source: "keyboard" }, 0.016);
  assert.deepEqual(step(r, { ...ray, x: 0.01, vx: 0 }, 0.016), []);
});

// sideways offset of a Panel at each of the shader's 12 steps out from the Spine, as drawn
const drawn = (tilt: number, h: number) => {
  const { bendSharpness: sharp, bendWidth: w } = config.rustle;
  const smooth = (u: number) => {
    const t = Math.min(1, Math.max(0, (u - h + w) / (2 * w)));
    return t * t * (3 - 2 * t);
  };
  return Array.from({ length: 12 }, (_, s) => {
    const len = (s + 1) / 12;
    // eslint-disable-next-line functional/no-let
    let x = 0;
    for (let i = 0; i < 12; i++) {
      const u = ((i + 0.5) / 12) * len;
      x += Math.sin(tilt * (u + (smooth(u) - u) * sharp));
    }
    return (x * config.panels.depth * len) / 12;
  });
};

// a jittery hand at each depth: near the Spine the bend sits low and the free edge swings furthest
for (const z of [0.1, 0.5, 0.9])
  for (const vx of [1, 3, 10, 40])
    void test(`neighbouring Panels never pass through each other at depth ${z}, ${vx} cap heights/s`, () => {
      const r = createRustle(panels, config);
      // eslint-disable-next-line functional/no-let
      let worst = Infinity;
      for (let f = 0; f < 360; f++) {
        const x = (f * vx) / 60 + 0.05 * Math.sin(f * 0.7);
        const p = {
          ...ray,
          x,
          z: z * config.panels.depth,
          vx: vx * (1 + 0.6 * Math.sin(f * 1.3)),
        };
        step(r, x < 3 ? p : null, 1 / 60);
        for (let i = 0; i < panels.length - 1; i++) {
          const a = drawn(r.angle[i], r.bend[i]);
          const b = drawn(r.angle[i + 1], r.bend[i + 1]);
          a.forEach((ax, s) => (worst = Math.min(worst, 0.04 + b[s] - ax)));
        }
      }
      assert.ok(
        worst >= 0,
        `sheets overlap by ${(-worst / 0.04).toFixed(2)} spacings`,
      );
    });
