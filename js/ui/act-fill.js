/**
 * "Fill the records", in the reading of a document: the language model of this computer reads the
 * text of the act (services/act-fill.js), and each person it names becomes a proposal, shown beside
 * the image: the facts the act gives, the record it would go to (a namesake of the tree, the people
 * of the document and their relatives first, or a new person). Nothing is written before the user
 * accepts a proposal (actions/act-fill.js); a rejected one is only taken off the list.
 */
import { S } from '../state.js';
import { esc } from '../utils/dom.js';
import { t } from '../i18n.js';
import { P, longName, lifeYears, partnersOf, childrenOf, siblingsOf } from '../model/people.js';
import { readingOf, modernText } from '../model/sources.js';
import { proposals, actText } from '../model/act-fill.js';
import { canFill, extractAct } from '../services/act-fill.js';
import { emit } from '../services/notify.js';

let fill = null; // { sid, busy, error, act, items: [proposal + { status: 'open'|'done'|'rejected', id }] }

/** The proposals shown, or null. */
export const fillState = () => fill;

/** Forgets the proposals (another document, the reading closed); `quiet`: without redrawing. */
export function closeFill(quiet = false) {
  fill = null;
  if (!quiet) emit('data');
}

/**
 * People close to document `sid`, the most likely first: those who cite it (people and spouses of
 * the unions that cite it), the person at the centre, then their parents, spouses, children, siblings.
 */
export function nearSource(sid) {
  const first = [];
  for (const [id, p] of S.people) if ((p.citations || []).some((c) => c && c.source === sid)) first.push(id);
  for (const u of S.unions.values()) if ((u.citations || []).some((c) => c && c.source === sid)) first.push(u.a, u.b);
  if (S.focus) first.push(S.focus);
  const out = [...new Set(first.filter((id) => S.people.has(id)))];
  for (const id of [...out]) {
    const p = P(id);
    out.push(p.fatherId, p.motherId, ...partnersOf(id).map((x) => x.id), ...childrenOf(id), ...siblingsOf(id).map((x) => x.id));
  }
  return [...new Set(out.filter((id) => id && S.people.has(id)))];
}

/** The text of document `src` to give the model: both sides read, and its translation. */
export function sourceText(src) {
  const lines = [readingOf(src), readingOf(src, true)].filter(Boolean).flatMap((r) => r.lines.map((l) => l.text));
  return actText(lines, modernText(src));
}

/** True if document `src` has a text the model can read. */
export const hasText = (src) => Boolean(src && sourceText(src).trim());

/** "Fill the records" button, under the text of document `sid`, when this computer can. */
export function fillButton(sid) {
  const src = S.sources.get(sid);
  if (!S.canWrite || !canFill() || !hasText(src) || (fill && fill.sid === sid)) return '';
  return `<p class="rd-fill-run"><button class="btn" type="button" data-act="fill-run">${t('fill.run')}</button></p>`;
}

/** Asks the language model for the people of document `sid`, then shows the proposals. */
export async function runFill(sid) {
  const src = S.sources.get(sid);
  if (!src || !S.canWrite || !canFill() || (fill && fill.busy)) return;
  fill = { sid, busy: true, error: '', act: null, items: [] };
  emit('data');
  try {
    const act = await extractAct(sourceText(src));
    if (!fill || fill.sid !== sid) return;
    fill.act = act;
    fill.items = proposals(act, S.people, nearSource(sid)).map((x) => ({ ...x, status: 'open', id: '' }));
  } catch (e) {
    if (fill && fill.sid === sid) fill.error = e.message;
  }
  if (fill && fill.sid === sid) fill.busy = false;
  emit('data');
}

/** A proposal taken off the list: nothing is written. */
export function rejectProposal(key) {
  const x = fill && fill.items.find((y) => y.key === key);
  if (x && x.status === 'open') x.status = 'rejected';
  emit('data');
}

/** The record proposal `key` goes to: a person of the tree, or '' for a new person. */
export function setFillMatch(key, id) {
  const x = fill && fill.items.find((y) => y.key === key);
  if (x && x.status === 'open') x.match = id && S.people.has(id) ? id : '';
}

/** A record created by a proposal and undone since: the proposal can be accepted again. */
function refreshStatus() {
  for (const x of fill.items) {
    if (x.status === 'done' && !S.people.has(x.id)) {
      x.status = 'open';
      x.id = '';
    }
  }
}

