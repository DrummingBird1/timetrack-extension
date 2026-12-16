// Settings-tab list editors: focus categories/domains, never-track list, category mappings.
import { setSettingsMapEntry, removeSettingsMapEntry, updateSettingsList } from '../lib/storage.js';
import { weekdaysShort, esc } from '../lib/utils.js';
import { categoryDef, categoryOrder, categoryTable } from '../lib/categories.js';
import { t, categoryLabel } from '../lib/i18n.js';
import { $, settings, setSettings, toast, send, cleanDomain, actions, wireRemove } from './core.js';
import { confirmUntrack } from './blocking.js';

export function updateFocusModeFields() {
  const allow = settings.focus.mode === 'allow';
  $('#focusBlockField').classList.toggle('hidden', allow);
  $('#focusAllowField').classList.toggle('hidden', !allow);
}

export function renderFocusCats(hostSel, settingKey) {
  const host = $(hostSel);
  host.innerHTML = '';
  const chosen = new Set(settings.focus[settingKey]);
  for (const key of categoryOrder(settings)) {
    if (key === 'other') continue;
    const def = categoryDef(key, categoryTable(settings));
    const label = document.createElement('label');
    label.className = 'chip-check' + (chosen.has(key) ? ' on' : '');
    label.innerHTML = `<input type="checkbox" ${chosen.has(key) ? 'checked' : ''}>
      <span class="dot" style="background:${def.color}"></span>${categoryLabel(key)}`;
    label.querySelector('input').addEventListener('change', async (e) => {
      const checked = /** @type {HTMLInputElement} */ (e.target).checked;
      setSettings(await updateSettingsList(`focus.${settingKey}`, (list) => (checked ? [...new Set([...list, key])] : list.filter((k) => k !== key))));
      label.classList.toggle('on', checked);
    });
    host.appendChild(label);
  }
}

// Removable chips for a focus domain list (blockDomains / allowDomains).
export function renderFocusDomains(hostSel, settingKey) {
  const host = $(hostSel);
  host.innerHTML = '';
  for (const domain of settings.focus[settingKey] || []) {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span>${esc(domain)}</span><span class="x">✕</span>`;
    wireRemove(chip, async () => {
      setSettings(await updateSettingsList(`focus.${settingKey}`, (list) => list.filter((d) => d !== domain)));
      renderFocusDomains(hostSel, settingKey);
    });
    host.appendChild(chip);
  }
}

export async function addFocusDomain(inputSel, settingKey, hostSel) {
  const input = $(inputSel);
  if (!input.value.trim()) return;
  const domain = cleanDomain(input.value);
  if (!domain) { toast(t('toast.badDomain'), 'error'); return; }
  setSettings(await updateSettingsList(`focus.${settingKey}`, (list) => [...new Set([...list, domain])]));
  input.value = '';
  renderFocusDomains(hostSel, settingKey);
}

// ---- never-track blacklist editor ----
export function renderBlacklist() {
  const list = $('#blacklistList');
  list.innerHTML = '';
  const entries = settings.blacklist || [];
  if (!entries.length) {
    list.innerHTML = `<span style="color:var(--text-faint);font-size:12.5px">${t('blacklist.none')}</span>`;
    return;
  }
  for (const domain of entries) {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span>🚫 ${esc(domain)}</span><span class="x">✕</span>`;
    wireRemove(chip, async () => {
      setSettings(await updateSettingsList('blacklist', (list) => list.filter((d) => d !== domain)));
      await send('settingsChanged');
      renderBlacklist();
      toast(t('toast.blacklistRemoved', { d: domain }), 'success');
    });
    list.appendChild(chip);
  }
}

export async function addBlacklist() {
  const input = $('#blacklistDomain');
  if (!input.value.trim()) return;
  const domain = cleanDomain(input.value);
  if (!domain) { toast(t('toast.badDomain'), 'error'); return; }
  if (!confirmUntrack([domain])) return;
  setSettings(await updateSettingsList('blacklist', (list) => [...new Set([...list, domain])]));
  await send('settingsChanged');
  input.value = '';
  renderBlacklist();
  toast(t('toast.blacklistAdded', { d: domain }), 'success');
}

