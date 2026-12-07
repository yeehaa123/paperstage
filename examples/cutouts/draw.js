// Draws the cut-outs for "How to use Storyfold": `bun examples/cutouts/draw.js`.
// One style: flat cut paper in the night stage's warm darks, a thin ember rim
// on the edge the lamp catches (the same shape a hair towards the lamp,
// behind), no outlines; only the moon and the stars glow.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = import.meta.dir;
// The night stage: ember on dark umber, cream for what is lit.
const EMBER = "#E2763C";
const CREAM = "#F3E6CC";
const FAR = "#4A3726";
const MIDDLE = "#2A1D12";
const NEAR = "#0F0A06";
const CLOUD = "#5E4A36";

/** A deterministic random, so the set draws the same every time. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const f1 = (n) => Math.round(n * 10) / 10;
const pts = (list) => list.map(([x, y]) => `${f1(x)},${f1(y)}`).join(" ");

/** A silhouette: the shapes in a fill, with a rim towards the lamp behind. */
function silhouette(id, shapes, fill, { rim = EMBER, dx = -2, dy = -3 } = {}) {
  return {
    defs: `<g id="${id}">${shapes}</g>`,
    use: `<use href="#${id}" fill="${rim}" transform="translate(${dx} ${dy})"/><use href="#${id}" fill="${fill}"/>`,
  };
}

const GLOW = `<filter id="glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="14"/></filter>`;

function svg(name, viewBox, parts, comment) {
  const defs = parts
    .filter((p) => p.defs)
    .map((p) => p.defs)
    .join("");
  const body = parts.map((p) => (typeof p === "string" ? p : p.use)).join("\n  ");
  writeFileSync(
    join(dir, `${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
  <!-- ${comment} -->
  <defs>${GLOW}${defs}</defs>
  ${body}
</svg>
`,
  );
}

/** A ridge line across the width: peaks at random heights, closed to the bottom. */
function ridge(width, height, peaks, low, high, seed, jitter = 0.25) {
  const r = random(seed);
  const step = width / peaks;
  const line = [[0, height]];
  for (let i = 0; i <= peaks; i++) {
    const x = i * step + (i > 0 && i < peaks ? (r() - 0.5) * step * jitter : 0);
    line.push([x, low - r() * (low - high)]);
    if (i < peaks) line.push([x + step / 2, low - r() * (low - high) * 0.35]);
  }
  line.push([width, height]);
  return line;
}

// Far mountains: a long jagged range, the farthest layer, hazy.
{
  const range = ridge(1600, 560, 9, 360, 70, 3);
  const second = ridge(1600, 560, 13, 430, 230, 8);
  svg(
    "mountains",
    "0 0 1600 560",
    [
      silhouette("far2", `<polygon points="${pts(second)}"/>`, "#3A2A1C", { rim: "#6B4E33", dx: 0, dy: -2 }),
      silhouette("far1", `<polygon points="${pts(range)}"/>`, FAR, { rim: "#8A6340", dx: -1, dy: -3 }),
    ],
    "Far mountains: a jagged range, hazy, at the back of the stage.",
  );
}

// Hills: rolling, in the middle plane, lit along their crest.
{
  const r = random(21);
  const n = 6;
  let d = `M0,420 L0,${f1(210 + r() * 60)}`;
  for (let i = 1; i <= n; i++) {
    const x = (1600 / n) * i;
    const y = 150 + r() * 140;
    const cx = x - 1600 / n / 2;
    d += ` Q${f1(cx)},${f1(y - 90 - r() * 60)} ${f1(x)},${f1(y)}`;
  }
  d += " L1600,420 Z";
  svg(
    "hills",
    "0 0 1600 420",
    [silhouette("hills", `<path d="${d}"/>`, MIDDLE)],
    "Rolling hills in the middle plane, their crest catching the lamp.",
  );
}

// Pines: a stand of five, in front, near-black.
{
  const r = random(34);
  const trees = [
    [90, 1.0],
    [210, 1.35],
    [330, 0.9],
    [450, 1.2],
    [560, 0.8],
  ];
  const shapes = trees
    .map(([x, s]) => {
      const base = 640;
      const h = 380 * s;
      const w = 105 * s;
      const tiers = 4;
      let out = `<rect x="${f1(x - 6 * s)}" y="${f1(base - 40 * s)}" width="${f1(12 * s)}" height="${f1(40 * s)}"/>`;
      for (let t = 0; t < tiers; t++) {
        const top = base - h + (t * h) / (tiers + 0.6);
        const bottom = top + h / tiers + 30 * s;
        const half = w * (0.45 + (0.55 * (t + 1)) / tiers) * (0.92 + r() * 0.16);
        out += `<polygon points="${pts([
          [x, top],
          [x + half, bottom - 30 * s],
          [x + half * 0.55, bottom - 34 * s],
          [x + half * 0.9, bottom],
          [x - half * 0.9, bottom],
          [x - half * 0.55, bottom - 34 * s],
          [x - half, bottom - 30 * s],
        ])}"/>`;
      }
      return out;
    })
    .join("");
  svg(
    "pines",
    "0 0 650 640",
    [silhouette("pines", shapes, NEAR)],
    "A stand of five pines in the front plane.",
  );
}

// The moon: cream, glowing, with two soft shadows.
svg(
  "moon",
  "0 0 320 320",
  [
    `<circle cx="160" cy="160" r="92" fill="${CREAM}" opacity=".55" filter="url(#glow)"/>`,
    `<circle cx="160" cy="160" r="84" fill="${CREAM}"/>`,
    `<circle cx="128" cy="138" r="16" fill="#E3D2B2"/>`,
    `<circle cx="190" cy="186" r="11" fill="#E3D2B2"/>`,
    `<circle cx="182" cy="126" r="7" fill="#E3D2B2"/>`,
  ],
  "The moon: lit, with a glow around it.",
);

// A star: a small light, to join into constellations.
svg(
  "star",
  "0 0 120 120",
  [
    `<circle cx="60" cy="60" r="22" fill="${CREAM}" opacity=".5" filter="url(#glow)"/>`,
    `<circle cx="60" cy="60" r="9" fill="${CREAM}"/>`,
  ],
  "A star: one small light.",
);

// A cloud: puffs over a flat base, soft, to hide the moon until removed.
{
  const puffs = [
    [120, 150, 70],
    [210, 110, 92],
    [320, 120, 84],
    [410, 155, 62],
  ];
  const shapes =
    puffs.map(([x, y, rr]) => `<circle cx="${x}" cy="${y}" r="${rr}"/>`).join("") +
    `<rect x="60" y="150" width="400" height="66" rx="33"/>`;
  svg(
    "cloud",
    "0 0 520 240",
    [silhouette("cloud", shapes, CLOUD, { rim: "#9C7F5C", dx: -2, dy: -3 })],
    "A cloud, soft, drifting in front of the moon.",
  );
}

console.log("drew mountains, hills, pines, moon, star, cloud");
