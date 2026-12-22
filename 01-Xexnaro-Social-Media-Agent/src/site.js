// Reads the poster details from the Xexnaro website (SITE_URL, default https://xexnaro.in/).
//  1) getTopics()    -> the service posters (SEO, Google Ads, Social Media, Web, Branding, Content) are refreshed from the
//                      "Services" section of the home page: service name, bullet points and description.
//                      Other posters (results, why Xexnaro, process, free audit) and the headlines come from data/topics.json.
//  2) readPage(url)  -> any other page of the site (e.g. /seo-services-coimbatore.html) becomes one poster (title, description, bullet list).
//  3) fetchLogo()    -> downloads the website logo into assets/logo.png (once) so every poster carries the real logo.
// Cached for 6 hours in cache/site.json. If the website cannot be reached, data/topics.json is used unchanged.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), CACHE = path.join(ROOT, 'cache', 'site.json'), TTL = 6 * 3600 * 1000;
const SITE = () => (process.env.SITE_URL || 'https://xexnaro.in/').replace(/\/?$/, '/');
const STATIC = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'topics.json'), 'utf8'));

const NAMED = { ndash: '\u2013', mdash: '\u2014', rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d', hellip: '\u2026', middot: '\u00b7', bull: '\u2022', copy: '\u00a9', times: '\u00d7', deg: '\u00b0' };
const dec = s => String(s || '').replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] || m).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const strip = s => dec(String(s || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const meta = (html, key) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i')), c = m && m[0].match(/content=["']([^"']*)["']/i); return c ? dec(c[1]).trim() : ''; };
const cut = (s, n) => { s = String(s || '').trim(); if (s.length <= n) return s; return s.slice(0, n).replace(/\s+\S*$/, '').replace(/[,;:.\-\u2013 ]+$/, '') + '...'; };
const lead = s => String(s || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
async function get(url, bin) { const r = await fetch(url, { headers: { 'User-Agent': 'Xexnaro-Poster-Generator/1.0' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`); return bin ? Buffer.from(await r.arrayBuffer()) : r.text(); }

const idFor = t => /content/i.test(t) ? 'content-marketing' : /brand/i.test(t) ? 'branding' : /social/i.test(t) ? 'social-media' : /web|website/i.test(t) ? 'web-development' : /google ads|ppc/i.test(t) ? 'google-ads' : /seo/i.test(t) ? 'seo-services' : null;

// the "Services" section of the home page: one <h3> per service, then description <p> and a <ul> with the bullet points
function servicesFrom(html) {
  const i = html.search(/id=["']services["']/i); if (i < 0) return [];
  let sec = html.slice(i); const j = sec.slice(20).search(/<section\b/i); if (j > 0) sec = sec.slice(0, j + 20);
  const out = [];
  for (const part of sec.split(/<h3\b/i).slice(1)) {
    const e = part.indexOf('</h3>'); if (e < 0) continue;
    const title = strip(part.slice(part.indexOf('>') + 1, e)), rest = part.slice(e + 5), ul = rest.match(/<ul[\s\S]*?<\/ul>/i);
    const bullets = ul ? [...ul[0].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(m => strip(m[1])).filter(Boolean) : [];
    const para = [...rest.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => strip(m[1])).find(t => t.length > 60) || '';
    const link = (rest.match(/href=["']([^"']+\.html)["']/i) || [])[1];
    const id = idFor(title); if (id && title) out.push({ id, title, bullets, para, link });
  }
  return out;
}
// the first sentence of a service text is a short tagline (it is already the poster headline) -> use the sentences after it
const sentences = (t, n) => { let l = (t.match(/[^.!?]+[.!?]+/g) || [t]).map(x => x.trim()); if (l.length > 2 && l[0].length < 60) l = l.slice(1); return l.slice(0, n).join(' '); };

const readCache = () => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return {}; } };
const writeCache = c => { try { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(c)); } catch {} };

async function getTopics({ fresh = false } = {}) {
  const topics = STATIC(), c = readCache();
  let live = c.services && Date.now() - c.t < TTL && !fresh ? c.services : null;
  if (!live) { try { live = servicesFrom(await get(SITE())); if (live.length) writeCache({ ...c, t: Date.now(), services: live }); } catch (e) { console.warn(`[site] ${e.message} -> using data/topics.json`); live = null; } }
  let n = 0;
  for (const s of live || []) {
    const t = topics.find(x => x.id === s.id); if (!t) continue; n++;
    t.tag = cut(s.title, 56); if (s.bullets.length >= 3) t.bullets = s.bullets.slice(0, 6).map(b => cut(b, 56));
    if (s.para) t.sub = cut(sentences(s.para, 2), 150); if (s.link) t.page = s.link.replace(/^.*\//, '');
    t.fromSite = true;
  }
  return { topics, live: n > 0, services: n };
}

// split a title into 2-3 balanced headline lines
function wrapHeadline(title, max = 17) {
  const w = String(title).split(/\s+/), lines = []; let cur = '';
  for (const x of w) { if (cur && (cur + ' ' + x).length > max && lines.length < 2) { lines.push(cur); cur = x; } else cur = cur ? cur + ' ' + x : x; }
  if (cur) lines.push(cur); return lines;
}
async function readPage(url) {
  url = new URL(url, SITE()).href; const html = await get(url);
  const h1 = strip((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]), title = (h1 || meta(html, 'og:title') || strip((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1])).replace(/\s*[|\u2013\u2014-]\s*Xexnaro.*$/i, '').trim();
  const lists = [...html.matchAll(/<ul[\s\S]*?<\/ul>/gi)].map(m => [...m[0].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(x => strip(x[1])).filter(x => x && x.length < 90)).filter(l => l.length >= 3 && l.length <= 7 && !l.some(x => /^(home|about|services|reviews|faq|contact)$/i.test(x)));
  return { id: new URL(url).pathname.replace(/^\/|\.html$/g, '').replace(/\//g, '-') || 'home', category: 'Digital Marketing', tag: cut(title, 56), headline: wrapHeadline(cut(title, 60)), sub: cut(meta(html, 'og:description') || meta(html, 'description'), 150), bullets: (lists[0] || []).slice(0, 6).map(b => cut(b, 56)), cta: 'Get Free SEO Audit', subject: 'abstract digital marketing growth concept with glowing charts and connected icons, no text', compose: 'center', page: '', kind: 'page', caption: '', hashtags: '#Xexnaro #DigitalMarketing #Coimbatore', url };
}

// logo of the website -> assets/logo.png (only when you have not put your own there)
async function fetchLogo() {
  const f = path.join(ROOT, 'assets', 'logo.png'); if (fs.existsSync(f)) return f;
  try {
    const html = await get(SITE()), m = html.match(/<img[^>]+src=["']([^"']*logo[^"']*)["']/i), src = new URL(m ? dec(m[1]) : 'assets/images/logo.png', SITE()).href;
    const buf = await get(src, true); const sig = buf.slice(0, 12).toString('latin1'); if (buf.length < 500 || !(sig.startsWith('\x89PNG') || sig.startsWith('\xff\xd8\xff') || sig.startsWith('RIFF'))) throw new Error('not a PNG/JPEG/WEBP picture'); // never save a web page as logo fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); console.log(`[site] logo saved -> assets/logo.png`); return f;
  } catch (e) { console.warn(`[site] logo not downloaded (${e.message}) - a text logo is used. Put your logo at assets/logo.png`); return null; }
}
module.exports = { getTopics, readPage, fetchLogo, SITE, cut, servicesFrom };
