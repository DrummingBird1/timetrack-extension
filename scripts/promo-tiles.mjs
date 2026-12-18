// Renders the promo graphics from the brand mark (scripts/brand.mjs) and real screenshots:
//   store-assets/promo/<lang>/promo-tile-440x280.png      small promo tile (required by the Chrome Web Store)
//   store-assets/promo/<lang>/promo-marquee-1400x560.png  marquee (optional in the Store)
//   store-assets/promo/social-1200x630.png                link preview (GitHub social preview, Open Graph; English)
//
//   node scripts/promo-tiles.mjs              # every language
//   node scripts/promo-tiles.mjs --langs he   # some
//
// One set per interface language, in that language and its direction, from screenshots/<lang>/*.jpg:
// run scripts/screenshots.mjs --langs all first. The texts other than English and Hebrew are machine translations.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { markSvg, PALETTE as C } from './brand.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'store-assets/promo');
const img = (lang, name) => `data:image/jpeg;base64,${fs.readFileSync(path.join(root, 'store-assets/screenshots', lang, name)).toString('base64')}`;
const ALL = ['he', 'en', 'ar', 'ru', 'es', 'fr'];
const langArg = process.argv.indexOf('--langs');
const langs = langArg < 0 ? ALL : process.argv[langArg + 1].split(',');

const TEXT = {
  en: { tag: 'See where your time really goes.', h1: 'See where your time', h2: 'really goes.', sub: 'Counts watching too. Limits that can block, focus mode, device sync and backups you control. Local-first.',
    chips: ['Private by design', 'Limits that stop', 'Focus mode', 'Your computers together'], tile: ['Private', 'Focus mode', '6 languages'] },
  he: { tag: 'לראות לאן הזמן שלך באמת הולך.', h1: 'לראות לאן הזמן שלך', h2: 'באמת הולך.', sub: 'סופר גם צפייה. מגבלות שיכולות לחסום, מצב פוקוס, סנכרון בין המחשבים שלך וגיבויים בשליטתך. הכול נשאר אצלך.',
    chips: ['פרטי מהיסוד', 'מגבלות שעוצרות', 'מצב פוקוס', 'המחשבים שלך יחד'], tile: ['פרטי', 'מצב פוקוס', '6 שפות'] },
  ar: { tag: 'اعرف أين يذهب وقتك حقًا.', h1: 'اعرف أين يذهب', h2: 'وقتك حقًا.', sub: 'يحتسب المشاهدة أيضًا. حدود يمكنها الحظر، ووضع التركيز، ومزامنة بين أجهزتك ونسخ احتياطية تتحكم بها. كل شيء محلي.',
    chips: ['خاص بطبيعته', 'حدود توقفك', 'وضع التركيز', 'حواسيبك معًا'], tile: ['خاص', 'وضع التركيز', '6 لغات'] },
  ru: { tag: 'Узнайте, куда уходит ваше время.', h1: 'Узнайте, куда уходит', h2: 'ваше время.', sub: 'Учитывает и просмотр. Лимиты, которые блокируют, режим фокуса, синхронизация компьютеров и резервные копии под вашим контролем. Всё локально.',
    chips: ['Приватно по умолчанию', 'Лимиты, которые держат', 'Режим фокуса', 'Ваши компьютеры вместе'], tile: ['Приватно', 'Фокус', '6 языков'] },
  es: { tag: 'Descubre adónde va realmente tu tiempo.', h1: 'Descubre adónde va', h2: 'realmente tu tiempo.', sub: 'También cuenta lo que ves. Límites que pueden bloquear, modo concentración, sincronización entre tus ordenadores y copias bajo tu control. Todo local.',
    chips: ['Privado por diseño', 'Límites que frenan', 'Modo concentración', 'Tus ordenadores juntos'], tile: ['Privado', 'Concentración', '6 idiomas'] },
  fr: { tag: 'Voyez où passe vraiment votre temps.', h1: 'Voyez où passe', h2: 'vraiment votre temps.', sub: 'Compte aussi le visionnage. Des limites qui peuvent bloquer, un mode concentration, la synchronisation de vos ordinateurs et des sauvegardes maîtrisées. Tout en local.',
    chips: ['Privé par conception', 'Des limites qui arrêtent', 'Mode concentration', 'Vos ordinateurs ensemble'], tile: ['Privé', 'Concentration', '6 langues'] },
};

