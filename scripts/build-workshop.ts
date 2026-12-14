// Optional, separate entry point. A player or editor never loads the workshop
// or its drawings. Serve its document, two scripts and only the art listed here.
import { join } from "node:path";
const dir = join(import.meta.dir, "../tools/workshop");
const lib = join(import.meta.dir, "../lib");
const file = (path: string) => Bun.file(join(dir, path));
const built = await Bun.build({
  entrypoints: [join(dir, "workshop.ts")],
  target: "browser",
  format: "iife",
  minify: true,
});
if (!built.success)
  throw new AggregateError(built.logs, "Workshop build failed");
const script = await built.outputs[0]!.text();
const css = await file("workshop.css").text();
const html = (await file("index.html").text()).replace(
  "/* workshop */",
  () => css,
);
const art: Record<string, string> = {};
for (const scene of ["gate", "sky"]) {
  const source = await file(`${scene}.md`).text();
  for (const [, name] of source.matchAll(
    /src="\.\/art\/([\w-]+\.(?:svg|webp))"/g,
  )) {
    if (!name || art[name]) continue;
    const input = file(`art/${name}`);
    const example = name.startsWith("les-")
      ? "a-lesson-that-turns"
      : "how-to-use-paperstage";
    const drawing = file(
      `../../examples/${example}/${name.replace(/\.webp$/, ".png")}`,
    );
    const bytes = (await input.exists())
      ? await input.bytes()
      : await new Bun.Image(drawing).webp({ quality: 90 }).bytes();
    art[name] = Buffer.from(bytes).toString("base64");
  }
}
await Bun.write(
  join(lib, "workshop.js"),
  `export const workshop = ${JSON.stringify({ html, script, art })};\n`,
);
await Bun.write(
  join(lib, "workshop.d.ts"),
  `export declare const workshop: {html: string; script: string; art: Readonly<Record<string,string>>};\n`,
);
