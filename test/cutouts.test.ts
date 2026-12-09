import { describe, expect, test } from "bun:test";
import { CUTOUT_SETS, cutoutArt, cutoutImages, IMAGE_ID, parsePaperstage } from "../src/index";

describe("cut-out sets", () => {
  const pieces = CUTOUT_SETS.flatMap((set) => set.pieces);

  test("a landscape set of drawn pieces, each a valid image id", () => {
    expect(CUTOUT_SETS.map((set) => set.id)).toContain("landscape");
    expect(pieces.length).toBeGreaterThanOrEqual(6);
    for (const piece of pieces) expect(IMAGE_ID.test(piece.id)).toBe(true);
  });

  test("each piece's actor line parses into an actor of that piece", () => {
    for (const piece of pieces) {
      const model = parsePaperstage(`# T\n\n## S\n\n${piece.actor}\n\nText.`);
      const actor = model.screens.flatMap((screen) => screen.faces.flatMap((face) => face.parts)).find((part) => part.kind === "actor");
      expect(actor && "src" in actor ? actor.src : undefined).toBe(piece.id);
    }
  });

  test("its art follows the stage: riso and theatre have their own inks, the rest the night's", () => {
    const pines = "landscape-pines";
    expect(cutoutArt(pines, "riso")).toContain("#FF48B0");
    expect(cutoutArt(pines, "theatre")).toContain("#1F6F5C");
    expect(cutoutArt(pines, "night")).toBe(cutoutArt(pines, "paper"));
    expect(cutoutArt(pines)).toStartWith("<svg");
    expect(cutoutArt("not-a-piece")).toBeUndefined();
  });

  test("an images map points every piece at a URL", () => {
    const images = cutoutImages((id) => `/cutouts/riso/${id}.svg`);
    for (const piece of pieces) expect(images[piece.id]).toBe(`/cutouts/riso/${piece.id}.svg`);
  });
});
