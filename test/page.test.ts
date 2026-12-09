import { describe, expect, it } from "bun:test";
import { readPaperstage } from "../src/file";
import { renderPage } from "../src/page";

const TEXT = `---
title: "Notes, in layers"
stage: night
author: Jan
backdrop: none
---

# Notes, in layers

Opening line.

## One

First screen.
`;

describe("reading a paperstage file", () => {
  it("takes its frontmatter and leaves the body", () => {
    const { metadata, body } = readPaperstage(TEXT);
    expect(metadata).toEqual({
      title: "Notes, in layers",
      stage: "night",
      author: "Jan",
      backdrop: "none",
    });
    expect(body.startsWith("# Notes, in layers")).toBe(true);
  });

  it("reads a file without frontmatter as all body, titled by its first heading", () => {
    const { metadata, body } = readPaperstage("# Plain\n\n## One\n");
    expect(metadata).toEqual({ title: "Plain" });
    expect(body).toBe("# Plain\n\n## One\n");
  });

  it("names an untitled paperstage by its first screen, then Untitled", () => {
    expect(readPaperstage("## Only a screen\n").metadata.title).toBe(
      "Only a screen",
    );
    expect(readPaperstage("text").metadata.title).toBe("Untitled");
  });
});

describe("a paperstage as a page", () => {
  const page = renderPage(TEXT);

  it("is a whole document, titled and dressed as its frontmatter says", () => {
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("<title>Notes, in layers</title>");
    expect(page).toContain('name="viewport"');
    expect(page).toContain('data-stage="night"');
    expect(page).toContain('<section class="ps-screen" id="one"');
    expect(page).not.toContain('class="ps-ridge');
  });

  it("carries the stage script inline, which no line in it can close early", () => {
    const scripts = page.match(/<script>/g) ?? [];
    expect(scripts).toHaveLength(1);
    const script = page.slice(page.indexOf("<script>"));
    expect(script).toContain("class Paperstage");
    expect(script.indexOf("</script>")).toBe(script.lastIndexOf("</script>"));
  });

  it("lets the caller dress it otherwise, and name its images", () => {
    const dressed = renderPage("## A\n<!-- .actor: src=\"star\" -->\n", {
      stage: "paper",
      images: { star: "/star.png" },
    });
    expect(dressed).toContain('data-stage="paper"');
    expect(dressed).toContain('src="/star.png"');
  });

  it("escapes the title it writes into the head", () => {
    expect(renderPage("# <b>Bold</b> & more\n")).toContain(
      "<title>&lt;b&gt;Bold&lt;/b&gt; &amp; more</title>",
    );
  });
});

describe("a stage's typefaces", () => {
  it("loads the typefaces of a stage that names them, and none for one that does not", () => {
    const theatre = renderPage("# T\n\n## One\n", { stage: "theatre" });
    expect(theatre).toContain(
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Young+Serif',
    );
    expect(renderPage("# T\n\n## One\n", { stage: "paper" })).not.toContain(
      "fonts.googleapis.com",
    );
  });
});
