// Tags: your own groups of sites ("Work", "Uni", "Side project"). The Settings editor creates
// them; the Overview panel shows the time each one took in the selected range. A site can carry
// several tags, and a tag entry covers its subdomains too.
import { saveTag, removeTag, getDays } from '../lib/storage.js';
import { cleanTagName, cleanDomain, formatDuration, esc, rangeKeys, addDays, parseDayKey } from '../lib/utils.js';
import { tagSeconds, trend } from '../lib/stats.js';
import { t } from '../lib/i18n.js';
import { $, settings, setSettings, cache, currentRange, toast, send } from './core.js';

const MAX_TAGS = 30;
const MAX_SITES = 200;
let editing = null;          // the name of the tag in the form, while one is being edited

// ---- Settings: editor ----
// The two number fields of the form: [selector, the settings map it edits, its largest value,
// placeholder key, the key that words a current value].
/** @type {Array<[string, string, number, string, string]>} */
const NUMBERS = [['#tagBudget', 'tagBudgets', 10080, 'tags.budgetPh', 'tags.budgetChip'], ['#tagDaily', 'tagDailyLimits', 1440, 'tags.dailyPh', 'tags.dailyChip']];

/** Put a tag into the form (or empty the form). While editing, an empty number keeps the current one. */
function showInForm(name) {
  editing = name;
  $('#tagName').value = name || '';
  $('#tagDomains').value = name ? settings.tags[name].join(', ') : '';
  for (const [input, map, , placeholder, shown] of NUMBERS) {
    const current = name ? settings[map]?.[name] : 0;
    $(input).value = '';
    $(input).placeholder = current ? t(shown, { n: current }) : t(placeholder);     // "600 min a week", not a bare number
  }
  $('#tagAdd').textContent = t(name ? 'btn.save' : 'btn.add');
  $('#tagCancel').classList.toggle('hidden', !name);
  $('#tagEditing').textContent = name ? t('tags.editing', { n: name }) : '';
}

/** A chip control that works with the mouse and the keyboard. */
function onActivate(el, run) {
  el.addEventListener('click', run);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
}

export function renderTagEditor() {
  if (editing && !Object.hasOwn(settings.tags || {}, editing)) showInForm(null);      // removed elsewhere
  const list = $('#tagList');
  list.innerHTML = '';
  const entries = Object.entries(settings.tags || {});
  if (!entries.length) {
    list.innerHTML = `<span style="color:var(--text-faint);font-size:12.5px">${t('tags.none')}</span>`;
    return;
  }
  for (const [name, domains] of entries) {
    const budget = (settings.tagBudgets || {})[name];
    const daily = (settings.tagDailyLimits || {})[name];
    const numbers = [budget ? t('tags.budgetChip', { n: budget }) : '', daily ? t('tags.dailyChip', { n: daily }) : ''].filter(Boolean);
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span><b>${esc(name)}</b> · <bdi>${esc(domains.slice(0, 3).join(', '))}${domains.length > 3 ? ` +${domains.length - 3}` : ''}</bdi>${numbers.map((n) => ` · ${esc(n)}`).join('')}</span>
      <span class="edit" role="button" tabindex="0" aria-label="${esc(t('tags.edit', { n: name }))}">✎</span>
      <span class="x" role="button" tabindex="0" aria-label="${esc(t('btn.remove'))}">✕</span>`;
    onActivate(chip.querySelector('.edit'), () => { showInForm(name); $('#tagName').focus(); });
    onActivate(chip.querySelector('.x'), async () => {
      setSettings(await removeTag(name));
      renderTagEditor();
      toast(t('tags.removed', { n: name }), 'success');
      send('settingsChanged');
    });
    list.appendChild(chip);
  }
}

/** What a number field asks for: undefined (leave as it is) when empty, else 0 (remove) or the minutes. */
function minutesIn(input, max) {
  const raw = $(input).value.trim();
  const value = Math.round(Number(raw));
  return raw === '' || !(value >= 0) ? undefined : Math.min(max, value);
}

export async function addTag() {
  const name = cleanTagName($('#tagName').value);
  if (!name) { toast(t('tags.badName'), 'error'); return; }
  const domains = [...new Set($('#tagDomains').value.split(/[,\s]+/).map(cleanDomain).filter(Boolean))];
  if (!domains.length) { toast(t('tags.noDomains'), 'error'); return; }
  const exists = Object.hasOwn(settings.tags || {}, name);
  if (!editing && exists && !confirm(t('tags.confirmReplace', { n: name }))) return;
  if (!editing && !exists && Object.keys(settings.tags || {}).length >= MAX_TAGS) {
    toast(t('tags.tooMany', { n: MAX_TAGS }), 'error');
    return;
  }
  const [weekly, daily] = NUMBERS.map(([input, , max]) => minutesIn(input, max));
  try {
    // The limit stops a tag growing past it here; a longer one (joined from two devices) is not cut.
    const room = Math.max(MAX_SITES, settings.tags?.[editing || name]?.length || 0);
    setSettings(await saveTag({ previousName: editing || undefined, name, domains: domains.slice(0, room), weekly, daily }));
  } catch (e) {
    if (e.code !== 'TAG_EXISTS') throw e;
    toast(t('tags.nameTaken', { n: name }), 'error');
    return;
  }
  showInForm(null);
  renderTagEditor();
  toast(t('tags.saved', { n: name }), 'success');
  send('settingsChanged');
}

export function wireTags() {
  $('#tagAdd').addEventListener('click', addTag);
  $('#tagCancel').addEventListener('click', () => showInForm(null));
  $('#tagDomains').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTag(); });
}

// ---- Overview: time per tag in the selected range ----
const deltaText = (pct) => (pct == null ? '' : ` · ${pct > 0 ? '▲' : pct < 0 ? '▼' : '•'} ${Math.abs(pct)}%`);

export async function renderTagPanel() {
  const wrap = $('#tagWrap');
  const rows = tagSeconds(cache.days, settings.tags || {});
  wrap.classList.toggle('hidden', !rows.length);
  if (!rows.length) return;
  // The previous period of the same length (only for fixed day-count ranges, as on the summary cards).
  let previous = {};
  if (typeof currentRange === 'number' && currentRange !== 1 && cache.keys.length) {
    const prevEnd = addDays(parseDayKey(cache.keys[0]), -1);
    previous = Object.fromEntries(tagSeconds(await getDays(rangeKeys(currentRange, prevEnd)), settings.tags).map((r) => [r.tag, r.seconds]));
  }
  const max = rows[0].seconds;
  const host = $('#tagPanel');
  host.innerHTML = '';
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'cb-row';
    row.innerHTML = `
      <div class="cb-top">
        <span class="lbl">${esc(r.tag)}</span>
        <span class="cb-time">${formatDuration(r.seconds)} · ${t('tags.sites', { n: r.sites })}${deltaText(trend(r.seconds, previous[r.tag]))}</span>
      </div>
      <div class="cb-track"><div class="cb-fill" style="width:${Math.max(2, (r.seconds / max) * 100)}%;background:var(--accent)"></div></div>`;
    host.appendChild(row);
  }
}
