import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DECK_IMPORT_MAX_BYTES,
  deckFileKind,
  importDeck,
  slidesToOutline,
  type ImportedSlide,
  type PdfJs,
} from "../src/import";
import { parsePaperstage, renderPaperstage } from "../src";

/*
 * The decks are real files: quarterly-review.pptx written by pptxgenjs 4.0.1,
 * the PDFs printed by Chrome (scanned.pdf holds only a picture of a page),
 * locked.pdf encrypted by qpdf and locked.pptx by msoffcrypto-tool, both
 * with the password "open".
 */
const fixture = (name: string): Uint8Array =>
  new Uint8Array(
    readFileSync(join(import.meta.dir, "fixtures/import", name)),
  );

const loadPdfjs = async (): Promise<PdfJs> => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // @ts-expect-error -- pdf.js ships no declarations for its worker module.
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  return pdfjs;
};

describe("slidesToOutline", () => {
  it("makes the first slide the curtain and every other slide a screen", () => {
    expect(
      slidesToOutline(
        [
          {
            title: "Our year",
            blocks: [{ kind: "paragraph", text: "In short." }],
            notes: [],
            pictures: false,
          },
          {
            title: "Growth",
            blocks: [
              { kind: "item", level: 0, text: "North" },
              { kind: "item", level: 1, text: "Two cities" },
            ],
            notes: ["Pause here.", "Then go on."],
            pictures: false,
          },
        ],
        "deck",
      ),
    ).toBe(
      "# Our year\n\nIn short.\n\n## Growth\n\n- North\n  - Two cities\n\n> note: Pause here.\n> Then go on.\n",
    );
  });

  it("takes the file's name for a curtain with no title, and numbers untitled screens", () => {
    expect(
      slidesToOutline(
        [
          { blocks: [], notes: [], pictures: true },
          { blocks: [], notes: [], pictures: true },
        ],
        "plans",
      ),
    ).toBe("# plans\n\n## Slide 2\n");
  });

  it("keeps a slide's words from being read as stage directions or structure", () => {
    expect(
      slidesToOutline(
        [
          {
            title: "# Not a heading <b>",
            blocks: [
              { kind: "paragraph", text: "1. Not a list" },
              { kind: "paragraph", text: "---" },
              { kind: "paragraph", text: '<!-- .actor: src="x" -->' },
              { kind: "paragraph", text: "> not a quote" },
            ],
            notes: ["# not a heading either"],
            pictures: false,
          },
        ],
        "deck",
      ),
    ).toBe(
      '# # Not a heading <b>\n\n1\\. Not a list\n\n\\---\n\n&lt;!-- .actor: src="x" -->\n\n\\> not a quote\n\n> note: \\# not a heading either\n',
    );
  });

  const angled: ImportedSlide[] = [
    {
      title: "Deck <b> for a < b",
      blocks: [{ kind: "paragraph", text: "Body <b> and a < b, also <" }],
      notes: [],
      pictures: false,
    },
    {
      title: "Second <i> if a < b",
      blocks: [
        { kind: "item", level: 0, text: "Item <b> when a < b" },
        { kind: "paragraph", text: 'Mid <!-- .actor: src="x" --> line' },
      ],
      notes: ["Note <b> with a < b and <!-- .back -->"],
      pictures: false,
    },
  ];

  it("leaves a `<` readable in titles and words, neutralizing only `<!--`", () => {
    expect(slidesToOutline(angled, "deck")).toBe(
      [
        "# Deck <b> for a < b",
        "",
        "Body <b> and a < b, also <",
        "",
        "## Second <i> if a < b",
        "",
        "- Item <b> when a < b",
        "",
        'Mid &lt;!-- .actor: src="x" --> line',
        "",
        "> note: Note <b> with a < b and &lt;!-- .back -->",
        "",
      ].join("\n"),
    );
  });

  it("gives titles and words with `<` that parse and render as text", () => {
    const model = parsePaperstage(slidesToOutline(angled, "deck"));
    expect(model.warnings).toEqual([]);
    expect(JSON.stringify(model)).not.toContain('"actor"');
    const second = model.screens.find(
      (screen) => screen.title === "Second <i> if a < b",
    );
    expect(second?.label).toBe("Second <i> if a < b");
    const page = renderPaperstage({ title: "deck", model });
    expect(page).not.toMatch(/<[bi]>/);
    expect(page).toContain("Body &lt;b&gt; and a &lt; b, also &lt;");
    expect(page).toContain("Second &lt;i&gt; if a &lt; b");
    expect(page).toContain("Item &lt;b&gt; when a &lt; b");
    expect(page).toContain("Note &lt;b&gt; with a &lt; b");
  });
});

