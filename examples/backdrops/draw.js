// Draws the examples' backdrops: skies that hang from the top of the stage
// behind everything else (`place="top" size="full" depth="far"`).
// `bun examples/backdrops/draw.js` writes the SVGs beside this file; then
// `DIR=examples/backdrops SCALE=1 bun examples/cutouts/rasterize.js` makes
// PNGs (the riso skies at SCALE=0.8: their dots compress badly), and
// `magick <sky>.png -quality 78 -define webp:alpha-quality=85 <sky>.webp`
// the webp a brain imports and the previews use. A sky that fades out at its
// foot meets the scenery without a seam.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const W = 1600;
const H = 900;
const dir = import.meta.dir;

/** A small seeded random, so a redraw gives the same sky. */
const random = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const svg = (body, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${defs}</defs>${body}</svg>`;

/** The foot of a sky fades out: a mask from `from` (opaque) to `to` (gone). */
const footMask = (id, from, to) =>
  `<linearGradient id="${id}-g" x1="0" y1="0" x2="0" y2="1"><stop offset="${from}" stop-color="#fff"/><stop offset="${to}" stop-color="#000"/></linearGradient><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#${id}-g)"/></mask>`;

/** Rough, inked edges: a cut or printed shape is never a clean vector. */
const roughFilter = (id, scale = 3, freq = 0.04) =>
  `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`;

/** Ink that misses in places, as a riso drum does. */
const inkFilter = (id) =>
  `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.75" result="holes"/><feComposite in="SourceGraphic" in2="holes" operator="in"/></filter>`;

/** A cloud: overlapping bumps on a flat foot. */
function cloud(x, y, w, h, rand, fill, extra = "") {
  const bumps = 4 + Math.floor(rand() * 3);
  let circles = "";
  for (let i = 0; i < bumps; i++) {
    const t = (i + 0.5) / bumps;
    const r = h * (0.45 + 0.4 * Math.sin(Math.PI * t)) * (0.85 + rand() * 0.3);
    circles += `<circle cx="${(x + t * w).toFixed(1)}" cy="${(y - r * 0.55).toFixed(1)}" r="${r.toFixed(1)}"/>`;
  }
  return `<g fill="${fill}" ${extra}><rect x="${x}" y="${y - h * 0.5}" width="${w}" height="${h * 0.5}" rx="${h * 0.25}"/>${circles}</g>`;
}

/** Halftone dots on a grid turned by `angle`, their radius from `size(x, y)`. */
function halftone({ step, angle, color, size, rand, jitter = 0 }) {
  const a = (angle * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const reach = Math.hypot(W, H);
  let d = "";
  for (let u = -reach; u < reach; u += step) {
    for (let v = -reach; v < reach; v += step) {
      const x = W / 2 + u * cos - v * sin;
      const y = H / 2 + u * sin + v * cos;
      if (x < -step || x > W + step || y < -step || y > H + step) continue;
      const r = size(x, y) * (1 + (rand() - 0.5) * jitter);
      if (r < 0.35) continue;
      // A circle as a path keeps the file small.
      d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
    }
  }
  return `<path fill="${color}" d="${d}"/>`;
}

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** A stars field: small four-pointed sparks and dots. */
function stars(rand, count, { top = 0, bottom = H * 0.6, fill, big = 0.12, glow }) {
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    // More stars high up, fewer near the horizon.
    const y = top + (bottom - top) * Math.pow(rand(), 1.6);
    if (rand() < big) {
      const r = 5 + rand() * 7;
      const k = r * 0.22;
      out += `<path fill="${fill}" ${glow ? `filter="url(#${glow})"` : ""} d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z"/>`;
    } else {
      out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.8 + rand() * 1.8).toFixed(1)}" fill="${fill}" opacity="${(0.45 + rand() * 0.55).toFixed(2)}"/>`;
    }
  }
  return out;
}

