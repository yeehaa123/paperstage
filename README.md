# Paperstage

Presentations in layers, written as markdown.

```sh
npm i paperstage
```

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

### Import a deck

`importDeck(bytes, options)` reads a PowerPoint file (`.pptx`) or a PDF into a paperstage outline: one slide is one screen, its title the heading, its words under it, its speaker notes a `> note:` (a stage direction, hidden while you write). The first slide is the curtain. Pictures are left behind. It answers `{ status: "read", deck: { outline, title, slides, notes, pictures } }`, `{ status: "stopped" }` when `options.signal` aborts, or `{ status: "failed", reason }`, where the reason is one of `locked` (a password), `scanned` (a PDF of page pictures with no words), `too-big` (over 100 MB), `old-powerpoint` (`.ppt`), `unsupported`, `no-words` or `damaged`. A PDF needs pdf.js, which the caller loads: `options.pdfjs` returns the `pdfjs-dist` module, so a page loads it only when a PDF is chosen. `options.onProgress(done, total)` follows the slides.

In the browser, `paperstage/import.js` (about 14 KB, the zip reader included) sets `window.PaperstageImport.importDeck`. Everything is read on the device; nothing is sent anywhere. A server that serves the script itself can import it as text: `import { importScript } from "paperstage/import-script"`.

### Embed a paperstage

`paperstage/embed.js` plays a paperstage on any page, from the address of its markdown:

```html
<div data-paperstage-src="https://example.org/talks/own-the-brain.md"></div>
<script
  src="https://cdn.jsdelivr.net/npm/paperstage@0.18.0/lib/embed.js"
  defer
></script>
```

Each element with `data-paperstage-src` fetches its file and plays it inside itself: 16:9, unless the page gives the element a height of its own. The file is fetched without cookies, so a file on another site needs `Access-Control-Allow-Origin`. Pictures and links named relative to the file are read against its address, and the stage's typefaces are loaded. It plays as a guest: keys work while focus is in it (a click or Tab gives it focus), full screen fills the screen with it, and the page keeps its own scroll and address. The script carries the stage script with it; `PaperstageEmbed.play(element)` plays one added later. Without it, or when the file cannot be fetched, the element says so and links to the file.

A site that serves its paperstages can offer both ways from the player: render with `embed: { frame, source }`, where `frame` is the address of a page that plays the paperstage alone (for an `<iframe>`) and `source` is its markdown. "Embed", under ⋯ next to Download, then opens a sheet with the HTML for a frame (first) or for this script, a Copy button and the frame as a 16:9 preview. The frame (`allow="fullscreen"`) plays on a page served over http(s), not on a file opened from disk, and the sheet says so. Relative addresses are read against the page.

`Paperstage.mount(root, { within })` plays as a guest inside `within` on a page of your own, and `PaperstageLive.render(container, text, { within: container, base })` renders as `embed.js` does.

## The format

A paperstage is a markdown file. Headings make its screens, and HTML comments that start with a dot (`<!-- .name: … -->`) are its directives. Anything the parser does not understand is left out and reported in the model's `warnings`; it never fails on content.

### The file

```md
---
title: Own the brain
author: Jan Hein Hoogstad
stage: riso
---

# Own the brain

The curtain: everything before the first screen.

## The uneasy trade

A screen.

### The figures

A detail behind that screen.
```

- **Frontmatter** (optional, `key: value` lines between `---`): `title`, `description`, `author`, `stage` and `paper`; other keys are ignored. Without a `title`, the first `#` heading names the paperstage, then the first `##` heading, then "Untitled".
- **The curtain** is everything before the first `##` heading: the title screen, played first. Its words carry the `author` (as `data-maker`). Like any screen, it shows only the pictures its actors put on it.
- **`##` starts a screen.** Its heading is shown on it (see `heading` below), and what follows comes on as its layers. Its id, for links (`#the-uneasy-trade`) and recalls, is its heading in lowercase with dashes; a repeated heading gets `-2`, `-3`.
- **`---` starts a screen without a heading**, for a picture or a quote on its own, or a point that runs on over two screens. It needs a blank line above it: a `---` right under a line of text is markdown's own heading underline. Its id is the screen it follows with `-2`, `-3` added (`#the-uneasy-trade-2`), its label (in the presenter view and the bar) is its first words or its first picture's `alt`, and it takes no act number.
- **`###` starts a detail** behind the screen above it, opened on request (↓, a swipe up, or its button) and closed with ↑ or Escape. Its id is `<screen id>--<detail id>`. A detail shows all its layers at once: beats and `keep` play no part in it, and it does not turn.
- Inside code (fenced blocks and inline spans), headings and directives are text: that is how a paperstage shows its own syntax.
- Raw HTML is shown as text. Links work for `http(s):`, `mailto:`, `#`, `/`, `./` and `../`; images for `http(s):`, `/`, `./`, `../` and `folder/` paths.

