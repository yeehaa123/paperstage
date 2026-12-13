/**
 * Embedding (`paperstage/embed.js`): plays a paperstage on any page, from the
 * address of its markdown. A page puts
 *
 *   <div data-paperstage-src="https://example.org/talk.md"></div>
 *   <script src="…/paperstage/lib/embed.js" defer></script>
 *
 * and each such element fetches its file and plays it inside itself, 16:9
 * unless the page gives it a height, as a guest: keys only while focus is in
 * it, full screen filling it, and the page's scroll and address left alone.
 * Pictures and links named relative to the file are read against its address.
 * The stage script travels with this one (see `scripts/embed-bundle.ts`).
 */
import { render } from "./live";
import { readPaperstage } from "./file";
import { STAGE_FONTS } from "./stages";

const SELECTOR = "[data-paperstage-src]";
const started = new WeakSet<HTMLElement>();

function loadFonts(stage: string | undefined): void {
  const href = stage ? STAGE_FONTS[stage] : undefined;
  if (!href) return;
  const known = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")]
    .some((link) => link.href === href);
  if (known) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
}

function failed(holder: HTMLElement, source: URL): void {
  const note = document.createElement("p");
  note.style.cssText = "margin:0;padding:1rem;font:1rem/1.4 system-ui,sans-serif";
  const link = document.createElement("a");
  link.href = source.href;
  link.textContent = "Open it";
  note.append("This paperstage could not be loaded. ", link);
  holder.replaceChildren(note);
}

/** Plays the paperstage `holder` names in it; again only after a change of address. */
export async function play(holder: HTMLElement): Promise<void> {
  if (started.has(holder)) return;
  started.add(holder);
  const src = holder.dataset["paperstageSrc"] ?? "";
  let source: URL;
  try {
    source = new URL(src, location.href);
  } catch {
    return;
  }
  // Without a height of its own, it takes the stage's shape.
  if (holder.getBoundingClientRect().height === 0)
    holder.style.aspectRatio = "16 / 9";
  try {
    const response = await fetch(source, { credentials: "omit" });
    if (!response.ok) throw new Error(`${response.status}`);
    const text = await response.text();
    loadFonts(readPaperstage(text).metadata.stage);
    render(holder, text, { within: holder, base: source.href });
  } catch {
    failed(holder, source);
  }
}

/** Plays every paperstage on the page that is not yet playing. */
export function playAll(): void {
  for (const holder of document.querySelectorAll<HTMLElement>(SELECTOR))
    void play(holder);
}

(window as unknown as { PaperstageEmbed: { play: typeof play; playAll: typeof playAll } }).PaperstageEmbed =
  { play, playAll };

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", playAll);
else playAll();
