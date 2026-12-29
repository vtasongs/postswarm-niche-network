// Server-rendered HTML for the niche blog network: network directory, niche
// home pages and article pages. No client-side JS is shipped.

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHtml(html) {
  let out = String(html || '');
  out = out.replace(/<script[\s\S]*?<\/script>/gi, '');
  out = out.replace(/<style[\s\S]*?<\/style>/gi, '');
  out = out.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return out;
}

export function slugifyTitle(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '') || 'post';
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function siteCss(site) {
  const p = site.palette;
  return `
:root{--bg:${p.bg};--surface:${p.surface};--ink:${p.ink};--muted:${p.muted};--accent:${p.accent};--accent-ink:${p.accentInk};--border:${p.border};--heading:${site.headingFont};--body:${site.bodyFont}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:17px;line-height:1.7;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.topbar{border-bottom:1px solid var(--border);background:var(--surface)}
.topbar .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:64px;flex-wrap:wrap;padding-top:10px;padding-bottom:10px}
.brand{font-family:var(--heading);font-weight:800;font-size:1.35rem;letter-spacing:-.02em;text-decoration:none}
.brand span{color:var(--accent)}
.kicker{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.hero{padding:56px 0 36px;border-bottom:1px solid var(--border)}
.hero h1{font-family:var(--heading);font-size:clamp(2.2rem,5vw,3.6rem);line-height:1.06;letter-spacing:-.03em;margin:10px 0 14px}
.hero p.lede{font-size:1.12rem;color:var(--muted);max-width:640px;margin:0}
.hero .cat{display:inline-block;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.7rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;background:var(--accent);color:var(--accent-ink);padding:5px 10px;border-radius:999px}
.section{padding:40px 0 8px}
.section-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:20px}
.section-head h2{font-family:var(--heading);font-size:1.5rem;margin:0;letter-spacing:-.01em}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:22px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;text-decoration:none;transition:transform .15s ease,box-shadow .15s ease}
.card:hover{transform:translateY(-2px);box-shadow:0 14px 34px rgba(0,0,0,.10)}
.card .thumb{aspect-ratio:16/9;background:linear-gradient(135deg,var(--accent),var(--border));overflow:hidden}
.card .thumb img{width:100%;height:100%;object-fit:cover;display:block}
.card .body{padding:18px 20px 20px;display:flex;flex-direction:column;gap:8px;flex:1}
.card h3{font-family:var(--heading);font-size:1.16rem;line-height:1.3;margin:0;letter-spacing:-.01em}
.card p{margin:0;color:var(--muted);font-size:.93rem;line-height:1.55}
.card .meta{margin-top:auto;padding-top:8px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.72rem;color:var(--muted);display:flex;gap:8px;flex-wrap:wrap}
.layout-bold .hero{background:var(--surface)}
.layout-bold .card{border-radius:6px}
.layout-bold .hero h1{text-transform:uppercase;letter-spacing:-.01em}
.layout-magazine .grid{grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.layout-magazine .card:first-child{grid-column:1/-1;flex-direction:row}
.layout-magazine .card:first-child .thumb{flex:1 1 50%;aspect-ratio:auto;min-height:260px}
.layout-magazine .card:first-child .body{flex:1 1 50%;padding:28px 30px}
.layout-magazine .card:first-child h3{font-size:1.7rem}
@media(max-width:760px){.layout-magazine .card:first-child{flex-direction:column}.layout-magazine .card:first-child .thumb{aspect-ratio:16/9;min-height:0}}
article.post{max-width:760px;margin:0 auto;padding:44px 0 24px}
article.post h1{font-family:var(--heading);font-size:clamp(1.9rem,4.2vw,2.8rem);line-height:1.12;letter-spacing:-.02em;margin:10px 0 16px}
.post-meta{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.8rem;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap;margin-bottom:22px}
.hero-img{width:100%;border-radius:14px;display:block;margin:6px 0 8px;border:1px solid var(--border)}
.credit{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.72rem;color:var(--muted);margin:0 0 26px}
.post-body h2{font-family:var(--heading);font-size:1.55rem;line-height:1.25;margin:2.1em 0 .6em;letter-spacing:-.01em;scroll-margin-top:20px}
.post-body h3{font-family:var(--heading);font-size:1.22rem;margin:1.6em 0 .5em}
.post-body p{margin:0 0 1.15em}
.post-body a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.post-body img{max-width:100%;height:auto;border-radius:10px}
.post-body ul,.post-body ol{padding-left:1.3em;margin:0 0 1.2em}
.post-body li{margin-bottom:.45em}
.post-body blockquote{margin:1.4em 0;padding:12px 20px;border-left:3px solid var(--accent);background:var(--surface);color:var(--muted);border-radius:0 10px 10px 0}
.post-body table{width:100%;border-collapse:collapse;margin:1.4em 0;font-size:.93rem}
.post-body th,.post-body td{border:1px solid var(--border);padding:9px 12px;text-align:left}
.post-body th{background:var(--surface)}
.post-body .toc{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px 20px;margin:1.5em 0}
.post-body .toc ul{margin:0;padding-left:1.1em}
.post-body .video-embed{position:relative;padding-bottom:56.25%;height:0;margin:1.4em 0;border-radius:12px;overflow:hidden}
.post-body .video-embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.post-body .key-takeaways{background:var(--surface);border:1px solid var(--border);border-left:4px solid var(--accent);border-radius:0 12px 12px 0;padding:14px 20px;margin:1.4em 0}
.tags{display:flex;gap:8px;flex-wrap:wrap;margin:26px 0 0}
.tags span{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:.72rem;border:1px solid var(--border);border-radius:999px;padding:3px 10px;color:var(--muted)}
.disclosure{margin:26px 0 0;padding:14px 18px;border:1px dashed var(--border);border-radius:10px;font-size:.84rem;color:var(--muted)}
.partner{margin:30px 0 0;padding:16px 20px;border:1px solid var(--border);border-radius:12px;background:var(--surface);font-size:.86rem;color:var(--muted);text-align:center}
footer.site{border-top:1px solid var(--border);margin-top:56px;padding:30px 0 44px;color:var(--muted);font-size:.85rem}
footer.site .wrap{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
footer.site a{color:var(--muted)}
.netlist a{display:block;padding:12px 16px;border:1px solid var(--border);border-radius:12px;text-decoration:none;background:var(--surface)}
.netlist a:hover{border-color:var(--accent)}
.empty{padding:36px;text-align:center;border:1px dashed var(--border);border-radius:14px;color:var(--muted)}
`;
}

