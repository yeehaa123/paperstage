import { Marked, type Tokens } from "marked";
import { z } from "zod";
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
} from "./parse";
import { STAGE_NAME } from "./metadata";
import paperstageCss from "./paperstage.css" with { type: "text" };

// The parsed paperstage as the caller hands it over, checked again here, since
// it may have travelled as JSON.
const timing = {
  place: z.enum(ANCHORS),
  beat: z.number().int().nonnegative(),
  enter: z.enum(PART_MOVES).optional(),
  leave: z.number().int().nonnegative().optional(),
  exit: z.enum(PART_MOVES).optional(),
  from: z.enum(SIDES).optional(),
  keep: z.boolean().optional(),
  depth: z.enum(DEPTHS).optional(),
};
const blockSchema = z.object({
  kind: z.literal("block"),
  order: z.number().int(),
  markdown: z.string(),
  heading: z.boolean().optional(),
  id: z.string().optional(),
  ...timing,
});
const actorSchema = z.object({
  kind: z.literal("actor"),
  order: z.number().int(),
  src: z.string(),
  alt: z.string(),
  size: z.enum(SIZES),
  id: z.string().optional(),
  on: z.string().optional(),
  pivot: z.enum(ANCHORS).optional(),
  ...timing,
});
const threadSchema = z.object({
  kind: z.literal("thread"),
  order: z.number().int(),
  place: z.enum(ANCHORS),
  beat: z.number().int().nonnegative(),
  leave: z.number().int().nonnegative().optional(),
  keep: z.boolean().optional(),
  id: z.string().optional(),
  ends: z.tuple([z.string(), z.string()]),
  straight: z.boolean().optional(),
});
const faceSchema = z.object({
  parts: z.array(
    z.discriminatedUnion("kind", [blockSchema, actorSchema, threadSchema]),
  ),
  beats: z.number().int().nonnegative(),
  removes: z
    .array(z.object({ name: z.string(), beat: z.number().int().nonnegative() }))
    .default([]),
});
const screenFields = {
  id: z.string(),
  title: z.string(),
  label: z.string(),
  role: z.enum(ROLES),
  move: z.enum(SCREEN_MOVES),
  heading: z.union([z.enum(ANCHORS), z.literal("hidden")]),
  clear: z.boolean(),
  view: z.enum(VIEWS).optional(),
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
      screen: z.number().int().nonnegative(),
      recall: z.literal(true).optional(),
    }),
  ),
});

/** What a page is rendered from: the parsed paperstage and how to dress it. */
export const renderOptionsSchema = z.object({
  title: z.string(),
  model: modelSchema,
  /** Image ids an actor or backdrop names, mapped to the URL that shows them. */
  images: z.record(z.string(), z.string()).default({}),
  /** The stage it states, if any: a malformed name is dropped. */
  stage: z.string().regex(STAGE_NAME).nullable().optional().catch(undefined),
  /** An id for the page that hosts it, stated for its own scripts. */
  id: z.string().nullable().optional(),
  /** Behind the curtain: ridges when the paperstage names none; a stage may hide it. */
  backdrop: z.string().nullable().optional(),
  /** Who made it: a stage may show it above the title. */
  author: z.string().nullable().optional(),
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
    "data-pivot": part.kind === "actor" ? part.pivot : undefined,
  };
}

function block(part: BlockView, maker: string | undefined): string {
  const classes = ["ps-part", "ps-block"];
  if (part.heading) classes.push("ps-heading");
  if (maker !== undefined) classes.push("ps-title-card");
  const prose = markdown.parse(part.markdown, { async: false });
  return `<div${attributes({ class: classes.join(" "), ...timingAttributes(part) })}><div${attributes({ class: "ps-body", "data-maker": maker || undefined })}><div class="ps-prose">${prose}</div></div></div>`;
}

/** An image id shows the URL the caller gave for it; one it gave none for is left out rather than shown broken. */
function imageSource(src: string, images: Images): string | undefined {
  if (IMAGE_ID.test(src)) return images[src];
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

function actor(
  part: ActorView,
  children: ActorView[][],
  images: Images,
  elsewhere: boolean,
): string {
  const src = imageSource(part.src, images);
  const image =
    src === undefined
      ? ""
      : `<img${attributes({ src, alt: part.alt, draggable: "false" })}>`;
  const own = (children[part.order] ?? [])
    .map((child) => actor(child, children, images, false))
    .join("");
  return `<div${attributes({
    class: "ps-part ps-actor",
    "data-place": part.place,
    "data-size": part.size,
    "data-on": elsewhere ? part.on : undefined,
    style: layer(part.order),
    ...timingAttributes(part),
  })}><div class="ps-body">${image}${own}</div></div>`;
}

/** The curtain's backdrop, layered into the haze behind its title. */
function backdropLayer(backdrop: string, images: Images): string {
  if (backdrop === "none") return "";
  let body: string;
  if (backdrop === "ridges") {
    body = [3, 2, 1]
      .map((depth) => `<div class="ps-ridge ps-ridge-${depth}"></div>`)
      .join("");
  } else {
    const src = imageSource(backdrop, images);
    if (src === undefined) return "";
    body = `<img${attributes({ class: "ps-backdrop", src, alt: "" })}>`;
  }
  return `<div class="ps-part ps-backdrop-layer" data-beat="0" data-from="bottom" aria-hidden="true"><div class="ps-body">${body}</div></div>`;
}

/** One face: text blocks grouped at their anchors, actors nested on their parents. */
function face(
  view: FaceView,
  side: "front" | "back",
  images: Images,
  backdrop: string | undefined,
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
        `<div${attributes({ class: "ps-anchor", "data-place": place, style: layer(blocks[0]?.order ?? 0) })}>${blocks
          .map((b) => block(b, maker))
          .join("")}</div>`,
    )
    .join("");
  return `<div${attributes({
    class: "ps-face",
    "data-face": side,
    "data-removes":
      view.removes.length > 0 ? JSON.stringify(view.removes) : undefined,
  })}>${backdrop !== undefined ? backdropLayer(backdrop, images) : ""}${placed}${roots
    .map((a) => actor(a, children, images, a.on !== undefined))
    .join("")}${threads.map(thread).join("")}</div>`;
}

function screen(
  view: ScreenView | DetailView,
  title: string,
  images: Images,
  options: { backdrop?: string; detailOf?: number; maker?: string },
): string {
  const { backdrop, detailOf, maker } = options;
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
        i === 0 && curtain ? backdrop : undefined,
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
    "data-parent": detailOf,
  })}><div class="ps-flipper">${faces}</div></section>`;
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
  const backdrop = parsed.data.backdrop ?? "ridges";
  const screens = model.screens
    .flatMap((s, index) => [
      screen(s, title, images, {
        backdrop,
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
    "data-paperstage-id": id || undefined,
  })}><style>${paperstageCss}</style><div class="ps-stage">${screens}</div><script type="application/json" class="ps-path">${scriptJson(model.path)}</script></div>`;
}
