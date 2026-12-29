import { SITES } from '../lib/sites.js';
import { getWebsiteBySlug } from '../lib/websites.js';
import { listPosts, getPost } from '../lib/store.js';
import { resolveTenant, requestProto } from '../lib/tenant.js';
import { renderNetworkIndex, renderSiteHome, renderPost, renderStaticPage, renderNotFound } from '../lib/render.js';

function sendHtml(res, status, html, headOnly, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  if (headOnly) {
    res.end();
    return;
  }
  res.end(html);
}

function sharedOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'postswarm-niche-network.vercel.app').split(',')[0].trim();
  return `${requestProto(req)}://${host}`;
}

export default async function handler(req, res) {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }
  const querySite = String(req.query.site || '').toLowerCase();
  const postSlug = String(req.query.slug || '').toLowerCase();
  const pageKey = String(req.query.page || '').toLowerCase();

  try {
    const tenant = await resolveTenant(req);

    // Unknown custom hostname: never fall back to the shared network index.
    if (tenant.mode === 'unknown') {
      return sendHtml(
        res,
        404,
        renderNotFound('This domain is not connected to a publication.'),
        isHead,
        { 'X-Robots-Tag': 'noindex' }
      );
    }

    if (tenant.mode === 'custom' && tenant.redirect) {
      const suffix = postSlug ? `/posts/${postSlug}` : pageKey ? `/${pageKey}` : '/';
      const proto = requestProto(req);
      res.statusCode = 301;
      res.setHeader('Location', `${proto}://${tenant.redirect.toHost}${suffix}`);
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }

    const isCustom = tenant.mode === 'custom';
    const siteSlug = isCustom ? tenant.siteSlug : querySite;
    const FLASH_NOTICES = new Set(['subscribed', 'subscribe_error', 'contact_sent', 'contact_error']);
    const notice = String(req.query.notice || '');
    const flash = FLASH_NOTICES.has(notice) ? notice : '';
    const ctx = isCustom
      ? { origin: tenant.origin, basePath: '', flash }
      : { origin: sharedOrigin(req), basePath: `/${siteSlug}`, flash };

    if (!isCustom && !siteSlug) {
      return sendHtml(res, 200, renderNetworkIndex(SITES), isHead);
    }

    const site = getWebsiteBySlug(siteSlug);
    if (!site || site.status !== 'active') {
      return sendHtml(res, 404, renderNotFound('Unknown site.'), isHead);
    }

    const notFoundCtx = { ...ctx, siteName: site.name };

    if (pageKey) {
      const pageHtml = renderStaticPage(site, pageKey, ctx);
      if (!pageHtml) return sendHtml(res, 404, renderNotFound('That page does not exist.', notFoundCtx), isHead);
      return sendHtml(res, 200, pageHtml, isHead);
    }

    if (postSlug) {
      const post = await getPost(siteSlug, postSlug);
      if (!post || post.status === 'draft') {
        return sendHtml(res, 404, renderNotFound('That article does not exist.', notFoundCtx), isHead);
      }
      let related = [];
      try {
        const all = await listPosts(siteSlug);
        related = all.filter((p) => p.slug !== postSlug && p.status !== 'draft').slice(0, 3);
      } catch {
        // related posts are optional
      }
      return sendHtml(res, 200, renderPost(site, post, related, ctx), isHead);
    }

    const posts = await listPosts(siteSlug);
    return sendHtml(res, 200, renderSiteHome(site, posts, ctx), isHead);
  } catch (err) {
    console.error('page handler error:', err?.message || err);
    return sendHtml(res, 500, renderNotFound('Something went wrong loading this page.'), isHead);
  }
}
