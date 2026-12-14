import { zipSync, strToU8 } from "fflate";
import { readPaperstage } from "../../src/file";
import {
  parseAttributes,
  parsePaperstage,
  type ActorChange,
  type ActorPart,
  type BlockPart,
} from "../../src/parse";
import { renderPaperstage } from "../../src/render";
import { attachHandles } from "./handles";
import gate from "./gate.md" with { type: "text" };
import sky from "./sky.md" with { type: "text" };

interface Player {
  position: number;
  go(step: number): void;
  markWords(): void;
  destroy(): void;
}
declare global {
  interface Window {
    Paperstage: {
      mount(
        root: Element,
        options: { within: Element; position: number },
      ): Player;
    };
  }
}
const byId = <T extends HTMLElement = HTMLElement>(name: string) =>
  document.getElementById(name) as T;
const host = byId("host");
const caption = byId<HTMLTextAreaElement>("caption");
const replace = byId<HTMLInputElement>("replace");
const piece = byId<HTMLSelectElement>("piece");
const sliders = ["x", "y", "w"].map((key) => byId<HTMLInputElement>(key));
const dialog = document.querySelector("dialog")!;

// Both samples are real, single-screen excerpts. The inspector only edits
// their named captions and pinned pieces. The player sees ordinary Markdown.
function example(source: string, labels: string[], position: number) {
  const model = parsePaperstage(readPaperstage(source).body);
  if (model.warnings.length) throw Error(model.warnings.join("\n"));
  const face = model.screens[0]!.faces[0]!;
  const captions = face.parts.filter(
    (p): p is BlockPart => p.kind === "block" && !p.heading,
  );
  const pieces = face.parts.filter(
    (p): p is ActorPart => p.kind === "actor" && !!p.at,
  );
  return {
    source,
    labels,
    position,
    captions,
    pieces,
    changes: new Map<string, string>(),
    stack: new Set<number>(),
    pins: new Map<string, ActorChange>(),
  };
}
const samples = {
  gate: example(
    gate,
    ["Full sun", "Plant a tree", "In a few years", "This summer", "The canopy"],
    1,
  ),
  sky: example(
    sky,
    ["The forest", "Sightlines", "Other suns", "Light takes time", "Distance"],
    2,
  ),
};
let sample = samples.gate;
let player: Player;
let step = -1;

