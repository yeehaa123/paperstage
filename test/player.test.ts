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

  test("the bar keeps to playing: Presenter view, Save as PDF, Save as video and Download wait behind ⋯", async () => {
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

describe("Save as PDF on a phone", () => {
  // A phone's print lays every page on A4 or Letter, whatever the page
  // asks: there the PDF is made in the browser, 16:9.
  const phone = async (userAgent: string, markup: string): Promise<void> => {
    page = await browser.newPage({
      acceptDownloads: true,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      userAgent,
    });
    await page.setContent(
      `<!doctype html><html><body>${markup}</body></html>`,
    );
    await page.addScriptTag({ content: script });
  };
  const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const ANDROID =
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
  const deck = (): string =>
    renderPaperstage({
      title: "On the go",
      model: parsePaperstage(
        "# On the go\n\nOpening.\n\n## Second\n\nTwo.\n\n### Behind\n\nThe detail.\n\n## Third\n\nThree.",
      ),
      images: {},
    });

  for (const [phoneName, agent] of [
    ["an iPhone", IPHONE],
    ["an Android phone", ANDROID],
  ] as const)
    test(`on ${phoneName}, ⋯ saves a 16:9 PDF, a page a side and a detail, without the print dialog`, async () => {
      await phone(agent, deck());
      await page.evaluate(() => {
        (window as any).printed = 0;
        window.print = () => (window as any).printed++;
      });
      await page.tap('.ps-controls summary[aria-label="More"]');
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.tap(".ps-controls .ps-save-pdf"),
      ]);
      expect(file.suggestedFilename()).toBe("on-the-go.pdf");
      const pdf = Buffer.from(
        await Bun.file((await file.path())!).arrayBuffer(),
      ).toString("latin1");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
      const sizes = [
        ...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g),
      ].map(([, w, h]) => `${w}x${h}`);
      expect(sizes).toEqual(Array(4).fill("960x540"));
      expect(
        [...pdf.matchAll(/\/Width (\d+) \/Height (\d+)/g)].map(
          ([, w, h]) => `${w}x${h}`,
        ),
      ).toEqual(Array(4).fill("1920x1080"));
      // Every object is where the table says it starts.
      const table = Number(pdf.match(/startxref\n(\d+)/)![1]);
      const starts = pdf
        .slice(table)
        .split("\n")
        .filter((line) => / 00000 n $/.test(line))
        .map((line) => Number(line.slice(0, 10)));
      starts.forEach((start, i) =>
        expect(pdf.slice(start, start + 10)).toStartWith(`${i + 1} 0 obj`),
      );
      expect(await page.evaluate(() => (window as any).printed)).toBe(0);
      // The stage is where it was, and nothing is left laid out.
      expect(
        await page.evaluate(() => ({
          position: (window as any).paperstage.position,
          print: document.querySelectorAll(".ps-print").length,
        })),
      ).toEqual({ position: 0, print: 0 });
    }, 60_000);

  test("a page in the phone's PDF is drawn as the stage shows it", async () => {
    await phone(ANDROID, deck());
    // The first page, drawn: the stage's paper, and its words in ink.
    const drawn = await page.evaluate(async () => {
      const p = (window as any).paperstage;
      const blob: Blob = await p.pdfFile();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const text = new TextDecoder("latin1").decode(bytes);
      const start = text.indexOf("stream\n", text.indexOf("/DCTDecode")) + 7;
      const end = text.indexOf("\nendstream", start);
      const picture = await createImageBitmap(
        new Blob([bytes.slice(start, end)], { type: "image/jpeg" }),
      );
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(0, 0, 1920, 1080).data;
      const light = Array.from({ length: pixels.length / 4 }, (_, i) =>
        Math.round((pixels[4 * i]! + pixels[4 * i + 1]! + pixels[4 * i + 2]!) / 3),
      );
      return {
        width: picture.width,
        darkest: light.reduce((a, b) => Math.min(a, b), 255),
        lightest: light.reduce((a, b) => Math.max(a, b), 0),
        corner: light[0]!,
      };
    });
    expect(drawn.width).toBe(1920);
    // Not a blank page: the words stand dark on the light paper.
    expect(drawn.lightest - drawn.darkest).toBeGreaterThan(120);
    // The stage's own styles came along: its paper darkens to the edge.
    expect(drawn.corner).toBeLessThan(235);
  }, 60_000);
});

