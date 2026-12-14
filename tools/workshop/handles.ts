import type { ActorChange, Point } from "../../src/parse";

type Edit = Pick<ActorChange, "at" | "width">;
interface Tools {
  select(name: string): void;
  preview(): void;
  commit(edit: Edit): void;
}

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const percent = (n: number, min = 0) =>
  Math.round(clamp(n, min, 100) * 10) / 10;
const wordsBottom = (stage: Element) =>
  parseFloat(getComputedStyle(stage).getPropertyValue("--ps-words-bottom")) ||
  0;
const pair = (value: string) => value.split(" ").map(parseFloat) as Point;

// A transparent corner of the tree must not steal the bench behind it.
// Sample a small neighbourhood so fine lines are still easy to pick up.
// Both examples use same-origin art. The selector also reaches covered pieces.
const probe = document.createElement("canvas");
probe.width = probe.height = 11;
const ink = probe.getContext("2d", { willReadFrequently: true })!;
function pick(x: number, y: number) {
  for (const image of document.elementsFromPoint(x, y)) {
    if (!(image instanceof HTMLImageElement) || !image.naturalWidth) continue;
    const node = image.closest<HTMLElement>(
      ".ps-actor.is-on[data-at][data-name]",
    );
    if (!node) continue;
    const r = image.getBoundingClientRect();
    ink.clearRect(0, 0, 11, 11);
    ink.drawImage(image, 5 + r.x - x, 5 + r.y - y, r.width, r.height);
    const pixels = ink.getImageData(0, 0, 11, 11).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! > 48) return node;
  }
  return null;
}

