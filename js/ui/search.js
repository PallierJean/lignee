/**
 * Header quick search: suggestions as you type,
 * keyboard navigation (arrows, Enter, Escape), shortcut "/" or Ctrl+K.
 * It finds commands too ("carte", "actes", "imprimer"…): first the commands, then the people;
 * a query starting with ">" lists only the commands (shortcut "?").
 */
import { S } from '../state.js';
import { $, esc } from '../utils/dom.js';
import { norm } from '../utils/helpers.js';
import { t } from '../i18n.js';
import { P, given, surname, maiden, longName, lifeYears, cmpName, queryWords, matchesWords } from '../model/people.js';

const MAX = 8;

let results = [];  // suggested ids
let cmds = [];     // suggested commands: { id, label, key, run }
let commands = () => []; // every command, given by events.js
let total = 0;     // total number of people found
let active = -1;   // suggestion selected with the keyboard

/** People whose name starts with the query come first. */
function rank(p, q, words) {
  const name = norm([given(p), surname(p), maiden(p)].join(' '));
  const starts = [surname(p), maiden(p)].filter(Boolean).some((s) => norm(s + ' ' + given(p)).startsWith(q));
  if (name.startsWith(q) || starts) return 0;
  const nameWords = name.split(/\s+/);
  if (words.every((w) => nameWords.some((n) => n.startsWith(w)))) return 1;
  return 2;
}

/**
 * People matching the query, most relevant first.
 * Returns { ids: the first `max`, total }. `exclude`: ids to leave out.
 */
export function searchPeople(query, max, exclude = new Set()) {
  const words = queryWords(query);
  if (!words.length) return { ids: [], total: 0 };
  const q = words.join(' ');
  const found = [...S.people].filter(([k, p]) => !exclude.has(k) && matchesWords(p, words));
  found.sort((a, b) => rank(a[1], q, words) - rank(b[1], q, words) || cmpName(a[1], b[1]));
  return { ids: found.slice(0, max).map(([id]) => id), total: found.length };
}

/** Commands of the search field: () => [{ id, label, key, run }], label and key as shown. */
export function setCommands(list) {
  commands = list;
}

/** Commands whose label has every word of the query at the start of one of its words. */
function matchCommands(query, max) {
  const words = norm(query).split(/[^a-z0-9]+/).filter(Boolean);
  return commands().filter((c) => {
    const label = norm(c.label).split(/[^a-z0-9]+/).filter(Boolean);
    return words.every((w) => label.some((l) => l.startsWith(w)));
  }).slice(0, max);
}

function compute(query) {
  const q = query.trim();
  if (q.startsWith('>')) {
    cmds = matchCommands(q.slice(1), 40);
    results = [];
    total = 0;
    return;
  }
  cmds = q.length >= 2 ? matchCommands(q, 3) : [];
  ({ ids: results, total } = searchPeople(query, MAX));
}

const count = () => cmds.length + results.length;

function renderList() {
  const input = $('#find');
  const list = $('#findList');
  const query = input.value.trim();
  const open = !!query && document.activeElement === input;
  list.hidden = !open;
  input.setAttribute('aria-expanded', String(open));
  if (!open) {
    input.removeAttribute('aria-activedescendant');
    return;
  }

  if (!count()) {
    list.innerHTML = `<li class="find-none" role="presentation">${t('noMatch', esc(query))}</li>`;
    input.removeAttribute('aria-activedescendant');
    return;
  }

  list.innerHTML = cmds.map((c, i) => `<li class="find-opt find-cmd${i === active ? ' on' : ''}" role="option" id="find-opt-${i}"`
    + ` aria-selected="${i === active}" data-act="find-cmd" data-cmd="${esc(c.id)}">`
    + `<span class="fc-ico" aria-hidden="true">›</span><span class="fn">${esc(c.label)}<span class="fp"> · ${t('cmd.badge')}</span></span>`
    + `<span class="fy">${c.key ? `<kbd>${esc(c.key)}</kbd>` : ''}</span></li>`).join('')
    + results.map((id, j) => {
      const i = cmds.length + j;
      const p = P(id);
      const place = p.birthPlace ? ' · ' + p.birthPlace : '';
      return `<li class="find-opt${i === active ? ' on' : ''}${id === S.focus ? ' cur' : ''}" role="option" id="find-opt-${i}"`
        + ` aria-selected="${i === active}" data-act="find-pick" data-id="${esc(id)}">`
        + `<i class="sx ${esc(p.sex || 'U')}"></i>`
        + `<span class="fn">${esc(longName(p))}<span class="fp">${esc(place)}</span></span>`
        + `<span class="fy">${esc(lifeYears(p))}</span></li>`;
    }).join('')
    + (total > MAX
      ? `<li class="find-more" role="option" id="find-opt-more" data-act="find-all">${t('find.more', total)}</li>`
      : '');
  if (active >= 0) input.setAttribute('aria-activedescendant', 'find-opt-' + active);
  else input.removeAttribute('aria-activedescendant');
}

export function onFindInput() {
  compute($('#find').value);
  active = count() ? 0 : -1;
  renderList();
}

/** Chosen command: the field empties, then the command runs. */
export function pickCommand(id) {
  const c = commands().find((x) => x.id === id);
  closeFind(true);
  $('#find').blur();
  if (c) c.run();
}

export function closeFind(clear) {
  const input = $('#find');
  if (clear) input.value = '';
  active = -1;
  $('#findList').hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

/** Chosen person: `onPick` centres the tree on them. */
export function pickFind(id, onPick) {
  closeFind(true);
  $('#find').blur();
  onPick(id);
}

/** Everyone found, in the register. `onShow` opens the tab. */
export function showAllFind(onShow) {
  S.query = $('#find').value;
  const q = $('#q');
  if (q) q.value = S.query;
  closeFind(true);
  onShow();
}

/** Keys in the search field. Returns true if the key was handled. */
export function onFindKey(ev, onPick) {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    if (!count()) return true;
    const step = ev.key === 'ArrowDown' ? 1 : -1;
    active = (active + step + count()) % count();
    renderList();
    const el = document.getElementById('find-opt-' + active);
    if (el) el.scrollIntoView({ block: 'nearest' });
    return true;
  }
  if (ev.key === 'Enter') {
    if (active >= 0 && active < cmds.length) pickCommand(cmds[active].id);
    else if (active >= 0 && results[active - cmds.length]) pickFind(results[active - cmds.length], onPick);
    return true;
  }
  if (ev.key === 'Escape') {
    if ($('#find').value) closeFind(true);
    else $('#find').blur();
    return true;
  }
  return false;
}

/** Recomputes the suggestions after a data change, if the list is open. */
export function refreshFind() {
  const input = $('#find');
  if (!input || $('#findList').hidden) return;
  compute(input.value);
  if (active >= count()) active = count() - 1;
  renderList();
}
