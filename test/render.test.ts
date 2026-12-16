import { describe, expect, it } from "bun:test";
import { parsePaperstage } from "../src/parse";
import { renderPaperstage } from "../src/render";
import { EMBED_SCRIPT_URL, PAPERSTAGE_VERSION } from "../src/version";
import pkg from "../package.json";
import {
  PAPERSTAGE_PAPERS,
  PAPERSTAGE_STAGES,
  STAGE_FONTS,
} from "../src/stages";
import css from "../src/paperstage.css" with { type: "text" };

const BODY = `# Title

Opening line.

## Owned

<!-- .screen: role="counter" heading="top-left" clear -->

<!-- .place: top-left -->

Rented.

<!-- .actor: id="head" src="head-cutout" alt="A [head]" place="bottom-right" size="m" -->
<!-- .actor: src="cutouts/lid.svg" on="head" place="top" size="full" enter="hinge" beat="1" -->
<!-- .actor: src="javascript:alert(1)" place="center" -->

<!-- .back -->

Owned.

### Underneath

Files.

<!-- .recall: owned -->
`;

/** The page's root element: its stage is stated there, if anywhere. */
const ROOT = /<div class="paperstage"[^>]*>/;
const rootOf = (page: string): string => ROOT.exec(page)?.[0] ?? "";

function render(props: unknown): string {
  return renderPaperstage(props);
}

