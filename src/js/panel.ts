/** One filled run of a Panel, y0..y1 tall in cap heights. */
export interface Piece {
  readonly y0: number;
  readonly y1: number;
}

/**
 * One upright sheet at `x` along the word, in cap heights. Its pieces are split by a
 * letter's counters but move, color and Chime as one; `length` is how much paper it holds.
 */
export interface Panel {
  readonly x: number;
  readonly pieces: readonly Piece[];
  readonly length: number;
  readonly color: string;
}

/** RGBA pixels and their dimensions, read from the rasterizing shell. */
export interface PanelRaster {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** Where and how to sample the raster, in pixels and cap heights. */
export interface PanelSampling {
  readonly columns: readonly number[];
  readonly cap: number;
  readonly pad: number;
}

export interface PanelColorSettings {
  readonly seed: number;
  readonly runMin: number;
  readonly runMax: number;
  readonly accentChance: number;
  readonly accent: string;
  readonly palette: readonly string[];
}

// small seeded PRNG (mulberry32) so a seed always gives the same colors
const rng = (seed: number) => {
  // eslint-disable-next-line functional/no-let
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    // eslint-disable-next-line functional/no-let
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Filled vertical runs [top, bottom) in one pixel column. */
const columnRuns = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
) => {
  const runs: [number, number][] = [];
  // eslint-disable-next-line functional/no-let
  let start = -1;
  for (let y = 0; y <= height; y++) {
    const filled = y < height && data[(y * width + x) * 4 + 3] > 127;
    if (filled && start < 0) start = y;
    if (!filled && start >= 0) {
      // drop slivers from antialiasing
      if (y - start > 2) runs.push([start, y]);
      start = -1;
    }
  }
  return runs;
};

/** Build ordered Panels from a known raster and color them in seeded runs. */
export const generatePanels = (
  { data, width, height }: Readonly<PanelRaster>,
  { columns, cap, pad }: Readonly<PanelSampling>,
  color: Readonly<PanelColorSettings>,
): Panel[] => {
  const random = rng(color.seed);
  const pick = (prev: string) => {
    if (random() < color.accentChance && prev !== color.accent)
      return color.accent;
    const options = color.palette.filter((c) => c !== prev);
    return options[Math.floor(random() * options.length)] ?? prev;
  };
  const span = color.runMax - color.runMin + 1;

  // eslint-disable-next-line functional/no-let
  let current = "",
    left = 0;
  return columns
    .map((x) => {
      // every column draws its color, even an empty one, so a seed always gives the same colors
      if (left-- <= 0) {
        current = pick(current);
        left = color.runMin + Math.floor(random() * span) - 1;
      }
      const px = Math.min(width - 1, Math.round(x));
      const pieces = columnRuns(data, width, height, px).map(
        ([top, bottom]) => ({
          y0: (pad + cap - bottom) / cap,
          y1: (pad + cap - top) / cap,
        }),
      );
      return {
        x: (x - pad) / cap,
        pieces,
        length: pieces.reduce((sum, p) => sum + p.y1 - p.y0, 0),
        color: current,
      };
    })
    .filter((p) => p.pieces.length);
};
