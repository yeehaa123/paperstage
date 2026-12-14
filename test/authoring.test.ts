import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright-core";
import {
  parsePaperstage,
  renderPaperstage,
  paperstageScript,
} from "../src/index";

const captions = `## The bench
<!-- .screen: heading="top" -->
<!-- .place: top -->
The same heading.
<!-- .place: top -->
A sapling.
<!-- .place: replace -->
<!-- .actor: src="tree" beat="1" -->
A longer caption that wraps to several lines on a phone.
<!-- .place: replace beat="3" -->
Shade.
<!-- .place: top -->
A fixed last line.`;

const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="gold"/></svg>')}`;
const markup = (source: string) =>
  renderPaperstage({
    title: "Test",
    model: parsePaperstage(source),
    images: {
      tree: picture,
      ground: picture,
      grown: picture.replace("gold", "green"),
    },
  });

describe("replacing words", () => {
  test("a chain shares a row; implicit beats follow the previous caption", () => {
    const model = parsePaperstage(captions);
    expect(model.warnings).toEqual([]);
    const face = model.screens[0]!.faces[0]!;
    expect(face.beats).toBe(3);
    expect(
      face.parts
        .filter((p) => p.kind === "block")
        .map((p) => [p.place, p.beat, p.leave, p.replace]),
    ).toEqual([
      ["top", 0, undefined, undefined],
      ["top", 0, undefined, undefined],
      ["top", 0, 1, undefined],
      ["top", 1, 3, true],
      ["top", 3, undefined, true],
      ["top", 0, undefined, undefined],
    ]);
    expect(markup(captions).match(/class="ps-replacements"/g)).toHaveLength(1);
  });
  test("other places, empty directives and an explicit earlier leave are independent", () => {
    const model = parsePaperstage(`## A
<!-- .place: left leave="1" -->
One
<!-- .place: right -->
Two
<!-- .place: replace -->
<!-- .place: left replace beat="3" -->
Three`);
    expect(model.warnings).toEqual([]);
    const parts = model.screens[0]!.faces[0]!.parts;
    expect(parts[1]?.leave).toBe(1);
    expect(parts[2]?.leave).toBeUndefined();
    expect(parts[3]).toMatchObject({ place: "left", beat: 3, replace: true });
  });
  test("a heading, the other face, simultaneous words and details cannot be replaced", () => {
    const model = parsePaperstage(`## A
<!-- .screen: role="counter" -->
<!-- .place: replace -->
One
<!-- .place: replace beat="0" -->
Two
<!-- .back -->
<!-- .place: replace -->
Three
### More
Four
<!-- .place: replace -->
Five`);
    expect(model.warnings).toHaveLength(4);
    expect(model.warnings.every((w) => w.includes("replace"))).toBe(true);
    expect(
      model.screens[0]!.faces.flatMap((f) => f.parts).every(
        (p) => p.leave === undefined,
      ),
    ).toBe(true);
    expect(renderPaperstage({ title: "A", model })).not.toContain(
      'class="ps-replacements"',
    );
  });
});

describe("pinned pictures", () => {
  test("checked numbers survive JSON and cannot supply arbitrary CSS", () => {
    const source = `## One
<!-- .actor: src="tree" at="79.5% 0%" pivot="60% 100%" width="15.5%" -->`;
    const model = parsePaperstage(source);
    expect(model.warnings).toEqual([]);
    expect(model.screens[0]!.faces[0]!.parts[1]).toMatchObject({
      at: [79.5, 0],
      pivot: [60, 100],
      width: 15.5,
    });
    const roundtrip = JSON.parse(JSON.stringify(model));
    expect(renderPaperstage({ title: "A", model: roundtrip })).toContain(
      "transform:translate(-60%,-100%)",
    );
    roundtrip.screens[0].faces[0].parts[1].at = ["0;display:none", 0];
    expect(renderPaperstage({ title: "A", model: roundtrip })).toContain(
      "could not be shown",
    );
  });
  test("fit belongs to the root, where a group is pinned to the stage", () => {
    const model = parsePaperstage(`## A
<!-- .actor: src="ground" fit -->
<!-- .actor: src="ground" id="parent" at="50% 100%" fit -->
<!-- .actor: src="tree" on="parent" at="75% 60%" fit -->`);
    expect(model.warnings).toHaveLength(2);
    expect(
      renderPaperstage({ title: "A", model }).match(/data-fit=""/g),
    ).toHaveLength(1);
  });
  test("bad points and widths warn and fall back to place and size", () => {
    const model = parsePaperstage(`## One
<!-- .actor: src="tree" at="50%" pivot="12% 105%" width="0%" left size="s" -->
<!-- .actor: src="tree" at="0% 5%;color:red" width="120%" -->`);
    expect(model.warnings).toHaveLength(5);
    const html = renderPaperstage({ title: "A", model });
    expect(html).toContain('data-place="left" data-size="s"');
    expect(html).not.toContain("data-at=");
    expect(html).not.toContain("data-pivot=");
  });
});