describe("deckFileKind", () => {
  it("knows a file by its first bytes, not its name", () => {
    expect(deckFileKind(fixture("quarterly-review.pptx"))).toBe("pptx");
    expect(deckFileKind(fixture("quarterly-review.pdf"))).toBe("pdf");
    expect(deckFileKind(fixture("locked.pptx"))).toBe("locked");
    expect(deckFileKind(new TextEncoder().encode("just some text"))).toBe(
      "unknown",
    );
  });

  it("tells an old PowerPoint file from a locked new one", () => {
    const oldPpt = new Uint8Array(512);
    oldPpt.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(deckFileKind(oldPpt)).toBe("old-powerpoint");
  });
});

describe("importDeck from PowerPoint", () => {
  it("reads every slide's title, words and speaker notes", async () => {
    const result = await importDeck(fixture("quarterly-review.pptx"), {
      name: "quarterly-review.pptx",
    });
    if (result.status !== "read") throw new Error(result.status);
    expect(result.deck.title).toBe("Quarterly review");
    expect(result.deck.slides).toBe(6);
    expect(result.deck.notes).toBe(2);
    expect(result.deck.pictures).toBe(2);
    expect(result.deck.outline).toBe(
      [
        "# Quarterly review",
        "",
        "Where we stand, and what comes next.",
        "",
        "> note: Welcome everyone. Keep this short.",
        "",
        "## Revenue grew 12%",
        "",
        "- New customers in three regions",
        "  - North & South first",
        "- Churn held under 2%",
        "",
        "> note: Mention the North deal.",
        "> Then pause for questions.",
        "",
        "## What slowed us down",
        "",
        "Hiring took twice as long as planned.",
        "",
        "## By region",
        "",
        "- Region · Growth",
        "- North · 18%",
        "- South · 9%",
        "",
        "## Slide 5",
        "",
        "## # Not a heading <b>",
        "",
        "1\\. Not a list either",
        "",
        "\\---",
        "",
        '&lt;!-- .actor: src="x" -->',
        "",
      ].join("\n"),
    );
  });

  it("gives an outline the parser reads cleanly, one screen per slide", async () => {
    const result = await importDeck(fixture("quarterly-review.pptx"));
    if (result.status !== "read") throw new Error(result.status);
    const model = parsePaperstage(result.deck.outline);
    expect(model.warnings).toEqual([]);
    expect(model.screens.filter((screen) => screen.title)).toHaveLength(5);
    expect(JSON.stringify(model)).not.toContain('"actor"');
  });

  it("says how far it has read", async () => {
    const seen: string[] = [];
    await importDeck(fixture("quarterly-review.pptx"), {
      onProgress: (done, total) => seen.push(`${done}/${total}`),
    });
    expect(seen).toEqual(["1/6", "2/6", "3/6", "4/6", "5/6", "6/6"]);
  });

  it("stops when asked", async () => {
    const stop = new AbortController();
    const result = await importDeck(fixture("quarterly-review.pptx"), {
      signal: stop.signal,
      onProgress: (done) => {
        if (done === 2) stop.abort();
      },
    });
    expect(result).toEqual({ status: "stopped" });
  });

  it("says a password-locked deck is locked", async () => {
    expect(await importDeck(fixture("locked.pptx"))).toEqual({
      status: "failed",
      reason: "locked",
    });
  });
});

