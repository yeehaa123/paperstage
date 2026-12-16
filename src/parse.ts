/**
 * The paperstage parser: a markdown outline becomes screens, details, faces and
 * parts, and the path through them. It never throws on content: anything it
 * does not understand is ignored and reported as a warning, so a hand-written
 * file always shows.
 */

export const ROLES = ["claim", "context", "counter"] as const;
export const SCREEN_MOVES = [
  "open",
  "slide-left",
  "slide-right",
  "lift",
  "turn",
  "fold",
  "stay",
] as const;
export const PART_MOVES = [
  "none",
  "fade",
  "drop",
  "pop",
  "slide-left",
  "slide-right",
  "rise",
  "hinge",
  "stomp",
  "wobble",
  "grow",
  "peel",
  "squash",
  "raise",
  "turn",
] as const;
export const ANCHORS = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;
export const SIZES = ["xs", "s", "m", "l", "xl", "full"] as const;
/** The edges a layer slides in from and out to. */
export const SIDES = ["left", "right", "top", "bottom"] as const;
export type Side = (typeof SIDES)[number];
/**
 * How deep a layer stands, furthest first: a scene is built of flats one
 * behind the other, and the two furthest stand in the stage's air.
 */
export const DEPTHS = ["far", "back", "middle", "near", "front"] as const;
export type Depth = (typeof DEPTHS)[number];
/** Where the stage looks: down into the ground, level, or up into the sky. */
export const VIEWS = ["down", "level", "up"] as const;
export type View = (typeof VIEWS)[number];

/** The edge a layer at an anchor slides from: its own side; centred layers rise. */
export function sideOf(place: Anchor): Side {
  if (place.endsWith("left")) return "left";
  if (place.endsWith("right")) return "right";
  if (place === "top") return "top";
  return "bottom";
}

/** An actor's `src` that names an image entity, as opposed to a path or URL. */
export const IMAGE_ID: RegExp = /^[a-z0-9][a-z0-9_-]*$/i;

export type Role = (typeof ROLES)[number];
export type ScreenMove = (typeof SCREEN_MOVES)[number];
export type PartMove = (typeof PART_MOVES)[number];
export type Anchor = (typeof ANCHORS)[number];
export type Size = (typeof SIZES)[number];
/** Percentages from the left and top of a picture or the stage. */
export type Point = [number, number];

interface PartTiming {
  place: Anchor;
  beat: number;
  enter?: PartMove;
  leave?: number;
  exit?: PartMove;
  /** The edge it slides from, when not its anchor's. */
  from?: Side;
  /** It stays on stage when its screen moves on, until removed or cleared. */
  keep?: boolean;
  /** Its plane: it stands behind every layer of a nearer one. */
  depth?: Depth;
}

export interface BlockPart extends PartTiming {
  kind: "block";
  order: number;
  markdown: string;
  heading?: boolean;
  /** Uses the preceding block's row at this place, rather than adding one. */
  replace?: boolean;
  /** Its name, for a later `.remove`. */
  id?: string;
}

export interface ActorPart extends PartTiming {
  kind: "actor";
  order: number;
  src: string;
  alt: string;
  size: Size;
  id?: string;
  on?: string;
  /** Pin the pivot here on the parent, or the level stage if there is none. */
  at?: Point;
  /** Exact share of the parent's width, in percent, instead of a size preset. */
  width?: number;
  /** Keep the picture and its pinned children below the top row of words. */
  fit?: boolean;
  /** Picked out in the stage's accent, with the pictures pinned on it. */
  lit?: boolean;
  pivot?: Anchor | Point;
}

/** A line drawn between two named layers, itself a layer. */
export interface ThreadPart {
  kind: "thread";
  order: number;
  place: Anchor;
  beat: number;
  leave?: number;
  keep?: boolean;
  id?: string;
  /** The names of the two layers it joins. */
  ends: [string, string];
  /** A line of light (a constellation); otherwise it sags like a root. */
  straight?: boolean;
}

export type Part = BlockPart | ActorPart | ThreadPart;

