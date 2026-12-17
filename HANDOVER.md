# Handover: Visit <Town> sites (Breede River valley)

Give this file to a fresh session to pick the build up where it stopped. Last updated 2026-12-17.

## The goal
A family of tourism sites for Breede River valley towns: Visit Robertson first, then Montagu, McGregor, Bonnievale
and others. Each site has a business directory, events, "things to do", recommended day routes and a My Day
planner. It earns money from free business pages with paid upgrades: Featured listings, featured route stops and
a town sponsor. The owner is Francois (Cape Town). Keep replies direct, concise and in SA English.

## Hard rules (until Francois says "go")
- **Nothing goes to the real domains.** Don't point visitrobertson.co.za (it serves a GoDaddy Website Builder
  site, so leave it alone), robertsontown.co.za, montagutown.co.za, visitmcgregor.co.za or visitbonnievale.co.za
  at anything.
- **Previews stay out of search.** Keep every preview `noindex,nofollow` (`previewNoindex` in data/site.json).
- **Sample content only.**
  - Label businesses "Sample Business" and events "Sample event".
  - Use placeholder phone numbers and emails.
  - Don't invent real business details, phone numbers, prices or opening hours.
- **Real places in routes only.**
  - Verified map pins. If a pin can't be confirmed, set `geoTodo` rather than guess.
  - Photos only with a licence that allows reuse, credited as the licence asks.
- **Work through PRs.** Work on a branch and open a PR. Francois merges. Don't merge or push to main yourself.

## Where things are
- **Repo: getonlinesa/GetOnline.** It is served by GitHub Pages from `main` at getonlinesa.co.za.
  (getonlinesa/getonlinesa is empty and not used.)
  - `demo/visitrobertson/`: public at https://getonlinesa.co.za/demo/visitrobertson/
  - `demo/montagutown/`: public at https://getonlinesa.co.za/demo/montagutown/
  - `demo/visitmcgregor/` and `demo/visitbonnievale/`: added in PR 9, not merged yet.
- **Branch:** `claude/project-thread-otc5hg`. After a PR merges, restart the branch from main.
- **PR 7:** business pages, routes, Montagu clone, Routes at the top. **Merged** 2026-12-16.
- **PR 8:** https://github.com/getonlinesa/GetOnline/pull/8. Adds a photo slot beside each route stop.
  **Open.** This file is on that branch.
- **PR 9:** https://github.com/getonlinesa/GetOnline/pull/9 (branch `claude/project-thread-19qwxa`, built on PR 8, so it
  contains PR 8's commits). Adds Visit McGregor and Visit Bonnievale. **Open, draft.** Merge PR 8 first or together.
- **Private preview of McGregor and Bonnievale:** https://claude.ai/artifact/1y25TsXosHkMqFPAY1NQCL (Robertson and
  Montagu links there go to the public previews).
- **Private preview of both towns** (for unmerged work, links rewritten to index.html):
  https://claude.ai/artifact/VpLfExpAppLQ4FjbNf9NLP. GitHub Pages can't serve a branch, so unmerged work is
  previewed there.
- **Screenshots** are in the project files, under `visitrobertson-business-pages/` and its `montagu/` folder.

## How the build works (per town folder)
Plain static HTML. Node 22, no dependencies apart from `sharp` for images.

1. **Town settings.** `data/site.json` holds:
   - id, town, siteName, domain, centre, sponsor, WhatsApp, nav
   - text for the home, about and things-to-do pages
   - `palettes` and `paletteChoice`, plus the logo letter
   - `nearby` towns, route order and `endpoints`
2. **Content.**
   - `data/events.json` and `data/places.json`
   - `data/businesses/*.json`, with photos in `data/photos/<slug>/`
   - `data/routes/*.json`, with photos in `data/route-photos/<slug>/`
3. **Pages.** Templates in `templates/*.html` become the town pages. Business pages and route pages are generated.
4. **Build commands, run from the town folder:**
   - `node tools/art.mjs`: recolours the illustrations to the chosen palette.
   - `cd tools && npm install && npm run images`: makes WebP photos.
   - `node tools/build.mjs`: builds every page, `assets/data.js` (catalogue, routes, nearby towns) and the sitemap.
     `--check` only validates.
5. **Build order.** Build neighbouring towns after each other so the Nearby towns links fill in. The weekly
   workflow runs two passes over all towns.
6. **Keep shared files identical across towns.** That means `tools/`, `templates/` and the shared
   `assets/*.js` and `*.css`. Change them in one town and copy them to the others. Don't copy `assets/img/` or
   `assets/styles.css`: each town recolours its own artwork, and styles.css holds the town palette.
7. **More detail** is in `demo/<town>/README-businesses.md`. It covers how to add a business, how to add a route
   in 10 minutes, and how to clone a town.

## Decisions made
- **Business page styles:** six styles (rustic, elegant, bold, fresh, clean, playful). Pages use cartoon
  placeholder art until real photos arrive.
- **Booking buttons:** "Book" opens WhatsApp or email. A business with an online booking portal shows
  **"Request booking"** instead.
- **My Day button:** the floating "My Day (n)" button sits bottom-right. It was moved so it no longer covers
  content.
- **Weekly rebuild:** Mondays at 00:05 SAST via `.github/workflows/visit-towns-rebuild.yml`. It builds both
  towns, so featured listings drop off after their end date.
- **Routes:**
  - Load buttons say "Load this route".
  - Google Maps starts from the visitor's location and opens turn-by-turn navigation.
  - "Book my whole day" sends one WhatsApp message.
  - At most 2 featured stops per route.
- **Routes at the top:**
  - It is the first menu item.
  - The hero buttons are "Plan your day" and "Browse routes".
  - The routes strip sits above Featured this quarter.