/** Stacked bands of cut paper, each with a wavy foot and a hairline shadow. */
function bands(colors, rand, { from = 0, to = H, wave = 18, shadow = "rgba(20,16,50,0.28)" }) {
  const n = colors.length;
  let out = "";
  // Laid from the horizon up: each band hangs from the top of the sky to its
  // scalloped foot, over the band below it, as cut paper is stacked.
  colors
    .map((color, i) => ({ color, i }))
    .reverse()
    .forEach(({ color, i }) => {
      if (i === n - 1) {
        out += `<rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="${color}"/>`;
        return;
      }
      const foot = from + ((to - from) * (i + 1)) / n;
      let d = `M-20 -20L${W + 20} -20L${W + 20} ${foot}`;
      let x = W + 20;
      while (x > -20) {
        const w = 70 + rand() * 150;
        const next = Math.max(-20, x - w);
        const sag = wave * (0.3 + rand() * 0.9);
        d += `A${((x - next) / 2).toFixed(1)} ${sag.toFixed(1)} 0 0 1 ${next.toFixed(1)} ${foot.toFixed(1)}`;
        x = next;
      }
      d += "Z";
      out += `<path d="${d}" fill="${shadow}" transform="translate(0 5)"/>`;
      out += `<path d="${d}" fill="${color}"/>`;
    });
  return out;
}

const skies = {};

/* ---------- riso: halftone skies in the three inks ---------- */

const RISO = { pink: "#ff48b0", blue: "#0078bf", yellow: "#ffe800" };

function risoSky(seed, { sun, clouds: cloudSpots, warm = 1 }) {
  const rand = random(seed);
  const defs =
    footMask("foot", 0.68, 0.98) + inkFilter("ink") + roughFilter("rough", 4, 0.03);
  // Blue falls from the top, pink rises to the horizon, yellow glows round the sun.
  const blue = halftone({
    step: 22,
    angle: 15,
    color: RISO.blue,
    rand,
    jitter: 0.15,
    size: (x, y) => 5.4 * (1 - smooth(y / (H * 0.7))),
  });
  const pink = halftone({
    step: 19,
    angle: 75,
    color: RISO.pink,
    rand,
    jitter: 0.15,
    size: (x, y) => 6.4 * warm * smooth((y - H * 0.22) / (H * 0.55)),
  });
  const glow = halftone({
    step: 16,
    angle: 45,
    color: RISO.yellow,
    rand,
    size: (x, y) => {
      if (!sun) return 0;
      const d = Math.hypot(x - sun.x, y - sun.y) / (sun.r * 3.2);
      return 6.6 * (1 - smooth(d));
    },
  });
  const sunDisc = sun
    ? `<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${RISO.yellow}"/>` +
      // The pink drum is a hair out of register.
      `<circle cx="${sun.x + 9}" cy="${sun.y + 6}" r="${sun.r * 0.92}" fill="${RISO.pink}" opacity="0.55" style="mix-blend-mode:multiply"/>`
    : "";
  let clouds = "";
  for (const c of cloudSpots) {
    clouds += cloud(c.x + 7, c.y + 5, c.w, c.h, random(c.seed), RISO.blue, `opacity="0.55" style="mix-blend-mode:multiply"`);
    clouds += cloud(c.x, c.y, c.w, c.h, random(c.seed), RISO.pink, `opacity="0.9"`);
  }
  return svg(
    `<g mask="url(#foot)"><g>${blue}${pink}${glow}</g><g filter="url(#ink)"><g filter="url(#rough)">${sunDisc}${clouds}</g></g></g>`,
    defs,
  );
}

// The middle of the sky is what a phone shows: the sun stands in it.
skies["pit-sky"] = risoSky(41, {
  sun: { x: 880, y: 230, r: 110 },
  clouds: [
    { x: 560, y: 430, w: 250, h: 70, seed: 8 },
    { x: 1150, y: 330, w: 260, h: 72, seed: 13 },
    { x: 200, y: 500, w: 220, h: 62, seed: 5 },
  ],
});

// The tour has its own moon and stars; its sky is only ink and cloud.
skies["paperstage-sky"] = risoSky(77, {
  clouds: [
    { x: 640, y: 360, w: 280, h: 76, seed: 21 },
    { x: 260, y: 470, w: 220, h: 60, seed: 34 },
  ],
  warm: 1.1,
});

/* ---------- theatre: painted cloth in bands of cut paper ---------- */