/** A cue that takes a named layer off, on a beat of this face. */
export interface Removal {
  name: string;
  beat: number;
}

/** A patch to a standing picture. Omitted properties retain their values. */
export interface ActorChange {
  name: string;
  beat: number;
  at?: Point;
  width?: number;
  src?: string;
  alt?: string;
}

export interface Face {
  parts: Part[];
  changes?: ActorChange[];
  beats: number;
  removes: Removal[];
}

export interface Screen {
  id: string;
  /** The opening screen can choose a built-in set. Layouts are independent of headings. */
  set?: string;
  layout?: string;
  title: string;
  label: string;
  role: Role;
  move: ScreenMove;
  heading: Anchor | "hidden";
  clear: boolean;
  /** Where the stage looks from this screen on, until another names one. */
  view?: View;
  notes: string[];
  faces: Face[];
  details: Screen[];
}

export interface PathEntry {
  screen: number;
  recall?: true;
}

export interface PaperstageModel {
  screens: Screen[];
  path: PathEntry[];
  warnings: string[];
}

type Attributes = Record<string, string> & { readonly words: string[] };

const DIRECTIVE = /<!--\s*\.([\w-]+)(?::\s*([\s\S]*?))?\s*-->/g;
// A value ends at its own quote, so an apostrophe may stand in double quotes.
const QUOTED = /([\w-]+)=(?:"([^"]*)"|'([^']*)')/g;
const COMMENT = /<!--[\s\S]*?-->/g;

/**
 * A comment opener inside code, masked so no directive scan, comment strip or
 * face split sees it; blocks get it back in their markdown. Code is where a
 * paperstage shows its own syntax.
 */
const MASKED = "\u0000!--";

/** Masks every `<!--` inside fenced code and inline code spans. */
function shieldCode(text: string): string {
  let fenced = false;
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line.replaceAll("<!--", MASKED);
      return line.replace(/`[^`\n]*`/g, (span) =>
        span.replaceAll("<!--", MASKED),
      );
    })
    .join("\n");
}

const unshield = (text: string): string => text.replaceAll(MASKED, "<!--");
const RECALL = /<!--\s*\.recall:\s*([^\s>]+)\s*-->/;

/** Parse `key="value" bare` into its values, bare words set to "true". */
export function parseAttributes(text = ""): Attributes {
  const values: Record<string, string> = {};
  for (const [, key, double, single] of text.matchAll(QUOTED)) {
    const value = double ?? single;
    if (key !== undefined && value !== undefined) values[key] = value;
  }
  const words = text.replace(QUOTED, " ").trim().split(/\s+/).filter(Boolean);
  for (const word of words) values[word] = "true";
  return Object.assign(values, { words });
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/<[^>]+>|[*_`[\]]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "screen"
  );
}

