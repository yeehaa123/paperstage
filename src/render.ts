import { Marked, type Tokens } from "marked";
import * as z from "zod/mini";
import {
  ANCHORS,
  DEPTHS,
  IMAGE_ID,
  PART_MOVES,
  ROLES,
  SCREEN_MOVES,
  SIDES,
  SIZES,
  VIEWS,
  type Point,
} from "./parse";
import { STAGE_NAME } from "./stages";
import { EMBED_SCRIPT_URL } from "./version";
import paperstageCss from "./paperstage.css" with { type: "text" };
import { setStyle } from "./sets";

// The parsed paperstage as the caller hands it over, checked again here, since
// it may have travelled as JSON. zod/mini keeps the browser bundle small.
const count = z.int().check(z.minimum(0));
const timing = {
  place: z.enum(ANCHORS),
  beat: count,
  enter: z.optional(z.enum(PART_MOVES)),
  leave: z.optional(count),
  exit: z.optional(z.enum(PART_MOVES)),
  from: z.optional(z.enum(SIDES)),
  keep: z.optional(z.boolean()),
  depth: z.optional(z.enum(DEPTHS)),
};
const blockSchema = z.object({
  kind: z.literal("block"),
  order: z.int(),
  markdown: z.string(),
  heading: z.optional(z.boolean()),
  replace: z.optional(z.boolean()),
  id: z.optional(z.string()),
  ...timing,
});
const percent = z.number().check(z.minimum(0), z.maximum(100));
const point = z.tuple([percent, percent]);
const width = z.number().check(z.positive(), z.maximum(100));
const changeSchema = z.object({
  name: z.string(),
  beat: count,
  at: z.optional(point),
  width: z.optional(width),
  src: z.optional(z.string()),
  alt: z.optional(z.string()),
});
const actorSchema = z.object({
  kind: z.literal("actor"),
  order: z.int(),
  src: z.string(),
  alt: z.string(),
  size: z.enum(SIZES),
  id: z.optional(z.string()),
  on: z.optional(z.string()),
  at: z.optional(point),
  fit: z.optional(z.boolean()),
  lit: z.optional(z.boolean()),
  width: z.optional(width),
  pivot: z.optional(z.union([z.enum(ANCHORS), point])),
  ...timing,
});
const threadSchema = z.object({
  kind: z.literal("thread"),
  order: z.int(),
  place: z.enum(ANCHORS),
  beat: count,
  leave: z.optional(count),
  keep: z.optional(z.boolean()),
  id: z.optional(z.string()),
  ends: z.tuple([z.string(), z.string()]),
  straight: z.optional(z.boolean()),
});
const faceSchema = z.object({
  parts: z.array(
    z.discriminatedUnion("kind", [blockSchema, actorSchema, threadSchema]),
  ),
  beats: count,
  removes: z._default(z.array(z.object({ name: z.string(), beat: count })), []),
  changes: z.optional(z.array(changeSchema)),
});
const screenFields = {
  id: z.string(),
  set: z.optional(z.string()),
  layout: z.optional(z.string()),
  title: z.string(),
  label: z.string(),
  role: z.enum(ROLES),
  move: z.enum(SCREEN_MOVES),
  heading: z.union([z.enum(ANCHORS), z.literal("hidden")]),
  clear: z.boolean(),
  view: z.optional(z.enum(VIEWS)),
  notes: z.array(z.string()),
  faces: z.array(faceSchema),
};
const screenSchema = z.object({
  ...screenFields,
  details: z.array(z.object(screenFields)),
});
const modelSchema = z.object({
  screens: z.array(screenSchema),
  path: z.array(
    z.object({
      screen: count,
      recall: z.optional(z.literal(true)),
    }),
  ),
});

