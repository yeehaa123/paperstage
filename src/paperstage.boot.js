/**
 * Paperstage renderer, served at /scripts/paperstage.js on routes that render the
 * paperstage-detail template. The page reads as an outline without it; it turns
 * the outline into the live paperstage: layers that slide in from the edge they
 * are attached to, stack at their anchor with the newest in front, and come
 * off one by one, revealing what stands behind.
 *
 * Plain DOM and the Web Animations API.
 */
(() => {
  "use strict";

  const FRAME_MS = 83;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Each move is an entrance, from "not there" to "in place"; an exit plays a
  // move in reverse. All but `fade` are stepped at about 12 frames a second.
  const MOVES = {
    none: { duration: 0, frames: [{ opacity: 0 }, { opacity: 1 }] },
    fade: {
      duration: 350,
      smooth: true,
      frames: [{ opacity: 0 }, { opacity: 1 }],
    },
    drop: {
      duration: 750,
      frames: [
        { opacity: 0, transform: "translateY(-120vh) rotate(-10deg)" },
        {
          opacity: 1,
          transform: "translateY(-110vh) rotate(-10deg)",
          offset: 0.04,
        },
        { transform: "translateY(0) rotate(5deg)", offset: 0.6 },
        { transform: "translateY(-7%) rotate(-2deg)", offset: 0.8 },
        { opacity: 1, transform: "translateY(0) rotate(0deg)" },
      ],
    },
    pop: {
      duration: 420,
      frames: [
        { opacity: 0, transform: "scale(0)" },
        { opacity: 1, transform: "scale(1.25)", offset: 0.55 },
        { transform: "scale(0.92)", offset: 0.8 },
        { opacity: 1, transform: "scale(1)" },
      ],
    },
    "slide-left": {
      duration: 800,
      frames: [
        { opacity: 1, transform: "translateX(120vw) rotate(4deg)" },
        { transform: "translateX(-6%) rotate(-3deg)", offset: 0.75 },
        { opacity: 1, transform: "translateX(0) rotate(0deg)" },
      ],
    },
    "slide-right": {
      duration: 800,
      frames: [
        { opacity: 1, transform: "translateX(-120vw) rotate(-4deg)" },
        { transform: "translateX(6%) rotate(3deg)", offset: 0.75 },
        { opacity: 1, transform: "translateX(0) rotate(0deg)" },
      ],
    },
    rise: {
      duration: 750,
      frames: [
        { opacity: 1, transform: "translateY(120vh)" },
        { transform: "translateY(-5%)", offset: 0.75 },
        { opacity: 1, transform: "translateY(0)" },
      ],
    },
    hinge: {
      duration: 800,
      pivot: "bottom-left",
      frames: [
        { opacity: 1, transform: "rotate(0deg)" },
        { transform: "rotate(-112deg)", offset: 0.6 },
        { transform: "rotate(-92deg)", offset: 0.8 },
        { opacity: 1, transform: "rotate(-100deg)" },
      ],
    },
    stomp: {
      duration: 650,
      pivot: "bottom",
      frames: [
        { opacity: 1, transform: "translateY(-130vh) scale(1, 1)" },
        { transform: "translateY(0) scale(1, 1)", offset: 0.45 },
        { transform: "translateY(0) scale(1.12, 0.82)", offset: 0.58 },
        { transform: "translateY(-4%) scale(0.97, 1.04)", offset: 0.75 },
        { opacity: 1, transform: "translateY(0) scale(1, 1)" },
      ],
    },
    wobble: {
      duration: 420,
      loop: [
        { transform: "rotate(-4deg)" },
        { transform: "rotate(4deg)" },
        { transform: "rotate(-4deg)" },
      ],
      frames: [
        { opacity: 0, transform: "scale(0)" },
        { opacity: 1, transform: "scale(1.2)", offset: 0.6 },
        { opacity: 1, transform: "scale(1)" },
      ],
    },
    grow: {
      duration: 900,
      steps: 6,
      frames: [
        { opacity: 1, transform: "scale(0)" },
        { opacity: 1, transform: "scale(1)" },
      ],
    },
    peel: {
      duration: 700,
      pivot: "left",
      frames: [
        {
          opacity: 1,
          clipPath: "inset(0 100% 0 0)",
          transform: "rotate(-4deg)",
        },
        { opacity: 1, clipPath: "inset(0 0% 0 0)", transform: "rotate(0deg)" },
      ],
    },
    squash: {
      duration: 500,
      pivot: "bottom",
      frames: [
        { opacity: 1, transform: "scale(1.35, 0.03)" },
        { transform: "scale(0.9, 1.15)", offset: 0.6 },
        { opacity: 1, transform: "scale(1, 1)" },
      ],
    },
  };

  // Puppet joints: a piece drawn in its raised pose swings up into it.
  MOVES.raise = {
    duration: 900,
    pivot: "center",
    frames: [
      { opacity: 1, transform: "rotate(58deg)" },
      { transform: "rotate(-8deg)", offset: 0.75 },
      { opacity: 1, transform: "rotate(0deg)" },
    ],
  };
  // A piece drawn facing one way turns round to face it.
  MOVES.turn = {
    duration: 500,
    steps: 5,
    frames: [
      { opacity: 1, transform: "scaleX(-1)" },
      { opacity: 1, transform: "scaleX(1)" },
    ],
  };

  /** The presenter view's page: the player fills it in and drives it. */
  const PRESENTER_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Presenter</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: 1.25rem;
    padding: 1.25rem 1.5rem;
    background: #141416;
    color: #f4f0e6;
    font: 1.05rem/1.45 system-ui, sans-serif;
  }
  header, footer { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
  .pp-timer { font: 600 2.6rem/1 ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  .pp-timer.is-paused { opacity: 0.5; }
  .pp-clock { margin-left: auto; font-size: 1.4rem; opacity: 0.7; font-variant-numeric: tabular-nums; }
  main { display: grid; grid-template-columns: 2fr 1fr; gap: 1.5rem; min-height: 0; }
  section, aside { min-height: 0; overflow: auto; }
  .pp-kicker { margin: 0 0 0.3rem; font-size: 0.8rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; }
  .pp-now-label { margin: 0; font-size: 2rem; line-height: 1.15; }
  .pp-where { margin: 0.35rem 0 1.25rem; opacity: 0.7; }
  .pp-notes { font-size: 1.5rem; line-height: 1.45; }
  .pp-notes.is-empty { opacity: 0.45; font-style: italic; }
  .pp-notes p { margin: 0 0 0.8em; }
  .pp-notes .ps-note + .ps-note { border-top: 1px solid #3a3a40; padding-top: 0.8em; }
  aside { border-left: 1px solid #3a3a40; padding-left: 1.5rem; }
  .pp-next-label { margin: 0; font-size: 1.5rem; line-height: 1.2; color: #ff9ad5; }
  .pp-then { margin: 0.6rem 0 0; opacity: 0.7; }
  button {
    font: inherit; color: inherit; background: #26262b; border: 1px solid #3a3a40;
    border-radius: 0.4rem; padding: 0.5rem 1rem; cursor: pointer;
  }
  button:focus-visible { outline: 2px solid #f4f0e6; outline-offset: 3px; }
  button:disabled { opacity: 0.35; cursor: default; }
  .pp-next { background: #ff48b0; border-color: #ff48b0; color: #141416; }
  .pp-keys { margin-left: auto; font-size: 0.85rem; opacity: 0.55; }
  @media (max-width: 700px) {
    main { grid-template-columns: 1fr; }
    aside { border-left: 0; padding-left: 0; border-top: 1px solid #3a3a40; padding-top: 1rem; }
  }
</style>
</head>
<body>
<header>
  <span class="pp-timer" aria-label="Time since the view opened">0:00</span>
  <button type="button" class="pp-pause">Pause</button>
  <button type="button" class="pp-reset">Reset</button>
  <span class="pp-clock"></span>
</header>
<main>
  <section>
    <p class="pp-kicker">Now</p>
    <h1 class="pp-now-label"></h1>
    <p class="pp-where"></p>
    <div class="pp-notes"></div>
  </section>
  <aside>
    <p class="pp-kicker">Next</p>
    <p class="pp-next-label"></p>
    <p class="pp-then"></p>
  </aside>
</main>
<footer>
  <button type="button" class="pp-prev" aria-label="Back">←</button>
  <button type="button" class="pp-next">Next →</button>
  <span class="pp-keys">← → move · ↓ ↑ details · the stage follows</span>
</footer>
</body>
</html>`;

  /** Whether parts move smoothly instead of in stop-motion steps: the stage's `--ps-motion`. */
  let smoothMoves = false;

  /**
   * A stage's switches, read from its stylesheet: a stage is a rule
   * `.paperstage[data-stage="name"]` that sets the `--ps-*` tokens and these,
   * so a site's theme can define one. Unset, they are the paper stage's.
   */
  function readSwitches(root) {
    const style = getComputedStyle(root);
    const value = (name) => style.getPropertyValue(name).trim();
    return {
      stage: value("--ps-stage"),
      smooth: value("--ps-motion") === "smooth",
      dark: value("--ps-pushed-back") === "dark",
      fade: value("--ps-pushed-back") === "fade",
      lamp: value("--ps-spotlight") === "on",
      set: value("--ps-flats") === "on",
    };
  }
  const SMOOTH = "cubic-bezier(0.22, 1, 0.36, 1)";

  const ORIGINS = {
    "top-left": "0% 0%",
    top: "50% 0%",
    "top-right": "100% 0%",
    left: "0% 50%",
    center: "50% 50%",
    right: "100% 50%",
    "bottom-left": "0% 100%",
    bottom: "50% 100%",
    "bottom-right": "100% 100%",
  };

  // The height above a pin, in units of the picture's width. Measure the
  // drawings, not their moving bodies, including pictures on later beats.
  // All descendants use their immediate parent's coordinate system.
  const fractionY = (pair) => parseFloat(pair.split(" ")[1]) / 100;
  const poses = new WeakMap();
  function abovePin(
    node,
    image = node.querySelector(":scope > .ps-body > img:not([hidden])"),
    measured = new Map(),
  ) {
    if (!image?.naturalWidth) return 0;
    if (measured.has(image)) return measured.get(image);
    const ratio = image.naturalHeight / image.naturalWidth;
    const pivot = node.dataset.pivot || "center";
    const top = fractionY(ORIGINS[pivot] || pivot) * ratio;
    let reach = top;
    for (const child of node.querySelectorAll(
      ":scope > .ps-body > .ps-actor",
    )) {
      // A sapling and the mature tree it becomes reserve the same ground.
      for (const pose of poses.get(child) || [pictureOf(child)]) {
        if (!pose.at) continue;
        const width = pose.width
          ? parseFloat(pose.width) / 100
          : child.offsetWidth / Math.max(1, node.offsetWidth);
        const pin = top - fractionY(pose.at) * ratio;
        reach = Math.max(
          reach,
          pin + width * abovePin(child, pose.image, measured),
        );
      }
    }
    measured.set(image, reach);
    return reach;
  }

  function pictureOf(node) {
    const image = node.querySelector(":scope > .ps-body > img:not([hidden])");
    return {
      at: node.dataset.at,
      width: node.style.width,
      image,
      alt: image?.alt || "",
    };
  }

  // Change the existing wrapper in place. Named children, filters, depth,
  // the animation pivot and thread endpoints all stay on that same layer.
  function poseActor(layer, pose) {
    const { node, body } = layer;
    if (pose.image !== layer.pose.image) {
      if (layer.pose.image) layer.pose.image.hidden = true;
      if (pose.image) {
        pose.image.hidden = false;
        body.prepend(pose.image);
      }
    }
    if (pose.image) pose.image.alt = pose.alt;
    node.style.width = pose.width;
    if (pose.at !== layer.pose.at) {
      layer.pinned = !!pose.at;
      if (pose.at) {
        const [x, y] = pose.at.split(" ");
        const pivot = layer.pivot || "center";
        const [px, py] = (ORIGINS[pivot] || pivot).split(" ");
        node.dataset.at = pose.at;
        node.style.inset = "auto";
        node.style.left = x;
        node.style.top = layer.parent
          ? y
          : `calc(var(--ps-frame-top,0px) + var(--ps-stage-h,100%) * ${fractionY(pose.at)})`;
        node.style.transform = `translate(-${px}, -${py})`;
      } else {
        delete node.dataset.at;
        node.style.inset = "";
        node.style.transform = "";
      }
    }
    layer.pose = pose;
  }

  // Relative to the support so that moving a whole group and a child on the
  // same beat doesn't make the child travel twice. Ignore the camera's pan.
  function poseBox(layer, world) {
    const r = layer.node.getBoundingClientRect();
    const base = (layer.parent?.node || world).getBoundingClientRect();
    const w = base.width || 1,
      h = base.height || 1;
    return {
      x: (r.left + r.width / 2 - base.left) / w,
      y: (r.top + r.height / 2 - base.top) / h,
      width: r.width / w,
      height: r.height / h,
      w,
      h,
    };
  }

  function easingFor(move) {
    if (move.smooth) return "ease-out";
    const steps =
      move.steps || Math.max(2, Math.round(move.duration / FRAME_MS));
    return `steps(${steps}, end)`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function moveOf(name) {
    return MOVES[name] || MOVES.none;
  }

  function number(value) {
    return value === undefined ? undefined : Number(value);
  }

  const ASK_PATH = "/paperstage/answer";
  const SLIDE_IN_MS = 850;
  const SLIDE_OUT_MS = 650;
  const SLIDE_IN = "cubic-bezier(0.22, 1, 0.36, 1)";
  const SLIDE_OUT = "cubic-bezier(0.55, 0, 0.75, 0.1)";
  const STAGGER_MS = 90;
  // How far the wheel must turn to move a step, in pixels (a mouse's notch is
  // about 100), and how long it must rest before the next.
  const WHEEL_STEP = 50;
  const WHEEL_REST_MS = 250;
  const TURN_MS = 380;
  const THREAD_MS = 1700;
  const THREAD_BACK_MS = 900;
  const THREAD_EASE = "cubic-bezier(0.45, 0, 0.25, 1)";
  const SVG_NS = "http://www.w3.org/2000/svg";
  /** Each depth is a plane: a layer stands behind every layer of a nearer one. */
  const DEPTH_Z = {
    far: 0,
    back: 200000,
    middle: 400000,
    near: 600000,
    front: 800000,
  };
  /** How far the world moves for a view, as a share of the stage's height. */
  const VIEW_SHIFT = { down: -0.25, level: 0, up: 0.15 };
  const OFFSTAGE = {
    left: "translate3d(-105vw, 0, 0)",
    right: "translate3d(105vw, 0, 0)",
    top: "translate3d(0, -105vh, 0)",
    bottom: "translate3d(0, 105vh, 0)",
  };

  /** The edge a layer at an anchor slides from: its own side; centred layers rise. */
  function sideOf(place) {
    if (!place) return "bottom";
    if (place.endsWith("left")) return "left";
    if (place.endsWith("right")) return "right";
    if (place === "top") return "top";
    return "bottom";
  }

  /** A layer as the page states it in its data attributes. */
  function readLayer(node, order) {
    const parentNode = node.parentElement
      ? node.parentElement.closest(".ps-actor")
      : null;
    // An actor names its anchor; a block takes its anchor's.
    const anchorNode = node.closest(".ps-anchor");
    const place =
      node.dataset.place || (anchorNode ? anchorNode.dataset.place : "bottom");
    const kind = node.classList.contains("ps-thread")
      ? "thread"
      : node.classList.contains("ps-actor")
        ? "actor"
        : "block";
    const body = node.querySelector(":scope > .ps-body");
    let ends;
    if (kind === "thread") {
      try {
        ends = JSON.parse(node.dataset.ends || "[]");
      } catch {
        ends = [];
      }
      // A main strand, a finer one beside it and two tendrils, laid later.
      if (body && !body.querySelector("svg")) {
        const svg = document.createElementNS(SVG_NS, "svg");
        for (const strand of ["main", "fine", "tendril", "tendril"]) {
          const path = document.createElementNS(SVG_NS, "path");
          path.setAttribute("class", `ps-strand ps-${strand}`);
          path.setAttribute("pathLength", "1");
          svg.append(path);
        }
        body.append(svg);
      }
    }
    return {
      node,
      body,
      kind,
      ends,
      straight: node.hasAttribute("data-straight"),
      heading: node.classList.contains("ps-heading"),
      depth: node.dataset.depth,
      size: node.dataset.size,
      pinned: node.hasAttribute("data-at"),
      onName: node.dataset.on,
      anchor: node.closest(".ps-anchor"),
      parentNode,
      place,
      order,
      beat: number(node.dataset.beat) || 0,
      leave: number(node.dataset.leave),
      enter: node.dataset.enter,
      exit: node.dataset.exit,
      pivot: node.dataset.pivot,
      from: node.dataset.from,
      keep: node.hasAttribute("data-keep"),
      name: node.dataset.name,
      state: "init",
      rank: 0,
    };
  }

  function readFaces(screenNode) {
    return [
      ...screenNode.querySelectorAll(":scope > .ps-flipper > .ps-face"),
    ].map((face) => {
      let removes = [];
      try {
        removes = JSON.parse(face.dataset.removes || "[]");
      } catch {
        removes = [];
      }
      const layers = [...face.querySelectorAll(".ps-part")].map(readLayer);
      const changes = [...face.querySelectorAll(":scope > [data-change]")];
      // A child actor belongs to the layer it is on.
      for (const layer of layers) {
        if (layer.parentNode)
          layer.parent = layers.find((l) => l.node === layer.parentNode);
      }
      return {
        layers,
        removes,
        changes,
        beats: Math.max(
          0,
          ...changes.map((cue) => number(cue.dataset.beat) || 0),
          ...layers.map((l) => Math.max(l.beat, l.leave || 0)),
          ...removes.map((r) => r.beat || 0),
        ),
      };
    });
  }

  /** Move a layer on or off: slide from its edge, its own move, or a counter's turn. */
  /**
   * Keeps the address in step with the paperstage, where the page has one: a
   * sandboxed frame (about:srcdoc) has no address to keep, and plays on.
   */
  function remember(url) {
    try {
      history.replaceState(null, "", url);
    } catch {
      // No address to keep.
    }
  }

  function setLayer(layer, target, animate, delay, turn) {
    if (layer.state === target || !layer.body) return;
    const motion = animate && layer.state !== "init" && !reducedMotion.matches;
    layer.state = target;
    const body = layer.body;
    for (const animation of body.getAnimations()) animation.cancel();
    const on = target === "on";
    layer.node.classList.toggle("is-on", on);

    // A thread draws itself stroke by stroke and withdraws the same way. Its
    // strands show it or hide it; its body is never hidden.
    if (layer.kind === "thread") {
      body.style.visibility = "visible";
      const strands = [...body.querySelectorAll("path")];
      strands.forEach((path, i) => {
        for (const animation of path.getAnimations()) animation.cancel();
        path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: motion ? (on ? THREAD_MS : THREAD_BACK_MS) : 0,
          delay: motion
            ? delay + (on ? i * 260 : (strands.length - i) * 80)
            : 0,
          easing: THREAD_EASE,
          fill: "both",
          direction: on ? "normal" : "reverse",
        });
      });
      return;
    }

    // A child that comes with its parent moves with it.
    if (
      layer.parent &&
      layer.beat === layer.parent.beat &&
      !layer.enter &&
      on
    ) {
      body.animate([{ transform: "none", visibility: "visible" }], {
        duration: 0,
        fill: "forwards",
      });
      return;
    }

    if (turn) {
      // An offstage fade can have finished at opacity zero before the turn.
      const frames = [
        {
          transform: "scaleX(1) skewY(0deg)",
          opacity: 1,
          visibility: "visible",
        },
        {
          transform: "scaleX(0.04) skewY(-2deg)",
          opacity: 1,
          visibility: "visible",
        },
      ];
      body.style.transformOrigin = "50% 50%";
      body.animate(on ? frames.slice().reverse() : frames, {
        duration: motion ? TURN_MS : 0,
        delay: motion && on ? TURN_MS : 0,
        easing: "steps(5, end)",
        fill: "both",
      });
      if (!on)
        body.animate([{ visibility: "hidden" }], {
          duration: 0,
          delay: motion ? TURN_MS : 0,
          fill: "forwards",
        });
      return;
    }

    const named = on ? layer.enter : layer.exit || layer.enter;
    if (named && named !== "none" && MOVES[named]) {
      const move = MOVES[named];
      const pivot = layer.pivot || move.pivot || "center";
      body.style.transformOrigin = ORIGINS[pivot] || pivot;
      const animation = body.animate(move.frames, {
        duration: motion ? move.duration : 0,
        delay: motion ? delay : 0,
        easing: smoothMoves ? SMOOTH : easingFor(move),
        fill: "both",
        direction: on ? "normal" : "reverse",
      });
      // A move's frames say nothing of visibility: shown while it plays on,
      // hidden once it has played off.
      if (!on && motion)
        body.animate([{ visibility: "visible" }, { visibility: "visible" }], {
          duration: move.duration + delay,
        });
      body.animate([{ visibility: on ? "visible" : "hidden" }], {
        duration: 0,
        delay: motion && !on ? move.duration + delay : 0,
        fill: "forwards",
      });
      if (on && move.loop && !reducedMotion.matches) {
        animation.finished
          .then(() => {
            if (layer.state !== "on") return;
            body.animate(move.loop, {
              duration: 700,
              iterations: Infinity,
              easing: "steps(4, end)",
              composite: "add",
            });
          })
          .catch(() => {});
      }
      return;
    }

    const offstage = {
      transform: OFFSTAGE[layer.from || sideOf(layer.place)],
      visibility: "visible",
    };
    const onstage = {
      transform: "translate3d(0, 0, 0)",
      visibility: "visible",
    };
    body.animate(on ? [offstage, onstage] : [onstage, offstage], {
      duration: motion ? (on ? SLIDE_IN_MS : SLIDE_OUT_MS) : 0,
      delay: motion ? delay : 0,
      easing: on ? SLIDE_IN : SLIDE_OUT,
      fill: "both",
    });
    if (!on)
      body.animate([{ visibility: "hidden" }], {
        duration: 0,
        delay: motion ? SLIDE_OUT_MS + delay : 0,
        fill: "forwards",
      });
  }

  /**
   * How far back a layer stands: 0 in front. `stacked` is how far back it
   * stands in its own stack, the rest is a detail or a recall before it.
   */
  function setRank(layer, rank, animate, dark, fade, stacked = rank) {
    if (layer.rank === rank && layer.stacked === stacked) return;
    if (!layer.body) return;
    layer.rank = rank;
    layer.stacked = stacked;
    const style = layer.body.style;
    // Words behind others in their stack rise out of their way, by a share
    // of the stage (a printed page is its own stage). Behind a detail they
    // stay where they are: the detail stands in front, and a heading at the
    // top would rise off it.
    const rise = (share) =>
      stacked && layer.kind === "block" ? `0 ${-stacked * share}cqh` : "";
    style.transition = animate && !reducedMotion.matches ? "" : "none";
    layer.node.classList.toggle("is-back", rank > 0);
    if (fade) {
      // As on a print: a layer behind keeps its place and its hue, with
      // less ink; words behind still rise out of the way.
      const text = layer.kind === "block";
      style.scale = "";
      style.translate = rise(9);
      style.filter = rank
        ? `opacity(${Math.max(text ? 0.2 : 0.45, 1 - rank * (text ? 0.5 : 0.25))})`
        : "";
      return;
    }
    if (dark) {
      // What is lit is what matters now: a layer behind stays where it is
      // and goes dark; words behind still rise out of the way.
      const text = layer.kind === "block";
      style.scale = rank && !text ? String(1 - Math.min(rank, 3) * 0.03) : "";
      style.translate = rise(9);
      style.filter = rank
        ? text
          ? `opacity(${Math.max(0.18, 1 - rank * 0.55)})`
          : `brightness(${Math.max(0.16, 0.42 - (rank - 1) * 0.12)}) saturate(0.5)`
        : "";
      return;
    }
    // Text behind rises clearly above the front line, smaller and fainter,
    // so a stack of lines reads one behind the other; a cut-out behind
    // shrinks, dims and rises a little.
    const text = layer.kind === "block";
    style.scale = rank
      ? String(Math.max(0.55, 1 - rank * (text ? 0.12 : 0.08)))
      : "";
    style.translate =
      rank && !text ? `0 ${-rank * 1.6}cqh` : rise(10);
    style.filter = rank
      ? text
        ? `opacity(${Math.max(0.25, 1 - rank * 0.38)}) blur(${rank * 0.5}px)`
        : `brightness(${Math.max(0.5, 1 - rank * 0.14)}) saturate(${Math.max(0.4, 1 - rank * 0.2)})`
      : "";
    layer.node.classList.toggle("is-back", rank > 0);
  }

  /** Every picture in a part of the page loaded and decoded, or failed: each drawn once printed. */
  function picturesIn(node) {
    return Promise.all(
      [...node.querySelectorAll("img")].map(async (img) => {
        img.loading = "eager";
        if (!img.complete)
          await new Promise((done) => {
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          });
        await img.decode().catch(() => {});
      }),
    );
  }

  /** Whether a picture is an SVG with filters of its own, which a PDF turns to pixels. */
  async function hasOwnFilters(src) {
    let text;
    if (src.startsWith("data:")) {
      const comma = src.indexOf(",");
      const head = src.slice(5, comma);
      if (!head.startsWith("image/svg+xml")) return false;
      const body = src.slice(comma + 1);
      text = head.includes(";base64") ? atob(body) : decodeURIComponent(body);
    } else {
      const response = await fetch(src);
      if (!(response.headers.get("content-type") || "").includes("svg")) {
        response.body?.cancel();
        return false;
      }
      text = await response.text();
    }
    return /<filter[\s>]/.test(text);
  }

  /**
   * A printed copy in what a PDF draws as it is (see the print styles): a
   * layer behind has less ink instead of a filter, and the pictures readied
   * for print stand in: an SVG with filters of its own drawn once, and a
   * cut-out's shadow as a picture of its own, laid under it.
   */
  function forPrint(page, ready) {
    for (const img of page.querySelectorAll(".ps-actor img[hidden]")) img.remove();
    for (const body of page.querySelectorAll(".ps-body")) {
      const filter = body.style.filter;
      if (!filter) continue;
      const ink = [
        ...filter.matchAll(/(?:opacity|brightness)\(([\d.]+)\)/g),
      ].reduce((all, [, value]) => all * Number(value), 1);
      body.style.filter = "";
      body.style.opacity = String(ink);
    }
    for (const img of page.querySelectorAll(".ps-actor > .ps-body > img")) {
      const picture = ready.get(img.getAttribute("src"));
      if (!picture) continue;
      if (picture.flat) img.setAttribute("src", picture.flat);
      if (!picture.shadow) continue;
      // Nested cut-outs and flats in the air cast no shadow on screen either.
      if (img.style.getPropertyValue("--ps-air")) continue;
      if (img.parentElement.parentElement.parentElement.closest(".ps-actor"))
        continue;
      const shade = el("img", "ps-shade");
      shade.alt = "";
      shade.src = picture.shadow.src;
      Object.assign(shade.style, picture.shadow.box);
      img.before(shade);
    }
  }

  /** A small deterministic random, so a thread looks the same every showing. */
  function seeded(text) {
    let seed = 0;
    for (const char of text) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
  }

  /** Where the line between two boxes leaves the first, a little inside its edge. */
  function exitPoint(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const scale = Math.min(
      dx ? from.w / Math.abs(dx) : Infinity,
      dy ? from.h / Math.abs(dy) : Infinity,
      1,
    );
    return { x: from.x + dx * scale * 0.7, y: from.y + dy * scale * 0.7 };
  }

  /**
   * The strands of a thread between two boxes. A straight thread is a line
   * of light; otherwise a main strand sags like a root (the flatter it runs,
   * the deeper), with a finer one beside it and two tendrils branching off.
   */
  function threadStrands(a, b, straight, seedText) {
    const random = seeded(seedText);
    const p0 = exitPoint(a, b);
    const p3 = exitPoint(b, a);
    const dx = p3.x - p0.x;
    const dy = p3.y - p0.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const sag = straight
      ? 0
      : length * (0.16 + 0.18 * (Math.abs(dx) / length)) + 12;
    const curve = (wander) => {
      const w1 = (random() - 0.5) * wander;
      const w2 = (random() - 0.5) * wander;
      return [
        p0,
        { x: p0.x + dx * 0.3 + nx * w1, y: p0.y + dy * 0.3 + sag + ny * w1 },
        { x: p0.x + dx * 0.7 + nx * w2, y: p0.y + dy * 0.7 + sag + ny * w2 },
        p3,
      ];
    };
    const at = (q, t) => {
      const u = 1 - t;
      const f = (k) =>
        u * u * u * q[0][k] +
        3 * u * u * t * q[1][k] +
        3 * u * t * t * q[2][k] +
        t * t * t * q[3][k];
      return { x: f("x"), y: f("y") };
    };
    const n = (v) => v.toFixed(1);
    const d = (q) =>
      `M${n(q[0].x)} ${n(q[0].y)} C${q
        .slice(1)
        .map((p) => `${n(p.x)} ${n(p.y)}`)
        .join(" ")}`;
    const main = curve(straight ? 0 : length * 0.12);
    const fine = curve(straight ? length * 0.03 : length * 0.3);
    if (straight) return [d(main), d(fine), "", ""];
    const tendril = (t) => {
      const start = at(main, t);
      const side = random() < 0.5 ? -1 : 1;
      const reach = 18 + random() * 34;
      const end = {
        x: start.x + nx * side * reach + dx * 0.04,
        y: start.y + ny * side * reach + reach * 0.4,
      };
      const mid = {
        x: (start.x + end.x) / 2 + (random() - 0.5) * 14,
        y: (start.y + end.y) / 2 + (random() - 0.5) * 14,
      };
      return `M${n(start.x)} ${n(start.y)} Q${n(mid.x)} ${n(mid.y)} ${n(end.x)} ${n(end.y)}`;
    };
    return [
      d(main),
      d(fine),
      tendril(0.32 + random() * 0.1),
      tendril(0.62 + random() * 0.1),
    ];
  }

  /**
   * A paperstage kept as one file (Download, behind ⋯): the outline as it was
   * before it played, the page's styles, this script, and every picture and
   * font it shows as a data URL, so it opens in any browser with nothing to
   * load. What cannot be fetched (another site that does not share it, no
   * connection) keeps its address and shows when there is a connection.
   */
  const URL_IN_CSS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")\s]+))\s*\)/g;

  function absolute(url, base) {
    try {
      return new URL(url, base).href;
    } catch {
      return url;
    }
  }

  const escapeAttribute = (text) =>
    text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

  /** A file name from a title: plain letters and digits, joined by dashes. */
  function fileName(title, extension = "html") {
    const slug = title
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    return `${slug || "paperstage"}.${extension}`;
  }

  function fetched(url, as) {
    return fetch(url)
      .then((response) => (response.ok ? response[as]() : null))
      .catch(() => null);
  }

  /** Fetches each address once per file; null for what cannot be fetched. */
  function dataUrls() {
    const seen = new Map();
    return (url) => {
      if (url.startsWith("data:")) return Promise.resolve(url);
      if (!seen.has(url))
        seen.set(
          url,
          fetched(url, "blob").then(
            (blob) =>
              blob &&
              new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
              }),
          ),
        );
      return seen.get(url);
    };
  }

  /** Each url() in `css` made absolute, or, with `inline`, a data URL where it can be. */
  async function cssUrls(css, base, inline) {
    const found = [...css.matchAll(URL_IN_CSS)];
    const swaps = await Promise.all(
      found.map(async (match) => {
        const url = match[1] ?? match[2] ?? match[3];
        if (url.startsWith("data:") || url.startsWith("#")) return match[0];
        const full = absolute(url, base);
        const data = inline ? await inline(full) : null;
        return `url("${data ?? full}")`;
      }),
    );
    let at = 0;
    let out = "";
    found.forEach((match, i) => {
      out += css.slice(at, match.index) + swaps[i];
      at = match.index + match[0].length;
    });
    return out + css.slice(at);
  }

  const unquoted = (text) =>
    text
      .trim()
      .replace(/^["']|["']$/g, "")
      .toLowerCase();

  /** One font face, as a rule states it and as the page's fonts list it. */
  function faceKey(family, style, weight, range) {
    const plain = (text, fallback) =>
      (text || fallback).toLowerCase().replace(/\s+/g, " ").trim();
    const w = plain(weight, "400")
      .replace("normal", "400")
      .replace("bold", "700");
    return [
      unquoted(family),
      plain(style, "normal"),
      w,
      plain(range, "u+0-10ffff").replace(/\s/g, ""),
    ].join("|");
  }

  /**
   * The fonts the paperstage shows: the families its elements compute, and
   * the faces the browser asked for (a family's other weights and scripts are
   * left to load from where they are).
   */
  function fontsIn(root) {
    const families = new Set();
    for (const node of [root, ...root.querySelectorAll("*")])
      for (const family of getComputedStyle(node).fontFamily.split(","))
        families.add(unquoted(family));
    const asked = new Set();
    if (document.fonts)
      document.fonts.forEach((face) => {
        if (face.status !== "unloaded")
          asked.add(
            faceKey(face.family, face.style, face.weight, face.unicodeRange),
          );
      });
    return { families, asked };
  }

  /**
   * One sheet's rules as text: its fonts in use inlined, other addresses
   * absolute (or, with `everything`, inlined too), fonts not in use left out.
   */
  async function sheetText(rules, base, fonts, inline, everything = false) {
    const parts = await Promise.all(
      [...rules].map(async (rule) => {
        if (rule instanceof CSSImportRule) {
          const href = absolute(rule.href, base);
          const media = rule.media.mediaText;
          const imported = rule.styleSheet && (await rulesOf(rule.styleSheet));
          if (!imported)
            return `@import url("${href}")${media ? ` ${media}` : ""};`;
          const text = await sheetText(
            imported,
            href,
            fonts,
            inline,
            everything,
          );
          return media ? `@media ${media} {\n${text}\n}` : text;
        }
        if (rule instanceof CSSFontFaceRule) {
          const face = (name) => rule.style.getPropertyValue(name);
          if (!fonts.families.has(unquoted(face("font-family")))) return "";
          const asked = fonts.asked.has(
            faceKey(
              face("font-family"),
              face("font-style"),
              face("font-weight"),
              face("unicode-range"),
            ),
          );
          return cssUrls(rule.cssText, base, asked ? inline : null);
        }
        return cssUrls(rule.cssText, base, everything ? inline : null);
      }),
    );
    // An @import kept as one must stay before every other rule.
    const kept = parts.filter(Boolean);
    const imports = kept.filter((part) => part.startsWith("@import"));
    return [...imports, ...kept.filter((part) => !imports.includes(part))].join(
      "\n",
    );
  }

  /** A sheet's rules; another site's sheet read again as text where it is shared, else null. */
  async function rulesOf(sheet) {
    try {
      return sheet.cssRules;
    } catch {
      const text = sheet.href ? await fetched(sheet.href, "text") : null;
      if (text === null) return null;
      const copy = new CSSStyleSheet();
      copy.replaceSync(text);
      return copy.cssRules;
    }
  }

  /**
   * Every sheet on the page but an outline's own (it travels with its
   * markup): its media and its text, or only its address where it can be
   * neither read nor fetched.
   */
  async function pageSheets(fonts, inline, everything = false) {
    const sheets = await Promise.all(
      [...document.styleSheets].map(async (sheet) => {
        const owner = sheet.ownerNode;
        if (owner && owner.closest && owner.closest("[data-paperstage]"))
          return null;
        const base = sheet.href || document.baseURI;
        const media = (sheet.media && sheet.media.mediaText) || "";
        const rules = await rulesOf(sheet);
        if (!rules) return sheet.href ? { href: sheet.href, media } : null;
        const text = await sheetText(rules, base, fonts, inline, everything);
        return { media, text };
      }),
    );
    return sheets.filter(Boolean);
  }

  /** Every style on the page, as style elements; a sheet that can be neither read nor fetched stays a link. */
  async function pageStyles(fonts, inline) {
    return (await pageSheets(fonts, inline))
      .map(({ href, media, text }) =>
        href
          ? `<link rel="stylesheet" href="${escapeAttribute(href)}">`
          : `<style${media ? ` media="${escapeAttribute(media)}"` : ""}>${text.replace(/<\/style/gi, "<\\/style")}</style>`,
      )
      .join("\n");
  }

  /** This script's own text, read again from where it came from. */
  const ownScript = document.currentScript;
  function scriptText() {
    if (!ownScript) return Promise.resolve(null);
    if (ownScript.src) return fetched(ownScript.src, "text");
    return Promise.resolve(ownScript.textContent);
  }

  function attributesOf(node) {
    return [...node.attributes]
      .map((a) => ` ${a.name}="${escapeAttribute(a.value)}"`)
      .join("");
  }

  async function keptFile(player) {
    const inline = dataUrls();
    const holder = document.createElement("template");
    holder.innerHTML = player.pristine;
    const root = holder.content.firstElementChild;
    // Asking and the page's own links need the site it came from.
    root.removeAttribute("data-paperstage-id");
    root.removeAttribute("data-links");
    root.removeAttribute("data-embed");
    for (const link of root.querySelectorAll("a[href]")) {
      const href = link.getAttribute("href");
      if (!href.startsWith("#"))
        link.setAttribute("href", absolute(href, document.baseURI));
    }
    const pictures = Promise.all(
      [...root.querySelectorAll("img[src]")].map(async (img) => {
        const src = absolute(img.getAttribute("src"), document.baseURI);
        img.setAttribute("src", (await inline(src)) ?? src);
        img.removeAttribute("srcset");
      }),
    );
    const [styles, script] = await Promise.all([
      pageStyles(fontsIn(player.root), inline),
      scriptText(),
      pictures,
    ]);
    const title = player.title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const playing = script
      ? `\x3cscript>${script.replace(/<\/script/gi, "<\\/script")}</script>`
      : "";
    return `<!doctype html>
<html${attributesOf(document.documentElement)}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>html,body{margin:0;height:100%}</style>
${styles}
</head>
<body${attributesOf(document.body)}>
${root.outerHTML}
${playing}
</body>
</html>
`;
  }

  /** Hands a file to the visitor as a download. */
  function saveFile(blob, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }

  /**
   * Whether the browser's print keeps the page size the print styles ask
   * for (1280 by 720). A computer's does. A phone's and a tablet's print to
   * the paper of its print dialog, A4 or Letter, whatever the page asks: on
   * an iPhone and an iPad as on Android, in every browser there.
   */
  function printKeepsPageSize() {
    const agent = navigator.userAgent;
    if (navigator.userAgentData && navigator.userAgentData.mobile) return false;
    if (/Android|iPhone|iPad|iPod/.test(agent)) return false;
    // An iPad asks for the computer's site, as a Mac with a touch screen.
    return !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  /** A PDF's page in points: 1280 by 720 pixels, as the browser's print makes it. */
  const PDF_PAGE = { width: 960, height: 540 };

  /**
   * A PDF of whole-page pictures, one JPEG each (`{ bytes, width, height }`),
   * each drawn over a page of `size` points. A PDF is plain numbered
   * objects, a table of where each starts, and a trailer.
   */
  function pdfOf(pictures, size = PDF_PAGE) {
    const encoder = new TextEncoder();
    const parts = [];
    const starts = [];
    let length = 0;
    const write = (chunk) => {
      const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (number, ...chunks) => {
      starts[number] = length;
      write(`${number} 0 obj\n`);
      chunks.forEach(write);
      write("\nendobj\n");
    };
    // Each page is three objects from 3 on: the page, what it draws, its picture.
    const pageAt = (i) => 3 + 3 * i;
    write("%PDF-1.4\n%âãÏÓ\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(
      2,
      `<< /Type /Pages /Kids [${pictures.map((_, i) => `${pageAt(i)} 0 R`).join(" ")}] /Count ${pictures.length} >>`,
    );
    pictures.forEach(({ bytes, width, height }, i) => {
      const at = pageAt(i);
      const draw = `q ${size.width} 0 0 ${size.height} 0 0 cm /Picture Do Q`;
      object(
        at,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << /XObject << /Picture ${at + 2} 0 R >> >> /Contents ${at + 1} 0 R >>`,
      );
      object(
        at + 1,
        `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
      );
      object(
        at + 2,
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
        bytes,
        "\nendstream",
      );
    });
    const table = length;
    const count = 3 + 3 * pictures.length;
    write(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (const start of starts.slice(1))
      write(`${String(start).padStart(10, "0")} 00000 n \n`);
    write(
      `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`,
    );
    return new Blob(parts, { type: "application/pdf" });
  }

  /** How long the end card shows at the close of a video. */
  const END_CARD_MS = 2500;

  /**
   * A video's timetable, in milliseconds from the start: the talk opens on
   * its first step, each later step comes `seconds` after the one before,
   * the last holds as long, then the end card, then the end.
   */
  function paceSchedule(steps, seconds, endMs = END_CARD_MS) {
    const pace = seconds * 1000;
    const presses = Array.from({ length: Math.max(0, steps - 1) }, (_, i) => ({
      at: (i + 1) * pace,
      kind: "step",
      position: i + 1,
    }));
    const card = Math.max(1, steps) * pace;
    return [
      ...presses,
      { at: card, kind: "card" },
      { at: card + endMs, kind: "stop" },
    ];
  }

  /** Seconds per press the visitor picks from; the first is where it starts. */
  const PACES = [3, 2, 5, 8];

  /** What a video is recorded as: MP4 where the browser can, else WebM. */
  const VIDEO_TYPES = [
    "video/mp4;codecs=avc1.640028",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  function videoType(isTypeSupported) {
    const mimeType = VIDEO_TYPES.find((type) => {
      try {
        return isTypeSupported(type);
      } catch {
        return false;
      }
    });
    if (!mimeType) return null;
    return {
      mimeType,
      extension: mimeType.startsWith("video/mp4") ? "mp4" : "webm",
    };
  }

  /** What a video says to the visitor, in each way it can end. */
  const VIDEO_SAYS = {
    where: "Video works in Chrome, Edge or Firefox on a computer.",
    refused: "This tab was not shared, so nothing was recorded.",
    otherTab:
      "Another tab was shared, so nothing was recorded. Share this tab to record the talk.",
    fullScreen:
      "Your browser shares a window or the whole screen, not this tab: the talk plays full screen while it records.",
    noFullScreen: "The talk could not go full screen, so nothing was recorded.",
    failed: "The recording failed, so nothing was saved.",
    stopped: "Recording stopped. Nothing was saved.",
  };

  /** Whether a browser is Safari, whose sharing offers no tab. */
  function isSafari(agent) {
    return (
      /Safari\//.test(agent) &&
      !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Firefox/.test(agent)
    );
  }

  /** The browser's own means to record a tab, which tests replace. */
  function mediaEnv() {
    const devices = navigator.mediaDevices;
    return {
      getDisplayMedia:
        devices && devices.getDisplayMedia
          ? (options) => devices.getDisplayMedia(options)
          : null,
      setCaptureHandle:
        devices && devices.setCaptureHandleConfig
          ? (config) => devices.setCaptureHandleConfig(config)
          : null,
      MediaRecorder: window.MediaRecorder || null,
      // A phone shares no tab, nor does Safari.
      canShareTab: printKeepsPageSize() && !isSafari(navigator.userAgent),
      fullScreen: () => document.documentElement.requestFullscreen(),
      wait: (ms, signal) =>
        new Promise((resolve) => {
          const timer = setTimeout(resolve, ms);
          if (signal)
            signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
        }),
      now: () => performance.now(),
      save: saveFile,
    };
  }

  /** Whether `env` can record this tab at all. */
  function canRecord(env) {
    return Boolean(
      env.canShareTab && env.getDisplayMedia && env.MediaRecorder,
    );
  }

  /** A promise and the means to settle it from outside. */
  function settled() {
    let resolve;
    const promise = new Promise((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  /** Whether `href` is the page it is on. */
  function isHere(href) {
    try {
      const url = new URL(href, location.href);
      return (
        url.origin === location.origin && url.pathname === location.pathname
      );
    } catch {
      return false;
    }
  }

  /**
   * The one action the page offers (`data-action`): a label and an address,
   * kept in the bar; none on the page it leads to.
   */
  function readAction(root) {
    try {
      const action = JSON.parse(root.dataset.action || "null");
      return action &&
        typeof action.label === "string" &&
        typeof action.href === "string" &&
        !isHere(action.href)
        ? { label: action.label, href: action.href }
        : null;
    } catch {
      return null;
    }
  }

  /**
   * The ways out the page gives (`data-links`): a label and an address each,
   * but for the page it is on.
   */
  function readLinks(root) {
    try {
      const links = JSON.parse(root.dataset.links || "[]");
      return Array.isArray(links)
        ? links.filter(
            (link) =>
              link &&
              typeof link.label === "string" &&
              typeof link.href === "string" &&
              !isHere(link.href),
          )
        : [];
    } catch {
      return [];
    }
  }

  /**
   * Where the page says it can be put on another site (`data-embed`): the
   * address of a page that plays it alone, the address of its markdown, and
   * the library's embed script, each made whole against the page. Null where
   * it says nothing usable.
   */
  function readEmbed(root) {
    try {
      const embed = JSON.parse(root.dataset.embed || "null");
      if (!embed || typeof embed.frame !== "string") return null;
      const web = (href) => {
        const url = new URL(href, location.href);
        return /^https?:$/.test(url.protocol) ? url.href : null;
      };
      const frame = web(embed.frame);
      if (!frame) return null;
      const source =
        typeof embed.source === "string" ? web(embed.source) : null;
      const script =
        typeof embed.script === "string" ? web(embed.script) : null;
      return { frame, source: source && script ? source : null, script };
    } catch {
      return null;
    }
  }

  const escapeHtml = (text) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  /** The two ways to put a paperstage on another page, as HTML to paste. */
  function embedSnippets(embed, title) {
    const frame = `<div style="position:relative;width:100%;aspect-ratio:16/9"><iframe src="${escapeHtml(embed.frame)}" title="${escapeHtml(title)}" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="fullscreen" loading="lazy"></iframe></div>`;
    const script = embed.source
      ? `<div data-paperstage-src="${escapeHtml(embed.source)}" style="width:100%;aspect-ratio:16/9"></div>\n<script src="${escapeHtml(embed.script)}" defer></script>`
      : null;
    return { frame, script };
  }

  // A browser that can install the site as an app says so once, early: the
  // offer is kept for ⋯, in place of the browser's own banner.
  let installOffer = null;
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installOffer = event;
  });
  addEventListener("appinstalled", () => {
    installOffer = null;
  });

  /**
   * How the site can be installed from here: by the browser's own offer,
   * by the iPhone's Share menu (which no page can open), or not at all —
   * on a page that is no app, or already open as one.
   */
  function installWay() {
    if (!document.querySelector('link[rel="manifest"]')) return null;
    if (
      matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true
    )
      return null;
    if (installOffer) return "offer";
    const apple =
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return apple ? "share" : null;
  }

  class Paperstage {
    constructor(root, options = {}) {
      this.root = root;
      // A guest on another site's page: it plays inside `within`, takes keys
      // only while focus is in it, and leaves the page its address and scroll.
      this.within = options.within || null;
      root.classList.toggle("is-guest", this.within !== null);
      // The outline as it was before playing, for Download.
      this.pristine = root.outerHTML;
      // What the player holds on to outside its own nodes, let go by destroy().
      this.lifetime = new AbortController();
      // The offer to install can come after the bar is drawn.
      for (const change of ["beforeinstallprompt", "appinstalled"])
        addEventListener(change, () => this.renderControls(), {
          signal: this.lifetime.signal,
        });
      this.observers = [];
      // Pictures readied for print, by their address (see readyPrint).
      this.ready = new Map();
      this.title = root.dataset.title || document.title;
      this.links = readLinks(root);
      this.action = readAction(root);
      this.embed = readEmbed(root);
      const switches = readSwitches(root);
      this.dark = switches.dark;
      this.fade = switches.fade;
      this.hasLamp = switches.lamp;
      root.classList.toggle("has-spotlight", switches.lamp);
      this.hasSet = switches.set;
      smoothMoves = switches.smooth;
      // A stage the site does not define plays on the paper stage.
      const stated = root.dataset.stage;
      if (stated && switches.stage !== stated)
        console.warn(
          `Paperstage: stage "${stated}" is not defined on this site; showing it on paper.`,
        );
      this.stage = root.querySelector(".ps-stage");
      const pathNode = root.querySelector(".ps-path");
      const screenNodes = [
        ...this.stage.querySelectorAll(":scope > .ps-screen:not(.ps-detail)"),
      ];
      this.screens = screenNodes.map((node) => ({
        node,
        id: node.id,
        label: node.dataset.label || "",
        role: node.dataset.role || "claim",
        move: node.dataset.move || "open",
        clear: node.hasAttribute("data-clear"),
        view: node.dataset.view,
        faces: readFaces(node),
        details: [],
      }));
      // A view holds until a later screen names another.
      let view = "level";
      for (const screen of this.screens) {
        view = screen.view || view;
        screen.viewIs = view;
      }
      this.hasViews = this.screens.some((screen) => screen.view);
      for (const node of this.stage.querySelectorAll(":scope > .ps-detail")) {
        const parent = this.screens[Number(node.dataset.parent)];
        if (!parent) continue;
        const face = readFaces(node)[0];
        parent.details.push({
          node,
          id: node.id,
          label: node.dataset.label || "",
          layers: face ? face.layers : [],
        });
      }
      let path = [];
      try {
        path = JSON.parse(pathNode ? pathNode.textContent : "[]");
      } catch {
        path = [];
      }
      if (!Array.isArray(path) || !path.length) {
        path = this.screens.map((_, screen) => ({ screen }));
      }

      this.steps = [];
      for (const entry of path) {
        const screen = this.screens[entry.screen];
        if (!screen) continue;
        if (entry.recall) {
          const previous = this.steps[this.steps.length - 1];
          if (previous) this.steps.push({ ...previous, recall: entry.screen });
          continue;
        }
        screen.arrival = this.steps.length;
        screen.faces.forEach((face, f) => {
          for (let beat = 0; beat <= face.beats; beat++) {
            this.steps.push({ s: entry.screen, face: f, beat });
          }
        });
      }
      this.layers = [];
      this.screens.forEach((screen, j) =>
        screen.faces.forEach((face, f) =>
          face.layers.forEach((layer) => {
            layer.screen = j;
            layer.face = f;
            this.layers.push(layer);
          }),
        ),
      );
      // A cut-out may stand on one from an earlier screen: move it onto it.
      this.layers.forEach((layer, i) => {
        if (!layer.onName || layer.parent) return;
        const parent = this.layers
          .slice(0, i)
          .filter((l) => l.kind === "actor" && l.name === layer.onName)
          .pop();
        if (!parent || !parent.body) return;
        parent.body.append(layer.node);
        layer.parent = parent;
      });
      this.position = 0;
      this.detail = null;
      this.mode =
        !this.within &&
        new URLSearchParams(location.search).get("mode") === "present"
          ? "present"
          : "reading";
      this.schedule();
      this.build();
    }

    stepOf(j, f, b) {
      return this.steps.findIndex(
        (step) =>
          step.s === j &&
          step.face === f &&
          step.beat === b &&
          step.recall === undefined,
      );
    }

    /**
     * When each layer comes and goes, as step indices: it is on from \`on\`
     * until \`off\`. A layer goes when its screen moves on, unless it is kept;
     * on its own leave beat; when a later cue removes it by name; when a
     * counter turns away from its side; or when a screen clears the stage.
     */
    schedule() {
      const total = this.steps.length;
      const ends = this.screens.map((screen, j) => {
        if (screen.arrival === undefined) return -1;
        let i = screen.arrival;
        while (i < total && this.steps[i].s === j) i++;
        return i;
      });
      const removals = [];
      const changes = [];
      const clears = [];
      this.screens.forEach((screen, k) => {
        if (screen.arrival === undefined) return;
        if (screen.clear) clears.push(screen.arrival);
        screen.faces.forEach((face, f) => {
          for (const r of face.removes)
            removals.push({ name: r.name, at: this.stepOf(k, f, r.beat || 0) });
          for (const cue of face.changes)
            changes.push({
              cue,
              step: this.stepOf(k, f, number(cue.dataset.beat) || 0),
            });
        });
      });
      for (const layer of this.layers) {
        const screen = this.screens[layer.screen];
        layer.on = this.stepOf(layer.screen, layer.face, layer.beat);
        if (layer.on === -1) {
          layer.on = Infinity;
          layer.off = Infinity;
          continue;
        }
        // A heading names its screen, so a screen that keeps its layers on
        // keeps them without its heading: the next screen names itself.
        const kept =
          layer.keep ||
          (layer.parent ? layer.parent.keep : false) ||
          (!layer.heading &&
            (screen.role === "context" ||
              screen.move === "stay" ||
              screen.move === "fold"));
        const offs = [];
        if (!kept) offs.push(ends[layer.screen]);
        if (layer.leave !== undefined)
          offs.push(this.stepOf(layer.screen, layer.face, layer.leave));
        const turns = screen.role === "counter" && screen.faces.length > 1;
        layer.turns = turns;
        // The heading names the whole screen: it stays through the turn.
        if (turns && layer.face === 0 && !layer.heading)
          offs.push(this.stepOf(layer.screen, 1, 0));
        const name =
          layer.name || (layer.parent ? layer.parent.name : undefined);
        for (const r of removals)
          if (name && r.name === name && r.at > layer.on) offs.push(r.at);
        if (kept) for (const at of clears) if (at > layer.on) offs.push(at);
        layer.off = Math.min(total, ...offs.filter((i) => i >= 0));
        layer.recallOn =
          layer.on < ends[layer.screen] && layer.off >= ends[layer.screen];
      }
      // Resolve patches once in timeline order, not in the order the viewer
      // visits them. Reusing a name after a removal starts a fresh actor.
      this.poseMoves = [];
      for (const { cue, step } of changes.sort((a, b) => a.step - b.step)) {
        const data = cue.dataset;
        const layer = this.layers.findLast(
          (l) =>
            l.kind === "actor" &&
            l.name === data.change &&
            l.on <= step &&
            step < l.off,
        );
        cue.remove();
        if (!layer) continue;
        if (!layer.poses) {
          layer.pose = { step: layer.on, ...pictureOf(layer.node) };
          layer.poses = [layer.pose];
          layer.recallStep = ends[layer.screen] - 1;
          poses.set(layer.node, layer.poses);
        }
        const last = layer.poses.at(-1);
        const image = cue.querySelector("img");
        if (image) {
          if (last.image) image.style.cssText = last.image.style.cssText;
          image.hidden = true;
          layer.body.append(image);
        }
        layer.poses.push({
          step,
          image: image || last.image,
          alt: data.alt ?? last.alt,
          at: data.at ?? last.at,
          width: data.width ?? last.width,
        });
      }
    }

    build() {
      // Everything that plays stands in one world; a view moves it as flown
      // scenery moves, while the words, the lamp and the night stay put.
      this.world = el("div", "ps-world");
      if (this.hasViews) this.world.classList.add("is-tall");
      this.world.append(...this.stage.querySelectorAll(":scope > .ps-screen"));
      this.stage.append(this.world);
      if (this.hasSet) {
        const set = el("div", "ps-set");
        set.setAttribute("aria-hidden", "true");
        set.append(
          el("div", "ps-flat ps-flat-far"),
          el("div", "ps-flat ps-flat-middle"),
        );
        this.world.prepend(set);
      }
      if (this.hasLamp) {
        this.lamp = el("div", "ps-lamp ps-fixed");
        this.lamp.setAttribute("aria-hidden", "true");
        this.world.append(this.lamp);
      }
      // A counter's back keeps its heading's place: the words it brings sit
      // under the act label, which stays through the turn.
      for (const screen of this.screens) {
        if (screen.faces.length < 2) continue;
        const heading = screen.faces[0].layers.find((l) => l.heading);
        if (!heading || !heading.anchor) continue;
        const back = screen.node.querySelector(
          `.ps-face[data-face="back"] > .ps-anchor[data-place="${heading.place}"]`,
        );
        if (!back) continue;
        const spacer = heading.node.cloneNode(true);
        // Sized as the heading, but no layer: it is not read as one.
        spacer.className = "ps-block ps-heading ps-spacer";
        spacer.setAttribute("aria-hidden", "true");
        back.prepend(spacer);
      }
      // Act numbers for the headings: "01 — " before each screen's name. A
      // screen without a heading (a --- break) carries on the act before it.
      let act = 0;
      for (const screen of this.screens) {
        if (!screen.label) continue;
        const heading =
          screen.faces[0] && screen.faces[0].layers.find((l) => l.heading);
        if (!heading) continue;
        act += 1;
        heading.node.style.setProperty(
          "--ps-act",
          `"${String(act).padStart(2, "0")} — "`,
        );
      }
      this.fitted = [...this.world.querySelectorAll(".ps-actor[data-fit]")];
      // Wait a frame to avoid ResizeObserver loops in WebKit. Both stage and
      // controls may change height on rotation; update the camera before pins.
      const layout = new ResizeObserver(
        this.onceAFrame(() => {
          this.setView(
            this.screens[this.step.s].viewIs,
            !this.world.classList.contains("is-still"),
          );
          this.stackRows();
          this.markWords();
          this.routeThreads();
        }),
      );
      layout.observe(this.stage);
      if (this.fitted.length)
        for (const anchor of this.world.querySelectorAll(
          '.ps-anchor[data-place^="top"]',
        ))
          layout.observe(anchor);
      this.observers.push(layout);
      // Drawings may finish loading after a direct jump to a scene.
      if (
        this.fitted.length ||
        this.layers.some((layer) => layer.kind === "thread")
      )
        this.stage.addEventListener(
          "load",
          () => {
            if (this.fitted.length) this.markWords();
            this.routeThreads();
          },
          { capture: true, signal: this.lifetime.signal },
        );
      this.keptBar = null;
      this.controls = el("nav", "ps-controls");
      this.controls.setAttribute("aria-label", "Paperstage controls");
      this.root.append(this.controls);
      // The screen showing, said aloud as it changes.
      this.said = el("p", "ps-said");
      this.said.setAttribute("role", "status");
      this.said.setAttribute("aria-live", "polite");
      this.root.append(this.said);
      // Presenting on a touch screen hides the bar and has no key to leave
      // by: this stays in view, and leads back to reading.
      this.exit = el("button", "ps-exit", "✕");
      this.exit.type = "button";
      this.exit.setAttribute("aria-label", "Back to reading");
      this.exit.title = "Back to reading";
      this.exit.addEventListener("click", () => this.setMode("reading"));
      this.root.append(this.exit);
      const controlsSize = new ResizeObserver(
        this.onceAFrame(() => {
          this.root.style.setProperty(
            "--ps-controls-height",
            `${this.controls.offsetHeight}px`,
          );
        }),
      );
      controlsSize.observe(this.controls);
      this.observers.push(controlsSize);
      this.root.dataset.mode = this.mode;
      this.root.classList.add("is-live");
      this.bindInput();
      this.canAsk = false;
      this.probeAsk();
    }

    /**
     * A callback that runs at the next frame, once for every call made before
     * it, and not after the player is destroyed.
     */
    onceAFrame(run) {
      let waiting = false;
      return () => {
        if (waiting) return;
        waiting = true;
        requestAnimationFrame(() => {
          waiting = false;
          if (!this.lifetime.signal.aborted) run();
        });
      };
    }

    /** Whether the viewer may ask during this showing: a signed-in presenter. */
    probeAsk() {
      if (!this.root.dataset.paperstageId || !window.fetch) return;
      fetch(ASK_PATH, { credentials: "same-origin" })
        .then((response) => {
          this.canAsk = response.status === 204;
          if (this.canAsk) this.renderControls();
        })
        .catch(() => {});
    }

    /** Ask a question; the answer becomes a detail screen behind this one, for this showing. */
    ask() {
      if (!this.canAsk || this.asking) return;
      const form = el("form", "ps-ask");
      const input = el("input");
      input.type = "text";
      input.name = "question";
      input.maxLength = 500;
      input.placeholder = "A question from the room…";
      input.setAttribute("aria-label", "Question");
      const submit = el("button", "", "Ask");
      submit.type = "submit";
      const cancel = el("button", "", "Cancel");
      cancel.type = "button";
      const status = el("p", "ps-ask-status");
      form.append(input, submit, cancel, status);
      const close = () => {
        form.remove();
        this.asking = false;
      };
      cancel.addEventListener("click", close);
      form.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Escape") close();
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const question = input.value.trim();
        if (question.length < 3) return;
        submit.disabled = true;
        status.textContent = "Looking through the notes…";
        const step = this.step;
        const screen = this.screens[step.s];
        fetch(ASK_PATH, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paperstage: this.root.dataset.paperstageId,
            screen: screen.id,
            question,
          }),
        })
          .then((response) =>
            response.json().then((body) => ({ ok: response.ok, body })),
          )
          .then(({ ok, body }) => {
            if (!ok) {
              status.textContent = body.error || "No answer this time.";
              submit.disabled = false;
              return;
            }
            close();
            this.addAnswer(step.s, question, body);
          })
          .catch(() => {
            status.textContent = "No answer this time.";
            submit.disabled = false;
          });
      });
      this.root.append(form);
      this.asking = true;
      input.focus();
    }

    /** An answer as a detail screen of a screen, in this browser only. */
    addAnswer(s, question, answer) {
      const screen = this.screens[s];
      const section = el("section", "ps-screen ps-detail ps-answer");
      section.id = `${screen.id}--answer-${screen.details.length + 1}`;
      section.dataset.label = answer.heading;
      const flipper = el("div", "ps-flipper");
      const face = el("div", "ps-face");
      face.dataset.face = "front";
      const anchor = el("div", "ps-anchor");
      anchor.dataset.place = "center";
      const heading = el("div", "ps-part ps-block ps-heading");
      const headingBody = el("div", "ps-body");
      const h3 = el("h3", "", answer.heading);
      headingBody.append(h3);
      heading.append(headingBody);
      const block = el("div", "ps-part ps-block");
      const body = el("div", "ps-body");
      const asked = el("p", "ps-asked", `“${question}”`);
      const prose = el("div", "ps-prose");
      // Rendered and sanitized by the brain from the model's plain markdown.
      prose.innerHTML = typeof answer.html === "string" ? answer.html : "";
      body.append(asked, prose);
      if (Array.isArray(answer.sources) && answer.sources.length) {
        const sources = el(
          "p",
          "ps-sources",
          `From: ${answer.sources.map((source) => source.title).join(" · ")}`,
        );
        body.append(sources);
      }
      block.append(body);
      anchor.append(heading, block);
      face.append(anchor);
      flipper.append(face);
      section.append(flipper);
      this.world.append(section);
      const layers = [readLayer(heading, 0), readLayer(block, 1)];
      layers.forEach((layer) => setLayer(layer, "off", false, 0, false));
      screen.details.push({
        node: section,
        id: section.id,
        label: answer.heading,
        layers,
      });
      this.openDetail(screen.details.length - 1);
    }

    get step() {
      return this.steps[this.position];
    }

    // The final pose is already laid out. Animate from the previous box back
    // to this one. Cancelling midway never leaves a partially changed actor.
    playChanges(changed) {
      for (const { layer, before, picture } of changed) {
        const after = poseBox(layer, this.world);
        const x = (before.x - after.x) * after.w,
          y = (before.y - after.y) * after.h;
        const sx = before.width / after.width,
          sy = before.height / after.height;
        if (Number.isFinite(sx + sy) && (x || y || sx !== 1 || sy !== 1)) {
          this.poseMoves.push(
            layer.node.animate(
              [
                { transform: `translate(${x}px,${y}px) scale(${sx},${sy})` },
                { transform: "translate(0px,0px) scale(1,1)" },
              ],
              {
                composite: "add",
                duration: 800,
                easing: smoothMoves ? SMOOTH : "steps(9,end)",
              },
            ),
          );
        }
        if (picture && layer.pose.image)
          this.poseMoves.push(
            layer.pose.image.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 260,
            }),
          );
      }
      if (
        this.poseMoves.length &&
        this.layers.some((l) => l.kind === "thread" && l.state === "on")
      ) {
        const moves = this.poseMoves;
        const follow = () => {
          if (moves !== this.poseMoves || this.lifetime.signal.aborted) return;
          this.routeThreads();
          if (moves.some((m) => m.playState === "running"))
            requestAnimationFrame(follow);
        };
        follow();
      }
    }

    apply({ animate = true } = {}) {
      for (const move of this.poseMoves) move.cancel();
      this.poseMoves = [];
      const k = this.position;
      const step = this.step;
      // Parents precede their children. A named cutout must go with its
      // support, even when the cutout has a different name and its own keep.
      const visible = new Set();
      const states = this.layers.map((layer) => {
        const on = layer.on <= k && k < layer.off;
        const recalled =
          step.recall !== undefined &&
          layer.screen === step.recall &&
          layer.recallOn;
        const shown =
          (on || recalled) && (!layer.parent || visible.has(layer.parent));
        if (shown) visible.add(layer);
        return { layer, on: shown, front: recalled };
      });
      const moves = [];
      const updates = [];
      for (const { layer, on, front } of states) {
        if (!layer.poses) continue;
        const at = front ? layer.recallStep : k;
        const pose =
          layer.poses.findLast((p) => p.step <= at) || layer.poses[0];
        // A quick second tap can arrive before this picture's entrance has
        // finished. Its old entrance must not mask the new drawing.
        if (on && layer.state === "on" && (!animate || layer.pose !== pose)) {
          for (const animation of layer.body.getAnimations()) {
            if (
              animation.playState === "running" &&
              Number.isFinite(animation.effect?.getComputedTiming().endTime)
            )
              animation.finish();
          }
        }
        if (layer.pose === pose) continue;
        if (on && layer.state === "on" && animate && !reducedMotion.matches)
          moves.push({
            layer,
            before: poseBox(layer, this.world),
            picture: layer.pose.image !== pose.image,
          });
        updates.push({ layer, pose });
      }
      for (const { layer, pose } of updates) poseActor(layer, pose);
      // A thread is drawn only while both the layers it joins stand.
      const standing = new Set(
        states
          .filter((st) => st.on && st.layer.kind !== "thread" && st.layer.name)
          .map((st) => st.layer.name),
      );
      for (const st of states)
        if (st.layer.kind === "thread")
          st.on = st.on && (st.layer.ends || []).every((n) => standing.has(n));

      // Words arriving where words are leaving wait until the old ones clear.
      const clearing = new Set(
        states
          .filter(
            (st) =>
              !st.on && st.layer.state === "on" && st.layer.kind === "block",
          )
          .map((st) => st.layer.place),
      );

      // Who enters now, in order, so the scene assembles rather than appears.
      let entering = 0;
      const sorted = states
        .slice()
        .sort(
          (a, b) => a.layer.on - b.layer.on || a.layer.order - b.layer.order,
        );
      for (const { layer, on } of sorted) {
        const coming = on && layer.state !== "on";
        // Cut-outs turn with their counter; words slide as any narration
        // does, and a front part that names its exit leaves by it.
        const turn =
          layer.turns &&
          layer.kind === "actor" &&
          !(layer.face === 0 && layer.exit) &&
          step.s === layer.screen &&
          step.recall === undefined;
        const waits =
          coming &&
          animate &&
          layer.kind === "block" &&
          clearing.has(layer.place);
        setLayer(
          layer,
          on ? "on" : "off",
          animate,
          coming
            ? (waits ? SLIDE_OUT_MS * 0.7 : 0) + entering++ * STAGGER_MS
            : 0,
          turn,
        );
      }
      // Measure only after the kept actors have left their title poses and
      // the world has its height. Direct links then match sequential play.
      this.root.classList.toggle(
        "is-opening",
        !this.screens[step.s].label && step.s === 0,
      );
      this.setView(this.screens[step.s].viewIs, animate);
      this.stackRows();
      this.markWords();
      this.routeThreads();

      // Stacks: at each anchor the newest group stands in front, the rest
      // behind; a detail or a recall stands in front of everything.
      const height = (state) =>
        (state.front ? 1e6 : 0) +
        (state.layer.on === Infinity ? 0 : state.layer.on);
      // A screen's layers stand together, both sides of a counter included;
      // the heading names its screen and is never pushed back, nor is a
      // full-width flat or a picture pinned to exact coordinates.
      const groupKey = (layer) => `${layer.screen}`;
      const unranked = (layer) =>
        layer.kind === "thread" ||
        (layer.kind === "actor" && (layer.size === "full" || layer.pinned)) ||
        layer.heading ||
        layer.parent;
      const spots = new Map();
      for (const state of states) {
        if (!state.on || unranked(state.layer)) continue;
        const list = spots.get(state.layer.place) || [];
        list.push(state);
        spots.set(state.layer.place, list);
      }
      const overlay = this.detail !== null || step.recall !== undefined;
      const anchorZ = new Map();
      for (const state of states) {
        const { layer } = state;
        if (!state.on) continue;
        let rank = 0;
        if (!unranked(layer)) {
          const list = (spots.get(layer.place) || [])
            .slice()
            .sort((a, b) => height(b) - height(a));
          const groups = [...new Set(list.map((s) => groupKey(s.layer)))];
          rank = groups.indexOf(groupKey(layer));
        }
        const stacked = rank;
        if (overlay && !state.front) rank += 1;
        setRank(layer, rank, animate, this.dark, this.fade, stacked);
        // A thread stands at the back of its plane: a line never covers words.
        const z =
          layer.kind === "thread"
            ? 5 + (DEPTH_Z[layer.depth] ?? DEPTH_Z.middle)
            : 10 +
              (DEPTH_Z[layer.depth] ?? DEPTH_Z.middle) +
              Math.round(height(state)) * 10 +
              layer.order;
        layer.node.style.zIndex = String(z);
        if (layer.anchor)
          anchorZ.set(
            layer.anchor,
            Math.max(anchorZ.get(layer.anchor) || 0, z),
          );
      }
      for (const anchor of this.stage.querySelectorAll(".ps-anchor"))
        anchor.style.zIndex = anchorZ.has(anchor)
          ? String(anchorZ.get(anchor))
          : "";

      this.applyDetails(animate);
      this.aimLamp(states, k);
      if (moves.length) this.playChanges(moves);
      this.renderControls();
      this.renderPresenter();
      this.sayScreen();
      const screen = this.screens[step.s];
      const id =
        this.detail !== null
          ? screen.details[this.detail].id
          : screen.id === "curtain"
            ? ""
            : screen.id;
      if (!this.within)
        remember(id ? `#${id}` : location.pathname + location.search);
    }

    /** The layer a name points at now: the standing one, else the last. */
    named(name) {
      const all = this.layers.filter(
        (l) => l.name === name && l.kind !== "thread",
      );
      return all.filter((l) => l.state === "on").pop() || all[all.length - 1];
    }

    /** Lay every thread's strands between the layers it joins, in the world. */
    routeThreads() {
      if (!this.world) return;
      const box = this.world.getBoundingClientRect();
      for (const layer of this.layers) {
        if (layer.kind !== "thread" || !layer.body) continue;
        const ends = (layer.ends || []).map((name) => this.named(name));
        if (ends.length !== 2 || ends.some((end) => !end)) continue;
        const [a, b] = ends.map((end) => {
          const r = end.node.getBoundingClientRect();
          return {
            x: r.left - box.left + r.width / 2,
            y: r.top - box.top + r.height / 2,
            w: r.width / 2,
            h: r.height / 2,
          };
        });
        const strands = threadStrands(
          a,
          b,
          layer.straight,
          layer.name || layer.ends.join(">"),
        );
        layer.body
          .querySelectorAll("path")
          .forEach((path, i) => path.setAttribute("d", strands[i] || ""));
      }
    }

    /**
     * The places of a row (left, centre, right) stand side by side while
     * there is room. When their standing words would overlap, on a phone or
     * with long lines, the row stacks top to bottom instead: the top row
     * from the top edge down, the bottom row from the bottom edge up, the
     * middle row centred and below the top row. Anchors at one place still
     * overlap, as a stack does. Each anchor moves by --ps-shift.
     */
    stackRows() {
      const anchors = [...this.stage.querySelectorAll(".ps-anchor")];
      const standing = anchors.filter((a) => a.querySelector(".is-on"));
      for (const anchor of anchors)
        if (!standing.includes(anchor))
          anchor.style.removeProperty("--ps-shift");
      // How far an anchor stands moved now, mid-transition or not.
      const shiftOf = (a) => parseFloat(getComputedStyle(a).marginTop) || 0;
      const top = this.stage.getBoundingClientRect().top;
      const height = this.stage.clientHeight;
      const gap = 12;
      // Each place: its anchors, its extent, and where it stands unmoved.
      const place = (name) => {
        const at = standing.filter((a) => a.dataset.place === name);
        if (!at.length) return null;
        const rects = at.map((a) => a.getBoundingClientRect());
        return {
          at,
          h: Math.max(...rects.map((r) => r.height)),
          left: Math.min(...rects.map((r) => r.left)),
          right: Math.max(...rects.map((r) => r.right)),
          natural: Math.min(
            ...rects.map((r, i) => r.top - top - shiftOf(at[i])),
          ),
        };
      };
      const row = (names) => names.map(place).filter(Boolean);
      const collide = (places) =>
        places.some((p, i) =>
          places
            .slice(i + 1)
            .some((q) => p.left < q.right - 1 && q.left < p.right - 1),
        );
      const move = (p, y) =>
        p.at.forEach((a) =>
          a.style.setProperty("--ps-shift", `${y - p.natural}px`),
        );
      const still = (places) => places.forEach((p) => move(p, p.natural));

      const upper = row(["top-left", "top", "top-right"]);
      let below = Math.max(0, ...upper.map((p) => p.natural + p.h + gap));
      if (collide(upper)) {
        let y = upper[0].natural;
        for (const p of upper) {
          move(p, y);
          y += p.h + gap;
        }
        below = y;
      } else still(upper);

      const middle = row(["left", "center", "right"]);
      if (collide(middle)) {
        const total =
          middle.reduce((n, p) => n + p.h, 0) + gap * (middle.length - 1);
        let y = Math.max(below, (height - total) / 2);
        for (const p of middle) {
          move(p, y);
          y += p.h + gap;
        }
      } else still(middle);

      const lower = row(["bottom-left", "bottom", "bottom-right"]);
      if (collide(lower)) {
        const last = lower[lower.length - 1];
        let y = last.natural + last.h;
        for (const p of [...lower].reverse()) {
          y -= p.h;
          move(p, y);
          y -= gap;
        }
      } else still(lower);
    }

    /**
     * Where the words at the top end, as --ps-words-bottom on the stage: a
     * portrait stage stands its players hung from the top below them, so a
     * light never sits in the narration and no thread crosses it. A top
     * anchor counts with all its words, those of later beats included, so
     * the players stay put while a screen builds.
     */
    markWords() {
      const top = this.stage.getBoundingClientRect().top;
      const bottoms = [
        ...this.stage.querySelectorAll('.ps-anchor[data-place^="top"]'),
      ]
        .filter((anchor) => anchor.querySelector(".is-on"))
        .map((anchor) => anchor.getBoundingClientRect().bottom - top);
      const bottom = Math.max(0, ...bottoms);
      this.stage.style.setProperty("--ps-words-bottom", `${bottom}px`);
      for (const node of this.fitted) {
        const reach = abovePin(node);
        const pin =
          this.stage.clientHeight * fractionY(node.dataset.at) +
          this.viewTarget;
        const room = Math.max(0, pin - bottom - (bottom ? 12 : 0));
        node.style.maxWidth = reach ? `${room / reach}px` : "";
      }
    }

    /** Move the world to a view: the scenery travels, the words stay put. */
    setView(view, animate) {
      const height = this.stage.clientHeight;
      // Players are sized by the stage's width, so the room a view travels
      // is too: on a portrait stage a height's share would be deeper than
      // the ground standing in it, and hide everything that stands on it.
      const reach = Math.min(height, this.stage.clientWidth * 0.625);
      this.viewTarget = (VIEW_SHIFT[view] || 0) * reach;
      const world = this.world;
      world.style.setProperty("--ps-below", `${-VIEW_SHIFT.down * reach}px`);
      world.style.setProperty("--ps-above", `${VIEW_SHIFT.up * reach}px`);
      world.style.setProperty("--ps-stage-h", `${height}px`);
      world.classList.toggle("is-still", !animate || reducedMotion.matches);
      world.style.setProperty("--ps-view", `${this.viewTarget}px`);
    }

    /** Where the world stands now, mid-move or not. */
    viewNow() {
      const transform = getComputedStyle(this.world).transform;
      return transform && transform !== "none"
        ? new DOMMatrix(transform).m42
        : 0;
    }

    /** The lamp follows what just came on; on a detail or the title it lights the middle. */
    aimLamp(states, k) {
      if (!this.lamp) return;
      const step = this.steps[k];
      const screen = this.screens[step.s];
      let x = 50;
      let y = 50;
      const lit = states.filter(
        ({ layer, on, front }) =>
          on && (front || layer.on === k) && layer.kind === "actor",
      );
      if (this.detail === null && screen.label && lit.length) {
        const box = this.stage.getBoundingClientRect();
        const moving = this.viewTarget - this.viewNow();
        const rects = lit.map(({ layer }) =>
          layer.node.getBoundingClientRect(),
        );
        const left = Math.min(...rects.map((r) => r.left));
        const right = Math.max(...rects.map((r) => r.right));
        const top = Math.min(...rects.map((r) => r.top)) + moving;
        const bottom = Math.max(...rects.map((r) => r.bottom)) + moving;
        x = (((left + right) / 2 - box.left) / box.width) * 100;
        y = (((top + bottom) / 2 - box.top) / box.height) * 100;
      } else if (this.detail === null && screen.label && this.lampAt) {
        ({ x, y } = this.lampAt);
      }
      this.lampAt = { x, y };
      this.stage.style.setProperty("--ps-lamp-x", `${x.toFixed(1)}%`);
      this.stage.style.setProperty("--ps-lamp-y", `${y.toFixed(1)}%`);
    }

    applyDetails(animate) {
      let entering = 0;
      this.screens.forEach((screen, j) => {
        screen.details.forEach((detail, d) => {
          const open = j === this.step.s && this.detail === d;
          detail.node.classList.toggle("is-open", open);
          for (const layer of detail.layers) {
            setLayer(
              layer,
              open ? "on" : "off",
              animate,
              open && layer.state !== "on" ? entering++ * STAGGER_MS : 0,
              false,
            );
            if (!open) continue;
            const z = String(2e7 + layer.order);
            layer.node.style.zIndex = z;
            // A layer stands only as high as its anchor, which stands among
            // the screen's: the anchor comes to the front with it.
            if (layer.anchor && Number(layer.anchor.style.zIndex || 0) < Number(z))
              layer.anchor.style.zIndex = z;
          }
        });
      });
    }

    go(position, { animate = true } = {}) {
      const clamped = Math.max(0, Math.min(this.steps.length - 1, position));
      const near = Math.abs(clamped - this.position) === 1;
      this.position = clamped;
      this.detail = null;
      this.apply({ animate: animate && near });
    }

    next() {
      if (this.detail !== null) {
        const details = this.screens[this.step.s].details;
        if (this.detail + 1 < details.length)
          return this.openDetail(this.detail + 1);
        return this.closeOverlays();
      }
      return this.go(this.position + 1);
    }

    prev() {
      if (this.detail !== null) {
        if (this.detail > 0) return this.openDetail(this.detail - 1);
        return this.closeOverlays();
      }
      return this.go(this.position - 1);
    }

    /** The screen the address names, if it names one. */
    goToHash() {
      const hash = decodeURIComponent(location.hash.slice(1));
      const index = this.screens.findIndex((screen) => screen.id === hash);
      if (index >= 0) this.jump(index);
    }

    jump(index) {
      const screen = this.screens[index];
      if (screen && screen.arrival !== undefined) this.go(screen.arrival);
    }

    openDetail(index) {
      const details = this.screens[this.step.s].details;
      if (!details[index]) return;
      this.detail = index;
      this.apply();
    }

    closeOverlays() {
      if (this.detail === null) return;
      this.detail = null;
      this.apply();
    }

    setMode(mode) {
      this.mode = mode;
      this.root.dataset.mode = mode;
      if (!this.within) {
        const url = new URL(location.href);
        if (mode === "present") url.searchParams.set("mode", "present");
        else url.searchParams.delete("mode");
        remember(url);
      }
      this.renderControls();
      // On a touch screen presenting takes the whole screen, browser bars
      // and all, where the browser allows it; reading gives it back.
      if (!matchMedia("(pointer: coarse)").matches) return;
      const root = this.fullScreenTarget();
      if (mode === "present" && !document.fullscreenElement) {
        root.requestFullscreen?.().catch(() => {});
      } else if (mode === "reading" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }

    labelOf(index) {
      const screen = this.screens[index];
      return (screen && screen.label) || this.title;
    }

    nextLabel() {
      const step = this.steps[this.position + 1];
      if (this.detail !== null) return "Next detail";
      if (!step) return "End";
      if (step.recall !== undefined)
        return `Recall: ${this.labelOf(step.recall)}`;
      if (step.s === this.step.s && this.step.recall === undefined) {
        return step.face !== this.step.face ? "Turn over ↻" : "Continue";
      }
      const label = this.screens[step.s].label;
      return label ? `Next: ${label}` : "Next";
    }

    /** ⋯'s way to install the site, where there is one. */
    installItem(close, button) {
      const way = installWay();
      if (way === "offer")
        return [
          button(
            "Install app",
            close(() => {
              const offer = installOffer;
              installOffer = null;
              offer?.prompt();
            }),
            "ps-install",
          ),
        ];
      if (way !== "share") return [];
      const item = button(
        "Add to Home Screen",
        () => {
          const hint = el(
            "p",
            "ps-install-hint",
            "Tap Share, then Add to Home Screen.",
          );
          item.replaceWith(hint);
        },
        "ps-install",
      );
      return [item];
    }

    /** The screen or detail showing, and where it stands, for a screen reader. */
    sayScreen() {
      if (!this.said) return;
      const { s } = this.step;
      const screen = this.screens[s];
      const said =
        this.detail !== null
          ? screen.details[this.detail].label
          : `${this.labelOf(s)}, ${s + 1} of ${this.screens.length}`;
      if (this.said.textContent !== said) this.said.textContent = said;
    }

    /** Which of the bar's controls has the focus, to find again once it is drawn anew. */
    focusedControl() {
      const active = document.activeElement;
      if (!active || !this.controls.contains(active)) return null;
      const all = [...this.controls.querySelectorAll("button, summary, a")];
      const kind = active.className.split(" ")[0] || active.tagName;
      return {
        kind,
        index: all
          .filter((one) => (one.className.split(" ")[0] || one.tagName) === kind)
          .indexOf(active),
      };
    }

    /** The focus back on the control it was on; a control gone or disabled hands it to Back. */
    refocusControl(was) {
      if (!was) return;
      const same = [...this.controls.querySelectorAll("button, summary, a")].filter(
        (one) => (one.className.split(" ")[0] || one.tagName) === was.kind,
      );
      const one = same[Math.min(was.index, same.length - 1)];
      const instead = /^ps-(back|open-detail)$/.test(was.kind)
        ? ".ps-extra button"
        : ".ps-prev";
      const target =
        one && !one.disabled ? one : this.controls.querySelector(instead);
      target?.focus({ preventScroll: true });
    }

    renderControls() {
      const controls = this.controls;
      const was = this.focusedControl();
      controls.replaceChildren();
      const button = (label, onClick, className) => {
        const b = el("button", className, label);
        b.type = "button";
        b.addEventListener("click", (event) => {
          event.stopPropagation();
          onClick();
        });
        return b;
      };
      const { s } = this.step;
      const screen = this.screens[s];

      const nav = el("div", "ps-nav");
      const prev = button("←", () => this.prev(), "ps-prev");
      prev.setAttribute("aria-label", "Back");
      const nextLabel = this.nextLabel();
      const next = button(`${nextLabel} →`, () => this.next(), "ps-next");
      // Where it leads is its own part, which a narrow bar leaves out.
      const where = nextLabel.match(/^(Next|Recall)(: .+)$/);
      if (where) {
        next.replaceChildren(
          where[1],
          el("span", "ps-next-where", where[2]),
          " →",
        );
      }
      next.disabled =
        this.position === this.steps.length - 1 && this.detail === null;
      nav.append(prev, next);

      const extra = el("div", "ps-extra");
      if (this.detail !== null) {
        extra.append(
          button(
            `↑ Back to ${screen.label || "the paperstage"}`,
            () => this.closeOverlays(),
            "ps-back",
          ),
        );
      } else {
        screen.details.forEach((detail, d) =>
          extra.append(
            button(
              `↓ ${detail.label}`,
              () => this.openDetail(d),
              "ps-open-detail",
            ),
          ),
        );
      }

      const meta = el("div", "ps-meta");
      const dots = el("div", "ps-dots");
      this.screens.forEach((_, j) => {
        const dot = button(
          "",
          () => this.jump(j),
          j === s ? "ps-dot is-on" : "ps-dot",
        );
        dot.title = this.labelOf(j);
        dot.setAttribute("aria-label", dot.title);
        if (j === s) dot.setAttribute("aria-current", "step");
        dots.append(dot);
      });
      // Where a narrow bar has no room for the dots: which screen of how many.
      const count = el("span", "ps-count", `${s + 1}/${this.screens.length}`);
      count.setAttribute("aria-hidden", "true");
      meta.append(dots, count);
      if (this.action) {
        const action = el("a", "ps-action", this.action.label);
        action.href = this.action.href;
        meta.append(action);
      }
      if (this.canAsk)
        meta.append(button("Ask ✦", () => this.ask(), "ps-ask-open"));
      // The bar keeps to playing; what prepares a talk waits behind ⋯.
      const more = el("details", "ps-more");
      const summary = el("summary", "", "⋯");
      summary.setAttribute("aria-label", "More");
      summary.title = "More";
      const menu = el("div", "ps-more-menu");
      const close = (act) => () => {
        more.open = false;
        act();
      };
      menu.append(
        button(
          "Presenter view",
          close(() => this.openPresenter()),
          "ps-presenter-open",
        ),
        button(
          "Save as PDF",
          close(() => this.savePdf()),
          "ps-save-pdf",
        ),
        button(
          "Save as video",
          close(() => this.saveVideo()),
          "ps-save-video",
        ),
        button(
          "Download",
          close(() => this.download()),
          "ps-download",
        ),
        ...(this.embed
          ? [button("Embed", close(() => this.openEmbed()), "ps-embed-open")]
          : []),
        button(
          "Keyboard shortcuts",
          close(() => this.openKeys()),
          "ps-keys-open",
        ),
        ...this.installItem(close, button),
        ...this.links.map(({ label, href }) => {
          const link = el("a", "ps-more-link", label);
          link.href = href;
          return link;
        }),
      );
      more.append(summary, menu);
      meta.append(more);
      meta.append(
        button(
          this.mode === "present" ? "Reading mode" : "Present ▶",
          () => this.setMode(this.mode === "present" ? "reading" : "present"),
          "ps-mode",
        ),
      );
      controls.append(nav, extra, meta);
      this.refocusControl(was);
    }

    /** A key pressed in the stage's window or the presenter's. */
    onKey(event) {
      const key = event.key;
      const plain = !(event.metaKey || event.ctrlKey || event.altKey);
      // A recording plays by itself: Escape stops it, no other key moves
      // it. Escape closes the video's panel, from its pace picker too.
      if (this.recording) {
        if (key === "Escape") this.recording.abort();
        if (plain) event.preventDefault();
        return;
      }
      if (this.video && key === "Escape") {
        this.video.close();
        event.preventDefault();
        return;
      }
      if (this.embedSheet && key === "Escape") {
        this.embedSheet.close();
        event.preventDefault();
        return;
      }
      if (this.keysSheet && (key === "Escape" || key === "?")) {
        this.keysSheet.close();
        event.preventDefault();
        return;
      }
      const target = event.target;
      // Tested by name: the presenter's elements belong to another window.
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ""))
        return;
      if (!plain) return;
      if (key === "ArrowRight" || key === " " || key === "PageDown")
        this.next();
      else if (key === "ArrowLeft" || key === "PageUp" || key === "Backspace")
        this.prev();
      else if (key === "ArrowDown")
        this.detail === null ? this.openDetail(0) : this.next();
      else if (key === "ArrowUp" || key === "Escape") this.closeOverlays();
      else if (/^[0-9]$/.test(key)) this.jump(Number(key));
      else if (key === "Home") this.go(0);
      else if (key === "End") this.go(this.steps.length - 1);
      else if (key === "p")
        this.setMode(this.mode === "present" ? "reading" : "present");
      else if (key === "a" && this.canAsk) this.ask();
      else if (key === "s") this.openPresenter();
      else if (key === "?") this.openKeys();
      else if (key === "f") {
        if (document.fullscreenElement) document.exitFullscreen();
        else this.fullScreenTarget().requestFullscreen().catch(() => {});
      } else return;
      event.preventDefault();
    }

    bindInput() {
      // A guest takes keys only while focus is in its holder, which a click
      // or Tab gives it; a page of its own takes them all.
      const keys = this.within || document;
      keys.addEventListener("keydown", (event) => this.onKey(event), {
        signal: this.lifetime.signal,
      });
      if (this.within) {
        this.within.classList.add("ps-guest-holder");
        if (!this.within.hasAttribute("tabindex")) this.within.tabIndex = 0;
        this.within.addEventListener(
          "pointerdown",
          (event) => {
            if (!event.target.closest("a, button, input, textarea, select, summary"))
              this.within.focus({ preventScroll: true });
          },
          { signal: this.lifetime.signal },
        );
      }

      // The browser's own Save as PDF prints the pages laid out just before;
      // a guest leaves printing to the page it is on.
      const signal = this.lifetime.signal;
      if (!this.within) {
        // Save as PDF lays them out itself, first, and waits for their
        // pictures; the browser's own print can only take them as they come.
        window.addEventListener(
          "beforeprint",
          () => {
            if (!this.printLaid) this.layPrint();
          },
          { signal },
        );
        window.addEventListener("afterprint", () => this.clearPrint(), {
          signal,
        });
      }

      if (!this.within) this.bindWheel(signal);

      let start = null;
      this.stage.addEventListener("pointerdown", (event) => {
        start = { x: event.clientX, y: event.clientY };
      });
      this.stage.addEventListener("pointerup", (event) => {
        if (!start || this.recording) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        // A tap on a touch screen turns the page as a reader expects: the
        // left third goes back, the rest goes on. What can be tapped keeps it.
        if (
          distance < 10 &&
          event.pointerType === "touch" &&
          !event.target.closest("a, button, input, textarea, select, label")
        ) {
          const { left, width } = this.stage.getBoundingClientRect();
          if (event.clientX - left < width / 3) this.prev();
          else this.next();
          return;
        }
        if (distance < 50) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0) this.next();
          else this.prev();
        } else if (dy < 0)
          this.openDetail(this.detail === null ? 0 : this.detail + 1);
        else this.closeOverlays();
      });
    }

    /**
     * The mouse wheel or a trackpad swipe, on a page of its own. Presenting,
     * a deliberate turn moves one step on or back; a trackpad's coast after
     * it moves nothing more, since the wheel must rest before the next.
     * Reading, it moves nothing and says how to. A guest leaves the wheel to
     * the page it is on.
     */
    bindWheel(signal) {
      let sum = 0;
      let turned = false;
      let rest = 0;
      this.stage.addEventListener(
        "wheel",
        (event) => {
          // A pinch zooms the page.
          if (this.recording || event.ctrlKey) return;
          const unit =
            event.deltaMode === 1
              ? 16
              : event.deltaMode === 2
                ? this.stage.clientHeight
                : 1;
          const delta =
            (Math.abs(event.deltaY) >= Math.abs(event.deltaX)
              ? event.deltaY
              : event.deltaX) * unit;
          clearTimeout(rest);
          rest = setTimeout(() => {
            turned = false;
            sum = 0;
          }, WHEEL_REST_MS);
          if (turned) return;
          sum += delta;
          if (Math.abs(sum) < WHEEL_STEP) return;
          turned = true;
          if (this.mode !== "present") {
            this.say("Move on with → or Space, back with ←; ? lists every key. Presenting, the wheel moves it too.");
            return;
          }
          if (sum > 0) this.next();
          else this.prev();
        },
        { passive: true, signal },
      );
    }

    /**
     * Pages to print: each side of each screen as it stands at its last beat,
     * then each of its details open, every one laid on a 16:9 stage of
     * 1280 by 720 and copied, so the browser's own Save as PDF gives one page
     * apiece with every piece where it stands on screen. Recalls repeat a
     * screen and get no page. The stage goes back to where it was.
     */
    layPrint() {
      this.clearPrint();
      const pages = el("div", "ps-print");
      pages.setAttribute("aria-hidden", "true");
      pages.append(...this.copyPages(true));
      this.root.append(pages);
      this.printPages = pages;
    }

    /**
     * A copy of the stage for each page, as layPrint lays them out; `forPrint`
     * readies each for what a PDF draws as it is.
     */
    copyPages(print) {
      const { position, detail } = this;
      const pages = [];
      const copy = () => {
        const page = this.stage.cloneNode(false);
        page.classList.add("ps-print-page");
        if (this.root.classList.contains("is-opening"))
          page.classList.add("is-opening");
        page.append(this.world.cloneNode(true));
        page.removeAttribute("id");
        for (const node of page.querySelectorAll("[id]"))
          node.removeAttribute("id");
        if (print) forPrint(page, this.ready);
        pages.push(page);
      };
      this.root.classList.add("is-printing");
      this.screens.forEach((screen, j) => {
        if (screen.arrival === undefined) return;
        screen.faces.forEach((face, f) => {
          const at = this.stepOf(j, f, face.beats);
          if (at === -1) return;
          this.position = at;
          this.detail = null;
          this.apply({ animate: false });
          copy();
        });
        screen.details.forEach((_, d) => {
          this.detail = d;
          this.apply({ animate: false });
          copy();
        });
      });
      this.root.classList.remove("is-printing");
      this.position = position;
      this.detail = detail;
      this.apply({ animate: false });
      return pages;
    }

    /**
     * Save as PDF from the bar. Where print keeps the page size, the
     * pictures are readied and the browser's dialog makes the PDF, its words
     * still words. On a phone or a tablet, whose print lays each page on A4,
     * the PDF is made here: each page drawn as a picture, 16:9.
     */
    async savePdf() {
      if (printKeepsPageSize()) {
        await this.readyPrint();
        // The copies fetch their pictures anew. Printed before they have,
        // the PDF would have none: the browser stops what is still loading.
        this.layPrint();
        this.printLaid = true;
        await picturesIn(this.printPages);
        window.print();
        return;
      }
      this.say("Making the PDF…", true);
      try {
        saveFile(await this.pdfFile(), fileName(this.title, "pdf"));
        this.say("");
      } catch (error) {
        console.warn("Paperstage: the PDF could not be made.", error);
        this.say("The PDF could not be made.");
      }
    }

    /**
     * The PDF made in the browser: each page as layPrint lays it out, drawn
     * as the stage shows it (filters, cut-outs, fonts and all) through an
     * SVG that holds the page and every style, picture and font it uses,
     * then put in a PDF as a JPEG at 1920 by 1080.
     */
    async pdfFile() {
      const inline = dataUrls();
      const pages = this.copyPages(false);
      const sheets = await pageSheets(fontsIn(this.root), inline, true);
      const css = sheets
        .filter(({ text, media }) => text && !/^print$/i.test(media))
        .map(({ text, media }) =>
          media && media !== "all" ? `@media ${media} {\n${text}\n}` : text,
        )
        .join("\n");
      const html = getComputedStyle(document.documentElement);
      const body = getComputedStyle(document.body);
      // What the page's root and body give the stage, which an SVG has not.
      const inherited = [...html]
        .filter((name) => name.startsWith("--"))
        .map((name) => `${name}:${html.getPropertyValue(name)}`)
        .concat(
          ["font-family", "color", "line-height"].map(
            (name) => `${name}:${body.getPropertyValue(name)}`,
          ),
        )
        .join(";");
      const rootAttributes = [...document.documentElement.attributes]
        .filter(
          ({ name }) =>
            !/^(style|xmlns|width|height|on)/.test(name) && !name.includes(":"),
        )
        .map(({ name, value }) => ` ${name}="${escapeAttribute(value)}"`)
        .join("");
      const shell = this.root.cloneNode(false);
      shell.classList.remove("is-recording");
      shell.classList.add("is-printing");
      // The outline's own styles and filters travel with it.
      for (const own of this.root.querySelectorAll(
        ":scope > style, :scope > .ps-defs",
      ))
        shell.append(own.cloneNode(true));
      const width = 1920;
      const height = 1080;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const pictures = [];
      for (const page of pages) {
        await Promise.all(
          [...page.querySelectorAll("img")].map(async (img) => {
            const src = img.getAttribute("src");
            img.removeAttribute("srcset");
            img.removeAttribute("loading");
            if (!src) return;
            const full = absolute(src, document.baseURI);
            img.setAttribute("src", (await inline(full)) ?? full);
          }),
        );
        // The page's root and body, as boxes with their attributes, so a
        // theme its root names (`[data-theme="dark"]`) still dresses it.
        const holder = document.createElement("div");
        const inner = document.createElement("div");
        for (const [box, node] of [
          [holder, document.documentElement],
          [inner, document.body],
        ])
          for (const { name, value } of node.attributes)
            if (name !== "style" && !name.startsWith("on"))
              box.setAttribute(name, value);
        holder.setAttribute(
          "style",
          `${inherited};width:1280px;height:720px;overflow:hidden`,
        );
        const style = document.createElement("style");
        style.textContent = css;
        const frame = shell.cloneNode(true);
        frame.append(page);
        inner.append(frame);
        holder.append(style, inner);
        // The SVG is the root a `:root[data-theme="dark"]` rule matches.
        const svg = `<svg xmlns="http://www.w3.org/2000/svg"${rootAttributes} width="1280" height="720" style="font-size:${html.fontSize}"><foreignObject x="0" y="0" width="1280" height="720">${new XMLSerializer().serializeToString(holder)}</foreignObject></svg>`;
        const picture = new Image();
        picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await picture.decode();
        const draw = () => {
          context.fillStyle = "#fff";
          context.fillRect(0, 0, width, height);
          context.drawImage(picture, 0, 0, width, height);
        };
        // Safari may draw an SVG's own pictures and fonts only the second time.
        draw();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        draw();
        const jpeg = await new Promise((resolve, reject) =>
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error("no JPEG"))),
            "image/jpeg",
            0.9,
          ),
        );
        pictures.push({
          bytes: new Uint8Array(await jpeg.arrayBuffer()),
          width,
          height,
        });
      }
      return pdfOf(pictures);
    }

    /** A line at the foot of the stage; empty takes it away. A busy one stays. */
    say(text, busy = false) {
      clearTimeout(this.sayTimer);
      if (!this.status) {
        this.status = el("p", "ps-status");
        this.status.setAttribute("role", "status");
        this.root.append(this.status);
      }
      this.status.textContent = text;
      this.status.hidden = !text;
      if (text && !busy)
        this.sayTimer = setTimeout(() => {
          if (this.status) this.status.hidden = true;
        }, 6000);
    }

    /** The means to record with: the browser's own, or what a test put in `media`. */
    mediaEnv() {
      return { ...mediaEnv(), ...(this.media || {}) };
    }

    /**
     * Save as video, from ⋯: a panel to pick the pace, then the talk plays
     * from the start while the browser records this tab, closes on the end
     * card and downloads. Resolves once the panel closes, however it ends.
     */
    /** What full screen fills: a guest's holder, else the whole page. */
    fullScreenTarget() {
      return this.within || document.documentElement;
    }

    /** The keys the stage takes, from ⋯ or on ?: a sheet that lists them. */
    openKeys() {
      if (this.keysSheet) return;
      const sheet = el("div", "ps-keys");
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", "Keyboard shortcuts");
      const list = el("dl", "ps-keys-list");
      const keys = [
        ["→  Space  Page Down", "Next beat, side or screen"],
        ["←  Backspace  Page Up", "Back"],
        ["↓", "Open the screen's detail, or the next"],
        ["↑  Escape", "Close the detail"],
        ["0–9", "Jump to that screen"],
        ["Home  End", "First or last step"],
        ["p", "Present, or back to reading"],
        ["s", "Presenter view, in a second window"],
        ["f", "Full screen"],
        ...(this.canAsk ? [["a", "Ask"]] : []),
        ["?", "These shortcuts"],
      ];
      for (const [key, what] of keys) list.append(el("dt", "", key), el("dd", "", what));
      const close = () => {
        if (this.keysSheet !== handle) return;
        sheet.remove();
        this.keysSheet = null;
      };
      const handle = { close };
      const done = el("button", "ps-keys-close", "Close");
      done.type = "button";
      done.addEventListener("click", (event) => {
        event.stopPropagation();
        close();
      });
      const head = el("div", "ps-keys-head");
      head.append(el("p", "ps-keys-title", "Keyboard shortcuts"), done);
      const wheel = el(
        "p",
        "ps-keys-about",
        "Presenting, a turn of the mouse wheel or a swipe on the trackpad moves on or back.",
      );
      sheet.append(head, list, wheel);
      this.keysSheet = handle;
      this.root.append(sheet);
      done.focus({ preventScroll: true });
    }

    /**
     * Embed, from ⋯: a sheet with the HTML that puts this paperstage on
     * another page, as a frame or, where the page gives its markdown, as the
     * library's script; a Copy, and the frame playing as a preview.
     */
    openEmbed() {
      if (this.embedSheet || !this.embed) return;
      const snippets = embedSnippets(this.embed, this.title);
      const sheet = el("div", "ps-embed");
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", "Embed");
      const action = (label, onClick, className) => {
        const b = el("button", className, label);
        b.type = "button";
        b.addEventListener("click", (event) => {
          event.stopPropagation();
          onClick();
        });
        return b;
      };
      const code = el("textarea", "ps-embed-code");
      code.readOnly = true;
      code.spellcheck = false;
      code.rows = 4;
      code.setAttribute("aria-label", "HTML to paste");
      const about = el("p", "ps-embed-about");
      const show = (way) => {
        code.value = snippets[way];
        about.textContent =
          way === "frame"
            ? "Paste this where your site takes HTML. It plays in a frame, with its own controls, on a page served over http(s): a file opened from your computer will not play it."
            : "Paste this into your own page: the open-source Paperstage library plays it there, in your page's own box.";
        for (const choice of choices)
          choice.setAttribute("aria-pressed", String(choice.dataset.way === way));
        copy.textContent = "Copy";
      };
      const choices = snippets.script
        ? [
            ["frame", "Frame"],
            ["script", "Script"],
          ].map(([way, label]) => {
            const choice = action(label, () => show(way), "ps-embed-choice");
            choice.dataset.way = way;
            return choice;
          })
        : [];
      const copy = action(
        "Copy",
        () => {
          const done = () => {
            copy.textContent = "Copied";
          };
          const written =
            navigator.clipboard && navigator.clipboard.writeText
              ? navigator.clipboard.writeText(code.value)
              : Promise.reject(new Error("no clipboard"));
          written.then(done, () => {
            code.focus();
            code.select();
            if (document.execCommand("copy")) done();
          });
        },
        "ps-embed-copy",
      );
      const close = () => {
        if (this.embedSheet !== handle) return;
        sheet.remove();
        this.embedSheet = null;
      };
      const handle = { close };
      const preview = el("div", "ps-embed-preview");
      const frame = document.createElement("iframe");
      frame.src = this.embed.frame;
      frame.title = `${this.title}: preview`;
      frame.loading = "lazy";
      frame.setAttribute("allow", "fullscreen");
      preview.append(frame);
      const actions = el("div", "ps-embed-actions");
      actions.append(copy, action("Close", close, "ps-embed-close"));
      const head = el("div", "ps-embed-head");
      head.append(el("p", "ps-embed-title", "Embed"));
      if (choices.length) {
        const ways = el("div", "ps-embed-ways");
        ways.setAttribute("role", "group");
        ways.setAttribute("aria-label", "How to embed");
        ways.append(...choices);
        head.append(ways);
      }
      sheet.append(head, about, code, actions, preview);
      // Keys typed in the sheet are the sheet's, Escape excepted.
      sheet.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") event.stopPropagation();
      });
      this.embedSheet = handle;
      show("frame");
      this.root.append(sheet);
      copy.focus();
    }

    saveVideo() {
      if (this.video) return this.video.done;
      const env = this.mediaEnv();
      const done = settled();
      const panel = el("div", "ps-video");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "Save as video");
      const heading = el("p", "ps-video-title", "Save as video");
      const message = el("p", "ps-video-message");
      message.setAttribute("role", "status");
      const actions = el("div", "ps-video-actions");
      const action = (label, onClick, className = "") => {
        const b = el("button", className, label);
        b.type = "button";
        b.addEventListener("click", (event) => {
          event.stopPropagation();
          onClick();
        });
        return b;
      };
      const close = () => {
        if (!this.video) return;
        const { stream } = this.video;
        if (stream) for (const track of stream.getTracks()) track.stop();
        panel.remove();
        this.video = null;
        done.resolve();
      };
      const closeButton = action("Close", close, "ps-video-close");
      this.video = { panel, close, done: done.promise, stream: null };
      // Where no tab can be recorded, the panel only says where it can.
      if (!canRecord(env)) {
        message.textContent = VIDEO_SAYS.where;
        actions.append(closeButton);
        panel.append(heading, message, actions);
        this.root.append(panel);
        closeButton.focus();
        return done.promise;
      }
      const pace = el("fieldset", "ps-video-pace");
      pace.append(el("legend", "", "Seconds per press"));
      PACES.slice()
        .sort((a, b) => a - b)
        .forEach((seconds) => {
          const label = el("label");
          const input = document.createElement("input");
          input.type = "radio";
          input.name = "ps-video-pace";
          input.value = String(seconds);
          input.checked = seconds === PACES[0];
          label.append(input, ` ${seconds} s`);
          pace.append(label);
        });
      const about = el(
        "p",
        "ps-video-about",
        "The talk plays from the start while this tab records it, and ends on a Paperstage card. When your browser asks, share this tab.",
      );
      const seconds = () =>
        Number(
          (pace.querySelector("input:checked") || { value: PACES[0] }).value,
        );
      const say = (text, ...buttons) => {
        message.textContent = text;
        actions.replaceChildren(...buttons, closeButton);
      };
      const record = action(
        "Record",
        () => {
          say("");
          this.recordVideo(seconds(), say, record).then((saved) => {
            if (saved) close();
          });
        },
        "ps-video-record",
      );
      actions.append(record, closeButton);
      panel.append(heading, about, pace, message, actions);
      this.root.append(panel);
      record.focus();
      return done.promise;
    }

    /**
     * Records the talk: asks to share this tab, and where the browser shares
     * a window or a screen instead, asks to go full screen first. Says how
     * it ended through `say`; true once the video is saved.
     */
    async recordVideo(seconds, say, again) {
      const env = this.mediaEnv();
      const type = videoType((t) => env.MediaRecorder.isTypeSupported(t));
      if (!type) {
        say(VIDEO_SAYS.where);
        return false;
      }
      const handle = `paperstage-${Math.random().toString(36).slice(2)}`;
      try {
        env.setCaptureHandle?.({ handle, permittedOrigins: ["*"] });
      } catch {
        // Only a top window names itself; it is a check, not a need.
      }
      let stream;
      try {
        stream = await env.getDisplayMedia({
          // As sharp as the tab is: a browser otherwise may send it smaller.
          video: {
            displaySurface: "browser",
            frameRate: 30,
            width: { ideal: 3840 },
            height: { ideal: 2160 },
          },
          audio: false,
          preferCurrentTab: true,
          selfBrowserSurface: "include",
          surfaceSwitching: "exclude",
        });
      } catch (error) {
        say(
          error && /NotAllowed|Abort/.test(error.name)
            ? VIDEO_SAYS.refused
            : VIDEO_SAYS.failed,
          again,
        );
        return false;
      }
      if (this.video) this.video.stream = stream;
      const stop = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      const [track] = stream.getVideoTracks();
      if (!track) {
        stop();
        say(VIDEO_SAYS.failed, again);
        return false;
      }
      const settings = track.getSettings ? track.getSettings() : {};
      const surface = settings.displaySurface || "browser";
      if (surface === "browser") {
        // Chrome tells which tab was shared; another tab is not the talk.
        const shared = track.getCaptureHandle ? track.getCaptureHandle() : undefined;
        if (shared !== undefined && (!shared || shared.handle !== handle)) {
          stop();
          say(VIDEO_SAYS.otherTab, again);
          return false;
        }
        return this.filmVideo(stream, seconds, type, false, say, again);
      }
      // A window or a screen: only the talk, full screen, is what it shows.
      return new Promise((resolve) => {
        const go = el("button", "ps-video-record", "Full screen and record");
        go.type = "button";
        go.addEventListener("click", (event) => {
          event.stopPropagation();
          Promise.resolve()
            .then(() => env.fullScreen())
            .then(
              () => this.filmVideo(stream, seconds, type, true, say, again),
              () => {
                stop();
                say(VIDEO_SAYS.noFullScreen, again);
                return false;
              },
            )
            .then(resolve);
        });
        say(VIDEO_SAYS.fullScreen, go);
        track.addEventListener(
          "ended",
          () => {
            say(VIDEO_SAYS.refused, again);
            resolve(false);
          },
          { once: true },
        );
      });
    }

    /**
     * Plays the talk from the start at `seconds` a press while the stage,
     * 16:9 in the middle of the tab with nothing over it, is cut out of the
     * shared picture and recorded; then the end card, and the download.
     * Escape, Stop, the browser's own Stop sharing or leaving full screen
     * stop it, and nothing is saved.
     */
    async filmVideo(stream, seconds, type, fullScreen, say, again) {
      const env = this.mediaEnv();
      const [track] = stream.getVideoTracks();
      const stopped = new AbortController();
      const { signal } = stopped;
      const cancel = () => stopped.abort();
      this.recording = stopped;
      track.addEventListener("ended", cancel, { signal });
      if (fullScreen)
        document.addEventListener(
          "fullscreenchange",
          () => {
            if (!document.fullscreenElement) cancel();
          },
          { signal },
        );
      const from = { position: this.position, detail: this.detail };
      const curtain = el("div", "ps-recording");
      const bar = el("div", "ps-recording-bar");
      const stopButton = el("button", "ps-recording-stop", "Stop");
      stopButton.type = "button";
      stopButton.addEventListener("click", cancel);
      bar.append(el("span", "", "● Recording · Esc stops"), stopButton);
      curtain.append(bar);
      this.root.append(curtain);
      this.root.classList.add("is-recording");
      this.detail = null;
      this.go(0, { animate: false });
      // The browser's sharing bar and full screen's notice come and go first.
      await env.wait(fullScreen ? 3500 : 800, signal);

      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      // In the page, out of the picture: some browsers draw no frames for a video elsewhere.
      video.className = "ps-recording-source";
      curtain.append(video);
      await video.play().catch(() => {});
      // The first frame, so the video opens on the talk and not on nothing.
      if (!video.videoWidth)
        await new Promise((resolve) => {
          video.addEventListener("loadeddata", resolve, { once: true });
          setTimeout(resolve, 2000);
        });
      const box = this.stage.getBoundingClientRect();
      const scale = (video.videoWidth || innerWidth) / innerWidth;
      const width = Math.max(
        2,
        2 * Math.round(Math.min(1920, box.width * scale) / 2),
      );
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = 2 * Math.round((width * 9) / 16 / 2);
      const context = canvas.getContext("2d");
      let frame = 0;
      const draw = () => {
        if (video.videoWidth) {
          // Where the stage is in the shared picture, as it is now.
          const at = this.stage.getBoundingClientRect();
          const kx = video.videoWidth / innerWidth;
          const ky = video.videoHeight / innerHeight;
          context.drawImage(
            video,
            at.left * kx,
            at.top * ky,
            at.width * kx,
            at.height * ky,
            0,
            0,
            canvas.width,
            canvas.height,
          );
        }
        frame = requestAnimationFrame(draw);
      };
      draw();
      const film = canvas.captureStream(30);
      const chunks = [];
      let failed = false;
      let recorder;
      try {
        recorder = new env.MediaRecorder(film, {
          mimeType: type.mimeType,
          videoBitsPerSecond: 8_000_000,
        });
      } catch {
        failed = true;
      }
      if (recorder) {
        recorder.addEventListener("dataavailable", (event) => {
          if (event.data && event.data.size) chunks.push(event.data);
        });
        recorder.addEventListener("error", () => {
          failed = true;
          cancel();
        });
        try {
          if (!signal.aborted) recorder.start(1000);
        } catch {
          failed = true;
        }
      }
      const ended =
        recorder && recorder.state !== "inactive"
          ? new Promise((resolve) =>
              recorder.addEventListener("stop", resolve, { once: true }),
            )
          : Promise.resolve();
      const start = env.now();
      const timetable = failed ? [] : paceSchedule(this.steps.length, seconds);
      for (const moment of timetable) {
        if (signal.aborted) break;
        await env.wait(Math.max(0, moment.at - (env.now() - start)), signal);
        if (signal.aborted) break;
        if (moment.kind === "step") this.go(moment.position);
        else if (moment.kind === "card") this.showEndCard();
      }
      // Stopped before its end, by the visitor or the browser.
      const cut = signal.aborted;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      await ended;

      cancelAnimationFrame(frame);
      for (const each of film.getTracks()) each.stop();
      for (const each of stream.getTracks()) each.stop();
      video.srcObject = null;
      cancel();
      this.recording = null;
      curtain.remove();
      this.root.querySelector(".ps-end-card")?.remove();
      this.root.classList.remove("is-recording");
      if (fullScreen && document.fullscreenElement)
        document.exitFullscreen().catch(() => {});
      this.position = from.position;
      this.detail = from.detail;
      this.apply({ animate: false });

      if (failed) {
        say(VIDEO_SAYS.failed, again);
        return false;
      }
      if (cut) {
        say(VIDEO_SAYS.stopped, again);
        return false;
      }
      if (!chunks.length) {
        say(VIDEO_SAYS.failed, again);
        return false;
      }
      const name = fileName(this.title, type.extension);
      env.save(new Blob(chunks, { type: type.mimeType.split(";")[0] }), name);
      this.say(`Saved ${name}.`);
      return true;
    }

    /** The end card: the name every video shared carries, in the stage's look. */
    showEndCard() {
      const card = el("div", "ps-end-card");
      const line = el("p");
      line.append(
        el("span", "ps-end-made", "Made with Paperstage"),
        el("span", "ps-end-dot", " · "),
        el("span", "ps-end-site", "paperstage.tech"),
      );
      card.append(line);
      this.stage.append(card);
    }

    /** Download from the bar: the paperstage as one file that plays with nothing to load. */
    async download() {
      const html = await keptFile(this);
      saveFile(new Blob([html], { type: "text/html" }), fileName(this.title));
    }

    /**
     * Readies each picture for print, once: an SVG with filters of its own
     * drawn at twice the size it can take on a printed page, and a cut-out's
     * shadow drawn as the stage casts it, small, since it is soft. The PDF
     * then holds each once instead of turning them to pixels on every page.
     * A picture that cannot be drawn (from another site) prints as it is.
     */
    async readyPrint() {
      const toPage = 1280 / Math.max(1, this.stage.clientWidth);
      const probe = el("span");
      probe.style.color = "var(--ps-shadow)";
      this.stage.append(probe);
      const shadow = getComputedStyle(probe).color;
      probe.remove();
      // The paper's grain, drawn once: as it is, every page turns to pixels.
      const grain = [
        ...getComputedStyle(this.stage, "::before").backgroundImage.matchAll(
          /url\("((?:[^"\\]|\\.)*)"\)/g,
        ),
      ].map(([, url]) => url.replace(/\\(.)/g, "$1"));
      const tiles = Promise.all(
        grain.map(async (url) => {
          const tile = new Image();
          tile.src = url;
          await tile.decode();
          const canvas = document.createElement("canvas");
          canvas.width = tile.naturalWidth;
          canvas.height = tile.naturalHeight;
          canvas.getContext("2d").drawImage(tile, 0, 0);
          return `url("${canvas.toDataURL("image/png")}")`;
        }),
      )
        .then((urls) => {
          if (urls.length)
            this.root.style.setProperty("--ps-grain-print", urls.join(", "));
        })
        .catch(() => {});
      await tiles;
      // The lamp's fall-off towards the frame, where the stage has one.
      const fall = getComputedStyle(this.stage, "::after").boxShadow;
      // Its colour comes first, before the lengths.
      const fallColor =
        fall === "none" ? null : /^(.+?)\s+-?[\d.]+px/.exec(fall);
      if (fallColor)
        this.root.style.setProperty("--ps-fall-print", fallColor[1]);
      await Promise.all(
        [...this.world.querySelectorAll(".ps-actor > .ps-body > img")].map(
          async (img) => {
            const src = img.getAttribute("src");
            if (!src || this.ready.has(src)) return;
            const picture = {};
            this.ready.set(src, picture);
            try {
              await img.decode();
              const { naturalWidth: w, naturalHeight: h } = img;
              if (!w || !h) return;
              const shown = Math.min(1280, (img.offsetWidth || 1280) * toPage);
              const draw = (width, margin, blur) => {
                const canvas = document.createElement("canvas");
                const height = Math.round((width * h) / w);
                canvas.width = width + 2 * margin;
                canvas.height = height + 2 * margin;
                const context = canvas.getContext("2d");
                if (blur) context.filter = `blur(${blur}px)`;
                context.drawImage(img, margin, margin, width, height);
                return { canvas, context, width, height };
              };
              if (await hasOwnFilters(src)) {
                picture.flat = draw(
                  Math.round(Math.max(64, shown * 2)),
                  0,
                  0,
                ).canvas.toDataURL("image/png");
              }
              if (!/rgba\(.*,\s*0\)$/.test(shadow)) {
                // drop-shadow(0.3cqmin 0.9cqmin 0.7cqmin): on a page 720 high a
                // cqmin is 7.2px, and the soft edge is about 2.5px each way.
                const scale = Math.min(1, 480 / shown);
                const margin = Math.ceil(8 * scale) + 1;
                const cast = draw(
                  Math.max(8, Math.round(shown * scale)),
                  margin,
                  2.5 * scale,
                );
                cast.context.filter = "none";
                cast.context.globalCompositeOperation = "source-in";
                cast.context.fillStyle = shadow;
                cast.context.fillRect(
                  0,
                  0,
                  cast.canvas.width,
                  cast.canvas.height,
                );
                picture.shadow = {
                  src: cast.canvas.toDataURL("image/png"),
                  box: {
                    left: `${(-100 * margin) / cast.width}%`,
                    top: `${(-100 * margin) / cast.height}%`,
                    width: `${(100 * cast.canvas.width) / cast.width}%`,
                  },
                };
              }
            } catch {
              // Prints as it is.
            }
          },
        ),
      );
    }

    clearPrint() {
      if (this.printPages) this.printPages.remove();
      this.printPages = null;
      this.printLaid = false;
    }

    /**
     * The presenter view: a second window, for the presenter's screen, with
     * the notes of what is showing, what comes next and a timer. The stage
     * writes it on every step, and its keys and buttons move the stage, so
     * the two windows never disagree. It opens on s or from the bar.
     */
    openPresenter() {
      if (this.presenter && !this.presenter.win.closed) {
        this.presenter.win.focus();
        return;
      }
      const name = `paperstage-presenter-${this.root.dataset.paperstageId || this.title}`;
      const win = window.open("", name, "popup,width=1000,height=680");
      if (!win) {
        console.warn("Paperstage: the presenter view was blocked as a popup.");
        return;
      }
      const doc = win.document;
      doc.open();
      doc.write(PRESENTER_PAGE);
      doc.close();
      doc.title = `Presenter: ${this.title}`;
      const find = (selector) => doc.querySelector(selector);
      const presenter = {
        win,
        doc,
        started: Date.now(),
        pausedAt: null,
        now: find(".pp-now-label"),
        where: find(".pp-where"),
        notes: find(".pp-notes"),
        next: find(".pp-next-label"),
        then: find(".pp-then"),
        timer: find(".pp-timer"),
        clock: find(".pp-clock"),
        pause: find(".pp-pause"),
        controller: new AbortController(),
      };
      this.presenter = presenter;
      const signal = presenter.controller.signal;
      const on = (selector, act) =>
        find(selector).addEventListener(
          "click",
          (event) => {
            act();
            event.currentTarget.blur();
          },
          { signal },
        );
      on(".pp-prev", () => this.prev());
      on(".pp-next", () => this.next());
      on(".pp-pause", () => {
        if (presenter.pausedAt === null) presenter.pausedAt = Date.now();
        else {
          presenter.started += Date.now() - presenter.pausedAt;
          presenter.pausedAt = null;
        }
        this.tickPresenter();
      });
      on(".pp-reset", () => {
        presenter.started = Date.now();
        if (presenter.pausedAt !== null) presenter.pausedAt = presenter.started;
        this.tickPresenter();
      });
      doc.addEventListener("keydown", (event) => this.onKey(event), { signal });
      win.addEventListener("pagehide", () => this.closePresenter(false), {
        signal,
      });
      const ticking = setInterval(() => this.tickPresenter(), 1000);
      signal.addEventListener("abort", () => clearInterval(ticking));
      this.renderPresenter();
    }

    /** Stops writing the presenter view; closes its window unless it closed itself. */
    closePresenter(close = true) {
      const presenter = this.presenter;
      if (!presenter) return;
      this.presenter = null;
      presenter.controller.abort();
      if (close && !presenter.win.closed) presenter.win.close();
    }

    /** The timer (it starts when the view opens) and the time of day. */
    tickPresenter() {
      const presenter = this.presenter;
      if (!presenter) return;
      if (presenter.win.closed) return this.closePresenter(false);
      const until = presenter.pausedAt ?? Date.now();
      const seconds = Math.max(
        0,
        Math.floor((until - presenter.started) / 1000),
      );
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds / 60) % 60;
      const pad = (n) => String(n).padStart(2, "0");
      presenter.timer.textContent = hours
        ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
        : `${minutes}:${pad(seconds % 60)}`;
      presenter.pause.textContent =
        presenter.pausedAt === null ? "Pause" : "Resume";
      presenter.timer.classList.toggle(
        "is-paused",
        presenter.pausedAt !== null,
      );
      presenter.clock.textContent = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    }

    /** What the presenter sees: this screen (or detail), its notes, and what comes next. */
    renderPresenter() {
      const presenter = this.presenter;
      if (!presenter) return;
      if (presenter.win.closed) return this.closePresenter(false);
      const step = this.step;
      const screen = this.screens[step.s];
      const detail = this.detail !== null ? screen.details[this.detail] : null;
      const showing = detail || screen;
      presenter.now.textContent =
        step.recall !== undefined
          ? `Recall: ${this.labelOf(step.recall)}`
          : detail
            ? detail.label
            : this.labelOf(step.s);
      const numbered = this.screens.filter((s) => s.label);
      const where = [];
      if (screen.label)
        where.push(
          `Screen ${numbered.indexOf(screen) + 1} of ${numbered.length}`,
        );
      if (detail) where.push(`detail behind ${this.labelOf(step.s)}`);
      else {
        const face = screen.faces[step.face];
        if (screen.faces.length > 1) where.push(step.face ? "back" : "front");
        if (face && face.beats > 0)
          where.push(`beat ${step.beat + 1} of ${face.beats + 1}`);
      }
      presenter.where.textContent = where.join(" · ");
      const notes = showing.node.querySelector(":scope > .ps-notes");
      if (notes) {
        presenter.notes.replaceChildren(
          ...[...notes.children].map((note) =>
            presenter.doc.importNode(note, true),
          ),
        );
      } else {
        presenter.notes.replaceChildren(
          presenter.doc.createTextNode(
            detail ? "No notes for this detail." : "No notes for this screen.",
          ),
        );
      }
      presenter.notes.classList.toggle("is-empty", !notes);
      presenter.next.textContent = this.nextLabel();
      // When the next press stays on this screen, also what follows it.
      const later = this.steps
        .slice(this.position + 1)
        .find((s) => s.s !== step.s || s.recall !== undefined);
      const staying =
        this.detail === null &&
        this.steps[this.position + 1] &&
        this.steps[this.position + 1].s === step.s &&
        this.steps[this.position + 1].recall === undefined;
      presenter.then.textContent =
        staying && later
          ? `Then: ${later.recall !== undefined ? `Recall: ${this.labelOf(later.recall)}` : this.labelOf(later.s)}`
          : "";
      presenter.doc
        .querySelector(".pp-prev")
        .toggleAttribute(
          "disabled",
          this.position === 0 && this.detail === null,
        );
      presenter.doc
        .querySelector(".pp-next")
        .toggleAttribute(
          "disabled",
          this.position === this.steps.length - 1 && this.detail === null,
        );
      this.tickPresenter();
    }

    start() {
      // A link on the page to one of its screens' names plays that screen.
      if (!this.within)
        addEventListener("hashchange", () => this.goToHash(), {
          signal: this.lifetime.signal,
        });
      // The address of a page it is a guest on is that page's own.
      const hash = this.within
        ? ""
        : decodeURIComponent(location.hash.slice(1));
      let position = 0;
      let detail = null;
      if (hash) {
        this.screens.forEach((screen) => {
          if (screen.id === hash && screen.arrival !== undefined)
            position = screen.arrival;
          screen.details.forEach((d, i) => {
            if (d.id === hash && screen.arrival !== undefined) {
              position = screen.arrival;
              detail = i;
            }
          });
        });
      }
      this.position = position;
      this.detail = detail;
      this.apply({ animate: false });
    }

    /** Stops playing: lets go of the page and takes the controls away. */
    destroy() {
      this.recording?.abort();
      this.video?.close();
      this.embedSheet?.close();
      this.keysSheet?.close();
      this.status?.remove();
      this.lifetime.abort();
      for (const move of this.poseMoves) move.cancel();
      for (const observer of this.observers) observer.disconnect();
      this.observers = [];
      this.controls.remove();
      this.exit.remove();
      this.said?.remove();
      this.clearPrint();
      this.closePresenter();
      this.root.classList.remove("is-live", "is-guest");
      this.within?.classList.remove("ps-guest-holder");
      if (window.paperstage === this) window.paperstage = null;
    }
  }

  /**
   * Plays the outline in `root`; null when it holds nothing to play. With
   * `position`, it opens at that step (the last one, if it has fewer) instead
   * of where the link's hash points. With `within`, an element on another
   * site's page that holds it, it plays as a guest there: inside that element,
   * with keys only while focus is in it, and the page's address left alone.
   */
  function mount(root, options = {}) {
    if (root.classList.contains("is-live")) return null;
    if (!root.querySelector(".ps-stage > .ps-screen")) return null;
    const paperstage = new Paperstage(root, options);
    if (!paperstage.steps.length) {
      paperstage.destroy();
      return null;
    }
    paperstage.start();
    if (options.position !== undefined) {
      paperstage.position = Math.max(
        0,
        Math.min(options.position, paperstage.steps.length - 1),
      );
      paperstage.detail = null;
      paperstage.apply({ animate: false });
    }
    window.paperstage = paperstage;
    return paperstage;
  }

  window.Paperstage = { mount };

  function init() {
    for (const root of document.querySelectorAll("[data-paperstage]"))
      mount(root);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