/** A heading's text as a label: emphasis markers dropped. */
export function plainLabel(title: string): string {
  return title.replace(/[*_`]/g, "").trim();
}

function isOneOf<T extends string>(
  allowed: readonly T[],
  value: string,
): value is T {
  return allowed.some((entry) => entry === value);
}

function pick<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
  warnings: string[],
  what: string,
): T {
  if (value === undefined) return fallback;
  if (isOneOf(allowed, value)) return value;
  warnings.push(`Unknown ${what} "${value}", using "${fallback}".`);
  return fallback;
}

function pickOptional<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  warnings: string[],
  what: string,
): T | undefined {
  if (value === undefined) return undefined;
  if (isOneOf(allowed, value)) return value;
  warnings.push(`Unknown ${what} "${value}", using the default.`);
  return undefined;
}

function beatOf(value: string | undefined, warnings: string[]): number {
  if (value === undefined) return 0;
  const n = Number(value);
  if (Number.isInteger(n) && n >= 0) return n;
  warnings.push(`Beat "${value}" is not a whole number, using 0.`);
  return 0;
}

function percent(value: string): number | undefined {
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(value)) return undefined;
  const n = Number(value.slice(0, -1));
  return n <= 100 ? n : undefined;
}

function pointOf(
  value: string,
  warnings: string[],
  what: string,
): Point | undefined {
  const values = value.trim().split(/\s+/).map(percent);
  const [x, y] = values;
  if (values.length === 2 && x !== undefined && y !== undefined) return [x, y];
  warnings.push(
    `Invalid ${what} "${value}"; expected two percentages from 0% to 100%.`,
  );
  return undefined;
}

function geometry(attrs: Attributes, warnings: string[]) {
  const at =
    attrs["at"] === undefined
      ? undefined
      : pointOf(attrs["at"], warnings, "at");
  const width =
    attrs["width"] === undefined ? undefined : percent(attrs["width"]);
  if (attrs["width"] !== undefined && !width)
    warnings.push(
      `Invalid width "${attrs["width"]}"; expected a positive percentage up to 100%.`,
    );
  return { ...(at && { at }), ...(width && { width }) };
}

interface OutlineSection {
  title: string;
  lines: string[];
}
interface OutlineScreen extends OutlineSection {
  details: OutlineSection[];
  /** Started by a `---` line, not a `##` heading. */
  headingless?: boolean;
}
interface Recall {
  name: string;
  line: number;
  after: number;
}

/**
 * Split body lines into curtain + screens (each started by `##`, or by `---`
 * after a blank line) with `###` details, skipping code fences. A `---` right
 * under a line of text is markdown's own heading underline, not a break.
 */
function outline(body: string): {
  curtain: OutlineSection;
  screens: OutlineScreen[];
  recalls: Recall[];
} {
  const curtain: OutlineSection = { title: "", lines: [] };
  const screens: OutlineScreen[] = [];
  const recalls: Recall[] = [];
  let current: OutlineSection = curtain;
  let parent: OutlineScreen | null = null;
  let fenced = false;

  body
    .replace(/\r\n/g, "\n")
    .split("\n")
    .forEach((line, index, lines) => {
      if (line.startsWith("```")) fenced = !fenced;
      const recall = fenced ? null : RECALL.exec(line);
      if (recall?.[1]) {
        recalls.push({
          name: recall[1],
          line: index + 1,
          after: screens.length - 1,
        });
      }
      const previous = index === 0 ? "" : (lines[index - 1] ?? "");
      const brk = !fenced && /^-{3,}\s*$/.test(line) && previous.trim() === "";
      const heading = fenced ? null : /^(#{2,3})\s+(.*)$/.exec(line);
      const title = heading?.[2]?.trim() ?? "";
      if (heading?.[1] === "##" || brk) {
        parent = {
          title,
          lines: [],
          details: [],
          ...(brk && { headingless: true }),
        };
        screens.push(parent);
        current = parent;
      } else if (heading?.[1] === "###" && parent) {
        current = { title, lines: [] };
        parent.details.push(current);
      } else {
        current.lines.push(line);
      }
    });

  return { curtain, screens, recalls };
}

function extractNotes(text: string): { text: string; notes: string[] } {
  const notes: string[] = [];
  const lines = text.split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^>\s*note:/i.test(line)) {
      const note = [line.replace(/^>\s*note:\s*/i, "")];
      while ((lines[i + 1] ?? "").startsWith(">")) {
        i++;
        note.push((lines[i] ?? "").replace(/^>\s?/, ""));
      }
      notes.push(note.join("\n").trim());
    } else {
      kept.push(line);
    }
  }
  return { text: kept.join("\n"), notes };
}

interface PartSettings {
  place: Anchor;
  beat: number;
  enter: PartMove | undefined;
  leave: number | undefined;
  exit: PartMove | undefined;
  from: Side | undefined;
  keep: boolean;
  depth: Depth | undefined;
  id: string | undefined;
}

function timing(settings: PartSettings): PartTiming {
  return {
    place: settings.place,
    beat: settings.beat,
    ...(settings.enter !== undefined && { enter: settings.enter }),
    ...(settings.leave !== undefined && { leave: settings.leave }),
    ...(settings.exit !== undefined && { exit: settings.exit }),
    ...(settings.from !== undefined && { from: settings.from }),
    ...(settings.keep && { keep: true }),
    ...(settings.depth !== undefined && { depth: settings.depth }),
  };
}

/** Split one face of a screen into ordered parts: text blocks and actors. */
function parseFace(
  text: string,
  warnings: string[],
  counter: { next: number },
  isDetail: boolean,
): Face {
  const parts: Part[] = [];
  const removes: Removal[] = [];
  const changes: ActorChange[] = [];
  let settings: PartSettings = {
    place: "center",
    beat: 0,
    enter: undefined,
    leave: undefined,
    exit: undefined,
    from: undefined,
    keep: false,
    depth: undefined,
    id: undefined,
  };
  // Resolve a replacement only once its words arrive. An empty .place must
  // never take the previous line off, nor should an intervening actor do so.
  const last = new Map<Anchor, BlockPart>();
  let replace = false;
  let autoBeat = false;
  let cursor = 0;

  const flush = (until: number): void => {
    const markdown = unshield(
      text.slice(cursor, until).replace(COMMENT, "").trim(),
    );
    if (!markdown) return;
    const block: BlockPart = {
      kind: "block",
      order: counter.next++,
      markdown,
      ...(settings.id !== undefined && { id: settings.id }),
      ...timing(settings),
    };
    if (replace) {
      const prior = last.get(block.place);
      if (isDetail) {
        warnings.push(
          "A detail shows all its words at once; replace was ignored.",
        );
      } else if (!prior) {
        warnings.push(
          `No earlier words at "${block.place}" on this side; replace was ignored.`,
        );
      } else if (!autoBeat && block.beat <= prior.beat) {
        warnings.push(
          `A replacement at "${block.place}" must come after beat ${prior.beat}; replace was ignored.`,
        );
      } else {
        if (autoBeat) settings.beat = block.beat = prior.beat + 1;
        prior.leave = Math.min(prior.leave ?? block.beat, block.beat);
        block.replace = true;
      }
      replace = false;
    }
    last.set(block.place, block);
    parts.push(block);
  };

  for (const match of text.matchAll(DIRECTIVE)) {
    const [whole, name, attrText] = match;
    if (name === "change") {
      flush(match.index);
      cursor = match.index + whole.length;
      // Read the name separately: a perfectly good actor id like "light"
      // or "width" isn't a bare attribute on the change itself.
      const [, target, fields] =
        attrText?.trim().match(/^([^\s=]+)(?:\s+([\s\S]*))?$/) ?? [];
      if (!target || isDetail) {
        warnings.push(
          isDetail
            ? "A detail cannot change the scene; change was ignored."
            : "A change without an actor name was ignored.",
        );
        continue;
      }
      const attrs = parseAttributes(fields);
      const unsupported = Object.keys(attrs).filter(
        (key) => !["at", "width", "src", "alt", "beat", "words"].includes(key),
      );
      if (unsupported.length || attrs.words.length) {
        warnings.push(
          `Change "${target}" accepts only beat, at, width, src and alt; ignored.`,
        );
        continue;
      }
      const pose = geometry(attrs, warnings);
      const src = attrs["src"];
      const alt = attrs["alt"];
      if (!src && alt === undefined && !pose.at && !pose.width) {
        warnings.push(
          `Change "${target}" needs at, width, src or alt; ignored.`,
        );
        continue;
      }
      changes.push({
        name: target,
        beat: beatOf(attrs["beat"], warnings),
        ...pose,
        ...(src && { src }),
        ...(alt !== undefined && { alt }),
      });
      continue;
    }
    if (name === "remove") {
      // <!-- .remove: name beat="1" --> takes a named layer off.
      flush(match.index);
      cursor = match.index + whole.length;
      const attrs = parseAttributes(attrText);
      const target = attrs.words[0];
      if (target)
        removes.push({ name: target, beat: beatOf(attrs["beat"], warnings) });
      else warnings.push("A remove without a layer name was ignored.");
      continue;
    }
    if (name === "thread") {
      // <!-- .thread: from="notes" to="team" --> draws a line between two
      // named layers; it is a layer itself, with beats, keep and an id.
      flush(match.index);
      cursor = match.index + whole.length;
      const attrs = parseAttributes(attrText);
      const from = attrs["from"];
      const to = attrs["to"];
      if (!from || !to) {
        warnings.push("A thread needs from and to; it was ignored.");
        continue;
      }
      parts.push({
        kind: "thread",
        order: counter.next++,
        place: "center",
        beat: beatOf(attrs["beat"], warnings),
        ends: [from, to],
        ...(attrs["leave"] !== undefined && {
          leave: beatOf(attrs["leave"], warnings),
        }),
        ...(attrs["keep"] === "true" && { keep: true }),
        ...(attrs["straight"] === "true" && { straight: true }),
        ...(attrs["id"] !== undefined && { id: attrs["id"] }),
      });
      continue;
    }
    if (name !== "place" && name !== "actor") continue;
    flush(match.index);
    cursor = match.index + whole.length;
    const attrs = parseAttributes(attrText);
    if (name === "place") {
      replace = attrs["replace"] === "true";
      autoBeat = attrs["beat"] === undefined;
    }
    const next: PartSettings = {
      place: pick(
        attrs["place"] ?? attrs.words.find((w) => isOneOf(ANCHORS, w)),
        ANCHORS,
        name === "place" && replace ? settings.place : "center",
        warnings,
        "place",
      ),
      beat: beatOf(attrs["beat"], warnings),
      enter: pickOptional(attrs["enter"], PART_MOVES, warnings, "move"),
      leave:
        attrs["leave"] === undefined
          ? undefined
          : beatOf(attrs["leave"], warnings),
      exit: pickOptional(attrs["exit"], PART_MOVES, warnings, "move"),
      from: pickOptional(attrs["from"], SIDES, warnings, "side"),
      keep: attrs["keep"] === "true",
      depth: pickOptional(attrs["depth"], DEPTHS, warnings, "depth"),
      id: attrs["id"],
    };

    if (name === "place") {
      settings = next;
      continue;
    }
    const src = attrs["src"];
    if (!src) {
      warnings.push("An actor without src was ignored.");
      continue;
    }
    const origin = attrs["pivot"];
    const pivot = origin?.includes("%")
      ? pointOf(origin, warnings, "pivot")
      : pickOptional(origin, ANCHORS, warnings, "pivot");
    const { at, width } = geometry(attrs, warnings);
    const fit = attrs["fit"] === "true";
    const lit = attrs["lit"] === "true";
    const on = attrs["on"];
    if (fit && (!at || on))
      warnings.push(
        "Use fit on a picture pinned to the stage with at, not on another picture; fit was ignored.",
      );
    parts.push({
      kind: "actor",
      order: counter.next++,
      src,
      alt: attrs["alt"] ?? "",
      size: pick(attrs["size"], SIZES, "m", warnings, "size"),
      ...(attrs["id"] !== undefined && { id: attrs["id"] }),
      ...(on !== undefined && { on }),
      ...(fit && at && !on && { fit: true }),
      ...(lit && { lit: true }),
      ...(pivot !== undefined && { pivot }),
      ...(at && { at }),
      ...(width && { width }),
      ...timing(next),
    });
  }
  flush(text.length);

  const beats = Math.max(
    0,
    ...parts.map((part) => Math.max(part.beat, part.leave ?? 0)),
    ...removes.map((removal) => removal.beat),
  );
  return { parts, beats, removes, ...(changes.length && { changes }) };
}

function parseScreen(
  title: string,
  lines: string[],
  warnings: string[],
  isDetail = false,
): Screen {
  let attrs: Record<string, string> = {};
  const source = shieldCode(lines.join("\n"));
  for (const match of source.matchAll(DIRECTIVE)) {
    if (match[1] === "screen") {
      attrs = { ...attrs, ...parseAttributes(match[2]) };
    }
  }

  const { text, notes } = extractNotes(source);
  const [front = "", ...rest] = text.split(/<!--\s*\.back\s*-->/);
  const role = pick(attrs["role"], ROLES, "claim", warnings, "role");
  const move = pick(
    attrs["move"],
    SCREEN_MOVES,
    role === "context" ? "fold" : "open",
    warnings,
    "move",
  );
  const heading =
    attrs["heading"] === "hidden"
      ? "hidden"
      : pick(attrs["heading"], ANCHORS, "center", warnings, "heading place");
  const counter = { next: 0 };
  const faces: Face[] = [];

  if (rest.length && role === "counter") {
    faces.push(parseFace(front, warnings, counter, isDetail));
    faces.push(parseFace(rest.join("\n"), warnings, counter, isDetail));
  } else {
    if (rest.length) {
      warnings.push(
        `"${title}" has a back side but is not a counter; its back is shown after the front.`,
      );
    }
    faces.push(
      parseFace([front, ...rest].join("\n\n"), warnings, counter, isDetail),
    );
  }
  if (role === "counter" && !rest.length) {
    warnings.push(
      `Counter "${title}" has no <!-- .back -->; it does not turn.`,
    );
  }

  const first = faces[0];
  if (first && title && heading !== "hidden") {
    first.parts.unshift({
      kind: "block",
      heading: true,
      order: -1,
      markdown: `${isDetail ? "###" : "##"} ${title}`,
      place: heading,
      beat: 0,
    });
  }

  const view = pickOptional(attrs["view"], VIEWS, warnings, "view");
  const named = attrs["id"];
  return {
    id: named ? slugify(named) : title ? slugify(title) : "curtain",
    ...(attrs["set"] && { set: attrs["set"] }),
    ...(attrs["layout"] && { layout: attrs["layout"] }),
    title,
    label: plainLabel(title),
    role,
    move,
    heading,
    clear: attrs["clear"] === "true",
    ...(view !== undefined && { view }),
    notes,
    faces,
    details: [],
  };
}

const LABEL_WORDS = 7;

/** A headingless screen's label: its first line of words, else its first picture's alt. */
function firstWords(screen: Screen): string {
  const parts = screen.faces.flatMap((face) => face.parts);
  const block = parts.find(
    (part): part is BlockPart => part.kind === "block" && !part.heading,
  );
  const line = block?.markdown
    .split("\n")
    .map((text) => text.trim())
    .find(Boolean);
  if (line) {
    const words = line
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^(?:[#>\-+*]|\d+\.)\s+/, "")
      .replace(/[*_`]/g, "")
      .split(/\s+/)
      .filter(Boolean);
    return words.length > LABEL_WORDS
      ? `${words
          .slice(0, LABEL_WORDS)
          .join(" ")
          .replace(/[,.;:]$/, "")}…`
      : words.join(" ");
  }
  const actor = parts.find((part): part is ActorPart => part.kind === "actor");
  return actor?.alt ?? "";
}

/** Don't add an empty beat for a typo, a picture that has already gone,
 * or one that hasn't entered yet. A turn only keeps earlier scenery. */
function resolveChanges(screens: Screen[], warnings: string[]): void {
  const kept = new Map<string, ActorPart>();
  for (const screen of screens) {
    if (screen.clear) kept.clear();
    for (const face of screen.faces) {
      const actors = face.parts.filter(
        (p): p is ActorPart => p.kind === "actor",
      );
      const standing = (name: string, beat: number) => {
        const removed = face.removes.some(
          (r) => r.name === name && r.beat <= beat,
        );
        return (
          (!removed && kept.has(name)) ||
          actors.some(
            (p) =>
              p.id === name &&
              p.beat <= beat &&
              (p.leave === undefined || p.leave > beat) &&
              !face.removes.some(
                (r) => r.name === name && r.beat > p.beat && r.beat <= beat,
              ),
          )
        );
      };
      if (face.changes) {
        face.changes = face.changes.filter(({ name, beat }) => {
          if (!standing(name, beat)) {
            warnings.push(
              `Change "${name}" has no actor at beat ${beat}; ignored.`,
            );
            return false;
          }
          face.beats = Math.max(face.beats, beat);
          return true;
        });
      }
      for (const { name } of face.removes) kept.delete(name);
      if (face !== screen.faces.at(-1)) continue;
      for (const actor of actors) {
        if (!actor.id || !standing(actor.id, face.beats)) continue;
        const parent = actor.on && kept.get(actor.on);
        if (
          actor.keep ||
          (parent && parent.keep) ||
          screen.role === "context" ||
          screen.move === "stay" ||
          screen.move === "fold"
        )
          kept.set(actor.id, actor);
      }
    }
  }
}

/** Parse a paperstage's body (no frontmatter) into its screens and path. */
export function parsePaperstage(body: string): PaperstageModel {
  const warnings: string[] = [];
  const { curtain, screens, recalls } = outline(body);

  const curtainScreen = parseScreen("", curtain.lines, warnings);
  // A screen without a heading is named after the screen it follows (and so
  // numbered on from it), and labelled by its first words or its picture.
  let followed = curtainScreen;
  const main = screens.map((section) => {
    const screen = parseScreen(section.title, section.lines, warnings);
    screen.details = section.details.map((detail) =>
      parseScreen(detail.title, detail.lines, warnings, true),
    );
    if (section.headingless) {
      if (screen.id === "curtain") screen.id = followed.id;
      screen.label = firstWords(screen) || followed.label;
    } else {
      followed = screen;
    }
    return screen;
  });

  // Unique ids so links stay unambiguous; details are named under their parent.
  const seen = new Map<string, number>([["curtain", 1]]);
  for (const screen of main) {
    const count = seen.get(screen.id) ?? 0;
    seen.set(screen.id, count + 1);
    if (count) screen.id = `${screen.id}-${count + 1}`;
    for (const detail of screen.details) {
      detail.id = `${screen.id}--${detail.id}`;
    }
  }

  const hasCurtain = (curtainScreen.faces[0]?.parts.length ?? 0) > 0;
  const all = hasCurtain ? [curtainScreen, ...main] : main;
  const offset = hasCurtain ? 1 : 0;

  // The path: every screen once, in order, with recalls after the screen they follow.
  const path: PathEntry[] = [];
  const recallsAfter = (index: number): void => {
    for (const recall of recalls.filter((r) => r.after === index)) {
      const target = all.findIndex((s) => s.id === slugify(recall.name));
      if (target === -1) {
        warnings.push(
          `Line ${recall.line}: recall "${recall.name}" names no screen; skipped.`,
        );
      } else if (path.length) {
        path.push({ screen: target, recall: true });
      }
    }
  };
  if (hasCurtain) path.push({ screen: 0 });
  recallsAfter(-1);
  main.forEach((_, i) => {
    path.push({ screen: i + offset });
    recallsAfter(i);
  });

  if (all.some((s) => s.faces.some((f) => f.changes)))
    resolveChanges(all, warnings);

  // A thread or removal must name a layer somewhere in the paperstage.
  const faces = all.flatMap((screen) =>
    [screen, ...screen.details].flatMap((s) => s.faces),
  );
  const names = new Set(
    faces.flatMap((face) => face.parts.flatMap((part) => part.id ?? [])),
  );
  for (const face of faces) {
    for (const part of face.parts) {
      if (part.kind !== "thread") continue;
      const [from, to] = part.ends;
      for (const end of [from, to].filter((name) => !names.has(name))) {
        warnings.push(
          `Thread "${from}" to "${to}": "${end}" names no layer; it will not show.`,
        );
      }
    }
    for (const removal of face.removes.filter((r) => !names.has(r.name))) {
      warnings.push(
        `Remove "${removal.name}" names no layer; it does nothing.`,
      );
    }
  }

  return { screens: all, path, warnings };
}

/** The first `#` heading in a body, if any: a title for a file that states none. */
export function firstHeading(body: string): string | undefined {
  return /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
}