- **Montagu:**
  - Kloof palette (teal #234a52, rust #9a4426, ochre #e2a548). The Fynbos option stays in the config.
  - Cogmanskloof hero.
  - "M" logo.
- **Cross-town plans:** the `#plan=` format is shared, so a plan opens on any town. Cross-town route links use the
  preview folder while in preview.

- **McGregor and Bonnievale (PR 9, 2026-12-17):**
  - Cloned from Montagu. Generated by a one-off script; data now lives in each town's `data/` like the others.
  - Palettes NOT chosen yet. McGregor: `village` (slate, thatch, straw; active for preview) or `garden` (cocoa, sage,
    apricot). Bonnievale: `river` (river blue, vine green, cheese yellow; active) or `harvest` (olive, copper, wheat).
    Switch with `paletteChoice`, then `node tools/art.mjs`, `npm run images`, `node tools/build.mjs`.
  - Logos "MG" and "B". Hero scenes are hand-drawn SVGs in each town's `assets/img/hero.svg`.
  - Routes: McGregor village day, donkeys and nature, wine and olives. Bonnievale wine and cheese, Breede River day,
    R317 Goudmyn wine route to Robertson (cross-town). Pins to verify (`geoTodo`): McGregor market (NG Kerk grounds),
    heritage walk start (tourism office), Rhebokskraal Olive Estate. Bonnievale and McGregor town pins are approximate.
  - Stop photos: McGregor thatch cottage (Janek Szymanowski, CC BY-SA 3.0); Bonnievale town sign (A3alb, CC BY-SA 3.0;
    the Commons file is titled "NG Church ... 01" but shows the town sign).
  - Business slugs must be unique across towns (shared `#plan=` ids). `place-` ids for real places may repeat.

## Open TODOs
- **Real stop photos (PR 8).**
  - Find Creative Commons or public-domain photos on Wikimedia Commons for each stop that isn't a business.
  - Put the originals in `data/route-photos/<route>/` and run `npm run images`.
  - Add `"photo": {"src", "alt", "credit"}` to the stop. The credit holds the author and licence; CC BY-SA needs a
    link to the licence.
  - Network: commons.wikimedia.org and upload.wikimedia.org were added to the cloud environment allowlist on
    2026-12-16.
  - The Commons API rate-limits this environment hard (HTTP 429). Space requests 20 to 30 seconds apart.
  - Done (PR 8): Montagu town, Cogmanskloof tunnel, Cogmanskloof Pass and the Montagu tractor trip, in both towns' routes.
    The site downloads Commons thumbnails at 1280px from upload.wikimedia.org/wikipedia/commons/thumb/... (the full-size
    originals get refused with HTTP 429).
  - Also done: Joubert House, Old Mission Church (Montagu old town) and Robertson Museum / Druid's Lodge (both Route 62
    routes). Francois supplied the files; matched to A3alb's Commons uploads (CC BY-SA 3.0 / 3.0 / 4.0) by EXIF date and size.
    Druid's Lodge collapsed in 2014 during renovation, so the 2011 photo may not match what stands today.
  - Ashton: steam locomotive, South African Tourism, CC BY 2.0 (Commons file Locomotive_-_Ashton_-_Western_Cape,_South_Africa_(3880731745).jpg).
  - Francois has a ready-made prompt for Grok to find more CC photos (in the project thread). Check every licence before use.
  - Other candidates:
    - Cogmanskloof: "Cogmanskloof.jpg" (CC BY 2.0, fabulousfabs); "Cogmanskloof Tunnel, Montagu.jpg"
      (CC BY-SA 3.0, Col André Kritzinger); "Cogmanskloof Pass with old English Fort…" (CC BY-SA 3.0, A3alb).
    - Montagu: "Montagu street.JPG" (public domain, Zaian); "Montagu architecture.jpg" (CC BY 2.0, Chris Eason).
    - Montagu tractor trip: "Tractor Ride Montagu - Cape Town, South Africa (3881566758).jpg" (CC BY 2.0, South
      African Tourism).
    - Robertson Museum: "Druid's Lodge, Robertson Museum. Built in 1860. 0x.jpg" (CC BY-SA 4.0, A3alb). Check
      first: the building is now Druid's Lodge, which collapsed during renovations.
- **Map pins to verify** (set as `geoTodo`):
  - Robertson: Graham Beck, Robertson Horse Adventures, Robertson Golf Club, Protea Farm tractor trip. Also
    double-check the Robertson Museum pin.
  - Montagu: Lover's Walk, Joubert House, Indigenous Medicinal Plant Garden, Old Mission Church, Protea Farm.
- **Backend not deployed.** The email booking and tracking Cloudflare Worker (`tools/worker/`) isn't live yet.
  Until it is, stats are counted only in the visitor's browser.
- **Next towns.** McGregor and Bonnievale come next. Clone the Montagu folder following the README steps and
  write original text for each town.
- **Before launch on a real domain:**
  - Turn off `previewNoindex` and sample mode, and load real businesses.
  - Point the domain with Francois's go-ahead.

## Other project context
- **Hub plan and draft rate card:** https://claude.ai/artifact/DF1nXL2uCMsrqmP31T87y9. Current sample prices:
  - Free listing: R0.
  - Featured: R250 a quarter or R800 a year.
  - Town sponsor: one per site, price on request.
- **Domains Francois owns:**
  - visitrobertson.co.za and robertsontown.co.za.
  - On GoDaddy: montagutown.co.za, visitmcgregor.co.za, visitbonnievale.co.za.
- **Referral programme:** wanted. Partners pay a fee for leads from the hub. Mountain View Village is a free
  listing for now.