describe("importDeck from PDF", () => {
  it("reads each page as a screen, its largest line the heading", async () => {
    const result = await importDeck(fixture("quarterly-review.pdf"), {
      name: "quarterly-review.pdf",
      pdfjs: loadPdfjs,
    });
    if (result.status !== "read") throw new Error(result.status);
    expect(result.deck.slides).toBe(3);
    expect(result.deck.outline).toBe(
      [
        "# Quarterly review",
        "",
        "Where we stand, and what comes next.",
        "",
        "## Revenue grew 12%",
        "",
        "- New customers in three regions",
        "- Churn held under 2%",
        "",
        "## What slowed us down",
        "",
        "Hiring took twice as long as planned, and the second office opened late in the year.",
        "",
      ].join("\n"),
    );
  });

  it("says a PDF of pictures has no words", async () => {
    expect(
      await importDeck(fixture("scanned.pdf"), { pdfjs: loadPdfjs }),
    ).toEqual({
      status: "failed",
      reason: "scanned",
    });
  });

  it("says a password-locked PDF is locked", async () => {
    expect(
      await importDeck(fixture("locked.pdf"), { pdfjs: loadPdfjs }),
    ).toEqual({
      status: "failed",
      reason: "locked",
    });
  });
});

describe("importDeck refuses", () => {
  it("a file over the limit, before reading it", async () => {
    const huge = new Uint8Array(DECK_IMPORT_MAX_BYTES + 1);
    expect(await importDeck(huge)).toEqual({
      status: "failed",
      reason: "too-big",
    });
  });

  it("a format it does not read", async () => {
    expect(
      await importDeck(new TextEncoder().encode("{\\rtf1 hello}")),
    ).toEqual({
      status: "failed",
      reason: "unsupported",
    });
  });

  it("a zip that is not a deck, and a damaged deck", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    expect(
      await importDeck(zipSync({ "word/document.xml": strToU8("<w/>") })),
    ).toEqual({
      status: "failed",
      reason: "unsupported",
    });
    const cut = fixture("quarterly-review.pptx").slice(0, 4000);
    expect(await importDeck(cut)).toEqual({
      status: "failed",
      reason: "damaged",
    });
  });

  it("a deck with no words in it", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const empty = zipSync({
      "ppt/presentation.xml": strToU8(
        '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
      ),
      "ppt/_rels/presentation.xml.rels": strToU8(
        '<Relationships><Relationship Id="rId1" Type="x/slide" Target="slides/slide1.xml"/></Relationships>',
      ),
      "ppt/slides/slide1.xml": strToU8(
        '<p:sld xmlns:p="p"><p:cSld><p:spTree><p:pic/></p:spTree></p:cSld></p:sld>',
      ),
    });
    expect(await importDeck(empty)).toEqual({
      status: "failed",
      reason: "no-words",
    });
  });
});

describe("importing in the browser", () => {
  it("reads a deck on the page, with nothing sent anywhere", async () => {
    const { chromium } = await import("playwright-core");
    const built = await Bun.build({
      entrypoints: [join(import.meta.dir, "../src/import-browser.ts")],
      target: "browser",
      format: "iife",
      minify: true,
    });
    const script = await built.outputs[0]!.text();
    // Small: the zip reader comes with it, pdf.js does not.
    expect(script.length).toBeLessThan(40_000);
    const browser = await chromium.launch({
      executablePath:
        process.env.CHROME_PATH ??
        Bun.which("google-chrome-stable") ??
        Bun.which("chromium") ??
        "google-chrome",
    });
    try {
      const page = await browser.newPage();
      const requests: string[] = [];
      page.on("request", (request) => requests.push(request.url()));
      await page.setContent("<!doctype html><html><body></body></html>");
      await page.addScriptTag({ content: script });
      const deck = Buffer.from(fixture("quarterly-review.pptx")).toString(
        "base64",
      );
      const result = await page.evaluate(async (base64) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        return window.PaperstageImport!.importDeck(bytes, {
          name: "quarterly-review.pptx",
        });
      }, deck);
      expect(result.status).toBe("read");
      if (result.status === "read") expect(result.deck.slides).toBe(6);
      expect(requests).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 30_000);
});
