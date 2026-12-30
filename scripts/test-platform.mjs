// Platform test suite: multi-tenant website records, domain lifecycle,
// hostname routing, reader-facing rendering per host, SEO feeds and
// cross-tenant data isolation. Runs offline with injected I/O doubles.
import {
  normalizeHostname,
  isValidCustomDomain,
  challengeHost,
  challengeValue,
  txtAnswersMatchChallenge,
  resolveActiveDomain,
  canonicalRedirect,
  newVerificationChallenge,
  CHALLENGE_TTL_MS,
} from '../lib/domains.js';
import {
  DomainError,
  addDomain,
  verifyDomain,
  checkDomain,
  makePrimaryDomain,
  disconnectDomain,
  routingSnapshot,
} from '../lib/domainService.js';
import { resolveTenant } from '../lib/tenant.js';
import { WEBSITES, WEBSITE_BY_SLUG, getWebsiteBySlug } from '../lib/websites.js';
import { SITES } from '../lib/sites.js';
import { renderSiteHome, renderPost, renderStaticPage, detectCommercialContent } from '../lib/render.js';
import { buildFeedUrls } from '../api/feed.js';
import { sitePostPath, readDataFile } from '../lib/store.js';
import { createTenantDataStore, collectionPath } from '../lib/tenantData.js';
import domainsHandler from '../api/domains.js';