describe("the paperstage outline", () => {
  const html = render({
    title: "Title",
    model: parsePaperstage(BODY),
    images: { "head-cutout": "data:image/svg+xml;base64,PHN2Zy8+" },
  });

  it("renders every screen in order, each detail after its parent", () => {
    const ids = [
      ...html.matchAll(/<section class="([^"]+)" id="([^"]+)"/g),
    ].map(([, classes, id]) => `${id}:${classes}`);
    expect(ids).toEqual([
      "curtain:ps-screen ps-curtain",
      "owned:ps-screen",
      "owned--underneath:ps-screen ps-detail",
    ]);
    expect(html).toContain('data-parent="1"');
    expect(html).toContain('data-role="counter"');
    expect(html).toContain('data-clear=""');
  });

  it("gives a counter a front and a back face", () => {
    expect(html.match(/class="ps-face" data-face="front"/g)).toHaveLength(3);
    expect(html.match(/class="ps-face" data-face="back"/g)).toHaveLength(1);
  });

  it("groups text at its anchors and nests an actor on its parent", () => {
    expect(html).toContain('class="ps-anchor" data-place="top-left"');
    // An image entity's id shows the bytes the data source read for it.
    expect(html).toContain('src="data:image/svg+xml;base64,PHN2Zy8+"');
    const head = html.indexOf('data-place="bottom-right"');
    const lid = html.indexOf('src="cutouts/lid.svg"');
    expect(head).toBeGreaterThan(-1);
    expect(lid).toBeGreaterThan(head);
    expect(html).toContain('data-enter="hinge"');
    expect(html).toContain('data-beat="1"');
  });

  it("shows no actor whose src is not a path or URL, or an image it could not read", () => {
    expect(html).not.toContain("javascript:");
    const unread = render({
      title: "Title",
      model: parsePaperstage(
        '## One\n\n<!-- .actor: src="missing-image" -->\n',
      ),
    });
    expect(unread).not.toContain("<img");
  });

  it("hands the path to the script as JSON", () => {
    const path =
      /<script type="application\/json" class="ps-path">(.*?)<\/script>/.exec(
        html,
      )?.[1];
    expect(JSON.parse(path ?? "null")).toEqual([
      { screen: 0 },
      { screen: 1 },
      { screen: 1, recall: true },
    ]);
  });

  it("renders a notice instead of a broken page when its data does not fit", () => {
    expect(render({ title: "x" })).toContain(
      "This paperstage could not be shown.",
    );
  });

  it("dresses the page in the stage it states, any a site may define, or none", () => {
    expect(rootOf(html)).not.toContain("data-stage=");
    const night = render({
      title: "T",
      model: parsePaperstage(BODY),
      stage: "night",
    });
    expect(night).toContain('data-stage="night"');
    const theirs = render({
      title: "T",
      model: parsePaperstage(BODY),
      stage: "neon",
    });
    expect(theirs).toContain('data-stage="neon"');
    const malformed = render({
      title: "T",
      model: parsePaperstage(BODY),
      stage: "Neon Lights",
    });
    expect(rootOf(malformed)).not.toContain("data-stage=");
  });

  it("plays on its stage's paper, or on the paper it names", () => {
    expect(rootOf(html)).not.toContain("data-paper=");
    const kraft = render({
      title: "T",
      model: parsePaperstage(BODY),
      paper: "kraft",
    });
    expect(rootOf(kraft)).toContain('data-paper="kraft"');
    const malformed = render({
      title: "T",
      model: parsePaperstage(BODY),
      paper: "Brown Bag",
    });
    expect(rootOf(malformed)).not.toContain("data-paper=");
  });

  it("ships papers that set the paper, its air and an ink that reads on it", () => {
    expect([...PAPERSTAGE_PAPERS]).toEqual([
      "cream",
      "white",
      "kraft",
      "black",
      "indigo",
    ]);
    for (const paper of PAPERSTAGE_PAPERS) {
      const rule =
        new RegExp(
          `\\.paperstage\\[data-paper="${paper}"\\][^{]*\\{([^}]*)\\}`,
        ).exec(css)?.[1] ?? "";
      for (const token of [
        "--ps-paper:",
        "--ps-paper-edge:",
        "--ps-haze:",
        "--ps-ink:",
        "--ps-ink-soft:",
      ])
        expect(rule).toContain(token);
    }
  });

  it("ships a grocer's counter, a picture house and a blueprint, each in its own colours and type", () => {
    for (const stage of ["grocer", "noir", "blueprint"]) {
      expect<string[]>([...PAPERSTAGE_STAGES]).toContain(stage);
      const rule =
        new RegExp(
          `\\.paperstage\\[data-stage="${stage}"\\] \\{([^}]*)\\}`,
        ).exec(css)?.[1] ?? "";
      for (const token of [
        "--ps-paper:",
        "--ps-ink:",
        "--ps-accent:",
        "--ps-slip:",
        "--ps-font-heading:",
      ])
        expect(rule).toContain(token);
      expect(STAGE_FONTS[stage]).toStartWith("https://fonts.googleapis.com/");
    }
  });

  it("puts no scenery of its own behind the curtain: every picture is an actor", () => {
    expect(html).not.toContain("ps-ridge");
    expect(html).not.toContain("ps-backdrop");
  });

  it("states each layer's name, edge, keeping and removals for the script", () => {
    const page = render({
      title: "T",
      model: parsePaperstage(
        '## A\n<!-- .place: left keep id="files" from="top" -->\nFiles.\n<!-- .remove: old beat="1" -->\n',
      ),
    });
    expect(page).toContain(
      'data-beat="0" data-from="top" data-keep="" data-name="files"',
    );
    expect(page).toContain(
      'data-removes="[{&quot;name&quot;:&quot;old&quot;,&quot;beat&quot;:1}]"',
    );
  });

  it("names its paperstage for asking during a showing, and only when it has an id", () => {
    expect(html).not.toContain("data-paperstage-id");
    const named = render({
      title: "T",
      model: parsePaperstage(BODY),
      id: "owned",
    });
    expect(named).toContain('data-paperstage-id="owned"');
  });
});