describe("Save as PDF on a phone, on a themed page", () => {
  test("a theme the page's root names dresses the drawn pages too", async () => {
    page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
    });
    await page.setContent(
      `<!doctype html><html data-theme="dark"><head><style>:root[data-theme="dark"] .paperstage { --ps-paper: rgb(10, 10, 10); --ps-lamp: rgb(10, 10, 10); --ps-paper-edge: rgb(10, 10, 10); --ps-room: rgb(10, 10, 10); }</style></head><body>${renderPaperstage(
        {
          title: "Dark",
          model: parsePaperstage("# Dark\n\nOpening."),
          images: {},
        },
      )}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    const middle = await page.evaluate(async () => {
      const blob: Blob = await (window as any).paperstage.pdfFile();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const text = new TextDecoder("latin1").decode(bytes);
      const start = text.indexOf("stream\n", text.indexOf("/DCTDecode")) + 7;
      const end = text.indexOf("\nendstream", start);
      const picture = await createImageBitmap(
        new Blob([bytes.slice(start, end)], { type: "image/jpeg" }),
      );
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      return [...context.getImageData(1700, 900, 1, 1).data.slice(0, 3)];
    });
    expect(Math.max(...middle)).toBeLessThan(60);
  }, 30_000);
});

describe("Save as video", () => {
  const deck = (): string =>
    renderPaperstage({
      title: "On film",
      model: parsePaperstage(
        "# On film\n\nOpening.\n\n## Second\n\nTwo.\n\n<!-- .place: right beat=\"1\" -->\n\nLater.\n\n## Third\n\nThree.",
      ),
      images: {},
    });

  interface Fake {
    /** What the browser can record as; all by default. */
    types?: string[];
    /** How the share prompt ends: shared, refused, or failed. */
    share?: "browser" | "window" | "refused" | "failed";
    /** The tab Chrome says was shared: this one unless "other". */
    tab?: "this" | "other";
    canShareTab?: boolean;
    fullScreen?: boolean;
    /** The recorder fails as soon as it starts. */
    breaks?: boolean;
    /** Waits end only when stopped. */
    hold?: boolean;
  }

  /** The browser's means to record, replaced by `fake`; waits are logged and pass at once, on a clock of their own. */
  async function fake(options: Fake = {}): Promise<void> {
    await load(deck());
    await page.evaluate((o: Fake) => {
      const w = window as any;
      w.waits = [];
      w.looks = [];
      w.saved = null;
      w.asked = null;
      let clock = 0;
      const types = o.types ?? ["video/mp4;codecs=avc1.640028", "video/webm"];
      // A recorder that keeps what it is given and hands it over on stop,
      // as a real one does, without depending on how fast this machine
      // encodes: what is recorded is the player's, not the browser's.
      class Recorder extends EventTarget {
        static isTypeSupported(type: string): boolean {
          return types.includes(type);
        }
        state: RecordingState = "inactive";
        constructor(stream: MediaStream, options: MediaRecorderOptions) {
          super();
          w.recordedAs = options.mimeType;
          w.recordedTracks = stream.getVideoTracks().length;
        }
        start(): void {
          this.state = "recording";
          this.dispatchEvent(new Event("start"));
          if (o.breaks) setTimeout(() => this.dispatchEvent(new Event("error")));
        }
        stop(): void {
          this.state = "inactive";
          setTimeout(() => {
            const data = new Event("dataavailable") as Event & { data: Blob };
            data.data = new Blob(["frames"], { type: "video/webm" });
            this.dispatchEvent(data);
            this.dispatchEvent(new Event("stop"));
          });
        }
      }
      w.paperstage.media = {
        canShareTab: o.canShareTab ?? true,
        MediaRecorder: Recorder,
        setCaptureHandle: (config: { handle: string }) => {
          w.handle = config.handle;
        },
        getDisplayMedia: async (asked: unknown) => {
          w.asked = asked;
          if (o.share === "refused")
            throw new DOMException("Permission denied", "NotAllowedError");
          if (o.share === "failed")
            throw new DOMException("No source", "NotReadableError");
          const canvas = document.createElement("canvas");
          canvas.width = 1280;
          canvas.height = 720;
          const context = canvas.getContext("2d")!;
          setInterval(() => {
            context.fillStyle = `hsl(${Date.now() % 360} 50% 50%)`;
            context.fillRect(0, 0, 1280, 720);
          }, 30);
          const stream = canvas.captureStream(30);
          const track = stream.getVideoTracks()[0]! as any;
          const settings = track.getSettings.bind(track);
          track.getSettings = () => ({
            ...settings(),
            displaySurface: o.share ?? "browser",
          });
          track.getCaptureHandle = () => ({
            handle: o.tab === "other" ? "elsewhere" : w.handle,
          });
          return stream;
        },
        fullScreen: async () => {
          if (o.fullScreen === false) throw new Error("denied");
        },
        now: () => clock,
        wait: (ms: number, signal?: AbortSignal) =>
          new Promise<void>((resolve) => {
            w.waits.push({ ms, position: w.paperstage.position });
            // How the tab looks at each wait, while the player waits on it.
            const box = document
              .querySelector(".ps-stage")!
              .getBoundingClientRect();
            w.looks.push({
              ratio: Math.round((box.width / box.height) * 1000) / 1000,
              controls: getComputedStyle(document.querySelector(".ps-controls")!)
                .display,
            });
            if (!o.hold) {
              clock += ms;
              return setTimeout(resolve);
            }
            signal?.addEventListener("abort", () => resolve(), { once: true });
          }),
        save: (blob: Blob, name: string) => {
          w.saved = { name, type: blob.type, size: blob.size };
        },
      };
    }, options);
  }

  const open = async (): Promise<void> => {
    await page.click('.ps-controls summary[aria-label="More"]');
    await page.click(".ps-controls .ps-save-video");
  };
  const message = (): Promise<string> =>
    page.locator(".ps-video-message").innerText();
  /** Done: the panel closed on a saved video, or it says how it ended. */
  const finished = (): Promise<void> =>
    page
      .waitForFunction(() => {
        const p = (window as any).paperstage;
        if (p.recording) return false;
        if (!p.video) return true;
        return Boolean(
          document.querySelector(".ps-video-message")?.textContent,
        );
      })
      .then(() => undefined);

  test("sits behind ⋯ beside Save as PDF and Download", async () => {
    await load(deck());
    await page.click('.ps-controls summary[aria-label="More"]');
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll(".ps-more-menu button")].map(
          (b) => b.textContent,
        ),
      ),
    ).toEqual([
      "Presenter view",
      "Save as PDF",
      "Save as video",
      "Download",
      "Keyboard shortcuts",
    ]);
  });

  test("where no tab can be shared, says where video works", async () => {
    await fake({ canShareTab: false });
    await open();
    expect(await message()).toBe(
      "Video works in Chrome, Edge or Firefox on a computer.",
    );
    expect(await page.locator(".ps-video-record").count()).toBe(0);
    await page.keyboard.press("Escape");
    expect(await page.locator(".ps-video").count()).toBe(0);
  });

  test("Escape closes the panel, from the pace picker too", async () => {
    await fake();
    await open();
    await page.focus('.ps-video-pace input[value="5"]');
    await page.keyboard.press("Escape");
    expect(await page.locator(".ps-video").count()).toBe(0);
  });

  test("without a recorder for any format, says where video works", async () => {
    await fake({ types: [] });
    await open();
    await page.click(".ps-video-record");
    expect(await message()).toBe(
      "Video works in Chrome, Edge or Firefox on a computer.",
    );
  });

  test("plays the talk from the start at the pace picked, closes on the end card and saves an MP4", async () => {
    await fake();
    await page.keyboard.press("ArrowRight");
    await open();
    await page.click('.ps-video-pace input[value="5"]');
    await page.click(".ps-video-record");
    await finished();
    // While it recorded, only the stage showed, 16:9.
    expect(await page.evaluate(() => (window as any).looks[0])).toEqual({
      ratio: 1.778,
      controls: "none",
    });
    const w = await page.evaluate(() => {
      const w = window as any;
      return {
        asked: w.asked,
        waits: w.waits,
        saved: w.saved,
        recordedAs: w.recordedAs,
        recordedTracks: w.recordedTracks,
        steps: w.paperstage.steps.length,
        position: w.paperstage.position,
        recording: document.querySelectorAll(
          ".is-recording, .ps-recording, .ps-end-card, .ps-video",
        ).length,
      };
    });
    expect(w.asked).toMatchObject({
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      audio: false,
    });
    // A settle, then each press 5 s on from the first step, the last held
    // as long, then the end card for 2.5 s.
    expect(w.steps).toBe(4);
    expect(w.waits).toEqual([
      { ms: 800, position: 0 },
      { ms: 5000, position: 0 },
      { ms: 5000, position: 1 },
      { ms: 5000, position: 2 },
      { ms: 5000, position: 3 },
      { ms: 2500, position: 3 },
    ]);
    expect(w.recordedAs).toBe("video/mp4;codecs=avc1.640028");
    // What it records is the stage cut out of the shared tab: one picture.
    expect(w.recordedTracks).toBe(1);
    expect(w.saved).toMatchObject({ name: "on-film.mp4", type: "video/mp4" });
    expect(w.saved.size).toBeGreaterThan(0);
    // Back where it was, the panel closed.
    expect(w.position).toBe(1);
    expect(w.recording).toBe(0);
  }, 30_000);

  test("records WebM where the browser has no MP4", async () => {
    await fake({ types: ["video/webm;codecs=vp9", "video/webm"] });
    await open();
    await page.click(".ps-video-record");
    await finished();
    expect(
      await page.evaluate(() => [
        (window as any).recordedAs,
        (window as any).saved.name,
        (window as any).saved.type,
      ]),
    ).toEqual(["video/webm;codecs=vp9", "on-film.webm", "video/webm"]);
  }, 30_000);

  test("the end card names Paperstage, in the stage's look", async () => {
    await fake({ hold: true });
    await page.evaluate(() => (window as any).paperstage.showEndCard());
    const card = await page.evaluate(() => {
      const card = document.querySelector(".ps-stage > .ps-end-card")!;
      return {
        text: card.textContent,
        background: getComputedStyle(card).backgroundImage,
        stage: getComputedStyle(document.querySelector(".ps-stage")!)
          .backgroundImage,
      };
    });
    expect(card.text).toBe("Made with Paperstage · paperstage.tech");
    expect(card.background).toBe(card.stage);
  });

  test("a refused share says so and records nothing", async () => {
    await fake({ share: "refused" });
    await open();
    await page.click(".ps-video-record");
    await page.waitForFunction(() =>
      document.querySelector(".ps-video-message")?.textContent,
    );
    expect(await message()).toBe(
      "This tab was not shared, so nothing was recorded.",
    );
    expect(
      await page.evaluate(() => [
        (window as any).saved,
        document.querySelectorAll(".is-recording").length,
      ]),
    ).toEqual([null, 0]);
  });

  test("a share that fails says the recording failed", async () => {
    await fake({ share: "failed" });
    await open();
    await page.click(".ps-video-record");
    await page.waitForFunction(() =>
      document.querySelector(".ps-video-message")?.textContent,
    );
    expect(await message()).toBe("The recording failed, so nothing was saved.");
  });

  test("another tab shared says so and records nothing", async () => {
    await fake({ tab: "other" });
    await open();
    await page.click(".ps-video-record");
    await page.waitForFunction(() =>
      document.querySelector(".ps-video-message")?.textContent,
    );
    expect(await message()).toBe(
      "Another tab was shared, so nothing was recorded. Share this tab to record the talk.",
    );
    expect(await page.evaluate(() => (window as any).saved)).toBeNull();
  });

  test("a window or a screen shared records full screen, once asked", async () => {
    await fake({ share: "window" });
    await open();
    await page.click(".ps-video-record");
    await page.waitForSelector("text=Full screen and record");
    expect(await message()).toBe(
      "Your browser shares a window or the whole screen, not this tab: the talk plays full screen while it records.",
    );
    await page.click("text=Full screen and record");
    await finished();
    const w = await page.evaluate(() => (window as any).waits[0]);
    // Full screen's own notice passes before it records.
    expect(w.ms).toBe(3500);
    expect(await page.evaluate(() => (window as any).saved.name)).toBe(
      "on-film.mp4",
    );
  }, 30_000);

  test("a window shared where full screen is refused says so", async () => {
    await fake({ share: "window", fullScreen: false });
    await open();
    await page.click(".ps-video-record");
    await page.click("text=Full screen and record");
    await page.waitForFunction(() =>
      document.querySelector(".ps-video-message")?.textContent?.startsWith(
        "The talk could not",
      ),
    );
    expect(await message()).toBe(
      "The talk could not go full screen, so nothing was recorded.",
    );
  });

  test("a recorder that fails says so, saves nothing and puts the stage back", async () => {
    await fake({ breaks: true });
    await open();
    await page.click(".ps-video-record");
    await page.waitForFunction(() =>
      document.querySelector(".ps-video-message")?.textContent,
    );
    expect(await message()).toBe("The recording failed, so nothing was saved.");
    expect(
      await page.evaluate(() => [
        (window as any).saved,
        document.querySelectorAll(".is-recording, .ps-recording").length,
      ]),
    ).toEqual([null, 0]);
  }, 30_000);

  for (const [how, stop] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["Stop", () => page.click(".ps-recording-stop")],
  ] as const)
    test(`${how} stops a recording cleanly: nothing saved, the stage back`, async () => {
      await fake({ hold: true });
      await open();
      await page.click(".ps-video-record");
      await page.waitForSelector(".paperstage.is-recording", { state: "attached" });
      await stop();
      await finished();
      expect(await message()).toBe("Recording stopped. Nothing was saved.");
      expect(
        await page.evaluate(() => [
          (window as any).saved,
          document.querySelectorAll(".is-recording, .ps-recording").length,
          (window as any).paperstage.position,
        ]),
      ).toEqual([null, 0, 0]);
    }, 30_000);
});

describe("the panels over the stage", () => {
  const deck = (stage?: string): string =>
    renderPaperstage({
      title: "Panels",
      model: parsePaperstage("# Panels\n\nOpening.\n\n## Second\n\nTwo."),
      images: {},
      ...(stage ? { stage } : {}),
    });

  /** How a button looks, with the bar's button and the panel beside it to compare. */
  const looks = (selector: string, panel: string) =>
    page.evaluate(
      ([selector, panel]) => {
        const button = document.querySelector(selector)!;
        const style = getComputedStyle(button);
        const box = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const words = range.getBoundingClientRect();
        return {
          focused: button.matches(":focus-visible"),
          outline: style.outlineStyle,
          offset: parseFloat(style.outlineOffset),
          roomAside: Math.min(words.left - box.left, box.right - words.right),
          roomAbove: Math.min(words.top - box.top, box.bottom - words.bottom),
          font: style.fontFamily,
          barFont: getComputedStyle(
            document.querySelector(".ps-controls .ps-next")!,
          ).fontFamily,
          ink: getComputedStyle(document.querySelector(panel)!).color,
          barInk: getComputedStyle(document.querySelector(".ps-controls")!)
            .color,
        };
      },
      [selector, panel] as const,
    );

  const wellMade = (look: Awaited<ReturnType<typeof looks>>): void => {
    expect(look.focused).toBe(true);
    expect(look.outline).not.toBe("none");
    expect(look.offset).toBeGreaterThan(0);
    expect(look.roomAside).toBeGreaterThanOrEqual(10);
    expect(look.roomAbove).toBeGreaterThanOrEqual(5);
    expect(look.font).toBe(look.barFont);
    expect(look.ink).toBe(look.barInk);
  };

  for (const stage of [undefined, "night", "riso"]) {
    const on = stage ? `on the ${stage} stage` : "on the paper stage";

    test(`${on}, Save as video's buttons have room, an outline outside their words, and the bar's type and ink`, async () => {
      await load(deck(stage));
      await page.evaluate(() => {
        const p = (window as any).paperstage;
        p.media = { canShareTab: false };
        p.saveVideo();
      });
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      wellMade(await looks(".ps-video-close", ".ps-video"));

      await page.evaluate(() => {
        const p = (window as any).paperstage;
        p.video.close();
        p.media = {
          canShareTab: true,
          getDisplayMedia: () => {},
          MediaRecorder: class {},
        };
        p.saveVideo();
      });
      await page.keyboard.press("Tab");
      wellMade(await looks(".ps-video-close", ".ps-video"));
      await page.keyboard.press("Shift+Tab");
      wellMade(await looks(".ps-video-record", ".ps-video"));
    });

    test(`${on}, asking's buttons have room, an outline outside their words, and the bar's type and ink`, async () => {
      await load(deck(stage));
      await page.evaluate(() => {
        const p = (window as any).paperstage;
        p.canAsk = true;
        p.ask();
      });
      await page.focus(".ps-ask input");
      await page.keyboard.press("Tab");
      wellMade(await looks(".ps-ask button[type=submit]", ".ps-ask"));
      await page.keyboard.press("Tab");
      wellMade(await looks(".ps-ask button[type=button]", ".ps-ask"));
    });
  }
});

describe("embed", () => {
  const deck = (embed?: { frame: string; source?: string }): string =>
    renderPaperstage({
      title: "Own the brain",
      model: parsePaperstage("# Own the brain\n\nOpening.\n\n## Second\n\nTwo."),
      images: {},
      ...(embed && { embed }),
    });

  async function onSite(markup: string): Promise<void> {
    const context = await browser.newContext();
    page = await context.newPage();
    await page.route("https://paperstage.test/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><body>${route.request().url().includes("/embed/") ? "<p>The frame</p>" : markup}</body></html>`,
      }),
    );
    await page.goto("https://paperstage.test/paperstages/own-the-brain");
    await page.addScriptTag({ content: script });
    await page.evaluate(() => {
      (window as any).copied = [];
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: (text: string) => {
            (window as any).copied.push(text);
            return Promise.resolve();
          },
        },
      });
    });
  }

  const menu = async (): Promise<(string | null)[]> => {
    await page.click('.ps-controls summary[aria-label="More"]');
    return page.evaluate(() =>
      [...document.querySelectorAll(".ps-more-menu > *")].map(
        (item) => item.textContent,
      ),
    );
  };

  test("Embed sits next to Download where the page gives it", async () => {
    await onSite(
      deck({ frame: "/embed/own-the-brain", source: "/embed/own-the-brain.md" }),
    );
    const items = await menu();
    expect(items.indexOf("Embed")).toBe(items.indexOf("Download") + 1);
  });

  test("a page that gives no embed offers none", async () => {
    await onSite(deck());
    expect(await menu()).not.toContain("Embed");
  });

  test("the sheet gives a frame first, the script second, a preview and Copy", async () => {
    await onSite(
      deck({ frame: "/embed/own-the-brain", source: "/embed/own-the-brain.md" }),
    );
    await menu();
    await page.click(".ps-more-menu .ps-embed-open");
    const sheet = page.locator(".ps-embed");
    expect(await sheet.isVisible()).toBe(true);
    expect(await sheet.getAttribute("role")).toBe("dialog");
    const code = (): Promise<string> =>
      page.locator(".ps-embed-code").inputValue();
    const frame = await code();
    expect(frame).toContain(
      '<iframe src="https://paperstage.test/embed/own-the-brain"',
    );
    expect(frame).toContain('title="Own the brain"');
    // One way to allow full screen: `allow`, which a browser warns would
    // override `allowfullscreen` beside it.
    expect(frame).toContain('allow="fullscreen"');
    expect(frame).not.toContain("allowfullscreen");
    expect(
      await page.locator(".ps-embed-preview iframe").getAttribute("allowfullscreen"),
    ).toBeNull();
    // A frame plays on a page served over http(s), not from a file.
    expect(await page.locator(".ps-embed-about").textContent()).toMatch(/https?/i);
    expect(frame).toContain("aspect-ratio:16/9");
    expect(
      await page.locator(".ps-embed-preview iframe").getAttribute("src"),
    ).toBe("https://paperstage.test/embed/own-the-brain");
    expect(
      await page.evaluate(() => {
        const box = document
          .querySelector(".ps-embed-preview")!
          .getBoundingClientRect();
        return Math.round((box.width / box.height) * 100) / 100;
      }),
    ).toBe(1.78);

    await page.click(".ps-embed-copy");
    expect(await page.evaluate(() => (window as any).copied)).toEqual([frame]);
    expect(await page.locator(".ps-embed-copy").textContent()).toBe("Copied");

    await page.click('.ps-embed-choice:has-text("Script")');
    const tag = await code();
    expect(tag).toContain(
      '<div data-paperstage-src="https://paperstage.test/embed/own-the-brain.md"',
    );
    expect(tag).toMatch(
      /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/paperstage@[\d.]+\/lib\/embed\.js" defer><\/script>/,
    );

    await page.keyboard.press("Escape");
    expect(await sheet.count()).toBe(0);
  });

  test("without a markdown address the sheet gives the frame alone", async () => {
    await onSite(deck({ frame: "/embed/own-the-brain" }));
    await menu();
    await page.click(".ps-more-menu .ps-embed-open");
    expect(await page.locator(".ps-embed-choice").count()).toBe(0);
    expect(await page.locator(".ps-embed-code").inputValue()).toContain(
      "<iframe",
    );
  });
});

