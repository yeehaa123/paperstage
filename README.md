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

A stage is a stylesheet rule, `.storyfold[data-stage="name"]`, setting `--sf-*` tokens; `paper`, `night` and `site` come built in, and a site may define its own.

## License

Apache-2.0. Copyright 2026 Jan Hein Hoogstad.
