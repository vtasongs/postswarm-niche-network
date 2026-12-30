// Tenant-scoped data records (subscribers, products, analytics, settings).
// Every read/write is keyed by a registered website slug AND its workspace, so
// one publication can never read or mutate another publication's records.
// Storage layout: data/<site>/<collection>.json inside the content repo.
import { readDataFile, writeDataFile } from './store.js';
import { getWebsiteBySlug } from './websites.js';

export const COLLECTIONS = ['subscribers', 'products', 'analytics', 'settings', 'campaigns', 'inquiries'];

export class TenantError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function resolveTenantSite(siteSlug, workspaceId) {
  const site = getWebsiteBySlug(siteSlug);
  if (!site) throw new TenantError(404, 'unknown_site', 'Unknown publication.');
  if (workspaceId && site.workspaceId !== workspaceId) {
    throw new TenantError(403, 'workspace_mismatch', 'This publication does not belong to your workspace.');
  }
  return site;
}

function assertCollection(collection) {
  if (!COLLECTIONS.includes(collection)) {
    throw new TenantError(400, 'unknown_collection', 'Unknown data collection.');
  }
}

export function collectionPath(siteSlug, collection) {
  const site = getWebsiteBySlug(siteSlug);
  if (!site) throw new TenantError(404, 'unknown_site', 'Unknown publication.');
  assertCollection(collection);
  return `data/${site.slug}/${collection}.json`;
}

function defaultShape(collection) {
  if (collection === 'subscribers' || collection === 'products' || collection === 'campaigns' || collection === 'inquiries') {
    return { items: [] };
  }
  if (collection === 'analytics') return { totals: { pageviews: 0, uniques: 0 }, daily: [] };
  return {};
}