describe("a scene with views, depth and threads", () => {
  const GROVE = `# How a brain works

<!-- .screen: view="level" -->

<!-- .place: left -->

# How a brain works

It starts with one light.

## Roots

<!-- .screen: view="down" -->

<!-- .actor: id="roots" src="rhizome" alt="Roots" place="bottom" size="full" depth="back" keep -->

## A trunk

<!-- .actor: id="trunk" src="trunk" alt="A trunk" on="roots" place="bottom" size="s" keep -->
<!-- .thread: id="up" from="trunk" to="roots" straight beat="1" -->
`;
  const html = render({
    title: "How a brain works",
    model: parsePaperstage(GROVE),
    stage: "rizom",
    author: "Rizom",
  });

  it("states a thread's ends, and whether it is straight, for the script", () => {
    expect(html).toContain('class="ps-part ps-thread"');
    expect(html).toContain('data-ends="[&quot;trunk&quot;,&quot;roots&quot;]"');
    expect(html).toContain('data-straight=""');
    expect(html).toContain('data-name="up"');
  });

  it("states where each screen looks and how deep each part stands", () => {
    expect(html).toContain('data-view="level"');
    expect(html).toContain('data-view="down"');
    expect(html).toContain('data-depth="back"');
  });

  it("names a parent on an earlier screen, for the script to stand the child on it", () => {
    expect(html).toMatch(/class="ps-part ps-actor"[^>]*data-on="roots"/);
  });

  it("makes the curtain's words a title card under the paperstage's author", () => {
    expect(html).toContain("ps-title-card");
    expect(html).toContain('<div class="ps-body" data-maker="Rizom">');
  });
});

describe("layers in depth", () => {
  const LAYERED = `## A

<!-- .actor: src="sky" place="top" size="full" depth="far" -->
<!-- .actor: src="range" place="bottom" size="full" depth="far" -->
<!-- .actor: src="hills" place="bottom" size="full" depth="back" -->
<!-- .actor: src="house" place="bottom" size="m" -->
<!-- .actor: src="hedge" place="bottom" size="full" depth="near" -->
<!-- .actor: src="grass" place="bottom" size="full" depth="front" -->
`;
  const images = {
    sky: "f.png",
    range: "a.png",
    hills: "b.png",
    house: "c.png",
    hedge: "d.png",
    grass: "e.png",
  };
  const page = render({
    title: "T",
    model: parsePaperstage(LAYERED),
    images,
    stage: "theatre",
  });

  it("stands a layer at any of five depths, far to front", () => {
    for (const depth of ["far", "back", "near", "front"])
      expect(page).toContain(`data-depth="${depth}"`);
    expect(parsePaperstage(LAYERED).warnings).toEqual([]);
  });

  it("hazes the two furthest depths toward the stage's air, and leaves the nearer ones clear", () => {
    expect(page).toMatch(/<filter id="ps-haze-far"/);
    expect(page).toMatch(/<filter id="ps-haze-back"/);
    expect(page).toMatch(/<filter id="ps-blueprint"/);
    const img = (src: string): string =>
      new RegExp(`<img src="${src}"[^>]*>`).exec(page)?.[0] ?? "";
    expect(img("a.png")).toContain(
      'style="filter:url(#ps-haze-far);--ps-air:0.55"',
    );
    expect(img("b.png")).toContain(
      'style="filter:url(#ps-haze-back);--ps-air:0.3"',
    );
    for (const clear of ["c.png", "d.png", "e.png"])
      expect(img(clear)).not.toContain("filter");
  });

  it("leaves a sky clear: a full-width picture hung from the top is the air itself", () => {
    const img = /<img src="f.png"[^>]*>/.exec(page)?.[0] ?? "";
    expect(img).not.toContain("filter");
  });
});

describe("markdown in the outline", () => {
  it("renders markdown, but not raw HTML or unsafe links", () => {
    const page = render({
      title: "T",
      model: parsePaperstage(
        '## A\n\nSome **bold** words, <img src=x onerror="alert(1)">, [a link](https://example.com) and [a trap](javascript:alert(1)).\n',
      ),
    });
    expect(page).toContain("<strong>bold</strong>");
    expect(page).not.toContain("<img src=x");
    expect(page).toContain('href="https://example.com"');
    expect(page).not.toContain("javascript:");
  });
});

describe("speaker notes", () => {
  const html = render({
    title: "Notes",
    model: parsePaperstage(
      "## Owned\n\n> note: Pause **here**.\n> <b>Then</b> go on.\n\nWords.\n\n## Plain\n\nNo notes.",
    ),
  });

  it("travel with their screen, hidden, for the presenter view", () => {
    const owned =
      /<section[^>]*id="owned"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(owned).toContain('<aside class="ps-notes" hidden>');
    expect(owned).toContain("<strong>here</strong>");
    // Notes are markdown like the rest: raw HTML stays text.
    expect(owned).toContain("&lt;b&gt;Then&lt;/b&gt;");
    const plain =
      /<section[^>]*id="plain"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
    expect(plain).not.toContain("ps-notes");
  });
});

