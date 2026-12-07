/** Short message at the bottom of the screen (confirmation or error). */
import { $, esc } from '../utils/dom.js';
import { t } from '../i18n.js';

let timer;

export function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = 'toast' + (isError ? ' bad' : '');
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { el.hidden = true; }, isError ? 5200 : 2400);
}

/**
 * Message that stays until it is acted on, with a button: `act` is its data-act (events.js).
 * Used to offer reloading when a new version of the application is ready.
 */
export function toastAction(message, label, act) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(message)}</span> <button class="btn small" type="button" data-act="${esc(act)}">${esc(label)}</button>`;
  el.className = 'toast with-action';
  el.hidden = false;
  clearTimeout(timer);
}

/**
 * Shows a failed action: the storage already explained its own errors; anything else
 * (a bug) gets a generic message and goes to the console instead of failing silently.
 */
export function reportError(e) {
  if (e && e.reported) return;
  console.error(e);
  toast(t('err.unexpected'), true);
}
