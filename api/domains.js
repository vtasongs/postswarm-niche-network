import crypto from 'node:crypto';
import { WEBSITE_BY_SLUG } from '../lib/websites.js';
import { isValidCustomDomain } from '../lib/domains.js';
import { resolveTxtRecords } from '../lib/dns.js';
import { createVercelProvider } from '../lib/vercelDomains.js';
import { loadDomainRegistry, saveDomainRegistry } from '../lib/domainStore.js';
import {
  DomainError,
  addDomain,
  checkDomain,
  disconnectDomain,
  listDomains,
  makePrimaryDomain,
  verifyDomain,
} from '../lib/domainService.js';

const ALLOWED_ORIGINS = new Set(
  (process.env.ADMIN_ALLOWED_ORIGINS || 'https://postswarm.vercel.app,http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

function applyCors(req, res) {
  const origin = String(req.headers.origin || '');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-api-key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
}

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
    return req.body;
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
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

function authorized(req) {
  const expected = process.env.DOMAIN_ADMIN_TOKEN || process.env.SITE_PUBLISH_TOKEN || '';
  if (!expected) return false;
  const auth = String(req.headers.authorization || '');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const token = bearer || String(req.headers['x-api-key'] || '').trim();
  return safeEqual(token, expected);
}

function defaultDeps() {
  return {
    loadRegistry: loadDomainRegistry,
    saveRegistry: saveDomainRegistry,
    resolveTxt: resolveTxtRecords,
    provider: createVercelProvider(),
  };
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!authorized(req)) {
    return json(res, 401, { ok: false, error: 'Unauthorized. Provide the site admin token.' });
  }
  const deps = defaultDeps();

  if (req.method === 'GET') {
    try {
      const siteSlug = String(req.query.site || '').toLowerCase();
      const workspaceId = String(req.query.workspaceId || '') || undefined;
      const domains = await listDomains(deps, { siteSlug: siteSlug || undefined, workspaceId });
      return json(res, 200, {
        ok: true,
        sites: Object.values(WEBSITE_BY_SLUG).map((s) => ({ slug: s.slug, name: s.name, id: s.id, workspaceId: s.workspaceId })),
        domains,
        providerConfigured: deps.provider.configured(),
      });
    } catch (err) {
      return json(res, 502, { ok: false, error: err?.message || 'Could not load domains.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return json(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    return json(res, 400, { ok: false, error: err?.message || 'Invalid body.' });
  }
  if (!body || typeof body !== 'object') return json(res, 400, { ok: false, error: 'Body must be an object.' });

  const action = String(body.action || '').toLowerCase();
  const domain = body.domain;
  try {
    switch (action) {
      case 'validate': {
        const v = isValidCustomDomain(domain);
        return json(res, v.ok ? 200 : 400, { ok: v.ok, normalized: v.normalized, reason: v.reason });
      }
      case 'add': {
        const record = await addDomain(deps, {
          domain,
          siteSlug: body.siteSlug,
          workspaceId: body.workspaceId ? String(body.workspaceId) : undefined,
        });
        return json(res, 201, { ok: true, domain: record });
      }
      case 'verify': {
        const result = await verifyDomain(deps, { domain });
        return json(res, 200, { ok: true, domain: result });
      }
      case 'check': {
        const result = await checkDomain(deps, { domain });
        return json(res, 200, { ok: true, domain: result });
      }
      case 'make_primary': {
        const result = await makePrimaryDomain(deps, { domain });
        return json(res, 200, { ok: true, domain: result });
      }
      case 'disconnect': {
        const result = await disconnectDomain(deps, { domain });
        return json(res, 200, { ok: true, domain: result });
      }
      default:
        return json(res, 400, { ok: false, error: 'Unknown action.' });
    }
  } catch (err) {
    if (err instanceof DomainError) {
      return json(res, err.status, { ok: false, code: err.code, error: err.message });
    }
    console.error('domains handler error:', err?.message || err);
    return json(res, 502, { ok: false, error: err?.message || 'Domain operation failed.' });
  }
}
