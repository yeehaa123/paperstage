/**
 * Builds the live renderer for the browser (`lib/live.js`, a plain script)
 * and the same bundle as a string a server can serve (`paperstage/live-script`).
 */
const built = await Bun.build({
  entrypoints: [`${import.meta.dir}/../src/live.ts`],
  target: "browser",
  format: "iife",
  minify: true,
});
if (!built.success) throw new AggregateError(built.logs, "live.js did not build");
const code = await built.outputs[0]!.text();
const lib = `${import.meta.dir}/../lib`;
await Bun.write(`${lib}/live.js`, code);
await Bun.write(
  `${lib}/live-script.js`,
  `/** The live renderer (paperstage/live.js), as text to serve. */\nexport const liveScript = ${JSON.stringify(code)};\n`,
);
await Bun.write(
  `${lib}/live-script.d.ts`,
  `/** The live renderer (paperstage/live.js), as text to serve. */\nexport declare const liveScript: string;\n`,
);

// The embedder, for any page: the stage script and the live renderer with it.
const { embedBundle } = await import("./embed-bundle");
await Bun.write(`${lib}/embed.js`, await embedBundle());