describe("changing a cutout", () => {
  test("adds beats, not layers, and leaves word timing independent", () => {
    const source = `## A
<!-- .actor: id="oak" src="tree" keep -->
<!-- .place: left -->
Before
<!-- .change: oak beat="3" at="72.5% 80%" width="50%" src="grown" alt="Leaves & branches" -->
<!-- .place: replace -->
After
## Later
<!-- .change: oak at="30% 50%" -->`;
    const model = parsePaperstage(source);
    expect(model.warnings).toEqual([]);
    const face = model.screens[0]!.faces[0]!;
    expect(face.parts.map((p) => p.kind)).toEqual([
      "block",
      "actor",
      "block",
      "block",
    ]);
    expect(face.parts.at(-1)).toMatchObject({ beat: 1, replace: true });
    expect(face.beats).toBe(3);
    expect(face.changes).toEqual([
      {
        name: "oak",
        beat: 3,
        at: [72.5, 80],
        width: 50,
        src: "grown",
        alt: "Leaves & branches",
      },
    ]);
    expect(model.screens[1]!.faces[0]!.changes).toEqual([
      { name: "oak", beat: 0, at: [30, 50] },
    ]);
    expect(markup(source)).toContain('data-alt="Leaves &amp; branches"');
    expect(markup(source)).toContain("green");
  });
  test("bad cues warn without creating empty steps; code stays literal", () => {
    const model = parsePaperstage(`## A
<!-- .actor: id="oak" src="tree" -->
<!-- .change: oak beat="3" at="oops" width="0%" -->
<!-- .change: unknown beat="4" src="grown" -->
<!-- .change: beat="2" src="grown" -->
<!-- .place: id="text" -->
Example: \`<!-- .change: oak beat="9" src="grown" -->\`
<!-- .change: text beat="7" at="50% 50%" -->
### Aside
<!-- .change: oak width="70%" -->`);
    const face = model.screens[0]!.faces[0]!;
    expect(face.beats).toBe(0);
    expect(face.changes ?? []).toHaveLength(0);
    expect(face.parts.at(-1)).toMatchObject({
      markdown: expect.stringContaining('.change: oak beat="9"'),
    });
    expect(model.warnings.join(" ")).toMatch(/unknown.*text/);
    expect(model.warnings.join(" ")).toContain("detail");
  });
  test("changes cannot extend a cutout's lifetime or become another entrance", () => {
    const model = parsePaperstage(`## First
<!-- .actor: id="first" src="tree" -->
<!-- .actor: id="next" src="tree" beat="1" keep -->
<!-- .change: next width="25%" -->
<!-- .change: first beat="6" width="45%" enter="grow" -->
## Second
<!-- .change: first beat="4" width="30%" -->
<!-- .change: next beat="1" width="42%" -->
<!-- .remove: next beat="2" -->
<!-- .change: next beat="3" width="60%" -->
## Third
<!-- .change: next beat="5" src="grown" -->`);
    expect(model.screens.map((s) => s.faces[0]!.beats)).toEqual([1, 2, 0]);
    expect(model.warnings).toHaveLength(5);
    expect(model.screens[1]!.faces[0]!.changes).toEqual([
      { name: "next", beat: 1, width: 42 },
    ]);
  });
  test("JSON and image URLs receive the same checks as an actor", () => {
    const source = `## One
<!-- .actor: id="tree" src="tree" -->
<!-- .change: tree beat="1" src="javascript:alert(1)" alt='" onerror="bad' -->`;
    const html = markup(source);
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain(' onerror="bad');
    const model = JSON.parse(JSON.stringify(parsePaperstage(source)));
    model.screens[0].faces[0].changes[0].width = "0;display:none";
    expect(renderPaperstage({ title: "Test", model })).toContain(
      "could not be shown",
    );
  });
});

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ??
      Bun.which("google-chrome-stable") ??
      Bun.which("google-chrome") ??
      Bun.which("chromium") ??
      "google-chrome",
  });
}, 30000);
afterAll(async () => {
  await browser?.close();
});
async function play(source: string) {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1100, height: 720 },
  });
  await page.setContent(
    `<!doctype html><html><body>${markup(source)}</body></html>`,
  );
  await page.addScriptTag({ content: paperstageScript });
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  return page;
}

