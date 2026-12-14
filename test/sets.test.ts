import { expect, test } from "bun:test";
import { parsePaperstage, renderPaperstage } from "../src/index";

function scene(set: string, heading: string) {
  const model = parsePaperstage(`<!-- .screen: set="${set}" -->
# A different talk

## ${heading}

<!-- .screen: layout="outro" -->

The end.`);
  expect(model.warnings).toEqual([]);
  return renderPaperstage({ title: "Example", stage: "riso", model });
}

test("a set and its layout travel with the source, not a heading or screen id", () => {
  for (const heading of ["Our story", "The last word"]) {
    const markup = scene("playbill", heading);
    expect(markup).toContain('data-set="playbill"');
    expect(markup).toContain('data-layout="outro"');
    expect(markup).toContain("@keyframes lower-flat");
    expect(markup).not.toContain("@keyframes file-flat");
  }
});

test("no implicit set, inherited property, or user-provided stylesheet", () => {
  for (const name of [
    "",
    "constructor",
    "__proto__",
    "</style><script>bad()",
  ]) {
    const html = scene(name, "New words");
    expect(html).not.toContain("data-set=");
    expect(html).not.toContain("@keyframes lower-flat");
    expect(html).not.toContain("bad()");
  }
});

test("the playbill's words stay readable when the sky turns dark", async () => {
  const css = await Bun.file(new URL("../src/sets/playbill.css", import.meta.url)).text();
  // Words on the sky use one variable, dark on a light sky and light on a dark one.
  expect(css).toContain("--bill-words: #1b316b");
  for (const dark of [
    /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\.paperstage\.is-live\[data-set="playbill"\]\[data-stage="riso"\]\s*\{\s*--bill-words: #f4f0e6/,
    /:root\[data-theme="dark"\]\s*\.paperstage\.is-live\[data-set="playbill"\]\[data-stage="riso"\]\s*\{\s*--bill-words: #f4f0e6/,
  ])
    expect(css).toMatch(dark);
  // The only fixed blue left is on the cream detail card and its border.
  const sky = css.slice(0, css.indexOf("& .ps-detail.is-open .ps-anchor"));
  // (and on the yellow outro button, which is the same in both).
  expect(sky.match(/color: #1b316b/g)).toEqual(["color: #1b316b"]);
  expect(sky).toContain("background: #ffdc22;\n    color: #1b316b;");
});
