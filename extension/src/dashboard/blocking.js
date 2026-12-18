// Settings → Blocking: which limits close a site, "5 more minutes", always-allowed sites, blocked hours,
// and the rule lock with the changes that wait because of it.
import { cancelPending, getPending, removeSettingsMapEntry, saveSettings, setSettingsMapEntry, updateSettingsList } from '../lib/storage.js';
import { isHoursRule, limitKey } from '../lib/rules.js';
import { canonicalJSON } from '../lib/integrity.js';
import { bucketDomain, clamp, esc, formatDuration, ruleCovers, weekdaysShort } from '../lib/utils.js';
import { categoryOrder } from '../lib/categories.js';
import { t, locale, categoryLabel } from '../lib/i18n.js';
import { $, actions, cleanDomain, send, setSettings, settings, toast, wireRemove } from './core.js';

const faint = (text) => `<span class="set-desc">${esc(text)}</span>`;

async function save(edit) {
  setSettings(await edit);
  renderBlocking();
  await send('settingsChanged');
}

// ---- which limits close the site ----
function allLimits() {
  const of = (kind, map, unit) => Object.entries(map).filter(([, m]) => m > 0).map(([name, minutes]) => ({ kind, name, minutes, unit }));
  return [
    ...(settings.dailyLimitMinutes > 0 ? [{ kind: 'daily', name: '', minutes: settings.dailyLimitMinutes, unit: 'day' }] : []),
    ...of('site', settings.siteLimits, 'day'), ...of('tagday', settings.tagDailyLimits, 'day'),
    ...of('cat', settings.categoryBudgets, 'week'), ...of('tag', settings.tagBudgets, 'week'),
  ];
}
export function limitLabel({ kind, name }) {
  if (kind === 'daily') return t('popup.limit.daily');
  if (kind === 'cat') return categoryLabel(name);
  return kind === 'site' ? name : `# ${name}`;
}

function renderLimitActions() {
  const host = $('#limitActions');
  const limits = allLimits();
  host.innerHTML = limits.length ? '' : faint(t('blocking.noLimits'));
  for (const limit of limits) {
    const key = limitKey(limit);
    const label = document.createElement('label');
    label.className = 'check-row';
    label.innerHTML = `<input type="checkbox"><span>${esc(limitLabel(limit))} · ${esc(formatDuration(limit.minutes * 60))} ${esc(t(`popup.period.${limit.unit}`))}</span>`;
    const box = label.querySelector('input');
    box.checked = settings.limitActions[key] === 'block';
    box.addEventListener('change', () => save(box.checked ? setSettingsMapEntry('limitActions', key, 'block') : removeSettingsMapEntry('limitActions', key)));
    host.appendChild(label);
  }
}

