import css from "./storyfold.css" with { type: "text" };
import script from "./storyfold.boot.js" with { type: "text" };

/**
 * Storyfold: presentations in layers, written as markdown. Parse a storyfold,
 * render it as an outline page, and let the stage script (`storyfold/storyfold.js`)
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
  parseStoryfold,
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
  type StoryfoldModel,
  type ThreadPart,
} from "./parse";
export {
  STAGE_FONTS,
  STAGE_NAME,
  STORYFOLD_STAGES,
  storyfoldMetadataSchema,
  storyfoldStatusSchema,
  type StoryfoldMetadata,
  type StoryfoldStage,
} from "./metadata";
export { renderStoryfold, renderOptionsSchema, type RenderOptions } from "./render";
export {
  readStoryfold,
  renderPage,
  type PageOptions,
  type StoryfoldFileMetadata,
} from "./page";

/** The stylesheet every storyfold page needs, with the built-in stages. */
export const storyfoldCss: string = css;
/** The stage script that plays the outline; inline it or serve it as a file. */
export const storyfoldScript: string = script;
