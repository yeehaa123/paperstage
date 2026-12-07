# Storyfold: plan

Storyfold is presentations in layers, written as markdown: this library (`storyfold` on npm, Apache-2.0) and storyfold.tech, where anyone writes one and watches it play.

## Decisions

- **Owner.** Storyfold is Jan Hein Hoogstad's own work, not Rizom's. The library lives in this repository; Yeehaa Holding B.V. runs the product.
- **Platform.** storyfold.tech is a brain on Rizom's open-source platform (AGPL core, Apache-2.0 sites and themes), with the `storyfold`, `storyfold-intake` and `storyfold-answer` capabilities and the `@rizom/site-storyfold` site.
- **Hosting.** Rizom hosts storyfold.tech in its fleet. Yeehaa Holding B.V. pays Rizom B.V. a monthly hosting fee, as any customer would. Moving to self-hosting stays possible later; nothing in the code ties storyfold.tech to the fleet.
- **Look.** The showcase plays on the `riso` stage: a risograph print, with fluorescent inks on black at night. Each visitor gets the light or the dark print from their own setting (`themeMode: system`). `theatre`, `dusk` and `night` ship as presets.
- **Free.** The try page, the built-in cut-out sets and public storyfolds. An unlisted storyfold made on the try page expires after 30 days unless it is claimed by email.
- **Paid.** No accounts. A private storyfold is encrypted in the browser before it is saved: the server holds only ciphertext, and the key travels in the link's fragment (`storyfold.tech/s/<id>#<key>`), which never reaches the server. A second, secret link lets its holder edit. Agent access (MCP) works with a personal token: the agent sends markdown and gets the private link back; on that path the server sees the content while it encrypts it and keeps no key ("encrypted at rest", said plainly).
- **Price.** A monthly subscription, cancellable at any time, with a yearly option at a discount. It covers private storyfolds and agent access.

## Phases

### 1. For the No Excuses Fund (deadline 15 December 2026, US Pacific)

1. **Pictures on the try page.** Built-in cut-out sets anyone can name in their markdown (`src="set/name"`): the landscape set, plus people, objects, and shapes and arrows, drawn in the riso style and served by storyfold.tech. The try page opens with a filled-in example that uses them.
2. **The try page in the riso look.** It is a forms-engine page today, in the brain's generic look; it takes the site's riso type and colours, and shows the storyfold it makes at once.
3. **The social card.** A shared storyfold.tech link shows a riso card with the storyfold's title; check it on LinkedIn, Slack and in the fund's form.
4. **Evidence of use.** Three or four real storyfolds in different styles (the Storyfold pitch itself among them), listed at `/storyfolds` and linked from the showcase's last screen.
5. **The application.** Drafted from the fund's criteria (working product, technical execution, insight into the problem, evidence of use, potential, originality); applicant Yeehaa Holding B.V.; discloses the Rizom platform under its licences; submitted by Jan Hein after a final read.

### 2. Private storyfolds

1. Client-side encryption (Web Crypto, AES-GCM) of the markdown and its uploaded images; a key per storyfold in the link fragment, and an edit secret.
2. A viewer that fetches ciphertext, decrypts in the browser and plays it with the library; the outline page stays readable only after decryption, so private storyfolds are not indexed and get a generic card.
3. Uploads for private storyfolds, encrypted the same way.
4. A clear warning: a lost link cannot be recovered.

### 3. Paid

1. Payment (a monthly or yearly subscription) that issues a personal token by email; the claim-by-email flow covers receipts and lost tokens.
2. The token unlocks private storyfolds and agent access.
3. Agent access: an MCP endpoint with `create`, `update` and `list` for a token's storyfolds, returning private links.
4. The hosting agreement between Yeehaa Holding B.V. and Rizom B.V.

### 4. Presenting

1. A presenter view: notes and what is next, in a second window.
2. A stage in your own brand: colours, type and cut-outs from a short definition.
3. PDF export of the outline.

### 5. The library

1. A format reference in the README: every directive with an example, and the stage contract.
2. Npm ownership: add Jan Hein's personal npm account as an owner (today only `rizom-admin`).
3. Releases: bump `version`, push a `v<version>` tag; the release workflow publishes through trusted publishing.

## Open

- The price itself, monthly and yearly.
- Which cut-out sets come first, after the landscape set.
- Trademark search for "Storyfold" before a paid launch.
