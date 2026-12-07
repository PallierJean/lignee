/**
 * Filling the records from an act read: the local server's language model (Ollama, see voice.js)
 * finds the people, dates and places in the text (model/act-fill.js). Only with the local server
 * and Ollama installed: the page asks once, as for the voice commands.
 */
import { S } from '../state.js';
import { t } from '../i18n.js';
import { voiceEngines } from './voice.js';
import { cleanAct } from '../model/act-fill.js';

let ready = false;

/** Asks the server once whether its language model can read acts; resolves to true or false. */
export function checkFill() {
  if (S.mode !== 'file') return Promise.resolve(false);
  return voiceEngines().then((e) => {
    ready = e.understand === 'server';
    return ready;
  });
}

/** True if this computer's language model can fill the records (known after checkFill). */
export const canFill = () => ready && S.mode === 'file';

/** The people, dates and places of the act whose text is `text` (model/act-fill.js cleanAct). */
export async function extractAct(text) {
  let r;
  try {
    r = await fetch('api/acts/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  } catch (e) {
    throw new Error(t('fill.noServer'));
  }
  if (!r.ok) throw new Error((await r.text().catch(() => '')) || t('fill.failed'));
  return cleanAct((await r.json()).act);
}
