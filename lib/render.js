// Server-rendered editorial sites for the niche network. Each publication gets
// its own type pairing, palette and layout family from lib/sites.js, plus shared
// article furniture: reading time, share links, author desk, newsletter band,
// related reading, schema.org JSON-LD and about/contact/privacy pages.
//
// Every renderer receives a routing context `ctx`:
//   { origin: 'https://ledgerwise.com', basePath: '' }          custom domain
//   { origin: 'https://host', basePath: '/finance' }            shared host path
// Links and canonicals are derived from it so a publication works identically
// on the shared preview host and on a verified custom domain.

import { renderCategoryArt } from './siteArt.js';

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

const PUBLIC_HOST = () => process.env.PUBLIC_HOST || 'postswarm-niche-network.vercel.app';

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function readingMinutes(post) {
  const text = String(post.html || post.markdown || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Math.max(1, Math.round(text.split(' ').length / 220));
}

function excerptOf(post, max = 180) {
  const raw = String(post.excerpt || post.markdown || post.html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_>`\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return raw.length > max ? `${raw.slice(0, max - 1).trimEnd()}…` : raw;
}

// Commercial disclosures render only when the post actually carries affiliate
// links or sponsored placement. Detection reads explicit fields, tags and the
// content itself so posts published by any client are labelled honestly.
const SPONSORED_TAGS = new Set([
  'sponsored',
  'sponsored content',
  'sponsored post',
  'paid partnership',
  'partner content',
  'advertorial',
]);
const AFFILIATE_TAGS = new Set(['affiliate', 'affiliate links', 'affiliate disclosure']);

export function detectCommercialContent(post) {
  const result = { affiliate: false, sponsored: false };
  if (!post || typeof post !== 'object') return result;

  if (post.affiliate === true || post.hasAffiliateLinks === true) result.affiliate = true;
  if (Array.isArray(post.affiliateLinks) && post.affiliateLinks.length > 0) result.affiliate = true;
  const contentType = String(post.contentType || '').toLowerCase();
  if (post.sponsored === true || post.partnership === true) result.sponsored = true;
  if (contentType === 'sponsored' || contentType === 'paid-partnership' || contentType === 'advertorial') {
    result.sponsored = true;
  }

  if (Array.isArray(post.tags)) {
    for (const tag of post.tags) {
      const t = String(tag || '').trim().toLowerCase();
      if (SPONSORED_TAGS.has(t)) result.sponsored = true;
      if (AFFILIATE_TAGS.has(t)) result.affiliate = true;
    }
  }

  const text = `${post.html || ''}\n${post.markdown || ''}`;
  if (text.trim()) {
    if (/\brel\s*=\s*["'][^"']*\bsponsored\b[^"']*["']/i.test(text)) result.affiliate = true;
    if (/\bdata-affiliate\b/i.test(text)) result.affiliate = true;
    if (/\baffiliate links?\b/i.test(text)) result.affiliate = true;
    if (/\bcommission at no extra cost\b/i.test(text)) result.affiliate = true;
    if (/\bwe may earn (a )?(small )?commission\b/i.test(text)) result.affiliate = true;
    if (/(^|\n)\s*#{1,3}\s*where to find it\b/i.test(post.markdown || '')) result.affiliate = true;
    if (/<h[1-3][^>]*>\s*where to find it\s*<\/h[1-3]>/i.test(post.html || '')) result.affiliate = true;
    if (/\bsponsored (article|content|post|placement|feature)\b/i.test(text)) result.sponsored = true;
    if (/\bthis (article|post|page) is sponsored\b/i.test(text)) result.sponsored = true;
    if (/\bpaid partnership\b/i.test(text)) result.sponsored = true;
    if (/\bpaid for by\b/i.test(text)) result.sponsored = true;
    if (/\badvertorial\b/i.test(text)) result.sponsored = true;
  }
  return result;
}

function disclosureBox(site, post, c) {
  const { affiliate, sponsored } = detectCommercialContent(post);
  if (!affiliate && !sponsored) return '';
  const policy = `<a href="${escapeHtml(pathFor(c, '/privacy'))}">Read our privacy &amp; disclosure policy</a>.`;
  const category = escapeHtml(site.category.toLowerCase());
  let statement;
  if (affiliate && sponsored) {
    statement = `This article contains affiliate links and sponsored content. If you buy through an affiliate link, we may earn a commission at no extra cost to you. Sponsored placements are paid for and labelled; recommendations are chosen for relevance to ${category} readers.`;
  } else if (affiliate) {
    statement = `This article contains affiliate links. If you buy through them, we may earn a commission at no extra cost to you. Recommendations are chosen for relevance to ${category} readers and are not guaranteed by payment.`;
  } else {
    const desk = escapeHtml(site.desk || site.name);
    statement = `This article is sponsored content. A sponsor paid for placement; editorial judgment stays with the ${desk}. Sponsorship never guarantees a recommendation.`;
  }
  return `    <div class="disclosure-box">
      <strong>Disclosure:</strong> ${statement} ${policy}
    </div>`;
}

// Derive FAQPage structured data from the same content readers see. The
// pipeline injects the FAQ section into markdown; when only HTML is available
// the rendered h2/h3/p structure is walked instead, so the schema never claims
// questions a page does not show.
function stripInlineMarkdown(text) {
  return String(text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFaqItems(post) {
  const md = String((post && post.markdown) || '').replace(/\r\n/g, '\n');
  const heading = /^##\s+.*(?:frequently asked questions|\bfaq\b).*$/im.exec(md);
  let section = '';
  if (heading) {
    const rest = md.slice(heading.index + heading[0].length);
    const nextH2 = /^##\s+/m.exec(rest);
    section = nextH2 ? rest.slice(0, nextH2.index) : rest;
  } else if (post && post.html) {
    const html = String(post.html);
    const h2 = /<h2[^>]*>[^<]*(?:frequently asked questions|\bfaq\b)[^<]*<\/h2>/i.exec(html);
    if (h2) {
      const after = html.slice(h2.index + h2[0].length);
      const next = /<h2[\s>]/i.exec(after);
      section = (next ? after.slice(0, next.index) : after)
        .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, q) => `\n### ${q}\n`)
        .replace(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => `\n${inner}\n`)
        .replace(/<[^>]+>/g, '');
    }
  }
  if (!section) return [];
  const items = [];
  for (const part of section.split(/^###\s+/m).slice(1)) {
    const lines = part.split('\n');
    const question = stripInlineMarkdown(lines[0]);
    const answer = stripInlineMarkdown(lines.slice(1).join(' '));
    if (question.length >= 8 && answer.length >= 20) items.push({ question, answer });
    if (items.length >= 10) break;
  }
  return items;
}

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'E';
}

