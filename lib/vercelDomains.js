// Vercel Domains REST API adapter. Credentials live only in server env
// (VERCEL_API_TOKEN + VERCEL_PROJECT_ID) and are never returned to the browser.
// When the env is absent the provider reports `configured: false` so the
// lifecycle stops honestly at `verified` instead of faking activation.
const API_BASE = 'https://api.vercel.com';

function env(name) {
  return String(process.env[name] || '').trim();
}

export function vercelConfig() {
  return {
    token: env('VERCEL_API_TOKEN') || env('VERCEL_TOKEN'),
    projectId: env('VERCEL_PROJECT_ID') || env('VERCEL_PROJECT_NAME'),
    teamId: env('VERCEL_TEAM_ID'),
    configured: Boolean((env('VERCEL_API_TOKEN') || env('VERCEL_TOKEN')) && (env('VERCEL_PROJECT_ID') || env('VERCEL_PROJECT_NAME'))),
  };
}

function withTeam(path, teamId) {
  return teamId ? `${path}${path.includes('?') ? '&' : '?'}teamId=${encodeURIComponent(teamId)}` : path;
}

async function vercelFetch(path, options, fetchImpl = fetch) {
  const cfg = vercelConfig();
  if (!cfg.configured) return { configured: false, ok: false, status: 0, data: null };
  const res = await fetchImpl(`${API_BASE}${withTeam(path, cfg.teamId)}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    signal: AbortSignal.timeout(10000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { configured: true, ok: res.ok, status: res.status, data };
}

export function createVercelProvider(fetchImpl = fetch) {
  return {
    name: 'vercel',
    configured() {
      return vercelConfig().configured;
    },
    async addDomain(domain) {
      const cfg = vercelConfig();
      if (!cfg.configured) return { configured: false, ok: false, error: 'Vercel provider is not configured.' };
      const r = await vercelFetch(`/v10/projects/${encodeURIComponent(cfg.projectId)}/domains`, {
        method: 'POST',
        body: JSON.stringify({ name: domain }),
      }, fetchImpl);
      if (r.ok) return { configured: true, ok: true };
      const code = r.data?.error?.code || `http_${r.status}`;
      const msg = r.data?.error?.message || `Vercel add-domain failed (${r.status})`;
      return { configured: true, ok: false, error: `${code}: ${msg}` };
    },
    async getDomainConfig(domain) {
      const cfg = vercelConfig();
      if (!cfg.configured) return { configured: false, ok: false };
      const r = await vercelFetch(
        `/v9/projects/${encodeURIComponent(cfg.projectId)}/domains/${encodeURIComponent(domain)}/config`,
        { method: 'GET' },
        fetchImpl
      );
      if (!r.ok) {
        return { configured: true, ok: false, error: r.data?.error?.message || `Vercel config check failed (${r.status})` };
      }
      return {
        configured: true,
        ok: true,
        configuredDns: r.data?.configured === true,
        misconfigured: r.data?.misconfigured === true,
      };
    },
    async removeDomain(domain) {
      const cfg = vercelConfig();
      if (!cfg.configured) return { configured: false, ok: false };
      const r = await vercelFetch(
        `/v9/projects/${encodeURIComponent(cfg.projectId)}/domains/${encodeURIComponent(domain)}`,
        { method: 'DELETE' },
        fetchImpl
      );
      if (r.ok || r.status === 404) return { configured: true, ok: true };
      return { configured: true, ok: false, error: r.data?.error?.message || `Vercel remove-domain failed (${r.status})` };
    },
  };
}
