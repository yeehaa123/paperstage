import { readPdfSlides, type PdfJs } from "./pdf";
import { readPptxSlides } from "./pptx";
import {
  DeckImportError,
  DeckImportStopped,
  slidesToOutline,
  type DeckImportFailure,
  type ImportedSlide,
} from "./slides";

export { readPdfSlides, readPptxSlides, slidesToOutline };
export type { PdfDocument, PdfJs, PdfPage, PdfTextItem } from "./pdf";
export type { DeckImportFailure, ImportedSlide, SlideBlock } from "./slides";

/**
 * Importing a deck: a PowerPoint file or a PDF read into a paperstage outline,
 * in the browser, with nothing uploaded. One slide is one screen; pictures
 * are left behind.
 */

/** The largest file an import reads. */
export const DECK_IMPORT_MAX_BYTES: number = 100 * 1024 * 1024;

/** What a file is, by its first bytes. */
export type DeckFileKind =
  "pptx" | "pdf" | "locked" | "old-powerpoint" | "zip" | "unknown";

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  magic.every((byte, index) => bytes[index] === byte);

/** Whether `needle` is somewhere in `bytes`. */
const holds = (bytes: Uint8Array, needle: Uint8Array): boolean =>
  bytes.findIndex(
    (_byte, at) =>
      at + needle.length <= bytes.length &&
      needle.every((byte, k) => bytes[at + k] === byte),
  ) >= 0;

/** "EncryptionInfo" as a compound file names its streams (UTF-16). */
const ENCRYPTION_INFO = new Uint8Array(
  [..."EncryptionInfo"].flatMap((char) => [char.charCodeAt(0), 0]),
);

/**
 * What kind of file this is. A locked PowerPoint file and an old `.ppt` are
 * both compound files; the locked one holds an EncryptionInfo stream.
 */
export function deckFileKind(bytes: Uint8Array): DeckFileKind {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
    return holds(bytes, ENCRYPTION_INFO) ? "locked" : "old-powerpoint";
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const head = new TextDecoder("latin1").decode(
      bytes.subarray(0, Math.min(bytes.length, 1 << 16)),
    );
    return head.includes("ppt/") ? "pptx" : "zip";
  }
  return "unknown";
}

/** A deck read into an outline. */
export interface ImportedDeck {
  readonly outline: string;
  readonly title: string;
  /** Slides read; each is a screen. */
  readonly slides: number;
  /** Slides that had speaker notes. */
  readonly notes: number;
  /** Slides that had pictures, left behind. */
  readonly pictures: number;
}

export type DeckImportResult =
  | { readonly status: "read"; readonly deck: ImportedDeck }
  | { readonly status: "failed"; readonly reason: DeckImportFailure }
  | { readonly status: "stopped" };

export interface DeckImportOptions {
  /** The file's name, for a deck whose first slide has no title. */
  readonly name?: string | undefined;
  /** Each slide or page read. */
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
  /** Stops the import between slides. */
  readonly signal?: AbortSignal | undefined;
  /** Loads pdf.js; only called for a PDF. Without it a PDF is unsupported. */
  readonly pdfjs?: (() => Promise<PdfJs>) | undefined;
}

function baseName(name: string | undefined): string {
  const base = (name ?? "")
    .replace(/^.*[\\/]/, "")
    .replace(/\.[^.]+$/, "")
    .trim();
  return base === "" ? "Untitled" : base;
}

async function slidesOf(
  bytes: Uint8Array,
  options: DeckImportOptions,
): Promise<ImportedSlide[]> {
  const kind = deckFileKind(bytes);
  if (kind === "pptx" || kind === "zip") return readPptxSlides(bytes, options);
  if (kind === "pdf") {
    if (!options.pdfjs) throw new DeckImportError("unsupported");
    return readPdfSlides(bytes, await options.pdfjs(), options);
  }
  if (kind === "locked" || kind === "old-powerpoint")
    throw new DeckImportError(kind);
  throw new DeckImportError("unsupported");
}

/** A deck file as a paperstage outline, or why it could not be read. */
export async function importDeck(
  bytes: Uint8Array,
  options: DeckImportOptions = {},
): Promise<DeckImportResult> {
  if (bytes.byteLength > DECK_IMPORT_MAX_BYTES)
    return { status: "failed", reason: "too-big" };
  try {
    const slides = await slidesOf(bytes, options);
    const worded = slides.some(
      (slide) =>
        slide.title !== undefined ||
        slide.blocks.length > 0 ||
        slide.notes.length > 0,
    );
    if (!worded) return { status: "failed", reason: "no-words" };
    const title = slides[0]?.title ?? baseName(options.name);
    return {
      status: "read",
      deck: {
        outline: slidesToOutline(slides, title),
        title,
        slides: slides.length,
        notes: slides.filter((slide) => slide.notes.length > 0).length,
        pictures: slides.filter((slide) => slide.pictures).length,
      },
    };
  } catch (error) {
    if (error instanceof DeckImportStopped) return { status: "stopped" };
    if (error instanceof DeckImportError)
      return { status: "failed", reason: error.reason };
    return { status: "failed", reason: "damaged" };
  }
}