function accentWord(name) {
  const mid = Math.ceil(name.length / 2);
  return `${escapeHtml(name.slice(0, mid))}<em>${escapeHtml(name.slice(mid))}</em>`;
}

function siteCss(site) {
  const p = site.palette;
  return `
:root{--bg:${p.bg};--surface:${p.surface};--ink:${p.ink};--muted:${p.muted};--accent:${p.accent};--accent-ink:${p.accentInk};--border:${p.border};--tint:${p.tint};--display:${site.displayFont};--body:${site.bodyFont};--radius:14px;--max:1160px}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:17px;line-height:1.7;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
img{max-width:100%}
a{color:inherit}
.wrap{max-width:var(--max);margin:0 auto;padding:0 24px}
.eyebrow{font-family:var(--body);font-size:.7rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.pill{display:inline-flex;align-items:center;gap:6px;font-family:var(--body);font-size:.68rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;background:var(--accent);color:var(--accent-ink);padding:6px 11px;border-radius:999px;text-decoration:none}
.masthead{background:var(--surface);border-bottom:1px solid var(--border);position:relative;z-index:10}
.masthead .wrap{display:flex;align-items:center;justify-content:space-between;gap:18px;min-height:72px}
.wordmark{font-family:var(--display);font-weight:700;font-size:1.55rem;letter-spacing:-.02em;text-decoration:none;line-height:1}
.wordmark em{font-style:normal;color:var(--accent)}
.mastnav{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.mastnav a{font-family:var(--body);font-size:.82rem;font-weight:600;letter-spacing:.02em;text-decoration:none;color:var(--muted);transition:color .15s ease}
.mastnav a:hover{color:var(--ink)}
.mastnav a.nav-cta{background:var(--ink);color:var(--bg);padding:9px 15px;border-radius:999px;font-size:.78rem}
.mastnav a.nav-cta:hover{background:var(--accent);color:var(--accent-ink)}
.hero{padding:64px 0 44px;border-bottom:1px solid var(--border);position:relative;overflow:hidden}
.hero-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:48px;align-items:end}
.hero h1{font-family:var(--display);font-weight:700;font-size:clamp(2.5rem,6vw,4.6rem);line-height:1.02;letter-spacing:-.03em;margin:14px 0 18px}
.hero .lede{font-size:1.14rem;color:var(--muted);max-width:620px;margin:0}
.hero-topics{display:flex;gap:8px;flex-wrap:wrap;margin-top:22px}
.hero-topics span{font-size:.74rem;font-weight:600;border:1px solid var(--border);border-radius:999px;padding:5px 12px;color:var(--muted);background:var(--surface)}
.hero-feature{text-decoration:none;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.12);transition:transform .2s ease}
.hero-feature:hover{transform:translateY(-3px)}
.hero-feature .thumb{aspect-ratio:16/9;background:linear-gradient(135deg,var(--accent),var(--tint));overflow:hidden}
.hero-feature .thumb img{width:100%;height:100%;object-fit:cover;display:block}
.hero-feature .body{padding:22px 24px 24px}
.hero-feature h3{font-family:var(--display);font-size:1.55rem;line-height:1.18;margin:10px 0 8px;letter-spacing:-.015em}
.hero-feature p{margin:0;color:var(--muted);font-size:.93rem;line-height:1.55}
.hero-feature .meta{margin-top:14px;font-size:.74rem;color:var(--muted);letter-spacing:.04em;text-transform:uppercase;font-weight:600}
.section{padding:48px 0 8px}
.section-head{display:flex;align-items:baseline;justify-content:space-between;gap:14px;margin-bottom:22px;border-bottom:1px solid var(--border);padding-bottom:12px}
.section-head h2{font-family:var(--display);font-size:1.65rem;margin:0;letter-spacing:-.015em}
.section-head span{font-size:.72rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:26px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;display:flex;flex-direction:column;text-decoration:none;transition:transform .18s ease,box-shadow .18s ease}
.card:hover{transform:translateY(-3px);box-shadow:0 18px 40px rgba(0,0,0,.10)}
.card .thumb{aspect-ratio:16/9;background:linear-gradient(135deg,var(--accent),var(--tint));overflow:hidden}
.card .thumb img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .35s ease}
.card:hover .thumb img{transform:scale(1.035)}
.card .body{padding:18px 20px 20px;display:flex;flex-direction:column;gap:8px;flex:1}
.card h3{font-family:var(--display);font-size:1.22rem;line-height:1.28;margin:2px 0 0;letter-spacing:-.01em}
.card p{margin:0;color:var(--muted);font-size:.92rem;line-height:1.55;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.card .meta{margin-top:auto;padding-top:12px;font-size:.72rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:flex;gap:8px;flex-wrap:wrap}
.newsband{margin:56px 0 0;background:var(--surface);border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:44px 0}
.newsband .wrap{display:flex;align-items:center;justify-content:space-between;gap:28px;flex-wrap:wrap}
.newsband h3{font-family:var(--display);font-size:1.7rem;margin:0 0 6px;letter-spacing:-.015em}
.newsband p{margin:0;color:var(--muted);font-size:.95rem;max-width:560px}
.newsform{display:flex;gap:8px;flex-wrap:wrap}
.newsform input{font:inherit;font-size:.9rem;padding:11px 14px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--ink);min-width:230px}
.newsform button{font:inherit;font-size:.85rem;font-weight:700;padding:11px 18px;border-radius:10px;border:0;background:var(--accent);color:var(--accent-ink);cursor:pointer}
footer.site{border-top:1px solid var(--border);padding:44px 0 40px;color:var(--muted);font-size:.88rem}
.footer-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:32px}
.footer-grid h4{font-family:var(--body);font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;margin:0 0 12px;color:var(--ink)}
.footer-grid a{display:block;text-decoration:none;color:var(--muted);padding:3px 0}
.footer-grid a:hover{color:var(--accent)}
.footer-brand{font-family:var(--display);font-size:1.35rem;color:var(--ink);margin-bottom:8px}
.footer-brand em{font-style:normal;color:var(--accent)}
.footer-bottom{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:34px;padding-top:18px;border-top:1px solid var(--border);font-size:.8rem}
.footer-bottom a{color:var(--muted)}
article.post{padding:44px 0 10px}
.post-wrap{max-width:780px;margin:0 auto}
.crumbs{font-size:.74rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:18px}
.crumbs a{text-decoration:none;color:var(--muted)}
.crumbs a:hover{color:var(--accent)}
article.post h1{font-family:var(--display);font-weight:700;font-size:clamp(2rem,4.6vw,3.3rem);line-height:1.08;letter-spacing:-.025em;margin:12px 0 16px}
.post-dek{font-size:1.13rem;line-height:1.6;color:var(--muted);margin:0 0 24px}
.byline{display:flex;align-items:center;gap:12px;padding:16px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);margin-bottom:26px}
.avatar{width:40px;height:40px;border-radius:50%;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;font-family:var(--display);font-weight:700;font-size:.95rem;flex:none}
.byline strong{display:block;font-size:.9rem;line-height:1.3}
.byline span{font-size:.76rem;color:var(--muted)}
.post-meta{font-size:.8rem;color:var(--muted);display:flex;gap:9px;flex-wrap:wrap;margin-bottom:22px}
.hero-img{width:100%;border-radius:var(--radius);display:block;margin:4px 0 10px;border:1px solid var(--border);aspect-ratio:16/9;object-fit:cover;background:var(--tint)}
.credit{font-size:.72rem;color:var(--muted);margin:0 0 28px;line-height:1.5}
.post-body{font-size:1.06rem;line-height:1.78}
.post-body h2{font-family:var(--display);font-weight:700;font-size:1.72rem;line-height:1.2;margin:2em 0 .55em;letter-spacing:-.015em;scroll-margin-top:24px}
.post-body h3{font-family:var(--display);font-size:1.32rem;line-height:1.3;margin:1.7em 0 .45em}
.post-body h4{font-size:1.02rem;margin:1.5em 0 .4em;text-transform:uppercase;letter-spacing:.08em}
.post-body p{margin:0 0 1.2em}
.post-body a{color:var(--accent);text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1.5px}
.post-body img{max-width:100%;height:auto;border-radius:12px;display:block;margin:1.4em auto}
.post-body figure{margin:1.5em 0}
.post-body figcaption{font-size:.78rem;color:var(--muted);text-align:center;margin-top:6px}
.post-body ul,.post-body ol{padding-left:1.35em;margin:0 0 1.25em}
.post-body li{margin-bottom:.5em}
.post-body blockquote{margin:1.5em 0;padding:14px 22px;border-left:3px solid var(--accent);background:var(--surface);color:var(--ink);border-radius:0 12px 12px 0;font-size:1.02rem}
.post-body table{width:100%;border-collapse:collapse;margin:1.5em 0;font-size:.92rem}
.post-body th,.post-body td{border:1px solid var(--border);padding:10px 12px;text-align:left;vertical-align:top}
.post-body th{background:var(--tint);font-weight:700}
.post-body hr{border:0;border-top:1px solid var(--border);margin:2em 0}
.post-body code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.86em;background:var(--tint);padding:2px 6px;border-radius:6px}
.post-body pre{background:var(--tint);padding:16px 18px;border-radius:12px;overflow:auto;font-size:.85rem;line-height:1.6}
.post-body pre code{background:none;padding:0}
.post-body iframe{max-width:100%;border:0;border-radius:12px}
.post-body .video-embed,.post-body .youtube-embed{position:relative;padding-bottom:56.25%;height:0;margin:1.5em 0;border-radius:12px;overflow:hidden;background:#000}
.post-body .video-embed iframe,.post-body .youtube-embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:0}
.post-body .toc{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px 22px;margin:1.5em 0;font-size:.94rem}
.post-body .toc ul{margin:0;padding-left:1.15em}
.post-body .key-takeaways{background:var(--tint);border:1px solid var(--border);border-left:4px solid var(--accent);border-radius:0 12px 12px 0;padding:16px 22px;margin:1.5em 0}
.share{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:30px 0 0;padding:16px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
.share strong{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-right:4px}
.share a{font-size:.78rem;font-weight:600;text-decoration:none;border:1px solid var(--border);border-radius:999px;padding:6px 13px;color:var(--muted);transition:all .15s ease}
.share a:hover{border-color:var(--accent);color:var(--accent)}
.tags{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 0}
.tags span{font-size:.72rem;font-weight:600;border:1px solid var(--border);border-radius:999px;padding:4px 11px;color:var(--muted);background:var(--surface)}
.article-bottom-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:22px;margin-top:30px}
.article-bottom-grid.single{grid-template-columns:1fr}
.authorbox{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:22px 24px;display:flex;gap:14px;align-items:flex-start}
.authorbox .avatar{width:46px;height:46px}
.authorbox h4{margin:0 0 4px;font-family:var(--display);font-size:1.15rem}
.authorbox p{margin:0;color:var(--muted);font-size:.88rem;line-height:1.55}
.disclosure-box{background:var(--surface);border:1px dashed var(--border);border-radius:var(--radius);padding:18px 20px;font-size:.8rem;color:var(--muted);line-height:1.55}
.disclosure-box strong{color:var(--ink)}
.related{padding:46px 0 20px}
.page-body{max-width:760px;margin:0 auto;padding:52px 0 30px}
.page-body h1{font-family:var(--display);font-size:clamp(2rem,4vw,3rem);line-height:1.08;letter-spacing:-.025em;margin:12px 0 18px}
.page-body p,.page-body li{font-size:1.04rem;line-height:1.75}
.page-body h2{font-family:var(--display);font-size:1.5rem;margin:1.8em 0 .5em}
.empty{padding:44px 32px;text-align:center;border:1px dashed var(--border);border-radius:var(--radius);color:var(--muted);background:var(--surface)}
.empty strong{display:block;font-family:var(--display);font-size:1.3rem;color:var(--ink);margin-bottom:6px}
/* Layout family: brutal */
.theme-brutal .hero h1{text-transform:uppercase;letter-spacing:-.01em;font-weight:400}
.theme-brutal .hero h1 em{font-style:normal;color:var(--accent)}
.theme-brutal .hero{border-bottom-width:2px;border-bottom-color:var(--ink)}
.theme-brutal .card{border-radius:4px}
.theme-brutal .card h3{text-transform:uppercase;font-weight:400;letter-spacing:.01em;line-height:1.12}
.theme-brutal .section-head h2{text-transform:uppercase;font-weight:400}
.theme-brutal .hero-feature{border-radius:4px;box-shadow:10px 10px 0 var(--accent)}
.theme-brutal .newsband h3{text-transform:uppercase;font-weight:400}
.theme-brutal .wordmark{text-transform:uppercase;letter-spacing:.02em}
/* Layout family: luxe */
.theme-luxe .hero h1{font-weight:600;letter-spacing:-.015em}
.theme-luxe .hero{padding-top:72px}
.theme-luxe .card{border-radius:4px;border-color:var(--border)}
.theme-luxe .hero-feature{border-radius:4px}
.theme-luxe .hero-img{border-radius:4px}
.theme-luxe .post-body h2{font-weight:600}
.theme-luxe .newsband{background:var(--tint);border-color:var(--border)}
.theme-luxe .section-head{border-bottom:0;justify-content:center;text-align:center}
.theme-luxe .section-head span{display:none}
.theme-luxe .section-head h2{font-size:1.9rem;font-weight:600}
.theme-luxe .grid{grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
.theme-luxe .card .body{text-align:center;padding:20px 22px 24px}
.theme-luxe .card .meta{justify-content:center}
/* Layout family: broadsheet */
.theme-broadsheet .hero-grid{grid-template-columns:1fr;gap:28px;align-items:start}
.theme-broadsheet .hero h1{font-size:clamp(2.6rem,6vw,4.4rem);font-weight:700}
.theme-broadsheet .hero-feature{flex-direction:row;border-radius:6px;box-shadow:none}
.theme-broadsheet .hero-feature .thumb{flex:1 1 52%;aspect-ratio:auto;min-height:260px}
.theme-broadsheet .hero-feature .body{flex:1 1 48%;padding:28px 30px;display:flex;flex-direction:column;justify-content:center}
.theme-broadsheet .card{border-radius:6px;box-shadow:none}
.theme-broadsheet .card:hover{box-shadow:0 10px 24px rgba(0,0,0,.08)}
.theme-broadsheet .section-head{border-bottom:2px solid var(--ink)}
.theme-broadsheet .section-head h2{font-size:1.35rem;text-transform:uppercase;letter-spacing:.06em}
.theme-broadsheet .masthead{border-bottom:2px solid var(--ink)}
.theme-broadsheet .newsband{background:var(--tint)}
/* Layout family: tech */
.theme-tech .hero h1{letter-spacing:-.035em}
.theme-tech .hero-feature{box-shadow:0 0 0 1px var(--border),0 24px 60px rgba(0,0,0,.4)}
.theme-tech .card .thumb{background:linear-gradient(135deg,var(--tint),var(--accent))}
.theme-tech .post-body a{text-decoration:none;border-bottom:1px solid var(--accent)}
.theme-tech .section-head{border-bottom-color:var(--border)}
.theme-tech .card:hover{box-shadow:0 0 0 1px var(--accent),0 18px 40px rgba(0,0,0,.35)}
/* Layout family: calm */
.theme-calm .hero{text-align:left}
.theme-calm .hero h1{font-weight:600;letter-spacing:-.02em}
.theme-calm .card{border-radius:16px}
.theme-calm .hero-feature{border-radius:16px;box-shadow:none}
.theme-calm .section-head{border-bottom:0;padding-bottom:4px}
.theme-calm .section-head h2{font-weight:600}
.theme-calm .newsband{background:var(--tint)}
.theme-calm .post-body h2{font-weight:600}
/* Layout family: warm */
.theme-warm .hero h1{font-weight:700}
.theme-warm .hero-feature .body{padding:24px}
.theme-warm .section-head{border-bottom:0}
.theme-warm .section-head h2{font-size:1.8rem}
.theme-warm .card{border-radius:10px}
.theme-warm .hero-img{border-radius:10px}
.theme-warm .newsband{background:var(--tint)}
.theme-warm .post-body{font-size:1.08rem}
/* Layout family: editorial */
.theme-editorial .hero h1{font-weight:400}
.theme-editorial .hero h1 em{font-style:italic;color:var(--accent)}
.theme-editorial .card{border-radius:8px;box-shadow:none}
.theme-editorial .card:hover{box-shadow:0 14px 32px rgba(0,0,0,.09)}
.theme-editorial .hero-feature{border-radius:8px}
.theme-editorial .hero-img{border-radius:8px}
.theme-editorial .section-head h2{font-weight:400;font-size:1.8rem}
@media(max-width:900px){.hero-grid{grid-template-columns:1fr;gap:30px}.footer-grid{grid-template-columns:1fr 1fr}.article-bottom-grid{grid-template-columns:1fr}}
@media(max-width:700px){.theme-broadsheet .hero-feature{flex-direction:column}.theme-broadsheet .hero-feature .thumb{aspect-ratio:16/9;min-height:0}}
@media(max-width:640px){.wrap{padding:0 18px}.masthead .wrap{min-height:62px}.mastnav{gap:12px}.mastnav a:not(.nav-cta){display:none}.hero{padding:44px 0 34px}.grid{grid-template-columns:1fr}.footer-grid{grid-template-columns:1fr}.post-body{font-size:1rem}}
::selection{background:var(--accent);color:var(--accent-ink)}
.hero{background:linear-gradient(180deg,var(--tint) 0%,transparent 68%)}
.hero .wrap{position:relative;z-index:1}
.hero-motif{position:absolute;right:-50px;top:-40px;width:560px;max-width:58%;height:calc(100% + 80px);opacity:.2;pointer-events:none;z-index:0}
.thumb.art{display:grid;place-items:center}
.thumb.art .art-svg{width:100%;height:100%;display:block}
.hero-art{width:100%;border-radius:var(--radius);overflow:hidden;border:1px solid var(--border);margin:4px 0 10px;aspect-ratio:16/7;background:var(--tint)}
.hero-art .art-svg{width:100%;height:100%;display:block}
.card .thumb{position:relative}
.card{border-radius:var(--radius);box-shadow:0 1px 0 rgba(0,0,0,.02),0 8px 24px rgba(0,0,0,.04)}
.card:hover{box-shadow:0 22px 48px rgba(0,0,0,.13)}
.card .body{padding:20px 22px 22px}
.card h3{transition:color .18s ease}
.card:hover h3{color:var(--accent)}
.pill{box-shadow:0 4px 14px color-mix(in srgb,var(--accent) 34%,transparent)}
.hero-topics span{transition:border-color .15s ease,color .15s ease}
.hero-topics span:hover{border-color:var(--accent);color:var(--accent)}
.newsband{position:relative;overflow:hidden}
.newsband::before{content:"";position:absolute;right:-80px;top:-80px;width:260px;height:260px;border-radius:50%;background:var(--accent);opacity:.08;pointer-events:none}
.newsform button{transition:transform .15s ease,filter .15s ease}
.newsform button:hover{transform:translateY(-1px);filter:brightness(1.06)}
.newsform input:focus{outline:2px solid var(--accent);outline-offset:1px}
.hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important}
.formnote{margin:10px 0 0;font-size:.88rem;line-height:1.5;max-width:520px}
.formnote.ok{color:var(--accent)}
.formnote.err{color:#ff7a7a}
.contactform{display:grid;gap:12px;max-width:640px;margin:22px 0 8px}
.contactform label{display:grid;gap:6px;font-size:.82rem;font-weight:600;letter-spacing:.02em;color:var(--muted)}
.contactform input,.contactform select,.contactform textarea{font:inherit;font-size:.95rem;padding:11px 13px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--ink);width:100%;box-sizing:border-box}
.contactform textarea{min-height:150px;resize:vertical}
.contactform button{font:inherit;font-size:.9rem;font-weight:700;padding:12px 22px;border-radius:10px;border:0;background:var(--accent);color:var(--accent-ink);cursor:pointer;justify-self:start}
.contactform input:focus,.contactform select:focus,.contactform textarea:focus{outline:2px solid var(--accent);outline-offset:1px}
.page-body .cta-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}
.page-body .cta-row a{display:inline-block;font-weight:700;padding:11px 20px;border-radius:10px;background:var(--accent);color:var(--accent-ink);text-decoration:none}
.mastnav a{position:relative}
.mastnav a:not(.nav-cta)::after{content:"";position:absolute;left:0;right:100%;bottom:-4px;height:2px;background:var(--accent);transition:right .2s ease}
.mastnav a:not(.nav-cta):hover::after{right:0}
.theme-luxe .hero{background:radial-gradient(ellipse at 80% 10%,color-mix(in srgb,var(--accent) 16%,transparent),transparent 58%),linear-gradient(180deg,var(--tint),transparent 75%)}
.theme-luxe .hero-feature{box-shadow:0 26px 60px color-mix(in srgb,var(--accent) 18%,transparent)}
.theme-luxe .card{border-radius:10px}
.theme-luxe .card .thumb{border-bottom:1px solid var(--border)}
.theme-luxe .hero h1 em{font-style:italic}
.theme-brutal .hero{background:linear-gradient(180deg,var(--tint),transparent 70%)}
.theme-brutal .hero-motif{opacity:.28}
.theme-warm .hero{background:radial-gradient(ellipse at 15% 20%,color-mix(in srgb,var(--accent) 14%,transparent),transparent 55%),linear-gradient(180deg,var(--tint),transparent 75%)}
.theme-tech .hero-motif{opacity:.3}
.theme-calm .hero{background:radial-gradient(ellipse at 85% 15%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 55%),linear-gradient(180deg,var(--tint),transparent 75%)}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;
}

function fontLinks(site) {
  if (!site.googleFonts) return '';
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?${site.googleFonts}&display=swap" rel="stylesheet">`;
}

