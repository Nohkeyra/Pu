# Wawasan visual architecture (v1.3.175)

## Ownership: edit existing rules, do not add a newer override

| Responsibility | Owner | Other files |
|---|---|---|
| Semantic/brand token values | `tokens/colors.css` only (`:root`/`.dark` and accent roles) | Do not redefine token values inside a page for app-wide effects. |
| Radius/shadow scales | `tokens/radius.css`, `tokens/shadows.css`, and active overrides in `src/index.css` | Keep intentional page-specific component values scoped to the component. |
| Tailwind utility *exposure* | `src/index.css` `@theme` (semantic utilities such as `text-foreground`, `text-muted-foreground`, `bg-card`, `bg-secondary`, `border-border`) | Reference independent semantic properties; never declare palette values here. Raw palette classes such as `text-stone-500` or `bg-white` render Tailwind's own colours, not tokens: an `@theme` block only works inside the Tailwind entry, so files imported from `main.tsx` must not declare one (the dead palette block once in `wawasan-four-colour-theme.css` was removed, owner decision 2026-12-16). Use the semantic utilities instead; `scripts/order-color-tokens.test.cjs` holds the Order area to that. |
| Customer ambient botanical (full-page) | `src/wawasan-page-backgrounds.css` | Do not recreate `.customer-page::before` elsewhere. |
| Order page floral positions | `src/components/customer-pages.css` | Edit the existing desktop/mobile rules; do not add V8/V9 overrides. |
| Calendar/Profile/Settings ambient florals | `src/wawasan-page-backgrounds.css` | Kept behind foreground content. |
| Theme/light-dark sync | `src/context/ThemeContext.tsx` and `src/context/SettingsContext.tsx` | Preserve branding sync; SettingsContext owns the active local palette role. |
| Landing base styles | `src/pages/landing-page.css` | `heritage-hero.css` is intentionally more specific for the current hero. |
| Current heritage hero visuals | `src/pages/heritage-hero.css` | Do not add another hero overlay stylesheet. |
| AIDesigner landing pieces (`.landing-card`, eyebrow/title/lede, pill, round button, gold button, section layouts) | end of `src/pages/landing-page.css` | Reuse these classes for new landing sections instead of per-section styles. |
| AIDesigner patterns inside the app (eyebrow, Uncial titles, 14px cards) | end of `src/styles/wawasan-brand-system.css` | Add a page's card or heading selector to the shared lists; rules start at `:root` to win over lazy page sheets. Card/button radii come from `--ui-radius-card` / `--ui-radius-button` in `tokens/radius.css`. |

### Token rule

Tailwind v4 emits the `@theme` custom properties. Reusing the exact same custom property in its own value (`--color-foo: var(--color-foo)`) creates a circular reference and can invalidate the computed value. Use an independent source variable instead:

```css
/* Active palette in :root/.dark */
--wawasan-source-color-surface: var(--ui-surface);
--color-surface: var(--wawasan-source-color-surface); /* compatibility for direct CSS users */

/* Tailwind utilities */
@theme {
  --color-surface: var(--wawasan-source-color-surface);
}
```

To change a token, edit the **source value**, not the Tailwind exposure mapping. Since 2026-12-15 the owner's AIDesigner reference is the visual source for the whole app (see AGENTS.md › Design System): dark is espresso #211A19 / surface #2E2726 / border #4D4643 / cream #FFF8EC / gold #FFB02E, and light brand frames stay forest green (#354A32; the owner rejected espresso frames on 2026-12-16 because they read as black on cream). The current approved light palette is Botanical Oatmeal: #F7F3EE canvas, #F0EBE3 raised surfaces, #D1C9BC borders, #222528 ink, #5A626A muted, #E5C37A gold and #C05712 action (adjusted from #C75912 for white-label contrast). The dark palette retains its Espresso master values. Legacy HSL triples are replaced by semantic full-color values, so card, input, text, ring and action utilities follow the active theme. Compatibility shade names remain aliases for existing components. Accent choices change the action token without changing danger colors; native status-bar swatches and artwork remain independent. Shared label motifs use the existing inline luminance mask with theme-controlled tint and fade; ambient backgrounds use the owner-supplied light botanical image and the approved dark botanical artwork, optimized as local WebP files. The old batik remains in label masks, borders and intentional heritage decoration; it is not a full-page customer wallpaper. Light opacity is 90%, dark 62% to blend with the existing Espresso canvas. Desktop repeats horizontally, mobile covers the viewport. Card depth, serving selection glow and navigation glows use derived theme colors. The CTA retains #C05712 for 4.5:1 white-label contrast. Orange **text** uses the separate `--ui-action-text` token, never `--ui-action`: #C05712 measures only 4.12:1 on the #F7F3EE canvas and 3.84:1 on #F0EBE3 raised surfaces. In light mode the token mixes 80% of the active action colour with 20% ink, reaching 4.95:1 or better on canvas, raised and surface panels for every accent. In dark mode it equals the action colour, except the green accent, which mixes toward paper to stay above 4.5:1. Fills, borders, rings and focus outlines keep `--ui-action`. The "Pak Usop" brand caption keeps its original colour. Customer text has a 12px minimum, apart from protected brand text and `aria-hidden` decorative artwork. Slight shade differences are intentional where old HSL values disagreed with the semantic source.

