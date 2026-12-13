import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright-core";
import { embedBundle } from "../scripts/embed-bundle";

const CHROME =
  process.env.CHROME_PATH ??
  Bun.which("google-chrome-stable") ??
  Bun.which("google-chrome") ??
  Bun.which("chromium") ??
  "google-chrome";

// One pixel, for the pictures a talk names.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const TALK = `---
title: Own the brain
stage: night
---

# Own the brain

Opening.

## The uneasy trade

<!-- .actor: src="pics/pines.png" alt="Pines" place="left" -->

When knowledge lives on someone else's platform, you borrow it back.

## What changes

Owned, it can be corrected.
`;

let browser: Browser;
let page: Page;
let embedScript: string;

beforeAll(async () => {
  embedScript = await embedBundle();
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
}, 30_000);
afterAll(async () => {
  await browser?.close();
});

/** A page on one site that plays a talk kept on another. */
async function host(body: string): Promise<void> {
  page = await browser.newPage();
  await page.route("https://talks.test/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/talk.md")
      return route.fulfill({
        contentType: "text/markdown",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: TALK,
      });
    if (url.pathname === "/pics/pines.png")
      return route.fulfill({ contentType: "image/png", body: PNG });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.route("https://host.test/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/embed.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: embedScript,
      });
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="height:3000px">${body}<script src="/embed.js" defer></script></body></html>`,
    });
  });
  await page.goto("https://host.test/blog/post");
}

const live = (): Promise<void> =>
  page
    .waitForSelector("[data-paperstage-src] .paperstage.is-live", {
      state: "attached",
      timeout: 10_000,
    })
    .then(() => undefined);

describe("embed.js", () => {
  test("plays the talk its holder names, in a 16:9 box of the page", async () => {
    await host(
      `<div style="width:640px"><div data-paperstage-src="https://talks.test/talk.md"></div></div>`,
    );
    await live();
    const box = await page.evaluate(() => {
      const holder = document
        .querySelector("[data-paperstage-src]")!
        .getBoundingClientRect();
      return { width: holder.width, height: holder.height };
    });
    expect(box.width).toBe(640);
    expect(box.height).toBe(360);
    expect(
      await page.evaluate(
        () => document.querySelector(".paperstage")!.getAttribute("data-stage"),
      ),
    ).toBe("night");
    expect(
      await page.evaluate(() => getComputedStyle(document.body).overflow),
    ).not.toBe("hidden");
    expect(page.url()).toBe("https://host.test/blog/post");
  }, 20_000);

  test("pictures named relative to the talk come from beside it", async () => {
    await host(`<div data-paperstage-src="https://talks.test/talk.md"></div>`);
    await live();
    expect(
      await page.evaluate(() =>
        document.querySelector(".ps-actor img")!.getAttribute("src"),
      ),
    ).toBe("https://talks.test/pics/pines.png");
  }, 20_000);

  test("full screen fills the screen with the holder", async () => {
    await host(`<div data-paperstage-src="https://talks.test/talk.md"></div>`);
    await live();
    await page.click("[data-paperstage-src] .ps-stage");
    await page.keyboard.press("f");
    await page.waitForFunction(() => document.fullscreenElement !== null);
    expect(
      await page.evaluate(() =>
        document.fullscreenElement!.hasAttribute("data-paperstage-src"),
      ),
    ).toBe(true);
  }, 20_000);

  test("a talk that cannot be fetched says so, with a link to it", async () => {
    await host(`<div data-paperstage-src="https://talks.test/gone.md"></div>`);
    await page.waitForSelector("[data-paperstage-src] a");
    expect(
      await page.evaluate(() =>
        document.querySelector("[data-paperstage-src] a")!.getAttribute("href"),
      ),
    ).toBe("https://talks.test/gone.md");
  }, 20_000);
});
