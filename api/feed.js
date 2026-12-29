import { SITES } from '../lib/sites.js';
import { getWebsiteBySlug } from '../lib/websites.js';
import { listPosts } from '../lib/store.js';
import { resolveTenant, requestProto } from '../lib/tenant.js';

function sharedOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'postswarm-niche-network.vercel.app').split(',')[0].trim();
  return `${requestProto(req)}://${host}`;
}

function xmlEscape(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function urlsForSite(site, baseSuffix, origin, lister = listPosts) {
  const base = `${origin}${baseSuffix}`;
  const urls = [base, `${base}/about`, `${base}/contact`, `${base}/advertise`, `${base}/privacy`];
  try {
    const posts = (await lister(site.slug)).filter((p) => p.status !== 'draft');
    for (const post of posts) urls.push(`${base}/posts/${post.slug}`);
  } catch {
    // keep static URLs even if posts could not be read
  }
  return urls;
}

// Builds the sitemap URL list for a custom domain (one site, root paths) or
// the shared preview host (all sites, /<site> paths).
export async function buildFeedUrls({ mode, site, origin, lister = listPosts }) {
  if (mode === 'custom') {
    if (!site) return [];
    return urlsForSite(site, '', origin, lister);
  }
  const urls = [];
  for (const s of SITES) {
    if (!getWebsiteBySlug(s.slug)) continue;
    urls.push(...(await urlsForSite(s, `/${s.slug}`, origin, lister)));
  }
  return urls;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }
  const kind = String(req.query.kind || '');

  try {
    const tenant = await resolveTenant(req);
    if (tenant.mode === 'unknown') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found\n');
      return;
    }

    let origin;
    let urls = [];
    if (tenant.mode === 'custom') {
      origin = tenant.origin;
      if (kind !== 'robots') {
        urls = await buildFeedUrls({ mode: 'custom', site: tenant.site, origin });
      }
    } else {
      origin = sharedOrigin(req);
      if (kind !== 'robots') {
        urls = await buildFeedUrls({ mode: 'shared', origin });
      }
    }

    if (kind === 'robots') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
      return;
    }

    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `<url><loc>${xmlEscape(u)}</loc></url>`)
      .join('\n')}\n</urlset>\n`;
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(body);
  } catch (err) {
    console.error('feed handler error:', err?.message || err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Error\n');
  }
}