Confirmed green (owner, 2026-12-25): once a finance office accepted its address, only the tick beside "Disahkan" is lit. Old → the whole finance box had a green edge and glow → new → the box looks like every other box and the tick is fluorescent green with its own glow (`.ui-lit-check`, `LitCheck.tsx`) → reason: his words, "Tak jadi la container menyala tu, restore container, kekalkan icon menyala sahaja, tapi warnakan icon hijau fluorocent menyala". `--ui-lit` is #39FF14 in both themes with a dark line (`--ui-lit-line`) around it, because neon alone disappears on a pale field. The word keeps `--ui-confirmed` (#1B7A3A in light, #4FD67F in dark), at least 4.55:1 on every light panel and 7.85:1 on every dark one. Neither is used for anything else; `--ui-success` stays the quiet green for ordinary status. The finance office's answer page (`#/kewangan`) is always light, like the mail it comes from, and has no app frame.

### Before changing UI

1. Search for the selector across `src/**/*.css`, JSX and TSX, and check actual DOM classes.
2. Identify the owner in the table above, then modify **that existing rule**.
3. Add a media or state variant only when intentional; remove obsolete variants after comparing the resulting styles.
4. Run `npm run lint:visual`, project lint/build and screenshot comparisons in supported environments.
5. Compare viewport widths 320/360/390/768/1024 px in light/dark, including safe areas and reduced motion.

`lint:visual` is a **static architecture check**, not a replacement for a browser, Android WebView, accessibility or visual regression suite.


## Current presentation owners

The superseded `wawasan-editorial-v2.css`, `wawasan-creative-v6.css` and
`pages/living-canvas-v31.css` are removed. Their active responsibilities now live
in the page/component owners, rather than in successive global overrides.

- `components/ui/shared-interface.css`: portal elevations, shared sizing variables, toasts,
  and APK footer reservation only.
- `components/customer-pages.css`: shared customer header, forms, settings and
  native density; `pages/customer-calendar-profile.css`: calendar and profile access.
- `pages/heritage-hero.css`: the web landing hero (the APK starts on Login, Home or
  Admin and never renders the landing page, its top navigation or its footer).
- `pages/customer-dashboard.css`, `pages/login-page.css`: dashboard and access screens.
- `components/admin/admin-panel.css`, `components/profile/profile-dashboard.css`,
  `components/layout/bottom-navigation-polish.css`: their respective feature chrome.
- Primary navigation per platform (2026-12-15): the APK renders `BottomNavigation`
  only; the web renders `CustomerTopNav` inside `CustomerPageHeader` (inline links from
  1024px, one menu button below it; the menu is a Radix dialog anchored under the header,
  so it closes on Escape and outside click and returns focus to its button). Top-level
  pages carry no header Back on either platform; a nested screen passes `back`, and its ←
  takes the menu button's place. The theme toggle sits in the header only. Without a
  dock, web customer content ends with 48px of room and the Order step action sticks
  10px above the viewport edge. The menu sheet is portalled outside `.customer-page`,
  so its styles read global `--ui-*` tokens, never page-scoped `--customer-*` ones.
- `styles/living-canvas-order.css`: state-driven order illustration, including its
  native variant. `wawasan-four-colour-theme.css` holds shared focus, field and reduced-motion states only.

The order wizard now uses each step's existing progression action. The repeated
progression control inside the supporting quote panel is removed. Validation,
submission handlers and stored data are unchanged.

`e2e/platform-restyle.spec.ts` exercises both themes, desktop/mobile web and the
native presentation marker at compact, phone and landscape viewports. This
browser emulation does not verify a physical Android WebView or native plugins.