test("replacement reserves the tallest caption, in both directions and in print", async () => {
  const p = await play(captions);
  try {
    for (const [width, height] of [
      [1100, 720],
      [320, 568],
    ] as const) {
      await p.setViewportSize({ width, height });
      const states = await p.evaluate(() =>
        [0, 1, 2, 3, 1, 0].map((i) => {
          (window as any).paperstage.go(i, { animate: false });
          const visible = document.querySelectorAll(
            ".ps-replacements > .is-on",
          );
          return {
            count: visible.length,
            line: visible[0]?.textContent,
            top: visible[0]?.getBoundingClientRect().top,
            last: document
              .querySelector(".ps-anchor > :last-child")!
              .getBoundingClientRect().top,
          };
        }),
      );
      expect(
        states.every(
          (s) =>
            s.count === 1 &&
            s.top === states[0]!.top &&
            s.last === states[0]!.last,
        ),
      ).toBe(true);
      expect(states.map((s) => s.line?.trim().split(" ").at(-1))).toEqual([
        "sapling.",
        "phone.",
        "phone.",
        "Shade.",
        "phone.",
        "sapling.",
      ]);
    }
    const printed = await p.evaluate(() => {
      const player = (window as any).paperstage;
      return player
        .copyPages(true)[0]
        .querySelector(".ps-replacements .is-on")
        .textContent.trim();
    });
    expect(printed).toBe("Shade.");
  } finally {
    await p.close();
  }
});

test("a kept support holds a later cutout by its pivot through resize, camera moves, removal and return", async () => {
  const p = await play(`## Ground
<!-- .screen: heading="hidden" view="level" -->
<!-- .actor: id="base" src="ground" at="50% 80%" pivot="bottom" width="74%" keep -->
## Grow
<!-- .screen: view="up" -->
<!-- .actor: id="cut" src="tree" on="base" at="75% 80%" pivot="60% 95%" width="24%" enter="grow" keep -->
<!-- .thread: from="cut" to="base" keep -->
## Gone
<!-- .remove: base -->`);
  try {
    const check = async () => {
      await p.waitForFunction(() => {
        const world = document.querySelector<HTMLElement>(".ps-world")!;
        return (
          parseFloat(world.style.getPropertyValue("--ps-stage-h")) ===
          document.querySelector(".ps-stage")!.clientHeight
        );
      });
      const offsets = await p.evaluate(() => {
        const rect = (s: string) =>
          document.querySelector(s)!.getBoundingClientRect();
        const base = rect('[data-name="base"]'),
          tree = rect('[data-name="cut"]'),
          stage = rect(".ps-stage");
        return [
          base.left + base.width / 2 - stage.width / 2,
          base.bottom -
            stage.height * 0.8 -
            (window as any).paperstage.viewTarget,
          tree.width - base.width * 0.24,
          tree.left + tree.width * 0.6 - base.left - base.width * 0.75,
          tree.top + tree.height * 0.95 - base.top - base.height * 0.8,
        ];
      });
      expect(offsets.every((x) => Math.abs(x) < 1)).toBe(true);
      expect(
        await p.locator(".ps-thread.is-on .ps-main").getAttribute("d"),
      ).toMatch(/^M/);
    };
    await p.keyboard.press("ArrowRight");
    await check();
    await p.setViewportSize({ width: 360, height: 760 });
    await check();
    await p.keyboard.press("ArrowRight");
    expect(await p.locator(".ps-actor.is-on,.ps-thread.is-on").count()).toBe(0);
    await p.keyboard.press("ArrowLeft");
    await check();
  } finally {
    await p.close();
  }
});

