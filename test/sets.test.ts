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
