// Draws the Game of Life glider for "Have Your Agent Call My Agent", for the
// night stage: `bun examples/have-your-agent-call-my-agent/draw.js`. The
// frames are the rules run, not a picture of them: five frames two
// generations apart, so the glider walks down the grid as the beats go.
import { silhouette, svg } from "../draw-kit.js";

const dir = import.meta.dir;
const CREAM = "#F3E6CC";
const EMBER = "#E2763C";
const LINE = "#4A3726";
const COLS = 10;
const ROWS = 8;
const CELL = 60;

/** One generation of Conway's rules on a set of "x,y" cells. */
function step(cells) {
  const counts = new Map();
  for (const key of cells) {
    const [x, y] = key.split(",").map(Number);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const k = `${x + dx},${y + dy}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
  }
  return new Set(
    [...counts].filter(([k, n]) => n === 3 || (n === 2 && cells.has(k))).map(([k]) => k),
  );
}

const glider = new Set(["2,1", "3,2", "1,3", "2,3", "3,3"]);
const generations = Array.from({ length: 9 }).reduce(
  (list) => [...list, step(list[list.length - 1])],
  [glider],
);

const grid = [
  ...Array.from({ length: COLS + 1 }, (_, i) => `<line x1="${i * CELL}" y1="0" x2="${i * CELL}" y2="${ROWS * CELL}"/>`),
  ...Array.from({ length: ROWS + 1 }, (_, j) => `<line x1="0" y1="${j * CELL}" x2="${COLS * CELL}" y2="${j * CELL}"/>`),
].join("");

[0, 2, 4, 6, 8].forEach((g, frame) => {
  const cells = [...generations[g]]
    .map((k) => k.split(",").map(Number))
    .map(([x, y]) => `<rect x="${x * CELL + 5}" y="${y * CELL + 5}" width="${CELL - 10}" height="${CELL - 10}" rx="4"/>`)
    .join("");
  svg(
    dir,
    `ag-glider-${frame + 1}`,
    `0 0 ${COLS * CELL} ${ROWS * CELL}`,
    [
      `<g stroke="${LINE}" stroke-width="2" opacity="0.7">${grid}</g>`,
      silhouette("c", cells, CREAM, { rim: EMBER, dx: -3, dy: -3 }),
    ],
    `A glider, generation ${g}: Conway's three rules, run.`,
  );
});
