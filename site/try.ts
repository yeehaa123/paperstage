import { parseStoryfold } from "../src/parse";
import { readStoryfold, renderPage } from "../src/page";

const STARTER = `---
title: My storyfold
stage: night
---

# My storyfold

One opening line.

## The problem

<!-- .place: left keep id="problem" -->

What stands in the way, kept in view.

## The answer

<!-- .place: right -->

What changes it, sliding in beside it.

## Solved

<!-- .remove: problem -->

<!-- .place: center -->

The problem comes off; what stood behind it shows.

### The detail

Behind the screen until someone asks.
`;

const editor = document.querySelector<HTMLTextAreaElement>("#source");
const frame = document.querySelector<HTMLIFrameElement>("#stage");
const notes = document.querySelector<HTMLElement>("#notes");
const share = document.querySelector<HTMLButtonElement>("#share");
const download = document.querySelector<HTMLButtonElement>("#download");
if (!editor || !frame || !notes || !share || !download)
  throw new Error("The try page is missing a part");

/** Markdown in a URL fragment: deflated, then base64url. */
async function pack(text: string): Promise<string> {
  const stream = new Blob([text])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function unpack(packed: string): Promise<string> {
  const binary = atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Plays the markdown in the frame, and says what the parser could not use. */
function play(text: string): void {
  frame!.srcdoc = renderPage(text);
  const { warnings } = parseStoryfold(readStoryfold(text).body);
  notes!.replaceChildren(
    ...warnings.map((warning) => {
      const item = document.createElement("li");
      item.textContent = warning;
      return item;
    }),
  );
  notes!.hidden = warnings.length === 0;
}

editor.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => play(editor.value), 500);
});

share.addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}#md=${await pack(editor.value)}`;
  history.replaceState(null, "", url);
  await navigator.clipboard?.writeText(url).catch(() => {});
  share.textContent = "Link copied";
  setTimeout(() => (share.textContent = "Share link"), 2000);
});

download.addEventListener("click", () => {
  const page = renderPage(editor.value);
  const title = readStoryfold(editor.value).metadata.title;
  const name = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "storyfold"}.html`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([page], { type: "text/html" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

async function start(): Promise<void> {
  const packed = /^#md=(.+)$/.exec(location.hash)?.[1];
  editor!.value = packed ? await unpack(packed).catch(() => STARTER) : STARTER;
  play(editor!.value);
}

void start();