describe("a guest on another page", () => {
  async function asGuest(): Promise<void> {
    page = await browser.newPage();
    await page.setContent(
      `<!doctype html><html><body style="height:3000px"><p id="before" tabindex="0">The host's own words.</p><div id="host" style="width:640px;aspect-ratio:16/9"></div></body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.evaluate((markup) => {
      const host = document.getElementById("host")!;
      host.innerHTML = markup;
      (window as any).Paperstage.mount(host.firstElementChild, {
        within: host,
      });
    }, outline("First"));
  }

  test("plays inside its holder and leaves the page its scroll and address", async () => {
    await asGuest();
    const before = page.url();
    const box = await page.evaluate(() => {
      const stage = document.querySelector(".ps-stage")!.getBoundingClientRect();
      return { width: Math.round(stage.width), top: Math.round(stage.top) };
    });
    expect(box.width).toBe(640);
    expect(
      await page.evaluate(() => getComputedStyle(document.body).overflow),
    ).not.toBe("hidden");
    // A click on the stage gives it the keys.
    await page.click("#host .ps-stage", { position: { x: 500, y: 150 } });
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(1);
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(2);
    expect(page.url()).toBe(before);
  });

  test("keys pressed elsewhere on the page are the page's", async () => {
    await asGuest();
    await page.focus("#before");
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(0);
  });
});

describe("playing without a mouse or sight", () => {
  const focused = (): Promise<string> =>
    page.evaluate(() => (document.activeElement as HTMLElement).className);

  test("a bar button pressed with Enter keeps the focus as the bar redraws", async () => {
    await load(outline("First"));
    await page.focus(".ps-next");
    await page.keyboard.press("Enter");
    expect(await position()).toBe(1);
    expect(await focused()).toContain("ps-next");
    await page.focus(".ps-dot:nth-child(3)");
    await page.keyboard.press("Enter");
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll(".ps-dot")].indexOf(
          document.activeElement as Element,
        ),
      ),
    ).toBe(2);
  });

  test("the last step's Next, disabled, hands the focus to Back", async () => {
    await load(outline("First"));
    await page.evaluate(() => {
      const player = (window as any).paperstage;
      player.go(player.steps.length - 2);
    });
    await page.focus(".ps-next");
    await page.keyboard.press("Enter");
    expect(await focused()).toContain("ps-prev");
  });

  test("the screen showing is marked among the dots, and said aloud as it changes", async () => {
    await load(outline("First"));
    await page.keyboard.press("ArrowRight");
    expect(
      await page.$$eval(".ps-dot", (dots) =>
        dots.map((dot) => dot.getAttribute("aria-current")),
      ),
    ).toEqual([null, "step", null, null]);
    const said = await page.$eval(".ps-said", (el) => [
      el.getAttribute("aria-live"),
      el.textContent,
    ]);
    expect(said).toEqual(["polite", "First, 2 of 4"]);
  });

  test("each dot is a target of at least 24px, however small it is drawn", async () => {
    await load(outline("First"));
    const boxes = await page.$$eval(".ps-dot", (dots) =>
      dots.map((dot) => dot.getBoundingClientRect()),
    );
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }
  });

  test("on a touch screen every bar button is at least 44px high", async () => {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    page = await context.newPage();
    await page.setContent(
      `<!doctype html><html><body>${outline("First")}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    const small = await page.$$eval(
      ".ps-controls :is(button, summary)",
      (all) =>
        all
          .map((one) => one.getBoundingClientRect())
          .filter((box) => box.width > 0 && box.height < 44).length,
    );
    expect(small).toBe(0);
    await context.close();
  });

  test("asked for less motion, layers and flats change without moving", async () => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    page = await context.newPage();
    await page.setContent(
      `<!doctype html><html><head><style>.paperstage { --ps-flats: on; }</style></head><body>${outline("First")}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    const durations = await page.evaluate(() =>
      [".ps-part > .ps-body", ".ps-anchor", ".ps-flat"].map((selector) => {
        const one = document.querySelector(`.paperstage ${selector}`);
        return one ? getComputedStyle(one).transitionDuration : `none here: ${selector}`;
      }),
    );
    for (const duration of durations)
      expect(duration.split(", ").every((d) => d === "0s")).toBe(true);
    await context.close();
  });
});

describe("the bar's action and count", () => {
  const deck = (action?: { label: string; href: string }): string =>
    renderPaperstage({
      title: "Acted",
      model: parsePaperstage(
        "# Acted\n\nOpening.\n\n## Second\n\nTwo.\n\n## Third\n\nThree.",
      ),
      images: {},
      ...(action && { action }),
    });

  async function onPhone(markup: string): Promise<void> {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    page = await context.newPage();
    await page.setContent(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body>${markup}</body></html>`,
    );
    await page.addScriptTag({ content: script });
  }

  const action = (): Promise<[string | null, string | null, boolean] | null> =>
    page.evaluate(() => {
      const link = document.querySelector<HTMLAnchorElement>(
        ".ps-controls a.ps-action",
      );
      return link
        ? [link.textContent, link.getAttribute("href"), link.checkVisibility()]
        : null;
    });

  test("the page's action stands in the bar on every screen", async () => {
    await load(deck({ label: "Make one", href: "/write" }));
    expect(await action()).toEqual(["Make one", "/write", true]);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect(await action()).toEqual(["Make one", "/write", true]);
  });

  test("a page without an action has none in the bar", async () => {
    await load(deck());
    expect(await action()).toBeNull();
  });

  test("on a phone the action stays and a count stands for the dots", async () => {
    await onPhone(deck({ label: "Make one", href: "/write" }));
    expect(await action()).toEqual(["Make one", "/write", true]);
    const count = page.locator(".ps-controls .ps-count");
    expect(await count.isVisible()).toBe(true);
    expect(await count.textContent()).toBe("1/3");
    expect(await page.locator(".ps-controls .ps-dots").isVisible()).toBe(false);
    await page.locator(".ps-next").tap();
    expect(await count.textContent()).toBe("2/3");
  });

  test("on a wide screen the dots show and the count does not", async () => {
    await load(deck());
    expect(await page.locator(".ps-controls .ps-dots").isVisible()).toBe(true);
    expect(await page.locator(".ps-controls .ps-count").isVisible()).toBe(false);
  });

  test("a link to a screen's name on the page plays that screen", async () => {
    await load(deck());
    await page.evaluate(() => {
      location.hash = "third";
    });
    await page.waitForFunction(() => (window as any).paperstage.step.s === 2);
    expect(
      await page.evaluate(() => (window as any).paperstage.step.s),
    ).toBe(2);
  });
});

