// What each version brought, shown on the what's-new page after an update and, shorter, in the popup.
// Pure (no chrome, no DOM): the texts are keys into the locale files, so every language has them.

export const HISTORY_URL = 'https://github.com/DrummingBird1/timetrack-extension/blob/main/CHANGELOG.md';
export const SUPPORT_LINKS = /** @type {const} */ ([
  ['Ko-fi', 'https://ko-fi.com/solvaris1'],
  ['Buy Me a Coffee', 'https://buymeacoffee.com/solvaris'],
  ['Patreon', 'https://www.patreon.com/c/Solvaris'],
]);

/** The project's page on the Solvaris site, in Hebrew when the interface is Hebrew. */
export const siteUrl = (lang) => `https://solvaris-website.pages.dev${lang === 'he' ? '/he' : ''}/projects/timetrack/`;

const lines = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

/** Newest first. `summary` is the popup's version: three to five lines. */
export const RELEASES = [
  {
    version: '3.0.0', name: 'wn.300.name',
    summary: lines('wn.300.s', 4), added: lines('wn.300.a', 6), changed: lines('wn.300.c', 3), fixed: lines('wn.300.f', 3),
  },
];

/** The notes of a version, or of the newest one before it (a patch without notes of its own). */
export function releaseFor(version) {
  return RELEASES.find((r) => compareVersions(r.version, version) <= 0) || null;
}

export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** Whether an onInstalled event is a real update: a reload of the same version (development) and a downgrade are not. */
export const isUpdate = (details, current) =>
  details?.reason === 'update' && !!details.previousVersion && compareVersions(details.previousVersion, current) < 0;

/**
 * The popup card's record after an update. A patch with no notes of its own shows the same notes again, so a card
 * the person closed for them stays closed.
 */
export function nextUpdateNote(previous, from, version, at) {
  const same = !!previous?.closed && releaseFor(from) !== null && releaseFor(from) === releaseFor(version);
  return { version, from, at, ...(same ? { closed: true } : {}) };
}

/** The summary card stays in the popup after an update until it is closed. */
export const showUpdateCard = (note, current) => !!note && note.version === current && !note.closed;
