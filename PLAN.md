# Paperstage: plan

Paperstage is presentations in layers, written as markdown: this library (`paperstage` on npm, Apache-2.0) and paperstage.tech, where anyone writes one and watches it play.

## Decisions

- **Name.** Paperstage, chosen on 2026-12-07 over the first name, Storyfold: a UK mark for "Storyfold" (UK00004434596, Storyfold Limited) covers software as a service, and the name was crowded. A TMview search found no mark for Paperstage; it was free on npm and as a .tech domain.
- **Owner.** Paperstage is Jan Hein Hoogstad's own work, not Rizom's. The library lives in this repository; Yeehaa Holding B.V. runs the product.
- **Platform.** paperstage.tech is a brain on Rizom's open-source platform (AGPL core, Apache-2.0 sites and themes), with the `paperstage`, `paperstage-intake` and `paperstage-answer` capabilities and the `@rizom/site-paperstage` site.
- **Hosting.** Rizom hosts paperstage.tech in its fleet. Yeehaa Holding B.V. pays Rizom B.V. a monthly hosting fee, as any customer would. Moving to self-hosting stays possible later; nothing in the code ties paperstage.tech to the fleet.
- **Look.** The showcase plays on the `riso` stage: a risograph print, with fluorescent inks on black at night. Each visitor gets the light or the dark print from their own setting (`themeMode: system`). `theatre`, `dusk` and `night` ship as presets.
- **Free, and generous on purpose.** Everything needed to make and give a talk: the editor, every stage and shelf, five drawings a day with a verified email, Write it, Play, presenter view, Save as PDF, public and unlisted links, the gallery, and My paperstages. An unlisted paperstage expires after 30 days unless it is claimed by email. It is not a trial and does not run out.
- **Paid: four things.**
  - **Private paperstages.** Encrypted in the browser before they are saved: the server holds only ciphertext, and the key travels in the link's fragment (`paperstage.tech/s/<id>#<key>`), which never reaches the server. A second, secret link lets its holder edit.
  - **Agent access.** An MCP endpoint with a personal token: the agent sends markdown and gets the link back. On that path the server sees the content while it encrypts it and keeps no key ("encrypted at rest", said plainly).
  - **Your brand.** Your logo, colors and heading type as a stage of your own.
  - **More drawings.** 25 a day instead of 5.
- **No accounts.** The subscription belongs to the signed-in email (the sign-in link or six-digit code that already runs My paperstages). Only agents get a token, shown once after subscribing and replaceable from My paperstages.
- **Price.** $10 a month or $96 a year (20% off), cancellable at any time, charged in dollars; the payment provider adds VAT where it applies.
- **Why it is paid: open source that stays maintained.** The player is the `paperstage` library, Apache-2.0, usable on any site, and paperstage.tech runs on Rizom's open-source platform. A talk is plain markdown that goes anywhere. The subscription pays for the hosting, the drawing and writing, and the time to keep the library developed. The messaging says so plainly, without hard sell: "Paperstage is open source. If it's useful to you, the paid plan is how it stays maintained."
- **When a subscription ends.** Talks already made keep working, private and branded ones too, because their links are out in the world. The paid features stop for new work until the visitor subscribes again.

## Phases

### 1. For the No Excuses Fund (deadline 15 December 2026, US Pacific)

1. **Write and watch.** The try page becomes a full-screen editor in the riso look: markdown on the left, the stage playing it live on the right (the library runs in the browser, so the preview needs no server). It replaces the forms-engine page.
2. **Pictures.** Built-in cut-out sets anyone can name in their markdown (`src="set/name"`): landscape, shapes and arrows, people, and objects, six to eight pieces each, drawn in the riso style and served by paperstage.tech. A name that is not in a set plays as a labelled riso shape, never a gap. A drawer in the editor inserts a cut-out with a click.
3. **Effects as buttons.** Keep on stage, turn over and detail behind are buttons in the editor; nobody needs to read about HTML comments.
4. **Share.** After making one: the link, the social card it will show, present now, and claim by email. The card is a riso card with the paperstage's title; check it on LinkedIn, Slack and in the fund's form.
5. **Present mode.** Full screen, keyboard and clicker, swipe on a phone.
6. **The gallery.** `/paperstages` shows each paperstage as a riso picture of its first screen.
7. **Evidence of use.** Three or four real paperstages in different styles (the Paperstage pitch itself among them), in the gallery and linked from the showcase's last screen.
8. **Templates.** A pitch, a lesson, a story and an explainer to start from, instead of one example. If time allows.
9. **Generated cut-outs.** Any name that is not in a set is drawn on the spot as a riso cut-out by the brain's image model (a fixed style prompt, background removed, reduced to the riso inks), shown as a placeholder until it is ready, kept once drawn, capped per visitor, with a way to redraw. After the drawn sets work; a bonus if time allows.
10. **The application.** Drafted from the fund's criteria (working product, technical execution, insight into the problem, evidence of use, potential, originality); applicant Yeehaa Holding B.V.; discloses the Rizom platform under its licences; submitted by Jan Hein after a final read. Written by Sunday 13 December, so the Hacker News numbers are the only thing added on launch day.
11. **Launch, in this order.**
    - **Friday 11 December, 08:00 Amsterdam:** the LinkedIn post. Storyfold is now Paperstage, and anyone can build one at paperstage.tech, with set pieces or pieces they draw. It opens from the point made in the Storyfold thread: you think in elements, not slides, and an element can come, go and come back as often as the argument needs. With a short screen recording of the editor. (The rename comment on the original Storyfold post went out on 9 December.)
    - **Sunday 13 December:** the application written, everything but the Hacker News numbers.
    - **Monday 14 December, 08:00 US Pacific (Tuesday 00:00 Taipei):** the Show HN, written for HN: the markdown outline, the small open-source player, no account. Jan Hein answers the comments in the first two hours. Traction shows within a day, and about 40 hours remain before the deadline, so one day is enough if the application is already written.
    - **Monday evening or Tuesday:** the HN numbers go into the application, then it is submitted before the end of 15 December, US Pacific.
    - **Before the launch:** the samples' skies released (library 0.7.0, then brains and the fleet), and the day's spend cap raised to $50 for launch day and the day after (about 900 drawn pieces a day), then back to $5. That needs the cap to be the brain's only daily limit; until then drawing and writing stop at a hundred a day, whatever the cap.