function theatreSky(seed, { colors, starCount = 0, sun, wave = 18, clouds: cloudSpots = [], milky }) {
  const rand = random(seed);
  const defs =
    roughFilter("rough", 3, 0.035) +
    `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  let body = bands(colors, rand, { from: 40, to: H * 0.86, wave: wave * 1.6 });
  if (sun)
    body += `<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 1.5}" fill="${sun.halo}" opacity="0.55"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${sun.fill}" stroke="#1f1b3d" stroke-width="3"/>`;
  if (milky) {
    // A drift of fine dust across the sky, densest along its spine.
    let dust = "";
    for (let i = 0; i < 1400; i++) {
      const t = rand();
      const spread = (rand() + rand() + rand() - 1.5) * 90;
      const x = -50 + t * (W + 100);
      const y = 520 - t * 420 + spread;
      dust += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.6 + rand() * 1.3).toFixed(1)}" fill="#f5ecdb" opacity="${(0.25 + rand() * 0.5).toFixed(2)}"/>`;
    }
    body += `<g>${dust}</g>`;
  }
  if (starCount)
    body += stars(rand, starCount, { bottom: H * 0.62, fill: "#fbe7a1", big: 0.14, glow: "glow" });
  // Clouds cut from two papers, with the theatre's key line.
  for (const c of cloudSpots) {
    body += cloud(c.x + 6, c.y + 6, c.w, c.h, random(c.seed), "#1f1b3d", 'opacity="0.35"');
    body += cloud(c.x, c.y, c.w, c.h, random(c.seed), c.fill, 'stroke="#1f1b3d" stroke-width="3"');
    body += cloud(c.x + c.w * 0.12, c.y, c.w * 0.76, c.h * 0.55, random(c.seed + 1), c.light);
  }
  return svg(`<g filter="url(#rough)">${body}</g>`, defs);
}

skies["les-sky-dusk"] = theatreSky(7, {
  colors: ["#2b2660", "#3f3780", "#6a4f97", "#a35f93", "#e2553a", "#f08c4e", "#f7c77a"],
  starCount: 18,
  clouds: [
    { x: 620, y: 300, w: 300, h: 80, seed: 3, fill: "#a35f93", light: "#c47fa8" },
    { x: 1120, y: 470, w: 360, h: 90, seed: 6, fill: "#f08c4e", light: "#f7b277" },
  ],
});
skies["les-sky-sunset"] = theatreSky(9, {
  colors: ["#4b3f8a", "#7d5aa0", "#c4628a", "#e2553a", "#f08c4e", "#f7b765", "#fbe0a0"],
  wave: 22,
  clouds: [
    { x: 180, y: 260, w: 340, h: 90, seed: 4, fill: "#c4628a", light: "#de8aa6" },
    { x: 1060, y: 200, w: 280, h: 74, seed: 8, fill: "#7d5aa0", light: "#9b7ab8" },
    { x: 1180, y: 520, w: 300, h: 80, seed: 12, fill: "#f7b765", light: "#fbd294" },
  ],
});
skies["les-sky-night"] = theatreSky(13, {
  colors: ["#120f2c", "#17143a", "#1f1b4a", "#29245c", "#332d6c", "#3f3780"],
  starCount: 150,
  milky: true,
});

/* ---------- paper: sepia smoke, then an open spring sky ---------- */

function paperSky(seed, { colors, clouds: cloudSpots, cloudFill, sun }) {
  const rand = random(seed);
  const defs =
    footMask("foot", 0.72, 1) +
    roughFilter("rough", 3, 0.03) +
    `<filter id="soft"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#3c200a" flood-opacity="0.3"/></filter>`;
  let body = bands(colors, rand, { from: 30, to: H * 0.7, wave: 14, shadow: "rgba(60,32,10,0.22)" });
  if (sun)
    body += `<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 1.6}" fill="${sun.fill}" opacity="0.3"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${sun.fill}"/>`;
  let clouds = "";
  for (const c of cloudSpots) clouds += cloud(c.x, c.y, c.w, c.h, random(c.seed), c.fill ?? cloudFill);
  return svg(`<g mask="url(#foot)" filter="url(#rough)">${body}<g filter="url(#soft)">${clouds}</g></g>`, defs);
}

skies["org-sky-smog"] = paperSky(3, {
  // Light enough that dark ink reads on it: a haze of smoke, not a storm.
  colors: ["#a89580", "#b5a28b", "#c2af96", "#cfbca0", "#dccaab", "#e8d8b8"],
  cloudFill: "#9d8a74",
  clouds: [
    { x: 620, y: 150, w: 460, h: 130, seed: 4, fill: "#8f7c68" },
    { x: 1180, y: 260, w: 480, h: 140, seed: 6, fill: "#9d8a74" },
    { x: -80, y: 430, w: 420, h: 110, seed: 12, fill: "#b3a089" },
    { x: 760, y: 470, w: 380, h: 100, seed: 15, fill: "#b3a089" },
  ],
});