export function attachHandles(tools: Tools) {
  const board = document.getElementById("board")!;
  const host = document.getElementById("host")!;
  const guides = document.getElementById("guides")!;
  const bounds = document.getElementById("bounds")!;
  const dot = document.getElementById("pivot")!;
  const grip = document.getElementById("grip")!;
  const corner = document.getElementById("resize")!;
  let selected: HTMLElement | null = null;
  let pivot: Point = [50, 50];
  let label = "";
  let drag: {
    pointer: number;
    stage: DOMRect;
    update(event: PointerEvent): void;
    restore(): void;
    edit?: Edit;
  } | null = null;

  // The frame is outside the player so it can't affect layout, get covered
  // by a foreground layer, or inherit a cutout's animation or filter.
  function frame() {
    if (!selected || guides.hidden) return;
    const stage = board.getBoundingClientRect();
    const box = selected.getBoundingClientRect();
    const x = box.left - stage.left,
      y = box.top - stage.top;
    const right = x + box.width;
    bounds.style.left = `${x}px`;
    bounds.style.top = `${y}px`;
    bounds.style.width = `${box.width}px`;
    bounds.style.height = `${box.height}px`;
    dot.style.left = `${x + (box.width * pivot[0]) / 100}px`;
    dot.style.top = `${y + (box.height * pivot[1]) / 100}px`;
    // Keep a usable corner inside the stage even on partly cropped artwork.
    if (!drag)
      corner.classList.toggle(
        "left",
        x > 20 && (right > stage.width - 20 || pivot[0] > 50),
      );
    const left = corner.classList.contains("left");
    const gap = Math.max(0, 28 - box.width / 2);
    const cx = clamp(left ? x - gap : right + gap, 16, stage.width - 16);
    const cy = clamp(y, 16, stage.height - 16);
    corner.style.left = `${cx}px`;
    corner.style.top = `${cy}px`;
    const w = grip.offsetWidth;
    const min = left && cx + 24 + w < stage.width - 4 ? cx + 24 : 4;
    const max = !left && cx - 24 > w + 4 ? cx - 24 : stage.width - 4;
    const gx = clamp(left ? right - w : x, min, max - w);
    const beside = gx >= cx + 24 || gx + w <= cx - 24;
    const ceiling = wordsBottom(host.querySelector(".ps-stage")!) + 3;
    let gy = cy - (beside ? 14 : 56);
    if (gy < ceiling) {
      const below = y + box.height + 6;
      if (below < stage.height - 34) gy = below;
      else gy = beside ? ceiling : Math.max(ceiling, cy + 24);
    }
    grip.style.left = `${gx}px`;
    grip.style.top = `${clamp(gy, 4, stage.height - 34)}px`;
  }
  const observer = new ResizeObserver(frame);
  function show(node: HTMLElement, title: string) {
    observer.disconnect();
    // The resting pose is the one being edited, even if a move was still
    // playing when the user grabbed the piece or picked it in the list.
    for (const a of host.getAnimations({ subtree: true })) {
      if (
        a.playState === "running" &&
        Number.isFinite(a.effect?.getComputedTiming().endTime)
      )
        a.finish();
    }
    selected = node;
    label = grip.textContent = title;
    const origin = node.dataset.pivot;
    pivot =
      !origin || origin === "center"
        ? [50, 50]
        : origin === "bottom"
          ? [50, 100]
          : pair(origin);
    guides.hidden = false;
    observer.observe(host);
    observer.observe(node);
    const parent = node.parentElement!.closest(".ps-actor");
    if (parent) observer.observe(parent);
    frame();
    // A freshly mounted player may finish laying out the stage frame after
    // our resize observer. Its pin can shift without a change in image size.
    requestAnimationFrame(frame);
  }
  function end(save: boolean) {
    if (!drag) return;
    const last = drag;
    drag = null;
    if (board.hasPointerCapture(last.pointer))
      board.releasePointerCapture(last.pointer);
    board.classList.remove("sizing", "moving");
    grip.textContent = label;
    last.restore();
    if (save && last.edit) tools.commit(last.edit);
    else frame();
  }
  function hide() {
    end(false);
    observer.disconnect();
    selected = null;
    guides.hidden = true;
  }

  // Capture on the stable work table, before a tap or swipe reaches the
  // guest's navigation. During Play the guest takes all of its usual input.
  board.addEventListener(
    "pointerdown",
    (event) => {
      if (document.body.classList.contains("playing")) return;
      event.stopPropagation();
      if (drag || event.button !== 0 || !event.isPrimary) return;
      const target = event.target as Element;
      const resize = corner.contains(target);
      const node =
        resize || grip.contains(target)
          ? selected
          : pick(event.clientX, event.clientY);
      if (!node) return hide();
      event.preventDefault();
      host.focus({ preventScroll: true });
      tools.select(node.dataset.name!);
      const support =
        node.parentElement!.closest(".ps-actor") ??
        host.querySelector(".ps-stage")!;
      const space = support.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      if (!space.width || !space.height || !box.width) return;
      const original = node.style.cssText;
      const maxWidth = parseFloat(node.style.width);
      const at = node.dataset.at!;
      const [x, y] = pair(at);
      const vx =
        box.width *
        ((corner.classList.contains("left") ? 0 : 1) - pivot[0] / 100);
      const vy = (-box.height * pivot[1]) / 100;
      // Never drag a fitted support entirely into the area reserved for text.
      const minY = node.hasAttribute("data-fit")
        ? Math.min(y, (100 * (wordsBottom(support) + 32)) / space.height)
        : 0;
      board.setPointerCapture(event.pointerId);
      board.classList.add(resize ? "sizing" : "moving");
      drag = {
        pointer: event.pointerId,
        stage: board.getBoundingClientRect(),
        restore() {
          node.style.cssText = original;
          node.dataset.at = at;
          tools.preview();
        },
        update(e) {
          const dx = e.clientX - event.clientX,
            dy = e.clientY - event.clientY;
          if (Math.hypot(dx, dy) < 3) {
            if (this.edit) {
              delete this.edit;
              grip.textContent = label;
              this.restore();
              frame();
            }
            return;
          }
          // Preview just the live wrapper, without remounting the player per
          // pointer event. Only a completed gesture writes a Markdown edit.
          if (resize) {
            // Project onto the pin-to-corner diagonal. Start at the actual
            // fitted width, not the nominal maximum that may be much larger.
            const scale = 1 + (dx * vx + dy * vy) / (vx * vx + vy * vy);
            // An outward pull on a capped piece mustn't lower its maximum.
            const start =
              scale > 1 ? maxWidth : (100 * box.width) / space.width;
            const width = percent(start * scale, 1);
            if (width === maxWidth) delete this.edit;
            else this.edit = { width };
            node.style.width = `${width}%`;
            grip.textContent = `${node.hasAttribute("data-fit") ? "Max " : ""}${width}%`;
          } else {
            const nx = percent(x + (dx * 100) / space.width);
            const ny = percent(y + (dy * 100) / space.height, minY);
            if (nx === x && ny === y) delete this.edit;
            else this.edit = { at: [nx, ny] };
            node.dataset.at = grip.textContent = `${nx}% ${ny}%`;
            node.style.left = `${nx}%`;
            node.style.top = `${ny}%`;
          }
          tools.preview();
          frame();
        },
      };
    },
    true,
  );
  board.addEventListener("pointermove", (e) => {
    if (drag?.pointer === e.pointerId) drag.update(e);
  });
  board.addEventListener("pointerup", (e) => {
    if (drag?.pointer === e.pointerId) {
      drag.update(e);
      end(true);
    }
  });
  for (const name of ["pointercancel", "lostpointercapture"] as const)
    board.addEventListener(name, (e) => {
      if (drag?.pointer === e.pointerId) end(false);
    });
  window.addEventListener("blur", () => end(false));
  window.addEventListener("resize", () => {
    if (!drag) return;
    const rect = board.getBoundingClientRect();
    if (rect.width !== drag.stage.width || rect.height !== drag.stage.height)
      end(false);
  });
  host.addEventListener(
    "keydown",
    (event) => {
      if (guides.hidden || document.body.classList.contains("playing")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (drag) end(false);
        else hide();
      } else if (drag) end(false);
    },
    true,
  );
  return {
    show,
    hide,
    get active() {
      return !guides.hidden;
    },
  };
}