describe("links", () => {
  it("states the links its page gives, for the player's menu", () => {
    const html = renderPaperstage({
      title: "Linked",
      model: parsePaperstage("# Linked\n\nOne."),
      images: {},
      links: [{ label: "Gallery & more", href: "/paperstages?a=1&b=2" }],
    });
    const attribute = html.match(/data-links="([^"]*)"/)?.[1] ?? "";
    const decoded = attribute
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
    expect(JSON.parse(decoded)).toEqual([
      { label: "Gallery & more", href: "/paperstages?a=1&b=2" },
    ]);
  });
});

describe("embed", () => {
  const decode = (html: string, name: string): unknown =>
    JSON.parse(
      (html.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? "null")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&"),
    );

  it("states where its page can be embedded, with the library's script", () => {
    const html = renderPaperstage({
      title: "Embedded",
      model: parsePaperstage("# Embedded\n\nOne."),
      images: {},
      embed: { frame: "/embed/own-the-brain", source: "/embed/own-the-brain.md" },
    });
    expect(decode(html, "data-embed")).toEqual({
      frame: "/embed/own-the-brain",
      source: "/embed/own-the-brain.md",
      script: `https://cdn.jsdelivr.net/npm/paperstage@${pkg.version}/lib/embed.js`,
    });
  });

  it("states none when its page gives none", () => {
    const html = renderPaperstage({
      title: "Plain",
      model: parsePaperstage("# Plain\n\nOne."),
      images: {},
    });
    expect(html).not.toContain("data-embed");
  });

  it("knows its own version, for the script it names", () => {
    expect(PAPERSTAGE_VERSION).toBe(pkg.version);
  });
});

describe("action", () => {
  it("states the one action its page offers, for the player's bar", () => {
    const html = renderPaperstage({
      title: "Acting",
      model: parsePaperstage("# Acting\n\nOne."),
      images: {},
      action: { label: "Make one", href: "/write" },
    });
    const attribute = html.match(/data-action="([^"]*)"/)?.[1] ?? "";
    expect(JSON.parse(attribute.replace(/&quot;/g, '"'))).toEqual({
      label: "Make one",
      href: "/write",
    });
  });

  it("states none when it is given none", () => {
    const html = renderPaperstage({
      title: "Quiet",
      model: parsePaperstage("# Quiet\n\nOne."),
      images: {},
    });
    expect(html).not.toContain("data-action");
  });
});

describe("writing either way", () => {
  it("lets each paragraph, heading and list item take its own direction", () => {
    const html = renderPaperstage({
      title: "Both ways",
      model: parsePaperstage(
        "# Both ways\n\nمرحبا and hello.\n\n## Second\n\n- واحد one\n- اثنان two\n\n### مفصل",
      ),
      images: {},
    });
    expect(html).toContain('<p dir="auto">مرحبا and hello.</p>');
    expect(html).toContain('<li dir="auto">واحد one</li>');
    expect(html).toContain('<h3 dir="auto">مفصل</h3>');
    expect(html).toMatch(/<h1 dir="auto">Both ways<\/h1>/);
  });
});

describe("the README", () => {
  const readme = Bun.file(`${import.meta.dir}/../README.md`).text();

  it("names the script this version publishes", async () => {
    const named = [
      ...(await readme).matchAll(
        /https:\/\/cdn\.jsdelivr\.net\/npm\/paperstage@[^/]+\/lib\/embed\.js/g,
      ),
    ].map(([url]) => url);
    expect(named.length).toBeGreaterThan(0);
    expect(new Set(named)).toEqual(new Set([EMBED_SCRIPT_URL]));
  });

  it("says how to install it, near the top", async () => {
    const top = (await readme).split("\n").slice(0, 20).join("\n");
    expect(top).toContain("npm i paperstage");
  });
});