// A caption is a single line of text, not a way to insert new directives,
// screens or image requests. Empty captions keep their beat while typing.
function line(value: string) {
  return (
    value
      .replace(/\s+/g, " ")
      .trim()
      .replace(
        /^[#=+-]|^\d+[.)](?= )|[<>&_*`~\[\]\\]/g,
        (token) =>
          token.slice(0, -1) + `&#${token.charCodeAt(token.length - 1)};`,
      ) || "&#8203;"
  );
}
const keyFor = (name: string, beat: number) => `${name}:${beat}`;
function markdown() {
  const lines = sample.source.split("\n");
  const pending = new Map(sample.pins);
  lines.forEach((raw, index) => {
    const match = /^<!-- \.(place|actor|change): (.*) -->$/.exec(raw);
    if (!match) return;
    const attrs = parseAttributes(match[2]);
    const id = match[1] === "change" ? attrs.words[0] : attrs["id"];
    if (!id) return;
    if (match[1] === "place") {
      const beat = sample.captions.findIndex((b) => b.id === id);
      if (sample.stack.has(beat))
        lines[index] = raw.replace("replace ", `top beat="${beat}" `);
      const value = sample.changes.get(id);
      if (value !== undefined) {
        let start = index + 1;
        while (lines[start] === "") start++;
        lines[start] = line(value);
      }
    } else {
      const key = keyFor(id, Number(attrs["beat"] ?? 0));
      const pin = pending.get(key);
      if (!pin) return;
      // Adjust the existing direction, preserving the artwork, alt and timing.
      let updated = raw;
      for (const field of ["at", "width"] as const) {
        const value = pin[field];
        if (!value) continue;
        const attr = `${field}="${Array.isArray(value) ? value.join("% ") : value}%"`;
        updated = attrs[field]
          ? updated.replace(`${field}="${attrs[field]}"`, attr)
          : updated.replace(" -->", ` ${attr} -->`);
      }
      lines[index] = updated;
      pending.delete(key);
    }
  });
  // A new pose goes immediately before its caption. Don't freeze fields the
  // author didn't touch: a later width change should inherit earlier moves.
  for (const { name, beat, at, width } of pending.values()) {
    const captionId = sample.captions[beat]!.id;
    const index = lines.findIndex(
      (s) => s.includes(".place:") && s.includes(`id="${captionId}"`),
    );
    const position = at ? ` at="${at[0]}% ${at[1]}%"` : "";
    const size = width ? ` width="${width}%"` : "";
    lines.splice(
      index,
      0,
      `<!-- .change: ${name} beat="${beat}"${position}${size} -->`,
    );
  }
  return lines.join("\n");
}
function cutout(id: string) {
  return host.querySelector<HTMLElement>(`.ps-actor[data-name="${id}"]`)!;
}
const handles = attachHandles({
  select(name) {
    piece.value = name;
    selectPiece(true);
  },
  preview() {
    player.markWords();
    readRulers(cutout(piece.value));
  },
  commit: movePiece,
});
function readRulers(node: HTMLElement) {
  const values = [
    ...node.dataset.at!.split(" ").map(parseFloat),
    parseFloat(node.style.width),
  ];
  sliders.forEach((range, i) => {
    range.value = String(values[i]);
    range.nextElementSibling!.textContent = range.value + "%";
    range.style.setProperty("--progress", range.value + "%");
  });
}
function selectPiece(show = handles.active) {
  const actor = sample.pieces.find((p) => p.id === piece.value)!;
  const node = cutout(piece.value);
  readRulers(node);
  if (show) handles.show(node, piece.selectedOptions[0]!.text);
  byId("scope").textContent =
    actor.beat === step
      ? "Set the starting position"
      : "Changes apply from this beat";
  byId("undo").toggleAttribute(
    "disabled",
    !sample.pins.has(keyFor(piece.value, step)),
  );
  document.querySelector("label[for=w]")!.textContent = actor.fit
    ? "Max width"
    : "Width";
  const parent = sample.pieces.find((p) => p.id === actor.on);
  const children = sample.pieces.filter(
    (p) => p.on === actor.id && p.beat <= step && (p.leave ?? Infinity) > step,
  );
  const relation = parent
    ? `Pinned to ${parent.alt.toLowerCase()}. Position and width are measured on that picture.`
    : children.length
      ? "Everything pinned to this picture moves with it."
      : "Position and width are measured on the stage.";
  byId("help").textContent =
    relation + (actor.fit ? " It shrinks to fit below the words." : "");
}
function inspect() {
  if (step === player.position) return;
  const picked = handles.active ? piece.value : "";
  handles.hide();
  step = sample.position = player.position;
  const block = sample.captions[step]!;
  caption.value = sample.changes.get(block.id!) ?? block.markdown;
  replace.disabled = step === 0;
  replace.checked = step > 0 && !sample.stack.has(step);
  byId("number").textContent =
    `Beat ${String(step + 1).padStart(2, "0")} / ${String(sample.labels.length).padStart(2, "0")}`;
  byId("name").textContent = sample.labels[step]!;
  byId("previous").toggleAttribute("disabled", step === 0);
  byId("next").toggleAttribute("disabled", step === sample.labels.length - 1);
  [...byId("beats").children].forEach((btn, i) =>
    btn.setAttribute("aria-current", i === step ? "step" : "false"),
  );
  const active = sample.pieces
    .filter((p) => host.querySelector(`.is-on[data-name="${p.id}"]`))
    .reverse();
  const previous = piece.value;
  piece.replaceChildren(
    ...active.map(
      (p) =>
        new Option(
          cutout(p.id!).querySelector<HTMLImageElement>(
            ":scope > .ps-body > img:not([hidden])",
          )?.alt || p.alt,
          p.id,
        ),
    ),
  );
  // Lead with the support, so moving it shows the registration immediately.
  const support = active.find((p) => active.some((child) => child.on === p.id));
  piece.value =
    active.find((p) => p.id === picked)?.id ??
    support?.id ??
    active.find((p) => p.id === previous)?.id ??
    active[0]!.id!;
  selectPiece();
}
const navigation = new MutationObserver(inspect);
function render() {
  const { metadata, body } = readPaperstage(markdown());
  const model = parsePaperstage(body);
  if (model.warnings.length) throw Error(model.warnings.join("\n"));
  navigation.disconnect();
  const reselect = handles.active && step === sample.position;
  handles.hide();
  player?.destroy();
  host.innerHTML = renderPaperstage({ ...metadata, model });
  player = window.Paperstage.mount(host.querySelector(".paperstage")!, {
    within: host,
    position: sample.position,
  });
  navigation.observe(host.querySelector(".ps-controls")!, { childList: true });
  inspect();
  if (reselect) selectPiece(true);
}
function open(key: keyof typeof samples) {
  sample = samples[key];
  history.replaceState(null, "", `#${key}`);
  for (const id of Object.keys(samples))
    byId(id).setAttribute("aria-pressed", String(id === key));
  byId("beats").replaceChildren(
    ...sample.labels.map((label, i) => {
      const btn = document.createElement("button");
      btn.textContent = label;
      btn.setAttribute("aria-label", `Beat ${i + 1}: ${label}`);
      btn.onclick = () => player.go(i);
      return btn;
    }),
  );
  step = -1;
  render();
}
byId("gate").onclick = () => open("gate");
byId("sky").onclick = () => open("sky");
byId("previous").onclick = () => player.go(step - 1);
byId("next").onclick = () => player.go(step + 1);
byId("reset").onclick = () => {
  sample.pins.clear();
  sample.stack.clear();
  sample.changes.clear();
  step = -1;
  render();
};
caption.oninput = () => {
  sample.changes.set(sample.captions[step]!.id!, caption.value);
  render();
};
replace.onchange = () => {
  if (replace.checked) sample.stack.delete(step);
  else sample.stack.add(step);
  render();
};
piece.onchange = () => selectPiece(true);
byId("undo").onclick = () => {
  sample.pins.delete(keyFor(piece.value, step));
  render();
  selectPiece(true);
};
function movePiece(edit: Pick<ActorChange, "at" | "width">) {
  const name = piece.value;
  const key = keyFor(name, step);
  sample.pins.set(key, { name, beat: step, ...sample.pins.get(key), ...edit });
  render();
  if (!handles.active) selectPiece(true);
}
for (const slider of sliders)
  slider.oninput = () =>
    movePiece(
      slider.id === "w"
        ? { width: slider.valueAsNumber }
        : { at: [sliders[0]!.valueAsNumber, sliders[1]!.valueAsNumber] },
    );
function play(expanded: boolean) {
  handles.hide();
  document.body.classList.toggle("playing", expanded);
  byId("exit").hidden = !expanded;
  document
    .querySelectorAll<HTMLElement>("header,aside,.tabs,.strip")
    .forEach((el) => (el.inert = expanded));
  (expanded ? host : byId("play")).focus({ preventScroll: true });
}
byId("play").onclick = () => play(true);
byId("exit").onclick = () => play(false);
document.addEventListener("keydown", (event) => {
  if (dialog.open) return;
  if (event.key === "Escape" && document.body.classList.contains("playing"))
    play(false);
  if (
    event.defaultPrevented ||
    host.contains(event.target as Node) ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    (event.target as Element).matches("input,select,textarea")
  )
    return;
  if (["ArrowRight", "ArrowLeft"].includes(event.key)) {
    event.preventDefault();
    player.go(step + (event.key === "ArrowRight" ? 1 : -1));
  }
});
byId("source").onclick = () => {
  byId("text").textContent = markdown();
  byId("status").textContent = "";
  dialog.showModal();
};
byId("dismiss").onclick = () => dialog.close();
byId("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(markdown());
    byId("status").textContent = "Copied.";
  } catch {
    getSelection()?.selectAllChildren(byId("text"));
    byId("status").textContent = "Text selected. Use your keyboard to copy.";
  }
};
byId("save").onclick = async () => {
  const source = markdown();
  const files: Record<string, Uint8Array> = { "scene.md": strToU8(source) };
  byId("save").toggleAttribute("disabled", true);
  try {
    const images = new Set(
      [...source.matchAll(/src="\.\/(art\/[\w.-]+)"/g)].map((m) => m[1]!),
    );
    await Promise.all(
      [...images].map(async (path) => {
        const result = await fetch(path);
        if (!result.ok) throw Error(path);
        files[path] = new Uint8Array(await result.arrayBuffer());
      }),
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([Uint8Array.from(zipSync(files, { level: 0 }))], {
        type: "application/zip",
      }),
    );
    link.download = "paperstage-scene.zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    byId("status").textContent = "Saved scene.md and its artwork.";
  } catch {
    byId("status").textContent =
      "Could not load the artwork. Please try again.";
  } finally {
    byId("save").toggleAttribute("disabled", false);
  }
};
function fromHash() {
  open(location.hash === "#sky" ? "sky" : "gate");
}
window.addEventListener("hashchange", fromHash);
fromHash();