// ---- category editor ----
export function renderCategoryEditor() {
  const sel = $('#catSelect');
  sel.innerHTML = '';
  for (const key of categoryOrder(settings)) {
    const o = document.createElement('option');
    o.value = key; o.textContent = categoryLabel(key);
    sel.appendChild(o);
  }
  const list = $('#catList');
  list.innerHTML = '';
  const entries = Object.entries(settings.categoryMap);
  if (!entries.length) { list.innerHTML = `<span style="color:var(--text-faint);font-size:12.5px">${t('cat.none')}</span>`; return; }
  for (const [domain, cat] of entries) {
    const def = categoryDef(cat, categoryTable(settings));
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `<span class="dot" style="background:${def.color}"></span>
      <span>${esc(domain)} → ${categoryLabel(cat)}</span>
      <span class="x" data-domain="${esc(domain)}">✕</span>`;
    wireRemove(chip, async () => {
      setSettings(await removeSettingsMapEntry('categoryMap', domain));
      renderCategoryEditor();
      actions.rerenderCharts();
    });
    list.appendChild(chip);
  }
}

export async function addCategoryMapping() {
  const domain = cleanDomain($('#catDomain').value);
  const cat = $('#catSelect').value;
  if (!$('#catDomain').value.trim()) return;
  if (!domain) { toast(t('toast.badDomain'), 'error'); return; }
  setSettings(await setSettingsMapEntry('categoryMap', domain, cat));
  $('#catDomain').value = '';
  renderCategoryEditor();
  actions.rerenderCharts();
  toast(t('toast.catSaved', { d: domain, c: categoryLabel(cat) }), 'success');
}

// ---- scheduled focus sessions (settings.focus.schedule) ----
export function renderSchedule() {
  const daysHost = $('#scheduleDays');
  const checked = new Set([...daysHost.querySelectorAll('input:checked')].map((i) => Number(i.value)));
  const names = weekdaysShort(settings.language);
  daysHost.innerHTML = '';
  for (let day = 0; day < 7; day++) {
    const label = document.createElement('label');
    label.className = `chip-check${checked.has(day) ? ' on' : ''}`;
    label.innerHTML = `<input type="checkbox" value="${day}" ${checked.has(day) ? 'checked' : ''}>${names[day]}`;
    label.querySelector('input').addEventListener('change', (e) => label.classList.toggle('on', /** @type {HTMLInputElement} */ (e.target).checked));
    daysHost.appendChild(label);
  }

  const list = $('#scheduleList');
  list.innerHTML = '';
  const entries = settings.focus.schedule || [];
  if (!entries.length) {
    list.innerHTML = `<span style="color:var(--text-faint);font-size:12.5px">${t('schedule.none')}</span>`;
    return;
  }
  entries.forEach((slot) => {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    const dayNames = slot.days.map((d) => names[d]).join(' ');
    chip.innerHTML = `<span>${esc(t('schedule.entry', { days: dayNames, time: slot.time, m: slot.minutes }))}</span>
      <span class="x" role="button" tabindex="0" aria-label="${t('btn.remove')}">✕</span>`;
    const remove = async () => {
      // The entry is found by what it says, not by where it was when this list was drawn.
      // Compared field by field: Chrome returns stored objects with their keys re-ordered.
      const same = (entry) => entry.time === slot.time && entry.minutes === slot.minutes && String(entry.days) === String(slot.days);
      setSettings(await updateSettingsList('focus.schedule', (list) => {
        const at = list.findIndex(same);
        return list.filter((_, i) => i !== at);
      }));
      renderSchedule();
      send('settingsChanged');
    };
    const x = chip.querySelector('.x');
    x.addEventListener('click', remove);
    x.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); } });
    list.appendChild(chip);
  });
}

export async function addScheduleEntry() {
  const days = [...$('#scheduleDays').querySelectorAll('input:checked')].map((i) => Number(i.value));
  const time = $('#scheduleTime').value;
  const minutes = Math.max(1, Math.min(240, Math.round(Number($('#scheduleMinutes').value) || settings.focus.defaultMinutes || 25)));
  if (!days.length || !/^\d{2}:\d{2}$/.test(time)) { toast(t('schedule.pickDays'), 'error'); return; }
  setSettings(await updateSettingsList('focus.schedule', (list) => [...list, { days, time, minutes }]));
  renderSchedule();
  send('settingsChanged');
  toast(t('toast.scheduleSaved'), 'success');
}
