// Request → tenant resolution. Shared platform hostnames use path-based
// routing ( /<site> ), while custom domains resolve strictly through verified,
// active records in the domain registry. The Host header is the only source
// of the requested hostname (never a query/body field), so a shared-host query
// parameter cannot impersonate a custom domain and vice versa.
import { normalizeHostname, isSharedHost, sharedHost } from './domains.js';
import { loadRoutingRegistry } from './domainStore.js';
import { routingSnapshot } from './domainService.js';

export function requestHost(req) {
  const raw = String(req?.headers?.host || '').trim();
  const noPort = raw.replace(/:\d+$/, '');
  return normalizeHostname(noPort);
}

export function requestProto(req) {
  return String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
}

export async function resolveTenant(req, opts = {}) {
  const host = requestHost(req) || sharedHost();
  const proto = requestProto(req);
  const shared = isSharedHost(host);

  if (shared) {
    return {
      mode: 'shared',
      host,
      origin: `${proto}://${host}`,
      basePath: '',
      siteSlug: '',
      redirect: null,
    };
  }

  let registry = opts.registry;
  if (!registry) {
    try {
      registry = await loadRoutingRegistry();
    } catch {
      registry = { domains: [] };
    }
  }
  const snap = routingSnapshot(registry);
  const hit = snap.resolveHost(host);
  if (!hit) {
    return { mode: 'unknown', host, origin: `${proto}://${host}`, basePath: '', siteSlug: '', redirect: null };
  }
  return {
    mode: 'custom',
    host,
    origin: hit.origin,
    basePath: '',
    siteSlug: hit.site.slug,
    site: hit.site,
    redirect: hit.redirect,
    primaryDomain: hit.isPrimary,
  };
}
