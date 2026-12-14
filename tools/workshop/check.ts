// Run after `bun run build` against the workshop URL or the local preview.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import { unzipSync, strFromU8 } from "fflate";
import { readPaperstage, parsePaperstage } from "../../src/index";

const layouts = [
  [1440, 1000],
  [390, 844],
  [320, 568],
  [844, 390],
  [568, 320],
  [1440, 810],
  [768, 1024],
  [960, 960],
  [1920, 870],
  [390, 844, "dark"],
] as const;
const executablePath =
  process.env.CHROME_PATH ??
  Bun.which("google-chrome-stable") ??
  Bun.which("google-chrome") ??
  Bun.which("chromium");
assert(executablePath);
const browser = await chromium.launch({ executablePath });

async function ready(page: Page) {
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((img) => img.decode()));
    await document.fonts.ready;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
}
async function walk(page: Page, edited = false) {
  await ready(page);
  await page.evaluate((edited) => {
    const player = (
      window as unknown as {
        paperstage: { go(step: number, options: { animate: boolean }): void };
      }
    ).paperstage;
    const rect = (s: string) =>
      document.querySelector(s)!.getBoundingClientRect();
    const frame = rect(".ps-stage");
    const baseline = new Map<string, number>();
    function fixed(key: string, value: number) {
      if (!baseline.has(key)) baseline.set(key, value);
      if (Math.abs(value - baseline.get(key)!) > 1) throw Error(`${key} moved`);
    }
    const tree = document.querySelector('[data-name="tree"]');
    for (const step of [0, 1, 2, 3, 4, 3, 2, 1, 0, 4, 1, 2]) {
      player.go(step, { animate: false });
      const visible = document.querySelectorAll(".ps-replacements > .is-on");
      if (visible.length !== 1)
        throw Error(`Beat ${step}: ${visible.length} captions`);
      const line = visible[0]!.getBoundingClientRect();
      const anchor = rect(".ps-anchor");
      fixed("heading", rect(".ps-heading").top);
      fixed("caption", line.top);
      fixed("reading area", anchor.bottom);
      if (
        anchor.top < frame.top - 1 ||
        anchor.bottom > frame.bottom + 1 ||
        line.left < frame.left - 1 ||
        line.right > frame.right + 1
      )
        throw Error(`Caption outside stage: ${step}`);
      for (const node of document.querySelectorAll<HTMLElement>(
        ".ps-actor.is-on[data-at]",
      )) {
        const r = node.getBoundingClientRect();
        const id = node.dataset.name!;
        const style = getComputedStyle(node.firstElementChild!);
        if (
          !r.width ||
          style.visibility !== "visible" ||
          Number(style.opacity) === 0
        )
          throw Error(`Hidden ${id} at ${step}`);
        if (node.closest("[data-fit]") && r.top < anchor.bottom - 1)
          throw Error(`${id} covers words at ${step}`);
        if (id === "tree") {
          const image = node.querySelectorAll<HTMLImageElement>(
            ":scope > .ps-body > img:not([hidden])",
          );
          const src = step === 2 ? "shade-tree.svg" : "sapling.svg";
          if (
            node !== tree ||
            image.length !== 1 ||
            !image[0]!.src.endsWith(src)
          )
            throw Error(`Lost tree at ${step}`);
        }
        if (
          id === "light" &&
          node.dataset.at !== `50% ${step === 4 ? 75 : 14}%`
        )
          throw Error("Starlight missed its mark");
        const phase =
          (edited && step >= 2 ? "edited" : "") +
          (id === "tree" && step === 2
            ? "grown"
            : id === "light" && step === 4
              ? "fallen"
              : "");
        fixed(id + phase + " x", r.x);
        fixed(id + phase + " y", r.y);
        fixed(id + phase + " width", r.width);
        const parent = node.parentElement!.closest(".ps-actor");
        if (!parent) continue;
        const box = parent.getBoundingClientRect();
        const [x, y] = node.dataset.at!.split(" ").map(parseFloat);
        const [px, py] = (
          node.dataset.pivot === "bottom"
            ? "50% 100%"
            : node.dataset.pivot === "center"
              ? "50% 50%"
              : node.dataset.pivot!
        )
          .split(" ")
          .map(parseFloat);
        const delta = [
          r.x + (r.width * px!) / 100 - box.x - (box.width * x!) / 100,
          r.y + (r.height * py!) / 100 - box.y - (box.height * y!) / 100,
        ];
        if (delta.some((v) => !Number.isFinite(v) || Math.abs(v) > 1))
          throw Error(`Pin missed on ${id}: ${delta}`);
      }
    }
  }, edited);
}
// No workshop HTML or styles: play the saved file in the built live editor,
// with the browser able to request only pictures found in the download.
async function reopen(
  page: Page,
  zip: Record<string, Uint8Array>,
  text: string,
) {
  const copy = await page.context().newPage();
  try {
    await copy.route("**/*", (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (!name)
        return route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><main></main>",
        });
      const bytes = zip[name];
      return bytes
        ? route.fulfill({
            body: Buffer.from(bytes),
            contentType: Bun.file(name).type,
          })
        : route.abort();
    });
    await copy.goto("http://copy.test/");
    for (const file of ["paperstage", "live"])
      await copy.addScriptTag({
        path: `${import.meta.dir}/../../lib/${file}.js`,
      });
    const file = strFromU8(zip["scene.md"]!);
    await copy.evaluate((file) => {
      const api = window as unknown as {
        PaperstageLive: { render(el: Element, src: string): void };
        paperstage: { go(index: number, options: { animate: boolean }): void };
      };
      api.PaperstageLive.render(document.querySelector("main")!, file);
      api.paperstage.go(2, { animate: false });
    }, file);
    await ready(copy);
    const visible = copy.locator(".ps-replacements > .is-on .ps-prose");
    assert.equal((await visible.innerText()).trim(), text);
    assert.equal(
      await copy
        .locator('.ps-actor.is-on[data-at^="43%"] .ps-actor.is-on')
        .count(),
      1,
    );
    await walk(copy, true);
  } finally {
    await copy.close();
  }
}

