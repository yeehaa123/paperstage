import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright-core";
import { parsePaperstage, renderPaperstage } from "../src/index";
import script from "../src/paperstage.boot.js" with { type: "text" };

const CHROME =
  process.env.CHROME_PATH ??
  Bun.which("google-chrome-stable") ??
  Bun.which("google-chrome") ??
  Bun.which("chromium") ??
  "google-chrome";

const outline = (heading: string): string =>
  renderPaperstage({
    title: "Player",
    model: parsePaperstage(
      `# Player\n\nOpening.\n\n## ${heading}\n\nOne.\n\n## Second\n\nTwo.\n\n## Third\n\nThree.`,
    ),
    images: {},
  });

let browser: Browser;
let page: Page;

// A cold browser can take a while to start on a CI machine.
beforeAll(async () => {
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

async function load(markup: string): Promise<void> {
  page = await browser.newPage();
  await page.setContent(
    `<!doctype html><html><body><div id="holder">${markup}</div></body></html>`,
  );
  await page.addScriptTag({ content: script });
}

const position = (): Promise<number> =>
  page.evaluate(() => (window as any).paperstage.position);

describe("the player", () => {
  test("plays an outline already on the page", async () => {
    await load(outline("First"));
    expect(
      await page.evaluate(() =>
        document
          .querySelector("[data-paperstage]")
          ?.classList.contains("is-live"),
      ),
    ).toBe(true);
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(1);
  });

  test("destroy stops it listening and takes its controls away", async () => {
    await load(outline("First"));
    await page.evaluate(() => {
      const w = window as any;
      w.held = w.paperstage;
      w.held.destroy();
    });
    const state = await page.evaluate(() => {
      const root = document.querySelector("[data-paperstage]");
      return {
        live: root?.classList.contains("is-live"),
        controls: root?.querySelectorAll(".ps-controls").length,
        current: (window as any).paperstage,
      };
    });
    expect(state).toEqual({ live: false, controls: 0, current: null });
    const held = (): Promise<number> =>
      page.evaluate(() => (window as any).held.position);
    const before = await held();
    await page.keyboard.press("ArrowRight");
    expect(await held()).toBe(before);
  });

  test("mount plays a new outline in place, at the position asked for", async () => {
    await load(outline("First"));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const next = outline("Renamed");
    const result = await page.evaluate((markup) => {
      const w = window as any;
      const at = w.paperstage.position;
      w.paperstage.destroy();
      const holder = document.getElementById("holder")!;
      holder.innerHTML = markup;
      const root = holder.querySelector("[data-paperstage]");
      const player = w.Paperstage.mount(root, { position: at });
      return {
        same: player === w.paperstage,
        position: player.position,
        heading: document.querySelector(".ps-heading")?.textContent,
      };
    }, next);
    expect(result.same).toBe(true);
    expect(result.position).toBe(2);
    expect(result.heading).toContain("Renamed");
    // One keypress moves one step: the old player no longer listens.
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(3);
  });
});

describe("live rendering", () => {
  const live = async (): Promise<string> => {
    const built = await Bun.build({
      entrypoints: [`${import.meta.dir}/../src/live.ts`],
      target: "browser",
      format: "iife",
    });
    if (!built.success) throw new AggregateError(built.logs, "live.js");
    return built.outputs[0]!.text();
  };

  test("plays markdown in a container, and again after an edit, where it was", async () => {
    page = await browser.newPage();
    await page.setContent(
      `<!doctype html><html><body><div id="preview"></div></body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.addScriptTag({ content: await live() });
    const text = (heading: string): string =>
      `---\ntitle: Live\nstage: riso\n---\n# Live\n\nOpening.\n\n## ${heading}\n\nOne.\n\n## Second\n\nTwo.`;
    const first = await page.evaluate(
      (markdown) =>
        (window as any).PaperstageLive.render(
          document.getElementById("preview"),
          markdown,
        ),
      text("First"),
    );
    expect(first).toEqual({ title: "Live", position: 0 });
    expect(
      await page.evaluate(() =>
        document.querySelector("[data-paperstage]")?.getAttribute("data-stage"),
      ),
    ).toBe("riso");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const second = await page.evaluate(
      (markdown) =>
        (window as any).PaperstageLive.render(
          document.getElementById("preview"),
          markdown,
        ),
      text("Edited"),
    );
    expect(second).toEqual({ title: "Live", position: 2 });
    expect(
      await page.evaluate(() => ({
        stages: document.querySelectorAll("[data-paperstage]").length,
        controls: document.querySelectorAll(".ps-controls").length,
        heading: [...document.querySelectorAll(".ps-heading")]
          .map((h) => h.textContent)
          .join("|"),
      })),
    ).toEqual({
      stages: 1,
      controls: 1,
      heading: expect.stringContaining("Edited"),
    });
  });

  test("an empty outline clears the stage instead of failing", async () => {
    page = await browser.newPage();
    await page.setContent(
      `<!doctype html><html><body><div id="preview"></div></body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.addScriptTag({ content: await live() });
    const result = await page.evaluate(() =>
      (window as any).PaperstageLive.render(
        document.getElementById("preview"),
        "",
      ),
    );
    expect(result).toEqual({ title: "Untitled", position: 0 });
  });
});

describe("a stage in a panel", () => {
  test("sizes its words by the stage, not the window", async () => {
    page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.setContent(
      `<!doctype html><html><body><div id="panel" style="position:relative;width:640px;height:400px;contain:strict">${outline("First")}</div></body></html>`,
    );
    await page.addScriptTag({ content: script });
    const sizes = await page.evaluate(() => {
      const stage = document
        .querySelector(".ps-stage")!
        .getBoundingClientRect();
      const title = document.querySelector(".ps-prose h1")!;
      return {
        stageWidth: Math.round(stage.width),
        titleSize: parseFloat(getComputedStyle(title).fontSize),
      };
    });
    expect(sizes.stageWidth).toBe(640);
    // 6% of a 640px stage, at least 2.6rem; a 1600px window would give 6rem.
    expect(sizes.titleSize).toBeLessThan(60);
  });
});

describe("cut-outs", () => {
  test("are scenery: a link under one still takes the click", async () => {
    page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const markup = renderPaperstage({
      title: "Scenery",
      model: parsePaperstage(
        `# Scenery\n\nOpening.\n\n## Over the words\n\n<!-- .actor: src="wall" alt="A wall" size="full" place="center" depth="front" -->\n\n[A link](/somewhere)`,
      ),
      images: {
        wall: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      },
    });
    await page.setContent(`<!doctype html><html><body>${markup}</body></html>`);
    await page.addScriptTag({ content: script });
    await page.keyboard.press("End");
    await page.waitForTimeout(1200);
    const hit = await page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href="/somewhere"]')].find(
        (x) => x.getClientRects().length,
      )!;
      const r = a.getBoundingClientRect();
      const actor = document.querySelector(".ps-actor.is-on");
      return {
        actorOn: Boolean(actor),
        actorTakesClicks: actor
          ? getComputedStyle(actor).pointerEvents !== "none"
          : null,
        top:
          document
            .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            ?.closest("a")
            ?.getAttribute("href") ?? null,
      };
    });
    expect(hit).toEqual({
      actorOn: true,
      actorTakesClicks: false,
      top: "/somewhere",
    });
  });

  test("one that pops in on a later beat where another just left ends whole and shown", async () => {
    const PIXEL =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    await load(
      renderPaperstage({
        title: "Pop",
        model: parsePaperstage(
          `# Pop\n\n## Desk\n\n<!-- .actor: id="robot" src="px" place="bottom-right" size="m" enter="stomp" leave="1" exit="squash" -->\n<!-- .actor: id="claw" src="px" place="bottom-right" size="s" enter="pop" beat="1" -->\n\nWords.`,
        ),
        images: { px: PIXEL },
      }),
    );
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(1200);
    const claw = await page.evaluate(() => {
      const body = document.querySelector('[data-name="claw"] .ps-body')!;
      const style = getComputedStyle(body);
      return {
        visibility: style.visibility,
        opacity: style.opacity,
        transform: style.transform,
      };
    });
    expect(claw).toEqual({
      visibility: "visible",
      opacity: "1",
      transform: "matrix(1, 0, 0, 1, 0, 0)",
    });
  });

  test("a full-width flat kept into the next screen stays put; a picture is pushed back", async () => {
    const PIXEL =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    await load(
      renderPaperstage({
        title: "Valley",
        model: parsePaperstage(
          `# Valley\n\n## One\n\n<!-- .actor: id="hills" src="px" place="bottom" size="full" keep -->\n<!-- .actor: id="house" src="px" place="bottom" size="m" keep -->\n\nOne.\n\n## Two\n\n<!-- .actor: src="px" place="bottom" size="s" -->\n\nTwo.`,
        ),
        images: { px: PIXEL },
      }),
    );
    await page.keyboard.press("End");
    await page.waitForTimeout(300);
    const back = await page.evaluate(() =>
      Object.fromEntries(
        ["hills", "house"].map((name) => [
          name,
          document
            .querySelector(`[data-name="${name}"]`)
            ?.classList.contains("is-back"),
        ]),
      ),
    );
    expect(back).toEqual({ hills: false, house: true });
  });

  test("on a phone, the lamp lights the stage edge to edge", async () => {
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(
      `<!doctype html><html><body>${renderPaperstage({ title: "Lamp", model: parsePaperstage("# Lamp\n\n## One\n\nOne.") })}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.waitForTimeout(300);
    const lamp = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector(".ps-stage")!).backgroundImage,
    );
    // The light reaches past both sides, so no dark band runs down them.
    const width = Number(
      /ellipse (\d+)%/.exec(lamp)?.[1] ??
        /radial-gradient\((\d+)%/.exec(lamp)?.[1],
    );
    expect(width).toBeGreaterThanOrEqual(120);
  });

  test("on a phone, a picture hung from the top and one at the left never meet, however long the words", async () => {
    const PIXEL =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const words =
      "Depth stands a layer far, back, middle, near or front. ".repeat(4);
    await page.setContent(
      `<!doctype html><html><body>${renderPaperstage({
        title: "Phone",
        model: parsePaperstage(
          `# Phone\n\n## Stars\n\n<!-- .actor: id="high" src="px" place="top-left" size="s" -->\n<!-- .actor: id="mid" src="px" place="left" size="s" -->\n\n<!-- .place: top -->\n\n${words}`,
        ),
        images: { px: PIXEL },
      })}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.keyboard.press("End");
    await page.waitForTimeout(1500);
    const [high, mid] = await page.evaluate(() =>
      ["high", "mid"].map((name) => {
        const r = document
          .querySelector(`[data-name="${name}"] img`)!
          .getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      }),
    );
    expect(high!.bottom).toBeLessThanOrEqual(mid!.top);
  });

  test("on a phone, a ground with pictures on it widens less than a bare flat", async () => {
    const PIXEL =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(
      `<!doctype html><html><body>${renderPaperstage({
        title: "Grove",
        model: parsePaperstage(
          `# Grove\n\n## Trees\n\n<!-- .actor: id="ground" src="px" place="bottom" size="full" -->\n<!-- .actor: id="tree" src="px" on="ground" place="bottom-left" size="s" -->\n<!-- .actor: id="flat" src="px" place="bottom" size="full" depth="back" -->\n\nTrees.`,
        ),
        images: { px: PIXEL },
      })}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.keyboard.press("End");
    await page.waitForTimeout(1500);
    const [ground, flat, stage] = await page.evaluate(() => [
      document.querySelector('[data-name="ground"]')!.getBoundingClientRect()
        .width,
      document.querySelector('[data-name="flat"]')!.getBoundingClientRect()
        .width,
      document.querySelector(".ps-stage")!.getBoundingClientRect().height,
    ]);
    // What stands on the ground stays near the middle the stage shows.
    expect(ground).toBeLessThanOrEqual(stage * 0.6 + 1);
    expect(flat).toBeGreaterThan(stage);
  });
});

