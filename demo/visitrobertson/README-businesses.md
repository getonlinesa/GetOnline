# Free business pages: how they work

Every free business page (`/<slug>/`) is built from one data file: `data/businesses/<slug>.json`.
One build script (`tools/build.mjs`, plain Node, no installs) turns those files into the pages, adds them to the
directory, the home page "Featured this quarter" strip, the My Day planner and `sitemap.xml`.

Town settings (name, domain, logo letter and colours, sponsor, menu, tracking and booking endpoints) live in `data/site.json`.

## Add a new business in 5 minutes

1. **Copy a sample file.** Duplicate the sample closest to the business:
   - `data/businesses/sample-business-valley-farm-stall.json` (rustic, no website)
   - `data/businesses/sample-business-rose-cottage.json` (elegant, website, email bookings)
   - `data/businesses/sample-business-river-adventures.json` (bold, featured, online booking link)

   Name the copy after the new slug, e.g. `data/businesses/de-wet-farm-stall.json`. The slug is the web address:
   lower case, numbers and hyphens only (`visitrobertson.co.za/de-wet-farm-stall/`).
2. **Fill in the fields.** Required: `slug`, `name`, `category` (Eat, Stay, Shop, Do, Services or Events).
   Everything else is optional; leave a field out (or `null`) and its section or button disappears.
   Phone numbers as `+27...`. Hours as `{ "Mon-Fri": "08:00-17:00", "Sat": "09:00-13:00", "Sun": "Closed" }`
   (also `Daily`, `Weekdays`, `Tue-Sat`, two slots as `"08:00-12:00, 14:00-17:00"`).
3. **Choose the look** in `theme`: a `style` (see below), the business's own `palette` (four colours), `fonts` and `hero`.
   No `theme` at all is fine: the page gets a fitting style and palette for its category.
4. **Add photos and logo.** Put the original photos (JPG, PNG or HEIC from a phone is fine) in `data/photos/<slug>/`,
   then run `npm install` once and `npm run images` in `tools/`. That makes compressed WebP files (1600 px and 800 px)
   in `assets/businesses/<slug>/`. List them in `photos`, best photo first (it is also the WhatsApp/Facebook preview).
   A logo goes in `assets/businesses/<slug>/logo.svg` (or .png) and `theme.logo`.
   Optional `illustration`: a drawing of the business in the site's flat art style (800 x 600, e.g.
   `assets/businesses/<slug>/illustration.svg`). Its directory card then shows the drawing first and swaps to the first
   photo on mouse hover, or by itself a second after the card scrolls into view on phones. With reduced motion turned
   on, the card shows the photo only. The business's own page always leads with the real photos.
5. **Build:** `node tools/build.mjs` (from `demo/visitrobertson/`). Errors (unknown category, bad slug, missing name,
   missing photo, slug that clashes with an existing page) stop the build and say what to fix. Warnings (low colour
   contrast, typos in field names) are worth fixing. `node tools/build.mjs --check` only validates.
6. **Publish:** commit and push to a branch, open a pull request, check the preview, merge.

### Category extras
| Category | Extra list (shown under About) | Also |
|---|---|---|
| Eat | `menu`: signature dishes | |
| Stay | `rooms` | `amenities`, `checkIn`, `checkOut` |
| Shop | `products` | |
| Do | `experiences` | |
| Services | `steps`: "How it works", numbered | |
| Events | `lineup`: dates and line-up (`date` per item) | |

Each item is `{ "name": "...", "note": "...", "price": "..." }`. Also optional on every page: `highlights` (3 short
selling points), `quote` (pull quote; the tagline is used if missing), `social.facebook`, `social.instagram`, `priceRange`.
`contactName` (a person to ask for, shown first in the Contact box) and `extra` (path to an HTML snippet, e.g.
`data/extras/<slug>.html`, placed under the top photos; keep its CSS scoped to its own class).
`theme.logoPlacement: "side"` shows the logo large on the right of the page heading instead of small above it.
`steps` ("How it works") also shows for categories other than Services.

### Pet-friendly stays
Stay listings can say whether pets are welcome with `pets`:
`"pets": { "allowed": true, "dogs": true, "cats": false, "enclosedYard": true, "sizeLimit": "small and medium dogs", "maxPets": 2, "fee": "R100 per pet per night", "notes": "Dogs stay off the beds." }`.
Only `allowed` is required. With `allowed: true` the stay gets a "Pet-friendly" tag on its card, a "Pet-friendly stay" section on its page,
a place on `/pet-friendly/` and in the directory's "Pet-friendly stays" filter (`/directory/?cat=Pets`). With `allowed: false` its page says no pets.
`"sample": true` marks made-up sample details; remove it when the real stay's own rules are filled in.

