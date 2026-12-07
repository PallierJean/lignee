/** A row of letters, A to Z, to show only the names starting with one (register, places). */
import { esc } from '../utils/dom.js';
import { norm } from '../utils/helpers.js';
import { t } from '../i18n.js';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** First letter of a name, without its accent ("Émery" → "E"); '' for none. */
export const initial = (name) => {
  const c = norm(name).charAt(0).toUpperCase();
  return LETTERS.includes(c) ? c : '';
};

/**
 * "All", then A to Z, each a button `data-act="<act>" data-letter`: `chosen` pressed, the letters
 * not in `present` greyed out. `label` names the row for screen readers.
 */
export function letterBar(present, chosen, act, label) {
  const button = (letter, text) => `<button type="button" data-act="${act}" data-letter="${letter}" aria-pressed="${chosen === letter}"`
    + `${letter && !present.has(letter) ? ' disabled' : ''}>${text}</button>`;
  return `<nav class="reg-letters" aria-label="${esc(label)}">${button('', t('reg.allLetters'))}`
    + LETTERS.map((l) => button(l, l)).join('') + '</nav>';
}
