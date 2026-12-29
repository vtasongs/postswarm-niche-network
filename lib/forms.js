// Shared plumbing for the public reader-facing forms (newsletter subscribe,
// contact / partnership inquiries). Forms live on either the shared host
// (/<site>/...) or a verified custom domain (Host header), so the target site
// is resolved with the same tenant rules as page routing and never trusted
// from a body field.
import { getWebsiteBySlug } from './websites.js';
import { resolveTenant, requestProto } from './tenant.js';

const MAX_BODY_BYTES = 64 * 1024;

export function publicOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'postswarm-niche-network.vercel.app')
    .split(',')[0]
    .trim();
  return `${requestProto(req)}://${host}`;
}

export async function resolvePublicTarget(req, querySite) {
  const tenant = await resolveTenant(req);
  if (tenant.mode === 'custom') {
    return {
      site: getWebsiteBySlug(tenant.siteSlug),
      origin: tenant.origin,
      basePath: '',
      flashPath: '/',
    };
  }
  if (tenant.mode === 'unknown') return { site: null, origin: '', basePath: '', flashPath: '' };
  const slug = String(querySite || '').toLowerCase();
  const site = getWebsiteBySlug(slug);
  return {
    site,
    origin: publicOrigin(req),
    basePath: site ? `/${site.slug}` : '',
    flashPath: site ? `/${site.slug}/` : '',
  };
}

export function wantsHtml(req) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/x-www-form-urlencoded')) return true;
  const accept = String(req.headers.accept || '').toLowerCase();
  return accept.includes('text/html');
}

export async function readFormBody(req) {
  let raw = req.body;
  if (raw === undefined || raw === null) {
    raw = await new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(new Error('Request body too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (raw && typeof raw === 'object') return raw;

  const text = String(raw || '').trim();
  if (!text) return {};
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  const params = new URLSearchParams(text);
  const out = {};
  for (const [key, value] of params.entries()) {
    if (!(key in out)) out[key] = value.slice(0, 4000);
  }
  return out;
}

// Small per-instance throttle for unauthenticated writes. Serverless instances
// are ephemeral, so this is a speed bump against form spam, not a hard quota;
// the honeypot field and length caps in the handlers are the second layer.
export function createRateLimiter({ windowMs = 60_000, max = 6 } = {}) {
  const hits = new Map();
  return {
    allow(key) {
      const now = Date.now();
      if (hits.size > 5000) {
        for (const [k, entry] of hits) {
          if (entry.resetAt <= now) hits.delete(k);
        }
      }
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (entry.count >= max) return false;
      entry.count += 1;
      return true;
    },
  };
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.socket?.remoteAddress || 'unknown');
}

export function redirectSeeOther(res, location) {
  res.statusCode = 303;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}