describe("Save as PDF with pictures from the site", () => {
  // A picture the site serves, slowly and never from a cache, so a copy
  // laid out for print has to fetch it again.
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC",
    "base64",
  );
  const deck = (): string =>
    renderPaperstage({
      title: "Pictures",
      model: parsePaperstage(
        [
          '# Pictures\n\n<!-- .actor: id="sky" src="sky" alt="Sky" place="top" size="full" depth="far" keep -->\n<!-- .actor: id="hill" src="hill" alt="Hill" place="bottom" size="full" depth="back" keep -->\n\nOpening.',
          "## Second\n\nTwo.",
          "### Behind\n\nThe detail.",
        ].join("\n\n"),
      ),
      images: {
        sky: "https://paperstage.test/sky.png",
        hill: "https://paperstage.test/hill.png",
      },
    });

  async function onSite(): Promise<void> {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    page = await context.newPage();
    await page.route("https://paperstage.test/*.png", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({
        contentType: "image/png",
        headers: { "cache-control": "no-store" },
        body: PNG,
      });
    });
    await page.route("https://paperstage.test/talk", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><body>${deck()}</body></html>`,
      }),
    );
    await page.goto("https://paperstage.test/talk");
    await page.addScriptTag({ content: script });
  }

  test("prints only once every picture on every page has loaded and decoded", async () => {
    await onSite();
    const atPrint = await page.evaluate(() => {
      const printed = new Promise<{ pages: number; waiting: number }>(
        (resolve) => {
          window.print = () => {
            window.dispatchEvent(new Event("beforeprint"));
            const pictures = [
              ...document.querySelectorAll<HTMLImageElement>(".ps-print img"),
            ];
            resolve({
              pages: document.querySelectorAll(".ps-print-page").length,
              waiting: pictures.filter((img) => !img.complete || !img.naturalWidth)
                .length,
            });
          };
        },
      );
      (
        [...document.querySelectorAll(".ps-controls button")].find(
          (b) => b.textContent === "Save as PDF",
        ) as HTMLButtonElement
      ).click();
      return printed;
    });
    expect(atPrint).toEqual({ pages: 3, waiting: 0 });
    // Chrome's own print then draws them: the PDF holds pictures.
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdf.toString("latin1")).toMatch(/\/Subtype\s*\/Image/);
  }, 30_000);
});

describe("a detail behind a screen", () => {
  const deck = (): string =>
    renderPaperstage({
      title: "Behind",
      model: parsePaperstage(
        [
          '# Behind\n\n<!-- .actor: id="sky" src="sky" alt="Sky" place="top" size="full" depth="far" keep -->\n\nOpening.',
          '## Turn it over\n\n<!-- .screen: heading="top" -->\n<!-- .actor: src="sky" alt="Night" place="top" size="full" depth="far" -->\n\n<!-- .place: top -->\n\nIt is dark.',
          "### Olbers' paradox\n\nThe puzzle has a name.",
        ].join("\n\n"),
      ),
      images: {
        sky: "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='9'%3E%3Crect width='16' height='9' fill='%23224'/%3E%3C/svg%3E",
      },
      stage: "theatre",
    });

  /** Whether the detail's heading is painted above everything else where it stands. */
  const detailOnTop = (scope: string) =>
    page.evaluate((scope) => {
      const root = document.querySelector(scope)!;
      root.scrollIntoView();
      const heading = root.querySelector(".ps-detail.is-open .ps-heading .ps-body")!;
      const box = heading.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      // Everything on stage takes the pointer for a moment, so the hit test
      // finds what is painted on top.
      const style = document.createElement("style");
      style.textContent = ".paperstage * { pointer-events: auto !important; }";
      document.head.append(style);
      const top = document.elementFromPoint(x, y);
      style.remove();
      return heading.contains(top);
    }, scope);

  test("stands in front of the screen it opens from", async () => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.setContent(`<!doctype html><html><body>${deck()}</body></html>`);
    await page.addScriptTag({ content: script });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(1500);
    expect(await detailOnTop(".ps-stage:not(.ps-print-page)")).toBe(true);
  });

  test("prints in front, with the screen's heading on the page", async () => {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.setContent(`<!doctype html><html><body>${deck()}</body></html>`);
    await page.addScriptTag({ content: script });
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({ media: "print" });
    const detailPage = ".ps-print-page:nth-child(3)";
    expect(await detailOnTop(detailPage)).toBe(true);
    const heading = await page.evaluate((selector) => {
      const pageBox = document.querySelector(selector)!.getBoundingClientRect();
      const box = document
        .querySelector(`${selector} .ps-screen:not(.ps-detail) .ps-heading.is-on .ps-body`)!
        .getBoundingClientRect();
      return { top: box.top - pageBox.top };
    }, detailPage);
    expect(heading.top).toBeGreaterThanOrEqual(0);
  });
});

describe("lists on stage", () => {
  test("keep their markers where the page's own styles take them away", async () => {
    page = await browser.newPage();
    await page.setContent(
      `<!doctype html><html><head><style>ol, ul, menu { list-style: none; margin: 0; padding: 0; }</style></head><body>${renderPaperstage(
        {
          title: "Lists",
          model: parsePaperstage(
            "# Lists\n\n- One\n- Two\n\n1. First\n2. Second",
          ),
          images: {},
        },
      )}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    const markers = await page.evaluate(() =>
      [...document.querySelectorAll(".ps-stage .ps-prose li")].map(
        (li) => getComputedStyle(li).listStyleType,
      ),
    );
    expect(markers).toEqual(["disc", "disc", "decimal", "decimal"]);
  });
});

