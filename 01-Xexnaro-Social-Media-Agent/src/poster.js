// Builds the HTML of one fixed 1080 x 1350 Instagram portrait poster from: topic (a service) + style + font + layout + background picture.
// Layouts: top = headline on top, picture in the middle, glass panel with the service points at the bottom
//          left = text column on the left, picture on the right
const fs = require('fs'), path = require('path');
const { STYLES, PALETTES } = require('./styles'), { FONTS } = require('./fonts');
const ROOT = path.join(__dirname, '..');
const LAYOUTS = [
  { id: 'random', name: 'Random' },
  { id: 'classic', name: 'Classic' },
  { id: 'split-info-cards', name: 'Split info cards' },
  { id: 'promo-cards', name: 'Promo cards' },
  { id: 'benefit-grid', name: 'Benefit grid' },
  { id: 'editorial', name: 'Editorial' },
  { id: 'stacked-info', name: 'Stacked info' },
  { id: 'spotlight-icon', name: 'Spotlight icon' },
  { id: 'color-banner', name: 'Color banner' },
  { id: 'minimal', name: 'Minimal' },
  { id: 'orbit', name: 'Orbit' }
];
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mark = s => esc(s).replace(/\*(.+?)\*/g, '<em>$1</em>');
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const IC = {
  check: 'M9.2 16.6 4.8 12.2l-1.6 1.6 6 6L21 8l-1.6-1.6z', phone: 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z',
  arrow: 'M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z'
};
const ico = (k, s = 30, c = 'currentColor') => `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="${IC[k]}" fill="${c}"/></svg>`;

// built-in background (no picture / Colab off): the style gradient + a pattern in the style colours
function fallbackArt(st) {
  const a = st.a, b = st.b; let x = '';
  if (st.pattern === 'grid') { for (let i = 0; i <= 1080; i += 54) x += `<line x1="${i}" y1="0" x2="${i}" y2="1350" stroke="${a}" stroke-opacity=".10"/>`; for (let j = 0; j <= 1350; j += 54) x += `<line x1="0" y1="${j}" x2="1080" y2="${j}" stroke="${a}" stroke-opacity=".10"/>`; [[200, 500], [420, 360], [640, 560], [860, 420], [760, 720], [300, 760]].forEach(([cx, cy], i, arr) => { x += `<circle cx="${cx}" cy="${cy}" r="9" fill="${a}"/><circle cx="${cx}" cy="${cy}" r="26" fill="none" stroke="${a}" stroke-opacity=".4"/>`; if (arr[i + 1]) x += `<line x1="${cx}" y1="${cy}" x2="${arr[i + 1][0]}" y2="${arr[i + 1][1]}" stroke="${b}" stroke-opacity=".6" stroke-width="2"/>`; }); }
  if (st.pattern === 'blobs') x = `<circle cx="860" cy="430" r="300" fill="${a}" opacity=".35"/><circle cx="220" cy="760" r="260" fill="${b}" opacity=".35"/><circle cx="560" cy="560" r="170" fill="#fff" opacity=".12"/>`;
  if (st.pattern === 'rings') [160, 280, 400, 520, 640].forEach((r, i) => x += `<circle cx="760" cy="560" r="${r}" fill="none" stroke="${a}" stroke-opacity="${.34 - i * .05}" stroke-width="3"/>`);
  if (st.pattern === 'dots') for (let r = 0; r < 12; r++) for (let c = 0; c < 18; c++) x += `<circle cx="${40 + c * 58}" cy="${330 + r * 58}" r="4" fill="${a}" opacity="${.12 + (c + r) % 5 * .06}"/>`;
  if (st.pattern === 'bars') [0, 1, 2, 3, 4, 5].forEach(i => x += `<rect x="${170 + i * 130}" y="${820 - (i + 1) * 78}" width="86" height="${(i + 1) * 78 + 160}" rx="14" fill="${i % 2 ? b : a}" opacity=".5"/>`);
  return `<svg class="art" width="1080" height="1350" viewBox="0 0 1080 1350">${x}</svg>`;
}

