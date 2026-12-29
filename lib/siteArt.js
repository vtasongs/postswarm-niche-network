// Decorative editorial artwork per niche. Used as a visual fallback when an
// article has no licensed lead image, and as an ambient motif behind the hero.
// Pure inline SVG so it ships with zero extra requests and inherits each
// publication's palette.

function sparkle(x, y, s, fill, opacity = 0.85) {
  return `<path d="M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z" fill="${fill}" opacity="${opacity}"/>`;
}

function flower(cx, cy, r, petal, center) {
  let petals = '';
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const px = cx + Math.cos(a) * r * 0.62;
    const py = cy + Math.sin(a) * r * 0.62;
    petals += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(r * 0.48).toFixed(1)}" ry="${(r * 0.3).toFixed(1)}" transform="rotate(${(a * 180 / Math.PI).toFixed(0)} ${px.toFixed(1)} ${py.toFixed(1)})" fill="${petal}" opacity="0.9"/>`;
  }
  return `${petals}<circle cx="${cx}" cy="${cy}" r="${(r * 0.26).toFixed(1)}" fill="${center}"/>`;
}

function leaf(cx, cy, s, rot, fill, opacity = 0.85) {
  return `<path d="M0 0 C${s * 0.5} ${-s} ${s * 1.5} ${-s} ${s * 2} 0 C${s * 1.5} ${s * 0.55} ${s * 0.5} ${s * 0.55} 0 0Z" transform="translate(${cx} ${cy}) rotate(${rot})" fill="${fill}" opacity="${opacity}"/>`;
}