// ---- always allowed ----
function renderAllowed() {
  const host = $('#alwaysAllowed');
  host.innerHTML = '';
  for (const domain of settings.alwaysAllowed) {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span>${esc(domain)}</span><span class="x">✕</span>`;
    wireRemove(chip, () => save(updateSettingsList('alwaysAllowed', (list) => list.filter((d) => d !== domain))));
    host.appendChild(chip);
  }
}

/** The name a site is counted under: with subdomains grouped, a rule on web.example.com would never match. */
const trackedAs = (domain) => (domain && settings.groupSubdomains ? bucketDomain(domain) : domain);

async function addAllowed() {
  const input = $('#allowedDomain');
  if (!input.value.trim()) return;
  const domain = trackedAs(cleanDomain(input.value));
  if (!domain) { toast(t('toast.badDomain'), 'error'); return; }
  input.value = '';
  await save(updateSettingsList('alwaysAllowed', (list) => [...new Set([...list, domain])]));
}

// ---- blocked hours ----
const hoursText = (rule) => {
  const names = weekdaysShort(settings.language);
  const what = [...(rule.sites || []), ...(rule.categories || []).map(categoryLabel), ...(rule.tags || []).map((tag) => `# ${tag}`)].join(', ');
  const days = rule.days.length === 7 ? t('hours.everyDay') : [...rule.days].sort().map((d) => names[d]).join(' ');
  return `${what} · ${days} · ⁦${rule.from}–${rule.to}⁩`;
};

function renderHours() {
  const days = $('#hoursDays');
  const checked = new Set([...days.querySelectorAll('input:checked')].map((i) => Number(i.value)));
  days.innerHTML = '';
  weekdaysShort(settings.language).forEach((name, day) => {
    const label = document.createElement('label');
    label.className = `chip-check${checked.has(day) ? ' on' : ''}`;
    label.innerHTML = `<input type="checkbox" value="${day}" ${checked.has(day) ? 'checked' : ''}>${name}`;
    label.querySelector('input').addEventListener('change', (e) => label.classList.toggle('on', /** @type {HTMLInputElement} */ (e.target).checked));
    days.appendChild(label);
  });

  const what = $('#hoursWhat');
  const chosen = what.value;
  what.innerHTML = `<option value="sites">${esc(t('hours.sites'))}</option>`
    + categoryOrder(settings).map((c) => `<option value="cat:${esc(c)}">${esc(categoryLabel(c))}</option>`).join('')
    + Object.keys(settings.tags).map((tag) => `<option value="tag:${esc(tag)}"># ${esc(tag)}</option>`).join('');
  if ([...what.options].some((o) => o.value === chosen)) what.value = chosen;
  $('#hoursSites').classList.toggle('hidden', what.value !== 'sites');

  const list = $('#hoursList');
  list.innerHTML = settings.blockedHours.length ? '' : faint(t('hours.none'));
  for (const rule of settings.blockedHours) {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span>${esc(hoursText(rule))}</span><span class="x">✕</span>`;
    wireRemove(chip, () => save(updateSettingsList('blockedHours', (rules) => rules.filter((r) => canonicalJSON(r) !== canonicalJSON(rule)))));
    list.appendChild(chip);
  }
}

async function addHours() {
  const days = [...$('#hoursDays').querySelectorAll('input:checked')].map((i) => Number(i.value));
  const what = $('#hoursWhat').value;
  const typed = $('#hoursSites').value.split(/[,\s]+/).filter(Boolean);
  const sites = what === 'sites' ? typed.map((d) => trackedAs(cleanDomain(d))) : [];
  if (sites.includes('')) { toast(t('toast.badDomain'), 'error'); return; }
  const rule = {
    days, from: $('#hoursFrom').value, to: $('#hoursTo').value, sites: [...new Set(sites)],
    categories: what.startsWith('cat:') ? [what.slice(4)] : [], tags: what.startsWith('tag:') ? [what.slice(4)] : [],
  };
  if (!isHoursRule(rule) || rule.from === rule.to) { toast(t('hours.bad'), 'error'); return; }
  $('#hoursSites').value = '';
  await save(updateSettingsList('blockedHours', (rules) => [...rules.filter((r) => canonicalJSON(r) !== canonicalJSON(rule)), rule]));
  toast(t('hours.saved'), 'success');
}

// ---- the rule lock ----
const PATH_LABELS = {
  enabled: 'set.enabled', notifyLimits: 'set.notify', strictCounting: 'set.strict', 'media.watch': 'set.watch', 'media.maxMinutes': 'set.watchMax',
  idleSeconds: 'set.idle', weekStart: 'set.weekStart', groupSubdomains: 'set.group',
  dailyLimitMinutes: 'set.dailyLimit', limitExtensions: 'set.extensions', 'focus.strict': 'set.focusStrict', 'focus.mode': 'set.focusMode',
  'lock.delay': 'set.lock', siteLimits: 'th.limit', categoryBudgets: 'set.budgets', tagBudgets: 'tags.budgetPh', tagDailyLimits: 'tags.dailyPh',
  limitActions: 'set.limitActions', 'focus.blockCategories': 'set.focusBlock', 'focus.blockDomains': 'set.focusBlockDomains',
  'focus.schedule': 'set.focusSchedule', blockedHours: 'set.hours', 'focus.allowCategories': 'set.focusAllow', 'focus.allowDomains': 'set.focusAllowDomains',
  blacklist: 'set.blacklist', alwaysAllowed: 'set.alwaysAllowed', categoryMap: 'set.categories', customCategories: 'cat.own', tags: 'set.tags',
};

function describe(change) {
  const { path, entry, value } = change;
  const item = change.add ?? change.remove;
  const isCategory = path.endsWith('Categories');
  const name = (x) => (typeof x === 'string' ? (isCategory ? categoryLabel(x) : x) : path === 'blockedHours' ? hoursText(x) : x.time);
  const about = item !== undefined ? [entry, name(item)].filter(Boolean).join(': ') : ['categoryBudgets', 'customCategories'].includes(path) ? categoryLabel(entry)
    : path === 'limitActions' ? limitLabel({ kind: entry.slice(0, entry.indexOf(':')), name: entry.slice(entry.indexOf(':') + 1) }) : entry;
  const becomes = item !== undefined ? t(change.add !== undefined ? 'lock.added' : 'lock.removed')
    : value === undefined || (value === 0 && path !== 'weekStart') ? t('lock.removed')
      : typeof value === 'boolean' ? t(value ? 'lock.on' : 'lock.turnedOff')
        : path === 'weekStart' ? weekdaysShort()[value]
        : path === 'lock.delay' ? t(`lock.${value}`) : path === 'focus.mode' ? t(`focusMode.${value}`) : path === 'categoryMap' ? categoryLabel(value) : Array.isArray(value) ? value.join(', ') : String(value);
  return [t(PATH_LABELS[path]), about, becomes].filter(Boolean).join(' · ');
}

export const whenText = (at) => new Date(at).toLocaleString(locale(), new Date(at).toDateString() === new Date().toDateString()
  ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' });

async function renderPending() {
  const waiting = await getPending();
  $('#pendingBlock').classList.toggle('hidden', !waiting.length);
  const list = $('#pendingList');
  list.innerHTML = '';
  for (const change of waiting) {
    const row = document.createElement('div');
    row.className = 'pending-row';
    row.innerHTML = `<span>${esc(describe(change))}<br><small>${esc(t('lock.at', { when: whenText(change.at) }))}</small></span><button class="btn ghost">${esc(t('lock.keep'))}</button>`;
    row.querySelector('button').addEventListener('click', () => cancelPending(change.id));
    list.appendChild(row);
  }
}

/**
 * Something was just held back, wherever on this page it was asked for: say so, and show the rule as it still is.
 * @param {any} [before] @param {any} [after]
 */
export async function onPendingChanged(before = [], after = []) {
  announcePending(before, after);
  await actions.refresh();
  actions.fillSettingsForm();
}

/** Only the toast: the form is refilled later when someone is typing in it. @param {any} [before] @param {any} [after] */
export function announcePending(before = [], after = []) {
  const fresh = after.filter((p) => !before.some((b) => b.id === p.id));
  if (fresh.length && !document.hidden) setTimeout(() => toast(t('lock.toast', { when: whenText(fresh[0].at) })), 250);
}

export function renderBlocking() {
  renderLimitActions();
  renderAllowed();
  renderHours();
  $('#setExtensions').value = settings.limitExtensions;
  $('#setLock').value = settings.lock.delay;
  return renderPending();
}

export function wireBlocking() {
  $('#setExtensions').addEventListener('change', (e) => save(saveSettings({ limitExtensions: clamp(parseInt(e.target.value, 10) || 0, 0, 20) })));
  $('#setLock').addEventListener('change', (e) => save(saveSettings({ lock: { delay: e.target.value } })));
  $('#allowedAdd').addEventListener('click', addAllowed);
  $('#allowedDomain').addEventListener('keydown', (e) => { if (e.key === 'Enter') addAllowed(); });
  $('#hoursWhat').addEventListener('change', renderHours);
  $('#hoursAdd').addEventListener('click', addHours);
}

/** A site that isn't tracked has no time to count, so its limit would silently stop working: say so first. */
export function confirmUntrack(domains) {
  const limited = domains.filter((d) => Object.keys(settings.siteLimits).some((rule) => ruleCovers(rule, d) || ruleCovers(d, rule)));
  return !limited.length || confirm(t('confirm.untrackLimit', { d: limited.join(', ') }));
}