// Normalises a routing context. `basePath` is '' on a custom domain and
// '/<slug>' on the shared preview host.
export function makeCtx(site, ctx) {
  const basePath = ctx && typeof ctx.basePath === 'string' ? ctx.basePath : `/${site.slug}`;
  const origin = String((ctx && ctx.origin) || `https://${PUBLIC_HOST()}`).replace(/\/+$/, '');
  return { basePath, origin };
}

export function pathFor(ctx, suffix = '') {
  const joined = `${ctx.basePath}${suffix}`;
  return joined || '/';
}

export function siteUrl(site, suffix = '', ctx) {
  const c = makeCtx(site, ctx);
  return `${c.origin}${pathFor(c, suffix)}`;
}

function adsenseHead(site) {
  const m = site.monetization || {};
  const client = String(m.adsenseClient || '').trim();
  if (!m.enabled || !/^ca-pub-\d{16}$/.test(client)) return '';
  return `<meta name="google-adsense-account" content="${escapeHtml(client)}"><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${escapeHtml(client)}" crossorigin="anonymous"></script>`;
}

function shell(site, { title, description, body, canonical, image, type = 'website', jsonLd, ctx }) {
  const c = makeCtx(site, ctx);
  const canonicalUrl = canonical ? `${c.origin}${canonical}` : '';
  const home = pathFor(c);
  const homeAnchor = `${home === '/' ? '/' : home}#`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">` : ''}
<meta property="og:site_name" content="${escapeHtml(site.name)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="${type}">
${canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">` : ''}
${image ? `<meta property="og:image" content="${escapeHtml(image)}"><meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<meta name="theme-color" content="${escapeHtml(site.palette.bg)}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='${site.palette.ink}'/><text x='32' y='44' font-family='Georgia,serif' font-size='34' font-weight='700' text-anchor='middle' fill='${site.palette.accent}'>${site.name[0]}</text></svg>`)}">
${fontLinks(site)}
${adsenseHead(site)}
<style>${siteCss(site)}</style>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="theme-${site.layout} layout-${site.layout}">
<header class="masthead"><div class="wrap">
  <a class="wordmark" href="${escapeHtml(home)}">${accentWord(site.name)}</a>
  <nav class="mastnav" aria-label="Primary">
    <a href="${escapeHtml(homeAnchor)}latest">Latest</a>
    <a href="${escapeHtml(pathFor(c, '/about'))}">About</a>
    <a href="${escapeHtml(pathFor(c, '/contact'))}">Contact</a>
    <a class="nav-cta" href="${escapeHtml(homeAnchor)}newsletter">Newsletter</a>
  </nav>
</div></header>
${body}
<footer class="site"><div class="wrap">
  <div class="footer-grid">
    <div>
      <div class="footer-brand">${accentWord(site.name)}</div>
      <p style="margin:0;max-width:360px;line-height:1.6">${escapeHtml(site.description)}</p>
    </div>
    <div>
      <h4>Topics</h4>
      ${(site.topics || []).map((t) => `<a href="${escapeHtml(homeAnchor)}latest">${escapeHtml(t)}</a>`).join('')}
    </div>
    <div>
      <h4>Publication</h4>
      <a href="${escapeHtml(pathFor(c, '/about'))}">About ${escapeHtml(site.name)}</a>
      <a href="${escapeHtml(pathFor(c, '/contact'))}">Contact</a>
      <a href="${escapeHtml(pathFor(c, '/privacy'))}">Privacy &amp; disclosures</a>
      <a href="${escapeHtml(pathFor(c, '/advertise'))}">Advertise</a>
      <a href="${escapeHtml(homeAnchor)}newsletter">Newsletter</a>
    </div>
  </div>
  <div class="footer-bottom">
    <span>© ${new Date().getFullYear()} ${escapeHtml(site.name)}. All rights reserved.</span>
    <span>Editorial desk: ${escapeHtml(site.desk || site.name)}</span>
  </div>
</div></footer>
</body>
</html>`;
}

function cardHtml(site, post, ctx) {
  const c = makeCtx(site, ctx);
  const href = pathFor(c, `/posts/${post.slug}`);
  const img = post.image
    ? `<div class="thumb"><img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt || post.title)}" loading="lazy" decoding="async"></div>`
    : `<div class="thumb art">${renderCategoryArt(site)}</div>`;
  return `<a class="card" href="${escapeHtml(href)}">
  ${img}
  <div class="body">
    <span class="eyebrow">${escapeHtml(site.category)}</span>
    <h3>${escapeHtml(post.title)}</h3>
    <p>${escapeHtml(excerptOf(post, 150))}</p>
    <span class="meta"><span>${escapeHtml(formatDate(post.publishedAt))}</span><span>·</span><span>${readingMinutes(post)} min read</span></span>
  </div>
</a>`;
}

