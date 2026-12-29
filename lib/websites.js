// First-class website records for the publication network. Every site in
// lib/sites.js becomes a tenant-scoped record with a stable websiteId and
// workspaceId; posts, domains, subscribers and analytics are keyed by it.
import { SITES, SITE_BY_SLUG } from './sites.js';

export const DEFAULT_WORKSPACE_ID = process.env.DEFAULT_WORKSPACE_ID || 'workspace_owner';

export const WEBSITES = SITES.map((site) => ({
  ...site,
  id: `site_${site.slug}`,
  workspaceId: DEFAULT_WORKSPACE_ID,
  status: 'active',
  publicationStatus: 'active',
  categories: Array.isArray(site.topics) ? [...site.topics] : [],
  authorIdentity: site.desk || site.name,
  seo: {
    titleTemplate: `%s — ${site.name}`,
    description: site.description,
    indexable: true,
  },
  monetization: {
    enabled: false,
    adsenseClient: '',
    affiliateDisclosure: true,
  },
  newsletter: {
    enabled: true,
    provider: 'unconfigured',
    description: site.newsletter || '',
  },
  createdAt: '2026-12-28T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
}));

export const WEBSITE_BY_SLUG = Object.fromEntries(WEBSITES.map((w) => [w.slug, w]));
export const WEBSITE_BY_ID = Object.fromEntries(WEBSITES.map((w) => [w.id, w]));

export function getWebsiteBySlug(slug) {
  return WEBSITE_BY_SLUG[String(slug || '').toLowerCase()] || null;
}

export function getWebsiteById(id) {
  return WEBSITE_BY_ID[String(id || '')] || null;
}

export function listWebsitesForWorkspace(workspaceId) {
  return WEBSITES.filter((w) => w.workspaceId === workspaceId);
}

// Guard used by every storage path: only registered site slugs are writable.
export function assertRegisteredSite(slug) {
  const site = getWebsiteBySlug(slug);
  if (!site) throw new Error(`Unknown website: ${String(slug).slice(0, 40)}`);
  return site;
}

export { SITE_BY_SLUG };
