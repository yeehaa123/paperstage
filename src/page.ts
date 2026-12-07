import { STAGE_FONTS } from "./metadata";
import { firstHeading, parsePaperstage, plainLabel } from "./parse";
import { renderPaperstage } from "./render";
import paperstageScript from "./paperstage.boot.js" with { type: "text" };

/** What a paperstage file may state in its frontmatter. */
export interface PaperstageFileMetadata {
  title: string;
  description?: string;
  author?: string;
  stage?: string;
  backdrop?: string;
}

const FIELDS = ["title", "description", "author", "stage", "backdrop"] as const;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** A frontmatter value: unquoted, single- or double-quoted. */
function unquote(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  return quoted?.[2] ?? trimmed;
}

/**
 * A paperstage file read into its frontmatter and its body. Only the fields a
 * page uses are read, as `key: value` lines; a file that states no title is
 * titled by its first heading, then its first screen, then "Untitled".
 */
export function readPaperstage(text: string): {
  metadata: PaperstageFileMetadata;
  body: string;
} {
  const match = FRONTMATTER.exec(text);
  const body = match ? text.slice(match[0].length).replace(/^\s*\n/, "") : text;
  const stated: Partial<Record<(typeof FIELDS)[number], string>> = {};
  for (const line of match?.[1]?.split(/\r?\n/) ?? []) {
    const field = /^([a-z]+):\s*(.*)$/.exec(line);
    const key = FIELDS.find((name) => name === field?.[1]);
    if (key && field?.[2]) stated[key] = unquote(field[2]);
  }
  const heading = firstHeading(body) ?? /^##\s+(.+)$/m.exec(body)?.[1]?.trim();
  const title =
    stated.title ?? (heading ? plainLabel(heading) : undefined) ?? "Untitled";
  return { metadata: { ...stated, title }, body };
}

/** How a page may be dressed beyond what its file states. */
export interface PageOptions {
  stage?: string;
  backdrop?: string;
  author?: string;
  /** Image ids the paperstage's actors name, mapped to the URL that shows them. */
  images?: Record<string, string>;
  /** Extra CSS for the page, such as a site's own stage. */
  css?: string;
}

const escapeText = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A paperstage file as a whole, self-contained page: the outline, its
 * stylesheet and the stage script that plays it, with nothing to load.
 */
export function renderPage(text: string, options: PageOptions = {}): string {
  const { metadata, body } = readPaperstage(text);
  const stage = options.stage ?? metadata.stage;
  const backdrop = options.backdrop ?? metadata.backdrop;
  const author = options.author ?? metadata.author;
  const paperstage = renderPaperstage({
    title: metadata.title,
    model: parsePaperstage(body),
    images: options.images ?? {},
    ...(stage ? { stage } : {}),
    ...(backdrop ? { backdrop } : {}),
    ...(author ? { author } : {}),
  });
  // The script travels inline; no "</script" in it may end the element.
  const script = paperstageScript.replace(/<\/script/gi, "<\\/script");
  const fonts = stage && STAGE_FONTS[stage];
  const fontLink = fonts
    ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${fonts.replace(/&/g, "&amp;")}">`
    : "";
  const extra = options.css
    ? `<style>${options.css.replace(/<\/style/gi, "<\\/style")}</style>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(metadata.title)}</title>
<style>html,body{margin:0;height:100%}</style>${fontLink}${extra}
</head>
<body>
${paperstage}
<script>${script}</script>
</body>
</html>
`;
}