function formNote(flash, okText, errText) {
  if (flash === 'subscribed' || flash === 'contact_sent') {
    return `<p class="formnote ok" role="status">${escapeHtml(okText)}</p>`;
  }
  if (flash === 'subscribe_error' || flash === 'contact_error') {
    return `<p class="formnote err" role="status">${escapeHtml(errText)}</p>`;
  }
  return '';
}

function newsletterBand(site, ctx) {
  const c = makeCtx(site, ctx);
  const flash = ctx && ctx.flash;
  const note = formNote(
    flash,
    `You're on the ${site.name} newsletter list. Watch your inbox for the next issue.`,
    `That email didn't go through. Check the address and try again.`
  );
  return `<section class="newsband" id="newsletter"><div class="wrap">
  <div>
    <span class="eyebrow">Newsletter</span>
    <h3>${escapeHtml(site.tagline)}</h3>
    <p>${escapeHtml(site.newsletter || `Get ${site.name}'s best stories in your inbox.`)}</p>
  </div>
  <div class="newsform-wrap">
  <form class="newsform" action="${escapeHtml(pathFor(c, '/api/subscribe'))}" method="post">
    <input type="email" name="email" placeholder="you@example.com" aria-label="Email address" required autocomplete="email">
    <input class="hp" type="text" name="company" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit">Subscribe</button>
  </form>
  ${note}
  </div>
</div></section>`;
}

export function renderNetworkIndex(sites) {
  const cards = sites
    .map(
      (s) => `<a class="card" style="--accent:${s.palette.accent};--border:${s.palette.border};--surface:${s.palette.surface};--ink:${s.palette.ink};--muted:${s.palette.muted};--display:${s.displayFont};--body:${s.bodyFont};background:${s.palette.bg}" href="/${s.slug}">
  <div class="body" style="padding:26px">
    <span class="eyebrow" style="color:${s.palette.accent}">${escapeHtml(s.category)}</span>
    <h3 style="font-family:${s.displayFont};color:${s.palette.ink};font-size:1.45rem;line-height:1.15;margin:10px 0 0">${escapeHtml(s.name)}</h3>
    <p style="color:${s.palette.muted}">${escapeHtml(s.tagline)}</p>
    <span class="meta" style="color:${s.palette.muted};font-family:${s.bodyFont}">/${escapeHtml(s.slug)} →</span>
  </div>
</a>`
    )
    .join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Niche Network — ${sites.length} independent publications</title><meta name="description" content="A network of independent niche publications."><style>body{margin:0;background:#0b0c0f;color:#eef0f4;font-family:'Inter','Segoe UI',system-ui,sans-serif}.wrap{max-width:1160px;margin:0 auto;padding:56px 24px}h1{font-size:clamp(2.1rem,4.4vw,3.2rem);letter-spacing:-.035em;line-height:1.05;margin:0 0 12px}p.lede{color:#9aa3b2;max-width:640px;margin:0 0 38px;line-height:1.65}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:20px}.card{border-radius:14px;overflow:hidden;text-decoration:none;border:1px solid #222733;display:flex;transition:transform .15s ease,border-color .15s ease}.card:hover{transform:translateY(-2px);border-color:#3a4254}.card .body{display:flex;flex-direction:column;gap:8px;flex:1}.eyebrow{font-size:.68rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase}.card p{margin:0;font-size:.92rem;line-height:1.55}.card .meta{margin-top:auto;padding-top:12px;font-size:.74rem;font-weight:600}</style></head><body><div class="wrap"><p style="font-family:ui-monospace,Menlo,monospace;font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:#9aa3b2">Independent niche publications</p><h1>${sites.length} publications. One standard of craft.</h1><p class="lede">Each title is an independent editorial site with its own voice, design and archive. Pick a publication to start reading.</p><div class="grid">${cards}</div></div></body></html>`;
}

