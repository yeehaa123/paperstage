import {
  DeckImportError,
  stepped,
  tidyText,
  titled,
  type ImportedSlide,
  type ReadProgress,
  type SlideBlock,
} from "./slides";

/*
 * A PDF is read with pdf.js, which the caller loads (in a browser only when a
 * PDF is chosen: it is large). These are the few parts of it this needs.
 */

/** A run of text on a page: its words and where it stands (`transform`). */
export interface PdfTextItem {
  readonly str: string;
  readonly transform: readonly number[];
  readonly width?: number;
  readonly height?: number;
  readonly hasEOL?: boolean;
}

export interface PdfPage {
  getTextContent(): Promise<{ readonly items: readonly unknown[] }>;
  getViewport(options: { scale: number }): { readonly width: number };
}

export interface PdfDocument {
  readonly numPages: number;
  getPage(number: number): Promise<PdfPage>;
}

/** pdf.js, as `pdfjs-dist` exports it. */
export interface PdfJs {
  getDocument(source: {
    data: Uint8Array;
    password?: string;
    isEvalSupported?: boolean;
    useSystemFonts?: boolean;
  }): { readonly promise: Promise<PdfDocument>; destroy(): Promise<void> };
}

interface Line {
  readonly text: string;
  readonly size: number;
  readonly y: number;
  /** Where its last word ends, from the page's left edge. */
  readonly right: number;
}

const isTextItem = (item: unknown): item is PdfTextItem =>
  typeof item === "object" &&
  item !== null &&
  "str" in item &&
  typeof item.str === "string" &&
  "transform" in item &&
  Array.isArray(item.transform);

const sizeOf = (item: PdfTextItem): number =>
  Math.round(
    Math.abs(item.height ?? 0) ||
      Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0),
  );

/** A page's text runs as lines, top to bottom. */
function pageLines(items: readonly PdfTextItem[]): Line[] {
  const lines = items.reduce<Line[]>((done, item) => {
    const y = item.transform[5] ?? 0;
    const size = sizeOf(item);
    const right = (item.transform[4] ?? 0) + (item.width ?? 0);
    const last = done.at(-1);
    const sameLine =
      last !== undefined &&
      Math.abs(last.y - y) < Math.max(size, last.size) * 0.5;
    if (sameLine) {
      const gap =
        last.text.endsWith(" ") || item.str.startsWith(" ") ? "" : " ";
      return [
        ...done.slice(0, -1),
        {
          text: last.text + (item.str ? gap + item.str : ""),
          size: Math.max(last.size, size),
          y: last.y,
          right: Math.max(last.right, right),
        },
      ];
    }
    return item.str.trim()
      ? [...done, { text: item.str, size, y, right }]
      : done;
  }, []);
  return lines
    .map((line) => ({ ...line, text: tidyText(line.text) }))
    .filter((line) => line.text !== "" && !/^\d{1,3}$/.test(line.text));
}

const BULLET = /^[•◦▪▫‣∙·○●■□–—-]\s*/;

/**
 * A page's lines as a slide: the first of its largest lines the title, the
 * rest paragraphs and list items. A line goes on the paragraph before it when
 * they are close, in one size, and that line ran most of the way across the
 * page (it wrapped); a bullet starts an item. Bullets a PDF draws rather than
 * writes are not in its text, so short lines in a row read as items.
 */
function pageSlide(lines: readonly Line[], pageWidth: number): ImportedSlide {
  const largest = Math.max(0, ...lines.map((line) => line.size));
  const others = lines.filter((line) => line.size < largest);
  const titleAt =
    others.length > 0 ? lines.findIndex((line) => line.size === largest) : -1;
  // The title: the run of largest lines from the first of them.
  const fromTitle = titleAt < 0 ? [] : lines.slice(titleAt);
  const runEnd = fromTitle.findIndex((line) => line.size !== largest);
  const titleLines = runEnd < 0 ? fromTitle : fromTitle.slice(0, runEnd);
  const body = lines.filter((line) => !titleLines.includes(line));
  const blocks = body.reduce<{ blocks: SlideBlock[]; last: Line | undefined }>(
    ({ blocks, last }, line) => {
      const bullet = BULLET.exec(line.text);
      const text = bullet ? line.text.slice(bullet[0].length) : line.text;
      if (!text) return { blocks, last };
      const previous = blocks.at(-1);
      const close =
        previous !== undefined &&
        last?.size === line.size &&
        last.y - line.y < line.size * 1.6;
      const wrapped = close && !bullet && last.right >= pageWidth * 0.7;
      if (wrapped)
        return {
          blocks: [
            ...blocks.slice(0, -1),
            { ...previous, text: `${previous.text} ${text}` },
          ],
          last: line,
        };
      // A short line close under another: the two are items of a list.
      if (close) {
        const item: SlideBlock = {
          kind: "item",
          level: 0,
          text: previous.text,
        };
        return {
          blocks: [
            ...blocks.slice(0, -1),
            item,
            { kind: "item", level: 0, text },
          ],
          last: line,
        };
      }
      const block: SlideBlock = bullet
        ? { kind: "item", level: 0, text }
        : { kind: "paragraph", text };
      return { blocks: [...blocks, block], last: line };
    },
    { blocks: [], last: undefined },
  ).blocks;
  const title = titleLines.map((line) => line.text).join(" ");
  return titled({
    ...(title ? { title } : {}),
    blocks,
    notes: [],
    pictures: false,
  });
}

const passwordProblem = (error: unknown): boolean =>
  error instanceof Error && error.name === "PasswordException";

/** The pages of a PDF as slides; a PDF with no words at all is a scan. */
export async function readPdfSlides(
  bytes: Uint8Array,
  pdfjs: PdfJs,
  progress: ReadProgress = {},
): Promise<ImportedSlide[]> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: true,
  });
  try {
    const document = await task.promise.catch((error: unknown) => {
      throw new DeckImportError(passwordProblem(error) ? "locked" : "damaged");
    });
    const total = document.numPages;
    const slides = await Array.from({ length: total }).reduce<
      Promise<ImportedSlide[]>
    >(async (read, _page, index) => {
      const done = await read;
      const page = await document.getPage(index + 1);
      const content = await page.getTextContent();
      const slide = pageSlide(
        pageLines(content.items.filter(isTextItem)),
        page.getViewport({ scale: 1 }).width,
      );
      stepped(progress, index + 1, total);
      return [...done, slide];
    }, Promise.resolve([]));
    if (slides.every((slide) => !slide.title && slide.blocks.length === 0))
      throw new DeckImportError("scanned");
    return slides;
  } finally {
    await task.destroy();
  }
}
