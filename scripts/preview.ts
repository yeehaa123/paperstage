/**
 * Renders example outlines to standalone pages that play in a browser,
 * with the drawn cut-outs inline in each stage's inks.
 * `bun scripts/preview.ts examples/a.md [examples/b.md …]` → preview/<name>.html
 */
import { basename } from "node:path";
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
  // The example's own pieces, beside it in a folder of its name.
  const own = file.replace(/\.md$/, "");
  const files = await readdir(own).catch(() => [] as string[]);
  for (const name of files) {
    const type = name.endsWith(".svg") ? "image/svg+xml" : name.endsWith(".png") ? "image/png" : undefined;
    if (!type) continue;
    const bytes = Buffer.from(await Bun.file(`${own}/${name}`).arrayBuffer());
    images[name.replace(/\.(svg|png)$/, "")] = `data:${type};base64,${bytes.toString("base64")}`;
  }
  const title = String(metadata.title ?? basename(file, ".md"));
  const backdrop = typeof metadata.backdrop === "string" ? metadata.backdrop : undefined;
  const markup = renderPaperstage({ title, model: parsePaperstage(body), images, stage, backdrop });
  const fonts = stage ? STAGE_FONTS[stage] : undefined;
  const out = `preview/${basename(file, ".md")}.html`;
  await Bun.write(
    out,
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${fonts ? `<link rel="stylesheet" href="${fonts}">` : ""}<style>${css}</style></head><body style="margin:0">${markup}<script>${script}</script></body></html>`,
  );
  console.log(out);
}
