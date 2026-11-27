# Findwell — "Lost to Found" scroll story: full build prompt

Build a single-file, four-part scroll-story landing page, plus a closing call-to-action footer, for **Findwell**, the campus Lost and Found System of Medicaps University. It is one `index.html` with inline CSS and vanilla JavaScript (no libraries, no build step) and a folder of local image assets. The page is a long scroll: a light hero whose headline assembles itself out of tiny pixel icons of lost-property items, a pinned stage where a fan of painterly "lost and found item" cards scatters, piles up and re-fans into a rotating wheel under a "From lost to found" headline, a dawn-sky panel that grows from the centre with a floating cream instant camera (the "snap a photo of the item" moment) that finally zooms into its own lens, a black manifesto section that scrolls one huge line of text sideways while pastel stickers and 3D trinkets pop in, and a dark footer with search and report buttons. Everything below must be reproduced exactly: every string, colour, size, asset path, timing, easing and scroll range.

---

## 0. Project brief (what the page is for)

Findwell is the front door of a web application called the **Lost and Found System** (Software Requirements Specification v1.0, B.Tech CSE 5th semester, Medicaps University). The application lets students, faculty/staff and administrators report lost items, report found items, search and filter, receive rule-based possible-match suggestions, submit claims, have claims verified by authorized staff, and track the item until it is returned. Notifications are shown on the website (no email/SMS). Item categories are **Electronics**, **Documents**, **Accessories** and **Others**. Reports carry an item name, category, description, date, location and an optional image. The backend is Python FastAPI with MySQL; the frontend is plain HTML/CSS/JS.

The landing page must communicate this story: *report → match → claim → verify → return*. Wherever the original design used coastal imagery, this version uses campus lost-property imagery in the same soft pastel dawn style. The page must never imply that the system decides ownership: matches are "possible matches", and ownership is verified by authorized staff.

**Brand:** Findwell. **Tagline:** "Lost to Found". **Sub-brand line:** "The campus lost & found for Medicaps University."

---

## 1. Assets (local files; generate them with Google Flow, then place them in `/static/img/`)

All paths below are relative to the site root (`/static/img/...`). Every image is loaded as a normal file (no proxy). Provide WebP or PNG as noted. Because the images are generated, the sprite crop boxes below are defaults: after generating, measure and adjust them if the objects are not centred in their quadrants.

