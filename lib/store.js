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

function decodeContent(item) {
  if (!item || typeof item.content !== 'string') return null;
  try {
    return Buffer.from(item.content.replace(/\n/g, ''), 'base64').toString('utf8');
  } catch {
    return null;
  }
}

export async function listPosts(site) {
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
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return null;
  const res = await fetch(`${contentsUrl(`content/${site}/${slug}.json`)}?ref=${encodeURIComponent(BRANCH)}`, {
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
  const path = `content/${site}/${slug}.json`;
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