/** What a page is rendered from: the parsed paperstage and how to dress it. */
export const renderOptionsSchema = z.object({
  title: z.string(),
  model: modelSchema,
  /** Image ids an actor names, mapped to the URL that shows them. */
  images: z._default(z.record(z.string(), z.string()), {}),
  /** The stage it states, if any: a malformed name is dropped. */
  stage: z.catch(
    z.optional(z.nullable(z.string().check(z.regex(STAGE_NAME)))),
    undefined,
  ),
  /** An id for the page that hosts it, stated for its own scripts. */
  id: z.optional(z.nullable(z.string())),
  /** What it is played on, when not its stage's own paper: a malformed name is dropped. */
  paper: z.catch(
    z.optional(z.nullable(z.string().check(z.regex(STAGE_NAME)))),
    undefined,
  ),
  /** Who made it: a stage may show it above the title. */
  author: z.optional(z.nullable(z.string())),
  /**
   * Its pictures come already in a one-ink stage's ink (`inkPixel`), so the
   * stage's live recolor is left off.
   */
  inked: z.optional(z.nullable(z.boolean())),
  /**
   * The ways out its page gives, such as the site's gallery: the player lists
   * them under ⋯, so a reader in an app without a browser's back button is
   * never stuck.
   */
  links: z.optional(
    z.array(
      z.object({
        label: z.string().check(z.minLength(1)),
        href: z.string().check(z.minLength(1)),
      }),
    ),
  ),
  /**
   * The one thing its page asks of a reader, such as making one of their
   * own: the player keeps it in its bar on every screen.
   */
  action: z.optional(
    z.object({
      label: z.string().check(z.minLength(1)),
      href: z.string().check(z.minLength(1)),
    }),
  ),
  /**
   * Where its page can be put on another site: `frame`, the address of a page
   * that plays it alone, for an iframe; `source`, the address of its markdown,
   * for the library's embed script. Relative addresses are read against the
   * page. The player offers them as Embed, under ⋯.
   */
  embed: z.optional(
    z.object({
      frame: z.string().check(z.minLength(1)),
      source: z.optional(z.string().check(z.minLength(1))),
    }),
  ),
});
export type RenderOptions = z.input<typeof renderOptionsSchema>;

type BlockView = z.output<typeof blockSchema>;
type ActorView = z.output<typeof actorSchema>;
type ThreadView = z.output<typeof threadSchema>;
type FaceView = z.output<typeof faceSchema>;
type ScreenView = z.output<typeof screenSchema>;
type DetailView = Omit<ScreenView, "details">;
type Images = Readonly<Record<string, string>>;