test("fit reserves room for a later, nested drawing without shifting the pin", async () => {
  const p = await play(`## A garden
<!-- .screen: heading="top" -->
<!-- .place: top -->
A seed
<!-- .place: replace -->
A much taller plant, topped with a flower
<!-- .actor: src="ground" id="base" at="50% 96%" pivot="bottom" width="93%" fit -->
<!-- .actor: src="tree" id="stem" on="base" at="50% 5%" pivot="bottom" width="80%" beat="1" -->
<!-- .actor: src="tree" id="flower" on="stem" at="50% 10%" pivot="50% 100%" width="50%" beat="1" -->`);
  try {
    const positions = await p.evaluate(() =>
      [0, 1, 0, 1].map((i) => {
        (window as any).paperstage.go(i, { animate: false });
        const rect = (s: string) =>
          document.querySelector(s)!.getBoundingClientRect();
        const base = rect('[data-name="base"]');
        return {
          width: base.width,
          delta: base.bottom - rect(".ps-stage").height * 0.96,
          gap: i
            ? rect('[data-name="flower"]').top - rect(".ps-anchor").bottom
            : null,
        };
      }),
    );
    for (const state of positions) {
      expect(state.width).toBe(positions[0]!.width);
      expect(state.width).toBeGreaterThan(200);
      expect(state.width).toBeLessThan(1100 * 0.93);
      expect(Math.abs(state.delta)).toBeLessThan(1);
      if (state.gap !== null) expect(Math.abs(state.gap - 12)).toBeLessThan(1);
    }
    await p.setViewportSize({ width: 320, height: 768 });
    await p.waitForFunction(
      () =>
        document.querySelector("[data-fit]")!.getBoundingClientRect().width <
        320,
    );
    const width = await p
      .locator("[data-fit]")
      .evaluate((node) => node.getBoundingClientRect().width);
    expect(Math.abs(width - 320 * 0.93)).toBeLessThan(1);
  } finally {
    await p.close();
  }
});

test("one actor keeps its attachments through accumulated changes, a turn, print, and reverse jumps", async () => {
  const p = await play(`## Plant
<!-- .actor: id="tree" src="tree" alt="Young" at="30% 80%" width="20%" pivot="bottom" keep -->
<!-- .actor: id="bird" src="ground" on="tree" at="70% 30%" width="25%" -->
<!-- .change: tree beat="2" width="48%" src="grown" alt="Older" -->
<!-- .change: tree beat="1" at="60% 75%" -->
<!-- .change: tree beat="2" width="45%" -->
## Turn
<!-- .screen: role="counter" -->
<!-- .change: tree width="55%" -->
<!-- .back -->
<!-- .change: tree at="45% 80%" -->
### How long?
Some time.
## Stop
<!-- .remove: tree -->
## New
<!-- .actor: id="tree" src="ground" alt="New" width="13%" -->
<!-- .change: tree beat="1" width="14%" -->`);
  try {
    const result = await p.evaluate(() => {
      const player = (window as any).paperstage;
      const original = document.querySelector('[data-name="tree"]');
      const state = (stage: Element) => {
        const actor = stage.querySelector<HTMLElement>(
          '[data-name="tree"].is-on',
        );
        if (!actor) return null;
        const pics = actor.querySelectorAll<HTMLImageElement>(
          ":scope > .ps-body > img:not([hidden])",
        );
        if (pics.length !== 1) throw Error("Expected exactly one drawing");
        return [
          actor.dataset.at ?? "-",
          actor.style.width,
          pics[0]!.alt,
          pics[0]!.src.includes("green"),
        ];
      };
      const order = [0, 4, 2, 1, 3, 5, 7, 6, 0, 4];
      const poses = order.map((k) => {
        player.go(k, { animate: false });
        if (
          k < 5 &&
          original !== document.querySelector('[data-name="tree"].is-on')
        )
          throw Error("New wrapper");
        if (k < 5 !== !!original?.querySelector('[data-name="bird"].is-on'))
          throw Error("Lost bird");
        return state(player.stage);
      });
      player.openDetail(0);
      const pages = player.copyPages(true).map(state);
      return {
        poses,
        pages,
        restored: state(player.stage),
        step: player.position,
        detail: player.detail,
      };
    });
    const start = ["30% 80%", "20%", "Young", false],
      moved = ["60% 75%", "20%", "Young", false],
      grown = ["60% 75%", "45%", "Older", true],
      front = ["60% 75%", "55%", "Older", true],
      back = ["45% 80%", "55%", "Older", true],
      replacement = ["-", "14%", "New", false];
    expect(result.poses).toEqual([
      start,
      back,
      grown,
      moved,
      front,
      null,
      replacement,
      ["-", "13%", "New", false],
      start,
      back,
    ]);
    expect(result.pages).toEqual([grown, front, back, back, null, replacement]);
    expect(result.restored).toEqual(back);
    expect(result.step).toBe(4);
    expect(result.detail).toBe(0);
  } finally {
    await p.close();
  }
});

