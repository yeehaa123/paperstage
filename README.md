# Paperstage

Presentations in layers, written as markdown.

A slide replaces the one before it. A paperstage keeps its stage: words and pictures slide in from the edge they belong to, stack, and come off one by one, so the problem can stay in view while the answers arrive, and the detail waits behind a screen until someone asks for it. The source is an ordinary markdown outline that reads well on its own, prints, and plays.

```md
# Own the brain

A cooperative's memory should belong to the cooperative.

## The uneasy trade

<!-- .place: left keep id="problem" -->

When knowledge lives on someone else's platform, you borrow it back.

## What changes

<!-- .remove: problem -->

Owned, it can be corrected, verified and kept.

### How that looks in practice

Detail behind the screen, opened on request.
```

## Use

```ts
import { renderPage } from "paperstage";

const html = renderPage(markdown, { stage: "night" });
```

`renderPage` returns a whole, self-contained page: the outline, its stylesheet and the stage script that plays it. For your own page, `parsePaperstage` and `renderPaperstage` give the outline, `paperstageCss` its stylesheet and `paperstageScript` the script (also `paperstage/paperstage.css` and `paperstage/paperstage.js`).

The script plays every outline on the page when it loads. To play one later, or again after changing it, use `Paperstage.mount(root, { position })`, which returns the player (or `null` when there is nothing to play); `player.destroy()` stops it and takes its controls away.

### Live, in the browser

`paperstage/live.js` renders as you type: load it after `paperstage/paperstage.js`, then

```js
PaperstageLive.render(container, markdown); // → { title, position }
```

parses the file, renders it into `container` and plays it. Called again with the edited text, it replaces the stage and opens at the step the reader had reached. A server that serves the script itself can import it as text: `import { liveScript } from "paperstage/live-script"`.

## Stages

A paperstage's `stage` names how it is dressed. A stage is a stylesheet rule, `.paperstage[data-stage="<name>"]`; the format ships `paper` (also the look of a paperstage that states none), `night`, `dusk` (the blue hour), `theatre` (a paper theatre, light and dark), `riso` (a risograph print) and `site`, and a site's theme may define more. `theatre` and `riso` are set in their own typefaces (`STAGE_FONTS`, which `renderPage` loads). A paperstage that names a stage its site does not define plays on paper, and the script writes one console warning.

A stage rule sets:

| Property                                                                                                                             | What it is                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `--ps-stage`                                                                                                                         | The stage's own name, so the script knows it is defined.                                       |
| `--ps-paper`, `--ps-lamp`, `--ps-paper-edge`, `--ps-room`, `--ps-ink`, `--ps-ink-soft`, `--ps-haze`, `--ps-accent`, `--ps-on-accent` | Colours: the stage's surface, its light, its frame, the text and the accent.                   |
| `--ps-font-heading`, `--ps-font-body`, `--ps-font-mono`                                                                              | Fonts; the site's by default.                                                                  |
| `--ps-motion: smooth`                                                                                                                | Parts move smoothly instead of in stop-motion steps.                                           |
| `--ps-pushed-back: dark`                                                                                                             | A layer behind goes dark where it stands, instead of shrinking and rising.                     |
| `--ps-spotlight: on`                                                                                                                 | A lamp follows what just came on; `--ps-pool`, `--ps-pool-edge` and `--ps-darkness` colour it. |
| `--ps-flats: on`                                                                                                                     | Far flats in depth; `--ps-flat-far-*` and `--ps-flat-middle-*` (`shape`, `fill`, `rim`).       |
| `--ps-thread`, `--ps-thread-straight`, `--ps-thread-glow`, `--ps-thread-straight-glow`                                               | Threads: the colour of a root and of a line of light, and their glow as a `filter`.            |

It may style the page's hooks: `.ps-title-card` (the curtain's words, its `.ps-body` carrying `data-maker`, the paperstage's author), `.ps-heading` (a screen's name; `--ps-act` holds its act number, "01 — "), `.ps-block` (words), `.ps-actor`, `.ps-thread`, `.ps-detail` and `.ps-controls`. The page loads the site's stylesheet, so a theme's stage applies wherever the theme does.

## Example

[`examples/how-to-use-paperstage.md`](examples/how-to-use-paperstage.md) teaches the format a move per screen; it plays at [paperstage.tech](https://paperstage.tech).

## License

Apache-2.0. Copyright 2026 Jan Hein Hoogstad.