export function renderSiteHome(site, posts, ctx) {
  const c = makeCtx(site, ctx);
  const published = posts.filter((p) => p.status !== 'draft');
  const featured = published[0];
  const rest = published.slice(1);
  const home = pathFor(c);

  const heroFeature = featured
    ? `<a class="hero-feature" href="${escapeHtml(pathFor(c, `/posts/${featured.slug}`))}">
  <div class="thumb${featured.image ? '' : ' art'}">${featured.image ? `<img src="${escapeHtml(featured.image)}" alt="${escapeHtml(featured.imageAlt || featured.title)}" decoding="async">` : renderCategoryArt(site)}</div>
  <div class="body">
    <span class="eyebrow" style="color:var(--accent)">Featured · ${escapeHtml(site.category)}</span>
    <h3>${escapeHtml(featured.title)}</h3>
    <p>${escapeHtml(excerptOf(featured, 170))}</p>
    <span class="meta">${escapeHtml(formatDate(featured.publishedAt))} · ${readingMinutes(featured)} min read</span>
  </div>
</a>`
    : `<div class="hero-feature"><div class="thumb art">${renderCategoryArt(site)}</div><div class="body" style="padding:34px">
  <span class="eyebrow" style="color:var(--accent)">${escapeHtml(site.category)}</span>
  <h3>${escapeHtml(site.tagline)}</h3>
  <p>${escapeHtml(site.description)}</p>
  <span class="meta">New articles publish here regularly</span>
</div></div>`;

  const latest = rest.length
    ? `<section class="section" id="latest"><div class="wrap">
  <div class="section-head"><h2>Latest stories</h2><span>${published.length} article${published.length === 1 ? '' : 's'}</span></div>
  <div class="grid">${rest.map((p) => cardHtml(site, p, ctx)).join('\n')}</div>
</div></section>`
    : featured
      ? ''
      : `<section class="section" id="latest"><div class="wrap">
  <div class="section-head"><h2>Latest stories</h2><span>0 articles</span></div>
  <div class="empty"><strong>Fresh stories are on the way.</strong>${escapeHtml(site.name)} is preparing its first features on ${escapeHtml((site.topics || []).slice(0, 3).join(', '))}.</div>
</div></section>`;

  const body = `
<section class="hero">${renderCategoryArt(site, { variant: 'ambient' })}<div class="wrap"><div class="hero-grid">
  <div>
    <span class="eyebrow">${escapeHtml(site.desk || site.name)} · Independent publication</span>
    <h1>${accentWord(site.name)}</h1>
    <p class="lede">${escapeHtml(site.tagline)} ${escapeHtml(site.description)}</p>
    <div class="hero-topics">${(site.topics || []).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>
  </div>
  ${heroFeature}
</div></div></section>
${latest}
${newsletterBand(site, ctx)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.name,
    description: site.description,
    url: `${c.origin}${home}`,
    publisher: { '@type': 'Organization', name: site.name },
  };
  return shell(site, {
    title: `${site.name} — ${site.tagline}`,
    description: site.description,
    body,
    canonical: home,
    jsonLd,
    ctx,
  });
}

export function renderPost(site, post, related, ctx) {
  const c = makeCtx(site, ctx);
  const title = `${post.title} — ${site.name}`;
  const description = post.excerpt || excerptOf(post, 155) || site.description;
  const author = post.authorName || site.desk || site.name;
  const mins = readingMinutes(post);
  const canonicalPath = pathFor(c, `/posts/${post.slug}`);
  const canonicalUrl = `${c.origin}${canonicalPath}`;
  const shareUrl = encodeURIComponent(canonicalUrl);
  const shareTitle = encodeURIComponent(post.title);

  const hero = post.image
    ? `<figure style="margin:0"><img class="hero-img" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt || post.title)}"><figcaption class="credit">${escapeHtml(post.imageAttribution || '')}</figcaption></figure>`
    : `<div class="hero-art">${renderCategoryArt(site)}</div>`;
  const tags = Array.isArray(post.tags) && post.tags.length
    ? `<div class="tags">${post.tags.slice(0, 8).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  const disclosure = disclosureBox(site, post, c);
  const relatedHtml = related.length
    ? `<section class="related"><div class="wrap"><div class="section-head"><h2>More from ${escapeHtml(site.name)}</h2><span>Related reading</span></div><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">${related
        .map((p) => cardHtml(site, p, ctx))
        .join('\n')}</div></div></section>`
    : '';

  const body = `
