import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "./config.ts";
import { generatePanels } from "./panel.ts";

void test("a synthetic raster produces exact ordered Panels without Canvas", () => {
  const width = 9;
  const height = 15;
  const data = new Uint8ClampedArray(width * height * 4);
  const fill = (x: number, top: number, bottom: number, alpha = 255) => {
    for (let y = top; y < bottom; y++) data[(y * width + x) * 4 + 3] = alpha;
  };

  fill(0, 0, 1, 127); // below the alpha threshold
  fill(0, 1, 4, 128); // at the threshold: kept
  fill(0, 6, 8); // a two-pixel antialiasing sliver: dropped
  // Column 1 is empty but still advances the seeded color sequence.
  fill(2, 1, 5);
  fill(2, 8, 12); // a counter gap within the same Panel
  fill(3, 4, 6); // no runs left after short-run filtering
  fill(4, 1, 13);
  // Columns 5..7 are empty too, so column 8 starts the third color run.
  fill(8, 1, 13);

  assert.deepEqual(
    generatePanels(
      { data, width, height },
      { columns: [0, 1, 2, 3, 4, 5, 6, 7, 8], cap: 12, pad: 1 },
      config.color,
    ),
    [
      {
        x: -1 / 12,
        pieces: [{ y0: 0.75, y1: 1 }],
        length: 0.25,
        color: "#FFE1D5",
      },
      {
        x: 1 / 12,
        pieces: [
          { y0: 0.6666666666666666, y1: 1 },
          { y0: 0.08333333333333333, y1: 0.4166666666666667 },
        ],
        length: 0.6666666666666666,
        color: "#FFE1D5",
      },
      {
        x: 0.25,
        pieces: [{ y0: 0, y1: 1 }],
        length: 1,
        color: "#92BFDB",
      },
      {
        x: 7 / 12,
        pieces: [{ y0: 0, y1: 1 }],
        length: 1,
        color: "#BFE8D9",
      },
    ],
  );
});