export function createTenantDataStore(io = { read: readDataFile, write: writeDataFile }) {
  return {
    async load(siteSlug, collection, { workspaceId } = {}) {
      const site = resolveTenantSite(siteSlug, workspaceId);
      const path = collectionPath(site.slug, collection);
      const data = await io.read(path);
      if (!data || typeof data !== 'object') return { ...defaultShape(collection) };
      return data;
    },

    async save(siteSlug, collection, data, { workspaceId, message } = {}) {
      const site = resolveTenantSite(siteSlug, workspaceId);
      const path = collectionPath(site.slug, collection);
      return io.write(path, data, message || `data: ${site.slug}/${collection}`);
    },

    async listSubscribers(siteSlug, opts = {}) {
      const data = await this.load(siteSlug, 'subscribers', opts);
      return Array.isArray(data.items) ? data.items : [];
    },

    async addSubscriber(siteSlug, email, opts = {}) {
      const { workspaceId } = opts;
      const site = resolveTenantSite(siteSlug, workspaceId);
      const clean = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) || clean.length > 254) {
        throw new TenantError(400, 'invalid_email', 'Enter a valid email address.');
      }
      const data = await this.load(siteSlug, 'subscribers', { workspaceId });
      const items = Array.isArray(data.items) ? data.items : [];
      // Subscribers are scoped to one publication; the same address may
      // subscribe separately to another publication in the network.
      if (items.some((s) => s.email === clean)) {
        return { site: site.slug, email: clean, duplicate: true };
      }
      items.push({ email: clean, site: site.slug, workspaceId: site.workspaceId, createdAt: new Date().toISOString() });
      await this.save(siteSlug, 'subscribers', { items }, { workspaceId, message: `subscribers: add to ${site.slug}` });
      return { site: site.slug, email: clean, duplicate: false };
    },

    async listProducts(siteSlug, opts = {}) {
      const data = await this.load(siteSlug, 'products', opts);
      return Array.isArray(data.items) ? data.items : [];
    },

    async upsertProduct(siteSlug, product, opts = {}) {
      const { workspaceId } = opts;
      const site = resolveTenantSite(siteSlug, workspaceId);
      const id = String(product?.id || '').trim().toLowerCase();
      const name = String(product?.name || '').trim();
      if (!/^[a-z0-9-]{1,60}$/.test(id)) throw new TenantError(400, 'invalid_product', 'Product id must be a slug.');
      if (!name) throw new TenantError(400, 'invalid_product', 'Product name is required.');
      const rawUrl = typeof product.url === 'string' ? product.url.trim().slice(0, 500) : '';
      if (rawUrl && !/^https?:\/\/[^\s]+$/i.test(rawUrl)) {
        throw new TenantError(400, 'invalid_product', 'Product URL must be an http(s) address.');
      }
      const priceRaw = product.priceUsd;
      const parsedPrice = priceRaw === undefined || priceRaw === null || priceRaw === '' ? 0 : Number(priceRaw);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        throw new TenantError(400, 'invalid_product', 'Price must be a non-negative number.');
      }
      const data = await this.load(siteSlug, 'products', { workspaceId });
      const items = Array.isArray(data.items) ? data.items : [];
      const record = {
        id,
        name: name.slice(0, 140),
        priceUsd: parsedPrice,
        url: rawUrl,
        site: site.slug,
        workspaceId: site.workspaceId,
        updatedAt: new Date().toISOString(),
      };
      const idx = items.findIndex((p) => p.id === id);
      if (idx >= 0) items[idx] = record;
      else items.push(record);
      await this.save(siteSlug, 'products', { items }, { workspaceId, message: `products: upsert ${id} for ${site.slug}` });
      return record;
    },

    async listInquiries(siteSlug, opts = {}) {
      const data = await this.load(siteSlug, 'inquiries', opts);
      return Array.isArray(data.items) ? data.items : [];
    },

    async addInquiry(siteSlug, inquiry, opts = {}) {
      const { workspaceId } = opts;
      const site = resolveTenantSite(siteSlug, workspaceId);
      const name = String(inquiry?.name || '').trim().slice(0, 120);
      const email = String(inquiry?.email || '').trim().toLowerCase();
      const topic = String(inquiry?.topic || 'General').trim().slice(0, 80);
      const message = String(inquiry?.message || '').trim().slice(0, 4000);
      if (name.length < 2) throw new TenantError(400, 'invalid_name', 'Enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        throw new TenantError(400, 'invalid_email', 'Enter a valid email address.');
      }
      if (message.length < 10) throw new TenantError(400, 'invalid_message', 'Tell us a little more (at least 10 characters).');
      const data = await this.load(siteSlug, 'inquiries', { workspaceId });
      const items = Array.isArray(data.items) ? data.items : [];
      const record = {
        id: `inq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        name,
        email,
        topic,
        message,
        site: site.slug,
        workspaceId: site.workspaceId,
        createdAt: new Date().toISOString(),
      };
      items.push(record);
      await this.save(siteSlug, 'inquiries', { items }, { workspaceId, message: `inquiries: new message for ${site.slug}` });
      return record;
    },

    async getAnalytics(siteSlug, opts = {}) {
      const data = await this.load(siteSlug, 'analytics', opts);
      return {
        totals: data.totals && typeof data.totals === 'object' ? data.totals : { pageviews: 0, uniques: 0 },
        daily: Array.isArray(data.daily) ? data.daily : [],
      };
    },

    async getSettings(siteSlug, opts = {}) {
      return this.load(siteSlug, 'settings', opts);
    },

    async saveSettings(siteSlug, settings, opts = {}) {
      const site = resolveTenantSite(siteSlug, opts.workspaceId);
      const current = await this.load(siteSlug, 'settings', opts);
      const next = { ...current, ...settings, site: site.slug, workspaceId: site.workspaceId, updatedAt: new Date().toISOString() };
      await this.save(siteSlug, 'settings', next, opts);
      return next;
    },
  };
}

export const tenantData = createTenantDataStore();
