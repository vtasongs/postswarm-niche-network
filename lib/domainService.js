// Domain lifecycle service. All I/O (registry persistence, DNS TXT lookup,
// hosting provider) is injected so the lifecycle is fully testable without
// network access and without weakening production checks.
import {
  activeDomainsForSite,
  canonicalRedirect,
  challengeExpired,
  challengeHost,
  challengeValue,
  findDomainConflict,
  isValidCustomDomain,
  newVerificationChallenge,
  normalizeHostname,
  primaryDomainForSite,
  resolveActiveDomain,
  txtAnswersMatchChallenge,
} from './domains.js';
import { WEBSITE_BY_SLUG } from './websites.js';

export class DomainError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function nowIso(now) {
  return new Date(now).toISOString();
}

function ensureRegistry(registry) {
  const r = registry && typeof registry === 'object' ? registry : {};
  if (!Array.isArray(r.domains)) r.domains = [];
  return r;
}

function findRecord(registry, domain) {
  return registry.domains.find((d) => d.domain === domain) || null;
}

function publicRecord(record) {
  if (!record) return null;
  return {
    domain: record.domain,
    siteSlug: record.siteSlug,
    workspaceId: record.workspaceId,
    status: record.status,
    isPrimary: record.isPrimary === true,
    dnsStatus: record.dnsStatus || 'pending',
    sslStatus: record.sslStatus || 'pending',
    providerStatus: record.providerStatus || 'not_configured',
    providerError: record.providerError || null,
    verificationTxtHost: record.verificationTxtHost || challengeHost(record.domain),
    verificationTxtValue: record.verificationToken ? challengeValue(record.verificationToken) : '',
    verificationExpiresAt: record.verificationExpiresAt || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    verifiedAt: record.verifiedAt || null,
    lastCheckedAt: record.lastCheckedAt || null,
  };
}

export async function listDomains(deps, filter = {}) {
  const registry = ensureRegistry(await deps.loadRegistry());
  let list = registry.domains;
  if (filter.siteSlug) list = list.filter((d) => d.siteSlug === filter.siteSlug);
  if (filter.workspaceId) list = list.filter((d) => d.workspaceId === filter.workspaceId);
  return list.map(publicRecord);
}

export async function addDomain(deps, { domain, siteSlug, workspaceId, now = Date.now() }) {
  const v = isValidCustomDomain(domain);
  if (!v.ok) throw new DomainError(400, 'invalid_domain', v.reason);
  const site = WEBSITE_BY_SLUG[String(siteSlug || '').toLowerCase()];
  if (!site) throw new DomainError(404, 'unknown_site', 'Unknown publication.');
  if (workspaceId && site.workspaceId !== workspaceId) {
    throw new DomainError(403, 'workspace_mismatch', 'This publication does not belong to your workspace.');
  }
  const registry = ensureRegistry(await deps.loadRegistry());
  const conflict = findDomainConflict(registry, v.normalized, site.slug);
  if (conflict) throw new DomainError(409, conflict.code, conflict.message);

  const challenge = newVerificationChallenge(v.normalized, now);
  const stamp = nowIso(now);
  const existingIndex = registry.domains.findIndex((d) => d.domain === v.normalized);
  const record = {
    domain: v.normalized,
    siteSlug: site.slug,
    websiteId: site.id,
    workspaceId: site.workspaceId,
    status: 'pending_verification',
    isPrimary: false,
    ...challenge,
    dnsStatus: 'pending',
    sslStatus: 'pending',
    providerStatus: 'not_configured',
    providerError: null,
    createdAt: stamp,
    updatedAt: stamp,
    verifiedAt: null,
    lastCheckedAt: null,
  };
  if (existingIndex >= 0 && registry.domains[existingIndex].status === 'disconnected') {
    registry.domains[existingIndex] = record;
  } else {
    registry.domains.push(record);
  }
  registry.updatedAt = stamp;
  await deps.saveRegistry(registry, `domains: request ${v.normalized} for ${site.slug}`);
  return publicRecord(record);
}

