# Storyfold

Presentations in layers, written as markdown.

A slide replaces the one before it. A storyfold keeps its stage: words and pictures slide in from the edge they belong to, stack, and come off one by one, so the problem can stay in view while the answers arrive, and the detail waits behind a screen until someone asks for it. The source is an ordinary markdown outline that reads well on its own, prints, and plays.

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
import { renderPage } from "storyfold";

const html = renderPage(markdown, { stage: "night" });
```

`renderPage` returns a whole, self-contained page: the outline, its stylesheet and the stage script that plays it. For your own page, `parseStoryfold` and `renderStoryfold` give the outline, `storyfoldCss` its stylesheet and `storyfoldScript` the script (also `storyfold/storyfold.css` and `storyfold/storyfold.js`).

## Stages

A storyfold's `stage` names how it is dressed. A stage is a stylesheet rule, `.storyfold[data-stage="<name>"]`; the format ships `paper` (also the look of a storyfold that states none), `night`, `dusk` (the blue hour), `theatre` (a paper theatre, light and dark), `riso` (a risograph print) and `site`, and a site's theme may define more. `theatre` and `riso` are set in their own typefaces (`STAGE_FONTS`, which `renderPage` loads). A storyfold that names a stage its site does not define plays on paper, and the script writes one console warning.

A stage rule sets:

| Property                                                                                                                             | What it is                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `--sf-stage`                                                                                                                         | The stage's own name, so the script knows it is defined.                                       |
| `--sf-paper`, `--sf-lamp`, `--sf-paper-edge`, `--sf-room`, `--sf-ink`, `--sf-ink-soft`, `--sf-haze`, `--sf-accent`, `--sf-on-accent` | Colours: the stage's surface, its light, its frame, the text and the accent.                   |
| `--sf-font-heading`, `--sf-font-body`, `--sf-font-mono`                                                                              | Fonts; the site's by default.                                                                  |
| `--sf-motion: smooth`                                                                                                                | Parts move smoothly instead of in stop-motion steps.                                           |
| `--sf-pushed-back: dark`                                                                                                             | A layer behind goes dark where it stands, instead of shrinking and rising.                     |
| `--sf-spotlight: on`                                                                                                                 | A lamp follows what just came on; `--sf-pool`, `--sf-pool-edge` and `--sf-darkness` colour it. |
| `--sf-flats: on`                                                                                                                     | Far flats in depth; `--sf-flat-far-*` and `--sf-flat-middle-*` (`shape`, `fill`, `rim`).       |
| `--sf-thread`, `--sf-thread-straight`, `--sf-thread-glow`, `--sf-thread-straight-glow`                                               | Threads: the colour of a root and of a line of light, and their glow as a `filter`.            |

It may style the page's hooks: `.sf-title-card` (the curtain's words, its `.sf-body` carrying `data-maker`, the storyfold's author), `.sf-heading` (a screen's name; `--sf-act` holds its act number, "01 — "), `.sf-block` (words), `.sf-actor`, `.sf-thread`, `.sf-detail` and `.sf-controls`. The page loads the site's stylesheet, so a theme's stage applies wherever the theme does.

## Example

[`examples/how-to-use-storyfold.md`](examples/how-to-use-storyfold.md) teaches the format a move per screen; it plays at [storyfold.tech](https://storyfold.tech).

## License

Apache-2.0. Copyright 2026 Jan Hein Hoogstad.
