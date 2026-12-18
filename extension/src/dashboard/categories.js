// Categories the way one person sees them: their own categories and scores (Settings), a site's
// category and score (its detail card), and the queue of sites nobody has categorised (Sites tab).
import { saveCategory, removeCategory, setSettingsMapEntry, removeSettingsMapEntry } from '../lib/storage.js';
import { byCategory, focusScore, uncategorizedSites } from '../lib/stats.js';
import { categorize, categoryDef, categoryOrder, categoryTable, isCustomCategory, suggestCategory } from '../lib/categories.js';
import { formatDuration } from '../lib/utils.js';
import { errorText } from '../lib/errors.js';
import { t, categoryLabel } from '../lib/i18n.js';
import { $, settings, setSettings, iconFor, toast, send, actions } from './core.js';

const SCORES = [[1, 'score.good'], [0, 'score.neutral'], [-1, 'score.bad']];
const QUEUE_ROWS = 3;                 // the next ones move up as these are done

/** @param {string} tag @param {Record<string, any>} [props] @param {...(Node | string)} children @returns {any} */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'aria') node.setAttribute('aria-label', value);
    else if (key === 'color') node.style.setProperty('--c', value);
    else node[key] = value;
  }
  node.append(...children);
  return node;
}

/** @param {{ value: number | '', label: string, inherit?: string }} what  inherit: the text of an extra "no score of its own" choice */
function scoreSelect({ value, label, inherit }) {
  const select = el('select', { className: 'score-select', aria: label });
  if (inherit) select.append(el('option', { value: '', textContent: inherit }));
  for (const [score, key] of SCORES) select.append(el('option', { value: String(score), textContent: t(/** @type {string} */ (key)) }));
  select.value = String(value);
  return select;
}

function categorySelect(value, label) {
  const select = el('select', { aria: label });
  for (const key of categoryOrder(settings)) select.append(el('option', { value: key, textContent: categoryLabel(key) }));
  select.value = value;
  return select;
}

/** Save, then draw again whatever on this page names a category. */
async function save(write, message) {
  try {
    setSettings(await write);
  } catch (err) {
    toast(errorText(err), 'error');
    return false;
  }
  send('settingsChanged');
  await actions.refresh();
  if (message) toast(message(), 'success');
  return true;
}

// ---- Settings: the categories themselves ----
export function renderOwnCategories() {
  const host = $('#ownCats');
  host.replaceChildren();
  const table = categoryTable(settings);
  for (const key of categoryOrder(settings)) {
    const def = categoryDef(key, table);
    const label = categoryLabel(key);
    const score = scoreSelect({ value: /** @type {any} */ (def.score), label: t('score.of', { c: label }) });
    const row = el('div', { className: `own-cat${isCustomCategory(key) ? ' own-cat-mine' : ''}` });
    if (isCustomCategory(key)) {
      const own = settings.customCategories[key];
      const color = el('input', { type: 'color', value: own.color, aria: t('cat.colorOf', { c: label }) });
      const name = el('input', { type: 'text', value: own.name, maxLength: 30, aria: t('cat.nameOf', { c: label }) });
      const change = async (patch) => { if (!(await save(saveCategory({ id: key, ...own, ...patch }), () => t('cat.saved')))) renderOwnCategories(); };
      color.addEventListener('change', () => change({ color: color.value }));
      name.addEventListener('change', () => change({ name: name.value }));
      score.addEventListener('change', () => change({ score: Number(score.value) }));
      const remove = el('button', { className: 'btn ghost', textContent: t('btn.remove'), aria: t('cat.removeOf', { c: label }) });
      remove.addEventListener('click', () => { if (confirm(t('cat.confirmRemove', { c: label }))) save(removeCategory(key)); });
      row.append(color, name, score, remove);
    } else {
      score.addEventListener('change', () => {
        const value = Number(score.value);
        save(value === categoryDef(key).score ? removeSettingsMapEntry('scoreOverrides', `cat:${key}`) : setSettingsMapEntry('scoreOverrides', `cat:${key}`, value), () => t('cat.saved'));
      });
      row.append(el('span', { className: 'dot', color: def.color }), el('span', { className: 'own-cat-name', textContent: label }), score);
    }
    host.append(row);
  }
  const fresh = $('#newCatScore');
  const chosen = fresh.value;
  fresh.replaceChildren(...SCORES.map(([score, key]) => el('option', { value: String(score), textContent: t(/** @type {string} */ (key)) })));
  fresh.value = chosen || '0';
}