describe("printing", () => {
  const deck = (): string =>
    renderPaperstage({
      title: "Print",
      model: parsePaperstage(
        [
          "# Print\n\nOpening.",
          '## Kept\n\n<!-- .place: left keep id="kept" -->\n\nStays.\n\n<!-- .place: right beat="1" -->\n\nLater.',
          "### Behind\n\nThe detail.",
          '## Turns\n\n<!-- .screen: role="counter" -->\n\nFront.\n\n<!-- .back -->\n\nBack.',
          "<!-- .recall: kept -->",
          '## Threads\n\n<!-- .place: left id="a" -->\n\nA.\n\n<!-- .place: right id="b" -->\n\nB.\n\n<!-- .thread: from="a" to="b" -->',
        ].join("\n\n"),
      ),
      images: {},
    });

  const pages = (): Promise<{ on: string[]; ids: number }[]> =>
    page.evaluate(() =>
      [...document.querySelectorAll(".ps-print > .ps-print-page")].map((p) => ({
        on: [
          ...p.querySelectorAll(".ps-block.is-on:not(.ps-heading) .ps-prose"),
        ].map((b) => b.textContent!.trim().replace(/\s+/g, " ")),
        ids: p.querySelectorAll("[id]").length,
      })),
    );

  test("lays out a page for every side and every detail, as each stands at its end", async () => {
    await load(deck());
    await page.keyboard.press("ArrowRight");
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    const laid = await pages();
    expect(laid.map((p) => p.on)).toEqual([
      ["Print Opening."],
      ["Stays.", "Later."],
      ["Stays.", "Later.", "The detail."],
      ["Stays.", "Front."],
      ["Stays.", "Back."],
      ["Stays.", "A.", "B."],
    ]);
    // Copies carry no ids: links still point at the stage.
    expect(laid.every((p) => p.ids === 0)).toBe(true);
    // Threads are drawn on the page; the stage is where it was.
    expect(
      await page.evaluate(() => ({
        thread: document.querySelectorAll(".ps-print-page .ps-thread.is-on")
          .length,
        position: (window as any).paperstage.position,
      })),
    ).toEqual({ thread: 1, position: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    expect(await pages()).toEqual([]);
  });

  test("prints one 16:9 page per side, without the controls", async () => {
    await load(deck());
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    const text = pdf.toString("latin1");
    const sizes = [
      ...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g),
    ].map(([, w, h]) => `${Math.round(Number(w))}x${Math.round(Number(h))}`);
    expect(sizes).toEqual(Array(6).fill("960x540"));
  });

  // A scene as the samples build one: a far flat in the air, a ground, a
  // cut-out with its shadow, one pushed back, and a drawn piece with a glow,
  // kept through six screens. Pictures are noise, so nothing compresses.
  const scene = async (): Promise<string> => {
    const blank = await browser.newPage();
    const noise = await blank.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 240;
      const context = canvas.getContext("2d")!;
      const pixels = context.createImageData(480, 240);
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = (i * 7919) % 251;
        pixels.data[i + 1] = (i * 104729) % 241;
        pixels.data[i + 2] = (i * 1299709) % 239;
        pixels.data[i + 3] = 255;
      }
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png");
    });
    await blank.close();
    const glow = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><filter id="g"><feGaussianBlur stdDeviation="3"/></filter>${Array.from(
        { length: 40 },
        (_, i) =>
          `<circle cx="${(i * 37) % 200}" cy="${(i * 53) % 100}" r="${3 + (i % 5)}" fill="#f1c375" filter="url(#g)"/>`,
      ).join("")}</svg>`,
    )}`;
    const screens = Array.from(
      { length: 5 },
      (_, i) => `## Screen ${i + 2}\n\nWords ${i + 2}.`,
    );
    return renderPaperstage({
      title: "Scene",
      model: parsePaperstage(
        [
          "# Scene\n\n" +
            [
              '<!-- .actor: id="sky" src="noise" place="bottom" size="full" depth="far" keep -->',
              '<!-- .actor: id="ground" src="noise" place="bottom" size="full" depth="near" keep -->',
              '<!-- .actor: id="house" src="noise" place="bottom-left" size="m" keep -->',
              '<!-- .actor: id="shed" src="noise" place="bottom-left" size="s" beat="1" keep -->',
              '<!-- .actor: id="lights" src="glow" place="top-right" size="l" keep -->',
            ].join("\n") +
            "\n\nOpening.",
          ...screens,
        ].join("\n\n"),
      ),
      images: { noise, glow },
    });
  };

  const megabytes = (pdf: Buffer): number => pdf.length / 1024 / 1024;

  test("a printed scene stays small: no picture is turned to pixels page after page", async () => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(
      `<!doctype html><html><body>${await scene()}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    // Save as PDF from the bar readies the pictures first.
    await page.evaluate(() => {
      (window as any).printed = new Promise<void>((resolve) => {
        window.print = () => resolve();
      });
      (
        [...document.querySelectorAll(".ps-controls button")].find(
          (b) => b.textContent === "Save as PDF",
        ) as HTMLButtonElement
      ).click();
      return (window as any).printed;
    });
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    expect(megabytes(pdf)).toBeLessThan(1.5);
  }, 60_000);

  test("on a printed page a cut-out keeps a shadow and a far flat its air, without filters", async () => {
    await load(await scene());
    await page.evaluate(async () => {
      await (window as any).paperstage.readyPrint();
      window.dispatchEvent(new Event("beforeprint"));
    });
    await page.emulateMedia({ media: "print" });
    const looks = await page.evaluate(() => {
      const first = document.querySelector(".ps-print-page")!;
      const img = (name: string) =>
        first.querySelector(`[data-name="${name}"] img`) as HTMLImageElement;
      const filtered = [...first.querySelectorAll<HTMLElement>("*")].filter(
        (node) => getComputedStyle(node).filter !== "none",
      ).length;
      return {
        filtered,
        shade: Boolean(first.querySelector('[data-name="house"] .ps-shade')),
        sky: getComputedStyle(img("sky")).opacity,
        ground: getComputedStyle(img("ground")).opacity,
      };
    });
    expect(looks).toEqual({
      filtered: 0,
      shade: true,
      sky: "0.45",
      ground: "1",
    });
  }, 30_000);

  test("the bar keeps to playing: Presenter view, Save as PDF and Download wait behind ⋯", async () => {
    await load(deck());
    const visible = (label: string) =>
      page.evaluate((text) => {
        const found = [
          ...document.querySelectorAll(
            ".ps-controls button, .ps-controls summary",
          ),
        ].find(
          (b) =>
            b.textContent === text || b.getAttribute("aria-label") === text,
        ) as HTMLElement | undefined;
        return !!found && found.checkVisibility();
      }, label);
    expect(await visible("More")).toBe(true);
    expect(await visible("Present ▶")).toBe(true);
    expect(await visible("Presenter view")).toBe(false);
    expect(await visible("Save as PDF")).toBe(false);
    expect(await visible("Download")).toBe(false);
    await page.click('.ps-controls summary[aria-label="More"]');
    expect(await visible("Presenter view")).toBe(true);
    expect(await visible("Save as PDF")).toBe(true);
    expect(await visible("Download")).toBe(true);
  });

  test("the bar has a Save as PDF button that opens the print dialog", async () => {
    await load(deck());
    const printed = await page.evaluate(async () => {
      let calls = 0;
      const opened = new Promise<void>((resolve) => {
        window.print = () => {
          calls += 1;
          resolve();
        };
      });
      const button = [...document.querySelectorAll(".ps-controls button")].find(
        (b) => b.textContent === "Save as PDF",
      ) as HTMLButtonElement | undefined;
      button?.click();
      await opened;
      return calls;
    });
    expect(printed).toBe(1);
  });
});

describe("the presenter view", () => {
  const talk = (): string =>
    renderPaperstage({
      title: "Talk",
      model: parsePaperstage(
        [
          "# Talk\n\n> note: Welcome everyone.\n\nOpening.",
          '## First\n\n> note: Say it **slowly**.\n\nOne.\n\n<!-- .place: right beat="1" -->\n\nMore.',
          "## Second\n\nTwo.",
        ].join("\n\n"),
      ),
      images: {},
    });

  const shown = (presenter: Page) =>
    presenter.evaluate(() => ({
      now: document.querySelector(".pp-now-label")?.textContent,
      notes: document.querySelector(".pp-notes")?.textContent?.trim(),
      next: document.querySelector(".pp-next-label")?.textContent,
      timer: document.querySelector(".pp-timer")?.textContent,
    }));

  test("opens on s with the screen's notes, what comes next and a timer", async () => {
    await load(talk());
    const [presenter] = await Promise.all([
      page.waitForEvent("popup"),
      page.keyboard.press("s"),
    ]);
    expect(await shown(presenter)).toEqual({
      now: "Talk",
      notes: "Welcome everyone.",
      next: "Next: First",
      timer: "0:00",
    });
    expect(
      await presenter.evaluate(() =>
        document.querySelector(".pp-notes strong"),
      ),
    ).toBeNull();
  });

  test("follows the stage, and moves it", async () => {
    await load(talk());
    const [presenter] = await Promise.all([
      page.waitForEvent("popup"),
      page.keyboard.press("s"),
    ]);
    await page.keyboard.press("ArrowRight");
    expect(await shown(presenter)).toMatchObject({
      now: "First",
      notes: "Say it slowly.",
      next: "Continue",
    });
    // The presenter's own keys move the stage.
    await presenter.keyboard.press("ArrowRight");
    await presenter.keyboard.press("ArrowRight");
    expect(await position()).toBe(3);
    expect(await shown(presenter)).toMatchObject({
      now: "Second",
      notes: "No notes for this screen.",
      next: "End",
    });
  });

  test("the bar opens it too, and destroy closes it", async () => {
    await load(talk());
    const [presenter] = await Promise.all([
      page.waitForEvent("popup"),
      page.evaluate(() =>
        (
          [...document.querySelectorAll(".ps-controls button")].find(
            (b) => b.textContent === "Presenter view",
          ) as HTMLButtonElement
        ).click(),
      ),
    ]);
    expect((await shown(presenter)).now).toBe("Talk");
    await Promise.all([
      presenter.waitForEvent("close"),
      page.evaluate(() => (window as any).paperstage.destroy()),
    ]);
    expect(presenter.isClosed()).toBe(true);
  });
});

describe("a screen without a heading", () => {
  const markup = (): string =>
    renderPaperstage({
      title: "Breaks",
      model: parsePaperstage(
        "# Breaks\n\nOpening.\n\n## First\n\nOne.\n\n---\n\nA quiet line.\n\n## Second\n\nTwo.",
      ),
      images: {},
    });

  test("plays as its own screen, with no heading and no act number", async () => {
    await load(markup());
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const state = await page.evaluate(() => {
      const acts = [...document.querySelectorAll<HTMLElement>(".ps-heading")]
        .filter((h) => !h.classList.contains("ps-spacer"))
        .map((h) => h.style.getPropertyValue("--ps-act"));
      return {
        position: (window as any).paperstage.position,
        hash: location.hash,
        headings: document.querySelectorAll(".ps-heading").length,
        acts,
      };
    });
    expect(state.position).toBe(2);
    expect(state.headings).toBe(2);
    expect(state.acts).toEqual(['"01 — "', '"02 — "']);
  });
});

describe("download", () => {
  // A 1×1 PNG, served as the page's one picture.
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const ORIGIN = "http://paperstage.test";

  const served = (): string => {
    const markup = renderPaperstage({
      title: "Kept",
      id: "kept-1",
      model: parsePaperstage(
        "# Kept\n\nOpening.\n\n## Picture\n\n![A dot](/dot.png)\n\nA [link](/elsewhere).\n\n## Last\n\nEnd.",
      ),
      images: {},
    });
    return `<!doctype html><html lang="en" data-theme="dark"><head><title>Site</title>
<link rel="stylesheet" href="/site.css">
<script src="/paperstage.js" defer></script>
</head><body><header>Site chrome</header>${markup}</body></html>`;
  };

  async function serve(): Promise<void> {
    page = await browser.newPage({ acceptDownloads: true });
    await page.route(`${ORIGIN}/**`, (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/")
        return route.fulfill({ contentType: "text/html", body: served() });
      if (path === "/site.css")
        return route.fulfill({
          contentType: "text/css",
          body: [
            '@font-face{font-family:"Used";src:url(/used.woff2)}',
            '@font-face{font-family:"Unused";src:url(/unused.woff2)}',
            ".paperstage{--site-mark:rgb(1, 2, 3)}",
            '.paperstage .ps-prose p{font-family:"Used",serif !important}',
          ].join("\n"),
        });
      if (path === "/paperstage.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: script,
        });
      if (path.endsWith(".woff2"))
        return route.fulfill({ contentType: "font/woff2", body: "font" });
      if (path === "/dot.png")
        return route.fulfill({ contentType: "image/png", body: PNG });
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => (window as any).paperstage);
  }

  async function download(): Promise<string> {
    await page.click('.ps-controls summary[aria-label="More"]');
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.click(".ps-controls .ps-download"),
    ]);
    expect(file.suggestedFilename()).toBe("kept.html");
    return await Bun.file((await file.path())!).text();
  }

  test("⋯ saves the paperstage as one file that plays without a connection", async () => {
    await serve();
    await page.keyboard.press("ArrowRight");
    const html = await download();

    expect(html).not.toContain("Site chrome");
    expect(html).not.toContain('src="/dot.png"');
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain('href="http://paperstage.test/elsewhere"');
    expect(html).toContain("rgb(1, 2, 3)");
    // Only the fonts the paperstage shows, carried along.
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).not.toContain("Unused");
    const root = html.match(/<div[^>]*data-paperstage[^>]*>/)![0];
    expect(root).not.toContain("data-paperstage-id");
    expect(root).not.toContain("is-live");
    // The page's style, the bare page's own, and the stage's inside the outline: once each.
    expect(html.split("<script>")[0]!.match(/<style/g)!.length).toBe(3);

    const offline = await browser.newPage();
    await offline.route("**/*", (route) => route.abort());
    await offline.setContent(html);
    await offline.waitForFunction(() => (window as any).paperstage);
    const state = await offline.evaluate(() => ({
      position: (window as any).paperstage.position,
      theme: document.documentElement.dataset.theme,
      title: document.title,
      picture: (document.querySelector(".ps-prose img") as HTMLImageElement)
        ?.naturalWidth,
      colour: getComputedStyle(document.querySelector("[data-paperstage]")!)
        .getPropertyValue("--site-mark")
        .trim(),
    }));
    expect(state).toEqual({
      position: 0,
      theme: "dark",
      title: "Kept",
      picture: 1,
      colour: "rgb(1, 2, 3)",
    });
    await offline.keyboard.press("ArrowRight");
    expect(
      await offline.evaluate(() => (window as any).paperstage.position),
    ).toBe(1);
    await offline.close();
  }, 30_000);

  test("a downloaded file downloads again, whole", async () => {
    await serve();
    const first = await download();
    const again = await browser.newPage({ acceptDownloads: true });
    await again.route("**/*", (route) => route.abort());
    await again.setContent(first);
    await again.waitForFunction(() => (window as any).paperstage);
    page = again;
    const second = await download();
    expect(second).toContain("data:image/png;base64,");
    expect(second).toContain("rgb(1, 2, 3)");
    expect(second.length).toBeLessThan(first.length * 1.1);
  }, 30_000);
});