### Directives

| Directive                           | Where                 | What it does                                                     |
| ----------------------------------- | --------------------- | ---------------------------------------------------------------- |
| `<!-- .screen: … -->`               | in a screen or detail | Sets how the screen plays.                                       |
| `<!-- .place: … -->`                | before words          | Places and times the words that follow, up to the next `.place`. |
| `<!-- .actor: src="…" … -->`        | anywhere in a screen  | Puts a picture on stage.                                         |
| `<!-- .change: name … -->`          | anywhere in a screen  | Changes a named picture without taking it off.                   |
| `<!-- .remove: name -->`            | anywhere in a screen  | Takes a named layer off.                                         |
| `<!-- .thread: from="a" to="b" -->` | anywhere in a screen  | Draws a line between two named layers.                           |
| `<!-- .back -->`                    | in a counter          | Splits the screen into a front and a back.                       |
| `<!-- .recall: name -->`            | on its own line       | Brings an earlier screen back for one step.                      |
| `> note: …`                         | in a screen           | A speaker note, for the presenter view.                          |

Attribute values go in double or single quotes (`size="l"`); a bare word sets a switch (`keep`) or, for `.place` and `.actor`, names a place (`left`). Other comments are dropped.

#### `.screen`

```md
## The uneasy trade

<!-- .screen: role="counter" heading="top-left" view="down" -->
```

| Attribute | Values                                                              | Default                           |
| --------- | ------------------------------------------------------------------- | --------------------------------- |
| `role`    | `claim`, `context`, `counter`                                       | `claim`                           |
| `move`    | `open`, `slide-left`, `slide-right`, `lift`, `turn`, `fold`, `stay` | `fold` for `context`, else `open` |
| `heading` | a place (see below) or `hidden`                                     | `center`                          |
| `view`    | `down`, `level`, `up`                                               | the last view named, else `level` |
| `id`      | any text, made into an id as a heading is                           | from the heading                  |
| `clear`   | a switch                                                            | off                               |

- `role="claim"`: the screen's layers go when the next screen comes.
- `role="context"`: its layers (not its heading) stay on stage through the screens after it, as if each were kept.
- `role="counter"`: a screen with two sides, split by `<!-- .back -->`. Moving on from the front's last beat turns it over: the front's words go, its pictures turn with it (unless they name an `exit`), the heading stays, and the back's layers come on. A counter without `.back` does not turn; a `.back` in any other screen is shown after its front.
- `move="stay"` and `move="fold"` keep the screen's layers on stage, as `context` does. The other moves are accepted and currently play as `open`.
- `heading` places the screen's heading, or hides it. The script sets the heading's act number ("01 — ") in `--ps-act` for a stage to show.
- `view` moves the scenery: `down` looks into the ground, `up` into the sky. Words stay where they are. A view holds until a later screen names another.
- `clear` takes every kept layer off as the screen comes on.

#### Illustrated sets and layouts

On the first screen, `set` selects a built-in composition for a stage. Inside it, a screen’s `layout` chooses a shot. Both are optional. Neither uses the title or the screen’s link, so renaming a heading leaves the scene intact. Actors and captions are cast by `id`; replace their drawings and words to reuse a composition. Timing, persistence and changes of pose are still ordinary directions.

```md
<!-- .screen: set="playbill" -->
<!-- .actor: id="fly-star" src="./star.svg" at="50% 11%" width="13%" keep -->

# Our sky

## A closer look

<!-- .screen: layout="outro" heading="hidden" -->
<!-- .change: fly-star at="50% 58%" width="18%" -->
<!-- .place: top -->

[Start again](#curtain)
```

