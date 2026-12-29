// GitHub-backed content store. Posts live as JSON files in the repo at
// content/<site>/<slug>.json and are read/written through the GitHub REST API,
// so a publish lands on the live site immediately (no rebuild required).
const REPO = process.env.GITHUB_REPO || 'vtasongs/postswarm-niche-network';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const TOKEN = process.env.GITHUB_TOKEN || '';

function ghHeaders(extra = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'postswarm-niche-network',
    ...extra,
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  return headers;
}

function contentsUrl(path) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/${REPO}/contents/${encoded}`;
}

const SITE_SLUG_RE = /^[a-z0-9-]{1,40}$/;
const SLUG_RE = /^[a-z0-9-]{1,100}$/;
// Registry/data files live outside content/<site>/ so post listings stay pure.
const DATA_PATH_RE = /^data\/[a-z0-9][a-z0-9._/-]{0,80}$/;

export function sitePostPath(site, slug) {
  if (!SITE_SLUG_RE.test(String(site || ''))) throw new Error('Invalid site identifier.');
  if (!SLUG_RE.test(String(slug || ''))) throw new Error('Invalid post slug.');
  return `content/${site}/${slug}.json`;
}

export async function readDataFile(path) {
  if (!DATA_PATH_RE.test(String(path || '')) || path.includes('..')) throw new Error('Invalid data path.');
  const res = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub read failed (${res.status})`);
  const item = await res.json();
  const raw = decodeContent(item);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function writeDataFile(path, data, message) {
  if (!DATA_PATH_RE.test(String(path || '')) || path.includes('..')) throw new Error('Invalid data path.');
  if (!TOKEN) throw new Error('Storage is not configured (missing token).');
  let sha;
  const existing = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: 'no-store',
  });
  if (existing.ok) {
    const item = await existing.json();
    sha = item.sha;
  } else if (existing.status !== 404) {
    throw new Error(`GitHub lookup failed (${existing.status})`);
  }
  const body = {
    message: message || `data: update ${path}`,
    content: Buffer.from(JSON.stringify(data, null, 2)).toString('base64'),
    branch: BRANCH,
    ...(sha ? { sha } : {}),
  };
  const res = await fetch(contentsUrl(path), {
    method: 'PUT',
    headers: ghHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub write failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return true;
}

function decodeContent(item) {
  if (!item || typeof item.content !== 'string') return null;
  try {
    return Buffer.from(item.content.replace(/\n/g, ''), 'base64').toString('utf8');
  } catch {
    return null;
  }
}

export async function listPosts(site) {
  if (!SITE_SLUG_RE.test(String(site || ''))) throw new Error('Invalid site identifier.');
  const res = await fetch(`${contentsUrl(`content/${site}`)}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: 'no-store',
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`GitHub list failed (${res.status})`);
  const items = await res.json();
  if (!Array.isArray(items)) return [];
  const posts = [];
  for (const item of items) {
    if (item.type !== 'file' || !item.name.endsWith('.json')) continue;
    // Directory listings omit file bodies; fetch each file by its download URL.
    let raw = decodeContent(item);
    if (!raw && item.download_url) {
      try {
        const fileRes = await fetch(item.download_url, { headers: { 'User-Agent': 'postswarm-niche-network' }, cache: 'no-store' });
        if (fileRes.ok) raw = await fileRes.text();
      } catch {
        // skip unreadable file
      }
    }
    if (!raw) continue;
    try {
      const post = JSON.parse(raw);
      if (post && post.title && post.slug) posts.push(post);
    } catch {
      // ignore malformed files
    }
  }
  return posts.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
}

export async function getPost(site, slug) {
  if (!SITE_SLUG_RE.test(String(site || '')) || !SLUG_RE.test(String(slug || ''))) return null;
  const res = await fetch(`${contentsUrl(sitePostPath(site, slug))}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub get failed (${res.status})`);
  const item = await res.json();
  const raw = decodeContent(item);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function savePost(site, slug, post) {
  if (!TOKEN) throw new Error('Publishing is not configured on this site (missing token).');
  const path = sitePostPath(site, slug);
  let sha;
  const existing = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: 'no-store',
  });
  if (existing.ok) {
    const item = await existing.json();
    sha = item.sha;
  } else if (existing.status !== 404) {
    throw new Error(`GitHub lookup failed (${existing.status})`);
  }
  const body = {
    message: `${existing.ok ? 'update' : 'post'}: ${site}/${slug}`,
    content: Buffer.from(JSON.stringify(post, null, 2)).toString('base64'),
    branch: BRANCH,
    ...(sha ? { sha } : {}),
  };
  const res = await fetch(contentsUrl(path), {
    method: 'PUT',
    headers: ghHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub save failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return true;
}
