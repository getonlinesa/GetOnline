// listing-mailer: emails each free-listing sign-up from the town sites to
// Get Online SA, with the logo and photos as real attachments.
// It has no public URL. The four Pages projects call it through a Service
// binding named MAILER (see demo/*/functions/api/listing-submit.js).
// Bindings on this Worker: send_email binding EMAIL, limited to TO below.

const TO = "getonlinesa@gmail.com";
const FROM = { email: "listings@visitrobertson.co.za", name: "Town sites sign-ups" };
const MAX_ATTACH_BYTES = 18 * 1024 * 1024; // raw bytes; base64 grows ~33%, Email Service caps a message at 25 MiB
const OK_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function clean(s, max) {
  return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max);
}
function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405 });
    let data;
    try { data = await request.json(); } catch { return Response.json({ error: "Bad JSON." }, { status: 400 }); }

    const town = clean(data.town, 60) || "Town site";
    const business = clean(data.business, 120) || "New business";
    const lines = Array.isArray(data.lines) ? data.lines.slice(0, 40).map((l) => [clean(l[0], 60), clean(l[1], 4000)]) : [];
    const links = Array.isArray(data.links) ? data.links.slice(0, 10).map((u) => clean(u, 400)).filter((u) => /^https:\/\//.test(u)) : [];

    const attachments = [];
    const skipped = [];
    let total = 0;
    for (const f of Array.isArray(data.files) ? data.files.slice(0, 7) : []) {
      const type = clean(f.type, 40);
      const name = clean(f.filename, 80).replace(/[^\w.\- ]/g, "_") || "picture";
      const content = typeof f.content === "string" ? f.content.replace(/\s/g, "") : "";
      const bytes = Math.floor((content.length * 3) / 4);
      if (!OK_TYPES.has(type) || !/^[A-Za-z0-9+/=]+$/.test(content)) { skipped.push(name); continue; }
      if (total + bytes > MAX_ATTACH_BYTES) { skipped.push(name); continue; }
      total += bytes;
      // Inline, so the pictures show inside the email under the details; Gmail can still download each one.
      // Send the real bytes: a base64 string was being stored as text, so the picture arrived broken.
      let raw;
      try { raw = Uint8Array.from(atob(content), (c) => c.charCodeAt(0)); } catch { skipped.push(name); continue; }
      attachments.push({ content: raw, filename: name, type, disposition: "inline", contentId: `pic${attachments.length}` });
    }

    const text = [
      `New free listing sign-up on ${town}`,
      "",
      ...lines.map(([k, v]) => `${k}: ${v}`),
      "",
      attachments.length ? `${attachments.length} picture(s) in this email.` : "No pictures sent.",
      skipped.length ? `Too large to attach, use the links below: ${skipped.join(", ")}` : "",
      links.length ? "Picture links (kept for 120 days):\n" + links.join("\n") : "",
    ].filter((x) => x !== "").join("\n");

    const html =
      `<h2 style="font-family:Arial,sans-serif">New free listing sign-up on ${esc(town)}</h2>` +
      `<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">` +
      lines.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;vertical-align:top;color:#555"><b>${esc(k)}</b></td><td style="padding:4px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join("") +
      `</table>` +
      (attachments.length
        ? `<h3 style="font-family:Arial,sans-serif;margin:24px 0 8px">Pictures</h3>` +
          attachments.map((a) => `<p style="font-family:Arial,sans-serif;font-size:13px;color:#555;margin:12px 0 4px">${/-logo\./.test(a.filename) ? "Logo" : "Photo"}: ${esc(a.filename)}</p>` +
            `<img src="cid:${a.contentId}" alt="${esc(a.filename)}" style="display:block;${/-logo\./.test(a.filename) ? "max-width:240px;width:auto" : "max-width:600px;width:100%"};height:auto;border:1px solid #ddd;border-radius:6px">`).join("")
        : `<p style="font-family:Arial,sans-serif;font-size:14px">No pictures sent.</p>`) +
      (skipped.length ? `<p style="font-family:Arial,sans-serif;font-size:14px">Too large for the email, use the links below: ${esc(skipped.join(", "))}<br>${links.map((u) => `<a href="${esc(u)}">${esc(u)}</a>`).join("<br>")}</p>` : "");

    const msg = { to: TO, from: FROM, subject: `New listing: ${business} (${town})`, text, html };
    const reply = clean(data.replyTo, 200);
    if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(reply)) msg.replyTo = reply;
    if (attachments.length) msg.attachments = attachments;

    try {
      const res = await env.EMAIL.send(msg);
      return Response.json({ ok: true, id: res && res.messageId, attached: attachments.length, skipped: skipped.length });
    } catch (e) {
      return Response.json({ ok: false, error: String(e && e.message || e) }, { status: 502 });
    }
  },
};
