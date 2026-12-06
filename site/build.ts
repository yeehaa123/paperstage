/**
 * Builds storyfold.tech into dist/site: the home page, itself a storyfold, and
 * /try/, where anyone writes one and watches it play.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseStoryfold } from "../src/parse";
import { readStoryfold, renderPage } from "../src/page";

const root = join(import.meta.dir, "..");
const out = join(root, "dist/site");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "try"), { recursive: true });

// The home page: the landing storyfold, played. A warning fails the build.
const landing = readFileSync(join(import.meta.dir, "landing.md"), "utf8");
const { warnings } = parseStoryfold(readStoryfold(landing).body);
if (warnings.length) throw new Error(`landing.md: ${warnings.join("; ")}`);
const icon = `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`;
writeFileSync(
  join(out, "index.html"),
  renderPage(landing).replace("</head>", `${icon}\n</head>`),
);
writeFileSync(
  join(out, "favicon.svg"),
  readFileSync(join(import.meta.dir, "favicon.svg"), "utf8"),
);

// The try page: the editor, with the library bundled for the browser.
const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "try.ts")],
  target: "browser",
  minify: true,
});
if (!bundle.success) throw new AggregateError(bundle.logs, "try.ts did not build");
const script = await bundle.outputs[0]!.text();
writeFileSync(join(out, "try/try.js"), script);
writeFileSync(
  join(out, "try/index.html"),
  readFileSync(join(import.meta.dir, "try.html"), "utf8"),
);

console.log(`built ${out}`);