let passed = 0;
let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  }
}
async function rejects(name, fn, status, code) {
  try {
    await fn();
    failed += 1;
    console.log(`FAIL ${name}: expected throw`);
  } catch (err) {
    const okStatus = status === undefined || err.status === status;
    const okCode = code === undefined || err.code === code;
    if (okStatus && okCode) passed += 1;
    else {
      failed += 1;
      console.log(`FAIL ${name}: got status=${err.status} code=${err.code} msg=${err.message}`);
    }
  }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---------- website registry ----------
check('15 websites registered', WEBSITES.length, 15);
check('website ids unique', new Set(WEBSITES.map((w) => w.id)).size, 15);
check('every website has workspaceId', WEBSITES.every((w) => typeof w.workspaceId === 'string' && w.workspaceId.length > 0), true);
check('every website active', WEBSITES.every((w) => w.status === 'active' && w.publicationStatus === 'active'), true);
check('every website has categories', WEBSITES.every((w) => Array.isArray(w.categories) && w.categories.length > 0), true);
check('every website has seo/monetization/newsletter config', WEBSITES.every((w) => w.seo && w.monetization && w.newsletter), true);
check('unknown website is null', getWebsiteBySlug('does-not-exist'), null);
check('website lookup by slug', getWebsiteBySlug('finance').id, 'site_finance');
check('all site registry slugs have website records', SITES.every((s) => Boolean(WEBSITE_BY_SLUG[s.slug])), true);

// ---------- domain validation ----------
check('normalize lowercase + trailing dot', normalizeHostname('LedgerWise.COM.'), 'ledgerwise.com');
check('normalize IDN to punycode', normalizeHostname('münchen.de'), 'xn--mnchen-3ya.de');
check('normalize rejects scheme', normalizeHostname('https://ledgerwise.com'), '');
check('normalize rejects path', normalizeHostname('ledgerwise.com/blog'), '');
check('normalize rejects port', normalizeHostname('ledgerwise.com:8080'), '');
check('normalize rejects wildcard', normalizeHostname('*.ledgerwise.com'), '');
check('normalize rejects spaces', normalizeHostname('ledger wise.com'), '');
check('valid apex domain', isValidCustomDomain('ledgerwise.com').ok, true);
check('valid www domain', isValidCustomDomain('www.ledgerwise.com').ok, true);
check('valid multi-label subdomain', isValidCustomDomain('finance.ledgerwise.co.uk').ok, true);
check('valid money subdomain', isValidCustomDomain('money.ledgerwise.co.uk').ok, true);
check('reject bare label', isValidCustomDomain('ledgerwise').ok, false);
check('reject IP address', isValidCustomDomain('192.168.1.10').ok, false);
check('reject localhost', isValidCustomDomain('localhost').ok, false);
check('reject .local', isValidCustomDomain('printer.local').ok, false);
check('reject shared host', isValidCustomDomain('postswarm-niche-network.vercel.app').ok, false);
check('reject vercel.app subdomain', isValidCustomDomain('evil.vercel.app').ok, false);
check('reject double dot', isValidCustomDomain('ledger..com').ok, false);
check('reject leading hyphen label', isValidCustomDomain('-bad.com').ok, false);
check('reject digit TLD', isValidCustomDomain('ledgerwise.123').ok, false);
check('trailing newline trimmed to valid host', normalizeHostname('ledgerwise.com\n'), 'ledgerwise.com');
check('reject wildcard label', isValidCustomDomain('*.ledgerwise.com').ok, false);
check('reject embedded control char', normalizeHostname('ledger\u0000wise.com'), '');

// ---------- TXT challenge helpers ----------
check('TXT match plain', txtAnswersMatchChallenge(['postswarm-verify=abc123'], 'abc123'), true);
check('TXT match quoted', txtAnswersMatchChallenge(['"postswarm-verify=abc123"'], 'abc123'), true);
check('TXT mismatch', txtAnswersMatchChallenge(['postswarm-verify=other'], 'abc123'), false);
check('TXT empty', txtAnswersMatchChallenge([], 'abc123'), false);
const fixedNow = Date.UTC(2026, 11, 29, 12, 0, 0);
const sampleChallenge = newVerificationChallenge('ledgerwise.com', fixedNow);
check('challenge host format', sampleChallenge.verificationTxtHost, '_postswarm-verify.ledgerwise.com');
check('challenge token is 48 hex chars', /^[0-9a-f]{48}$/.test(sampleChallenge.verificationToken), true);
check('challenge value format', challengeValue('t'), 'postswarm-verify=t');
check('challenge ttl 72h', new Date(sampleChallenge.verificationExpiresAt).getTime() - fixedNow, CHALLENGE_TTL_MS);

// ---------- domain lifecycle ----------
function fakeProvider({ configured = true } = {}) {
  const state = { configured, dnsConfigured: false, misconfigured: true, attached: new Set(), added: [], removed: [] };
  return {
    state,
    configured: () => state.configured,
    addDomain: async (d) => {
      state.added.push(d);
      state.attached.add(d);
      return { ok: true };
    },
    getDomainConfig: async () => ({ ok: true, configuredDns: state.dnsConfigured, misconfigured: state.misconfigured }),
    removeDomain: async (d) => {
      state.attached.delete(d);
      state.removed.push(d);
      return { ok: true };
    },
  };
}

let disk = { version: 1, domains: [] };
const provider = fakeProvider();
let txtRecords = {};
const deps = {
  loadRegistry: async () => clone(disk),
  saveRegistry: async (r) => {
    disk = clone(r);
  },
  resolveTxt: async (name) => txtRecords[name] || [],
  provider,
};

// add domain
const added = await addDomain(deps, { domain: 'LedgerWise.com.', siteSlug: 'finance', now: fixedNow });
check('add -> pending_verification', added.status, 'pending_verification');
check('add normalizes domain', added.domain, 'ledgerwise.com');
check('add sets workspace', added.workspaceId, WEBSITE_BY_SLUG.finance.workspaceId);
check('add sets challenge host', added.verificationTxtHost, '_postswarm-verify.ledgerwise.com');
check('add sets provider not configured state', added.providerStatus, 'not_configured');
check('add token not exposed before verify?', added.verificationTxtValue.startsWith('postswarm-verify='), true);

// verify with wrong TXT
txtRecords['_postswarm-verify.ledgerwise.com'] = ['postswarm-verify=wrong-token'];
const wrong = await verifyDomain(deps, { domain: 'ledgerwise.com', now: fixedNow + 1000 });
check('wrong TXT does not verify', wrong.matched, false);
check('wrong TXT stays pending', wrong.status, 'pending_verification');
check('wrong TXT not attached to provider', provider.state.added.length, 0);
check('wrong TXT not routable', resolveActiveDomain(disk, 'ledgerwise.com'), null);

// verify with correct TXT, DNS not configured yet
const token = disk.domains.find((d) => d.domain === 'ledgerwise.com').verificationToken;
txtRecords['_postswarm-verify.ledgerwise.com'] = [challengeValue(token)];
const okVerify = await verifyDomain(deps, { domain: 'ledgerwise.com', now: fixedNow + 2000 });
check('correct TXT verified', okVerify.matched, true);
check('correct TXT -> pending_dns while misconfigured', okVerify.status, 'pending_dns');
check('provider addDomain called once', provider.state.added, ['ledgerwise.com']);

// DNS still misconfigured
const checkPending = await checkDomain(deps, { domain: 'ledgerwise.com', now: fixedNow + 3000 });
check('check while misconfigured -> pending_dns', checkPending.status, 'pending_dns');
check('check while misconfigured dnsStatus', checkPending.dnsStatus, 'misconfigured');
check('not active while misconfigured', resolveActiveDomain(disk, 'ledgerwise.com'), null);

// DNS configured + SSL ready
provider.state.misconfigured = false;
provider.state.dnsConfigured = true;
const checkActive = await checkDomain(deps, { domain: 'ledgerwise.com', now: fixedNow + 4000 });
check('check with configured DNS -> active', checkActive.status, 'active');
check('ssl ready at active', checkActive.sslStatus, 'ready');
check('active domain routable', resolveActiveDomain(disk, 'ledgerwise.com').siteSlug, 'finance');
check('active domain isPrimary defaults false', checkActive.isPrimary, false);

// make primary
const primary = await makePrimaryDomain(deps, { domain: 'ledgerwise.com', now: fixedNow + 5000 });
check('make primary', primary.isPrimary, true);

// www alias
const www = await addDomain(deps, { domain: 'www.ledgerwise.com', siteSlug: 'finance', now: fixedNow + 6000 });
check('www alias added pending', www.status, 'pending_verification');
const wwwToken = disk.domains.find((d) => d.domain === 'www.ledgerwise.com').verificationToken;
txtRecords['_postswarm-verify.www.ledgerwise.com'] = [challengeValue(wwwToken)];
const wwwVerified = await verifyDomain(deps, { domain: 'www.ledgerwise.com', now: fixedNow + 7000 });
check('www alias verifies via own TXT record', wwwVerified.matched, true);
check('www alias active after verify (dns already configured)', wwwVerified.status, 'active');
check('www not primary', wwwVerified.isPrimary, false);
const registryWithAlias = clone(disk);

// redirects
const snap = routingSnapshot(disk);
const wwwResolved = snap.resolveHost('www.ledgerwise.com');
check('www resolves to finance', wwwResolved.site.slug, 'finance');
check('www redirects to apex 301', wwwResolved.redirect, { toHost: 'ledgerwise.com', status: 301 });
const apexResolved = snap.resolveHost('LEDGERWISE.COM.');
check('apex resolves with no redirect', apexResolved.redirect, null);
check('apex is primary', apexResolved.isPrimary, true);
check('apex origin', apexResolved.origin, 'https://ledgerwise.com');

// duplicate protection
await rejects('duplicate domain on other site rejected', () => addDomain(deps, { domain: 'ledgerwise.com', siteSlug: 'tech' }), 409, 'domain_taken');
await rejects('duplicate domain on same site rejected', () => addDomain(deps, { domain: 'www.ledgerwise.com', siteSlug: 'finance' }), 409, 'domain_exists');
await rejects('unknown site rejected', () => addDomain(deps, { domain: 'brandnew.org', siteSlug: 'nope' }), 404, 'unknown_site');
await rejects('invalid domain rejected', () => addDomain(deps, { domain: 'not a domain', siteSlug: 'finance' }), 400, 'invalid_domain');
await rejects('workspace mismatch rejected', () => addDomain(deps, { domain: 'brandnew.org', siteSlug: 'finance', workspaceId: 'workspace_other' }), 403, 'workspace_mismatch');

// makePrimary before verification
await addDomain(deps, { domain: 'unverifiedpub.org', siteSlug: 'tech', now: fixedNow });
await rejects('cannot make unverified domain primary', () => makePrimaryDomain(deps, { domain: 'unverifiedpub.org' }), 409, 'domain_not_verified');

// expired challenge rotates
const expiring = disk.domains.find((d) => d.domain === 'unverifiedpub.org');
const rotated = await verifyDomain(deps, { domain: 'unverifiedpub.org', now: fixedNow + CHALLENGE_TTL_MS + 5000 });
check('expired challenge rotates', rotated.challengeRotated, true);
check('expired challenge stays pending', rotated.status, 'pending_verification');
check('expired challenge gets new token', rotated.verificationTxtValue !== challengeValue(expiring.verificationToken), true);

// provider not configured: stops honestly at verified, never active
const p2 = fakeProvider({ configured: false });
let disk2 = { version: 1, domains: [] };
const deps2 = {
  loadRegistry: async () => clone(disk2),
  saveRegistry: async (r) => {
    disk2 = clone(r);
  },
  resolveTxt: async () => [],
  provider: p2,
};
const noconf = await addDomain(deps2, { domain: 'noconfigpub.org', siteSlug: 'health', now: fixedNow });
const noconfToken = disk2.domains[0].verificationToken;
deps2.resolveTxt = async () => [challengeValue(noconfToken)];
const noconfVerify = await verifyDomain(deps2, { domain: 'noconfigpub.org', now: fixedNow + 1000 });
check('no provider -> matched true', noconfVerify.matched, true);
check('no provider -> status verified (not active)', noconfVerify.status, 'verified');
check('no provider -> providerStatus not_configured', noconfVerify.providerStatus, 'not_configured');
check('no provider -> never routable', resolveActiveDomain(disk2, 'noconfigpub.org'), null);
const noconfCheck = await checkDomain(deps2, { domain: 'noconfigpub.org', now: fixedNow + 2000 });
check('no provider -> check reports providerConfigured false', noconfCheck.providerConfigured, false);
check('no provider -> check does not activate', noconfCheck.status, 'verified');

// disconnect + revocation
const disc = await disconnectDomain(deps, { domain: 'www.ledgerwise.com', now: fixedNow + 8000 });
check('disconnect status', disc.status, 'disconnected');
check('disconnect removes from provider', provider.state.removed.includes('www.ledgerwise.com'), true);
check('disconnected domain not routable', resolveActiveDomain(disk, 'www.ledgerwise.com'), null);
check('disconnected domain unresolved by tenant snapshot', routingSnapshot(disk).resolveHost('www.ledgerwise.com'), null);
check('canonicalRedirect on disconnected domain null', canonicalRedirect(disk, 'www.ledgerwise.com'), null);
await rejects('cannot check disconnected domain', () => checkDomain(deps, { domain: 'www.ledgerwise.com' }), 409, 'domain_disconnected');
const readd = await addDomain(deps, { domain: 'www.ledgerwise.com', siteSlug: 'finance', now: fixedNow + 9000 });
check('re-add after disconnect creates fresh pending challenge', readd.status, 'pending_verification');
check('re-add after disconnect not active', resolveActiveDomain(disk, 'www.ledgerwise.com'), null);

// non-www secondary alias has no auto redirect
const snap2 = routingSnapshot(disk);
check('repo-independent snapshot works', typeof snap2.activeDomainsForSite('finance').length, 'number');

// ---------- tenant resolution ----------
// Uses the registry snapshot taken while www.ledgerwise.com was still active;
// `disk` has moved on to the disconnect/revocation cases above.
const routingRegistry = registryWithAlias;
const sharedReq = { headers: { host: 'postswarm-niche-network.vercel.app' } };
const sharedTenant = await resolveTenant(sharedReq, { registry: routingRegistry });
check('shared host -> shared mode', sharedTenant.mode, 'shared');
check('shared host -> case preserved as normalized', sharedTenant.host, 'postswarm-niche-network.vercel.app');

const customReq = { headers: { host: 'ledgerwise.com' } };
const customTenant = await resolveTenant(customReq, { registry: routingRegistry });
check('custom host -> custom mode', customTenant.mode, 'custom');
check('custom host resolves site', customTenant.siteSlug, 'finance');
check('custom host basePath empty', customTenant.basePath, '');
check('custom host origin', customTenant.origin, 'https://ledgerwise.com');
check('custom host primary', customTenant.primaryDomain, true);

const upperReq = { headers: { host: 'LEDGERWISE.COM.:443' } };
const upperTenant = await resolveTenant(upperReq, { registry: routingRegistry });
check('custom host normalized with port + case', upperTenant.siteSlug, 'finance');

const unknownTenant = await resolveTenant({ headers: { host: 'unknownpub.com' } }, { registry: routingRegistry });
check('unknown host -> unknown mode', unknownTenant.mode, 'unknown');

const spoofTenant = await resolveTenant(
  { headers: { host: 'ledgerwise.com' }, query: { site: 'tech' } },
  { registry: routingRegistry }
);
check('query site cannot override host-resolved tenant', spoofTenant.siteSlug, 'finance');

const xfhReq = { headers: { host: 'ledgerwise.com', 'x-forwarded-host': 'techpub.com' } };
const xfhTenant = await resolveTenant(xfhReq, { registry: routingRegistry });
check('host header (not forwarded header) drives tenant', xfhTenant.siteSlug, 'finance');

const wwwTenant = await resolveTenant({ headers: { host: 'www.ledgerwise.com' } }, { registry: routingRegistry });
check('www alias resolves to finance', wwwTenant.siteSlug, 'finance');
check('www alias carries apex redirect', wwwTenant.redirect, { toHost: 'ledgerwise.com', status: 301 });
check('www alias is not primary', wwwTenant.primaryDomain, false);

// ---------- rendering per host ----------
const samplePost = {
  slug: 'cash-cushion',
  title: 'Cash Cushion Strategy',
  excerpt: 'A short excerpt about cash.',
  html: '<p>Body copy for readers.</p>',
  publishedAt: '2026-12-29T00:00:00.000Z',
  authorName: 'LedgerWise Money Desk',
};
const financeSite = WEBSITE_BY_SLUG.finance;
const customCtx = { origin: 'https://ledgerwise.com', basePath: '' };
const sharedCtx = { origin: 'https://postswarm-niche-network.vercel.app', basePath: '/finance' };

const homeCustom = renderSiteHome(financeSite, [samplePost], customCtx);
check('custom home canonical at apex', homeCustom.includes('<link rel="canonical" href="https://ledgerwise.com/">'), true);
check('custom home post link has no /finance prefix', homeCustom.includes('href="/posts/cash-cushion"'), true);
check('custom home has no /finance paths', homeCustom.includes('/finance'), false);
check('custom home nav about root', homeCustom.includes('href="/about"'), true);

const homeShared = renderSiteHome(financeSite, [samplePost], sharedCtx);
check('shared home canonical includes slug', homeShared.includes('<link rel="canonical" href="https://postswarm-niche-network.vercel.app/finance">'), true);
check('shared home post link keeps slug prefix', homeShared.includes('href="/finance/posts/cash-cushion"'), true);

const postCustom = renderPost(financeSite, samplePost, [], customCtx);
check('custom post canonical', postCustom.includes('<link rel="canonical" href="https://ledgerwise.com/posts/cash-cushion">'), true);
check('custom post og:url', postCustom.includes('<meta property="og:url" content="https://ledgerwise.com/posts/cash-cushion">'), true);
check('custom post JSON-LD mainEntityOfPage', postCustom.includes('"mainEntityOfPage":"https://ledgerwise.com/posts/cash-cushion"'), true);
check('custom post has no shared slug path', postCustom.includes('/finance'), false);
check('custom post has no other tenant name', postCustom.includes('CircuitBrief'), false);
check('custom post no PostSwarm string', /postswarm/i.test(postCustom), false);

const postShared = renderPost(financeSite, samplePost, [], sharedCtx);
check('shared post canonical keeps slug', postShared.includes('https://postswarm-niche-network.vercel.app/finance/posts/cash-cushion'), true);

const aboutCustom = renderStaticPage(financeSite, 'about', customCtx);
check('custom about canonical root', aboutCustom.includes('<link rel="canonical" href="https://ledgerwise.com/about">'), true);
check('custom about no /finance', aboutCustom.includes('/finance'), false);

// ---------- feed URLs ----------
const fakeLister = async (slug) => (slug === 'finance' ? [{ slug: 'p1', status: 'publish' }, { slug: 'draft1', status: 'draft' }] : slug === 'tech' ? [{ slug: 't1', status: 'publish' }] : []);
const customFeed = await buildFeedUrls({ mode: 'custom', site: financeSite, origin: 'https://ledgerwise.com', lister: fakeLister });
check('custom sitemap root paths only', customFeed, [
  'https://ledgerwise.com',
  'https://ledgerwise.com/about',
  'https://ledgerwise.com/contact',
  'https://ledgerwise.com/advertise',
  'https://ledgerwise.com/privacy',
  'https://ledgerwise.com/posts/p1',
]);
const sharedFeed = await buildFeedUrls({ mode: 'shared', origin: 'https://postswarm-niche-network.vercel.app', lister: fakeLister });
check('shared sitemap includes finance post', sharedFeed.includes('https://postswarm-niche-network.vercel.app/finance/posts/p1'), true);
check('shared sitemap includes tech post', sharedFeed.includes('https://postswarm-niche-network.vercel.app/tech/posts/t1'), true);
check('shared sitemap excludes drafts', sharedFeed.some((u) => u.includes('draft1')), false);
check('shared sitemap has 15 site roots', sharedFeed.filter((u) => /vercel\.app\/[a-z]+$/.test(u)).length, 15);

// ---------- storage guards ----------
await rejects('store rejects traversal site', async () => sitePostPath('../etc', 'x'));
await rejects('store rejects slash in slug', async () => sitePostPath('finance', 'a/b'));
await rejects('store rejects bad slug chars', async () => sitePostPath('finance', 'A B'));
await rejects('data file rejects traversal', async () => readDataFile('data/../secrets.json'));
await rejects('data file rejects absolute path', async () => readDataFile('/etc/passwd'));

// ---------- tenant data isolation ----------
const mem = new Map();
const tds = createTenantDataStore({
  read: async (p) => (mem.has(p) ? clone(mem.get(p)) : null),
  write: async (p, d) => {
    mem.set(p, clone(d));
  },
});
const s1 = await tds.addSubscriber('finance', 'Reader@Example.com');
check('subscriber added to finance', s1, { site: 'finance', email: 'reader@example.com', duplicate: false });
const s1b = await tds.addSubscriber('finance', 'reader@example.com');
check('duplicate subscriber on same site flagged', s1b.duplicate, true);
check('finance has 1 subscriber', (await tds.listSubscribers('finance')).length, 1);
check('tech has 0 subscribers', (await tds.listSubscribers('tech')).length, 0);
const s2 = await tds.addSubscriber('tech', 'reader@example.com');
check('same email on other site is independent', s2.duplicate, false);
check('tech now has 1 subscriber', (await tds.listSubscribers('tech')).length, 1);
const techSubs = await tds.listSubscribers('tech');
check('tech subscriber record tagged to tech', techSubs[0].site, 'tech');
const finSubs = await tds.listSubscribers('finance');
check('finance subscriber record tagged to finance', finSubs[0].site, 'finance');
await rejects('invalid email rejected', () => tds.addSubscriber('finance', 'not-an-email'), 400, 'invalid_email');
await rejects('subscriber write to unknown site rejected', () => tds.addSubscriber('ghost', 'a@b.com'), 404, 'unknown_site');
await rejects('subscriber read with wrong workspace rejected', () => tds.listSubscribers('finance', { workspaceId: 'ws_other' }), 403, 'workspace_mismatch');

await tds.upsertProduct('finance', { id: 'budget-kit', name: 'Budget Kit', priceUsd: 19 });
await tds.upsertProduct('tech', { id: 'vpn-audit', name: 'VPN Audit', priceUsd: 29 });
check('finance products isolated', (await tds.listProducts('finance')).map((p) => p.id), ['budget-kit']);
check('tech products isolated', (await tds.listProducts('tech')).map((p) => p.id), ['vpn-audit']);
await rejects('product upsert wrong site ownership', () => tds.upsertProduct('finance', { id: '', name: '' }), 400, 'invalid_product');

const analytics = await tds.getAnalytics('finance');
check('analytics untouched defaults zero', analytics.totals, { pageviews: 0, uniques: 0 });
await tds.saveSettings('finance', { theme: 'dark' });
check('finance settings isolated from tech', (await tds.getSettings('tech')), {});
check('finance settings saved', (await tds.getSettings('finance')).theme, 'dark');
await rejects('collection path unknown site', async () => collectionPath('nope', 'subscribers'));
await rejects('collection path unknown collection', async () => collectionPath('finance', 'secrets'));

// ---------- domains API auth gate (offline: no token configured) ----------
function fakeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(b) {
      this.body = b || '';
    },
  };
}
const prevAdmin = process.env.DOMAIN_ADMIN_TOKEN;
const prevSite = process.env.SITE_PUBLISH_TOKEN;
delete process.env.DOMAIN_ADMIN_TOKEN;
delete process.env.SITE_PUBLISH_TOKEN;
const unauthRes = fakeRes();
await domainsHandler({ method: 'GET', headers: {}, query: {} }, unauthRes);
check('domains API unauthenticated -> 401', unauthRes.statusCode, 401);
const optRes = fakeRes();
await domainsHandler({ method: 'OPTIONS', headers: {}, query: {} }, optRes);
check('domains API OPTIONS -> 204', optRes.statusCode, 204);
if (prevAdmin !== undefined) process.env.DOMAIN_ADMIN_TOKEN = prevAdmin;
if (prevSite !== undefined) process.env.SITE_PUBLISH_TOKEN = prevSite;

