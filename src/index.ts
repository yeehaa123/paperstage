import css from "./paperstage.css" with { type: "text" };
import script from "./paperstage.boot.js" with { type: "text" };

/**
 * Paperstage: presentations in layers, written as markdown. Parse a paperstage,
 * render it as an outline page, and let the stage script (`paperstage/paperstage.js`)
 * play it; or render a whole self-contained page in one call.
 */
export {
  ANCHORS,
  DEPTHS,
  IMAGE_ID,
  PART_MOVES,
  ROLES,
  SCREEN_MOVES,
  SIDES,
  SIZES,
  VIEWS,
  firstHeading,
  parseAttributes,
  parsePaperstage,
  plainLabel,
  sideOf,
  slugify,
  type ActorPart,
  type Anchor,
  type BlockPart,
  type Face,
  type Part,
  type PartMove,
  type PathEntry,
  type Removal,
  type Role,
  type Screen,
  type ScreenMove,
  type Side,
  type Size,
  type PaperstageModel,
  type ThreadPart,
} from "./parse";
export {
  STAGE_FONTS,
  STAGE_NAME,
  PAPERSTAGE_PAPERS,
  PAPERSTAGE_STAGES,
  type PaperstageStage,
} from "./stages";
export {
  paperstageMetadataSchema,
  paperstageStatusSchema,
  type PaperstageMetadata,
} from "./metadata";
export { renderPaperstage, renderOptionsSchema, type RenderOptions } from "./render";
export { readPaperstage, type PaperstageFileMetadata } from "./file";
export { renderPage, type PageOptions } from "./page";

/** The stylesheet every paperstage page needs, with the built-in stages. */
export const paperstageCss: string = css;
/** The stage script that plays the outline; inline it or serve it as a file. */
export const paperstageScript: string = script;
export { CUTOUT_SETS, cutoutArt, cutoutImages, cutoutPalette, type CutoutPiece, type CutoutSet } from "./cutouts";
