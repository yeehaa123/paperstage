/**
 * `lib/embed.js`: the stage script, then the embedder (`src/embed.ts`) with
 * the live renderer, as one plain script a page loads from a CDN.
 */
async function bundle(entry: string, minify: boolean): Promise<string> {
  const built = await Bun.build({
    entrypoints: [`${import.meta.dir}/../src/${entry}`],
    target: "browser",
    format: "iife",
    minify,
  });
  if (!built.success) throw new AggregateError(built.logs, `${entry} did not build`);
  return built.outputs[0]!.text();
}

export async function embedBundle(minify = true): Promise<string> {
  const [stage, embed] = await Promise.all([
    bundle("paperstage.boot.js", minify),
    bundle("embed.ts", minify),
  ]);
  return `${stage}\n${embed}`;
}