const nameOf = (p) => [p.given, p.surname].filter(Boolean).join(' ');

/** What the act says of a proposal's person, as a list. */
function factsHtml(x) {
  const f = x.facts.fields;
  const out = [];
  const at = (date, place) => [date, place].filter(Boolean).join(', ');
  if (f.birthDate || f.birthPlace) out.push(t('birth') + ' : ' + at(f.birthDate, f.birthPlace));
  if (f.deathDate || f.deathPlace) out.push(t('death') + ' : ' + at(f.deathDate, f.deathPlace));
  else if (x.facts.deceased) out.push(t('fill.deceased'));
  for (const e of x.facts.events) out.push(t('ev.' + e.type) + ' : ' + at(e.date, e.place));
  if (x.person.age) out.push(t('fill.age') + ' : ' + x.person.age);
  if (f.occupation) out.push(t('fill.f.occupation') + ' : ' + f.occupation);
  const other = (key) => fill.items.find((y) => y.key === key);
  const links = [];
  if (x.father) links.push(t('fill.childOf', nameOf(other(x.father).person)));
  if (x.mother && !x.father) links.push(t('fill.childOf', nameOf(other(x.mother).person)));
  if (x.mother && x.father) links[links.length - 1] = t('fill.childOfBoth', nameOf(other(x.father).person), nameOf(other(x.mother).person));
  if (x.spouse) links.push(t(x.union ? 'fill.marriedTo' : 'fill.spouseOf', nameOf(other(x.spouse).person)) + (x.union && x.union.date ? ' (' + x.union.date + ')' : ''));
  out.push(...links);
  return out.length ? `<ul class="fill-facts">${out.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
}

/** Choice of the record: a new person, or one of the namesakes of the tree. */
function matchSelect(x) {
  const options = [`<option value="">${t('fill.new')}</option>`]
    .concat(x.candidates.filter((id) => S.people.has(id)).map((id) => {
      const p = P(id);
      const years = lifeYears(p);
      return `<option value="${esc(id)}"${id === x.match ? ' selected' : ''}>${esc(longName(p) + (years ? ' (' + years + ')' : ''))}</option>`;
    }));
  return `<label class="fill-match">${t('fill.record')} <select data-fill-match="${esc(x.key)}">${options.join('')}</select></label>`;
}

function itemHtml(x) {
  const head = `<div class="fill-head"><strong>${esc(nameOf(x.person))}</strong> <span class="fill-role">${t('fill.role.' + x.role)}</span></div>`;
  if (x.status === 'rejected') return `<li class="fill-item off">${head}<p class="hint">${t('fill.rejected')}</p></li>`;
  if (x.status === 'done') return `<li class="fill-item ok">${head}<p class="hint">${esc(t('fill.done', longName(P(x.id))))}</p></li>`;
  return `<li class="fill-item">${head}${factsHtml(x)}${matchSelect(x)}`
    + `<div class="fill-acts"><button class="btn small primary" type="button" data-act="fill-accept" data-key="${esc(x.key)}">${t('fill.accept')}</button>`
    + `<button class="btn small" type="button" data-act="fill-reject" data-key="${esc(x.key)}">${t('fill.reject')}</button></div></li>`;
}

/** The proposals for document `sid`, above its text; '' when there are none. */
export function fillSection(sid) {
  if (!fill || fill.sid !== sid) return '';
  const close = `<button class="link" type="button" data-act="fill-close">${t('fill.close')}</button>`;
  let body;
  if (fill.busy) body = `<p class="rd-busy" role="status">${t('fill.busy')}</p>`;
  else if (fill.error) body = `<p class="hint">${esc(fill.error)}</p>`;
  else if (!fill.items.length) body = `<p class="hint">${t('fill.nobody')}</p>`;
  else {
    refreshStatus();
    const open = fill.items.filter((x) => x.status === 'open').length;
    const a = fill.act;
    const what = [t('src.' + (a.kind === 'other' ? 'other' : a.kind)), a.date, a.place].filter(Boolean).join(', ');
    body = `<p class="hint">${esc(what)}. ${t('fill.about')}</p>`
      + `<ol class="fill-list">${fill.items.map(itemHtml).join('')}</ol>`
      + (open > 1 ? `<p><button class="btn small" type="button" data-act="fill-all">${t('fill.all', open)}</button></p>` : '');
  }
  return `<section class="rd-fill" aria-live="polite"><h3>${t('fill.title')}</h3>${body}<p>${close}</p></section>`;
}
