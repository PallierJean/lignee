/**
 * "Listen" buttons: the record, a source, a translation read aloud (services/read-aloud.js).
 * A button pressed again, Escape or the L key stops the reading.
 */
import { S } from '../state.js';
import { esc } from '../utils/dom.js';
import { t, getLang } from '../i18n.js';
import { P, fullName } from '../model/people.js';
import { personStory } from '../model/narrative.js';
import { canListen, listening, listen, stopListening, onListenChange, linuxChrome } from '../services/read-aloud.js';
import { toast } from './toast.js';

const SPEAKER = '<svg class="ls-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'
  + '<path class="ls-wave" d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'
  + '<rect class="ls-stop" x="10" y="5.5" width="5" height="5" rx="1" fill="currentColor"/></svg>';

/** A record as it is read aloud: the name, the story of the life, the notes. */
export function recordText(id) {
  const p = P(id);
  if (!p) return '';
  return [fullName(p) + '.', personStory(id), p.notes ? t('notes') + ' : ' + p.notes : ''].filter(Boolean).join(' ');
}

/**
 * A "Listen" button for `text`, `key` naming what it reads; `label` is the key of its text.
 * Nothing where this browser cannot speak.
 */
export function listenButton(key, text, label = 'listen.source') {
  if (!canListen()) return '';
  const on = listening() === key;
  return `<button class="btn small ls-btn" type="button" data-act="listen" data-key="${esc(key)}" data-label="${label}" data-text="${esc(text)}" aria-pressed="${on}">`
    + `${SPEAKER}<span class="ls-txt">${t(on ? 'listen.stop' : label)}</span></button>`;
}

/** No voice: why, and what to do. */
const noVoice = () => toast(t(linuxChrome() ? 'listen.noVoiceLinux' : 'listen.noVoice'));

/** Reads what the button names, or stops if it is already being read. */
export async function toggleListen(el) {
  const key = el.dataset.key;
  if (listening() === key) {
    stopListening();
    return;
  }
  const text = key.startsWith('rec:') ? recordText(key.slice(4)) : el.dataset.text;
  if (!(await listen(key, text, getLang()))) noVoice();
}

/** L: the record of the person at the centre, read aloud or stopped. */
export async function toggleRecordListen() {
  if (listening()) {
    stopListening();
    return;
  }
  if (!P(S.focus)) return;
  if (!(await listen('rec:' + S.focus, recordText(S.focus), getLang()))) noVoice();
}

/** Every "Listen" button shows whether its text is being read. */
export function refreshListen() {
  const key = listening();
  for (const el of document.querySelectorAll('[data-act="listen"]')) {
    const on = el.dataset.key === key;
    el.setAttribute('aria-pressed', String(on));
    const label = t(on ? 'listen.stop' : el.dataset.label || 'listen.source');
    const txt = el.querySelector && el.querySelector('.ls-txt');
    if (txt) txt.textContent = label;
    else {
      el.title = label;
      el.setAttribute('aria-label', label);
    }
  }
}

onListenChange(refreshListen);

export { SPEAKER, canListen, stopListening, listening };