The shared customer header is the only header on the web, the landing included (owner
decision K1, 2026-12-15): `LandingPage` renders `CustomerPageHeader` and, under it, the
sticky in-page `LandingSectionNav` (`src/pages/landing-page.css`). The header's colour
variables are declared on `.customer-page-header` itself, so it works outside `.customer-page`.
Its bar is `auto | 1fr | auto` and the brand is start-aligned in the middle track, right after
the start controls (owner, 2026-12-16). Centring it in that room left it 22–27px off the screen
centre on phones, because the start (☰ or logo mark) and the actions are unequal; true centring
with equal side slots would leave it 104px at 320px and force two lines. The wordmark stays on one line at every width: the brand button
is a size container and the font size is `(100cqw - 8px) / 11.8` (Uncial is about 11.1em
wide locally and up to ~11.6em on the CI runner, so 11.8 keeps ≥8px spare room; was 11.4 until
2026-12-16, which left 6px at 340px in CI), clamped to 12–18px (17px in the APK). Below 400px the small logo mark is hidden when a
menu button or ← already fills the start; below 360px the "Pak Usop" caption is hidden (D1).
The app shell's `overflow-x: hidden` would stop the section row from sticking, so on the
landing its ancestors use `overflow-x: clip` instead. The section links are centred at every
width (owner, 2026-12-20): below 560px they were left-aligned with an empty gap on the right →
auto margins on the first and last link now centre the row when it fits and fall to zero when
it overflows, so a narrow screen still scrolls from the first link → phones match desktop. Admin header controls are icon-only
44px targets (`admin-panel.css`, K7).

The small drawn box is gone (owner, 2026-12-30). `components/brand/PlateArtwork.tsx`
is the one plate for login, the order scene and its docked bar while no dish is chosen.
The leafy lunch-box picture (`assets/illustrations/catering-lunchbox-success.webp`) stays on the
menu note and the sent screen (owner, 2026-12-30).

`components/order/OrderPreviewProgress.tsx` owns the shared preview state and
derives its labels, pax and serving style from OrderForm. Its initial scene
scrolls normally; the existing progress navigation stays below the measured
header and becomes a compact preview after the scene leaves view. Its actions
remain available through the progress menu. The existing keyboard hook reduces
the mini preview to a text row, and the form focus guard checks the actual
header/progress heights. The desktop summary also reserves the measured progress
height to stay clear of the sticky bar. The existing Dialog primitive supplies the bottom
preview sheet, focus trap, Escape handling and return focus. No extra native
permission or animation dependency is required. The order route uses
`overflow-x: clip` on its outer shell so it does not create an intermediate
scroll container that prevents the progress navigation from sticking.

Below 1024px, step 1 of the order keeps the Living Paper banner but drops its second line and
the pax count the form repeats, and the web step card is one thin row: count, progress, Share and
Help (only its mark below 640px), with the step's name and the saved note kept for screen readers (audit UI1, 2026-12-30:
three tall boxes stood above the first field). The APK shows its compact bar as before.

The order preview shows the dish itself, with no container, table or room behind it
(owner, 2026-12-30, replacing the kraft carton, paper bowl, batik table and the buffet-counter
backdrop he asked for on 2026-12-16). `components/order/DishStage.tsx` draws one dish on a flat
2D canvas at up to 3x device pixels; `dishScene.ts` holds its movement. The inline web scene and
the preview sheet share it, the compact progress card shows the dish's cutout, and the sheet's
dish cards choose which dish is shown without editing the draft. There is no 3D engine, so no
WebGL fallback is needed. In the sheet the dish opens by itself once, as PakHub's does, and a tap
or Enter puts it together or takes it apart; Reduce Motion skips the opening and snaps between the
two states. Buffet shows the same stage. Physical Android performance still needs a device check.

Android configuration now follows the Capacitor 8 migration baseline: AGP
8.13.0, Gradle 8.14.3, the corresponding AndroidX versions and the manifest
`density` configuration flag. The Gradle distribution and wrapper have pinned
checksums; CI uses the project's installed Capacitor CLI. The local build
script rejects Node below 22 and Java below 21 before installing dependencies.


### Bold Heritage roles and content refinement

The approved four brand swatches remain unchanged. Warm Ivory is used as a
neutral reading ink in dark mode; Espresso-derived surfaces replace the old
Amber-tinted surfaces. Vermilion-derived feature cards use their own readable
on-feature ink. Amber is reserved for primary actions, selection and highlights;
Emerald supports icons and secondary brand details. The scene, dashboard and
landing retain their paper artwork, visible edges and dimensional shadows.