async function box(page: Page, selector: string) {
  const rect = await page.locator(selector).boundingBox();
  assert(rect, selector);
  return rect;
}

// Use browser input, not dispatched DOM events: touch-action, pointer capture
// and the player's own swipe handling all need to participate in this check.
async function drag(
  page: Page,
  touch: boolean,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  if (touch) {
    const session = await page.context().newCDPSession(page);
    try {
      for (let i = 0; i <= 5; i++) {
        await session.send("Input.dispatchTouchEvent", {
          type: i === 0 ? "touchStart" : i === 5 ? "touchEnd" : "touchMove",
          touchPoints:
            i === 5 ? [] : [{ x: x + (dx * i) / 4, y: y + (dy * i) / 4 }],
        });
      }
    } finally {
      await session.detach();
    }
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  }
  await ready(page);
}
async function manipulate(page: Page, gate: boolean, touch: boolean) {
  await page.evaluate(() =>
    document.getElementById("board")!.scrollIntoView({ block: "center" }),
  );
  const parent = gate ? "gate" : "sight";
  const child = gate ? "tree" : "stars";
  const actor = `[data-name="${child}"]`;
  const support = await box(page, `[data-name="${parent}"]`);
  const initial = await box(page, actor);
  const x = initial.x + initial.width * (gate ? 0.6 : 0.5);
  const y = initial.y + initial.height * (gate ? 0.55 : 45 / 570);
  if (!gate) {
    // The eye is behind an equally large but mostly transparent star layer.
    await page.mouse.click(x, initial.y + (initial.height * 490) / 570);
    assert.equal(await page.inputValue("#piece"), "sight");
    await page.keyboard.press("Escape");
  }
  await drag(page, touch, x, y, -support.width * 0.08, 0);
  assert.equal(await page.inputValue("#piece"), child);
  assert.equal(await page.inputValue("#x"), gate ? "71.5" : "42");
  assert.equal(
    await page.locator("#beats button").nth(2).getAttribute("aria-current"),
    "step",
  );
  const moved = await box(page, actor);
  assert(Math.abs(moved.x - initial.x + support.width * 0.08) < 1);
  const handle = await box(page, "#resize");
  const pin = await box(page, "#pivot");
  const hx = handle.x + handle.width / 2,
    hy = handle.y + handle.height / 2;
  await drag(
    page,
    touch,
    hx,
    hy,
    (pin.x + pin.width / 2 - hx) * 0.25,
    (pin.y + pin.height / 2 - hy) * 0.25,
  );
  const resized = await box(page, actor);
  // fit may give the gate more room when the tree is smaller. The pin is
  // fixed in its support's coordinates, not relative to the browser.
  const fitted = await box(page, `[data-name="${parent}"]`);
  assert(
    Math.abs(resized.width / fitted.width - (gate ? 0.59 : 1) * 0.75) < 0.003,
  );
  const fixed = await box(page, "#pivot");
  assert(
    Math.abs(
      fixed.x +
        fixed.width / 2 -
        fitted.x -
        fitted.width * (gate ? 0.715 : 0.42),
    ) < 1,
  );
  assert(
    Math.abs(
      fixed.y +
        fixed.height / 2 -
        fitted.y -
        fitted.height * (gate ? 0.94 : 0.5),
    ) < 1,
  );
  // Cancelling a live preview restores both rulers and the last saved pose.
  const label = await box(page, "#grip");
  await page.mouse.move(label.x + 10, label.y + 12);
  await page.mouse.down();
  await page.mouse.move(label.x + 38, label.y + 12);
  assert.notEqual(await page.inputValue("#x"), gate ? "71.5" : "42");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.deepEqual(await box(page, actor), resized);
  await page.click("#source");
  const source = await page.innerText("#text");
  const parsed = parsePaperstage(readPaperstage(source).body);
  assert.deepEqual(parsed.warnings, []);
  const face = parsed.screens[0]!.faces[0]!;
  if (gate) {
    const changes = face.changes!.filter(
      (c) => c.name === child && c.beat === 2,
    );
    assert.equal(changes.length, 1);
    assert.equal(changes[0]!.src, "./art/shade-tree.svg");
    assert.deepEqual(changes[0]!.at, [71.5, 94]);
    assert(Math.abs(changes[0]!.width! - 44.25) < 0.2);
  } else {
    assert(!face.changes?.some((c) => c.name === child));
    const stars = face.parts.find((p) => p.kind === "actor" && p.id === child);
    assert(stars?.kind === "actor");
    assert.deepEqual(stars.at, [42, 50]);
    assert.equal(stars.width, 75);
  }
  await page.keyboard.press("Escape");
  await page.click("#previous");
  assert(await page.locator("#guides").isHidden());
  if (gate)
    assert.equal(
      await page.locator(actor).getAttribute("data-at"),
      "79.5% 94%",
    );
  await page.click("#next");
  assert.equal(
    await page.locator(actor).getAttribute("data-at"),
    gate ? "71.5% 94%" : "42% 50%",
  );
  await page.selectOption("#piece", child);
  await page.click("#undo");
  assert.equal(await page.inputValue("#w"), gate ? "59" : "100");
  await page.click("#reset");
  await ready(page);
}