function shell(site, pageTitle, description, body, canonicalPath) {
  const canonical = canonicalPath ? `https://${process.env.PUBLIC_HOST || 'postswarm-niche-network.vercel.app'}${canonicalPath}` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
<meta property="og:title" content="${escapeHtml(pageTitle)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<style>${siteCss(site)}</style>
</head>
<body class="layout-${site.layout}">
<header class="topbar"><div class="wrap">
  <a class="brand" href="/${site.slug}">${escapeHtml(site.name.slice(0, Math.ceil(site.name.length / 2)))}<span>${escapeHtml(site.name.slice(Math.ceil(site.name.length / 2)))}</span></a>
  <nav class="kicker"><a href="/" style="text-decoration:none">PostSwarm Niche Network</a> &nbsp;/&nbsp; ${escapeHtml(site.category)}</nav>
</div></header>
${body}
<footer class="site"><div class="wrap">
  <div>© ${new Date().getFullYear()} ${escapeHtml(site.name)} · ${escapeHtml(site.category)}</div>
  <div><a href="/${site.slug}/api/posts">JSON endpoint</a> · <a href="/">All sites</a></div>
</div></footer>
</body>
</html>`;
}

export function renderNetworkIndex(sites) {
  const cards = sites
    .map(
      (s) => `<a class="card" style="--accent:${s.palette.accent};--border:${s.palette.border};--surface:${s.palette.surface};--ink:${s.palette.ink};--muted:${s.palette.muted};--heading:${s.headingFont};--body:${s.bodyFont};background:${s.palette.bg}" href="/${s.slug}">
  <div class="body" style="padding:24px">
    <span class="cat" style="align-self:flex-start;font-family:system-ui,sans-serif;font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;background:${s.palette.accent};color:${s.palette.accentInk};padding:4px 10px;border-radius:999px">${escapeHtml(s.category)}</span>
    <h3 style="font-family:${s.headingFont};color:${s.palette.ink};font-size:1.5rem;margin:14px 0 0">${escapeHtml(s.name)}</h3>
    <p style="color:${s.palette.muted}">${escapeHtml(s.tagline)}</p>
    <span class="meta" style="color:${s.palette.muted}">/${s.slug} →</span>
  </div>
</a>`
    )
    .join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PostSwarm Niche Network — ${sites.length} niche publications</title><meta name="description" content="A network of niche blogs published automatically by PostSwarm."><style>body{margin:0;background:#0b0c0f;color:#eef0f4;font-family:'Segoe UI',system-ui,sans-serif}.wrap{max-width:1120px;margin:0 auto;padding:48px 24px}h1{font-size:clamp(2rem,4vw,3rem);letter-spacing:-.03em;margin:0 0 10px}p.lede{color:#9aa3b2;max-width:660px;margin:0 0 34px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:20px}.card{border-radius:14px;overflow:hidden;text-decoration:none;border:1px solid #222733;display:flex;transition:transform .15s ease}.card:hover{transform:translateY(-2px)}.card .body{display:flex;flex-direction:column;gap:8px;flex:1}.card p{margin:0;font-size:.93rem;line-height:1.55}.card .meta{margin-top:auto;padding-top:10px;font-family:ui-monospace,Menlo,monospace;font-size:.72rem}</style></head><body><div class="wrap"><p style="font-family:ui-monospace,Menlo,monospace;font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:#9aa3b2">PostSwarm · niche blog network</p><h1>${sites.length} niche publications, one publishing engine.</h1><p class="lede">Each site is an independent custom destination connected to PostSwarm through its own JSON publishing endpoint. Pick a publication to read it.</p><div class="grid">${cards}</div></div></body></html>`;
  return html;
}