### Booking
`booking.methods` can hold `whatsapp` (default: a small form, then WhatsApp opens with the message filled in),
`email` (same form, sent by email: needs the booking endpoint below) and `external` (a "Book online" button to
`booking.externalUrl`, e.g. Dineplan, NightsBridge or Quicket; `referralParam` + `referralCode` are added to that link).
`booking.type`: `table`, `room`, `tickets` or `appointment`.
`intro` (optional) gives the top of the page a fuller welcome, written in the page's language: `eyebrow` (small
line over the heading), `headline` and `accent` (the end of the headline, in italics), `text`, `quoteButton`
(opens the booking popup, or WhatsApp), `workButton` (scrolls to the photos) and `points` (short phrases with
hearts; they replace `highlights` at the top). The business name stays in the heading, in small italics. With
`theme.logoPlacement` `"side"` the logo then shows large in a card on the right. See `tiny-tots-parties.json`.

`booking.fields` (optional) swaps the date, time and people questions for the listing's own, in the page's language.
Each entry has `name` (letters and digits), `label`, and `type`: `text` (default), `number`, `date`, `time`, `tel`,
`email`, `textarea`, `select` or `checkboxes` (both need `options`). Optional: `placeholder`, `min`, `max`,
`required`, `wide` (full row), `msg` (shorter label in the WhatsApp message), `other` on a select (the "another one"
option, left out of the message when the visitor types their own), and `addsTo` on a text field (its answer joins
that select's line, e.g. "Theme: Minecraft / blue and green"). An entry named `name` places the required "Your name"
field; without one it goes last. `booking.title` sets the popup heading and `booking.ask` the message's first
sentence after "Hi, I found you on {town}.". The terms box always shows. See `tiny-tots-parties.json`.

### Featured
`"featured": { "active": true, "until": "2027-03-31" }` gives the gold/wine badge and puts the business first in the
directory, "More in Robertson", the home page strip and the planner's suggested stops. It ends by itself after the
`until` date (end of that day, SA time) in two ways: every page checks the date in the browser on load and drops the
badge and the ordering, and a weekly GitHub Action (`.github/workflows/visit-towns-rebuild.yml`, Mondays 00:05 SA time, plus whenever a data file changes)
rebuilds so the saved pages are correct too. No `until` means featured until you switch it off.

## Styles

| Style | Feel | Use it for | Default fonts | Default hero |
|---|---|---|---|---|
| `rustic` | Paper grain, slab serif, stitched cards, chalkboard hours, price tags | Farm stalls, farms, wine estates | Zilla Slab + Nunito Sans | `full` |
| `elegant` | White space, fine serif, hairlines, ornament dividers | Guesthouses, spas, fine dining, venues | Cormorant Garamond + Inter | `split` |
| `bold` | Big condensed capitals, colour blocks, hard shadows, diagonal edges | Adventure, sport, tours, events | Anton + Barlow | `collage` |
| `fresh` | Light and bright, rounded shapes, blobs and wavy lines | Cafés, bakeries, delis, boutiques | Fraunces + DM Sans | `logo` |
| `clean` | Structured, colour banner, cards, numbered steps | Plumbers, mechanics, salons, printers, tour operators | Manrope | `split` |
| `playful` | Friendly rounded type, confetti, scalloped tilted cards | Family attractions, kids, markets, festivals | Baloo 2 + Nunito | `collage` |

Heroes: `full` (photo across the screen, text over it), `split` (text beside the photos), `collage` (photo mosaic on
desktop), `logo` (logo or monogram centred above the photos). On phones every hero is a swipeable gallery.

Fonts available (self-hosted, only the two a page uses are loaded): Zilla Slab, Nunito Sans, Cormorant Garamond,
Inter, Anton, Barlow, Fraunces, DM Sans, Manrope, Baloo 2, Nunito. To add one, put its latin `.woff2` in
`assets/fonts/` and add it to `FONTS` in `tools/build.mjs`.

Default looks for a business with no theme: Eat fresh, Stay elegant, Shop rustic, Do bold, Services clean, Events playful.

Only the business area changes. The Visit Robertson header, footer, "More in Robertson", upsell and site colours stay the same.

## Tracking and reports
All buttons report through one function, `track(event, { slug, method, route })` in `assets/track.js`. Events: `page_view`,
`whatsapp_click`, `call_click`, `website_click`, `booking_request` (method whatsapp, email or external),
`add_to_my_day`, `share_click`, and for routes `route_view`, `route_loaded_to_my_day` (method new, add or replace),
`route_opened_in_maps`, `route_shared` and `route_stop_click` (slug = the business, route = the route).
Only business or route, event, date and method are recorded: no personal data.

- **Preview:** counts are kept in the browser and logged to the console. `/stats/` shows them per business per month
  and downloads a CSV.
- **Live:** deploy `tools/worker/worker.js` (Cloudflare Worker + D1, `schema.sql`), then set `endpoints.track` in
  `data/site.json` and rebuild. `/stats/` then shows live counts and exports the monthly CSV for reports
  (also at `<worker>/t/export.csv`). The same worker handles email booking requests with Cloudflare Turnstile
  (`endpoints.booking`, `endpoints.turnstileSiteKey`).

## Clone for another town (McGregor, Bonnievale, ...)
Montagu (`demo/montagutown/`), McGregor (`demo/visitmcgregor/`) and Bonnievale (`demo/visitbonnievale/`) were cloned this way. Every page comes from `templates/` plus the town's data files,
so a new town needs data, not HTML edits.
1. **Copy the folder.** Copy `demo/montagutown/` to e.g. `demo/visitmcgregor/`. Delete the built output (the
   `sample-business-*/`, `routes/` and `feeds/` folders, `assets/businesses/`, `assets/routes/`) and the old
   `data/businesses/`, `data/routes/`, `data/photos/`, `data/route-photos/` contents.
2. **Edit `data/site.json`.** `id` (`mcgregor`; this is also the My Day storage key), `town`, `siteName`, `domain`,
   `centre` (town pin), `region`, `logo.letter`, `sponsor`, `whatsapp`, `whatsappDisplay`, `routes.order`.
   - `text`: write original copy for the home hero, about, and the things-to-do sections. Don't copy another
     town's text and swap the name (Google treats that as duplicate content).
   - `palettes`: two or more options, each with `palette` (site colours), `art` (sky, sun, mountain, ridge, field,
     rows, accent for the illustrations), `logo` (background, mountain, letterColour) and `themeColour`.
     `paletteChoice` picks one. Try another without editing: `PALETTE=<name> node tools/build.mjs`.
   - `nearby`: the neighbouring towns (`id`, `town`, `siteName`, `domain`, `folder`). Add the new town to each
     neighbour's `nearby` too.
3. **Add the content.** `data/events.json` (label samples "Sample event"), `data/places.json`,
   `data/businesses/*.json` with photos in `data/photos/<slug>/`, and `data/routes/*.json` with photos in
   `data/route-photos/<slug>/`. Replace `assets/img/hero.svg` with the town's own scene in the same flat style.
4. **Build, in this order** (from the town folder):
   `node tools/art.mjs` (recolours the artwork to the chosen palette), `cd tools && npm run images` (WebP photos),
   `node tools/build.mjs`. Then rebuild the neighbours so their Nearby towns links pick up the new town.
5. **Add the town** to the loop in `.github/workflows/visit-towns-rebuild.yml`.
6. **Keep business slugs unique across towns.** A shared `#plan=` link looks stops up by id, so two towns with the
   same `sample-business-...` slug would open the wrong page. Real places on routes (`place-...`) may repeat: the same
   place should have the same id everywhere.

Keep `tools/`, `templates/` and the shared files in `assets/` (`app.js`, `planner.js`, `routes.js`, `track.js`,
CSS) identical across towns: change them in one folder and copy them to the others. Don't copy `assets/img/`
(each town's artwork is recoloured) or `assets/styles.css` (its `:root` line holds the town palette).
The My Day plan format and `#plan=` links are the same on every town site, so a plan opens on any of them.

## How to add a new route in 10 minutes
1. **Copy a route.** Duplicate `data/routes/family-day-out.json` and name it after the new slug, e.g.
   `data/routes/river-day.json`. Set `"slug": "river-day"` (lower case, hyphens; must match the file name).
2. **Write the text.** `title` (shown on the page), `seoTitle` (browser tab and Google, under 60 characters, ending
   in `| Visit Robertson`), `intro` (2 to 3 sentences), `description` (unique, under 155 characters) and `goodFor`
   tags such as `["Families", "Kids"]`.
3. **Add the stops** in visiting order. Each stop:
   ```json
   { "name": "Viljoensdrift river cruise (Uncle Ben 2)", "town": "Robertson", "type": "River cruise",
     "businessSlug": null, "geo": { "lat": -33.868853, "lng": 19.986217 },
     "note": "One short, factual sentence.", "days": "Daily, booking essential",
     "suggestedTime": "11:00", "featured": false }
   ```
   - Real places only. Don't invent phone numbers, prices or opening hours. Every stop already shows
     "Check times with the venue"; `days` is optional (e.g. `"Thu–Sun"`).
   - `geo`: copy the pin from Google Maps (right-click the place, click the numbers). If you can't confirm it, leave
     `"geo": null` and add `"geoTodo": "TODO: what still needs checking"`. Don't guess. The stop still works in
     My Day and Google Maps (by name) but is left off the schematic map.
   - `businessSlug`: if the stop has a business page, put its slug here. The stop then links to that page and the
     page shows "Part of the [route]". Stops without a page get the id `place-<name>` automatically.
   - `photo` (optional): a real photo of the place, shown beside the stop. Put the original in
     `data/route-photos/<route-slug>/` (e.g. `stop-cogmanskloof.jpg`), run `npm run images` in `tools/`, then add
     `"photo": { "src": "/assets/routes/<route-slug>/stop-cogmanskloof.webp", "alt": "What the photo shows",
     "credit": "Photographer name (licence)" }`. Only use photos you took, were given permission for, or that carry
     a licence allowing reuse (e.g. CC BY on Wikimedia Commons, credited as the licence asks). Business stops use
     the business page's first photo automatically. Stops with no photo show an empty "Photo coming soon" slot.
4. **Featured stops (paid).** Set `"featured": true` on the stop and add it to `featuredStops.entries` with an end
   date: `{ "businessSlug": "sample-business-vineyard-bistro", "until": "2027-03-31" }`. At most 2 per route
   (`routes.maxFeaturedStops` in `data/site.json`). After the `until` date the stop disappears from the route, the
   map and "Load this route", even before the weekly rebuild.
5. **Extras (optional).** `tips` (title, text, links), `crossTown` (`{ "town": "Montagu", "site":
   "https://montagutown.co.za" }` links to that town's planner with the plan attached, marked "coming soon" until it
   is live) and `sources` (where the facts came from).
6. **Hero image.** Put the photo in `data/route-photos/<slug>/` and run `npm run images` in `tools/`; set
   `heroImage.src` to `/assets/routes/<slug>/<name>.webp` with `alt` text. Set `"placeholder": true` until it is a
   real photo.
7. **Build:** `node tools/build.mjs`. It checks the file (missing geo without a TODO, too many featured stops,
   unknown business slugs, times out of order) and writes `/routes/<slug>/`, the routes index, the home strip,
   the planner's "Start from a route", the catalogue and the sitemap. Order on the home page: `routes.order` in
   `data/site.json`.

**How routes use My Day.** A route loads into the same planner (`localStorage` key `myday:<site id>`, format
`{date, stops:[{id, time, snap}]}`). If the visitor already has stops, they're asked "Replace my day or add to it?".
The only format change is new catalogue ids for places without a business page (`place-graham-beck`, etc.). They use
the same id characters, so existing saved days and `#plan=YYYY-MM-DD~id@HHMM,id` links keep working unchanged, and
old links simply never contain place ids. Distance on a route card is the straight-line distance between stops and is
only shown when every stop has a verified pin; the time span comes from the suggested times.

## Events, free listings, forms and the map

### Events (`data/events.json`)
Each event can also have: `category` (`markets`, `music`, `food`, `wine`, `sport`, `community`; drives the
"Type of event" filter), `free: true` or `price` (e.g. `"R80"`), `phone` (Call button), `link` (https only,
"Event website" button), `image`, and `repeat` for weekly specials (`"weekly:tue"`, optional `until` date).
A weekly event is shown on every matching day for the next 8 weeks and has one page.
Every upcoming event gets its own page at `events/<id>/` with Add to my day, an `event.ics` calendar file,
a Google Calendar link, WhatsApp share, Call, Directions, "Report a problem" and "More this week".
Pages of events that have passed are removed by the next build.

### Events page filters
Type of event, Free, This weekend, a 7-day strip and the month calendar. The filters are kept in the address
(`/events/?type=food&free=1`) so a filtered list can be shared.

### Free listings and forms
`/list-your-business/` is the free listing form. `/advertise/` keeps featured listing, event promotion and the town
sponsor as paid extras. Every form that sends details (free listing, event, advertising enquiry, newsletter,
booking request) has a required "I accept the Terms of use and Privacy policy" tick box; the form sends
"Terms accepted: Yes" with the date and time. Forms go to `formEndpoint` in `data/site.json` when it is set
(e.g. a Google Apps Script or Formspree address), otherwise they open in WhatsApp.

### Terms, privacy and contact
`templates/terms.html`, `privacy.html` and `contact.html` are drafts. Everything marked [TO REVIEW] must be checked
and completed by the owner before the site goes live. `email` in `data/site.json` sets the contact email
(default letsgo@getonlinesa.co.za).

### Map
`/map/` shows every business, place and upcoming event that has `geo` on an OpenStreetMap map (Leaflet 1.9.4,
self-hosted in `assets/vendor/leaflet/`, BSD licence). "Open now" uses the businesses' `hours`. If the site gets
heavy traffic, switch the tile address in `assets/map.js` to a paid tile service, as OpenStreetMap's own tiles
are meant for light use.

### Add to home screen (installable app)
The build writes `manifest.webmanifest` from `data/site.json` (name, colours, shortcuts to Events, Map and My Day).
`sw.js` (shared, at the town folder root) keeps an offline copy of pages a visitor has opened. The home page and
My Day show an "Add to home screen" card: on Chrome, Edge and Samsung Internet it opens the browser's own install
prompt; on iPhone and iPad it explains the Share, "Add to Home Screen" steps. "Not now" hides it for 30 days.
The app icons (`assets/img/icon-*.png`) are made from the town logo: after changing logo colours run
`npm install` once and `npm run icons` in `tools/`, then build again.

## Hosting each town on its own domain (Cloudflare Pages)
Each town folder is a complete static site: every link inside it is relative, so it works both at
getonlinesa.co.za/demo/<town>/ (preview) and at the root of its own domain.
- **Cloudflare Pages project per town:** connect this repository, production branch `main`, framework "None",
  build command empty, build output directory `demo/<town>` (e.g. `demo/visitrobertson`). The weekly GitHub
  Action commits rebuilt pages, which Cloudflare then deploys.
- **Links between towns:** pages link to the neighbours' own domains (`nearby[].domain` in `data/site.json`).
  On the getonlinesa.co.za/demo/ previews, `assets/app.js` swaps those for the neighbour folders.
- **404.html:** built from `templates/404.html` with links from the site root, for the town's own domain.
- **robots.txt:** built from `previewNoindex`: blocks search engines while it is true, lists the sitemap when false.
- **Going live:** set `previewNoindex` and `sampleMode` to false, replace the samples with real listings and events,
  finish the [TO REVIEW] parts of the Terms and Privacy pages, then build.
- The folder also holds `data/`, `templates/`, `tools/` and this README; Cloudflare serves them as plain files.
  They contain nothing private, but keep it that way: no keys or personal details in these folders.

## Logo and photo uploads (List your business free)

The form posts to `functions/api/listing-submit.js`, a Cloudflare Pages Function. It sends the details and
picture links to the Get Online SA Google Form "Free listing sign-ups (town sites)", which emails
getonlinesa@gmail.com. Pictures need the
Workers KV namespace **listing-uploads** bound as `UPLOADS` on this Pages project, for Production and Preview
(Settings > Bindings in the Get Online SA Cloudflare account). Files are kept for 120 days; the Google Form
answer carries a private link to each. A copy of every sign-up is kept in KV for a year.

Each sign-up is also emailed to getonlinesa@gmail.com with the logo and photos attached, from
listings@visitrobertson.co.za (Cloudflare Email Sending, set up on visitrobertson.co.za). The email goes through
the **listing-mailer** Worker (`workers/listing-mailer` in this repo), bound to this Pages project as the Service
binding `MAILER`, for Production and Preview. On the Free plan it can only send to verified addresses, which is
fine because it only ever sends to getonlinesa@gmail.com.