<article class="post"><div class="wrap"><div class="post-wrap">
  <div class="crumbs"><a href="${escapeHtml(pathFor(c))}">${escapeHtml(site.name)}</a> / ${escapeHtml(site.category)}</div>
  <span class="pill">${escapeHtml(site.category)}</span>
  <h1>${escapeHtml(post.title)}</h1>
  ${post.excerpt ? `<p class="post-dek">${escapeHtml(post.excerpt)}</p>` : ''}
  <div class="byline">
    <span class="avatar">${escapeHtml(initials(author))}</span>
    <div><strong>${escapeHtml(author)}</strong><span>${escapeHtml(formatDate(post.publishedAt))} · ${mins} min read</span></div>
  </div>
  ${hero}
  <div class="post-body">${sanitizeHtml(post.html || `<p>${escapeHtml(post.excerpt || '')}</p>`)}</div>
  ${tags}
  <div class="share">
    <strong>Share</strong>
    <a href="https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}" rel="noopener" target="_blank">X / Twitter</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" rel="noopener" target="_blank">Facebook</a>
    <a href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" rel="noopener" target="_blank">LinkedIn</a>
    <a href="https://api.whatsapp.com/send?text=${shareTitle}%20${shareUrl}" rel="noopener" target="_blank">WhatsApp</a>
  </div>
  <div class="article-bottom-grid${disclosure ? '' : ' single'}">
    <div class="authorbox">
      <span class="avatar">${escapeHtml(initials(author))}</span>
      <div>
        <h4>${escapeHtml(author)}</h4>
        <p>Reporting and editing from the ${escapeHtml(author)}. Covering ${escapeHtml((site.topics || []).slice(0, 3).join(', '))} with a practical, reader-first approach.</p>
      </div>
    </div>
