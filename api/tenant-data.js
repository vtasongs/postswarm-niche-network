// Admin API for tenant-scoped publication data (subscribers, inquiries,
// products, analytics, settings). Requires the network admin token; every
// operation is still scoped to one registered publication and workspace.
import crypto from 'node:crypto';
import { tenantData, TenantError, COLLECTIONS } from '../lib/tenantData.js';
import { WEBSITES } from '../lib/websites.js';
import { readFormBody } from '../lib/forms.js';

const ALLOWED_ORIGINS = new Set(
  (process.env.ADMIN_ALLOWED_ORIGINS || 'https://postswarm.vercel.app,http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
const READ_COLLECTIONS = new Set(COLLECTIONS);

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

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function configuredTokens() {
  return [process.env.NICHE_ADMIN_TOKEN, process.env.DOMAIN_ADMIN_TOKEN]
    .map((t) => String(t || '').trim())
    .filter(Boolean);
}

function isAuthorized(req, tokens) {
  if (!tokens.length) return false;
  const auth = String(req.headers.authorization || '');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const supplied = bearer || String(req.headers['x-api-key'] || '').trim();
  return tokens.some((token) => safeEqual(supplied, token));
}

function cleanWorkspace(value) {
  const ws = String(value || '').trim();
  return ws || undefined;
}

export function createTenantDataHandler({
  store = tenantData,
  tokens = configuredTokens(),
  sites = WEBSITES,
} = {}) {
  return async function handler(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (!isAuthorized(req, tokens)) {
      return json(res, 401, { ok: false, error: 'Unauthorized. Provide the network admin token.' });
    }

    const siteSlug = String(req.query.site || '').trim().toLowerCase();
    const collection = String(req.query.collection || '').trim().toLowerCase();
    const workspaceId = cleanWorkspace(req.query.workspaceId);

    if (req.method === 'GET') {
      try {
        if (!siteSlug) {
          if (collection) return json(res, 400, { ok: false, error: 'site is required.' });
          const summaries = [];
          for (const site of sites) {
            summaries.push({
              site: site.slug,
              workspaceId: site.workspaceId,
              status: site.status,
              subscribers: (await store.listSubscribers(site.slug, { workspaceId })).length,
              inquiries: (await store.listInquiries(site.slug, { workspaceId })).length,
              products: (await store.listProducts(site.slug, { workspaceId })).length,
            });
          }
          return json(res, 200, { ok: true, sites: summaries });
        }
        if (!collection) {
          return json(res, 200, {
            ok: true,
            site: siteSlug,
            counts: {
              subscribers: (await store.listSubscribers(siteSlug, { workspaceId })).length,
              inquiries: (await store.listInquiries(siteSlug, { workspaceId })).length,
              products: (await store.listProducts(siteSlug, { workspaceId })).length,
            },
          });
        }
        if (!READ_COLLECTIONS.has(collection)) {
          return json(res, 400, { ok: false, error: 'Unknown collection.' });
        }
        let data;
        if (collection === 'subscribers') data = await store.listSubscribers(siteSlug, { workspaceId });
        else if (collection === 'inquiries') data = await store.listInquiries(siteSlug, { workspaceId });
        else if (collection === 'products') data = await store.listProducts(siteSlug, { workspaceId });
        else if (collection === 'analytics') data = await store.getAnalytics(siteSlug, { workspaceId });
        else data = await store.getSettings(siteSlug, { workspaceId });
        return json(res, 200, { ok: true, site: siteSlug, collection, data });
      } catch (err) {
        if (err instanceof TenantError) {
          return json(res, err.status, { ok: false, code: err.code, error: err.message });
        }
        console.error('tenant-data read error:', err?.message || err);
        return json(res, 502, { ok: false, error: 'Could not load publication data.' });
      }
    }

    if (req.method === 'POST') {
      if (!siteSlug) return json(res, 400, { ok: false, error: 'site is required.' });
      if (collection !== 'products' && collection !== 'settings') {
        return json(res, 400, { ok: false, error: 'Only products and settings can be written.' });
      }
      let body;
      try {
        body = await readFormBody(req);
      } catch (err) {
        return json(res, 400, { ok: false, error: err?.message || 'Invalid request body.' });
      }
      try {
        if (collection === 'products') {
          const record = await store.upsertProduct(siteSlug, body, { workspaceId });
          return json(res, 200, { ok: true, site: siteSlug, collection, data: record });
        }
        const next = await store.saveSettings(siteSlug, body, { workspaceId });
        return json(res, 200, { ok: true, site: siteSlug, collection, data: next });
      } catch (err) {
        if (err instanceof TenantError) {
          return json(res, err.status, { ok: false, code: err.code, error: err.message });
        }
        console.error('tenant-data write error:', err?.message || err);
        return json(res, 502, { ok: false, error: 'Could not save publication data.' });
      }
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return json(res, 405, { ok: false, error: 'Method not allowed.' });
  };
}

export default createTenantDataHandler();
