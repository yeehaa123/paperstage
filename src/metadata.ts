import { z } from "zod";

/**
 * The stages the format itself ships: lamp-lit paper, a dark room, or the
 * site's own colours. A site's theme may define more (see `STAGE_NAME`).
 */
export const PAPERSTAGE_STAGES = ["paper", "night", "dusk", "theatre", "riso", "site"] as const;

/**
 * The typefaces a built-in stage is set in, as a stylesheet to load; a stage
 * not listed takes the page's own fonts. A page that does not load them
 * falls back to its system fonts.
 */
export const STAGE_FONTS: Readonly<Record<string, string>> = {
  theatre:
    "https://fonts.googleapis.com/css2?family=Young+Serif&family=Figtree:wght@400;500;600&display=swap",
  riso: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,800&family=Space+Grotesk:wght@400;500&display=swap",
};

/**
 * A stage's name: any lowercase name. A stage is a stylesheet rule,
 * `.paperstage[data-stage="name"]`, that the format or a site's theme defines;
 * one the site does not define plays on paper.
 */
export const STAGE_NAME: RegExp = /^[a-z][a-z0-9-]*$/;
export type PaperstageStage = string;

export const paperstageStatusSchema: z.ZodEnum<{
  draft: "draft";
  published: "published";
}> = z.enum(["draft", "published"]);

/**
 * A paperstage's frontmatter, which is its metadata: the deck's fields, without
 * the deck's generation state. A file that states no title or slug gets them
 * from its first heading when it is read.
 */
export const paperstageMetadataSchema: z.ZodObject<{
  title: z.ZodString;
  slug: z.ZodString;
  description: z.ZodOptional<z.ZodString>;
  author: z.ZodOptional<z.ZodString>;
  status: z.ZodDefault<typeof paperstageStatusSchema>;
  publishedAt: z.ZodOptional<z.ZodString>;
  event: z.ZodOptional<z.ZodString>;
  coverImageId: z.ZodOptional<z.ZodString>;
  ogImageId: z.ZodOptional<z.ZodString>;
  expiresAt: z.ZodOptional<z.ZodString>;
  stage: z.ZodOptional<z.ZodString>;
  backdrop: z.ZodOptional<z.ZodString>;
}> = z.object({
  title: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().optional().meta({ studioColumn: "excerpt" }),
  author: z.string().optional(),
  status: paperstageStatusSchema.default("draft"),
  publishedAt: z.string().optional().meta({ studioColumn: "date" }),
  event: z.string().optional(),
  coverImageId: z.string().optional(),
  ogImageId: z.string().optional(),
  /** When an unlisted paperstage goes, unless it is claimed first (ISO time). */
  expiresAt: z.string().optional(),
  /** What it is dressed in; the site's default (paper unless its theme names one) when it says nothing. */
  stage: z.string().regex(STAGE_NAME).optional(),
  /** Behind the curtain's title: `ridges` (the default), `none`, or an image entity's id or a path. A stage may hide it. */
  backdrop: z.string().optional(),
});

export type PaperstageMetadata = z.output<typeof paperstageMetadataSchema>;