| Stage     | Set            | Example parts                                            | Layouts                                                                                      |
| --------- | -------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `riso`    | `playbill`     | `sky`, `fly-left`, `fly-right`, `fly-star`, `footlights` | `outro`                                                                                      |
| `riso`    | `diagram`      | `range`, `foothills`, `flowers`                          | `assembly`, `blank`, `backdrop`, `constellation`, `cover`, `reverse`, `connections`, `outro` |
| `theatre` | `observatory`  | `sky`, `stargazer`, `stars`                              | `horizon`, `sightlines`, `panorama`                                                          |
| `grocer`  | `neighborhood` | `handoff`, `flats`, `pickup`                             | `windows`, `sequence`, `street`                                                              |
| `paper`   | `engraving`    | `jam`, `birds`                                           | `jam`, `outro`                                                                               |
| `noir`    | `rooftop`      | `night`, `me`, `you`                                     | `archive`, `flipbook`, `ensemble`, `switchboard`                                             |
| `rizom`   | `grove`        | `aurora`, `roots`, `trunk`                               | `soil`, `chart`, `outro`                                                                     |

Try the [scene workshop](https://paperstage.tech/paperstage/workshop#sky) to drag and resize pinned cutouts on individual beats. Save exports `scene.md` and its drawings. Edits live in the current tab until reload. To run locally, `bun run build`, `bun scripts/preview-workshop.ts`, then `bun tools/workshop/check.ts` in another terminal to exercise editing and ZIP playback.

#### `.place`

```md
<!-- .place: left beat="1" keep id="problem" -->

When knowledge lives on someone else's platform, you borrow it back.

<!-- .place: right beat="2" enter="drop" -->

Owned, it can be corrected.
```

Words before any `.place` stand at `center` on beat 0. The words after a `.place` are one layer, up to the next `.place` (an `.actor`, `.change`, `.remove` or `.thread` in between starts a new layer with the same settings). Words at one place in a screen stand in a column.

To change a line without moving the other words, use `replace`:

```md
<!-- .place: top -->

The bench is in full sun.

<!-- .place: replace -->

Plant a tree beside it.

<!-- .place: replace beat="3" -->

Until it grows, put up a canopy.
```

The second line takes the first line's place on beat 1; the third takes it on beat 3. The row stays as tall as its tallest caption. A plain `.place` still adds a row. `replace` uses the previous place unless you name one, then replaces the last block of words there, on this side of this screen. It doesn't replace the heading. An earlier `leave` still works. A replacement without a predecessor, on the same or an earlier beat, or in a detail, gives a warning and becomes an ordinary block.

#### `.actor`

```md
<!-- .actor: src="landscape-pines" alt="A stand of pines" place="bottom-left" size="l" enter="grow" pivot="bottom" keep -->
```

`src` is required. It is either an image id (letters, digits, `-` and `_`, such as `landscape-pines`), which shows the URL the caller maps it to in `images` and nothing when it maps none, or a path or URL (`https://…`, `/…`, `./…`, `../…`, `folder/…`). Besides the layer attributes below, an actor takes:

| Attribute | Values                                              | Default                                    |
| --------- | --------------------------------------------------- | ------------------------------------------ |
| `alt`     | text                                                | empty                                      |
| `size`    | `xs`, `s`, `m`, `l`, `xl`, `full`                   | `m`                                        |
| `on`      | the `id` of another actor                           | none                                       |
| `at`      | two percentages, from left and top                  | use `place`                                |
| `pivot`   | a place or two percentages on the cutout            | center with `at`, otherwise the move's own |
| `width`   | a percentage greater than 0, up to 100%             | use `size`                                 |
| `fit`     | shrink a pinned group to clear the top row of words | off                                        |
| `lit`     | pick it out in the stage's accent: a glow of it, and on `blueprint` drawn in its accent ink; the pictures pinned on it come with it | off |

Sizes are a share of the stage's width: 8, 14, 24, 36, 52 and 100%; on a portrait stage the first five are 14, 24, 40, 60 and 80%. An actor `on` another, named before it in this screen or an earlier one, stands on it and moves with it; its place is then its spot on that actor.

To keep a tree planted in the same spot even when the picture under it changes size:

```md
<!-- .actor: id="gate" src="school" at="50% 95%" pivot="bottom" width="85%" fit keep -->
<!-- .actor: src="tree" on="gate" at="79.5% 94%" pivot="60% 96%" width="16%" enter="grow" beat="1" -->
```

The tree is 16% as wide as the gate. Its root, 60% across and 96% down its own image, lands 79.5% across and 94% down the gate. The tree grows from that point. Include transparent margins when measuring. Both coordinates run from 0% to 100%; `pivot="bottom"` means `50% 100%`. With no `on`, `at` and `width` refer to the level stage, before the camera moves. `at` overrides the position, not the direction of entry. Pinned pictures don't step back when another screen uses the same place. A child only shows while its support is visible.

`fit` makes the stated width a maximum. Put it on the picture pinned to the stage, not on each child. The player leaves space below the top row of words and shrinks the picture and its pinned children together, even if the tallest one arrives on a later beat. The pin stays put. This protects the top row; it doesn't move the pin away from the sides or lift the group above the floor.

#### Layer attributes

`.place` and `.actor` take these; `.thread` takes `beat`, `leave`, `keep` and `id`.

| Attribute | Values                                                                                                                                                                                                                        | Default                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `place`   | `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right` (or the bare word)                                                                                                         | `center`                                   |
| `beat`    | a whole number: the press it comes on at (0 comes with the screen)                                                                                                                                                            | `0`                                        |
| `leave`   | a whole number: the beat it goes at                                                                                                                                                                                           | stays                                      |
| `enter`   | a move (see below)                                                                                                                                                                                                            | a slide from its edge                      |
| `exit`    | a move, played in reverse                                                                                                                                                                                                     | `enter` reversed, else a slide to its edge |
| `from`    | `left`, `right`, `top`, `bottom`: the edge the default slide comes from                                                                                                                                                       | its place's edge                           |
| `keep`    | a switch: it stays through the next screens until removed, its `leave`, or a `clear`                                                                                                                                          | off                                        |
| `depth`   | `far`, `back`, `middle`, `near`, `front`: a layer stands behind every layer of a nearer depth; `far` and `back` pictures stand in the stage's air (`--ps-haze`), paler and softer, except a sky (a `full` picture at the top) | `middle`                                   |
| `id`      | a name, for `.change`, `.remove`, `.thread` and `on`                                                                                                                                                                          | none                                       |

A place's edge: the left corners and `left` slide from the left, the right ones from the right, `top` from the top, and `center` and the bottom row rise from the bottom. A screen has as many beats as its highest `beat` (including changes and removals) or `leave`; each press of → plays the next one. At one place, the newest screen's layers stand in front and earlier ones step back.

Moves, for `enter` and `exit`:

| Move          | What it does                                                                      |
| ------------- | --------------------------------------------------------------------------------- |
| `none`        | Appears at once.                                                                  |
| `fade`        | Fades in.                                                                         |
| `drop`        | Falls from above, tilted, and bounces once.                                       |
| `pop`         | Grows from nothing, overshoots and settles.                                       |
| `slide-left`  | Slides in from the right, moving left.                                            |
| `slide-right` | Slides in from the left, moving right.                                            |
| `rise`        | Rises from below.                                                                 |
| `hinge`       | Swings about 100° counterclockwise around its bottom-left corner and stays there. |
| `stomp`       | Drops onto its bottom edge, squashes and springs back.                            |
| `wobble`      | Pops in, then keeps rocking.                                                      |
| `grow`        | Grows from nothing in six steps.                                                  |
| `peel`        | Is uncovered from left to right, with a slight tilt.                              |
| `squash`      | Springs up from flat on its bottom edge.                                          |
| `raise`       | Swings up into place: for a piece drawn in its raised pose.                       |
| `turn`        | Flips round to face the way it is drawn.                                          |

Every move but `fade` plays in stop-motion steps, unless the stage sets `--ps-motion: smooth`; the default slide is always smooth. With reduced motion asked for, layers come and go without moving.

#### `.change`

Change only what differs. Here the tree grows at its planting spot, then the next screen takes us back to this summer:

```md
## A tree at the gate

<!-- .actor: id="tree" src="sapling" alt="Young tree" at="75% 92%" pivot="bottom" width="15%" keep -->

<!-- .place: top -->

Plant a tree.

<!-- .change: tree beat="1" src="mature-tree" alt="A spreading tree" width="45%" -->
<!-- .place: replace -->

In a few years, it will shade the bench.

## What about this summer?

<!-- .change: tree src="sapling" alt="Young tree" width="15%" -->
```

A change takes the actor's `id` as its first word and any of `at`, `width`, `src` and `alt`. It happens on `beat` (default `0`, as the screen or side opens). For example, `<!-- .change: sun at="70% 95%" -->` moves the sun without changing its size or drawing. If the actor stands `on` another picture, its coordinates still belong to that picture. The pivot, attached cutouts, threads and lifetime stay with the actor. Changing an image doesn't implicitly rewrite its description; set `alt` when its meaning changes.

The actor must be on stage at that beat. Use `keep` to change it on a later screen. Changes accumulate in beat order; on the same beat the last value for each property wins. Back and direct jumps restore the pose for that beat. Reduced motion shows the result immediately. A detail cannot change the main scene. Without the player the outline shows the original drawing; the player's printed pages use each side's final pose.

#### `.remove`

```md
<!-- .remove: problem beat="1" -->
```

Takes the layer with that `id` off at the given beat of this screen (default 0), with what stands on it. The name must belong to a layer somewhere in the paperstage.

#### `.thread`

```md
<!-- .thread: from="notes" to="team" straight beat="1" id="call" -->
```

A line between two named layers, drawn while both stand. With `straight` it is a line of light; without, it sags like a root, with a finer strand and two tendrils. It takes `beat`, `leave`, `keep` and `id`. The outline without the script leaves threads out.

#### `.back`

```md
## Two views

<!-- .screen: role="counter" -->

The front.

<!-- .back -->

The back.
```

#### `.recall`

```md
## What changes

Owned, it can be corrected.

<!-- .recall: the-uneasy-trade -->
```

After the screen it sits in, the path takes one more step: that screen as it ended, with the layers that stood at the end of the recalled screen brought back in front. The name is one word without spaces, matched as an id (so `the-uneasy-trade` or `Problem` for a screen headed "Problem"). A recall that names no screen is skipped with a warning.

#### Notes

```md
## The uneasy trade

> note: Pause here. Ask who has lost a file
> to a platform that closed.

When knowledge lives on someone else's platform, you borrow it back.
```

A blockquote whose first line starts with `note:` (any case) is a speaker note: it is taken out of the screen, kept in the screen's `notes`, and shown only in the presenter view. The lines after it that start with `>` belong to it, and it is markdown like the rest. A screen may have several; a detail may have its own.

## Playing

The script plays every outline on the page. Without it, the page is the outline: each side of each screen as a 16:9 picture, in order, with only its own parts.

| Key                    | What it does                                                     |
| ---------------------- | ---------------------------------------------------------------- |
| → , Space, Page Down   | Next beat, side or screen                                        |
| ← , Backspace, Page Up | Back                                                             |
| ↓                      | Open the screen's first detail, or the next                      |
| ↑ , Escape             | Close the detail                                                 |
| 0–9                    | Jump to that screen, counting the curtain as 0 when there is one |
| Home, End              | First or last step                                               |
| p                      | Present mode (the bar hides until hovered) or back to reading    |
| s                      | Presenter view, in a second window                               |
| f                      | Full screen                                                      |
| ?                      | The keyboard shortcuts (also under the bar's ⋯)                  |

On a touch screen, a tap on the left third goes back and elsewhere goes on; a swipe left or right moves, up opens a detail, down closes it.

Presenting, a deliberate turn of the mouse wheel or a swipe on a trackpad moves one step on or back; the wheel must rest before it moves again, so a trackpad's coast skips nothing. Reading, the wheel moves nothing and the player says which keys do. A guest on another page leaves the wheel to that page.

### Presenter view

Press s, or choose "Presenter view" under the bar's ⋯, to open a second window for the presenter's screen; the stage stays where it is, for the room. It shows what is on stage now (the screen or detail, and which side and beat), its notes, what the next press brings and the screen after it, a timer that starts when the window opens (with pause and reset) and the time of day. The two windows move together: keys pressed in either window, a clicker included, and the presenter's own back and next buttons move the stage. A browser that blocks popups opens nothing and the script writes a console warning.

### Save as PDF

"Save as PDF" under the bar's ⋯ lays the pages out, waits until every picture on them has loaded, then opens the browser's print dialog; choose "Save as PDF" there. Printing from the browser's own menu does the same. Each side of each screen becomes one 16:9 page (1280 by 720) as it stands at its last beat, with kept layers, threads and the stage's look, followed by a page for each of its details; recalls get no page. The bar does not print. It all happens in the browser: nothing is rendered on a server. Without the script, the outline prints one page per side, with only that side's parts.

A phone or a tablet prints to the paper its print dialog picks, A4 or Letter, whatever page size the page asks for. There "Save as PDF" makes the PDF itself, without the dialog: the same pages, each drawn as the stage shows it (an SVG holding the page with its styles, pictures and fonts, drawn on a canvas at 1920 by 1080) and kept as a JPEG on a 16:9 page, then downloaded as `<title>.pdf`. Its words are pictures, not text.

### Save as video

"Save as video" under the bar's ⋯ records the talk in the browser, with nothing sent to a server. The visitor picks the seconds per press (2, 3, 5 or 8; 3 to start), then Record: the browser asks to share this tab (`getDisplayMedia` with `preferCurrentTab`), the stage plays from its first step at that pace, 16:9 in the middle of the tab with the bar and every other control hidden, and closes on a card that says "Made with Paperstage · paperstage.tech" for 2.5 seconds. Only the stage is cut out of the shared picture and recorded (`MediaRecorder`), as MP4 where the browser records it and WebM elsewhere, and downloaded as `<title>.mp4` or `.webm`. Escape, the Stop below the stage or the browser's own Stop sharing ends it early, and nothing is saved.

A browser that shares a window or the whole screen instead of a tab, such as Firefox, records the talk full screen, after a second press. A phone, a tablet and Safari share no tab: there the panel says that video works in Chrome, Edge or Firefox on a computer. Each way it can fail (the share refused, another tab shared, full screen refused, the recorder failing) says so in the panel.

### Download

"Download" under the bar's ⋯ saves the paperstage as one `.html` file, named after its title, that plays in any browser without a connection. The file holds the outline as it was before it played, the page's styles, the stage script, every picture as a data URL, and the font faces the stage showed (a family's other weights and scripts keep their address and load when there is a connection). Links in the outline point back to where it came from; asking is left out, since it needs the site. What cannot be fetched, such as a sheet another site does not share, keeps its address. The file can be downloaded again from itself.

### Ways out

A page can give the player ways out, such as its site's gallery, with `links` (a label and an address each) when it renders: they sit under ⋯, so a reader in an installed app, with no back button or address bar, is never stuck. A downloaded file leaves them out. A page can also give one `action` (a label and an address), such as making a paperstage of your own: it stands in the bar on every screen, before ⋯. On a narrow screen the bar shows which screen of how many (`3/15`) where a wide one shows dots, and a link on the page to a screen's id plays that screen. Presenting on a touch screen hides the bar and has no key to leave by, so a ✕ stays in a top corner there and leads back to reading; the hidden bar takes no taps meanwhile.

On a page that is an installable site (it links a web app manifest) and is not already open as an app, ⋯ also offers to install it: "Install app" where the browser makes the offer (Chrome, Edge and others; the player keeps it in place of the browser's banner), and "Add to Home Screen" on an iPhone or iPad, which lets no page install and is told how instead. A link to the page it is on is left out.

## Stages

A paperstage's `stage` names how it is dressed. A stage is a stylesheet rule, `.paperstage[data-stage="<name>"]`, and its name is any lowercase name (`STAGE_NAME`: a letter, then letters, digits and dashes). The format ships `paper` (also the look of a paperstage that states none), `night`, `dusk` (the blue hour), `theatre` (a paper theatre, light and dark), `riso` (a risograph print), `grocer` (kraft paper, block prints and stamped headings), `noir` (a 1940s picture house in black and white), `blueprint` (a drafting sheet: pictures drawn as white lines on solid blueprint blue), `flat` (clean and modern: pictures in a few solid tones, no grain or lamp) and `site` (flat in the site's own colors), and a site's theme may define more. `theatre`, `riso`, `grocer`, `noir`, `blueprint` and `flat` are set in their own typefaces (`STAGE_FONTS`, which `renderPage` loads). A paperstage that names a stage its site does not define plays on paper, and the script writes one console warning.

Stages come in four families by how their pictures are drawn (`STAGE_FAMILIES`, `stageFamily`): cut paper (`paper`, `night`, `dusk`, `theatre`), print (`riso`, `grocer`), one ink (`noir`, `blueprint`) and flat (`flat`, `site`). A picture is drawn once per family; each stage in it lays its own inks and texture on that drawing. One ink has no drawings of its own: its stylesheet prints any picture in its single ink with a filter. A server can do that once instead, with `inkPixel` for each pixel of a picture (the built-in cut-outs come inked from `cutoutArt`), and render with `inked: true`, which leaves the live filter off.

A stage rule sets:

| Property                                                                                 | What it is                                                                                                   |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `--ps-stage`                                                                             | The stage's own name, so the script knows it is defined.                                                     |
| `--ps-paper`, `--ps-lamp`, `--ps-paper-edge`, `--ps-room`                                | The stage's surface, its light, its frame and the room around it (also the control bar).                     |
| `--ps-ink`, `--ps-ink-soft`, `--ps-haze`, `--ps-accent`, `--ps-on-accent`, `--ps-shadow` | Text, quieter text, haze, the accent and what stands on it, and the cut-outs' drop shadow.                   |
| `--ps-font-heading`, `--ps-font-body`                                                    | Fonts; the site's `--font-heading` and `--font-sans` by default.                                             |
| `--ps-ridge-1` to `-3`, `--ps-ridge-opacity-1` to `-3`                                   | The curtain's ridges, nearest first.                                                                         |
| `--ps-grain`, `--ps-grain-blend`                                                         | The paper's grain: its strength and its blend mode.                                                          |
| `--ps-motion: smooth`                                                                    | Moves play smoothly instead of in stop-motion steps.                                                         |
| `--ps-pushed-back: dark` or `fade`                                                       | A layer behind goes dark where it stands, or keeps its place with less ink, instead of shrinking and rising. |
| `--ps-spotlight: on`                                                                     | A lamp follows what just came on; `--ps-pool`, `--ps-pool-edge` and `--ps-darkness` color it.                |
| `--ps-flats: on`                                                                         | Far flats in depth; `--ps-flat-far-*` and `--ps-flat-middle-*` (`shape`, `fill`, `rim`).                     |
| `--ps-thread`, `--ps-thread-straight`, `--ps-thread-glow`, `--ps-thread-straight-glow`   | Threads: the color of a root and of a line of light, and their glow as a `filter`.                           |

Unset properties take the paper stage's values.

A paperstage's `paper` plays it on another paper than its stage's own, keeping the stage's accent and type. The format ships `cream`, `white`, `kraft`, `black` and `indigo` (`PAPERSTAGE_PAPERS`); each sets `--ps-paper`, `--ps-paper-edge`, `--ps-lamp`, `--ps-room`, `--ps-haze`, `--ps-ink`, `--ps-ink-soft`, `--ps-shadow` and the grain. A site's theme may define more as `.paperstage[data-paper="<name>"]`.

A scene is built of flats in depth: a sky or range at `far`, hills at `back`, what the screen is about at `middle`, a hedge or a wall at `near`, grass or a frame at `front`. Full-width strips with a flat bottom edge, placed at `bottom`, stack into a landscape. A stage may also style the page's hooks: `.ps-title-card` (the curtain's words, its `.ps-body` carrying `data-maker`, the paperstage's author), `.ps-heading` (a screen's name; `--ps-act` holds its act number, "01 — "), `.ps-block` (words), `.ps-actor`, `.ps-thread`, `.ps-detail` and `.ps-controls`. The page loads the site's stylesheet, so a theme's stage applies wherever the theme does.

## Example

[`examples/how-to-use-paperstage.md`](examples/how-to-use-paperstage.md) teaches the format a move per screen; it plays at [paperstage.tech](https://paperstage.tech).

## License

Apache-2.0. Copyright 2026 Jan Hein Hoogstad.
