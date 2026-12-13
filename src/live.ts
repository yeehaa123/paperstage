/**
 * Live rendering in the browser (`paperstage/live.js`): a paperstage file
 * turned into its outline and played in a container on the page, again on
 * every edit, at the step it had reached. The stage script
 * (`paperstage/paperstage.js`) must be on the page first; it does the playing.
 */
import { readPaperstage } from "./file";
import { parsePaperstage } from "./parse";
import { renderPaperstage } from "./render";

/** What the stage script puts on the page for live rendering to use. */
interface Player {
  position: number;
  destroy(): void;
}
interface PlayerApi {
  mount(
    root: Element,
    options?: { position?: number; within?: Element },
  ): Player | null;
}

/** How a live paperstage may be dressed beyond what its file states. */
export interface LiveOptions {
  stage?: string;
  paper?: string;
  /** Image ids the paperstage's actors name, mapped to the URL that shows them. */
  images?: Record<string, string>;
  /** The images come already in a one-ink stage's ink: no live recolor. */
  inked?: boolean;
  /**
   * Play as a guest on another site's page, inside this element: keys only
   * while focus is in it, and the page's address left alone.
   */
  within?: Element;
  /** The address the file came from: pictures and links named relative to it are read against it. */
  base?: string;
}

/** What one live rendering shows. */
export interface LiveResult {
  title: string;
  /** The step the stage opened at. */
  position: number;
}

const players = new WeakMap<Element, Player>();

/** Pictures and links named relative to `base` (not the page's own anchors), made whole. */
function rebase(container: Element, base: string): void {
  const whole = (node: Element, name: string): void => {
    const value = node.getAttribute(name);
    if (!value || value.startsWith("#")) return;
    try {
      node.setAttribute(name, new URL(value, base).href);
    } catch {
      // Left as it is.
    }
  };
  for (const img of container.querySelectorAll("img[src]")) whole(img, "src");
  for (const link of container.querySelectorAll("a[href]")) whole(link, "href");
}

function playerApi(): PlayerApi {
  const api = (window as unknown as { Paperstage?: PlayerApi }).Paperstage;
  if (!api) throw new Error("paperstage.js must be loaded before live.js");
  return api;
}

/** Plays `text` in `container`, replacing what it played before. */
export function render(
  container: Element,
  text: string,
  options: LiveOptions = {},
): LiveResult {
  const previous = players.get(container);
  const position = previous?.position ?? 0;
  previous?.destroy();
  players.delete(container);

  const { metadata, body } = readPaperstage(text);
  const stage = options.stage ?? metadata.stage;
  const paper = options.paper ?? metadata.paper;
  container.innerHTML = renderPaperstage({
    title: metadata.title,
    model: parsePaperstage(body),
    images: options.images ?? {},
    ...(stage ? { stage } : {}),
    ...(paper ? { paper } : {}),
    ...(metadata.author ? { author: metadata.author } : {}),
    ...(options.inked ? { inked: true } : {}),
  });
  if (options.base) rebase(container, options.base);
  const root = container.querySelector("[data-paperstage]");
  const player = root
    ? playerApi().mount(root, {
        position,
        ...(options.within ? { within: options.within } : {}),
      })
    : null;
  if (player) players.set(container, player);
  return { title: metadata.title, position: player?.position ?? 0 };
}

(window as unknown as { PaperstageLive: { render: typeof render } }).PaperstageLive =
  { render };