function resolve(spec) {
  const topic = spec.topic, base = STYLES.find(s => s.id === (spec.style || process.env.STYLE)) || STYLES[0], palette = PALETTES.find(p => p.id === spec.palette);
  const style = palette ? { ...base, ...palette, id: base.id, pattern: base.pattern, prompt: `${base.prompt}, ${palette.prompt}` } : base;
  const font = FONTS.find(f => f.id === spec.font) || FONTS[0];
  const randomLayouts = LAYOUTS.filter(item => item.id !== 'random');
  const layout = spec.layout === 'random'
    ? randomLayouts[Math.floor(Math.random() * randomLayouts.length)].id
    : spec.layout || (topic.compose === 'right' ? 'left' : 'top');
  return { topic, style, font, layout };
}

function compose(spec) {
  const { topic: t, style: st, font: f, layout } = resolve(spec);
  const phone = spec.phone || process.env.PHONE || '+91 9790652005', web = process.env.WEBSITE_LABEL || 'xexnaro.in';
  const hasLogo = fs.existsSync(path.join(ROOT, 'assets', 'logo.png'));
  const left = layout === 'left' || (layout === 'classic' && t.compose === 'right'), dark = st.mode === 'dark', two = t.bullets.length >= 6 && !left;
  const isSeo = /\bseo\b|search engine/i.test([t.id, t.category, t.tag, t.cta, ...t.headline].join(' '));
  const isBranding = /\bbrand/i.test([t.id, t.category, t.tag, ...t.headline].join(' '));
  const serviceEmoji = isSeo ? '🔎' : '✨';
  const categoryEmoji = isBranding ? '🎨' : serviceEmoji;
  const logo = hasLogo ? `<div class="logo"><img src="/assets/logo.png" alt="Xexnaro"></div>` : `<div class="logo word"><b>X</b>EXNARO</div>`;
  const bg = spec.bgUrl ? `<div class="bg" style="background-image:url('${esc(spec.bgUrl)}')"></div>` : `<div class="bg" style="background:${st.bg}"></div>${fallbackArt(st)}`;
  const shade = left
    ? `linear-gradient(90deg,${rgba(st.deep, .94)} 0%,${rgba(st.deep, .86)} 42%,${rgba(st.deep, .25)} 78%,${rgba(st.deep, .08)} 100%),linear-gradient(180deg,${rgba(st.deep, .5)} 0%,rgba(0,0,0,0) 20%,rgba(0,0,0,0) 70%,${rgba(st.deep, .85)} 100%)`
    : `linear-gradient(180deg,${rgba(st.deep, .9)} 0%,${rgba(st.deep, .62)} 24%,${rgba(st.deep, .10)} 44%,${rgba(st.deep, .45)} 62%,${rgba(st.deep, .94)} 100%)`;
  const hs = (left ? 98 : 118) * (f.scale || 1), hw = left ? 600 : layout === 'spotlight-icon' ? 660 : layout === 'promo-cards' ? 868 : layout === 'color-banner' ? 864 : 952;
  const lines = t.headline.map(l => `<div class="ln"><span class="fit">${mark(l)}</span></div>`).join('');
  const head = `<div class="hl" id="hl" data-fs="${hs}" data-w="${hw}" style="font-size:${hs}px">${lines}</div><div class="tag"><span class="tag-icon" aria-hidden="true">${serviceEmoji}</span>${esc(t.tag || t.category)}</div>`;
  const bl = `<ul class="bl ${two ? 'two' : ''}">${t.bullets.map(b => `<li><span class="bi">${ico('check', 26)}</span><span>${esc(b)}</span></li>`).join('')}</ul>`;
  const panel = `<div class="panel" id="panel">${t.sub ? `<p class="sub">${esc(t.sub)}</p>` : ''}${t.bullets.length ? bl : ''}</div>`;
  const body = left ? `<div class="col" id="col">${head}${panel}</div>` : `<div class="head" id="head">${head}</div>${panel}`;
  const vars = { ink: st.ink, mute: st.mute, a: st.a, b: st.b, ai: st.ai, deep: st.deep, glass: dark ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.82)', line: dark ? 'rgba(255,255,255,.26)' : 'rgba(11,27,77,.14)', hf: f.hf, hw: f.hw, hcase: f.hcase, hls: f.hls, hlh: f.hlh, bf: f.bf, tf: f.tf, cf: f.cf };
  const v = Object.entries(vars).map(([k, x]) => `--${k}:${x}`).join(';');
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css">  <style>
*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1350px}
body{position:relative;overflow:hidden;font-family:var(--bf);-webkit-font-smoothing:antialiased}
.canvas{position:relative;width:1080px;height:1350px;overflow:hidden;background:var(--deep);color:var(--ink);--k:1}
.bg{position:absolute;inset:0;background-size:cover;background-position:center}.art{position:absolute;left:0;top:0}
.shade{position:absolute;inset:0;background:${shade}}
.logo{position:absolute;left:56px;top:44px;height:96px;z-index:30;display:flex;align-items:center;padding:0 26px;border-radius:26px;background:rgba(255,255,255,.96);box-shadow:0 10px 30px rgba(0,0,0,.3)}
.logo img{height:64px;max-width:300px;object-fit:contain;display:block}
.logo.word{font:800 40px/1 'Montserrat';letter-spacing:3px;color:#0b1b4d}.logo.word b{color:var(--a);font-size:48px;margin-right:2px;filter:brightness(.8)}
.cat{position:absolute;right:56px;top:62px;z-index:30;display:flex;align-items:center;gap:12px;padding:15px 28px;border-radius:40px;background:var(--glass);border:2px solid var(--line);font:700 26px/1 var(--bf);letter-spacing:1.5px;text-transform:uppercase;color:var(--ink);backdrop-filter:blur(8px)}
.cat-icon{font:700 22px/1 var(--bf);flex:none}
.head{position:absolute;left:64px;right:64px;top:176px;z-index:10}
.col{position:absolute;left:64px;top:176px;width:620px;bottom:200px;z-index:10;display:flex;flex-direction:column;gap:calc(24px*var(--k))}
.hl{font-family:var(--hf);font-weight:var(--hw);text-transform:var(--hcase);letter-spacing:var(--hls);line-height:var(--hlh);color:var(--ink);text-shadow:${dark ? '0 4px 24px rgba(0,0,0,.35)' : 'none'}}
.hl .ln{white-space:nowrap}.fit{display:inline-block;white-space:nowrap}.hl em{font-style:inherit;color:var(--a);background:linear-gradient(transparent 82%,${rgba(st.b, .55)} 82%,${rgba(st.b, .55)} 94%,transparent 94%)}
.tag{display:inline-flex;align-self:flex-start;align-items:center;gap:12px;margin-top:22px;padding:13px 26px;border-radius:40px;background:var(--a);color:var(--ai);font:700 26px/1.15 var(--tf)}.col .tag{font-size:24px;border-radius:28px}.tag-icon{font:700 24px/1 var(--bf)}
.panel{position:absolute;left:48px;right:48px;bottom:176px;z-index:10;padding:calc(32px*var(--k)) calc(38px*var(--k));border-radius:40px;background:rgba(255,255,255,.68);border:2px solid rgba(255,255,255,.72);box-shadow:0 24px 60px rgba(0,0,0,.22)}
.col .panel{position:relative;left:auto;right:auto;bottom:auto;margin-top:auto}
.sub{font:700 calc(30px*var(--k))/1.38 var(--bf);color:var(--mute);margin-bottom:calc(22px*var(--k))}.panel .sub{color:#334155}
.bl{list-style:none;display:flex;flex-direction:column;gap:calc(16px*var(--k))}.bl.two{display:grid;grid-template-columns:1fr 1fr;gap:calc(16px*var(--k)) 28px}
.bl li{display:flex;align-items:center;gap:18px;font:800 calc(31px*var(--k))/1.2 var(--bf);color:var(--ink)}.panel .bl li{color:#0b1b4d}.bl.two li{font-size:calc(27px*var(--k))}
.bi{flex:none;width:calc(50px*var(--k));height:calc(50px*var(--k));border-radius:50%;display:grid;place-items:center;background:var(--a);color:var(--ai)}
.foot{position:absolute;left:40px;right:40px;bottom:40px;height:116px;border-radius:58px;display:flex;align-items:center;justify-content:space-between;padding:0 16px 0 20px;background:rgba(6,10,32,.94);border:2px solid var(--a);box-shadow:0 18px 40px rgba(0,0,0,.4);z-index:30;color:#fff}
.fp{display:flex;align-items:center;gap:18px}.ph{width:78px;height:78px;border-radius:50%;background:var(--a);display:grid;place-items:center;color:var(--ai)}
.fp strong{display:block;font:800 40px/1.08 var(--cf);letter-spacing:.3px}.fp small{display:block;margin-top:2px;font:500 23px/1.1 var(--bf);color:#cbd5ff}
.cta{display:flex;align-items:center;gap:14px;padding:0 12px 0 32px;height:84px;border-radius:42px;background:var(--a);color:var(--ai);font:800 26px var(--cf);white-space:nowrap}.cta b{width:58px;height:58px;border-radius:50%;background:var(--ai);color:var(--a);display:grid;place-items:center;font:700 29px/1 Arial,sans-serif}
.canvas.layout-split-info-cards .panel,.canvas.layout-benefit-grid .panel{background:transparent;border:0;box-shadow:none;padding:24px 12px}
.canvas.layout-split-info-cards .panel .sub,.canvas.layout-benefit-grid .panel .sub{padding:calc(20px*var(--k)) calc(24px*var(--k));border-radius:24px;background:var(--glass);border:1px solid var(--line)}
.canvas.layout-split-info-cards .panel .sub,.canvas.layout-benefit-grid .panel .sub{color:${dark ? '#f8fafc' : '#334155'}}
.canvas.layout-split-info-cards .bl li,.canvas.layout-benefit-grid .bl li{color:${dark ? '#fff' : '#0b1b4d'}}
.canvas.layout-split-info-cards .bl,.canvas.layout-benefit-grid .bl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.canvas.layout-split-info-cards .bl li,.canvas.layout-benefit-grid .bl li{min-height:calc(92px*var(--k));padding:calc(18px*var(--k));border-radius:24px;background:var(--glass);border:1px solid var(--line);font-size:calc(25px*var(--k))}
.canvas.layout-promo-cards .head{padding:34px 38px;border-radius:34px;background:var(--glass);border:2px solid var(--line);backdrop-filter:blur(8px)}
.canvas.layout-promo-cards .panel{background:var(--a);border-color:transparent}
.canvas.layout-promo-cards .panel .sub,.canvas.layout-promo-cards .panel .bl li{color:var(--ai)}
.canvas.layout-promo-cards .bi{background:var(--deep);color:#fff}
.canvas.layout-benefit-grid .bl{grid-template-columns:repeat(3,minmax(0,1fr))}
.canvas.layout-benefit-grid .bl li{min-height:calc(132px*var(--k));flex-direction:column;align-items:flex-start;justify-content:center;gap:12px}
.canvas.layout-benefit-grid .bi{width:42px;height:42px}
.canvas.layout-editorial .hl{font-family:Georgia,'Times New Roman',serif;letter-spacing:-3px}
.canvas.layout-editorial .panel{padding:26px 20px;background:transparent;border:0;border-top:2px solid var(--line);border-radius:0;box-shadow:none}
.canvas.layout-editorial .panel .sub{font-family:Georgia,'Times New Roman',serif;font-size:34px}
.canvas.layout-stacked-info .head{display:flex;flex-direction:column;align-items:center;text-align:center}
.canvas.layout-stacked-info .head .tag{align-self:center}
.canvas.layout-stacked-info .panel .sub{text-align:center}
.canvas.layout-stacked-info .bl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.canvas.layout-spotlight-icon:before{content:"";position:absolute;z-index:1;width:570px;height:570px;right:-70px;top:170px;border-radius:50%;background:radial-gradient(circle,var(--a) 0 18%,transparent 18.5% 31%,var(--a) 31.5% 32%,transparent 32.5% 48%,var(--a) 48.5% 49%,transparent 49.5%);opacity:.28}
.canvas.layout-spotlight-icon .head{right:320px}
.canvas.layout-color-banner .head{padding:36px 40px;border-radius:34px;background:var(--a);box-shadow:0 18px 48px rgba(0,0,0,.2)}
.canvas.layout-color-banner .hl{color:var(--ai)}
.canvas.layout-color-banner .hl em{color:var(--deep)}
.canvas.layout-color-banner .tag{background:#fff;color:var(--deep)}
.canvas.layout-minimal .head{top:198px}
.canvas.layout-minimal .panel{background:transparent;border:0;box-shadow:none;padding:28px 20px}
.canvas.layout-minimal .panel .sub{font-size:27px}
.canvas.layout-minimal .bi{width:40px;height:40px}
.canvas.layout-orbit:before,.canvas.layout-orbit:after{content:"";position:absolute;z-index:1;border:3px solid var(--a);border-radius:50%;opacity:.22;pointer-events:none}
.canvas.layout-orbit:before{width:660px;height:660px;right:-130px;top:185px}
.canvas.layout-orbit:after{width:470px;height:470px;right:-35px;top:280px;border-style:dashed}
</style></head><body><div class="canvas layout-${esc(layout)}${left ? ' layout-left' : ''}" style="${v}">${bg}<div class="shade"></div>${logo}<div class="cat"><span class="cat-icon" aria-hidden="true">${categoryEmoji}</span>${esc(t.category)}</div>${body}
<div class="foot"><div class="fp"><div class="ph">${ico('phone', 40)}</div><div><strong>${esc(phone)}</strong><small>${esc(web)} &middot; Coimbatore</small></div></div><div class="cta">${esc(t.cta || 'Get Free SEO Audit')}<b aria-hidden="true">${serviceEmoji}</b></div></div></div>
<script>
const LEFT=${left};
function fitHead(){const h=document.getElementById('hl');h.style.fontSize=h.dataset.fs+'px';const m=parseFloat(h.dataset.w);let k=1;h.querySelectorAll('.fit').forEach(e=>{const w=e.getBoundingClientRect().width;if(w>m)k=Math.min(k,m/w)});if(k<1)h.style.fontSize=(parseFloat(h.dataset.fs)*k)+'px'}
// keep a free area for the picture: panel (top layout) must not come closer than 150px to the headline; left column must stay above the footer
function guard(){const c=document.querySelector('.canvas');let n=0,k=1;
 const bad=()=>LEFT?document.getElementById('col').scrollHeight>document.getElementById('col').clientHeight+2:(document.getElementById('panel').getBoundingClientRect().top-document.getElementById('head').getBoundingClientRect().bottom<150);
 while(bad()&&n++<16){k=Math.max(.62,k-.04);c.style.setProperty('--k',k)}}
(async()=>{try{await document.fonts.ready;fitHead();guard();await document.fonts.ready}catch(e){console.error(e)}window.__ready=true})();
</script></body></html>`;
}
module.exports = { compose, resolve, STYLES, FONTS, LAYOUTS };
