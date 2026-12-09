// What the example drawings share: cut paper as SVG. A silhouette is its
// shapes in one fill over the same shapes offset in a rim colour, the edge a
// lamp catches or the shadow paper casts. `svg` writes one drawing.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** A deterministic random, so a set draws the same every time. */
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export const f1 = (n) => Math.round(n * 10) / 10;
export const pts = (list) => list.map(([x, y]) => `${f1(x)},${f1(y)}`).join(" ");

/** The shapes in a fill, over themselves offset in the rim colour. */
export function silhouette(id, shapes, fill, { rim, dx = -3, dy = -3, rimOpacity = 1 } = {}) {
  return {
    defs: `<g id="${id}">${shapes}</g>`,
    use: `${rim ? `<use href="#${id}" fill="${rim}" opacity="${rimOpacity}" transform="translate(${dx} ${dy})"/>` : ""}<use href="#${id}" fill="${fill}"/>`,
  };
}

const GLOW = `<filter id="glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="14"/></filter>`;

/** Writes `<dir>/<name>.svg` from parts: silhouettes, or raw SVG strings. */
export function svg(dir, name, viewBox, parts, comment) {
  const defs = parts.filter((p) => p.defs).map((p) => p.defs).join("");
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

/** A gear: `teeth` square-shouldered teeth round a disc, as one path with a hub hole. */
export function gear(cx, cy, r, teeth, depth, hub) {
  const step = (Math.PI * 2) / teeth;
  const at = (a, rr) => [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  const outline = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    outline.push(at(a - step * 0.3, r), at(a - step * 0.2, r + depth), at(a + step * 0.2, r + depth), at(a + step * 0.3, r));
  }
  const ring = `M${outline.map(([x, y]) => `${f1(x)},${f1(y)}`).join(" L")} Z`;
  const hole = `M${f1(cx + hub)},${f1(cy)} A${hub},${hub} 0 1,0 ${f1(cx - hub)},${f1(cy)} A${hub},${hub} 0 1,0 ${f1(cx + hub)},${f1(cy)} Z`;
  return `<path fill-rule="evenodd" d="${ring} ${hole}"/>`;
}