### 2. Private paperstages

1. Client-side encryption (Web Crypto, AES-GCM) of the markdown and its uploaded images; a key per paperstage in the link fragment, and an edit secret.
2. A viewer that fetches ciphertext, decrypts in the browser and plays it with the library; the outline page stays readable only after decryption, so private paperstages are not indexed and get a generic card.
3. Uploads for private paperstages, encrypted the same way.
4. A clear warning: a lost link cannot be recovered.

### 3. Paid

Before the application: only the Pricing page. The application cites the plan and the number of people waiting for it; checkout is not needed to show the business model.

1. **Pricing page** at `/pricing`, linked in the footer and from About. Free and Paid side by side, the price, the open-source paragraph, and "Tell me when it opens", which adds the address to the newsletter with a `paid-waitlist` mark. The count of that list is the evidence of demand the application cites.
2. **Payments in test mode.** The provider's hosted checkout and customer portal, so no card data reaches paperstage.tech; a signed webhook sets the email's subscription (active until a date, or lapsed). Subscribe sits on the pricing page and wherever a paid feature is offered; "Manage your subscription" on My paperstages. Built as a general billing capability on the platform, not inside the paperstage plugins.
3. **More drawings**: the first paid feature, since it is one number.
4. **Your brand**: logo (PNG or WebP with transparency; never SVG), paper, ink and accent colors checked for contrast, a heading font from a short list; previewed free with a "Preview" ribbon, made only with a subscription.
5. **Private paperstages** (phase 2).
6. **Agent access**: an MCP endpoint with `create`, `update` and `list` for the token's paperstages.
7. **Live.** Live keys as fleet secrets, terms and privacy updated, the waitlist mailed, Jan Hein makes the first purchase.
8. The hosting agreement between Yeehaa Holding B.V. and Rizom B.V.

### 4. Presenting

1. ~~A presenter view: notes and what is next, in a second window.~~ Live.
2. A stage in your own brand: moved to Paid.
3. ~~PDF export of the outline.~~ Live, as Save as PDF.
4. ~~Movie export, free, in your own browser.~~ Built, as Save as video: the visitor picks the seconds per press, the browser records its own tab, MP4 where it can and WebM elsewhere, closing on a Paperstage end card. Rehearsal timing as a pace is still to come.
   - Later, only if people ask for it (from phones, in vertical or square formats, or from their agents): rendering on the server, frame by frame at 1080p, as a paid feature with a monthly cap, since each export costs minutes of server time. Not before that demand shows.

### 5. The library

1. A format reference in the README: every directive with an example, and the stage contract.
2. Npm ownership: add Jan Hein's personal npm account as an owner (today only `rizom-admin`).
3. Releases: bump `version`, push a `v<version>` tag; the release workflow publishes through trusted publishing.

### 6. Readers

A paperstage already plays anywhere a browser runs. A native reader would wrap the same engine in a web view, so readers get the same thing with less work by installing the site and keeping a paperstage as a file. After the launch.

1. **Install and read offline.** paperstage.tech becomes an installable web app: a manifest and a service worker that caches `live.js`, the stage CSS and each opened paperstage's pieces. It goes on the home screen, opens full screen and plays without a connection. The brain serves the manifest and the worker.
2. **Download as a file.** A "Download" next to Save as PDF: one self-contained `.html` with the script, the CSS and the pieces inlined, built on the live-script export. It opens in any browser, can be mailed or archived, and needs no server.
3. **Someday: a native presenter.** Only if people ask for it after the launch. What a browser does badly is presenting: the stage on a second screen or over AirPlay, the phone as a clicker, notes on the laptop. A Tauri (desktop) or Capacitor (mobile) shell around the same `live.js`, one codebase and no fork of the engine, that also opens a paperstage file.

## Open

- The payment provider (Stripe recommended: hosted checkout, customer portal, Stripe Tax) and that Yeehaa Holding B.V. is the merchant.
- Which pieces go in each cut-out set.
- A clearance search by a trademark attorney before a paid launch.
- Before the first mailing, a lawyer checks the newsletter's legal basis. The "No news, thanks" box relies on the soft opt-in of Telecommunicatiewet article 11.7, and whether a free drawing service counts as the "sale of a product or service" it requires is not settled. If it does not, the box becomes an unticked "Send me news" (explicit consent) and the brain's consent notice (`CONSENT_NOTICE` in `plugins/paperstage-intake/src/access.ts`) gets a new version.
