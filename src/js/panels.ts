import { config } from "./config.ts";
import { generatePanels, type Panel } from "./panel.ts";

const WORD = "KAZI";
// sliced once at load; this size puts the cap at about one device pixel per row on a 2x screen, so Panel edges along diagonals don't step
const FONT_PX = 1024;
const FONT = `800 ${FONT_PX}px Degular`;

export const loadFont = () => document.fonts.load(FONT, WORD);

/** Slice the word into Panels, in order along the word, and color them in seeded runs. */
export const buildPanels = (): Panel[] => {
  const { panels, color } = config;
  const ctx = new OffscreenCanvas(1, 1).getContext("2d", {
    willReadFrequently: true,
  });
  if (!ctx) return [];
  ctx.font = FONT;
  const letters = [...WORD].map((ch) => ({ ch, m: ctx.measureText(ch) }));
  const cap = letters[0].m.actualBoundingBoxAscent;
  const gap = panels.tracking * cap;
  const pad = 8;
  const inkWidths = letters.map(
    ({ m }) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
  );
  const width = Math.ceil(
    inkWidths.reduce((a, b) => a + b, 0) + gap * (WORD.length - 1) + pad * 2,
  );
  const height = Math.ceil(cap + pad * 2);
  ctx.canvas.width = width;
  ctx.canvas.height = height;
  ctx.font = FONT;
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";

  const step = cap / panels.density;
  const columns: number[] = [];
  letters.reduce((left, { ch, m }, i) => {
    const ink = inkWidths[i];
    ctx.fillText(ch, left + m.actualBoundingBoxLeft, pad + cap);
    const n = Math.max(1, Math.round(ink / step));
    const first = left + (ink - (n - 1) * step) / 2;
    for (let j = 0; j < n; j++) columns.push(first + j * step);
    return left + ink + gap;
  }, pad);

  const { data } = ctx.getImageData(0, 0, width, height);
  return generatePanels(
    { data, width, height },
    { columns, cap, pad },
    color,
  );
};
