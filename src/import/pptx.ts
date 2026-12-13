import { strFromU8, unzipSync, type Unzipped } from "fflate";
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
 * A PowerPoint file is a zip of XML. Only the parts that hold words are
 * unpacked: the presentation (the slides' order), the relationships (which
 * file is which slide, and its notes), the slides and their notes. Pictures
 * and media stay packed. The XML is read with patterns rather than a DOM, so
 * the same code runs in a browser, a worker and the tests.
 */

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** XML text with its entities read. */
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X"))
      return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#"))
      return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name] ?? whole;
  });
}

/** An attribute's value in a start tag. */
function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match?.[1] === undefined ? undefined : decode(match[1]);
}

/** The elements named `tag`, outermost only, in document order. */
function elements(xml: string, tag: string): string[] {
  const pattern = new RegExp(
    `<${tag}(?=[\\s/>])[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`,
    "g",
  );
  return [...xml.matchAll(pattern)].map((match) => match[0]);
}

/** Relationship ids to targets, resolved against the folder they sit in. */
function relationships(
  zip: Unzipped,
  part: string,
): Map<string, { type: string; target: string }> {
  const folder = part.slice(0, part.lastIndexOf("/"));
  const name = part.slice(part.lastIndexOf("/") + 1);
  const file = zip[`${folder}/_rels/${name}.rels`];
  if (!file) return new Map();
  return new Map(
    [...strFromU8(file).matchAll(/<Relationship\b[^>]*>/g)].flatMap(([tag]) => {
      const id = attribute(tag, "Id");
      const target = attribute(tag, "Target");
      if (!id || !target) return [];
      return [
        [
          id,
          {
            type: attribute(tag, "Type") ?? "",
            target: resolve(folder, target),
          },
        ],
      ];
    }),
  );
}

/** A relationship's target as a path in the zip. */
function resolve(folder: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  return `${folder}/${target}`
    .split("/")
    .reduce<string[]>((parts, part) => {
      if (part === "..") return parts.slice(0, -1);
      if (part === "." || part === "") return parts;
      return [...parts, part];
    }, [])
    .join("/");
}

/** A paragraph's lines: its runs and fields, split where it breaks a line. */
function paragraphLines(paragraph: string): string[] {
  const pieces = [
    ...paragraph.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\/>|<a:br\b[^>]*\/?>/g),
  ].map((match) =>
    match[0].startsWith("<a:br") ? "\n" : decode(match[1] ?? ""),
  );
  return pieces.join("").split("\n").map(tidyText).filter(Boolean);
}

/** A paragraph's words on one line. */
const paragraphText = (paragraph: string): string =>
  paragraphLines(paragraph).join(" ");

/** A placeholder's type: title, body, a footer…; undefined for a plain shape. */
function placeholder(shape: string): string | undefined {
  const tag = /<p:ph\b[^>]*>/.exec(shape)?.[0];
  if (!tag) return undefined;
  return attribute(tag, "type") ?? "body";
}

const TITLES = new Set(["title", "ctrTitle"]);
const SKIPPED = new Set(["sldNum", "dt", "ftr", "hdr", "sldImg"]);

/**
 * A shape's paragraphs as blocks. In a body placeholder a paragraph is a
 * list item unless it says it has no bullet; elsewhere only if it says it
 * has one.
 */
function shapeBlocks(shape: string, inBody: boolean): SlideBlock[] {
  return elements(shape, "a:p").flatMap((paragraph): SlideBlock[] => {
    const text = paragraphText(paragraph);
    if (!text) return [];
    const props = /<a:pPr\b[^>]*>/.exec(paragraph)?.[0] ?? "";
    const level = Number(attribute(props, "lvl") ?? 0);
    const none = /<a:buNone\s*\/>/.test(paragraph);
    const bullet = /<a:bu(Char|AutoNum|Blip)\b/.test(paragraph);
    return (inBody && !none) || bullet
      ? [{ kind: "item", level, text }]
      : [{ kind: "paragraph", text }];
  });
}

/** A table's rows as list items, cells joined. */
function tableBlocks(frame: string): SlideBlock[] {
  return elements(frame, "a:tr").flatMap((row): SlideBlock[] => {
    const cells = elements(row, "a:tc")
      .map((cell) =>
        elements(cell, "a:p").map(paragraphText).filter(Boolean).join(" "),
      )
      .filter(Boolean);
    return cells.length > 0
      ? [{ kind: "item", level: 0, text: cells.join(" · ") }]
      : [];
  });
}

/** One slide's title, words and pictures, in the order its shapes stand. */
function readSlide(xml: string): Omit<ImportedSlide, "notes"> {
  const tree = /<p:spTree>[\s\S]*<\/p:spTree>/.exec(xml)?.[0] ?? "";
  const shapes = [
    ...tree.matchAll(
      /<p:sp>[\s\S]*?<\/p:sp>|<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/g,
    ),
  ].map((match) => match[0]);
  const titles = shapes.filter((shape) => TITLES.has(placeholder(shape) ?? ""));
  const title = titles
    .flatMap((shape) => elements(shape, "a:p").map(paragraphText))
    .filter(Boolean)
    .join(" ");
  const blocks = shapes.flatMap((shape) => {
    if (shape.startsWith("<p:graphicFrame")) return tableBlocks(shape);
    const kind = placeholder(shape);
    if (kind && (TITLES.has(kind) || SKIPPED.has(kind))) return [];
    return shapeBlocks(shape, kind === "body" || kind === "obj");
  });
  return {
    ...(title ? { title } : {}),
    blocks,
    pictures: /<p:pic>|<p:pic\b|<a:blip\b/.test(tree),
  };
}

/** A notes slide's words: its body placeholder's paragraphs. */
function readNotes(xml: string): string[] {
  return [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)]
    .map((match) => match[0])
    .filter((shape) => placeholder(shape) === "body")
    .flatMap((shape) => elements(shape, "a:p").flatMap(paragraphLines))
    .filter(Boolean);
}

/** The slides of a PowerPoint file, in the order they play. */
export async function readPptxSlides(
  bytes: Uint8Array,
  progress: ReadProgress = {},
): Promise<ImportedSlide[]> {
  const zip = ((): Unzipped => {
    try {
      return unzipSync(bytes, {
        filter: (file) =>
          file.name.startsWith("ppt/") && /\.(xml|rels)$/.test(file.name),
      });
    } catch {
      throw new DeckImportError("damaged");
    }
  })();
  const presentation = zip["ppt/presentation.xml"];
  if (!presentation) throw new DeckImportError("unsupported");
  const rels = relationships(zip, "ppt/presentation.xml");
  const order = [
    ...strFromU8(presentation).matchAll(/<p:sldId\b[^>]*>/g),
  ].flatMap(([tag]) => {
    const target = rels.get(attribute(tag, "r:id") ?? "")?.target;
    return target ? [target] : [];
  });
  return order.reduce<Promise<ImportedSlide[]>>(async (read, part, index) => {
    const slides = await read;
    const file = zip[part];
    if (!file) throw new DeckImportError("damaged");
    const notesPart = [...relationships(zip, part).values()].find((rel) =>
      rel.type.endsWith("/notesSlide"),
    )?.target;
    const notesFile = notesPart ? zip[notesPart] : undefined;
    const slide = titled({
      ...readSlide(strFromU8(file)),
      notes: notesFile ? readNotes(strFromU8(notesFile)) : [],
    });
    // Let the page breathe between slides, so progress shows and Stop is heard.
    await new Promise((resolve) => setTimeout(resolve, 0));
    stepped(progress, index + 1, order.length);
    return [...slides, slide];
  }, Promise.resolve([]));
}
