// Cloudflare Pages Function: GET /api/listing-file/<key>
// Shows a logo or photo sent with the "List your business free" form. The key holds 128 random bits,
// so only someone with the link (the WhatsApp message) can open it. Files expire after 120 days.
export async function onRequestGet({ params, env }) {
  const key = String(params.key || '');
  if (!env.UPLOADS || !/^\d{4}-\d{2}-\d{2}-(logo|photo)-[0-9a-f]{32}\.(jpg|png|webp)$/.test(key)) return new Response('Not found', { status: 404 });
  const { value, metadata } = await env.UPLOADS.getWithMetadata(`file/${key}`, { type: 'arrayBuffer' });
  if (!value) return new Response('Not found or expired', { status: 404 });
  return new Response(value, {
    headers: {
      'content-type': metadata?.type || 'application/octet-stream',
      'content-disposition': `inline; filename="${key}"`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cache-control': 'private, max-age=3600',
      'x-robots-tag': 'noindex',
    },
  });
}
