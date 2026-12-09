/**
 * Renders the Paperstage social card (1200×630 JPEG) in Chrome: the riso stage
 * with the landscape set, the name and its line.
 * `bun scripts/build-card.ts <out-dir>`
 */
import { chromium } from "playwright-core";
import { parsePaperstage, renderPaperstage, STAGE_FONTS, CUTOUT_SETS, cutoutArt } from "../src/index";
import css from "../src/paperstage.css" with { type: "text" };
import script from "../src/paperstage.boot.js" with { type: "text" };
const images = Object.fromEntries(CUTOUT_SETS[0]!.pieces.map(p => [p.id, "data:image/svg+xml;base64," + Buffer.from(cutoutArt(p.id, "riso")!).toString("base64")]));
const md = `# Paperstage

Presentations in layers, written as markdown.

<!-- .actor: src="landscape-hills" alt="" place="bottom" size="full" keep -->
<!-- .actor: src="landscape-pines" alt="" place="bottom-left" size="m" depth="front" pivot="bottom" keep -->
<!-- .actor: src="landscape-moon" alt="" place="top-right" size="s" depth="back" keep -->
`;
const markup = renderPaperstage({ title: "Paperstage", model: parsePaperstage(md), images, stage: "riso", backdrop: "none" });
const browser = await chromium.launch({ executablePath: Bun.which("google-chrome-stable")!, headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light" });
await page.setContent(`<!doctype html><html data-theme="light"><head><link rel="stylesheet" href="${STAGE_FONTS.riso}"><style>${css} .ps-controls{display:none!important}</style></head><body style="margin:0">${markup}</body></html>`);
await page.addScriptTag({ content: script });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${process.argv[2] ?? "."}/paperstage-card.jpg`, type: "jpeg", quality: 82 });
await browser.close();