export function renderSiteHome(site, posts) {
  const published = posts.filter((p) => p.status !== 'draft');
  const cards = published
    .map((p) => {
      const img = p.image
        ? `<div class="thumb"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.imageAlt || p.title)}" loading="lazy"></div>`
        : `<div class="thumb"></div>`;
      return `<a class="card" href="/${site.slug}/posts/${escapeHtml(p.slug)}">
  ${img}
  <div class="body">
    <span class="kicker">${escapeHtml(site.category)}</span>
    <h3>${escapeHtml(p.title)}</h3>
    <p>${escapeHtml(p.excerpt || '')}</p>
    <span class="meta"><span>${escapeHtml(formatDate(p.publishedAt))}</span>${p.source ? `<span>· ${escapeHtml(p.source)}</span>` : ''}</span>
  </div>
</a>`;
    })
    .join('\n');
  const body = `
<section class="hero"><div class="wrap">
  <span class="cat">${escapeHtml(site.category)}</span>
  <h1>${escapeHtml(site.name)}</h1>
  <p class="lede">${escapeHtml(site.tagline)} ${escapeHtml(site.description)}</p>
</div></section>
<main class="wrap">
  <section class="section" id="latest">
    <div class="section-head"><h2>Latest Articles</h2><span class="kicker">${published.length} published</span></div>
    ${published.length ? `<div class="grid">${cards}</div>` : `<div class="empty">No articles published yet. Connect this site in PostSwarm and publish to see it here.</div>`}
  </section>
  <section class="section" style="padding-bottom:30px">
    <div class="partner">Advertise or partner with ${escapeHtml(site.name)} — sponsorship and affiliate enquiries are handled by the editorial team.</div>
  </section>
</main>`;
  return shell(site, `${site.name} — ${site.tagline}`, site.description, body, `/${site.slug}`);
}

export function renderPost(site, post, related) {
  const title = `${post.title} — ${site.name}`;
  const description = post.excerpt || site.description;
  const hero = post.image
    ? `<img class="hero-img" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt || post.title)}">${post.imageAttribution ? `<p class="credit">${escapeHtml(post.imageAttribution)}</p>` : ''}`
    : '';
  const tags = Array.isArray(post.tags) && post.tags.length
    ? `<div class="tags">${post.tags.slice(0, 8).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  const relatedHtml = related.length
    ? `<section class="section" style="max-width:760px;margin:0 auto;padding-bottom:20px"><div class="section-head"><h2>Related reading</h2></div><div class="grid" style="grid-template-columns:1fr">${related
        .map(
          (p) => `<a class="card" href="/${site.slug}/posts/${escapeHtml(p.slug)}"><div class="body"><h3 style="font-size:1.05rem">${escapeHtml(p.title)}</h3><p>${escapeHtml(p.excerpt || '')}</p></div></a>`
        )
        .join('')}</div></section>`
    : '';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description,
    image: post.image ? [post.image] : undefined,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    author: { '@type': 'Organization', name: post.authorName || site.name },
    publisher: { '@type': 'Organization', name: site.name },
    mainEntityOfPage: `https://${process.env.PUBLIC_HOST || 'postswarm-niche-network.vercel.app'}/${site.slug}/posts/${post.slug}`,
  };
  const body = `
<article class="post wrap">
  <span class="kicker">${escapeHtml(site.category)}</span>
  <h1>${escapeHtml(post.title)}</h1>
  <div class="post-meta"><span>${escapeHtml(formatDate(post.publishedAt))}</span><span>·</span><span>${escapeHtml(site.name)}</span>${post.source ? `<span>· ${escapeHtml(post.source)}</span>` : ''}</div>
  ${hero}
  <div class="post-body">${sanitizeHtml(post.html || `<p>${escapeHtml(post.excerpt || '')}</p>`)}</div>
  ${tags}
  <p class="disclosure"><strong>Disclosure:</strong> This article may contain affiliate links or sponsorships. We only recommend products and services we believe are relevant to ${escapeHtml(site.category.toLowerCase())} readers.</p>
</article>
${relatedHtml}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  return shell(site, title, description, body, `/${site.slug}/posts/${post.slug}`);
}

export function renderNotFound(message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><style>body{margin:0;background:#0b0c0f;color:#eef0f4;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}main{max-width:560px;padding:32px;text-align:center}a{color:#c8f53c}h1{font-size:2rem;margin:0 0 8px}</style></head><body><main><h1>Not found</h1><p>${escapeHtml(message || 'That page does not exist.')}</p><p><a href="/">Browse all niche sites</a></p></main></body></html>`;
}