/** Paths and web URLs; anything else (a `javascript:` URL) is not shown. */
const SAFE_SRC = /^(https?:\/\/|\/|\.{1,2}\/|[\w-]+\/)/i;
/** Links a reader may follow: the web, mail, and the page's own anchors. */
const SAFE_HREF = /^(https?:\/\/|mailto:|#|\/|\.{1,2}\/)/i;

const escape = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

/** Markdown without raw HTML, and without links a reader should not follow. */
const markdown = new Marked({
  gfm: true,
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag): string {
      return escape(text);
    },
    // Each paragraph, heading and list item takes the direction of its own
    // first letters, so Arabic or Hebrew reads right to left beside English.
    paragraph({ tokens }: Tokens.Paragraph): string {
      return `<p dir="auto">${this.parser.parseInline(tokens)}</p>\n`;
    },
    heading({ tokens, depth }: Tokens.Heading): string {
      return `<h${depth} dir="auto">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
    listitem(item: Tokens.ListItem): string {
      return `<li dir="auto">${this.parser.parse(item.tokens)}</li>\n`;
    },
    link({ href, title, tokens }: Tokens.Link): string {
      const text = this.parser.parseInline(tokens);
      if (!SAFE_HREF.test(href)) return text;
      const titled = title ? ` title="${escape(title)}"` : "";
      return `<a href="${escape(href)}"${titled}>${text}</a>`;
    },
    image({ href, title, text }: Tokens.Image): string {
      if (!SAFE_SRC.test(href)) return escape(text);
      const titled = title ? ` title="${escape(title)}"` : "";
      return `<img src="${escape(href)}" alt="${escape(text)}"${titled}>`;
    },
  },
});

type Attributes = Record<string, string | number | boolean | undefined>;

/** Attributes in the order given; `true` is an empty attribute, `false` and `undefined` are left out. */
function attributes(values: Attributes): string {
  return Object.entries(values)
    .flatMap(([name, value]) =>
      value === undefined || value === false
        ? []
        : value === true
          ? [` ${name}=""`]
          : [` ${name}="${escape(String(value))}"`],
    )
    .join("");
}

/**
 * How much of the stage's air (`--ps-haze`) stands before a far flat, and how
 * soft its edge goes: the further back, the paler and softer, as in a paper
 * theatre lit from the front. Nearer depths stay clear.
 */
const HAZES: Readonly<Record<string, { air: number; blur: number }>> = {
  far: { air: 0.55, blur: 0.7 },
  back: { air: 0.3, blur: 0.3 },
};

/**
 * The haze filters the far depths name, and the print the blueprint stage
 * draws its pictures through (light as white lines, dark as solid blue
 * paper) and its lit ones (light in its accent), once per paperstage.
 */
const HAZE = `<svg class="ps-defs" aria-hidden="true" focusable="false" width="0" height="0">${Object.entries(
  HAZES,
)
  .map(
    ([depth, { air, blur }]) =>
      `<filter id="ps-haze-${depth}" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="soft"/><feFlood style="flood-color:var(--ps-haze)" flood-opacity="${air}"/><feComposite in2="soft" operator="in" result="air"/><feMerge><feMergeNode in="soft"/><feMergeNode in="air"/></feMerge></filter>`,
  )
  .join(
    "",
  )}<filter id="ps-blueprint" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="0.4252 1.4304 0.1444 0 -0.7 0.4252 1.4304 0.1444 0 -0.7 0.4252 1.4304 0.1444 0 -0.7 0 0 0 1 0"/><feComponentTransfer><feFuncR type="linear" slope="0.8863" intercept="0.1137"/><feFuncG type="linear" slope="0.6902" intercept="0.3098"/><feFuncB type="linear" slope="0.4314" intercept="0.5686"/></feComponentTransfer></filter><filter id="ps-blueprint-lit" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="0.4252 1.4304 0.1444 0 -0.7 0.4252 1.4304 0.1444 0 -0.7 0.4252 1.4304 0.1444 0 -0.7 0 0 0 1 0"/><feComponentTransfer><feFuncR type="linear" slope="0.8863" intercept="0.1137"/><feFuncG type="linear" slope="0.3922" intercept="0.3098"/><feFuncB type="linear" slope="-0.2906" intercept="0.5686"/></feComponentTransfer></filter></svg>`;

const layer = (order: number): string => `z-index:${order + 10}`;

function timingAttributes(part: BlockView | ActorView): Attributes {
  return {
    "data-beat": part.beat,
    "data-enter": part.enter,
    "data-leave": part.leave,
    "data-exit": part.exit,
    "data-from": part.from,
    "data-keep": part.keep === true,
    "data-depth": part.depth,
    "data-name": part.id,
  };
}

function block(part: BlockView, maker: string | undefined): string {
  const classes = ["ps-part", "ps-block"];
  if (part.heading) classes.push("ps-heading");
  if (maker !== undefined) classes.push("ps-title-card");
  const prose = markdown.parse(part.markdown, { async: false });
  return `<div${attributes({ class: classes.join(" "), ...timingAttributes(part) })}><div${attributes({ class: "ps-body", "data-maker": maker || undefined })}><div class="ps-prose">${prose}</div></div></div>`;
}

/** A replacement takes the same row as the previous words. The whole row
 * reserves the tallest line's height so neither the heading nor later rows
 * jump. Other blocks still stack, including a counter's heading spacer. */
function column(blocks: BlockView[], maker: string | undefined): string {
  const rows: string[][] = [];
  for (const part of blocks) {
    const row = rows.at(-1);
    const markup = block(part, maker);
    if (part.replace && row) row.push(markup);
    else rows.push([markup]);
  }
  return rows
    .map((row) =>
      row.length > 1
        ? `<div class="ps-replacements">${row.join("")}</div>`
        : row[0],
    )
    .join("");
}

/** An image id shows the URL the caller gave for it; one it gave none for is left out rather than shown broken. */
function imageSource(src: string, images: Images): string | undefined {
  if (IMAGE_ID.test(src))
    return Object.hasOwn(images, src) ? images[src] : undefined;
  return SAFE_SRC.test(src) ? src : undefined;
}

/** A line between two named layers; the script lays and draws it. */
function thread(part: ThreadView): string {
  return `<div${attributes({
    class: "ps-part ps-thread",
    "aria-hidden": "true",
    "data-beat": part.beat,
    "data-ends": JSON.stringify(part.ends),
    "data-straight": part.straight === true,
    "data-leave": part.leave,
    "data-keep": part.keep === true,
    "data-name": part.id,
    style: layer(part.order),
  })}><div class="ps-body"></div></div>`;
}

/** Place the still wrapper, not the moving body. The pivot stays pinned even
 * while a cutout grows. Only numbers from the checked model enter CSS. */
function actorStyle(part: ActorView): string {
  let style = layer(part.order);
  if (part.width !== undefined) style += `;width:${part.width}%`;
  if (!part.at) return style;
  const [x, y] = part.at;
  const pivot = part.pivot ?? "center";
  const [px, py]: Point = Array.isArray(pivot)
    ? pivot
    : [
        pivot.endsWith("left") ? 0 : pivot.endsWith("right") ? 100 : 50,
        pivot.startsWith("top") ? 0 : pivot.startsWith("bottom") ? 100 : 50,
      ];
  // A root actor uses the level frame, not the extra sky and soil of a tall
  // world. A nested one uses its parent's actual picture, even in portrait.
  const top = part.on
    ? `${y}%`
    : `calc(var(--ps-frame-top,0px) + var(--ps-stage-h,100%) * ${y / 100})`;
  return `${style};inset:auto;left:${x}%;top:${top};transform:translate(${-px}%,${-py}%)`;
}

function actor(
  part: ActorView,
  children: ActorView[][],
  images: Images,
  elsewhere: boolean,
): string {
  const src = imageSource(part.src, images);
  // A sky (full width, hung from the top) is the air itself: never hazed.
  const sky = part.size === "full" && part.place.startsWith("top");
  const image =
    src === undefined
      ? ""
      : `<img${attributes({
          src,
          alt: part.alt,
          draggable: "false",
          style:
            part.depth !== undefined && part.depth in HAZES && !sky
              ? `filter:url(#ps-haze-${part.depth});--ps-air:${HAZES[part.depth]!.air}`
              : undefined,
        })}>`;
  const own = (children[part.order] ?? [])
    .map((child) => actor(child, children, images, false))
    .join("");
  return `<div${attributes({
    class: "ps-part ps-actor",
    "data-place": part.place,
    "data-size": part.size,
    "data-on": elsewhere ? part.on : undefined,
    style: actorStyle(part),
    ...timingAttributes(part),
    "data-at": part.at && `${part.at[0]}% ${part.at[1]}%`,
    "data-fit": part.fit && !!part.at && !part.on,
    "data-lit": part.lit === true,
    "data-pivot": Array.isArray(part.pivot)
      ? `${part.pivot[0]}% ${part.pivot[1]}%`
      : (part.pivot ?? (part.at ? "center" : undefined)),
  })}><div class="ps-body">${image}${own}</div></div>`;
}

/** A cue is not another layer. Real img elements let the live editor rebase
 * relative paths and the downloadable file inline every future drawing. */
function change(cue: z.output<typeof changeSchema>, images: Images): string {
  const src = cue.src && imageSource(cue.src, images);
  const attrs = attributes({
    hidden: true,
    "data-change": cue.name,
    "data-beat": cue.beat,
    "data-at": cue.at && `${cue.at[0]}% ${cue.at[1]}%`,
    "data-width": cue.width && `${cue.width}%`,
    "data-alt": cue.alt,
  });
  return `<span${attrs}>${src ? `<img src="${escape(src)}" alt="" draggable="false">` : ""}</span>`;
}

/** One face: text blocks grouped at their anchors, actors nested on their parents. */
function face(
  view: FaceView,
  side: "front" | "back",
  images: Images,
  maker: string | undefined,
): string {
  const anchors = new Map<string, BlockView[]>();
  const actorsById = new Map<string, ActorView>();
  const roots: ActorView[] = [];
  const children: ActorView[][] = [];
  const threads: ThreadView[] = [];
  for (const part of view.parts) {
    if (part.kind === "block") {
      anchors.set(part.place, [...(anchors.get(part.place) ?? []), part]);
      continue;
    }
    if (part.kind === "thread") {
      threads.push(part);
      continue;
    }
    const parent = part.on !== undefined ? actorsById.get(part.on) : undefined;
    if (parent)
      children[parent.order] = [...(children[parent.order] ?? []), part];
    else roots.push(part);
    if (part.id !== undefined) actorsById.set(part.id, part);
  }
  const placed = [...anchors]
    .map(
      ([place, blocks]) =>
        `<div${attributes({ class: "ps-anchor", "data-place": place, style: layer(blocks[0]?.order ?? 0) })}>${column(blocks, maker)}</div>`,
    )
    .join("");
  return `<div${attributes({
    class: "ps-face",
    "data-face": side,
    "data-removes":
      view.removes.length > 0 ? JSON.stringify(view.removes) : undefined,
  })}>${placed}${roots
    .map((a) => actor(a, children, images, a.on !== undefined))
    .join(
      "",
    )}${threads.map(thread).join("")}${(view.changes ?? []).map((cue) => change(cue, images)).join("")}</div>`;
}

/** A screen's speaker notes, hidden: the presenter view shows them. */
function notes(view: ScreenView | DetailView): string {
  if (!view.notes.length) return "";
  const each = view.notes
    .map(
      (note) =>
        `<div class="ps-note">${markdown.parse(note, { async: false })}</div>`,
    )
    .join("");
  return `<aside class="ps-notes" hidden>${each}</aside>`;
}

function screen(
  view: ScreenView | DetailView,
  title: string,
  images: Images,
  options: { detailOf?: number; maker?: string },
): string {
  const { detailOf, maker } = options;
  const classes = ["ps-screen"];
  if (!view.title) classes.push("ps-curtain");
  if (detailOf !== undefined) classes.push("ps-detail");
  const curtain = !view.title && detailOf === undefined;
  const faces = view.faces
    .map((f, i) =>
      face(
        f,
        i === 0 ? "front" : "back",
        images,
        curtain ? (maker ?? "") : undefined,
      ),
    )
    .join("");
  return `<section${attributes({
    class: classes.join(" "),
    id: view.id,
    "aria-label": view.label || title,
    "data-label": view.label,
    "data-role": view.role,
    "data-move": view.move,
    "data-clear": view.clear,
    "data-view": view.view,
    "data-layout": view.layout,
    "data-parent": detailOf,
  })}><div class="ps-flipper">${faces}</div>${notes(view)}</section>`;
}

/** Script-safe JSON: a `<` never closes the script element. */
const scriptJson = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * The paperstage as HTML: an outline of every screen, readable and printable as
 * it stands, which the paperstage script (`paperstage/paperstage.js`) turns into
 * the live presentation. Its stylesheet comes with it.
 */
export function renderPaperstage(options: unknown): string {
  const parsed = renderOptionsSchema.safeParse(options);
  if (!parsed.success) {
    return `<div class="paperstage"><style>${paperstageCss}</style><p style="padding:2rem">This paperstage could not be shown.</p></div>`;
  }
  const { title, model, images, stage, id, author } = parsed.data;
  const { paper, inked, links, action, embed } = parsed.data;
  const set = model.screens[0]?.set;
  const styles = setStyle(set);
  const screens = model.screens
    .flatMap((s, index) => [
      screen(s, title, images, {
        ...(author ? { maker: author } : {}),
      }),
      ...s.details.map((detail) =>
        screen(detail, title, images, { detailOf: index }),
      ),
    ])
    .join("");
  return `<div${attributes({
    class: "paperstage",
    "data-paperstage": true,
    "data-title": title,
    "data-stage": stage || undefined,
    "data-set": styles ? set : undefined,
    "data-paper": paper || undefined,
    "data-inked": inked === true,
    "data-paperstage-id": id || undefined,
    "data-links": links && links.length > 0 ? JSON.stringify(links) : undefined,
    "data-action": action ? JSON.stringify(action) : undefined,
    "data-embed": embed
      ? JSON.stringify({ ...embed, script: EMBED_SCRIPT_URL })
      : undefined,
  })}><style>${paperstageCss}${styles}</style>${HAZE}<div class="ps-stage">${screens}</div><script type="application/json" class="ps-path">${scriptJson(model.path)}</script></div>`;
}
