// Reader contact / partnership inquiry endpoint. Accepts JSON (fetch) and
// plain HTML form posts; messages are stored per publication in the content
// repo's data/<site>/inquiries.json so the desk has a durable inbox.
import { tenantData, TenantError } from '../lib/tenantData.js';
import {
  resolvePublicTarget,
  readFormBody,
  wantsHtml,
  createRateLimiter,
  clientIp,
  redirectSeeOther,
} from '../lib/forms.js';

const limiter = createRateLimiter({ windowMs: 60_000, max: 4 });

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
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
  const { site, flashPath } = target;
  if (!site) return html ? redirectSeeOther(res, '/') : json(res, 404, { ok: false, error: 'Unknown site.' });

  const back = `${flashPath}/contact?notice=contact_error#contact-form`;

  if (!limiter.allow(`${site.slug}:${clientIp(req)}`)) {
    return html ? redirectSeeOther(res, back) : json(res, 429, { ok: false, error: 'Too many requests. Try again in a minute.' });
  }

  let body;
  try {
    body = await readFormBody(req);
  } catch (err) {
    return html ? redirectSeeOther(res, back) : json(res, 400, { ok: false, error: err?.message || 'Invalid request body.' });
  }

  if (String(body.company || '').trim()) {
    return html
      ? redirectSeeOther(res, `${flashPath}/contact?notice=contact_sent#contact-form`)
      : json(res, 201, { ok: true, site: site.slug });
  }

  try {
    const record = await tenantData.addInquiry(site.slug, {
      name: clean(body.name, 120),
      email: clean(body.email, 254),
      topic: clean(body.topic, 80) || 'General',
      message: clean(body.message, 4000),
    });
    if (html) return redirectSeeOther(res, `${flashPath}/contact?notice=contact_sent#contact-form`);
    return json(res, 201, { ok: true, site: site.slug, id: record.id });
  } catch (err) {
    if (err instanceof TenantError) {
      return html
        ? redirectSeeOther(res, `${flashPath}/contact?notice=contact_error#contact-form`)
        : json(res, err.status, { ok: false, code: err.code, error: err.message });
    }
    console.error('contact error:', err?.message || err);
    return html ? redirectSeeOther(res, back) : json(res, 502, { ok: false, error: 'Could not save message.' });
  }
}