describe("laying out as the stage changes size", () => {
  test("waits for the next frame, once, instead of laying out inside the observer", async () => {
    page = await browser.newPage();
    await page.setContent(
      `<!doctype html><html><body>${outline("First")}</body></html>`,
    );
    await page.evaluate(() => {
      const w = window as any;
      w.observed = [];
      const Native = window.ResizeObserver;
      w.ResizeObserver = class extends Native {
        constructor(callback: ResizeObserverCallback) {
          super(callback);
          w.observed.push(callback);
        }
      };
    });
    await page.addScriptTag({ content: script });
    const calls = await page.evaluate(async () => {
      const w = window as any;
      let laid = 0;
      const player = w.paperstage;
      const stackRows = player.stackRows.bind(player);
      player.stackRows = () => {
        laid += 1;
        stackRows();
      };
      for (const callback of w.observed) {
        callback([], null);
        callback([], null);
      }
      const during = laid;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      return { during, after: laid };
    });
    expect(calls).toEqual({ during: 0, after: 1 });
  });
});

describe("keyboard shortcuts", () => {
  test("? shows the keys, and Escape puts them away", async () => {
    await load(outline("First"));
    await page.keyboard.press("?");
    const sheet = page.locator(".ps-keys");
    expect(await sheet.isVisible()).toBe(true);
    expect(await sheet.getAttribute("role")).toBe("dialog");
    const text = (await sheet.textContent()) ?? "";
    for (const words of ["Present", "Presenter view", "Full screen", "Close the detail"])
      expect(text).toContain(words);
    await page.keyboard.press("Escape");
    expect(await sheet.count()).toBe(0);
    // The keys are the stage's again.
    await page.keyboard.press("ArrowRight");
    expect(await position()).toBe(1);
  });

  test("⋯ offers them too", async () => {
    await load(outline("First"));
    await page.click('.ps-controls summary[aria-label="More"]');
    await page.click('.ps-more-menu button:has-text("Keyboard shortcuts")');
    expect(await page.locator(".ps-keys").isVisible()).toBe(true);
    await page.click(".ps-keys .ps-keys-close");
    expect(await page.locator(".ps-keys").count()).toBe(0);
  });
});

