// Newsletter subscription endpoint. Accepts JSON (fetch) and plain HTML form
// posts. Subscribers are stored per publication in the content repo's
// data/<site>/subscribers.json through the tenant-scoped data store.
import { tenantData, TenantError } from '../lib/tenantData.js';
import {
  resolvePublicTarget,
  readFormBody,
  wantsHtml,
  createRateLimiter,
  clientIp,
  redirectSeeOther,
} from '../lib/forms.js';

const limiter = createRateLimiter({ windowMs: 60_000, max: 6 });

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  const html = wantsHtml(req);
  let target;
  try {
    target = await resolvePublicTarget(req, req.query.site);
  } catch (err) {
    return html ? redirectSeeOther(res, '/') : json(res, 502, { ok: false, error: 'Could not resolve publication.' });
  }
  const { site, basePath, flashPath } = target;
  if (!site) return html ? redirectSeeOther(res, '/') : json(res, 404, { ok: false, error: 'Unknown site.' });

  const back = `${flashPath}?notice=subscribe_error#newsletter`;

  if (!limiter.allow(`${site.slug}:${clientIp(req)}`)) {
    return html ? redirectSeeOther(res, back) : json(res, 429, { ok: false, error: 'Too many requests. Try again in a minute.' });
  }

  let body;
  try {
    body = await readFormBody(req);
  } catch (err) {
    return html ? redirectSeeOther(res, back) : json(res, 400, { ok: false, error: err?.message || 'Invalid request body.' });
  }

  // Honeypot: real readers never fill the hidden "company" field. Pretend
  // success so bots do not learn the trap.
  if (String(body.company || '').trim()) {
    return html
      ? redirectSeeOther(res, `${flashPath}?notice=subscribed#newsletter`)
      : json(res, 201, { ok: true, site: site.slug, duplicate: false });
  }

  try {
    const result = await tenantData.addSubscriber(site.slug, body.email);
    if (html) return redirectSeeOther(res, `${flashPath}?notice=subscribed#newsletter`);
    return json(res, result.duplicate ? 200 : 201, { ok: true, site: result.site, duplicate: result.duplicate });
  } catch (err) {
    if (err instanceof TenantError) {
      return html
        ? redirectSeeOther(res, `${flashPath}?notice=subscribe_error#newsletter`)
        : json(res, err.status, { ok: false, code: err.code, error: err.message });
    }
    console.error('subscribe error:', err?.message || err);
    return html ? redirectSeeOther(res, back) : json(res, 502, { ok: false, error: 'Could not save subscription.' });
  }
}
