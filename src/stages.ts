/**
 * The stages the format itself ships: lamp-lit paper, a dark room, or the
 * site's own colours. A site's theme may define more (see `STAGE_NAME`).
 */
export const PAPERSTAGE_STAGES = ["paper", "night", "dusk", "theatre", "riso", "grocer", "noir", "cyanotype", "site"] as const;

/**
 * The papers the format ships, for a paperstage to be played on instead of
 * its stage's own: each brings its air and an ink that reads on it, and
 * leaves the stage its accent and type. A site's theme may define more, as
 * `.paperstage[data-paper="name"]`.
 */
export const PAPERSTAGE_PAPERS = ["cream", "white", "kraft", "black", "indigo"] as const;

/**
 * The typefaces a built-in stage is set in, as a stylesheet to load; a stage
 * not listed takes the page's own fonts. A page that does not load them
 * falls back to its system fonts.
 */
export const STAGE_FONTS: Readonly<Record<string, string>> = {
  theatre:
    "https://fonts.googleapis.com/css2?family=Young+Serif&family=Figtree:wght@400;500;600&display=swap",
  riso: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,800&family=Space+Grotesk:wght@400;500&display=swap",
  grocer:
    "https://fonts.googleapis.com/css2?family=Big+Shoulders+Stencil:wght@700;800&family=Archivo+Narrow:wght@400;500;600&display=swap",
  noir: "https://fonts.googleapis.com/css2?family=Limelight&family=Special+Elite&display=swap",
  cyanotype:
    "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Work+Sans:wght@400;500&display=swap",
};

/**
 * A stage's name: any lowercase name. A stage is a stylesheet rule,
 * `.paperstage[data-stage="name"]`, that the format or a site's theme defines;
 * one the site does not define plays on paper.
 */
export const STAGE_NAME: RegExp = /^[a-z][a-z0-9-]*$/;
export type PaperstageStage = string;