${disclosure}
  </div>
</div></div></article>
${relatedHtml}
${newsletterBand(site, ctx)}`;

  const articleNode = {
    '@type': 'Article',
    headline: post.title,
    description,
    image: post.image ? [post.image] : undefined,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    author: { '@type': 'Organization', name: author },
    publisher: { '@type': 'Organization', name: site.name },
    mainEntityOfPage: canonicalUrl,
    wordCount: String(post.html || post.markdown || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length,
  };
  const faqItems = extractFaqItems(post);
  const faqNode = faqItems.length
    ? {
        '@type': 'FAQPage',
        mainEntity: faqItems.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      }
    : null;
  const jsonLd = faqNode
    ? { '@context': 'https://schema.org', '@graph': [articleNode, faqNode] }
    : { '@context': 'https://schema.org', ...articleNode };
  return shell(site, {
    title,
    description,
    body,
    canonical: canonicalPath,
    image: post.image || '',
    type: 'article',
    jsonLd,
    ctx,
  });
}

const STATIC_PAGES = {
  about: {
    title: 'About',
    render: (site) => `
      <span class="pill">${escapeHtml(site.category)}</span>
      <h1>About ${escapeHtml(site.name)}</h1>
      <p>${escapeHtml(site.name)} is an independent publication covering ${escapeHtml((site.topics || []).join(', '))}. ${escapeHtml(site.description)}</p>
      <h2>What we publish</h2>
      <p>Every feature is written for readers who want practical answers, not filler. Our editorial desk — ${escapeHtml(site.desk || site.name)} — commissions explainers, guides, comparisons and analysis that hold up after the headline.</p>
      <h2>How we work</h2>
      <p>Stories are researched against primary sources, reviewed for accuracy before publication, and corrected promptly when something changes. When we use third-party imagery, we credit it and respect its license. When an article contains an affiliate link or sponsored placement, we say so in the article.</p>
      <h2>Editorial standards</h2>
      <p>We keep advertising and editorial judgment separate. Partners do not review or approve articles, and sponsorship never guarantees a recommendation. If you spot an error, contact the desk and we will investigate.</p>`,
  },
  contact: {
    title: 'Contact',
    render: (site, ctx) => {
      const c = makeCtx(site, ctx);
      const flash = ctx && ctx.flash;
      const note = formNote(
        flash,
        `Message received. The ${site.desk || site.name} will reply to the email you gave us.`,
        `Your message didn't send. Check the name, email and message fields and try again.`
      );
      return `
      <span class="pill">${escapeHtml(site.category)}</span>
      <h1>Contact ${escapeHtml(site.name)}</h1>
      <p>Questions, corrections, story tips, partnerships and licensing requests all go to the ${escapeHtml(site.desk || site.name)}. Use the form below and we will reply by email.</p>
      <h2>Editorial</h2>
      <p>For corrections or feedback on a published story, include the article title and URL so the desk can respond quickly.</p>
      <h2>Partnerships</h2>
      <p>For sponsorship, affiliate programmes or brand collaborations, tell us the product, the audience you want to reach and the timing. We review every request for fit with our readers before agreeing to anything. See <a href="${escapeHtml(pathFor(c, '/advertise'))}">advertise &amp; partner</a> for formats.</p>
      <h2 id="contact-form">Send a message</h2>
      <form class="contactform" action="${escapeHtml(pathFor(c, '/api/contact'))}" method="post">
        <input class="hp" type="text" name="company" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label>Your name<input type="text" name="name" required maxlength="120" autocomplete="name"></label>
        <label>Email<input type="email" name="email" required maxlength="254" autocomplete="email"></label>
        <label>Topic
          <select name="topic">
            <option>Editorial correction</option>
            <option>Story tip</option>
            <option>Partnership / sponsorship</option>
            <option>Privacy request</option>
            <option>General</option>
          </select>
        </label>
        <label>Message<textarea name="message" required minlength="10" maxlength="4000"></textarea></label>
        <button type="submit">Send message</button>
        ${note}
      </form>
      <h2>Newsletter</h2>
      <p>${escapeHtml(site.newsletter || `Subscribe to ${site.name}'s newsletter from the home page.`)}</p>`;
    },
  },
  advertise: {
    title: 'Advertise',
    render: (site, ctx) => {
      const c = makeCtx(site, ctx);
      const topics = (site.topics || []).slice(0, 4).join(', ');
      return `
      <span class="pill">${escapeHtml(site.category)}</span>
      <h1>Advertise or partner with ${escapeHtml(site.name)}</h1>
      <p>${escapeHtml(site.name)} works with a small number of brands and operators whose products are genuinely useful to readers interested in ${escapeHtml(topics || site.category.toLowerCase())}. We do not publish paid content that does not fit the editorial desk.</p>
      <h2>Ways to work together</h2>
      <ul>
        <li><strong>Sponsored article</strong> — a clearly labelled feature on one topic, written and edited by the ${escapeHtml(site.desk || site.name)} and marked as sponsored.</li>
        <li><strong>Newsletter sponsorship</strong> — a short, labelled placement in an upcoming issue of the ${escapeHtml(site.name)} newsletter.</li>
        <li><strong>Display placement</strong> — site-wide display inventory when the publication's ad network is switched on.</li>
        <li><strong>Affiliate partnership</strong> — a tracked link or programme integrated into relevant articles, disclosed in the article and on the privacy page.</li>
      </ul>
      <h2>How we keep it honest</h2>
      <ul>
        <li>Sponsorship is labelled in the article and never guarantees a recommendation, a review score or an endorsement.</li>
        <li>Partners do not review or approve articles before publication.</li>
        <li>Affiliate links are disclosed when they appear; if a reader buys through one we may earn a commission at no extra cost to them.</li>
        <li>We do not publish invented traffic numbers or audience claims. Ask for the current media-kit details in your inquiry.</li>
      </ul>
      <h2>How to start</h2>
      <ol>
        <li>Send the product, the audience you want to reach and your timing through the contact form with the topic <em>Partnership / sponsorship</em>.</li>
        <li>We review the fit with our readers and reply with available formats and scheduling.</li>
        <li>If it is a fit, we agree the brief, publish with the required disclosure, and share the live link.</li>
      </ol>
      <div class="cta-row">
        <a href="${escapeHtml(pathFor(c, '/contact'))}">Send a partnership inquiry</a>
      </div>
      <h2>Editorial contact</h2>
      <p>Corrections, tips and privacy requests use the same <a href="${escapeHtml(pathFor(c, '/contact'))}">contact form</a>. Our disclosure policy is on the <a href="${escapeHtml(pathFor(c, '/privacy'))}">privacy &amp; disclosures page</a>.</p>`;
    },
  },
  privacy: {
    title: 'Privacy & disclosures',
    render: (site) => `
      <span class="pill">${escapeHtml(site.category)}</span>
      <h1>Privacy &amp; disclosures</h1>
      <p>This page explains how ${escapeHtml(site.name)} handles reader data and how we disclose commercial relationships.</p>
      <h2>Information we collect</h2>
      <p>We collect only the information you choose to give us — for example, an email address when you subscribe to the newsletter — plus aggregate, privacy-respecting analytics about how pages are used.</p>
      <h2>How we use it</h2>
      <p>Email addresses are used to deliver the newsletter you requested. You can unsubscribe at any time using the link in any email. We do not sell reader data.</p>
      <h2>Advertising &amp; affiliate disclosure</h2>
      <p>Some articles contain affiliate links. If you buy through them we may earn a commission at no extra cost to you. Sponsored content is labelled. Recommendations are made for relevance to our readers and are never guaranteed by payment.</p>
      <h2>Image credits</h2>
      <p>Third-party images are credited in the article caption. Open-license imagery is used under the terms of its license.</p>
      <h2>Contact</h2>
      <p>Privacy requests can be sent to the ${escapeHtml(site.desk || site.name)} via the contact page.</p>`,
  },
};

