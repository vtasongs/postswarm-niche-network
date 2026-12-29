import { SITES, SITE_BY_SLUG } from '../lib/sites.js';
import { listPosts, getPost } from '../lib/store.js';
import { renderNetworkIndex, renderSiteHome, renderPost, renderStaticPage, renderNotFound } from '../lib/render.js';

function sendHtml(res, status, html, headOnly) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (headOnly) {
    res.end();
    return;
  }
  res.end(html);
}

export default async function handler(req, res) {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }
  const siteSlug = String(req.query.site || '').toLowerCase();
  const postSlug = String(req.query.slug || '').toLowerCase();

  try {
    if (!siteSlug) {
      return sendHtml(res, 200, renderNetworkIndex(SITES), isHead);
    }
    const site = SITE_BY_SLUG[siteSlug];
    if (!site) return sendHtml(res, 404, renderNotFound('Unknown site.'), isHead);

    const pageKey = String(req.query.page || '').toLowerCase();
    if (pageKey) {
      const pageHtml = renderStaticPage(site, pageKey);
      if (!pageHtml) return sendHtml(res, 404, renderNotFound('That page does not exist.'), isHead);
      return sendHtml(res, 200, pageHtml, isHead);
    }

    if (postSlug) {
      const post = await getPost(siteSlug, postSlug);
      if (!post) return sendHtml(res, 404, renderNotFound('That article does not exist.'), isHead);
      let related = [];
      try {
        const all = await listPosts(siteSlug);
        related = all.filter((p) => p.slug !== postSlug && p.status !== 'draft').slice(0, 3);
      } catch {
        // related posts are optional
      }
      return sendHtml(res, 200, renderPost(site, post, related), isHead);
    }

    const posts = await listPosts(siteSlug);
    return sendHtml(res, 200, renderSiteHome(site, posts), isHead);
  } catch (err) {
    console.error('page handler error:', err?.message || err);
    return sendHtml(res, 500, renderNotFound('Something went wrong loading this page.'), isHead);
  }
}