export async function verifyDomain(deps, { domain, now = Date.now() }) {
  const normalized = normalizeHostname(domain);
  const registry = ensureRegistry(await deps.loadRegistry());
  const record = findRecord(registry, normalized);
  if (!record) throw new DomainError(404, 'unknown_domain', 'No domain request exists for this hostname.');
  if (record.status === 'disconnected') throw new DomainError(409, 'domain_disconnected', 'This domain was disconnected.');
  if (record.status === 'active') return publicRecord(record);

  const stamp = nowIso(now);
  record.lastCheckedAt = stamp;

  if (challengeExpired(record, now)) {
    Object.assign(record, newVerificationChallenge(record.domain, now));
    record.status = 'pending_verification';
    record.updatedAt = stamp;
    await deps.saveRegistry(registry, `domains: rotate challenge ${record.domain}`);
    return { ...publicRecord(record), challengeRotated: true };
  }

  let txt = [];
  try {
    txt = await deps.resolveTxt(challengeHost(record.domain));
  } catch (err) {
    record.updatedAt = stamp;
    record.dnsStatus = 'lookup_failed';
    await deps.saveRegistry(registry, `domains: verify ${record.domain}`);
    throw new DomainError(502, 'dns_lookup_failed', err?.message || 'DNS lookup failed.');
  }

  if (!txtAnswersMatchChallenge(txt, record.verificationToken)) {
    record.dnsStatus = 'pending';
    record.updatedAt = stamp;
    await deps.saveRegistry(registry, `domains: verify ${record.domain}`);
    return { ...publicRecord(record), matched: false };
  }

  // Ownership proven via DNS TXT. Now attach to the hosting project if configured.
  record.dnsStatus = 'verified';
  record.verifiedAt = record.verifiedAt || stamp;
  record.updatedAt = stamp;
  record.status = 'verified';

  if (!deps.provider.configured()) {
    record.providerStatus = 'not_configured';
    record.providerError = 'Hosting provider credentials are not configured on the server.';
    await deps.saveRegistry(registry, `domains: verified ${record.domain}`);
    return { ...publicRecord(record), matched: true };
  }

  try {
    const added = await deps.provider.addDomain(record.domain);
    if (!added.ok) {
      record.providerStatus = 'error';
      record.providerError = added.error || 'Hosting provider rejected the domain.';
      record.status = 'failed';
      await deps.saveRegistry(registry, `domains: provider error ${record.domain}`);
      return { ...publicRecord(record), matched: true };
    }
    record.providerStatus = 'attached';
    record.providerError = null;
    record.status = 'pending_dns';
    const cfg = await deps.provider.getDomainConfig(record.domain);
    if (cfg.ok && cfg.configuredDns && !cfg.misconfigured) {
      record.status = 'active';
      record.dnsStatus = 'configured';
      record.sslStatus = 'ready';
    } else if (cfg.ok) {
      record.dnsStatus = 'pending';
      record.status = cfg.misconfigured ? 'pending_dns' : 'provisioning_ssl';
    }
  } catch (err) {
    record.providerStatus = 'error';
    record.providerError = err?.message || 'Hosting provider request failed.';
    record.status = 'verified';
  }

  await deps.saveRegistry(registry, `domains: verify ${record.domain}`);
  return { ...publicRecord(record), matched: true };
}