describe("ways out", () => {
  const deck = (links?: { label: string; href: string }[]): string =>
    renderPaperstage({
      title: "Out",
      model: parsePaperstage("# Out\n\nOpening.\n\n## Second\n\nTwo."),
      images: {},
      ...(links && { links }),
    });

  async function onPhone(markup: string): Promise<void> {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    page = await context.newPage();
    await page.setContent(`<!doctype html><html><body>${markup}</body></html>`);
    await page.addScriptTag({ content: script });
  }

  test("on a touch screen, presenting shows a way back to reading, and the hidden bar takes no taps", async () => {
    await onPhone(deck());
    const exit = page.locator(".ps-exit");
    expect(await exit.isVisible()).toBe(false);
    await page.evaluate(() => (window as any).paperstage.setMode("present"));
    expect(await exit.isVisible()).toBe(true);
    expect(
      await page.evaluate(
        () =>
          getComputedStyle(document.querySelector(".ps-controls")!).visibility,
      ),
    ).toBe("hidden");
    await exit.tap();
    expect(await page.evaluate(() => (window as any).paperstage.mode)).toBe(
      "reading",
    );
    expect(await page.evaluate(() => (window as any).paperstage.position)).toBe(
      0,
    );
  });

  test("with a mouse, presenting keeps the room's screen clean", async () => {
    await load(deck());
    await page.evaluate(() => (window as any).paperstage.setMode("present"));
    expect(await page.locator(".ps-exit").isVisible()).toBe(false);
  });

  test("the links its page gives sit under ⋯", async () => {
    await load(
      deck([
        { label: "Gallery", href: "/paperstages" },
        { label: "Home", href: "/" },
      ]),
    );
    await page.click('.ps-controls summary[aria-label="More"]');
    const links = await page.evaluate(() =>
      [...document.querySelectorAll(".ps-more-menu a")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
        (a as HTMLElement).checkVisibility(),
      ]),
    );
    expect(links).toEqual([
      ["Gallery", "/paperstages", true],
      ["Home", "/", true],
    ]);
  });

  test("a page with no links has none under ⋯", async () => {
    await load(deck());
    expect(await page.locator(".ps-more-menu a").count()).toBe(0);
  });
});

