import crypto from 'node:crypto';
import { getWebsiteBySlug } from '../lib/websites.js';
import { listPosts, getPost, savePost } from '../lib/store.js';
import { sanitizeHtml, slugifyTitle } from '../lib/render.js';
import { resolveTenant } from '../lib/tenant.js';

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    if (Buffer.isBuffer(req.body)) {
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        return null;
      }
    }
    return req.body;
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function publicOrigin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'postswarm-niche-network.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${host}`;
}

// A publication can be published to through the shared host path
// (/<site>/api/posts) or through its verified custom domain (/api/posts).
// On a custom domain the site is taken from the Host header, never the query.
async function resolvePublishTarget(req, querySite) {
  const tenant = await resolveTenant(req);
  if (tenant.mode === 'custom') {
    return { site: getWebsiteBySlug(tenant.siteSlug), origin: tenant.origin, basePath: '' };
  }
  if (tenant.mode === 'unknown') return { site: null, origin: '', basePath: '' };
  const site = getWebsiteBySlug(querySite);
  return { site, origin: publicOrigin(req), basePath: `/${querySite}` };
}

function cleanString(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export default async function handler(req, res) {
  const querySite = String(req.query.site || '').toLowerCase();
  const target = await resolvePublishTarget(req, querySite);
  const site = target.site;
  if (!site) return json(res, 404, { ok: false, error: 'Unknown site.' });
  const siteSlug = site.slug;

  if (req.method === 'GET') {
    try {
      const posts = (await listPosts(siteSlug))
        .filter((p) => p.status !== 'draft')
        .map((p) => ({
          title: p.title,
          slug: p.slug,
          excerpt: p.excerpt || '',
          url: `${target.origin}${target.basePath}/posts/${p.slug}`,
          publishedAt: p.publishedAt,
        }));
      return json(res, 200, { ok: true, site: siteSlug, name: site.name, count: posts.length, posts });
    } catch (err) {
      return json(res, 502, { ok: false, error: err?.message || 'Could not load posts.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return json(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  const expected = process.env.SITE_PUBLISH_TOKEN || '';
  if (!expected) return json(res, 503, { ok: false, error: 'Publishing is not configured on this site.' });
  const auth = String(req.headers.authorization || '');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const token = bearer || String(req.headers['x-api-key'] || '').trim();
  if (!safeEqual(token, expected)) {
    return json(res, 401, { ok: false, error: 'Invalid or missing publish token.' });
  }

  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    return json(res, 400, { ok: false, error: err?.message || 'Invalid request body.' });
  }
  if (!body || typeof body !== 'object') return json(res, 400, { ok: false, error: 'Body must be a JSON object.' });

  const title = cleanString(body.title, 250);
  if (!title) return json(res, 400, { ok: false, error: 'title is required.' });

  const slug = slugifyTitle(cleanString(body.slug, 100) || title);
  if (!slug) return json(res, 400, { ok: false, error: 'A valid slug is required.' });

  const html = sanitizeHtml(typeof body.html === 'string' ? body.html : '');
  const markdown = typeof body.markdown === 'string' ? body.markdown.slice(0, 400000) : '';
  if (!html && !markdown) return json(res, 400, { ok: false, error: 'html or markdown content is required.' });

  const status = body.status === 'draft' ? 'draft' : 'publish';
  const tags = Array.isArray(body.tags)
    ? body.tags.filter((t) => typeof t === 'string').slice(0, 10).map((t) => t.trim().slice(0, 40)).filter(Boolean)
    : [];

  try {
    const existing = await getPost(siteSlug, slug);
    const now = new Date().toISOString();
    const post = {
      slug,
      title,
      excerpt: cleanString(body.excerpt, 500),
      html: html || `<p>${markdown.replace(/[<>&]/g, '')}</p>`,
      markdown,
      tags,
      image: cleanString(body.image, 1000),
      imageAlt: cleanString(body.imageAlt, 250),
      imageAttribution: cleanString(body.imageAttribution, 250),
      authorName: cleanString(body.authorName, 120) || existing?.authorName || '',
      sponsored: body.sponsored === true || existing?.sponsored === true,
      affiliate: body.affiliate === true || existing?.affiliate === true,
      status,
      source: existing?.source || 'PostSwarm',
      publishedAt: existing?.publishedAt || now,
      updatedAt: now,
    };
    await savePost(siteSlug, slug, post);
    const url = `${target.origin}${target.basePath}/posts/${slug}`;
    return json(res, existing ? 200 : 201, { ok: true, url, slug, status });
  } catch (err) {
    console.error('publish error:', err?.message || err);
    return json(res, 502, { ok: false, error: err?.message || 'Could not save post.' });
  }
}
