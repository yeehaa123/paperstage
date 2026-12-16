import { describe, expect, it } from "bun:test";
import {
  cutoutArt,
  cutoutPalette,
  inkPixel,
  ONE_INK_STAGES,
  PAPERSTAGE_FAMILIES,
  PAPERSTAGE_STAGES,
  parsePaperstage,
  renderPaperstage,
  STAGE_FAMILIES,
  STAGE_FONTS,
  stageFamily,
} from "../src/index";
import css from "../src/paperstage.css" with { type: "text" };

describe("stage families", () => {
  it("ships a flat stage in clean shapes, its own colors and type", () => {
    expect<string[]>([...PAPERSTAGE_STAGES]).toContain("flat");
    const rule = /\.paperstage\[data-stage="flat"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const token of ["--ps-paper:", "--ps-ink:", "--ps-accent:", "--ps-font-heading:", "--ps-grain: 0;"])
      expect(rule).toContain(token);
    expect(STAGE_FONTS.flat).toStartWith("https://fonts.googleapis.com/");
  });

  it("puts every stage it ships in one of four families", () => {
    expect([...PAPERSTAGE_FAMILIES]).toEqual(["cut-paper", "print", "one-ink", "flat"]);
    for (const stage of PAPERSTAGE_STAGES) expect(PAPERSTAGE_FAMILIES).toContain(STAGE_FAMILIES[stage]);
    const of = (family: string): string[] => PAPERSTAGE_STAGES.filter((stage) => STAGE_FAMILIES[stage] === family);
    expect(of("cut-paper")).toEqual(["paper", "night", "dusk", "theatre"]);
    expect(of("print")).toEqual(["riso", "grocer"]);
    expect(of("one-ink")).toEqual(["noir", "blueprint"]);
    expect(of("flat")).toEqual(["flat", "site"]);
    expect([...ONE_INK_STAGES]).toEqual(["noir", "blueprint"]);
  });

  it("names a stage's family, a site's own stage playing on paper as cut paper", () => {
    expect(stageFamily("grocer")).toBe("print");
    expect(stageFamily("site")).toBe("flat");
    expect(stageFamily("blueprint")).toBe("one-ink");
    expect(stageFamily("rizom")).toBe("cut-paper");
    expect(stageFamily(undefined)).toBe("cut-paper");
  });
});

describe("one ink", () => {
  it("prints a picture in black and white on noir, as its film filter did", () => {
    const [r, g, b, a] = inkPixel("noir", 200, 40, 40, 255) ?? [];
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(a).toBe(255);
    expect(inkPixel("noir", 255, 255, 255, 255)?.[0]).toBeLessThan(255);
    expect(inkPixel("noir", 0, 0, 0, 128)).toEqual([0, 0, 0, 128]);
  });

  it("prints light as white lines and dark as solid blueprint paper", () => {
    expect(inkPixel("blueprint", 255, 255, 255, 255)).toEqual([255, 255, 255, 255]);
    expect(inkPixel("blueprint", 0, 0, 0, 255)).toEqual([0x1d, 0x4f, 0x91, 255]);
    expect(inkPixel("blueprint", 0x1d, 0x4f, 0x91, 255)).toEqual([0x1d, 0x4f, 0x91, 255]);
    const [r, g, b, a] = inkPixel("blueprint", 160, 160, 160, 200) ?? [];
    expect(a).toBe(200);
    expect(r).toBeGreaterThan(0x1d);
    expect(r).toBeLessThan(255);
    expect(b).toBeGreaterThan(g ?? 0);
  });

  it("no longer ships the sun print", () => {
    expect<string[]>([...PAPERSTAGE_STAGES]).not.toContain("cyanotype");
    expect(inkPixel("cyanotype", 0, 0, 0, 255)).toBeUndefined();
  });

  it("leaves a stage of many inks alone", () => {
    expect(inkPixel("paper", 1, 2, 3, 4)).toBeUndefined();
    expect(inkPixel("flat", 1, 2, 3, 4)).toBeUndefined();
  });

  it("serves the drawn cut-outs already in a one-ink stage's ink", () => {
    expect(cutoutPalette("noir")).toBe("noir");
    expect(cutoutPalette("blueprint")).toBe("blueprint");
    const noir = cutoutArt("landscape-pines", "noir") ?? "";
    expect(noir).toStartWith("<svg");
    for (const [, r, g, b] of noir.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi)) {
      expect(r).toBe(g ?? "");
      expect(g).toBe(b ?? "");
    }
    expect(cutoutArt("landscape-pines", "blueprint")).not.toBe(cutoutArt("landscape-pines", "night"));
  });

  it("drops the live recolor where the pictures come already inked", () => {
    const model = parsePaperstage("# T\n\n## S\n\n<!-- .actor: src=\"pines\" -->\n");
    const inked = renderPaperstage({ title: "T", model, stage: "noir", inked: true, images: { pines: "/inked/pines.webp" } });
    expect(inked).toContain('data-inked=""');
    const live = renderPaperstage({ title: "T", model, stage: "noir", images: {} });
    expect(live.slice(0, live.indexOf("<style>"))).not.toContain("data-inked");
    expect(css).toMatch(/\.paperstage\[data-inked\] \.ps-actor > \.ps-body \{\s*filter: none;/);
  });
});