| Name | File | What it is (Flow generation brief) |
|---|---|---|
| Grid A (Electronics) | `grid-a.webp`, ≈1744×2336, width 900 on page | 2×2 sheet of four 3:4 painterly pastel still-life cards, each a single glossy rounded 3D-clay item centred on a soft dawn-coloured painterly background, bottom 25% of each cell kept quiet for the caption: TL smartphone in a peach case on lavender clouds; TR silver laptop half-open on peach haze; BL white earbuds charging case on pale blue; BR white charger with a coiled cable on blush pink |
| Grid B (Documents and Others) | `grid-b.webp`, same size | TL student ID card on a lanyard on lavender; TR rolled certificate with a peach ribbon on warm sand; BL notebook with a pencil on ice blue; BR folded umbrella on dusky rose |
| Grid C (Accessories) | `grid-c.webp`, same size (300 px for the chip) | TL brown leather wallet on pale peach; TR bunch of keys on a ring on lavender; BL wristwatch on slate-blue haze; BR small backpack on peach sunset sky |
| Sky plate | `sky.webp`, 2688×1152 (use 2400 wide) | dawn sky, blue-grey (#C0C9D9) to peach (#EFCEBE) painterly clouds, no objects |
| Sky video | `sky.mp4`, 1280×720, 24 fps, 5–8 s, silent | the same sky as a fast cloud time-lapse that loops back to its first frame. In Flow use "Frames to Video" with the sky plate as both start frame and end frame so it loops |
| Camera | `camera.png`, transparent, ≈2048 px, element aspect ≈1.09 | a cream retro instant camera seen 3/4 from the front, no branding, soft pastel 3D-clay look. Generate it on a flat #F1ECEA background and remove the background (Canva or any background remover) to get transparency. Note where the lens centre sits as a percentage of the image: it becomes the zoom origin (the original used 54% 31%) |
| Sticker sheet | `stickers.png`, transparent, 2048×2048 (1200 for the plane, 700 for stickers) | four 3D pastel objects, each centred in its own quadrant with ≥12% margin: TL brass-and-peach key on a pearl ring; TR pearly peach sphere; BL glossy peach-pink luggage tag with a loop of string; BR folded white paper plane |

**Sprite cropping (no local slicing).** Show part of a sheet by setting, for a crop box `[x0,y0,x1,y1]` in 0–1 image fractions with `dx=x1-x0`, `dy=y1-y0`: `background-size: (100/dx)% (100/dy)%` and `background-position: (x0/(1-dx))*100% (y0/(1-dy))*100%` (use 0% if dx or dy is 1). Default crop boxes (all square): key `[.05,.05,.47,.47]`, pearl `[.53,.05,.95,.47]`, luggage tag `[.05,.53,.47,.95]`, paper plane `[.53,.53,.95,.95]`. The camera is a pre-cropped file used as a plain `<img>` (aspect ≈1.09). A card shows one quadrant of a grid: `background-size:200% 200%`, background-position `0%` (left cell) or `100%` (right cell) horizontally and `0%` (top cell) or `100%` (bottom cell) vertically.

**Font:** Inter (variable, weights 100–900), latin subset, self-hosted woff2 from `https://fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2`, `font-display:swap`. Fallback stack: `system-ui, -apple-system, "Segoe UI", sans-serif`. Body weight 500.

---

## 2. Colour tokens

| Token | Hex | Use |
|---|---|---|
| bg | `#F1ECEA` | page canvas (warm shell-pink off-white) |
| ink | `#1F2430` | headlines, nav current link, dark buttons, pixel-icon outlines |
| muted | `#938B90` | grey accent words, nav links |
| dark | `#12141B` | manifesto and footer background, blackout |
| sky1 / sky2 | `#C0C9D9` / `#EFCEBE` | dawn sky palette |
| peach | `#DDAD95` | "Lost" status, stickers, key icon |
| lavender | `#B0AEC6` | stickers |
| harbour blue | `#7DA3BB` | pixel-icon fill |
| sand | `#EBC9AE` | sticker |
| rose | `#BF9FA5` | — |
| slate | `#4C6165` | — |
| ice | `#BAD9E6` | "Found" status, stickers |
| mint (new) | `#BFD8CB` | "Returned" status |
| sub-line grey | `#5B5A62` | process and hero sub-lines |
| sky grey words | `#8D8893` | grey words on the sky |
| manifesto grey words | `#6E7180` | grey words on black |
| CTA hover | `#2E3546` | dark button hover |

---

## 3. Scaling system

All sizes are computed in JS on load and on resize, and written as CSS custom properties on `:root`.

- `W = innerWidth`, `H = innerHeight`. **Mobile layout** when `W < 820 && W < H*1.1` (portrait phones and portrait tablets); landscape phones use the desktop layout.
- `--u = min(W/1440, H/800)` px (design unit, used for the plane size).
- `--n` = nav/edge unit: mobile `min(1, W/560)`, desktop `clamp(W/1440, 0.62, 1.25)`.
- `--hfs` hero headline size: mobile `min(W*.12, H*.09)`, desktop `min(W*.074, H*.135)` (≈106 px at 1440×900).
- `--ic` pixel icon size = `hfs*.62`.
- `--pfs` process headline: mobile `min(W*.085, 40)`, desktop `min(W*.0335, H*.062)`.
- `--sfs` sky words: mobile `min(W*.09, 44)`, desktop `min(W*.042, H*.078)`.
- `--mfs` manifesto line: mobile `min(W*.11, H*.075)`, desktop `min(W*.05, H*.1)`.
- `--camw` camera width: mobile `min(W*.62, H*.34)`, desktop `min(W*.19, H*.36)`.
- Card width `cw` (px, set as `--cw` unitless on the cards container): mobile `min(W*.30, H*.2)`, desktop `min(W/1440, H/780)*218`. Card height = `cw*1.32`, radius `cw*.075`, centred on its transform point (margin −0.66cw / −0.5cw). Card shadow `0 cw*.03 cw*.09 rgba(31,36,48,.16)` plus `inset 0 0 0 1px rgba(255,255,255,.35)`.

---

## 4. Page structure (DOM in order)

1. **Fixed nav** (z 50, height `86n`, side padding `40n`, flex space-between, pointer-events only on children):
   - Logo (46n square SVG, viewBox 48, currentColor = ink): a map-pin drawn with `fill-rule:evenodd`: `M24 2c-7.5 0-13.5 5.9-13.5 13.2C10.5 25 24 40 24 40s13.5-15 13.5-24.8C37.5 7.9 31.5 2 24 2z M24 9.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z` (the inner circle is a hole), plus a stroked wave under it `M12 45c4-2.2 8-2.2 12 0s8 2.2 12 0` (stroke 3.4, round caps, no fill). Link to top, aria-label "Findwell home".
   - Centre links, 15n, weight 400, tracking −0.005em, gap 28n, colour muted, current/hover ink: **Home**, **How it works**, **Lost**, **Found**, **Claims**, **Contact**. Hidden below 820 px. Home→top; Lost and Found→process (jump to 20% of the story scroll); How it works and Claims→sky stage (jump to 74% of the story scroll); Contact→footer.
   - Dark pill button **Report an Item** + 16n arrow icon (path `M3 8h10M9 4l4 4-4 4`, stroke 1.6): height 42n, padding 0 16n 0 20n, radius 12n, bg ink, text bg colour, 15n weight 500. Links to `/report`.
   - When scrolled past 98.5% of the story, or into the manifesto or footer, the body gets `dark-nav`: logo white, links `#8C8F9A`, current link white, button white with ink text.
2. **`<section id="story">`**, height **1600vh**, position relative. Contains:
   - **Hero** (`<header>`, absolute top 0, full width, 100vh, z 9, pointer-events none). It is its own section: it scrolls away 1:1 with the page while the stage below stays pinned. Inside:
     - Headline holder at top 41%, height 0, font `--hfs`, weight 560, tracking −0.035em, line-height 1, ink. Role heading level 1, aria-label "Lost to Found". It contains the word row (centred, each character its own inline-block span, start hidden) and an icon layer (7 absolutely positioned pixel icons).
     - Hero sub-line "The campus lost & found for Medicaps University.", size `hfs*.17`, weight 450, `#5B5A62`, centred, absolutely positioned at `top: hfs*.78` under the headline holder. It fades in (opacity and 8 px rise, 0.5 s) at the moment the headline is complete, and it fades out together with the headline on scroll.
     - Paper plane element (62u square, sprite of the plane crop), hidden until it flies.
   - **Pinned stage** (`position:sticky; top:0; height:100vh/100svh; overflow:hidden; bg`), containing in z order:
     - Process block (z 4), top 20% (17% on mobile), centred, 16 px side padding: two-line headline at `--pfs`, weight 500, line-height 1.12, tracking −0.03em: line 1 "**From** lost [chip] **to** found", line 2 "returned **through** verified claims" (bold words above = muted grey; the rest ink). Each word is an inline-block. The chip is 1.05em × 0.92em, radius .16em, vertical-align −.12em, margin 0 .14em, shadow `0 .06em .18em rgba(31,36,48,.18)`, showing Grid C's top-right cell (the bunch of keys). Sub-line "Report, match, claim and collect, all in one place." at `pfs*.27`, weight 400, `#5B5A62`, margin-top `pfs*.42`. Dark pill **Browse Found Items** + arrow (links to `/search?type=found`): height `pfs*.64`, font `pfs*.25`, padding 0 `.28pfs` 0 `.32pfs`, radius `.2pfs`, margin-top `.38pfs`.
     - Cards layer (z 2): 12 card divs (section 5).
     - Sky panel (z 6), full stage, initially hidden: the sky plate (inset −4%, cover), the sky video over it (left/top −4%, 108% size, object-fit cover, fades in to opacity .78 over 1.2 s once playing, playbackRate **0.6**, muted, looped, playsinline), the camera (centred at 50%/51%, width `--camw`, drop shadow `0 camw*.12 camw*.08 rgba(60,52,70,.22)`), three notification chips (section 10, E1), top-left words "**Not just** reports" at left 40n/top 104n, and bottom-right words "**Real** items **that** return" at right 40n/bottom 46n (mobile: 16 px insets, top 84 px / bottom 28 px). Sky words: `--sfs`, ink, grey words `#8D8893`, tracking −0.03em, each word an inline-block.
     - Blackout layer (z 8), colour dark, opacity 0.
3. **`<section id="manifesto">`**, height **950vh**, bg dark, with a sticky 100vh stage holding the horizontal track (absolute, left 0, top 50%, flex row, items centred, gap `mfs*.32`, nowrap, font `--mfs`, tracking −0.03em, white).
4. **`<footer id="join">`** (section 9): normal flow, min-height 100vh, bg dark.

---

## 5. The 12 cards

Each card is a quadrant of a grid (see section 1) with a caption overlay (below). Card data (index → art cell, item, status, place, time):

| i | Art cell | Item | Status | Place · time |
|---|---|---|---|---|
| 0 | A-TL | Phone | Lost | Library · Today |
| 1 | C-TR | Keys | Found | Cafeteria · Yesterday |
| 2 | B-TL | Student ID | Found | Block A · Today |
| 3 | C-TL | Wallet | Lost | Bus Stop · 2 days ago |
| 4 | A-TR | Laptop | Found | Auditorium · Yesterday |
| 5 | C-BL | Watch | Lost | Sports Ground · 3 days ago |
| 6 | B-TR | Certificate | Found | Admin Office · Today |
| 7 | A-BL | Earbuds | Lost | Gym · Yesterday |
| 8 | C-BR | Backpack | Found | Block C · 2 days ago |
| 9 | B-BL | Notebook | Lost | Seminar Hall · Last week |
| 10 | A-BR | Charger | Found | Hostel Lobby · Today |
| 11 | B-BR | Umbrella | Lost | Main Gate · 2 days ago |

Cards 0–5 are the hero fan; 6–11 join later.

**Caption overlay** (inside each card, card has `overflow:hidden`): absolute bottom 0, left/right padding `cw*.06`, padding-bottom `cw*.06`, padding-top `cw*.14`, background `linear-gradient(to top, rgba(31,36,48,.42), transparent)`. Contents stacked: a status pill (font `cw*.05`, weight 600, padding .22em .65em, radius 999px, ink text, background peach `#DDAD95` for "Lost" or ice `#BAD9E6` for "Found"), the item name (font `cw*.088`, weight 600, white, tracking −0.02em, margin-top `cw*.03`), and the "Place · time" line (font `cw*.052`, weight 500, white at 85% opacity).

Each card pose is `[x, y, rotation°, scale, opacity]` (x/y = card centre in stage px). Poses:

- **Card spacing (fan and wheel):** neighbouring cards always keep a visible gap. The angular step between cards is `step(R) = 2·asin(1.05·cw / (2R))`, so the chord between two card centres is 1.05 × the card width (a small, even gap of about 5% of a card).
- **Fan (hero, cards 0–5).** Desktop: `R = 1250*W/1440`, angle `θ = (i − 2.5) × step(R)`, centre `cx = W*.55`, `cy = H*.86 + R`; x = `cx + R*sinθ − W*.02`, y = `cy − R*cosθ`, rotation θ. Mobile: `R = W*1.35`, θ = `(i − 2.5) × step(R)`, `cx = W*.5`, `cy = H*.86 + R`, y gets `+cw*.2`. Cards 6–11 wait hidden at `(W*.5, H*1.4)`.
- **Scatter** (fractions of W, H, rotation): desktop 0 `(.08,.46,−20)`, 1 `(.20,.86,−12)`, 2 `(.80,.84,14)`, 3 `(.38,1.04,−8)`, 4 `(.92,.42,16)`, 5 `(.62,1.04,9)`; cards 6–11 stay invisible. Mobile cards 0–5: `(.06,.60,−20)`, `(.45,.66,12)`, `(.94,.60,16)`, `(.22,.93,−14)`, `(.72,.96,9)`, `(.5,1.3,0)`. On screens shorter than 500 px, scatter y values below .1 are lifted by .08. No card may cover the nav or the process text.
- **Pile:** x = `W*.5 + ((i%3)−1)*cw*.08`, y = `H*.62 + (((i*7)%5)−2)*cw*.04`, rotation `±(4 + i*1.3)°` (sign alternates by index), opacity 1.
- **Wheel/arc:** 12 slots; `slot = ((i + rot) mod 12) − 5.5`; angle = slot × step(R) (the same gap rule as the fan); `R = 900*W/1440` desktop or `W*1.2` mobile; centre `(W*.5, H*.82 + R)` desktop or `(W*.5, H*.76 + R)` mobile; x = `cx + R*sin`, y = `cy − R*cos`, rotation = angle; visible only when |angle| < 62°. `rot` = −3 × (wheel progress) so the cards travel right-to-left along the arc.

**Per-card inertia:** after computing the target pose for the current scroll, each card's displayed pose moves toward it by `k = 1 − (1 − w)^(dt/16.67)` per frame with `w = .055 + (i%4)*.008` (so cards arrive one after another, softly). At scroll progress ≈ 0 the pose is applied directly (no lag during the load animation).

---

## 6. Load sequence (time-based, t in seconds from page load)

| t | What happens |
|---|---|
| 0.15–0.35 | Logo fades in (ease-out cubic) |
| 0.20 + i×0.03 → 0.42 + i×0.03 | Each nav link fades in and rises 6 px, left to right |
| 0.23–0.42 | "Report an Item" button wipes open from its right edge (clip-path inset from the left, round 12n), ease-out cubic |
| 0.33–1.27 | Paper plane flies a Catmull-Rom path through (t, x% of W, y% of H): (.33, −3, 73), (.45, 4, 71), (.60, 13, 65), (.70, 22, 55), (.80, 31, 44), (.87, 32.5, 47.5), (.93, 26, 48), (1.00, 21.5, 45), (1.07, 22.5, 51.5), (1.15, 27, 52) — a climb, a small loop back — and lands at 1.27 s on the first icon slot of the headline row. Its rotation follows the direction of travel + 18°. 1.27–1.33: shrinks to 0.6 and fades out as the first pixel icon (a paper plane) takes its place |
| 0.53, 0.60, 0.63, 0.70, 0.80, 0.86 | Hero cards rise from below the screen (start y = H + cw*1.2, start rotation +8°) in the order card 5, 2, 0, 1, 3, 4; each takes 0.7 s with a soft back-out (overshoot 1.15) |
| 1.27 + (0.03 + j×0.07) | Pixel icons 2–7 pop in to the right of the plane icon (scale back-out over 0.32 s, fade 0.12 s). The row of 7 icons is centred on the headline line |
| 1.9 → ≈4.8 | **Icon-to-letter morph.** The headline "Lost to Found" has 13 characters including spaces (11 letters). Every 0.22 s one more character appears. The leftmost icon to be consumed squashes into a dark stroke (scaleY 1→.16, scaleX 1→1.25, rotate 0→−28° over the first 45% of the step, then rotates a further −62° and fades; brightness 1→0 so it reads as an ink stroke). The new letter wipes in left-to-right with clip-path over 32–90% of its step. The number of icons left is `ceil(7 × lettersLeft / 11)`, where `lettersLeft` counts the non-space letters not yet shown. Letters and remaining icons stay as one centred group, sliding with a cubic-bezier(.25,.75,.2,1) glide every step, so the finished word ends perfectly centred. When the word completes, all icons are gone, and the hero sub-line fades in |

**Pixel icons** (9×9 SVGs, `shape-rendering:crispEdges`, each cell a 1.02 rect). Palette: k ink `#1F2430`, b harbour `#7DA3BB`, w white, p peach `#DDAD95`. Order: paper plane, key, wallet, ID card, phone, backpack, magnifier. Rows (top to bottom, `.` = empty):
- plane: `........k` `......kkb` `....kkwkb` `..kkwwkb.` `kkwwwkbb.` `..kkkbb..` `....kb...` `....k....` `.........`
- key: `..kkk....` `.kpppk...` `kpp.ppk..` `kp...pk..` `kpp.ppk..` `.kpppk...` `..kpk....` `..kpkkk..` `..kkk....`
- wallet: `.........` `..kkkkk..` `.kwwwwwk.` `kkkkkkkkk` `kbbbbbbbk` `kbbbbbkkk` `kbbbbbkpk` `kbbbbbkkk` `kkkkkkkkk`
- id card: `.........` `kkkkkkkkk` `kbbbbbbbk` `kwwwwwwwk` `kwpppwkkk` `kwpppwwwk` `kwpppwkkk` `kwwwwwwwk` `kkkkkkkkk`
- phone: `.kkkkkkk.` `.kbbbbbk.` `.kbwwbbk.` `.kbwbbbk.` `.kbbbbbk.` `.kbbbbwk.` `.kbbbbbk.` `.kkkpkkk.` `.kkkkkkk.`
- backpack: `...kkk...` `..k...k..` `.kkkkkkk.` `kbbbbbbbk` `kbbkkkbbk` `kbbkpkbbk` `kbbkkkbbk` `kbbbbbbbk` `.kkkkkkk.`
- magnifier: `..kkkk...` `.kwwbbk..` `kwwbbbbk.` `kwbbbbbk.` `kbbbbbbk.` `.kbbbbk..` `..kkkkkk.` `......kpk` `.......kk`

Icon gap = 0.2 × icon size; gap between the last letter and the first icon = 1.6 × that.

---

## 7. Scroll choreography

**Smooth scrolling (desktop, fine pointer only):** wheel events are intercepted; the target scroll moves by `deltaY × 0.75` (×32 for line-mode deltas) and the page jumps there natively, while a smoothed value `sy` chases it with `sy += (ty − sy) × (1 − (1 − .06)^(dt/16.67))` (frame-rate independent, ≈0.8 s glide). If no wheel event for 250 ms, the target re-syncs to the real scroll position (keyboard, scrollbar, anchors). Touch devices use native scrolling.

Story progress `p = clamp((sy − story.top) / (story.height − H), 0, 1)`. Phases (eInOut = cubic in-out, eGlide = cubic-bezier(.25,.75,.2,1)):

| p range | Motion |
|---|---|
| 0 → ~0.06 | The hero section scrolls away 1:1. The headline and its sub-line fade from opacity 1 to 0 as the headline top moves from `navHeight + 1.9×fontSize` down to `navHeight + 0.55×fontSize`, so they disappear before reaching the nav |
| .004 → .085 | Cards blend from fan to scatter (eInOut) |
| .05 → .075 | The process block fades in (opacity follows p). Below .05 it is hidden and its word reveal resets, so scrolling back up never overlaps the hero headline |
| > .078 | Process words reveal once (time-based): word i fades in, rises from .35em and un-blurs from 6 px over 0.55 s, starting at i×0.11 s (ease-out cubic). Sub-line 0.7–1.2 s, button 0.85–1.35 s (fade + 8 px rise) |
| .21 → .31 | All cards gather into the centre pile (eInOut); cards 8–11 fade in during this |
| .31 → .41 | Pile fans out into the wheel along the bottom (eGlide) |
| .41 → .57 | The wheel turns 3 slots, cards travelling right-to-left (eInOut) |
| .57 → .62 | Hold: the wheel rests |
| .62 → .74 | **Gated:** the sky panel may only start once the wheel has finished turning AND every card has settled (each card within 3 px / 1° of its target pose). Until then its progress target is 0; once allowed, its displayed progress chases the scroll value with the same frame-rate-independent glide (weight .09 per frame). So on a fast scroll the camera and sky wait for the card marquee to finish, then catch up smoothly. The sky panel grows from a small rounded window (desktop 17% × 20% of the stage, centred 12% above the middle; mobile 42% × 16%, 6% above) to full bleed using clip-path inset with corner radius 14 px → 0 (eInOut). The plate and video scale 1.18 → 1. The camera scales .5 → 1 with the panel. The video plays only while the panel is visible |
| when the panel is full | Sky words reveal (time-based): "Not", "just", "reports" at 0, .12, .24 s; "Real", "items", "that", "return" at .45, .57, .69, .81 s; each 0.6 s fade + .3em rise + 6 px blur-out. The notification chips (E1) pop in at 1.0, 1.25 and 1.5 s |
| .74 → .88 | Camera yaws from −10° to +10° (perspective 900 px) and bobs ±6n px on a 1.6 rad/s sine |
| .88 → .97 | Camera zooms into its lens: `q = ((p − .88)/.09)^1.6`, multiplied by the sky panel's own progress gate (0 until the panel is ≥ 90% grown, 1 when full), scale `1 + q²×28`, transform-origin at the lens centre (default 54% 31%). The chips fade out as `1 − 4q`. Blackout fades in over q .45 → .85. The nav switches to its dark style at p > .985 |

**Manifesto** (progress `mp` over its 950vh): the track translates from x = `W*.06` (mobile `W*.08`) to `−(trackWidth − W*.9)`, vertically centred. An item reveals once when its left edge passes `W*.86` (mobile `.92`), and only after the section is within 20% of the viewport:
- Words: each character starts at opacity 0, translateY .55em, rotate 14° (origin bottom-left) and drops into place over 0.5 s with a 35 ms stagger (ease-out cubic).
- Stickers and objects: 120 ms delay, then scale 0 → 1 with a back-out (1.15) over 0.5 s, rotating from −14° to their resting angle.

Track contents, in order:
1. Intro block (font .72em, two rows, gap .26em): row 1 "**Reuniting** people", row 2 "with what they **lost.**" (bold = grey `#6E7180`). Three small labels (font .24em of the line, padding .3em .6em, radius .16em, ink text, shadow `0 .12em .3em rgba(0,0,0,.35)`): "campus lost & found" `#EFCEBE` at top −.95em/left 0, rotated −6°; "Medicaps University" `#EBC9AE` at top −1.1em/left 3.4em, −4°; "block to block" `#BAD9E6` at bottom −1em/left .6em, +4°.
2. Key sticker object, 1.25em wide, −12°.
3. "**Reporting**".
4. A vertical stack: label "lost" `#DDAD95` (−8°, with a small ink dot at its top-right corner) over the small label "and found" `#B0AEC6` (+6°).
5. "**items**" "instantly."
6. Sparkle (0.34em four-point star, path `M10 0c.8 5.6 3.6 8.6 10 10-6.4 1.4-9.2 4.4-10 10-.8-5.6-3.6-8.6-10-10 6.4-1.4 9.2-4.4 10-10z`, colour `#F4E3D3`), pearl .8em.
7. "Every" "item" "**–**" "**is**" "**a**".
8. Label "story" `#EFCEBE` (−8°), key 1.05em (+10°), pearl .5em, sparkle, label "waiting" `#B0AEC6` (+3°).
9. "**and**" "**a**", label "match" `#BAD9E6` (−10°), luggage tag 1.05em (−8°).
10. "away" "from" "home," "matched" "by" "rules," "verified" "by" "**people,**" "**and**" "returned" "**with**" "**care.**" then a 30vw spacer.

Big labels: font .42em of the line, padding .28em .62em .3em, radius .16em. (Bold words in this list are grey `#6E7180`; the rest white.)

---

## 8. Mobile and reduced motion

- Below the mobile breakpoint the nav links hide (logo + button remain), and the alternative fan, scatter, wheel, sky-window and font sizes above apply. Check at 375×812, 320×568, 812×375, 568×320 and 768×1024: no horizontal scroll, nothing cut off, every control visible.
- `prefers-reduced-motion: reduce`: the intro jumps to its end state (full headline, cards in the fan, sub-line visible), the sky video is not loaded, card inertia and wheel smoothing are off, chips appear without floating, and the story/manifesto sections drop their tall heights (sticky stages become normal blocks).

---

## 9. Footer call to action (new section, `<footer id="join">`)

Dark (`#12141B`), min-height 100vh, side padding `40n` (mobile 20 px), content centred vertically. It uses the same reveal system as the manifesto (characters drop in, stickers pop with a back-out) once the section is within 20% of the viewport, and the nav stays in dark style.

1. Headline at `--mfs*1.25`, weight 560, tracking −0.035em, line-height 1.02, centred: "Lost something?" on line 1 and "**Found something?**" on line 2 (second line in grey `#6E7180`). A key sticker (1.0em, −12°) sits at the end of line 1 and a pearl (.7em) after line 2.
2. A row of two pill buttons, gap .8em, height `52n`, radius `16n`, font `16n`, weight 600, ink text: **Report Lost Item** (bg `#DDAD95`, links `/report/lost`) and **Report Found Item** (bg `#BAD9E6`, links `/report/found`). Hover brightens 4% and lifts 2 px.
3. A search bar below (max-width 640 px, `<form method="get" action="/search">`): a pill input (height `56n`, radius 999px, bg `rgba(255,255,255,.07)`, 1 px border `rgba(255,255,255,.14)`, white text, placeholder "Search by keyword, e.g. black wallet", `name="q"`) with a round white search button inside its right edge. Under it, four category chips (Electronics, Documents, Accessories, Others) as toggle buttons that set a hidden `category` field (font `13n`, padding .45em 1em, radius 999px, border 1 px `rgba(255,255,255,.2)`, selected chip filled with its sticker colour and ink text).
4. A small trust note, font `13n`, colour `#8C8F9A`, max-width 520 px, centred: "Findwell suggests possible matches using simple rules. Ownership is always verified by authorized staff before handover."
5. Bottom bar (border-top 1 px `rgba(255,255,255,.1)`, flex space-between, wraps on mobile, font `13n`, colour `#8C8F9A`): left "Findwell · Lost and Found System v1.0"; centre "Medicaps University · B.Tech CSE, 5th Semester · Section 5J"; right "Built by Kushagra Gaikwad, Love Pandey and Kunal Yadav". Links **Login**, **Register**, **Admin** (`/login`, `/register`, `/admin`) in white on hover.

---

## 10. Enhancements (build all of these as part of the page)

- **E1. Notification chips around the camera.** Three frosted-glass chips float around the camera once the sky panel is full, echoing the system's website notifications (possible match, claim decision, item returned). Chip style: background `rgba(255,255,255,.55)`, `backdrop-filter: blur(14px)`, border 1 px `rgba(255,255,255,.7)`, radius `.9em`, padding `.7em 1em`, shadow `0 .6em 1.6em rgba(60,52,70,.14)`, font size `sfs*.34`, ink. Each has a 10 px status dot (peach, ice, mint), a bold title line and a muted second line (`#5B5A62`). Chip 1: "Possible match found" / "Black wallet · Library", dot ice, at left `50% − camw*.95`, top 36%. Chip 2: "Claim approved" / "Collect from the security desk", dot peach, at left `50% + camw*.45`, top 30%. Chip 3: "Item returned" / "Thanks for helping", dot mint, at left `50% + camw*.5`, top 66%. They pop in (scale .6 → 1 with a back-out over 0.5 s, fade) at 1.0, 1.25 and 1.5 s after the panel is full, then float on a ±4 px sine at different phases. They never overlap the sky words, have `pointer-events:none`, and fade out as the camera zoom starts. On mobile show only chips 1 and 2 at 80% size.
- **E2. Card hover lift (desktop).** On the wheel, hovering a card lifts it 8 px, raises its z-index and strengthens its shadow, with a 180 ms ease. Clicking a card links to `/search?q=<item name>`.
- **E3. Status legend.** Under the process button, a tiny legend at `pfs*.2`: dots for Lost (peach), Found (ice) and Returned (mint), separated by 14 px, fading in with the button.
- **E4. Role-aware button.** If the page defines `window.__USER__` (the backend injects it when someone is logged in), the nav button reads "My Dashboard" and links to `/dashboard` (`/admin` for an administrator); otherwise it reads "Report an Item".
- **E5. Focus and keyboard.** Every link and button gets a visible focus ring (2 px `#7DA3BB`, offset 3 px). The nav links work with the keyboard and trigger the same scroll jumps as clicks.
- **E6. Honest copy.** Never write that the system "finds the owner" or "proves ownership". Use "possible match", "claim", "verified by staff" and "handover".

---

## 11. Integration notes (FastAPI + MySQL project)

- Put `index.html` in the project's `templates` or `static` folder and serve it at `/`. Mount `/static` for the images and fonts: `app.mount("/static", StaticFiles(directory="static"), name="static")`, and `@app.get("/")` returns the file.
- Button targets: `/report` (nav button), `/report/lost`, `/report/found`, `/search` (accepts `q`, `category`, `type`), `/login`, `/register`, `/dashboard`, `/admin`. Create stub pages or placeholders for any that do not exist yet so no link is dead.
- Keep it plain HTML/CSS/JS so it matches the stack in the SRS. No framework, no external libraries, no CDN other than the Inter font file.
- The page is static marketing content. It must not call the API in order to render.

---

## 12. Style guide for the other pages

Use the same system so the whole project looks like one product: canvas `#F1ECEA`, ink `#1F2430`, Inter at weight 500 (headlines 560, tracking −0.03em), pill buttons with radius 12–16 px, soft shadows `0 .06em .18em rgba(31,36,48,.18)`, status colours Lost `#DDAD95`, Found `#BAD9E6`, Returned `#BFD8CB`, painterly pastel illustrations, glass chips for notifications, and the dark `#12141B` surface for the admin dashboard. Forms show validation messages beside the input in `#BF9FA5` text on a light rose chip.

---

## 13. Acceptance checklist

- The hero headline builds from 7 lost-property pixel icons (plane, key, wallet, ID card, phone, backpack, magnifier) into "Lost to Found", is fully formed at about 4.8 s, and the hero sub-line appears after it; the paper plane's flight ends exactly on the first icon.
- The hero scrolls away as its own section; its headline is gone before it reaches the nav, and scrolling back up never shows it on top of the process text.
- The 12 cards show lost and found items with a status pill, item name, place and time. They go fan → scatter (clear of nav and text) → pile → wheel → wheel turns right-to-left, all gliding softly with staggered inertia.
- The sky grows from a rounded centre window; the clouds drift at 0.6× under a soft veil; the camera yaws while three notification chips float around it, then it zooms into its lens to black.
- The manifesto letters drop in and the stickers pop with a spring as the line scrolls sideways, and the sentence reads: "Reuniting people with what they lost. Reporting lost and found items instantly. Every item – is a story waiting, and a match away from home, matched by rules, verified by people, and returned with care."
- The footer shows the two report buttons, a working GET search form with category chips, the trust note, and the project credits.
- All assets load from `/static/img/`, only Inter is used, and no page element claims that the system decides ownership.