export function renderStaticPage(site, pageKey, ctx) {
  const page = STATIC_PAGES[pageKey];
  if (!page) return null;
  const c = makeCtx(site, ctx);
  const description = `${page.title} — ${site.name}`;
  const body = `<main class="page-body wrap">${page.render(site, ctx)}</main>${newsletterBand(site, ctx)}`;
  const canonicalPath = pathFor(c, `/${pageKey}`);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `${page.title} — ${site.name}`,
    url: `${c.origin}${canonicalPath}`,
    isPartOf: { '@type': 'WebSite', name: site.name, url: `${c.origin}${pathFor(c)}` },
  };
  return shell(site, {
    title: `${page.title} — ${site.name}`,
    description,
    body,
    canonical: canonicalPath,
    jsonLd,
    ctx,
  });
}

export function renderNotFound(message, ctx) {
  const c = ctx && typeof ctx.basePath === 'string' ? ctx : null;
  const backHref = c ? (c.basePath || '/') : '/';
  const backLabel = c && c.siteName ? `Back to ${escapeHtml(c.siteName)}` : 'Browse the publications';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><style>body{margin:0;background:#0b0c0f;color:#eef0f4;font-family:'Inter','Segoe UI',system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}main{max-width:560px;padding:32px;text-align:center}a{color:#8f6bff;font-weight:600}h1{font-size:2rem;margin:0 0 8px}</style></head><body><main><h1>Not found</h1><p>${escapeHtml(message || 'That page does not exist.')}</p><p><a href="${escapeHtml(backHref)}">${backLabel}</a></p></main></body></html>`;
}
