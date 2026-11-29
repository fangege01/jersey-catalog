import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getConfig } from '../../../../../config';
import { mediaUrl } from '../../../../../features/media/url';
import { getStorage } from '../../../../../features/storage';
import { isHomeImageKey, isHomeImageWidth } from '../../../../../features/site-content/homeImage';

export const GET: APIRoute = async ({ params, request, locals }) => {
  const { width, key } = params;
  if (!width || !key || !isHomeImageWidth(width) || !isHomeImageKey(key)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  // Transform requests only serve images actually selected for the homepage.
  // The derived URL is separate from the immutable original and SEO aliases.
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new URL(request.url);
  cacheKey.search = '';
  const cached = await cache?.match(cacheKey.href);
  if (cached) return cached;

  const configured = await env.DB.prepare(`SELECT 1 FROM settings WHERE value=?
    AND (key='site_image:home' OR key GLOB 'site_image:home-slide:*') LIMIT 1`).bind(key).first();
  if (!configured) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

  if (env.IMAGES) {
    try {
      const original = await getStorage().get(key);
      if (original) {
        const output = (await env.IMAGES.input(original.body)
          .transform({ width: Number(width), fit: 'scale-down' })
          .output({ format: 'image/webp', quality: 86 })).response();
        if (output.ok && output.body && output.headers.get('Content-Type')?.startsWith('image/webp')) {
          const response = new Response(output.body, {
            headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, s-maxage=604800' },
          });
          if (cache && locals.cfContext) locals.cfContext.waitUntil(cache.put(cacheKey.href, response.clone()));
          return response;
        }
        await output.body?.cancel();
      }
    } catch {
      // On timeout or format errors, let this request use the existing image.
    }
  }
  return new Response(null, {
    status: 302,
    headers: { Location: mediaUrl(key, getConfig().images.baseUrl), 'Cache-Control': 'private, no-store' },
  });
};