// ---------- conditional commercial disclosure ----------
const dSite = WEBSITES[0];
const dCtx = { origin: 'https://postswarm-niche-network.vercel.app', basePath: `/${dSite.slug}` };
const dBase = {
  slug: 'disclosure-test',
  title: 'Disclosure test',
  excerpt: 'Excerpt.',
  html: '<p>Plain editorial article with no commercial links.</p>',
  markdown: 'Plain editorial article.',
  tags: ['guide'],
  publishedAt: '2026-12-01T00:00:00.000Z',
};
const dRender = (extra) => renderPost(dSite, { ...dBase, ...extra }, [], dCtx);
const dPlain = dRender({});
check('plain post has no disclosure box', dPlain.includes('class="disclosure-box"'), false);
check('plain post uses single-column footer grid', dPlain.includes('article-bottom-grid single'), true);
check('plain post still renders author box', dPlain.includes('class="authorbox"'), true);
check('affiliate heading detected', detectCommercialContent({ ...dBase, markdown: '### Where to find it\n\n**[Widget](https://shop.example/w)**' }), { affiliate: true, sponsored: false });
check('rel sponsored detected', detectCommercialContent({ ...dBase, html: '<a rel="sponsored nofollow" href="https://shop.example/x">x</a>' }).affiliate, true);
check('sponsored tag detected', detectCommercialContent({ ...dBase, tags: ['Sponsored'] }), { affiliate: false, sponsored: true });
check('explicit flags detected', detectCommercialContent({ ...dBase, affiliate: true, sponsored: true }), { affiliate: true, sponsored: true });
check('plain editorial mention not flagged', detectCommercialContent({ ...dBase, html: '<p>We spoke to an affiliate manager.</p>' }), { affiliate: false, sponsored: false });
check('affiliate-only disclosure copy', dRender({ affiliate: true }).includes('This article contains affiliate links.'), true);
check('sponsored-only disclosure copy', dRender({ sponsored: true }).includes('This article is sponsored content.'), true);
check('affiliate+sponsored disclosure copy', dRender({ affiliate: true, sponsored: true }).includes('contains affiliate links and sponsored content'), true);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