Order help now contains the existing dismissible tip and Demo. Native summary
uses a disclosure, initially collapsed for steps 1–3 and expanded at review.
The web summary initially remains expanded. Existing handlers and data are reused.
Settings advanced controls are grouped behind a disclosure; the compact native
version/update row remains available. Daily internal notes remain in the admin
calendar. Account notification preferences remain in Profile, while device
biometric enrollment is owned by Settings. No stored preference is migrated or
removed by this presentation change.

### UI review fixes (2026-12-18)

Each change is old → new → reason.

- Booking mascot: floated 130px above the bottom over the dish grid → on phones it stands on
  the pinned Back/Next bar and is only visible while a step change runs → it covered the "+"
  of dish cards. Desktop placement is unchanged.
- Booking steps 3 and 4: a banner card plus a billing card inside the form card → a plain step
  heading (as steps 1–2) and a titled billing group; the Living Paper summary uses its compact
  form on steps 2–4 and a short scene on desktop → the first field sat far below the fold and
  the desktop red card was tall and empty.
- Landing hero: "Explore Menu" was the filled primary and "Order Catering" outlined → "Order
  Catering" is the filled primary and comes first → ordering is the main job of the page.
- Step 1 selections: meal chips filled yellow, serving style used an edge glow, event type an
  inset ring → all selected choices use the same accent inset ring and accent title → one
  selection language per step.
- Landing menu cards: gold text "Order" on small cards, outlined pill on the featured card →
  the same outlined pill on every card (featured keeps wider padding) → one action shape.
- Step naming: the summary card used "01 / DISCOVER, 02 / CHOOSE, 03 / PACK" (3 pips) beside
  "Step x / 4" → the progress card is the only step indicator; the summary card's eyebrow reads
  "CATERING · PAK USOP" and its pips are removed → one naming system, and the step is not shown
  twice on desktop (owner asked to remove the repeat).
- Order summary card: only step 2 used the note paper with the lunchbox art and the checked
  item list; steps 1, 3 and 4 showed a plain card with chips → the same note paper, heading
  ("pax · selections"), art (Pre-Pack Box only, as before) and checked list on steps 1–4; only
  the open/closed default still depends on the step → the owner saw the card change between
  steps ("Tak adil").

### Landing motion (2026-12-23)

Owner request, from a video he liked. Each change is old → new → reason.

- Sections: all visible at once → each part below the first screen rises 24px and fades in (500 ms) the first time it is reached, once per visit → the page feels alive without making anyone wait twice. `useSectionReveal` hides a part only after it has set up the observer that shows it, so nothing is hidden without the script. A jump past a part shows it too.
- Hero title: a 400 ms wipe from the top → it goes from blurred to sharp (600 ms), then an orange line draws under it (450 ms) → the same line as under "Welcome!" in the APK. The wordmark's letters, font and colour are unchanged.
- Landing header: always 64px → 52px once the page has left the top, back to 64px at the top → more room for the food. `--customer-header-height` keeps the full height on the landing, so nothing below moves; `--customer-header-current` is the height now, for the section links that stick to it. Other pages keep one height.
- Menu cards: only the photo grew on hover → the card also turns up to 5° towards the pointer with a soft light on it → depth on a desktop. Mouse only.

Polish pass 2026-12-25 (owner asked for `/impeccable polish`, landing first):

- Opening: splash, empty screen, loader, empty screen, landing → the first page loads during the splash (`src/lib/entryPage.ts`), is remembered for its lazy route (`src/lib/lazyWithRetry.ts`) and is drawn under it while it fades → one continuous opening. The Wawasan loader still shows when a page is slow and between pages. The first page has no fade of its own, so the title coming into focus can be seen.
- Hero order: the description appeared before the title → title, line, description (300 ms), buttons (400 ms).
- Section links: no sign of where you are → the section on screen is marked with colour and a line.
- Press feedback: only the hero buttons and the callout → every button on the landing presses to 0.96, the large quick-link cards to 0.99.
- Order callout: words and button side by side down to 360px → stacked below 768px.
- Menu photos, light mode: the fade into the card covered 60% of the photo and laid a white veil over the food → 32%. Dark mode is unchanged.

Motion runs only under `prefers-reduced-motion: no-preference`. Code: `src/hooks/ui/useLandingMotion.ts`. Browser checks: `e2e/landing-motion.spec.ts`.

### Tap to see what is inside (2026-12-25)

