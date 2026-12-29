import { SITES, SITE_BY_SLUG } from '../lib/sites.js';
import { listPosts } from '../lib/store.js';

function origin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'postswarm-niche-network.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${host}`;
}

function xmlEscape(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default async function handler(req, res) {
  const base = origin(req);
  const kind = String(req.query.kind || '');

  if (kind === 'robots') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
    return;
  }

  const urls = [];
  for (const site of SITES) {
    urls.push(`${base}/${site.slug}`);
    try {
      const posts = (await listPosts(site.slug)).filter((p) => p.status !== 'draft');
      for (const post of posts) {
        urls.push(`${base}/${site.slug}/posts/${post.slug}`);
      }
    } catch {
      // keep the site URL even if its posts could not be read
    }
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${xmlEscape(u)}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}