async function edit(page: Page, touch: boolean) {
  const text = "Only here: A & B. <!-- .back -->";
  await page.fill("#caption", text);
  const visible = page.locator(".ps-replacements .is-on .ps-prose");
  assert.equal((await visible.innerText()).trim(), text);
  await page.uncheck("#replace");
  assert.equal(
    await page.locator(".ps-block.is-on:not(.ps-heading)").count(),
    2,
  );
  await page.check("#replace");
  assert.equal(await visible.count(), 1);
  if (touch) await page.tap("#previous");
  else await page.click("#previous");
  await page.click("#next");
  assert.equal(await page.inputValue("#caption"), text);
  const child = page.locator(".ps-actor.is-on .ps-actor.is-on").first();
  await ready(page);
  const before = await child.boundingBox();
  const support = await page.inputValue("#piece");
  const initial = await page.inputValue("#x");
  await page.fill("#x", "39");
  await page.click("#undo");
  assert.equal(await page.inputValue("#x"), initial);
  await page.evaluate(() =>
    document.getElementById("board")!.scrollIntoView({ block: "center" }),
  );
  const grip = await box(page, "#grip");
  const stage = await box(page, ".ps-stage");
  await drag(page, touch, grip.x + 12, grip.y + 13, -0.07 * stage.width, 0);
  assert.equal(await page.inputValue("#x"), "43");
  await page.fill("#w", "47");
  await ready(page);
  const after = await child.boundingBox();
  assert(before && after && Math.abs(before.x - after.x) > 1);
  await page.click("#previous");
  assert.equal(await page.inputValue("#x"), initial);
  await page.click("#next");
  assert.equal(await page.inputValue("#x"), "43");
  await page.click("#source");
  const markdown = await page.innerText("#text");
  assert(
    markdown.includes(`.change: ${support} beat="2" at="43%`) &&
      markdown.includes('width="47%"') &&
      markdown.includes(".place: replace"),
  );
  const download = page.waitForEvent("download");
  await page.click("#save");
  const zip = unzipSync(
    new Uint8Array(await Bun.file(await (await download).path()).arrayBuffer()),
  );
  const written = strFromU8(zip["scene.md"]!);
  assert.equal(written.trim(), markdown.trim());
  const model = parsePaperstage(readPaperstage(written).body);
  assert.deepEqual(model.warnings, []);
  assert.equal(model.screens[0]!.faces[0]!.beats, 4);
  for (const part of model.screens[0]!.faces[0]!.parts)
    if (part.kind === "actor") assert(zip[part.src.slice(2)]?.length, part.src);
  for (const cue of model.screens[0]!.faces[0]!.changes ?? [])
    if (cue.src) assert(zip[cue.src.slice(2)]?.length, cue.src);
  await reopen(page, zip, text);
  await page.keyboard.press("Escape");
  await page.click("#reset");
  assert.notEqual(await page.inputValue("#caption"), text);
  await page.click("#play");
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await page.locator("#beats button").nth(3).getAttribute("aria-current"),
    "step",
  );
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  assert(await page.locator("#play").isVisible());
}
try {
  for (const [
    index,
    [width, height, colorScheme = "light"],
  ] of layouts.entries()) {
    const touch = width < 900;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      colorScheme,
      reducedMotion: index < 2 ? "no-preference" : "reduce",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(
      process.argv[2] ?? "http://localhost:8202/paperstage/workshop",
      { timeout: 30000 },
    );
    for (const key of ["gate", "sky"]) {
      await page.click("#" + key);
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1),
      );
      await walk(page);
      await manipulate(page, key === "gate", touch);
      if (key === "gate") {
        // Sample a real growing tree halfway through its motion. At reduced
        // motion the very same click must put it in its final pose at once.
        await page.click("#previous");
        await page.click("#next");
        const moving = await page.evaluate(() => {
          const tree = document.querySelector('[data-name="tree"]')!;
          const gate = document.querySelector('[data-name="gate"]')!;
          const move = tree
            .getAnimations()
            .find((a) => Number(a.effect?.getTiming().duration) > 0);
          if (move) {
            const timing = move.effect!.getTiming();
            move.pause();
            move.currentTime = timing.delay! + Number(timing.duration) * 0.5;
          }
          const a = gate.getBoundingClientRect(),
            b = tree.getBoundingClientRect();
          if (
            Math.abs(a.x + a.width * 0.795 - b.x - b.width * 0.6) > 1 ||
            Math.abs(a.y + a.height * 0.94 - b.y - b.height * 0.96) > 1
          )
            throw Error("The root moved while growing");
          return b.width > a.width * 0.16 && b.width < a.width * 0.58;
        });
        assert.equal(moving, index < 2);
        await page.click("#previous");
      }
      await page.click("#play");
      assert(await page.locator("#guides").isHidden());
      if (touch) {
        const stage = await box(page, ".ps-stage");
        await page.touchscreen.tap(stage.width * 0.7, stage.height * 0.7);
        assert.equal(
          await page
            .locator("#beats button")
            .nth(key === "gate" ? 2 : 3)
            .getAttribute("aria-current"),
          "step",
        );
      }
      await walk(page);
      await page.click("#exit");
      if (index < 2) await edit(page, touch);
      assert.deepEqual(errors, []);
      console.log(
        `${width}×${height} ${colorScheme}: ${key} in editor and playback`,
      );
    }
    await context.close();
  }
} finally {
  await browser.close();
}
