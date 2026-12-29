// DNS-over-HTTPS TXT lookups for domain ownership verification. Endpoints are
// fixed (Cloudflare + Google DoH) and user-supplied URLs are never fetched.
const DOH_ENDPOINTS = [
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/resolve',
];

export function parseTxtAnswers(payload) {
  const answers = Array.isArray(payload?.Answer) ? payload.Answer : [];
  return answers
    .filter((a) => Number(a?.type) === 16 && typeof a?.data === 'string')
    .map((a) => a.data.replace(/^"|"$/g, '').replace(/"\s+"/g, ''));
}

async function queryOne(base, name, fetchImpl) {
  const url = `${base}?name=${encodeURIComponent(name)}&type=TXT`;
  const res = await fetchImpl(url, {
    headers: { Accept: 'application/dns-json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`DoH lookup failed (${res.status})`);
  const payload = await res.json();
  return parseTxtAnswers(payload);
}

export async function resolveTxtRecords(name, fetchImpl = fetch) {
  if (!/^[a-z0-9._-]{1,253}$/.test(String(name || ''))) {
    throw new Error('Invalid DNS lookup name.');
  }
  let lastError;
  for (const base of DOH_ENDPOINTS) {
    try {
      return await queryOne(base, name, fetchImpl);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('DNS lookup failed.');
}
