import { firstHeading, plainLabel } from "./parse";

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

