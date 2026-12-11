/**
 * The cut-out sets the format ships: drawn pieces anyone can put on a stage
 * without an image of their own. A piece is an image id (`landscape-pines`);
 * whoever serves the pieces maps the ids to URLs (`cutoutImages`) and serves
 * each piece's art in the stage's inks (`cutoutArt`).
 */
import { CUTOUT_ART } from "./cutouts-art";
import { inkSvg } from "./ink";
import { ONE_INK_STAGES } from "./stages";

/** One drawn piece, and the actor line that puts it on a screen. */
export interface CutoutPiece {
  /** Its image id, for an actor's `src`. */
  id: string;
  /** What to call it in a picker. */
  name: string;
  /** The actor comment that places it as the showcase does. */
  actor: string;
}

/** A set of pieces drawn together. */
export interface CutoutSet {
  id: string;
  name: string;
  pieces: CutoutPiece[];
}

function piece(name: string, label: string, alt: string, placing: string): CutoutPiece {
  const id = `landscape-${name}`;
  return { id, name: label, actor: `<!-- .actor: src="${id}" alt="${alt}" ${placing} -->` };
}

export const CUTOUT_SETS: readonly CutoutSet[] = [
  {
    id: "landscape",
    name: "Landscape",
    pieces: [
      piece("mountains", "Mountains", "A far range of mountains", 'place="bottom" size="full" depth="back" enter="rise" keep'),
      piece("hills", "Hills", "Rolling hills", 'place="bottom" size="full" enter="rise" keep'),
      piece("pines", "Pines", "A stand of pines", 'place="bottom-left" size="l" depth="front" enter="grow" pivot="bottom" keep'),
      piece("moon", "Moon", "The moon", 'place="top-right" size="s" depth="back" enter="drop" keep'),
      piece("cloud", "Cloud", "A cloud", 'place="top-right" size="m" enter="drop"'),
      piece("star", "Star", "A star", 'place="top-left" size="xs" enter="pop"'),
    ],
  },
];

const ONE_INK: readonly string[] = ONE_INK_STAGES;

/**
 * The inks a stage's pieces are printed in: its own where it has them, a
 * one-ink stage's single ink, else the night's.
 */
export function cutoutPalette(stage?: string): string {
  return stage === "riso" || stage === "theatre" || (stage !== undefined && ONE_INK.includes(stage)) ? stage : "night";
}

/** A piece's SVG on `stage`, or undefined for an id that is no piece. */
export function cutoutArt(id: string, stage?: string): string | undefined {
  const palette = cutoutPalette(stage);
  if (ONE_INK.includes(palette)) {
    const art = CUTOUT_ART.night?.[id];
    return art === undefined ? undefined : inkSvg(art, palette);
  }
  return CUTOUT_ART[palette]?.[id];
}

/** Every piece's image id mapped to the URL `url` gives it: an images map for rendering. */
export function cutoutImages(url: (id: string) => string): Record<string, string> {
  return Object.fromEntries(
    CUTOUT_SETS.flatMap((set) => set.pieces).map((piece) => [piece.id, url(piece.id)]),
  );
}