const FONT = "'Segoe UI Variable Display', 'Segoe UI', -apple-system, 'Helvetica Neue', Arial, sans-serif";

const css = (w, h) => `
  * { box-sizing: border-box; margin: 0; }
  body { width: ${w}px; height: ${h}px; overflow: hidden; font-family: ${FONT}; color: ${C.text}; position: relative; background: ${C.ink}; }
  .bg { position: absolute; inset: 0;
    background:
      radial-gradient(${w * 0.55}px ${h * 0.95}px at 100% 0%, rgba(139,92,246,.42), transparent 70%),
      radial-gradient(${w * 0.45}px ${h * 0.8}px at 0% 100%, rgba(34,211,238,.20), transparent 70%),
      radial-gradient(${w * 0.4}px ${h * 0.6}px at 45% 115%, rgba(99,102,241,.28), transparent 70%); }
  .dots { position: absolute; inset: 0; opacity: .5;
    background-image: radial-gradient(rgba(255,255,255,.07) 1px, transparent 1.2px); background-size: 22px 22px;
    -webkit-mask-image: linear-gradient(120deg, #000 0%, transparent 60%); mask-image: linear-gradient(120deg, #000 0%, transparent 60%); }
  .brand { display: flex; align-items: center; }
  .brand svg { filter: drop-shadow(0 10px 28px rgba(99,102,241,.55)); }
  .word { font-weight: 800; letter-spacing: -.03em; line-height: 1; }
  .grad { background: linear-gradient(120deg, #c4b5fd, #818cf8 45%, #22d3ee); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .dim { color: ${C.dim}; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px 6px 10px; border-radius: 999px; font-weight: 600;
    background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12); color: #dcdcec; backdrop-filter: blur(6px); }
  .chip i { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .shot { direction: ltr; position: absolute; border-radius: 16px; border: 1.5px solid rgba(255,255,255,.14); box-shadow: 0 40px 90px rgba(0,0,0,.7), 0 0 0 1px rgba(0,0,0,.4); overflow: hidden; background: #0f0f18; }
  .shot img { display: block; }
`;

const page = (w, h, body, rtl = false) => `<!doctype html><meta charset="utf-8"><style>${css(w, h)}</style><body dir="${rtl ? 'rtl' : 'ltr'}"><div class="bg"${rtl ? ' style="transform:scaleX(-1)"' : ''}></div><div class="dots"></div>${body}</body>`;

const chip = (label, color, size = 13) => `<span class="chip" style="font-size:${size}px"><i style="background:${color}"></i>${label}</span>`;

// ---- small tile 440x280
const tile = (T, rtl, L, R) => page(440, 280, `
  <div style="position:absolute;${R}:-70px;top:-60px;opacity:.9">
    <svg width="300" height="300" viewBox="0 0 88 88"><circle cx="44" cy="44" r="26" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="7"/>
      <path d="M44 18 A26 26 0 1 1 18 44" fill="none" stroke="url(#tg)" stroke-width="7" stroke-linecap="round"/>
      <defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6" stop-opacity=".55"/><stop offset="1" stop-color="#22d3ee" stop-opacity=".55"/></linearGradient></defs></svg>
  </div>
  <div style="position:absolute;${L}:34px;top:34px" class="brand">${markSvg(76)}</div>
  <div style="position:absolute;${L}:34px;top:128px">
    <div class="word" style="font-size:50px">TimeTrack</div>
    <div class="dim" style="font-size:17px;margin-top:11px;font-weight:500">${T.tag}</div>
  </div>
  <div class="chips" style="position:absolute;${L}:34px;bottom:30px">
    ${chip(T.tile[0], C.green, 12.5)}${chip(T.tile[1], C.pink, 12.5)}${chip(T.tile[2], C.amber, 12.5)}
  </div>`, rtl);

