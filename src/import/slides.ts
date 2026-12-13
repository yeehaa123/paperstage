/** One block of a slide's words: a paragraph, or a list item at a depth. */
export type SlideBlock =
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "item"; readonly level: number; readonly text: string };

/** A slide as a deck file gives it: its title, its words, its speaker notes. */
export interface ImportedSlide {
  readonly title?: string | undefined;
  readonly blocks: readonly SlideBlock[];
  /** Speaker notes, a paragraph each. */
  readonly notes: readonly string[];
  /** Whether the slide had pictures, which an import leaves behind. */
  readonly pictures: boolean;
}

/** Why a deck could not be imported. */
export type DeckImportFailure =
  | "locked"
  | "scanned"
  | "too-big"
  | "old-powerpoint"
  | "unsupported"
  | "no-words"
  | "damaged";

/** A failure a reader throws, with its reason. */
export class DeckImportError extends Error {
  readonly reason: DeckImportFailure;
  constructor(reason: DeckImportFailure) {
    super(`Deck import failed: ${reason}`);
    this.name = "DeckImportError";
    this.reason = reason;
  }
}

/** Thrown when the person stops the import. */
export class DeckImportStopped extends Error {
  constructor() {
    super("Deck import stopped");
    this.name = "DeckImportStopped";
  }
}

/** What a reader is told as it goes. */
export interface ReadProgress {
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** Report a slide read, and stop if asked to. */
export function stepped(
  progress: ReadProgress,
  done: number,
  total: number,
): void {
  progress.onProgress?.(done, total);
  if (progress.signal?.aborted) throw new DeckImportStopped();
}

/** Whitespace as one space, ends trimmed. */
export function tidyText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Words with every `<!--` as `&lt;!--`: the parser finds a stage direction's
 * `<!--` anywhere in a line, and markdown shows `&lt;` as `<`. Any other `<`
 * stays as written; the renderer shows raw HTML as text.
 */
export function escapeAngles(text: string): string {
  return text.replaceAll("<!--", "&lt;!--");
}

/**
 * A line of a slide's words, escaped so the outline reads it as words: never
 * as a heading, a list, a quote, a rule or a stage direction.
 */
export function escapeLine(text: string): string {
  return escapeAngles(text)
    .replace(/^(#|>|[-*+](?=\s)|-{3,}|\*{3,}|_{3,})/, "\\$1")
    .replace(/^(\d+)([.)])(?=\s)/, "$1\\$2");
}

const blockLine = (block: SlideBlock): string =>
  block.kind === "item"
    ? `${"  ".repeat(block.level)}- ${escapeLine(block.text)}`
    : escapeLine(block.text);

/** A slide's words as markdown: list items kept together, paragraphs apart. */
function blocksMarkdown(blocks: readonly SlideBlock[]): string {
  return blocks
    .map((block, index) => {
      const previous = blocks[index - 1];
      const joined = previous?.kind === "item" && block.kind === "item";
      return `${index === 0 ? "" : joined ? "\n" : "\n\n"}${blockLine(block)}`;
    })
    .join("");
}

/** Speaker notes as a stage direction: `> note:` and the quoted lines after it. */
function notesMarkdown(notes: readonly string[]): string {
  return notes
    .map(
      (note, index) => `${index === 0 ? "> note: " : "> "}${escapeLine(note)}`,
    )
    .join("\n");
}

/**
 * A deck's slides as a paperstage outline: the first slide the curtain (`#`),
 * every other slide a screen (`##`), its words under it and its speaker notes
 * as a note, hidden with the stage directions. A slide without a title is
 * named by its number, so every slide stays one screen; the curtain without
 * one takes the file's name.
 */
export function slidesToOutline(
  slides: readonly ImportedSlide[],
  fallbackTitle: string,
): string {
  const sections = slides.map((slide, index) => {
    const heading =
      index === 0
        ? `# ${escapeAngles(slide.title ?? fallbackTitle)}`
        : `## ${escapeAngles(slide.title ?? `Slide ${index + 1}`)}`;
    return [
      heading,
      slide.blocks.length > 0 ? blocksMarkdown(slide.blocks) : "",
      slide.notes.length > 0 ? notesMarkdown(slide.notes) : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  });
  return `${sections.join("\n\n")}\n`;
}

/** A slide without a title takes its first paragraph as one, if it is short. */
export function titled(slide: ImportedSlide): ImportedSlide {
  if (slide.title) return slide;
  const [first, ...rest] = slide.blocks;
  if (first?.kind !== "paragraph" || first.text.length > 90) return slide;
  return { ...slide, title: first.text, blocks: rest };
}