it("every panel is written in the panel ink, which dark stages lighten once", () => {
  // The bar, Ask, Save as video, Embed, shortcuts and status sit on the room.
  for (const panel of [
    /\.paperstage\.is-live \.ps-controls \{[^}]*color: var\(--ps-panel-ink\)/,
    /\.paperstage \.ps-ask \{[^}]*color: var\(--ps-panel-ink\)/,
    /\.paperstage \.ps-video \{[^}]*color: var\(--ps-panel-ink\)/,
    /\.paperstage :is\(\.ps-embed, \.ps-keys\) \{[^}]*color: var\(--ps-panel-ink\)/,
    /\.paperstage \.ps-status \{[^}]*color: var\(--ps-panel-ink\)/,
  ])
    expect(css).toMatch(panel);
  // No stage colors one panel and forgets the others.
  expect(css).not.toMatch(/\.ps-controls \{\s*color: var\(--ps-ink-soft\)/);
  expect(css).not.toMatch(/:is\(\.ps-controls, \.ps-ask[^)]*\) \{\s*color/);
  for (const stage of ["theatre", "riso"])
    expect(css).toMatch(
      new RegExp(`:root\\[data-theme="dark"\\]\\s*\\.paperstage\\[data-stage="${stage}"\\]\\.is-live \\{\\s*--ps-panel-ink: var\\(--ps-ink-soft\\)`),
    );
});

describe("lit", () => {
  const md = (attrs: string) => `# T\n\n## S\n\n<!-- .actor: id="work" src="plan" ${attrs} -->\n`;

  it("marks a picture to be picked out in the stage's accent", () => {
    const model = parsePaperstage(md("lit"));
    expect(model.warnings).toEqual([]);
    const page = renderPaperstage({ title: "T", model, stage: "blueprint", images: {} });
    expect(page).toMatch(/class="ps-part ps-actor"[^>]*data-lit=""/);
    expect(renderPaperstage({ title: "T", model: parsePaperstage(md("")), images: {} })).not.toMatch(/class="ps-part ps-actor"[^>]*data-lit/);
  });

  it("draws a lit picture in blueprint's accent ink, live and already inked", () => {
    const page = renderPaperstage({ title: "T", model: parsePaperstage(md("lit")), stage: "blueprint", images: {} });
    expect(page).toMatch(/<filter id="ps-blueprint-lit"/);
    expect(css).toMatch(/\.paperstage\[data-stage="blueprint"\] \.ps-actor\[data-lit\] > \.ps-body \{\s*filter: url\(#ps-blueprint-lit\)/);
  });

  it("gives a lit picture a glow of the accent on other stages, noir keeping its gray", () => {
    expect(css).toMatch(/\.paperstage \.ps-actor\[data-lit\] > \.ps-body \{\s*filter: drop-shadow\([^)]*var\(--ps-accent\)\);/);
    expect(css).toMatch(/\.paperstage\[data-stage="noir"\] \.ps-actor\[data-lit\] > \.ps-body \{\s*filter: grayscale\(1\)[^;]*drop-shadow/);
    expect(css).toMatch(/\.paperstage\[data-stage="noir"\]\[data-inked\] \.ps-actor\[data-lit\] > \.ps-body \{\s*filter: drop-shadow/);
  });
});
