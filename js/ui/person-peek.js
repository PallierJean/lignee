/**
 * A person's card while the mouse rests on a link to them (the relatives of a record, the names
 * in the analysis views): portrait, dates and places, occupation, parents, unions and children.
 * Only with a mouse: a tap opens the record as before.
 */
import { esc } from '../utils/dom.js';
import { longDate } from '../utils/dates.js';
import { t } from '../i18n.js';
import { P, fullName, photoOf, avatarOf, lifeYears, partnersOf, childrenOf } from '../model/people.js';
import { occupationLabel } from '../model/occupations.js';

const DELAY = 350; // the mouse rests on the link this long first
const GAP = 10;    // between the link and the card
const WIDTH = 300;

// Links to a person: the relatives of a record, and the names in the lists
const LINKS = '.chip[data-act="focus"][data-id], [data-act="person-open"][data-id]';

let timer = 0;
let shown = null;

const canHover = () => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

/** The card's HTML for person `id`, '' if there is no such person. */
export function personCard(id) {
  const p = P(id);
  if (!p) return '';
  const line = (sym, date, place) => {
    const text = [date ? longDate(date) : '', place || ''].filter(Boolean).join(', ');
    return text ? `<li><span class="pp-sym" aria-hidden="true">${sym}</span>${esc(text)}</li>` : '';
  };
  const names = (ids) => ids.map((x) => P(x)).filter(Boolean).map((q) => esc(fullName(q))).join(', ');
  const parents = names([p.fatherId, p.motherId].filter(Boolean));
  const partners = names(partnersOf(id).map((x) => x.id));
  const kids = childrenOf(id).length;
  const job = occupationLabel(p);
  const fam = [
    parents ? `<dt>${t('parents')}</dt><dd>${parents}</dd>` : '',
    partners ? `<dt>${t('unions')}</dt><dd>${partners}</dd>` : '',
    kids ? `<dt>${t('children')}</dt><dd>${kids}</dd>` : '',
  ].join('');
  return `<div class="pp-head"><img src="${esc(photoOf(p) || avatarOf(p.sex))}" alt=""><div><b>${esc(fullName(p))}</b>`
    + `<span>${esc(lifeYears(p))}</span></div></div>`
    + `<ul class="pp-life">${line('°', p.birthDate, p.birthPlace)}${line('†', p.deathDate, p.deathPlace)}`
    + (job ? `<li><span class="pp-sym" aria-hidden="true">✦</span>${esc(job)}</li>` : '') + '</ul>'
    + (fam ? `<dl class="pp-fam">${fam}</dl>` : '');
}

function box() {
  let el = document.getElementById('personPeek');
  if (!el) {
    el = document.createElement('div');
    el.id = 'personPeek';
    el.className = 'person-peek';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
  }
  return el;
}

/** Where the card goes: right of the link, or left, inside the window; level with the link. */
export function cardPlace(link, h, view) {
  const left = link.right + GAP + WIDTH <= view.w ? link.right + GAP : Math.max(8, link.left - GAP - WIDTH);
  const top = Math.min(Math.max(8, link.top - 8), view.h - h - 8);
  return { left: Math.round(left), top: Math.round(Math.max(8, top)) };
}

function show(link) {
  const html = personCard(link.dataset.id);
  if (!html) return;
  const el = box();
  el.innerHTML = html;
  el.classList.add('on');
  const at = cardPlace(link.getBoundingClientRect(), el.offsetHeight || 220, { w: innerWidth, h: innerHeight });
  el.style.left = at.left + 'px';
  el.style.top = at.top + 'px';
  shown = link;
}

export function hidePersonPeek() {
  clearTimeout(timer);
  shown = null;
  const el = document.getElementById('personPeek');
  if (el) el.classList.remove('on');
}

/** mouseover anywhere: a link to a person starts their card, anything else ends it. */
export function onPersonPeekOver(target) {
  const found = target && target.closest ? target.closest(LINKS) : null;
  // The fan's sectors (data-sosa) have their own tip: not a second card on top of it
  const link = found && !found.dataset.sosa ? found : null;
  if (link === shown) return;
  hidePersonPeek();
  if (link && canHover()) timer = setTimeout(() => show(link), DELAY);
}
