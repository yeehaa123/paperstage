/**
 * Renders example outlines to standalone pages that play in a browser,
 * with the drawn cut-outs inline in each stage's inks.
 * `bun scripts/preview.ts examples/a.md [examples/b.md …]` → preview/<name>.html
 */
import { basename, dirname } from "node:path";
import { mkdir, readdir } from "node:fs/promises";
import {
  CUTOUT_SETS,
  STAGE_FONTS,
  cutoutArt,
  parsePaperstage,
  readPaperstage,
  renderPaperstage,
} from "../src/index";
import css from "../src/paperstage.css" with { type: "text" };
import script from "../src/paperstage.boot.js" with { type: "text" };

await mkdir("preview", { recursive: true });
for (const file of process.argv.slice(2)) {
  const { metadata, body } = readPaperstage(await Bun.file(file).text());
  const stage = typeof metadata.stage === "string" ? metadata.stage : undefined;
  const images: Record<string, string> = Object.fromEntries(
    CUTOUT_SETS.flatMap((set) => set.pieces).map((piece) => [
      piece.id,
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cutoutArt(piece.id, stage) ?? "")}`,
    ]),
  );
  // The examples' skies, then the example's own pieces, beside it in a
  // folder of its name.
  const TYPES: Record<string, string> = { svg: "image/svg+xml", png: "image/png", webp: "image/webp" };
  const own = file.replace(/\.md$/, "");
  for (const folder of [`${dirname(file)}/backdrops`, own]) {
    const files = await readdir(folder).catch(() => [] as string[]);
    for (const name of files) {
      const ext = name.split(".").pop() ?? "";
      // A sky ships as webp; its drawing (svg) and raster (png) are only steps.
      if (!TYPES[ext] || (folder !== own && ext !== "webp")) continue;
      const bytes = Buffer.from(await Bun.file(`${folder}/${name}`).arrayBuffer());
      images[name.replace(/\.(svg|png|webp)$/, "")] = `data:${TYPES[ext]};base64,${bytes.toString("base64")}`;
    }
  }
  const title = String(metadata.title ?? basename(file, ".md"));
  const paper = typeof metadata.paper === "string" ? metadata.paper : undefined;
  const markup = renderPaperstage({ title, model: parsePaperstage(body), images, stage, paper });
  const fonts = stage ? STAGE_FONTS[stage] : undefined;
  const out = `preview/${basename(file, ".md")}.html`;
  await Bun.write(
    out,
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${fonts ? `<link rel="stylesheet" href="${fonts}">` : ""}<style>${css}</style></head><body style="margin:0">${markup}<script>${script.replace(/<\/script/gi, "<\\/script")}</script></body></html>`,
  );
  console.log(out);
}
