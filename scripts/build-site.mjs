// Builds the public website from site/index.html, docs/PRIVACY*.md, CHANGELOG.md and the store screenshots.
//
//   node scripts/build-site.mjs [--out <folder>]      (default: .artifacts/site, git-ignored)
//
// Output: English at the root and Hebrew in he/ (right to left):
//   index.html, privacy.html, changelog.html   and   he/index.html, he/privacy.html, he/changelog.html
//   img/<lang>/*.jpg (copied from store-assets/screenshots/ at build time, never committed twice) and .nojekyll.
// The pages make no external requests: no analytics, fonts, CDNs or remote images. The store listings link to
// the site root and to #privacy on it, so the home page keeps its six-language privacy section with that id.
// .github/workflows/pages.yml runs this on main and publishes the folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE_URL = 'https://drummingbird1.github.io/timetrack-extension/';
const REPO_BLOB = 'https://github.com/DrummingBird1/timetrack-extension/blob/main/';
const SHOT_LANGS = ['en', 'he', 'ar', 'ru', 'es', 'fr'];
export const PROJECT_URL = { en: 'https://solvaris-website.pages.dev/projects/timetrack/', he: 'https://solvaris-website.pages.dev/he/projects/timetrack/' };

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Text for the pages this script writes (the home page's own text lives in its STR table).
const UI = {
  en: {
    home: 'Home', privacy: 'Privacy', changelog: 'Changelog', other: 'עברית',
    privacyTitle: 'Privacy policy — TimeTrack', changelogTitle: 'Changelog — TimeTrack',
    privacyDesc: 'How TimeTrack handles your data: everything stays on your device unless you turn on a backup or sync you control.',
    changelogDesc: 'Every TimeTrack release and what it changed.',
    footer: 'TimeTrack — a privacy-first, local-first browsing-time tracker.',
  },
  he: {
    home: 'דף הבית', privacy: 'פרטיות', changelog: 'יומן שינויים', other: 'English',
    privacyTitle: 'מדיניות פרטיות — TimeTrack', changelogTitle: 'יומן שינויים — TimeTrack',
    privacyDesc: 'איך TimeTrack מטפל בנתונים שלכם: הכול נשאר במכשיר, אלא אם תפעילו גיבוי או סנכרון שבשליטתכם.',
    changelogDesc: 'כל הגרסאות של TimeTrack ומה השתנה בכל אחת.',
    changelogNote: 'יומן השינויים כתוב באנגלית.',
    footer: 'TimeTrack — מעקב זמן גלישה ששומר על הפרטיות ושומר הכול אצלכם.',
    homeTitle: 'TimeTrack — מעקב זמן גלישה ששומר על הפרטיות',
    homeDesc: 'TimeTrack מודד את זמן הגלישה הפעיל שלכם ישר בדפדפן: ניתוחים מעמיקים, מצב ריכוז וגיבוי מוצפן לבחירתכם. כל הנתונים נשארים במכשיר כברירת מחדל.',
  },
};

// ------------------------------------------------------------------ Markdown (the subset our documents use)
function slug(text) {
  return text.toLowerCase().replace(/[[\]]/g, '').replace(/\s+-\s+.*$/, '').replace(/[^a-z0-9.\u0590-\u05ff]+/g, '-').replace(/^-+|-+$/g, '');
}

/** @param {string} raw @param {(href: string) => string} link */
function inline(raw, link) {
  let out = '';
  let last = 0;
  const re = /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  for (const m of raw.matchAll(re)) {
    out += esc(raw.slice(last, m.index));
    if (m[1] != null) out += `<code>${esc(m[1])}</code>`;
    else if (m[2] != null) out += `<strong>${inline(m[2], link)}</strong>`;
    else out += `<a href="${esc(link(m[4]))}">${inline(m[3], link)}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(raw.slice(last));
}

/** Markdown to HTML. `link` maps a link target to the address the page should use. */
export function markdown(md, link = (h) => h) {
  const lines = md.split('\n');
  const html = [];
  let para = [];
  let list = null; // { tag, items: string[] }
  const flushPara = () => {
    if (!para.length) return;
    html.push(`<p>${para.map((l) => inline(l, link)).join('<br>\n')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    html.push(`<${list.tag}>\n${list.items.map((i) => `<li>${inline(i, link)}</li>`).join('\n')}\n</${list.tag}>`);
    list = null;
  };
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^\s*([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    // A line that is only an HTML tag (PRIVACY.he.md wraps itself in <div dir="rtl"> for GitHub) is layout, not text:
    // the page sets the direction itself.
    if (/^<\/?[a-z][^>]*>$/i.test(line.trim())) { flushPara(); flushList(); continue; }
    if (heading) {
      flushPara(); flushList();
      const level = heading[1].length;
      const text = heading[2].trim();
      const id = slug(text);
      html.push(`<h${level}${id ? ` id="${esc(id)}"` : ''}>${inline(text, link)}</h${level}>`);
    } else if (/^-{3,}$/.test(line.trim())) {
      flushPara(); flushList();
      html.push('<hr>');
    } else if (item) {
      flushPara();
      const tag = /\d/.test(item[1]) ? 'ol' : 'ul';
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push(item[2]);
    } else if (list && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1] += ' ' + line.trim();
    } else {
      flushList();
      // A new line that starts a bold label ("**Contact:** …") stays on its own line.
      if (para.length && !/^\*\*[^*]+:\*\*/.test(line.trim())) para[para.length - 1] += ' ' + line.trim();
      else para.push(line.trim());
    }
  }
  flushPara(); flushList();
  return html.join('\n');
}

// ------------------------------------------------------------------ pages
function homeParts(source) {
  const style = /<style>[\s\S]*?<\/style>/.exec(source)[0];
  const icon = /<link rel="icon"[^>]*>/.exec(source)[0];
  const start = source.indexOf('var STR = ');
  const end = source.indexOf('\n  };', start);
  const STR = new Function(`return ${source.slice(start + 'var STR = '.length, end + 4)}`)();
  return { style, icon, STR };
}

const ALTERNATES = `<link rel="alternate" hreflang="en" href="${SITE_URL}" />\n<link rel="alternate" hreflang="he" href="${SITE_URL}he/" />`;

/** The home page for one language: static text already in that language, so it reads right without script. */
function homePage(source, lang, STR) {
  let page = source.replace('<html lang="en" dir="ltr">', `<html lang="${lang}" dir="${lang === 'he' ? 'rtl' : 'ltr'}" data-page-lang="${lang}">`);
  page = page.replace(/(<link rel="icon"[^>]*>)/, `$1\n${ALTERNATES}`);
  page = page.replace(/<div class="card (rtl )?privacy-card" data-lang="(\w+)"/g, (m, rtl, l) => (l === lang ? m : `${m} style="display:none"`));
  if (lang === 'he') {
    const dict = STR.he;
    page = page.replace(/<(\w+)([^>]*?) data-t="(\w+)"([^>]*)>([^<]*)<\/\1>/g, (m, tag, a, key, b) =>
      dict[key] == null ? m : `<${tag}${a} data-t="${key}"${b}>${esc(dict[key])}</${tag}>`);
    page = page.replace(/<title>[^<]*<\/title>/, `<title>${esc(UI.he.homeTitle)}</title>`);
    page = page.replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${esc(UI.he.homeDesc)}"`);
    page = page.replace(/src="img\/en\//g, 'src="../img/he/');
    page = page.replace('<option value="he">', '<option value="he" selected>');
    page = page.split(`href="${PROJECT_URL.en}"`).join(`href="${PROJECT_URL.he}"`);
    page = page.replace('href="https://solvaris-website.pages.dev" data-t="madeByMore"', 'href="https://solvaris-website.pages.dev/he/" data-t="madeByMore"');
  }
  return page;
}

function docPage({ lang, title, description, body, bodyLang, file, parts, note }) {
  const t = UI[lang];
  const he = lang === 'he';
  const up = he ? '../' : '';
  const otherHref = he ? `../${file}` : `he/${file}`;
  const bodyDir = bodyLang === 'he' ? 'rtl' : 'ltr';
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${he ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${parts.icon}
<link rel="alternate" hreflang="en" href="${SITE_URL}${file}" />
<link rel="alternate" hreflang="he" href="${SITE_URL}he/${file}" />
${parts.style}
<style>
  main.doc{margin:12px 0 40px}
  main.doc h1{font-size:28px;font-weight:800;margin-bottom:16px}
  main.doc ol{margin:0 0 12px 22px}
  main.doc[dir="rtl"] ul,main.doc[dir="rtl"] ol{margin:0 22px 12px 0}
  main.doc li{margin-bottom:6px;color:#d7d7e4;font-size:14.5px}
  main.doc hr{border:0;border-top:1px solid var(--border);margin:20px 0}
  main.doc code{background:var(--surface-3);border-radius:5px;padding:1px 5px;font-size:13px}
  .doc-note{color:var(--dim);font-size:14px;margin-bottom:12px}
  header.site .brand{text-decoration:none;color:var(--text)}
</style>
</head>
<body>
<div class="wrap">
  <header class="site">
    <a class="brand" href="${up || './'}"><div class="mark"></div><strong>TimeTrack</strong></a>
    <nav class="site-nav">
      <a href="${up || './'}">${esc(t.home)}</a>
      <a href="privacy.html"${file === 'privacy.html' ? ' aria-current="page"' : ''}>${esc(t.privacy)}</a>
      <a href="changelog.html"${file === 'changelog.html' ? ' aria-current="page"' : ''}>${esc(t.changelog)}</a>
      <a href="${otherHref}" hreflang="${he ? 'en' : 'he'}" lang="${he ? 'en' : 'he'}">${esc(t.other)}</a>
    </nav>
  </header>
${note ? `  <p class="doc-note">${esc(note)}</p>\n` : ''}  <main class="doc card${bodyDir === 'rtl' ? ' rtl' : ''}" lang="${bodyLang}" dir="${bodyDir}">
${body}
  </main>
  <footer class="site">
    <p>${esc(t.footer)}</p>
    <p style="margin-top:6px"><a href="https://github.com/DrummingBird1/timetrack-extension">GitHub</a> · <a href="${PROJECT_URL[lang]}">Solvaris</a></p>
  </footer>
</div>
</body>
</html>
`;
}

/** Released versions only: the [Unreleased] section is for contributors until it ships. */
export function releasedChangelog(md) {
  return md.replace(/\n## \[Unreleased\][\s\S]*?(?=\n## \[)/, '\n');
}

function privacyLink(from) {
  return (href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return href;
    if (href === 'PRIVACY.he.md') return from === 'en' ? 'he/privacy.html' : 'privacy.html';
    if (href === 'PRIVACY.md') return from === 'en' ? 'privacy.html' : '../privacy.html';
    return REPO_BLOB + path.posix.normalize(`docs/${href}`);
  };
}

const repoLink = (href) => (/^(https?:|mailto:|#)/.test(href) ? href : REPO_BLOB + href);

/** Builds the whole site into `out` and returns the list of files written (relative paths). */
export function buildSite(out) {
  const source = read('site/index.html');
  const parts = homeParts(source);
  const written = [];
  const write = (rel, text) => {
    const file = path.join(out, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    written.push(rel.replace(/\\/g, '/'));
  };

  write('index.html', homePage(source, 'en', parts.STR));
  write('he/index.html', homePage(source, 'he', parts.STR));

  const policies = { en: read('docs/PRIVACY.md'), he: read('docs/PRIVACY.he.md') };
  for (const lang of ['en', 'he']) {
    write(`${lang === 'he' ? 'he/' : ''}privacy.html`, docPage({
      lang, file: 'privacy.html', parts, bodyLang: lang,
      title: UI[lang].privacyTitle, description: UI[lang].privacyDesc,
      body: markdown(policies[lang], privacyLink(lang)),
    }));
  }

  const changelog = markdown(releasedChangelog(read('CHANGELOG.md')), repoLink);
  for (const lang of ['en', 'he']) {
    write(`${lang === 'he' ? 'he/' : ''}changelog.html`, docPage({
      lang, file: 'changelog.html', parts, bodyLang: 'en', note: UI[lang].changelogNote,
      title: UI[lang].changelogTitle, description: UI[lang].changelogDesc, body: changelog,
    }));
  }

  for (const lang of SHOT_LANGS) {
    const dir = path.join(ROOT, 'store-assets', 'screenshots', lang);
    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.jpg'))) {
      const rel = `img/${lang}/${name}`;
      fs.mkdirSync(path.join(out, 'img', lang), { recursive: true });
      fs.copyFileSync(path.join(dir, name), path.join(out, rel));
      written.push(rel);
    }
  }
  write('.nojekyll', '');
  return written;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--out');
  const out = path.resolve(i > 0 ? process.argv[i + 1] : path.join(ROOT, '.artifacts', 'site'));
  if (out === ROOT || ROOT.startsWith(out + path.sep)) throw new Error(`refusing to build into ${out}`);
  fs.rmSync(out, { recursive: true, force: true });
  const files = buildSite(out);
  console.log(`Built the site into ${path.relative(ROOT, out) || out}: ${files.length} files`);
}