// ---- marquee 1400x560
const popupCrop = (popup, width) => {
  // the popup sits at x 432..848, y 50..750 of the 1280x800 canvas; show just that card
  const scale = width / 416;
  return `<div class="shot" style="width:${width}px;height:${700 * scale}px;border-radius:${18 * scale}px;">
    <img src="${popup}" style="width:${1280 * scale}px;margin-left:${-432 * scale}px;margin-top:${-50 * scale}px"></div>`;
};
const marquee = (T, rtl, L, R, shots) => page(1400, 560, `
  <div style="position:absolute;${L}:84px;top:78px;width:600px">
    <div class="brand" style="gap:20px">${markSvg(70)}<div class="word" style="font-size:54px">TimeTrack</div></div>
    <div style="font-size:50px;font-weight:800;line-height:1.1;margin-top:44px;letter-spacing:-.03em">${T.h1}<br><span class="grad">${T.h2}</span></div>
    <div class="dim" style="font-size:21px;line-height:1.5;margin-top:20px;max-width:540px">${T.sub}</div>
    <div class="chips" style="margin-top:28px">
      ${chip(T.chips[0], C.green, 15)}${chip(T.chips[1], C.violet, 15)}${chip(T.chips[2], C.pink, 15)}${chip(T.chips[3], C.cyan, 15)}
    </div>
  </div>
  <div style="position:absolute;${L}:700px;top:50px;width:760px;perspective:2200px">
    <div class="shot" style="position:relative;width:760px;transform:rotateY(${rtl ? 9 : -9}deg) rotateX(2deg);transform-origin:${rtl ? '100%' : '0'} 50%;"><img src="${shots.overview}" style="width:760px"></div>
  </div>
  <div style="position:absolute;${L}:1118px;top:222px;transform:rotate(${rtl ? -3 : 3}deg)">${popupCrop(shots.popup, 224)}</div>`, rtl);

// ---- social preview 1200x630
const social = page(1200, 630, `
  <div style="position:absolute;left:80px;top:74px;width:520px">
    <div class="brand" style="gap:22px">${markSvg(84)}<div class="word" style="font-size:62px">TimeTrack</div></div>
    <div style="font-size:54px;font-weight:800;line-height:1.1;margin-top:56px;letter-spacing:-.03em">Your browsing time, <span class="grad">finally clear.</span></div>
    <div class="dim" style="font-size:23px;line-height:1.5;margin-top:22px">Private, local-first Chrome extension. No account, no analytics.</div>
    <div class="chips" style="margin-top:30px">${chip('Limits that stop', C.violet, 16)}${chip('Focus mode', C.pink, 16)}${chip('6 languages', C.amber, 16)}</div>
  </div>
  <div style="position:absolute;left:640px;top:70px;perspective:2400px">
    <div class="shot" style="position:relative;width:760px;transform:rotateY(-10deg) rotateX(2deg);transform-origin:0 50%"><img src="${img('en', '03-insights.jpg')}" style="width:760px"></div>
  </div>`);

const browser = await puppeteer.launch();
const render = async (file, html, w, h) => {
  const p = await browser.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await p.setContent(html, { waitUntil: 'load' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await p.screenshot({ path: file, type: 'png', omitBackground: false });
  await p.close();
  console.log(`  ${path.relative(outDir, file)}`);
};
try {
  for (const lang of langs) {
    const T = TEXT[lang], rtl = ['he', 'ar'].includes(lang);
    const [L, R] = rtl ? ['right', 'left'] : ['left', 'right'];
    const shots = { overview: img(lang, '01-overview.jpg'), popup: img(lang, '04-popup.jpg') };
    await render(path.join(outDir, lang, 'promo-tile-440x280.png'), tile(T, rtl, L, R), 440, 280);
    await render(path.join(outDir, lang, 'promo-marquee-1400x560.png'), marquee(T, rtl, L, R, shots), 1400, 560);
  }
  if (langs.includes('en')) await render(path.join(outDir, 'social-1200x630.png'), social, 1200, 630);
} finally {
  await browser.close();
}
