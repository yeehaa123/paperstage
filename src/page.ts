import { STAGE_FONTS } from "./stages";
import { readPaperstage } from "./file";
import { parsePaperstage } from "./parse";
import { renderPaperstage } from "./render";
import paperstageScript from "./paperstage.boot.js" with { type: "text" };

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