Owner request: the exploded view was tried on the landing for one release (#226), felt in the way
there, and now replaces the open/close tap in the order preview.

- One dish at a time: the one chosen in the list comes apart on its own plain surface.
- The food stays; what goes into it lifts out and floats low above it until the owner or customer closes it (owner, 2026-12-30). A lifted part never lies back on the plate, and throws a soft shadow just under itself. The plate never tips or turns; the view only draws back to make room.
- How it opens goes by the dish's shape (owner, 2026-12-30: "pilah la jenis exploded view untuk menu tersebut"): rice, thick lauk and porridge rise in two columns; fried dishes, vegetables and kerabu burst; roti, tosai, egg and bergedil stack; kuih lie out; soups, lontong, asam pedas, masak lemak and milky drinks pour their gravy or milk into the bowl or cup. Made drinks open too; bottled and packet drinks do not.
- Motion (owner: "Kata exploded, so kaboom lahh"): the burst goes off fast, a little past its place and back, with crumbs flying; roti, egg, kuih and the things beside a pour rise calmly. Closing is a quiet settling back. This replaces the earlier rule of no bounce.
- The names stand in one column down each side on the bare surface, each tied to its part by a thin line, with no box behind it (`dishLabels.ts`). The rice, noodles, gravy, side bowls and the main food are named where they lie. Only Nasi Lemak dishes call their rice "Nasi lemak"; white rice is "Nasi putih".
- Ingredients (owner: "Gambar bahan tak sama sangat takpe, tapi bahan perlu sama"): the pictures may differ from the menu photo, the list may not. The restaurant's menu text comes first, then the menu photo, then Malaysian home-cook recipes for what neither settles. The owner's correction wins.
- At rest the menu picture is shown as it is. An uploaded photo comes out whole.
- Art: `public/assets/dishes/pieces/` (`{name}.webp` each dish's or drink's cut-outs, crumbs and pour; `{name}_asas.webp` the menu photo without the items that lift, so nothing shows twice (2026-12-30); where a dish is nothing but what lifts — the two rojak, sayur campur, kuih, soto, lontong — a clean bare plate or bowl of broth stays under the parts, never a blurred or smeared one; the fried egg does not come apart: a whole egg appears above it, cracks, and floats open with the yolk hanging until the dish is closed (owner, 2026-12-30, from the owner's own cracked-egg picture; `crack` in `dishStack.json`, no names)), placement `src/components/order/dishStack.json`, names `src/components/order/dishPartNames.json`. The cut-outs are from the owner's own ingredient pictures.
- Browser checks: `e2e/order-live-preview.spec.ts`.

### Every dish and drink opens as its Google AI Studio picture (2027-01-01)

Owner: "Pakai exploded dari google ai studio punya", with its own animation. This replaces the burst of 2026-12-31 and the floating names.

- Thrown out, hanging apart, then drawn into layers → the animation from the owner's AI Studio project (its timing was replaced the same day, see below): a drink pours up out of its glass and drains back. Open, everything hovers; it leans with the phone and with a finger moving sideways (up and down still scrolls). With Reduce Motion the open picture is simply there.
- Names tied to the parts by lines → one line under the picture, "Bahan: …", so a guest with an allergy still sees what is in it. `verticalExplodedImage.test.ts` checks it against the allergen list.
- Bottled and packet drinks and Telur Mata stayed closed or cracked an egg → they open too, all 73.
- A dish at rest, and one scrolled out of sight, draws nothing.
- Art: `public/assets/dishes/exploded-dark/{name}.webp`, 768×1376, see-through. Changed from the AI Studio files: plates, bowls and glasses eaten by background removal are whole again, the charcoal ones with the glaze and light of the owner's own photographed plate (Rendang Ayam) and bowl (Bubur Ayam) (owner: "yang nampak illustrated"); what the top edge had cut is faded or left out. What rises from behind a bowl is cut along the curve of its rim, never straight across (owner's screenshot, 2027-01-01: a stub of gravy stood behind Lontong's closed bowl); closed, a dish fills most of the width.
- Code: `VerticalExplodedStage.tsx`, `verticalExplodedLayers.ts` (finds the ingredients in the picture), `verticalExplodedDishes.json` (`rim`: the row where the plate, bowl or glass begins; `contains`: what is in it). Without its picture a dish falls back to the parts in `dishes/pieces/`.

### New dish pictures, and toppings that leave the plate (2027-01-01)

Owner: the menu showed another picture than the one the dish opens from, and "exploded-view" only hung ingredients above a dish that stayed full. He made new pictures in Google Flow.

- Menu and opened dish differed → the menu picture (`dishes/cutouts`) is the dish of its opened picture, for all 59 dishes. Drinks keep their menu pictures; the three cartons open as the carton of the menu.
- Fourteen dishes have a new photo pair, with and without their toppings → below the upright picture, in the same file, lie the whole dish, the emptied one and every topping by itself (owner: no new folder, no extra weight); `explodedPlates.json` says where each lies and what it becomes in the air (`parts` tells apart what touches there). Nasi Lemak and Kuih Muih lie on a plate, then a banana leaf.
- Ten drinks in a glass → the owner's own pictures with their brands as he buys them; each ingredient rises by itself and the menu shows the same glass. Teh Tarik is put together from his Teh O and Nescafe pictures. Only the boxed drinks and the bottle keep their menu pictures.
- The head of every other drink's stream thins out instead of ending straight, and a drink casts no shadow at its rim.
- Ingredients came up from behind the dish → each topping leaves its own place, turns into what floats while it is still low, and its place stays empty until it is back. All floating ingredients stay, also those the photo does not show (owner: what counts is that they are in the dish).
- Heavy food first, with a bounce → what is highest leaves first and comes home last, straight and without spinning, with a soft start and a soft stop (owner: "jangan nampak tergopoh² atau bersepah ... smooth je"). The same timing for every dish and drink.

### Steady progress card (2026-12-25)

Owner's screen recording: the red card flickered as it pinned itself under the header.

- One limit for docking and undocking → it lets go only once 64px of the scene shows again → a phone's address bar shifts the measurement by up to 40px and flipped the card back and forth.
- The compact card built its own 3D box at each docking (about half a second of nothing) → since 2026-12-30 it shows the dish's picture, so there is nothing to build or copy.
- Instant swap → the card's colour and content fade in over 220 ms; none with Reduce Motion.

### Short booking cards, details one tap away (2026-12-25)

Owner: "tak perlu la gambar makanan tu ... belangkan setiap kad tu , a bit light or dark ... jangan
terlalu pakai ruang banyak", "Yang tak penting tak perlu la sumbat masuk dalam kad" and "Takkan semua
tempat nak display semua maklumat ... make it simple , click to view more".

- Booking card: document number, badge in a box, icons, two lines of dishes, a rule and boxed buttons → date and day, a status dot, "time · guests", one line of dishes, "Lihat butiran" as text → a card is about 130px instead of 210px, and answers when, how many and what.
- Telling cards apart: all the same shade → every second card on `--ui-raised` → the eye finds where a booking ends, in dark and light, without a photo.
- Track: on every approved booking → on the card only while the food is on its way, in the details also on the day itself → before that there is no rider to follow.
- Rejected: the label and a wrapped sentence → one line with the reason; the details hold the whole sentence.
- Combine invoices: a tick row added to each card → the tick stands where "Lihat butiran" was → choosing adds no height.
- "Lihat butiran": opened the PDF → a sheet (bottom sheet on a phone, dialog from 640px) with status, date, time, guests on top, then menu by meal, delivery, price, notes; who booked is folded to a name; the quotation or invoice opens from the foot. Code: `src/components/profile/OrderDetailsSheet.tsx`, `src/components/order/order-details.css`, `src/lib/customerOrderDetails.ts`.
- Price: shown only from an issued invoice, and its lines only when they add up to the stored total.
- Booking form labels: small capitals with wide spacing → sentence case (now `.field-label`; `.order-section-label`). The customer's name comes first; department and Attn are folded under "Tambah butiran lain".
- Browser checks: `e2e/delete-account.spec.ts` ("customer booking cards", "Lihat butiran").

### Admin order details, simple first (2026-12-25)

Owner: "Pu admin , butiran tempahan , awak ni memang suka design macam tu ke ?" and "make it simple , click to view more".

- Fifteen facts in one list under orange capitals → date, time, guests and client on top, then menu by meal, place, notes and price; who booked is folded to a name → the admin sees at once which order it is; 178 words became 88 and the scroll is less than half as long on a phone.
- Footer: up to five coloured buttons (green, indigo, red outlines) and a second Close → one main action chosen by status (set price and bill, send invoice, answer the cancellation), Reject beside it while the order is pending, the rest behind the three dots with Delete last → one thing to press.
- Main action with no price: greyed out → it reads "Enter the price" and moves to the empty field; it turns into "Set price and bill" once every meal has a price. The total reads "Not set yet" until then → nothing looks ready to bill at RM 0.00. Approving without a price stays in the order row's long-press menu.
- Delete order: the palette's orange, like the actions above it → red (`--ui-delete-text`, #B3261E light, #FF7A70 dark) → the one step that cannot be undone stands apart. `--ui-danger` and `--ui-danger-text` are unchanged.
- Price of an issued invoice: always open for editing → one line with the total; a tap opens the fields and "Update invoice".
- Delivery steps: always shown, disabled when passed → from the day of the event (or once on the way) under the address, before that behind the three dots; a passed step disappears.
- The total in words, the second "Order summary" and the "tell the customer" sentence are gone from here. The summary stays in the order row's menu; the words stay on the PDF.
- The order progress tracker, PAID stamp and invoice number reveal are unchanged.
- Shared with the customer's details: `src/components/order/OrderDetailsParts.tsx`, `src/components/order/order-details.css`. Browser checks: `e2e/delete-account.spec.ts` ("admin order details").

### Landing layout fixes (2026-12-25)

- Our Story, 768–1023px: photo and text stacked on the left with an empty right side → side by side as on desktop. On a phone the photo is centred.
- More Than a Meal: a slightly lighter band with lines above and below → the same canvas as every other section (owner: "warna background berbelang").

### Simple screens (2026-12-25)

Owner: "Takkan semua tempat nak display semua maklumat ... make it simple , click to view more". Each line is old → new.

- After a booking is sent: a framed hero, the same facts twice and six equal buttons, the WhatsApp one invisible in dark mode → a title, three facts, one main button ("Lihat tempahan ini"), two outline buttons and two links.
- Admin orders: a card for each order with its own star and menu, inside a bordered search box and a tool box → one flat list; Select, Export and the layout switch share the results line; the star moved into the order's menu. A paid order shows its PAID stamp in place of the status.
- Cancellation requests filter: the same order in a card and again in the list → once, with its answer button.
- Admin table on a phone: cards inside a card → the same flat rows, with "Butiran dan tindakan" in a fold.
- Export: a home-made sheet on a pale backdrop with cut-off text → the shared Dialog with two rows.
- Menu manager: the title twice, two count badges, five coloured category buttons and three controls on each dish → search and Add, one row of categories, and a row with picture, name, price and a show/hide switch. A tap edits; delete is inside the editor and the long-press menu.
- Payment Advice: the rules three times → once, in a fold at the end; the text of an email opens with a tap.
- More: four cards with a description and a link → four rows.
- Settings > Admin controls: Updates and Checks were boxes in four colours, partly in English → plain fields and rows in the app's language; the texture no longer shows through the card.
- Calendar: B, L and T codes and "160p" in a day → the number of people; a booking card with two buttons and a hint → one row. The time is the stored one (it showed 3:00 PM when an order had none in `dateTime`).
- Crash screen: English with the raw error → one Malay or English sentence; the error still goes to Crashlytics.
- Headings: letter-spacing -0.035em → -0.015em, because words ran together at 20-24px.

### Order feedback motion (2026-12-18)

Owner request: add these on top of the existing motion; nothing existing is replaced. Each change is old → new → reason.

- Admin order detail: a status badge only → the badge plus an order progress tracker (received, approved, invoiced, delivered or on the way, completed; no delivery step for self pickup; hidden for cancelled and rejected). A step reached while the panel is open fills its connector and draws its tick (250 ms); the active rider step shows a motorbike and one soft ring → the owner wants to see the order move. Logic lives in `src/lib/orderProgress.ts`; the rider stage stays separate from billing.
- Invoice summary: the RW number appeared without feedback → when an invoice is issued while the panel is open, the panel prints in (280 ms) and the stored RW number's characters slide up in turn → a visible confirmation that the invoice exists. No count-up, because an invented RW number must never appear.
- Payment: "Paid" text only → a PAID stamp beside it in the detail panel, and in place of the status on the admin order row (2026-12-25); it presses on (260 ms, no rubbery overshoot) only when the order turns paid on screen → recognisable at a glance, professional rather than playful.
- Loading: the logo loader on the admin orders tab and customer bookings list → skeleton order cards with a slow sweep, one status announcement → the layout no longer jumps when orders arrive. `WawasanLoader` stays everywhere else, unchanged.
- APK welcome and splash, dark mode (2026-12-20, owner's pick): old → the board cast a fixed shadow down and to the right (`drop-shadow(2px 4px 3px)`) → new → a soft shadow with no offset all round the board (`drop-shadow(0 0 2px) drop-shadow(0 0 6px)`) → reason: in the dark room the lit sign is the only light, so its shadow cannot fall in one direction; the gap reads as the plate standing off the wall. Light mode keeps its daylight shadow. Guarded by `src/lib/neonFlow.test.ts` and `e2e/welcome-sign-light.spec.ts`.
- APK welcome: the words were static → "Welcome!", the underline, the tagline and Get Started come in one after another as the neon lettering lights (260 ms each), settled before the ignition ends. The sign, wall and neon tube flow are unchanged and the wall stays still. In dark mode the words wait for the traced tubes to load, so they always start after the 1.7 s flow has run its full length and never cut into it (`src/lib/welcomeIntro.ts`, guarded by `src/lib/welcomeIntro.test.ts`).
- APK welcome and splash, daylight (2026-12-29, owner's pick): old → tan wall with the unpowered board; theme icon only → new → cream wall with palm leaves (top left on every shape), the old wall's plant kept bottom right, and the owner's daylight sign with a soft drop shadow; language icon left and theme icon right with a soft halo and no circle; Malay button reads "Mula" → reason: matches the native app's welcome screen. Dark mode unchanged.
- APK welcome and splash, sign size (2026-12-29, owner's correction): old → the sign filled up to 83% of the width → new → 44% of the width, at most 34% of the height and 260px, with a lighter daylight shadow to suit; landscape at most 38% of the height and 220px → reason: the logo was far too big beside the native app's.
- APK welcome and splash, one light (2026-12-29, owner approved the picture): old → shadows of different lengths and directions, none under the plant, and a night sign that lit nothing around it; sign 44% of the width → new → daylight from the top left (every shadow down and right, palm shadow painted into the wall, leaves 1.7×), night light from the sign fading over the wall, leaves and button (`RoomLight.tsx`), sign 60% of the width (at most 340px) with a smaller plant → reason: the light has to make physical sense.

Rules: an animation plays only when stored data changes while the element is on screen (components snapshot their first value and are keyed per order), so opening an order or scrolling a list never replays it. The base CSS is the final state, so Reduce Motion shows the end at once. Colours come from tokens only. Browser checks: `e2e/motion-feedback.spec.ts` and the last test in `e2e/welcome-sign-light.spec.ts`.

### One look for one thing (2026-12-25)

Owner: "Cari juga yang tak sekata". Measured over 42 scenes first; each line is old → new → reason.

- Dates on screen: five forms (14/01/2027, 2027-01-14, 28 Disember 2026, 28 Dis 26, 01/14/2027 in the date box) → "14 Jan 27", with a time "14 Jan 27 · 12:30 PM", from `formatDay`, `formatMoment` and `formatEvent` in `src/lib/dateUtils.ts` → a date is read once, not worked out. DD/MM/YYYY stays on PDFs and exports. Date and time boxes: `src/components/ui/date-field.tsx`.
- Fields: 16 mixes of height, corner and text → 48px, 12px corner, 14px text, from `ui/input`, `ui/select`, `ui/textarea`. Labels: nine styles, some in capitals or with icons → `.field-label` (14px semibold).
- Buttons: 11 corners, text from 12 to 16px, weights 600 to 850 → 12px corner, 14px semibold; 16px for the one main action of a page.
- Corners come from `tokens/radius.css`: 14px cards, 12px buttons and fields, 24px sheets and dialogs. Weights are 400, 500, 600 and 700 only.
- Headings: 14 to 18px, 600 to 800 → 1rem semibold for a section, 20px for a dialog.
- "..." sheets: some rows boxed, some not, text in four colours → `.action-list`, one box for every row.
- Red: deletes and cancels were yellow, orange, pink or red → always `--ui-delete-text`, also the `danger` button. Orange (`--ui-danger`) stays for errors and warnings. Signing out is not a delete and has no colour.
- Selected filter: filled on one page, outlined on another, pill or box → a box with the action border and a light tint.
- Page edges: 10, 15 and 27px → one gutter per app shell, so the profile banner, tabs and cards line up.
- Capitals: Title Case and ALL CAPS mixed in both languages → sentence case. Brand lettering, the calendar's weekday row and the settings group titles keep theirs.
- Words (bm): emel → e-mel, kemaskini → kemas kini, pesanan → tempahan, acara → majlis, pentadbir → admin, pemberitahuan → notifikasi, tetamu/orang → pax. Legal texts are unchanged.
- **Never respell a stored or parsed word**: "Majlis Persendirian", "Tengahari: " in menu text, and "Tengahari" in `/api/widget/pending-orders`, which the price widget on installed phones looks for.
- `npm run lint:visual` stops a new corner on a shared button or field, and any other font weight.

## Short landing menu and "Ikut sistem" (2026-12-30)

- Signature dishes: all eight cards → four and a "Lihat semua" button, because the page was too long (owner). Wide screens: the first dish takes a row, three sit under it; tablets two by two.
- Settings language and colour choices: two options → three, "Ikut sistem" first (owner).
