/** Register: everyone, grouped by surname, with search. */
import { S } from '../state.js';
import { $, esc } from '../utils/dom.js';
import { norm } from '../utils/helpers.js';
import { t, getLang } from '../i18n.js';
import { P, given, surname, maiden, lifeYears, byBirth, queryWords, matchesWords } from '../model/people.js';

export function renderRegister() {
  const list = $('#reglist');

  if (!S.people.size) {
    list.innerHTML = `<p class="nofocus reg-empty">${t('reg.empty')}</p>`;
    return;
  }

  const words = queryWords(S.query);
  const groups = new Map();
  for (const [id, p] of S.people) {
    if (!matchesWords(p, words)) continue;
    // A woman is listed under her married name and under her maiden name
    const names = [surname(p), maiden(p)].filter(Boolean);
    for (const key of names.length ? names : [t('noSurname')]) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(id);
    }
  }

  if (!groups.size) {
    list.innerHTML = `<p class="nofocus reg-empty">${t('noMatch', esc(S.query))}</p>`;
    return;
  }

  // A to Z: the surnames starting with the letter chosen; a letter without one can't be chosen
  const all = [...groups.keys()].sort((a, b) => a.localeCompare(b, getLang()));
  const present = new Set(all.map(initial));
  if (!present.has(S.regLetter)) S.regLetter = '';
  const keys = S.regLetter ? all.filter((key) => initial(key) === S.regLetter) : all;
  list.innerHTML = letterBar(present) + keys.map((key) => {
    const ids = groups.get(key).sort(byBirth);
    const rows = ids.map((id) => {
      const p = P(id);
      // Under the maiden name, the married name is recalled, and vice versa
      const other = maiden(p) && surname(p) ? (key === maiden(p) ? t('married') + ' ' + surname(p) : t('nee') + ' ' + maiden(p)) : '';
      const place = p.birthPlace ? `<span class="pl"> · ${esc(p.birthPlace)}</span>` : '';
      return `<button class="reg-row${id === S.focus ? ' cur' : ''}" type="button" data-act="focus" data-id="${esc(id)}">`
        + `<span class="nm">${esc(given(p) || '—')}${other ? `<span class="pl"> ${esc(other)}</span>` : ''}${place}</span><span class="y">${esc(lifeYears(p))}</span></button>`;
    }).join('');
    return `<div class="reg-group"><h4>${esc(key)}<span>${ids.length}</span></h4>${rows}</div>`;
  }).join('');
}

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** First letter of a surname, without its accent ("Émery" → "E"); '' for none (no surname). */
const initial = (key) => {
  const c = norm(key).charAt(0).toUpperCase();
  return LETTERS.includes(c) ? c : '';
};

/** "All", then A to Z: the letter chosen pressed, the letters without a surname greyed out. */
function letterBar(present) {
  const button = (letter, label) => `<button type="button" data-act="reg-letter" data-letter="${letter}" aria-pressed="${S.regLetter === letter}"`
    + `${letter && !present.has(letter) ? ' disabled' : ''}>${label}</button>`;
  return `<nav class="reg-letters" aria-label="${t('reg.letters')}">${button('', t('reg.allLetters'))}`
    + LETTERS.map((l) => button(l, l)).join('') + '</nav>';
}