export async function checkDomain(deps, { domain, now = Date.now() }) {
  const normalized = normalizeHostname(domain);
  const registry = ensureRegistry(await deps.loadRegistry());
  const record = findRecord(registry, normalized);
  if (!record) throw new DomainError(404, 'unknown_domain', 'No domain request exists for this hostname.');
  if (record.status === 'disconnected') throw new DomainError(409, 'domain_disconnected', 'This domain was disconnected.');
  const stamp = nowIso(now);
  record.lastCheckedAt = stamp;
  record.updatedAt = stamp;

  if (!deps.provider.configured()) {
    record.providerStatus = 'not_configured';
    await deps.saveRegistry(registry, `domains: check ${record.domain}`);
    return { ...publicRecord(record), providerConfigured: false };
  }

  if (record.status === 'pending_verification') {
    return verifyDomain(deps, { domain: normalized, now });
  }

  const cfg = await deps.provider.getDomainConfig(record.domain);
  if (!cfg.ok) {
    record.providerError = cfg.error || 'Could not read domain configuration.';
  } else if (cfg.configuredDns && !cfg.misconfigured) {
    record.status = 'active';
    record.dnsStatus = 'configured';
    record.sslStatus = 'ready';
    record.providerError = null;
  } else if (cfg.misconfigured) {
    record.status = 'pending_dns';
    record.dnsStatus = 'misconfigured';
    record.sslStatus = 'pending';
  } else {
    record.status = 'provisioning_ssl';
    record.dnsStatus = 'configured';
    record.sslStatus = 'pending';
  }
  await deps.saveRegistry(registry, `domains: check ${record.domain}`);
  return { ...publicRecord(record), providerConfigured: true };
}

export async function makePrimaryDomain(deps, { domain, now = Date.now() }) {
  const normalized = normalizeHostname(domain);
  const registry = ensureRegistry(await deps.loadRegistry());
  const record = findRecord(registry, normalized);
  if (!record) throw new DomainError(404, 'unknown_domain', 'No domain request exists for this hostname.');
  if (!['verified', 'pending_dns', 'provisioning_ssl', 'active'].includes(record.status)) {
    throw new DomainError(409, 'domain_not_verified', 'Verify ownership of the domain before making it primary.');
  }
  const stamp = nowIso(now);
  for (const d of registry.domains) {
    if (d.siteSlug === record.siteSlug) d.isPrimary = d.domain === normalized;
  }
  record.updatedAt = stamp;
  await deps.saveRegistry(registry, `domains: primary ${normalized}`);
  return publicRecord(record);
}

export async function disconnectDomain(deps, { domain, now = Date.now() }) {
  const normalized = normalizeHostname(domain);
  const registry = ensureRegistry(await deps.loadRegistry());
  const record = findRecord(registry, normalized);
  if (!record) throw new DomainError(404, 'unknown_domain', 'No domain request exists for this hostname.');
  const stamp = nowIso(now);
  record.previousStatus = record.status;
  record.status = 'disconnected';
  record.isPrimary = false;
  record.dnsStatus = 'disconnected';
  record.sslStatus = 'disconnected';
  record.updatedAt = stamp;
  if (deps.provider.configured() && record.providerStatus === 'attached') {
    try {
      const removed = await deps.provider.removeDomain(record.domain);
      if (!removed.ok) record.providerError = removed.error || 'Provider removal failed.';
      else record.providerStatus = 'removed';
    } catch (err) {
      record.providerError = err?.message || 'Provider removal failed.';
    }
  }
  await deps.saveRegistry(registry, `domains: disconnect ${normalized}`);
  return publicRecord(record);
}

// Snapshot used by public routing (hostname resolution + SEO helpers).
export function routingSnapshot(registry) {
  const r = ensureRegistry(registry);
  return {
    resolveHost(host) {
      const h = normalizeHostname(host);
      if (!h) return null;
      const record = resolveActiveDomain(r, h);
      if (!record) return null;
      const site = WEBSITE_BY_SLUG[record.siteSlug];
      if (!site || site.status !== 'active') return null;
      return {
        site,
        domain: record.domain,
        isPrimary: record.isPrimary === true,
        redirect: canonicalRedirect(r, h),
        origin: `https://${h}`,
        basePath: '',
      };
    },
    activeDomainsForSite(siteSlug) {
      return activeDomainsForSite(r, siteSlug);
    },
    primaryDomainForSite(siteSlug) {
      return primaryDomainForSite(r, siteSlug);
    },
  };
}