async function addOwnCategory() {
  const name = $('#newCatName');
  if (!name.value.trim()) return;
  if (await save(saveCategory({ name: name.value, color: $('#newCatColor').value, score: Number($('#newCatScore').value) }), () => t('cat.saved'))) name.value = '';
}

export function wireCategories() {
  $('#newCatAdd').addEventListener('click', addOwnCategory);
  $('#newCatName').addEventListener('keydown', (e) => { if (e.key === 'Enter') addOwnCategory(); });
}

// ---- a site's detail card ----
/** Choose the site's category, and a score of its own when it doesn't behave like the rest of the category. */
export function siteCategoryControls(domain, onSaved) {
  const category = categorySelect(categorize(domain, categoryTable(settings)), `${t('detail.category')}: ${domain}`);
  const own = settings.scoreOverrides[`site:${domain}`];
  const score = scoreSelect({ value: own ?? '', label: t('score.of', { c: domain }), inherit: t('score.inherit') });
  category.addEventListener('change', async () => {
    if (await save(setSettingsMapEntry('categoryMap', domain, category.value), () => t('toast.catSaved', { d: domain, c: categoryLabel(category.value) }))) onSaved();
  });
  score.addEventListener('change', async () => {
    const key = `site:${domain}`;
    if (await save(score.value === '' ? removeSettingsMapEntry('scoreOverrides', key) : setSettingsMapEntry('scoreOverrides', key, Number(score.value)), () => t('cat.saved'))) onSaved();
  });
  return [category, score];
}

// ---- Sites tab: the queue ----
const scoreOf = (agg) => focusScore(byCategory(agg, categoryTable(settings)));

/** @param {{ agg: Record<string, any> }} source */
export function renderQueue(source, focusRow = -1) {
  const table = categoryTable(settings);
  const queue = uncategorizedSites(source.agg, table);
  $('#queuePanel').classList.toggle('hidden', !queue.length);
  if (!queue.length) return;
  const total = Object.values(source.agg).reduce((sum, s) => sum + s.t, 0) || 1;
  const unknown = queue.reduce((sum, s) => sum + s.t, 0);
  $('#queueCount').textContent = t('queue.count', { n: queue.length });
  $('#queueEffect').textContent = t('queue.effect', { time: formatDuration(unknown), pct: Math.round((unknown / total) * 100), score: scoreOf(source.agg) });

  const keys = categoryOrder(settings);
  const rows = queue.slice(0, QUEUE_ROWS).map((site, index) => {
    const suggestion = suggestCategory(site.domain);
    const choose = async (key) => {
      const before = scoreOf(source.agg);
      setSettings(await setSettingsMapEntry('categoryMap', site.domain, key));
      send('settingsChanged');
      await actions.refresh();
      renderQueue(source, index);
      const after = scoreOf(source.agg);
      toast(t(before === after ? 'queue.doneSame' : 'queue.done', { d: site.domain, c: categoryLabel(key), from: before, to: after }), 'success');
    };
    // The suggestion comes first; every choice keeps the number it has in the list of categories.
    const order = suggestion ? [suggestion, ...keys.filter((k) => k !== suggestion)] : keys;
    const buttons = order.map((key) => {
      const label = key === suggestion ? t('queue.suggest', { c: categoryLabel(key) }) : key === 'other' ? t('queue.leave') : categoryLabel(key);
      const button = el('button', { className: `chip-check${key === suggestion ? ' on' : ''}`, aria: `${site.domain}: ${label}` },
        el('span', { className: 'dot', color: categoryDef(key, table).color }), label);
      button.addEventListener('click', () => choose(key));
      return button;
    });
    const row = el('div', { className: 'queue-row' },
      el('div', { className: 'site-cell' }, el('img', { src: iconFor(site.domain), alt: '', loading: 'lazy' }), el('span', { className: 'dom', textContent: site.domain }),
        el('span', { className: 'queue-time', textContent: formatDuration(site.t) })),
      el('div', { className: 'chip-checks' }, ...buttons));
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', site.domain);
    row.addEventListener('keydown', (e) => {
      const key = /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey ? keys[Number(e.key) - 1] : '';
      if (key) { e.preventDefault(); choose(key); }
    });
    return row;
  });
  $('#queueList').replaceChildren(...rows);
  if (focusRow >= 0) /** @type {any} */ (rows[Math.min(focusRow, rows.length - 1)]?.querySelector('button'))?.focus();
}
