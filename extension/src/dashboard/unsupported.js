// Takes off the dashboard what this browser can't do, so no screen offers or promises it: the folder
// features where a folder can't be picked, and real site icons where there is no local icon API.
import { canPickFolder, hasFaviconApi } from '../lib/platform.js';
import { $ } from './core.js';

const hide = (el) => el.classList.add('unsupported');
/** Another text for an element that localize() fills in. Call before the page is localized. */
const reword = (el, key) => el.setAttribute('data-i18n', key);

export function hideUnsupported() {
  if (!hasFaviconApi()) hide($('#setRealFavicons').closest('.setting-row'));
  if (canPickFolder()) return;
  hide($('#setLocalEnabled').closest('.setting-row'));
  hide($('#localPick').closest('.field-block'));
  // The report can still be downloaded by hand; only writing it on a schedule needs a folder.
  hide($('#setReportFreq'));
  reword($('#lbl-setReportFreq'), 'set.reportDownload');
  reword($('#desc-setReportFreq'), 'set.reportDownloadDesc');
  const channel = $('#devChanFolder').closest('.check-row');
  hide(channel);
  hide(channel.nextElementSibling);
  reword($('[data-i18n="welcome.tip3"]'), 'welcome.tip3NoFolder');
}