describe("installing from ⋯", () => {
  const deck = (): string =>
    renderPaperstage({
      title: "Kept",
      model: parsePaperstage("# Kept\n\nOpening.\n\n## Second\n\nTwo."),
      images: {},
    });

  async function on(options: {
    manifest: boolean;
    userAgent?: string;
    touch?: boolean;
  }): Promise<void> {
    const context = await browser.newContext({
      ...(options.userAgent && { userAgent: options.userAgent }),
      ...(options.touch && { hasTouch: true, isMobile: true }),
    });
    page = await context.newPage();
    await page.setContent(
      `<!doctype html><html><head>${options.manifest ? '<link rel="manifest" href="/site.webmanifest">' : ""}</head><body>${deck()}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.click('.ps-controls summary[aria-label="More"]');
  }

  const items = (): Promise<string[]> =>
    page.evaluate(() =>
      [...document.querySelectorAll(".ps-more-menu > *")].map(
        (item) => item.textContent ?? "",
      ),
    );

  test("offers the browser's own install where it has one", async () => {
    await on({ manifest: true });
    expect(await items()).not.toContain("Install app");
    await page.evaluate(() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(offer, {
        prompt: () => {
          (window as any).prompted = true;
          return Promise.resolve();
        },
      });
      dispatchEvent(offer);
    });
    await page.click('.ps-controls summary[aria-label="More"]');
    expect(await items()).toContain("Install app");
    await page.click(".ps-install");
    expect(await page.evaluate(() => (window as any).prompted)).toBe(true);
  });

  test("on an iPhone, which lets no page install, says how", async () => {
    await on({
      manifest: true,
      touch: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    expect(await items()).toContain("Add to Home Screen");
    await page.click(".ps-install");
    expect(await page.locator(".ps-install-hint").textContent()).toContain(
      "Add to Home Screen",
    );
  });

  test("on a page that is no app, offers no install", async () => {
    await on({
      manifest: false,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    expect(await page.locator(".ps-install").count()).toBe(0);
  });
});

describe("the page's links", () => {
  test("leave out the page they are on", async () => {
    page = await browser.newPage();
    await page.route("http://paperstage.test/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><body>${renderPaperstage({
          title: "Home",
          model: parsePaperstage("# Home\n\nOpening.\n\n## Second\n\nTwo."),
          images: {},
          links: [
            { label: "Gallery", href: "/paperstages" },
            { label: "Home", href: "/" },
          ],
        })}</body></html>`,
      }),
    );
    await page.goto("http://paperstage.test/");
    await page.addScriptTag({ content: script });
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll(".ps-more-menu a")].map(
          (a) => a.textContent,
        ),
      ),
    ).toEqual(["Gallery"]);
  });
});