describe("the mouse wheel", () => {
  const wheel = async (deltaY: number, times = 1, gap = 16): Promise<void> => {
    for (let i = 0; i < times; i++) {
      await page.mouse.wheel(0, deltaY);
      await page.waitForTimeout(gap);
    }
  };

  test("presenting, a deliberate turn of the wheel moves one step, however long it coasts", async () => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(
      `<!doctype html><html><body>${outline("First")}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.evaluate(() => (window as any).paperstage.setMode("present"));
    await page.mouse.move(640, 300);
    // A small nudge moves nothing.
    await wheel(4);
    expect(await position()).toBe(0);
    // A flick and its trackpad coast: one step.
    await wheel(60, 25);
    expect(await position()).toBe(1);
    await page.waitForTimeout(400);
    await wheel(120);
    expect(await position()).toBe(2);
    await page.waitForTimeout(400);
    await wheel(-120);
    expect(await position()).toBe(1);
  });

  test("reading, the wheel moves nothing and says how to", async () => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(
      `<!doctype html><html><body>${outline("First")}</body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.mouse.move(640, 300);
    await wheel(120, 3);
    expect(await position()).toBe(0);
    const status = page.locator(".ps-status");
    expect(await status.isVisible()).toBe(true);
    expect(await status.textContent()).toMatch(/→|Space/);
  });

  test("a guest leaves the page its scroll", async () => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(
      `<!doctype html><html><body style="height:3000px"><div id="host" style="width:640px;aspect-ratio:16/9"></div></body></html>`,
    );
    await page.addScriptTag({ content: script });
    await page.evaluate((markup) => {
      const host = document.getElementById("host")!;
      host.innerHTML = markup;
      const player = (window as any).Paperstage.mount(host.firstElementChild, {
        within: host,
      });
      player.setMode("present");
    }, outline("First"));
    await page.mouse.move(300, 150);
    await wheel(200);
    await page.waitForTimeout(200);
    expect(await position()).toBe(0);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  });
});