function motif(slug, p) {
  const a = p.accent;
  const t = p.tint;
  const ink = p.ink;
  const soft = p.muted;
  switch (slug) {
    case 'beauty':
      return `${flower(120, 110, 62, a, '#fff8f2')}${flower(250, 190, 46, '#f3b6c9', '#fff8f2')}${flower(60, 230, 34, '#f7c9b6', '#fff8f2')}${leaf(200, 240, 46, -25, '#9fbf8f', 0.7)}${leaf(90, 175, 34, 160, '#b8cdb0', 0.75)}${sparkle(320, 80, 12, a)}${sparkle(350, 160, 7, a, 0.7)}${sparkle(180, 50, 8, a, 0.6)}${sparkle(30, 70, 6, soft, 0.5)}`;
    case 'fashion':
      return `<circle cx="190" cy="140" r="108" fill="${t}" opacity="0.55"/><path d="M120 90 L190 130 L260 90" fill="none" stroke="${a}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M190 126 L190 250 M120 86 C140 60 240 60 260 86" fill="none" stroke="${a}" stroke-width="7" stroke-linecap="round"/><path d="M156 176 L224 176 L244 250 L136 250Z" fill="${a}" opacity="0.9"/>${sparkle(320, 100, 14, a)}${sparkle(70, 190, 10, a, 0.7)}${sparkle(300, 220, 8, soft, 0.6)}`;
    case 'finance':
      return `<rect x="60" y="160" width="42" height="90" rx="8" fill="${a}" opacity="0.45"/><rect x="116" y="120" width="42" height="130" rx="8" fill="${a}" opacity="0.65"/><rect x="172" y="88" width="42" height="162" rx="8" fill="${a}" opacity="0.85"/><rect x="228" y="52" width="42" height="198" rx="8" fill="${a}"/><path d="M70 120 L140 80 L196 102 L262 34" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M236 32 L264 30 L262 58" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="310" cy="170" r="26" fill="none" stroke="${a}" stroke-width="6"/><path d="M310 158 L310 182 M303 165 L310 160 L317 165" stroke="${a}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    case 'tech':
      return `<rect x="88" y="70" width="190" height="124" rx="14" fill="none" stroke="${a}" stroke-width="6"/><rect x="130" y="106" width="66" height="42" rx="8" fill="${a}" opacity="0.85"/><path d="M118 194 L118 232 M150 194 L150 232 M186 194 L186 232 M218 194 L218 232 M250 194 L250 232" stroke="${a}" stroke-width="6" stroke-linecap="round"/><path d="M60 92 L88 92 M60 132 L88 132 M278 132 L306 132 M278 176 L306 176" stroke="${soft}" stroke-width="6" stroke-linecap="round"/><circle cx="60" cy="92" r="7" fill="${a}"/><circle cx="60" cy="132" r="7" fill="${a}"/><circle cx="306" cy="132" r="7" fill="${a}"/><circle cx="306" cy="176" r="7" fill="${a}"/>${sparkle(320, 62, 11, a, 0.7)}`;
    case 'fitness':
      return `<g stroke="${a}" stroke-width="16" stroke-linecap="round"><path d="M120 110 L120 210"/><path d="M240 110 L240 210"/><path d="M92 130 L92 190"/><path d="M268 130 L268 190"/><path d="M120 160 L240 160"/></g><circle cx="320" cy="90" r="26" fill="none" stroke="${soft}" stroke-width="8" opacity="0.6"/>${sparkle(70, 70, 12, a, 0.7)}`;
    case 'health':
    case 'home':
    case 'agriculture':
      return `${leaf(120, 230, 78, -50, a, 0.9)}${leaf(150, 210, 74, -10, a, 0.7)}${leaf(170, 190, 60, 35, '#7fae86', 0.7)}<circle cx="250" cy="90" r="44" fill="${a}" opacity="0.25"/><circle cx="250" cy="90" r="26" fill="${a}" opacity="0.85"/>${sparkle(320, 180, 9, a, 0.5)}`;
    case 'food':
      return `<circle cx="180" cy="150" r="86" fill="none" stroke="${a}" stroke-width="8"/><circle cx="180" cy="150" r="54" fill="${t}" stroke="${a}" stroke-width="5" opacity="0.85"/><path d="M300 60 L300 150 C300 170 280 170 280 150 L280 60 M290 60 L290 240 M74 60 L74 120 C74 140 102 140 102 120 L102 60 M88 60 L88 240" fill="none" stroke="${soft}" stroke-width="7" stroke-linecap="round"/>${sparkle(140, 80, 9, a, 0.6)}${sparkle(240, 220, 7, a, 0.5)}`;
    case 'travel':
      return `<circle cx="190" cy="150" r="96" fill="none" stroke="${a}" stroke-width="8"/><path d="M190 70 L206 150 L190 230 L174 150Z" fill="${a}"/><path d="M110 150 L190 134 L270 150 L190 166Z" fill="${ink}" opacity="0.65"/><circle cx="190" cy="150" r="14" fill="${t}" stroke="${a}" stroke-width="5"/>${sparkle(320, 80, 12, a, 0.7)}<circle cx="70" cy="80" r="10" fill="${soft}" opacity="0.5"/>`;
    case 'education':
      return `<path d="M70 120 C110 96 152 100 190 128 C228 100 270 96 310 120 L310 226 C270 204 228 206 190 236 C152 206 110 204 70 226Z" fill="${t}" stroke="${a}" stroke-width="7" stroke-linejoin="round"/><path d="M190 128 L190 236" stroke="${a}" stroke-width="6"/><path d="M102 150 L160 144 M104 176 L160 170 M222 144 L280 150 M222 170 L280 176" stroke="${a}" stroke-width="5" stroke-linecap="round" opacity="0.75"/>${sparkle(300, 70, 12, a, 0.65)}`;
    case 'business':
      return `<rect x="80" y="118" width="180" height="124" rx="14" fill="${t}" stroke="${a}" stroke-width="7"/><path d="M132 118 L132 92 C132 82 140 76 150 76 L190 76 C200 76 208 82 208 92 L208 118" fill="none" stroke="${a}" stroke-width="7"/><path d="M80 166 L260 166" stroke="${a}" stroke-width="7"/><rect x="160" y="154" width="24" height="26" rx="5" fill="${a}"/><path d="M278 86 L306 70 L306 96" fill="none" stroke="${soft}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${sparkle(300, 190, 10, a, 0.6)}`;
    case 'parenting':
    case 'pets':
      return `<path d="M190 230 C130 190 92 150 92 112 C92 82 114 62 142 62 C162 62 180 74 190 92 C200 74 218 62 238 62 C266 62 288 82 288 112 C288 150 250 190 190 230Z" fill="${a}" opacity="0.88"/><path d="M130 108 C130 92 142 82 156 82" fill="none" stroke="${t}" stroke-width="8" stroke-linecap="round" opacity="0.6"/>${sparkle(300, 80, 12, a, 0.6)}${sparkle(78, 160, 8, soft, 0.5)}`;
    case 'gaming':
      return `<rect x="76" y="110" width="228" height="120" rx="52" fill="${t}" stroke="${a}" stroke-width="8"/><path d="M122 170 L122 170 M106 170 L138 170 M106 154 L106 186" stroke="${a}" stroke-width="9" stroke-linecap="round"/><circle cx="242" cy="156" r="11" fill="${a}"/><circle cx="270" cy="184" r="11" fill="${a}" opacity="0.7"/><circle cx="212" cy="184" r="11" fill="${a}" opacity="0.7"/><circle cx="242" cy="212" r="11" fill="${a}" opacity="0.55"/>${sparkle(320, 70, 12, a, 0.65)}`;
    default:
      return `${flower(150, 140, 60, a, t)}${flower(260, 200, 42, soft, t)}${sparkle(320, 80, 12, a, 0.7)}`;
  }
}

export function renderCategoryArt(site, options = {}) {
  const p = site.palette || {};
  const slug = site.slug || 'default';
  const variant = options.variant || 'thumb';
  if (variant === 'ambient') {
    return `<svg class="hero-motif" aria-hidden="true" viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${motif(slug, p)}</svg>`;
  }
  const bg = `<defs><linearGradient id="art-bg-${slug}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.tint || '#eee'}"/><stop offset="1" stop-color="${p.accent || '#ccc'}" stop-opacity="0.38"/></linearGradient></defs><rect width="400" height="240" fill="url(#art-bg-${slug})"/><circle cx="356" cy="30" r="70" fill="${p.accent || '#ccc'}" opacity="0.12"/><circle cx="36" cy="222" r="56" fill="${p.accent || '#ccc'}" opacity="0.10"/>`;
  return `<svg class="art-svg" role="img" aria-label="${String(site.category || site.name || 'Editorial')} illustration" viewBox="0 0 400 240" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${bg}${motif(slug, p)}</svg>`;
}
