/**
 * Builds deck import for the browser (`lib/import.js`, a plain script that
 * sets `window.PaperstageImport`) and the same bundle as a string a server
 * can serve (`paperstage/import-script`).
 */
const built = await Bun.build({
  entrypoints: [`${import.meta.dir}/../src/import-browser.ts`],
  target: "browser",
  format: "iife",
  minify: true,
});
if (!built.success)
  throw new AggregateError(built.logs, "import.js did not build");
const code = await built.outputs[0]!.text();
const lib = `${import.meta.dir}/../lib`;
await Bun.write(`${lib}/import.js`, code);
await Bun.write(
  `${lib}/import-script.js`,
  `/** Deck import (paperstage/import.js), as text to serve. */\nexport const importScript = ${JSON.stringify(code)};\n`,
);
await Bun.write(
  `${lib}/import-script.d.ts`,
  `/** Deck import (paperstage/import.js), as text to serve. */\nexport declare const importScript: string;\n`,
);
