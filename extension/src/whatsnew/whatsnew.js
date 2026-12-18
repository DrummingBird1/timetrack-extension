// The page an update opens: what the new version brought, in the interface language, with the full history
// and the project's links. Everything is in the package; nothing is loaded from the network.
import { getMeta, getSettings } from '../lib/storage.js';
import { setLang, getLang, t, dir, localize } from '../lib/i18n.js';
import { HISTORY_URL, SUPPORT_LINKS, releaseFor, siteUrl } from '../lib/releaseNotes.js';

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);

function link(text, href) {
  const a = document.createElement('a');
  Object.assign(a, { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' });
  return a;
}

async function init() {
  const settings = await getSettings();
  if (settings.theme === 'light' || settings.theme === 'dark') document.documentElement.dataset.theme = settings.theme;
  await setLang(settings.language || 'he', settings.customCategories);
  document.documentElement.lang = getLang();
  document.documentElement.dir = dir();
  localize(document);

  const version = chrome.runtime.getManifest().version;
  const release = releaseFor(version);
  const note = (await getMeta()).updateNote;
  $('kicker').textContent = t('wn.version', { v: version });
  $('title').textContent = release ? t(release.name) : t('wn.title');
  document.title = `TimeTrack — ${t('wn.title')}`;
  if (note?.version === version && note.from) {
    $('from').textContent = t('wn.from', { v: note.from });
    $('from').hidden = false;
  }
  for (const part of /** @type {const} */ (['added', 'changed', 'fixed'])) {
    const keys = release?.[part] || [];
    const list = $(part).querySelector('ul');
    for (const key of keys) list.append(Object.assign(document.createElement('li'), { textContent: t(key) }));
    $(part).hidden = !keys.length;
  }
  $('history').href = HISTORY_URL;
  $('openDashboard').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('supportLinks').append(link(t('site.more'), siteUrl(getLang())), ...SUPPORT_LINKS.map(([name, url]) => link(name, url)));
}

init();