skies["org-sky-living"] = paperSky(5, {
  colors: ["#9fc2c0", "#b3cfc6", "#c7dbc9", "#d9e4c8", "#e9e7c4", "#f2e6c4"],
  cloudFill: "#fbf3df",
  sun: { x: 740, y: 190, r: 70, fill: "#f6d77f" },
  clouds: [
    { x: 120, y: 300, w: 340, h: 96, seed: 3 },
    { x: 860, y: 380, w: 300, h: 84, seed: 10 },
    { x: 1250, y: 170, w: 260, h: 76, seed: 7 },
    { x: 480, y: 470, w: 240, h: 64, seed: 14 },
  ],
});

/* ---------- night: glows over a dark room ---------- */

skies["brain-aurora"] = (() => {
  const rand = random(19);
  const defs =
    footMask("foot", 0.6, 0.95) +
    `<filter id="blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="38"/></filter>` +
    `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  // A slow arc of light across the sky, violet over amber: the grove's weather.
  const ribbon = (y, amp, color, width, op) =>
    `<path d="M-100 ${y}C 300 ${y - amp} 700 ${y + amp} 1000 ${y - amp * 0.4}S 1500 ${y - amp} 1700 ${y}" stroke="${color}" stroke-width="${width}" fill="none" opacity="${op}" stroke-linecap="round"/>`;
  const aurora =
    ribbon(220, 120, "#7a52d6", 150, 0.55) +
    ribbon(300, 90, "#e2763c", 90, 0.35) +
    ribbon(170, 140, "#b48cff", 50, 0.35);
  return svg(
    `<g mask="url(#foot)"><g filter="url(#blur)">${aurora}</g>${stars(rand, 220, { bottom: H * 0.7, fill: "#f3e6cc", big: 0.06, glow: "glow" })}</g>`,
    defs,
  );
})();

skies["ag-sky"] = (() => {
  const rand = random(29);
  const defs =
    footMask("foot", 0.55, 0.95) +
    roughFilter("rough", 3, 0.03) +
    `<radialGradient id="halo"><stop offset="0" stop-color="#f3d9a4" stop-opacity="0.55"/><stop offset="0.35" stop-color="#e2763c" stop-opacity="0.18"/><stop offset="1" stop-color="#e2763c" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="city" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#e2763c" stop-opacity="0"/><stop offset="1" stop-color="#e2763c" stop-opacity="0.45"/></linearGradient>` +
    `<filter id="blur"><feGaussianBlur stdDeviation="6"/></filter>`;
  // Right of the middle: clear of a centred heading, its glow still in a phone's view.
  const moon = { x: 1300, y: 180, r: 80 };
  let craters = "";
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * moon.r * 0.7;
    craters += `<circle cx="${moon.x + Math.cos(a) * d}" cy="${moon.y + Math.sin(a) * d}" r="${6 + rand() * 14}" fill="#d9bd86" opacity="0.7"/>`;
  }
  const streak = (x, y, w) =>
    `<rect x="${x}" y="${y}" width="${w}" height="10" rx="5" fill="#3a2a1e" opacity="0.85"/>`;
  return svg(
    `<g mask="url(#foot)"><rect width="${W}" height="${H}" fill="url(#city)"/>` +
      `<circle cx="${moon.x}" cy="${moon.y}" r="${moon.r * 4}" fill="url(#halo)"/>` +
      stars(rand, 120, { bottom: H * 0.55, fill: "#f3e6cc", big: 0.05 }) +
      `<g filter="url(#rough)"><circle cx="${moon.x}" cy="${moon.y}" r="${moon.r}" fill="#f3e2bf"/>${craters}</g>` +
      `<g filter="url(#blur)">${streak(960, 200, 420)}${streak(1060, 232, 300)}${streak(560, 420, 300)}${streak(160, 360, 240)}</g></g>`,
    defs,
  );
})();

for (const [name, content] of Object.entries(skies)) {
  writeFileSync(join(dir, `${name}.svg`), content);
  console.log(name, `${(content.length / 1024).toFixed(0)} KB`);
}
