// Domain validation, ownership-challenge and hostname-resolution primitives.
// Pure functions only — no network or storage — so every rule is unit-testable.
import crypto from 'node:crypto';
import { domainToASCII } from 'node:url';

export const DOMAIN_STATUSES = [
  'pending_verification',
  'verified',
  'pending_dns',
  'provisioning_ssl',
  'active',
  'failed',
  'disconnected',
];

export const CHALLENGE_PREFIX = '_postswarm-verify';
export const CHALLENGE_TTL_MS = 72 * 60 * 60 * 1000;

export function sharedHost() {
  return (process.env.PUBLIC_HOST || 'postswarm-niche-network.vercel.app').toLowerCase();
}

export function isSharedHost(host) {
  const h = normalizeHostname(host);
  if (!h) return false;
  const shared = sharedHost();
  if (h === shared) return true;
  // Vercel preview/deployment hostnames for this project share the suffix.
  return h.endsWith('.vercel.app');
}

function hasControlChars(raw) {
  return /[\u0000-\u0020\u007f]/.test(raw);
}

/**
 * Normalizes a hostname: trims, lowercases, strips a trailing dot, converts
 * IDN Unicode labels to punycode. Returns '' for anything that is not a bare
 * hostname (schemes, paths, ports, wildcards, credentials).
 */
export function normalizeHostname(input) {
  if (typeof input !== 'string') return '';
  let raw = input.trim();
  if (!raw || raw.length > 260) return '';
  if (hasControlChars(raw)) return '';
  if (raw.endsWith('.')) raw = raw.slice(0, -1);
  if (!raw) return '';
  if (/[/\\:@?#*,\s]/.test(raw)) return '';
  const ascii = domainToASCII(raw.toLowerCase());
  if (!ascii || ascii.length > 253) return '';
  return ascii;
}

const BLOCKED_SUFFIXES = [
  'localhost',
  'local',
  'internal',
  'localdomain',
  'arpa',
  'invalid',
  'test',
  'example',
  'vercel.app',
];

export function isValidCustomDomain(input) {
  const host = normalizeHostname(input);
  if (!host) return { ok: false, normalized: '', reason: 'Enter a bare domain name, e.g. ledgerwise.com.' };
  if (host.length > 253) return { ok: false, normalized: host, reason: 'Domain name is too long.' };
  if (!host.includes('.')) return { ok: false, normalized: host, reason: 'Domain must include a TLD.' };
  if (host.startsWith('www.www.') || host.includes('..')) return { ok: false, normalized: host, reason: 'Malformed domain name.' };
  const labels = host.split('.');
  for (const label of labels) {
    if (!label || label.length > 63) return { ok: false, normalized: host, reason: 'Invalid domain label.' };
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) {
      return { ok: false, normalized: host, reason: 'Invalid characters in domain label.' };
    }
  }
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) {
    return { ok: false, normalized: host, reason: 'Invalid top-level domain.' };
  }
  if (host === sharedHost()) {
    return { ok: false, normalized: host, reason: 'The shared platform hostname cannot be connected as a custom domain.' };
  }
  for (const suffix of BLOCKED_SUFFIXES) {
    if (host === suffix || host.endsWith(`.${suffix}`)) {
      return { ok: false, normalized: host, reason: `The .${suffix} namespace cannot be used as a custom domain.` };
    }
  }
  // Bare IPv4 is not a domain.
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    return { ok: false, normalized: host, reason: 'IP addresses cannot be connected as custom domains.' };
  }
  return { ok: true, normalized: host, reason: '' };
}

export function challengeHost(domain) {
  return `${CHALLENGE_PREFIX}.${domain}`;
}

export function challengeValue(token) {
  return `postswarm-verify=${token}`;
}

export function newVerificationChallenge(domain, now = Date.now()) {
  const token = crypto.randomBytes(24).toString('hex');
  return {
    verificationToken: token,
    verificationTxtHost: challengeHost(domain),
    verificationExpiresAt: new Date(now + CHALLENGE_TTL_MS).toISOString(),
  };
}

export function challengeExpired(record, now = Date.now()) {
  if (!record?.verificationExpiresAt) return true;
  const t = new Date(record.verificationExpiresAt).getTime();
  return !Number.isFinite(t) || t <= now;
}

function stripQuotes(value) {
  let v = String(value || '').trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) v = v.slice(1, -1);
  return v.trim();
}

/**
 * Checks whether any TXT answer at the challenge host equals the expected
 * challenge value exactly. Accepts DoH answer strings with or without quotes.
 */
export function txtAnswersMatchChallenge(records, token) {
  if (!Array.isArray(records) || !token) return false;
  const expected = challengeValue(token);
  return records.some((r) => stripQuotes(r) === expected);
}

export function activeDomainsForSite(registry, siteSlug) {
  const domains = Array.isArray(registry?.domains) ? registry.domains : [];
  return domains.filter((d) => d.siteSlug === siteSlug && d.status === 'active');
}

export function primaryDomainForSite(registry, siteSlug) {
  const active = activeDomainsForSite(registry, siteSlug);
  return active.find((d) => d.isPrimary === true) || active[0] || null;
}

/**
 * Resolves a custom hostname to an active domain record. Only records in the
 * `active` state are routable.
 */
export function resolveActiveDomain(registry, host) {
  const h = normalizeHostname(host);
  if (!h) return null;
  const domains = Array.isArray(registry?.domains) ? registry.domains : [];
  return domains.find((d) => d.domain === h && d.status === 'active') || null;
}

/**
 * Decides whether a request to `host` should redirect to the site's canonical
 * primary hostname. `www.<apex>` redirects to the primary apex when both are
 * active for the same site; the primary hostname itself never redirects.
 */
export function canonicalRedirect(registry, host) {
  const h = normalizeHostname(host);
  const record = resolveActiveDomain(registry, h);
  if (!record) return null;
  if (record.isPrimary) return null;
  const primary = primaryDomainForSite(registry, record.siteSlug);
  if (!primary || primary.domain === h) return null;
  if (/^www\./.test(h) && primary.domain === h.slice(4)) {
    return { toHost: primary.domain, status: 301 };
  }
  return null;
}

export function findDomainConflict(registry, domain, siteSlug) {
  const h = normalizeHostname(domain);
  const domains = Array.isArray(registry?.domains) ? registry.domains : [];
  const existing = domains.find((d) => d.domain === h && d.status !== 'disconnected');
  if (!existing) return null;
  if (existing.siteSlug !== siteSlug) {
    return { code: 'domain_taken', message: 'This domain is already connected to another publication.' };
  }
  return { code: 'domain_exists', message: 'This domain is already connected to this publication.' };
}