test("a change from a named position reverses, and threads follow the new position", async () => {
  const p = await play(`## Move
<!-- .actor: id="one" src="tree" bottom-left size="s" -->
<!-- .actor: id="two" src="ground" at="75% 50%" -->
<!-- .thread: from="one" to="two" -->
<!-- .change: one at="45% 35%" width="32%" beat="1" -->`);
  try {
    const states = await p.evaluate(() =>
      [0, 1, 0, 1].map((k) => {
        const player = (window as any).paperstage;
        player.go(k, { animate: false });
        const node = document.querySelector('[data-name="one"]')!;
        const box = node.getBoundingClientRect();
        return {
          x: box.x,
          y: box.y,
          w: box.width,
          path: document.querySelector(".ps-main")!.getAttribute("d"),
        };
      }),
    );
    expect(states[0]).toEqual(states[2]!);
    expect(states[1]).toEqual(states[3]!);
    expect(states[1]!.path).not.toBe(states[0]!.path);
    expect(
      Math.abs(states[1]!.x + states[1]!.w / 2 - 1100 * 0.45),
    ).toBeLessThan(1);
  } finally {
    await p.close();
  }
});

test("a recalled actor uses its original screen’s closing picture, not a later edit", async () => {
  const p = await play(`## Then
<!-- .actor: id="tree" src="tree" width="20%" keep -->
<!-- .change: tree width="32%" beat="1" -->
## Now
<!-- .change: tree width="54%" -->
<!-- .recall: then -->
## After`);
  try {
    const widths = await p.evaluate(() =>
      [0, 2, 3, 4, 3, 1].map((k) => {
        (window as any).paperstage.go(k, { animate: false });
        return document.querySelector<HTMLElement>('[data-name="tree"].is-on')
          ?.style.width;
      }),
    );
    expect(widths).toEqual(["20%", "54%", "32%", "54%", "32%", "32%"]);
  } finally {
    await p.close();
  }
});

test("counter backs remain visible after a fade, including rapid reversals", async () => {
  const p = await play(`## Before
One
## Both
<!-- .screen: role="counter" -->
Front
<!-- .back -->
<!-- .actor: src="tree" at="50% 50%" enter="fade" -->`);
  try {
    for (const step of [2, 1, 0, 2, 1, 2]) {
      await p.evaluate(
        (step) => (window as any).paperstage.go(step, { animate: false }),
        step,
      );
      if (step === 2)
        expect(
          await p
            .locator(".ps-actor .ps-body")
            .evaluate((i) => getComputedStyle(i).opacity),
        ).toBe("1");
    }
  } finally {
    await p.close();
  }
});
