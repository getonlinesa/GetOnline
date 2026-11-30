TINY TOTS PARTIES: WEBSITE NOTES
================================

The whole site is one file: index.html. Photos are in the "assets" folder.
No build step. Open index.html in a browser, or upload the folder as is.

1. EDIT TEXT
Open index.html in a text editor (Notepad, VS Code).
- The Afrikaans is the text you see on the page.
- The English is inside the same tag, in data-en="...".
  Example: <h2 data-en="Any questions?">Nog vrae?</h2>
  Change both parts when you change a line.
- Yellow "TODO" tags are missing facts (prices, lead time, delivery,
  contact details). Replace the whole <span class="todo">...</span> with
  the real text.

2. WHATSAPP NUMBER
Search for CONFIG near the bottom of index.html:
  const CONFIG={whatsapp:""};
Put the number in international format, digits only, no + or spaces:
  const CONFIG={whatsapp:"27821234567"};
All WhatsApp buttons and the quote form then use that number.

3. SWAP PHOTOS
- Gallery photos: replace the file in "assets" with a new one of the SAME
  file name (WebP, about 1100 px on the long side), or change the
  src="assets/..." and the alt text in index.html.
- Always update the alt text (the description) for new photos, in both
  Afrikaans (alt) and English (data-en-alt).
- Full-size originals are in "originals". Convert to WebP at squoosh.app.

3b. LOGO FILES
- assets/logo-new.webp: the logo in the hero card, the quote section,
  link previews and the structured data.
- assets/logo-sm.webp: the small round logo in the sticky header.
When she sends a clean logo (ideally a PNG with a transparent
background), replace both files, keeping the same names.

3c. THEME CHIPS (the coloured strip under the hero)
Each chip is a <button class="chip"> with its character drawn inside as
an SVG (inside <i class="pop">). To add a theme, copy one chip and
replace the label and the SVG. The animations are in the style block
under "creeper", "stag", "dino" and so on.

4. MOVE TO HER OWN DOMAIN (GitHub Pages)
At her domain registrar, add:
  A record, name @ (root), four times:
    185.199.108.153
    185.199.109.153
    185.199.110.153
    185.199.111.153
  CNAME record, name www, pointing to: getonlinesa.github.io
In the GitHub repo: Settings > Pages > Custom domain, enter her domain,
tick "Enforce HTTPS". Wait up to a day for DNS.
Then, in index.html:
- set the og:image to the full web address of the photo,
  e.g. https://her-domain.co.za/assets/table.webp
- add "url" and the contact details to the JSON-LD block near the top
- add a sitemap.xml and a Sitemap: line in robots.txt
- remove the "Disallow: /demo/" style rules if they were copied across.
