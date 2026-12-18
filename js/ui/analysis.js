/** "Analysis" tab: kinship, consistency, statistics, anniversaries. */
import { AN_GROUPS, groupOf } from '../model/analysis-groups.js';
import { S } from '../state.js';
import { galleryHTML } from './gallery.js';
import { $, esc, setHTML } from '../utils/dom.js';
import { t, getLang } from '../i18n.js';
import { P, fullName, longName, photoOf, avatarOf, isDead, queryWords, matchesWords, lifeYears, eventLabel, allMedia, sourcesOf, factLabel, photoSrc, SOURCE_KINDS, ARCHIVE_KIND, surname, maiden, given, deathDocument } from '../model/people.js';
import { relationship } from '../model/kinship.js';
import { currentIssues, tidyPatches, SEVERITIES } from '../model/checks.js';
import { treeStats, niceTicks } from '../model/stats.js';
import { datesOfDay, datesOfMonth } from '../model/ephemerides.js';
import { findDuplicates, sideBySide } from '../model/duplicates.js';
import { ignoredPairs, ignoredIssues, issueKey, browserRequested } from '../services/dup-ignore.js';
import { timelineOf } from '../model/timeline.js';
import { placeFields, placeValue } from './form.js';
import { mapView, locateMissing, setMapRefresh } from './places.js';
import { placesByDepartment, placeGroups, parsePlace, actNumber, birthTown } from '../model/places.js';
import {
  loadCommunes, communesLoaded, placeDepartmentIssue, departmentsText, loadCommuneChanges, communeChangesLoaded, currentCommune,
  officialCommune, cityDepartments,
} from '../model/communes.js';
import { mediaGroups, taskMeta } from './record.js';
import { treeTasks, groupTasks, countByKind, TASK_KINDS, TASK_STATUSES } from '../model/tasks.js';
import { ICON_TO_GALLERY, ICON_TRASH } from './icons.js';
import { initial, letterBar } from './letters.js';
import { readLink, readSide, readText, unread, batchState } from './reading.js';
import { toast } from './toast.js';
import { downloadBlob, fileBase } from './transfer.js';
import { buildActsCsv } from '../services/csv.js';
import { findTownHall, townHallSearchUrl, townHallPage, findArchives, archivesSearchUrl } from '../services/town-hall.js';
import { departmentName } from '../model/departments.js';
import { birthActRows, marriageActRows, birthDocument, marriageDocument, directLine, FREE_AFTER } from '../model/civil-acts.js';
import { CC_KEY, ME_KEY, narrow } from '../config.js';
import { sleep, norm, isOffline } from '../utils/helpers.js';
import { longDate, dateParts } from '../utils/dates.js';
import {
  inseeQuery, inseeSignature, deathDifferences, actDateText, actPlace, deathActsByCommune, recordDeathAct, hasDeathDocument,
} from '../model/insee.js';
import {
  inseeAvailable, inseePending, inseeResults, inseeMatch, checkInsee, forgetInsee, inseeStatus, inseeRegister, inseeAuth,
} from '../services/insee.js';
import { sourcesOfPerson } from '../model/sources.js';

// The views, in four groups: checking the tree, the documents, time and places, the images
/** The themes of the analysis and their views: [label key, views]. */
const GROUPS = AN_GROUPS.map(([, label, views]) => [label, views]);
/** Every view of the Analysis tab: [view, label key]. */
export const VIEWS = GROUPS.flatMap(([, views]) => views);

const name = (id) => esc(fullName(P(id)));
const decimal = (x) => t('decimal', x.toFixed(1));

/** Button to a person: their record opens in a dialog, the list stays in place. */
const personLink = (id) => `<button class="link" type="button" data-act="person-open" data-id="${esc(id)}">${name(id)}</button>`;

/* ---------- Kinship ---------- */

/** The path from one person to the other, person by person: the common ancestors stand out. */
function kinPath(r) {
  if (r.path.length < 2) return '';
  const top = new Set(r.type === 'blood' ? r.ancestors : []);
  const node = (id) => {
    const q = P(id);
    return `<li class="kp-node${top.has(id) ? ' top' : ''}"><button type="button" data-act="person-open" data-id="${esc(id)}">`
      + `<img src="${esc(photoOf(q) || avatarOf(q.sex))}" alt=""><span>${name(id)}</span><small>${esc(lifeYears(q))}</small></button></li>`;
  };
  return `<ol class="kin-path" aria-label="${t('kin.pathLabel')}">${r.path.filter((id) => P(id)).map(node).join('<li class="kp-link" aria-hidden="true"></li>')}</ol>`;
}

/** How `a` is related to `b` (r: relationship(a, b)) in one sentence, '' if not at all; `nm`: a person's name. */
function kinSentence(r, a, b, nm = name) {
  const sex = P(a).sex;
  if (r.type === 'same') return t('kin.same');
  if (r.type === 'spouse') return t('kin.spouse', nm(a), nm(b), sex);
  if (r.type === 'blood') return t('kin.is', nm(a), t('kin.term', r.da, r.db, sex, r.half), nm(b), sex);
  if (r.type !== 'alliance') return '';
  const viaSex = P(r.via).sex;
  const { da, db, half } = r.blood;
  return r.viaSide === 'a'
    ? t('kin.viaA', nm(a), nm(r.via), nm(b), t('kin.term', da, db, viaSex, half), sex, viaSex)
    : t('kin.viaB', nm(a), nm(r.via), nm(b), t('kin.term', da, db, sex, half), sex, viaSex);
}

function kinResult() {
  const { kinA: a, kinB: b } = S;
  if (!P(a) || !P(b)) {
    return `<div class="empty-state kin-empty"><svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="14" cy="16" r="6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="34" cy="16" r="6" fill="none" stroke="currentColor" stroke-width="2"/>`
      + '<path d="M14 22v6c0 4 4 7 10 7s10-3 10-7v-6M24 35v7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
      + `<p>${t('kin.hint')}</p></div>`;
  }
  const r = relationship(a, b);
  const text = kinSentence(r, a, b) || t('kin.none');
  let extra = '';
  if (r.type === 'blood') {
    const names = r.ancestors.map(name).join(' × ');
    extra = `<p class="kin-sub">${t('kin.ancestors', names, r.ancestors.length)}`
      + (r.da && r.db ? ` · ${t('kin.gens', r.da, r.db)}` : '') + '</p>';
  }
  if (r.type === 'alliance') extra = `<p class="kin-sub">${t('kin.alliance')}</p>`;
  const button = r.path.length > 1 && !S.kinShow
    ? `<button class="btn small primary" type="button" data-act="kin-show">${t('kin.show')}</button>` : '';
  const hide = S.kinShow ? `<button class="btn small" type="button" data-act="kin-hide">${t('kin.hide')}</button>` : '';
  return `<section class="kin-result${r.type === 'none' ? ' none' : ''}"><p class="kin-text">${text}</p>${extra}${kinPath(r)}`
    + (button || hide ? `<div class="row-btns">${button}${hide}</div>` : '') + '</section>';
}

function kinView() {
  // Each person in a card: their portrait and years once chosen, the search under (as in the header)
  const pick = (id, label, value) => {
    const q = P(value);
    const who = q ? `<div class="kin-who"><img src="${esc(photoOf(q) || avatarOf(q.sex))}" alt=""><div><b>${esc(fullName(q))}</b><small>${esc(lifeYears(q))}</small></div></div>`
      : `<div class="kin-who blank"><span class="kin-q" aria-hidden="true">?</span><div><b>${t(label)}</b></div></div>`;
    return `<div class="kin-card${q ? '' : ' blank'}">${who}<div class="fld pick"><span id="${id}-lbl" class="sr">${t(label)}</span>`
      + `<input id="${id}" aria-labelledby="${id}-lbl" type="search" value="${esc(q ? longName(q) : '')}" placeholder="${t('kin.pick')}"`
      + ` autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}List">`
      + `<ul class="find-list" id="${id}List" role="listbox" aria-label="${t('find.list')}" hidden></ul></div></div>`;
  };
  const swap = `<button class="kin-swap" type="button" data-act="kin-swap" title="${t('kin.swap')}" aria-label="${t('kin.swap')}">`
    + '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 5h9.5M10 2.5 12.5 5 10 7.5M13 11H3.5M6 8.5 3.5 11 6 13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  return `<div class="kin-pair">${pick('kinA', 'kin.first', S.kinA)}${swap}${pick('kinB', 'kin.second', S.kinB)}</div>${kinResult()}`;
}

/* ---------- Consistency ---------- */

/** Each level: its sign (never the colour alone) and the label of its badge. */
const SEV_MARKS = { error: ['✕', 'chk.sevError'], warn: ['!', 'chk.sevWarn'], info: ['i', 'chk.sevInfo'] };

/** The level of an issue as a badge: sign and word. */
const sevBadge = (level) => `<span class="chk-sev ${level}"><span class="chk-ico" aria-hidden="true">${SEV_MARKS[level][0]}</span>${t(SEV_MARKS[level][1])}</span>`;

/** The fix of an issue, when there is one: the spelling suggested, the Places view, or the record's form. */
function issueFix(x) {
  if (!S.canWrite) return '';
  const id = esc(x.ids[0]);
  if (x.code === 'occupationTypo') {
    return `<button class="btn small primary" type="button" data-act="chk-occupation" data-id="${id}" data-value="${esc(x.n)}" title="${esc(t('chk.fixTo', x.n))}">${t('chk.fix')}</button>`;
  }
  if (x.code === 'placeDept') return `<button class="btn small" type="button" data-act="analysis-view" data-view="places">${t('chk.fixPlace')}</button>`;
  return `<button class="btn small" type="button" data-act="person-edit" data-id="${id}">${t('chk.edit')}</button>`;
}

const ICON_IGNORE = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z" fill="none" stroke="currentColor" stroke-width="1.3"/>'
  + '<circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m2.5 13.5 11-11" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';

function issueHTML(x) {
  // The people named in the message are links to their record; any other one follows it
  const named = x.code === 'cycle' ? x.ids : x.ids.slice(0, 2);
  const names = x.code === 'cycle' ? x.ids.map(personLink).join(' → ') : personLink(x.ids[0]);
  const other = x.ids[1] && x.code !== 'cycle' ? personLink(x.ids[1]) : '';
  const detail = x.n && x.n.type ? eventLabel(x.n) : x.n;
  const more = x.ids.filter((id) => !named.includes(id));
  const who = esc(fullName(P(x.ids[0])));
  return `<li class="chk-row ${x.level}">${sevBadge(x.level)}`
    + `<div class="chk-msg"><p>${t('chk.' + x.code, names, other, typeof detail === 'string' ? esc(detail) : detail)}</p>`
    + (more.length ? `<small>${t('chk.also')} ${more.map(personLink).join(', ')}</small>` : '') + '</div>'
    + `<div class="chk-acts">${issueFix(x)}`
    + `<button class="btn small quiet" type="button" data-act="person-open" data-id="${esc(x.ids[0])}" title="${who}">${t('chk.open')}</button>`
    + `<button class="btn small quiet chk-x" type="button" data-act="chk-ignore" data-key="${esc(issueKey(x))}">${ICON_IGNORE}<span>${t('chk.ignore')}</span></button>`
    + '</div></li>';
}

/** Issues of the open tree, less those the user dismissed; and how many were. */
function shownIssues() {
  const all = currentIssues();
  const ignored = ignoredIssues();
  const shown = ignored.size ? all.filter((x) => !ignored.has(issueKey(x))) : all;
  return { shown, hidden: all.length - shown.length };
}

/** Dates not written as the others: how many records, and the button that puts them right. */
function recordsTidy() {
  const n = S.canWrite ? tidyPatches().length : 0;
  return n ? `<div class="an-tidy"><p>${t('chk.untidy', n)}</p>`
    + `<button class="btn small" type="button" data-act="tidy">${t('chk.tidy')}</button></div>` : '';
}

/** The points by level: a counter for each at the top, leading to its list; errors first. */
function checksView() {
  const { shown: issues, hidden } = shownIssues();
  const restore = hidden ? `<p class="hint an-hint chk-restore">${t('chk.hidden', hidden)} <button class="link" type="button" data-act="chk-restore">${t('chk.restore')}</button></p>` : '';
  if (!issues.length) {
    return `${recordsTidy()}<div class="empty-state ok"><span class="ok-ico" aria-hidden="true">✓</span><h3>${t('chk.none')}</h3>`
      + `<p>${t('chk.scope')}</p></div>${restore}`;
  }
  const by = Object.fromEntries(SEVERITIES.map((level) => [level, issues.filter((x) => x.level === level)]));
  const counts = `<nav class="chk-sum" aria-label="${t('chk.levels')}">` + SEVERITIES.map((level) => `<a class="chk-count ${level}${by[level].length ? '' : ' zero'}" href="#chk-${level}">`
    + `<span class="chk-ico" aria-hidden="true">${SEV_MARKS[level][0]}</span><b>${by[level].length}</b><small>${t('chk.' + level)}</small></a>`).join('') + '</nav>';
  const part = (level) => (by[level].length
    ? `<section class="rel chk-part ${level}" id="chk-${level}"><h3>${sevBadge(level)}<span>${t('chk.' + level)}</span> <span class="n">${by[level].length}</span></h3>`
      + `<ul class="chk-list">${by[level].map(issueHTML).join('')}</ul></section>`
    : '');
  return noteLine('chkInfo', t('chk.summary', by.error.length, by.warn.length, by.info.length), t('chk.scope'))
    + counts + recordsTidy() + SEVERITIES.map(part).join('') + restore;
}

/* ---------- Places ---------- */

const PLACE_GROUPS_OPEN = 3; // departments open at first when there are this many or fewer
const placeOpen = new Map(); // department key → open or closed by the user

/** Department (or country) group open: as the user left it, else open when there are few of them or a letter is chosen. */
const placeGroupOpen = (key, count) => placeOpen.get(key) ?? (count <= PLACE_GROUPS_OPEN || !!S.placeLetter);

/** Opens or closes the places of department `key`. */
export function togglePlaceDept(key) {
  const groups = placeGroups();
  placeOpen.set(key, !placeGroupOpen(key, groups.length));
  renderAnalysis();
}

/** Opens (or closes) every department of the places view. */
export function setPlaceDepts(open) {
  for (const g of placeGroups()) placeOpen.set(g.key, open);
  renderAnalysis();
}

/** Name of a group of places: "Corrèze (19)", the country abroad, "No department". */
const placeGroupName = (g) => {
  if (g.country) return esc(g.country);
  return g.code ? `${esc(departmentName(g.code))} <span class="pl-code">${esc(g.code)}</span>` : t('pl.noDept');
};

/** One place: its name, its mentions, a department to check, and its fields to rename it everywhere. */
function placeRow(name, n, i) {
  // Department contradicting the city: flagged, and already fixed in the fields when the city is unique
  const issue = placeDepartmentIssue(name);
  const city = parsePlace(name).city;
  const warn = issue ? `<p class="hint">${esc(issue.fixed ? t('pl.deptFix', city, departmentsText(issue.expected)) : t('pl.deptConflict', city, departmentsText(issue.expected)))}</p>` : '';
  return `<li class="chk place-row${issue ? ' warn' : ''}"><p><b class="pl-name">${esc(name)}</b> <span class="n">${t('pl.uses', n)}</span></p>${warn}`
    + (S.canWrite
      ? `${placeFields('pl-' + i, (issue && issue.fixed) || name)}<div class="row-btns"><button class="btn small" type="button" data-act="place-rename" data-i="${i}" data-from="${esc(name)}">${t('pl.rename')}</button></div>`
      : '') + '</li>';
}

/**
 * Places cited, grouped by department (number and name, people and mentions), each group folding;
 * in it, the communes with their counts, then their places, each fixed everywhere at once.
 */
function placesView() {
  const uses = placesByDepartment();
  if (!uses.length) return `<p class="nofocus">${t('map.empty')}</p>`;
  if (!communesLoaded()) loadCommunes().then(renderAnalysis); // cities' departments, then redraw
  // A to Z on the town's name (the country's, for a place abroad without a town)
  const letterOf = (name) => { const pl = parsePlace(name); return initial(pl.city || pl.country || name); };
  const present = new Set(uses.map((u) => letterOf(u.name)));
  if (!present.has(S.placeLetter)) S.placeLetter = '';
  const groups = placeGroups();
  const counts = (people, n) => `${t('pl.people', people)} · ${t('pl.uses', n)}`;
  const body = groups.map((g, gi) => {
    // The letter keeps the communes of its towns; the index of a place stays its own
    const communes = g.communes.map((c) => ({ ...c, places: c.places.filter((x) => !S.placeLetter || letterOf(x.name) === S.placeLetter) }))
      .filter((c) => c.places.length);
    if (!communes.length) return '';
    const open = placeGroupOpen(g.key, groups.length);
    const toCheck = communes.reduce((k, c) => k + c.places.filter((x) => placeDepartmentIssue(x.name)).length, 0);
    const inner = communes.map((c) => `<div class="pl-commune"><h4>${esc(c.city)} <span class="n">${counts(c.people, c.n)}</span></h4>`
      + `<ul class="chks places">${c.places.map((x) => placeRow(x.name, x.n, x.i)).join('')}</ul></div>`).join('');
    return `<section class="pl-dept${open ? ' open' : ''}"><h3><button type="button" class="pl-dept-head" data-act="place-dept" data-key="${esc(g.key)}" aria-expanded="${open}" aria-controls="pld-${gi}">`
      + `<span class="pl-dept-name">${placeGroupName(g)}</span><span class="n">${t('pl.communes', g.communes.length)} · ${counts(g.people, g.n)}</span>`
      + (toCheck ? `<span class="pl-check">${t('pl.toCheck', toCheck)}</span>` : '') + '</button></h3>'
      + `<div class="pl-dept-body" id="pld-${gi}"${open ? '' : ' hidden'}>${inner}</div></section>`;
  }).join('');
  const all = groups.length > 1
    ? `<div class="row-btns pl-fold"><button class="btn small quiet" type="button" data-act="place-depts" data-open="1">${t('pl.openAll')}</button>`
      + `<button class="btn small quiet" type="button" data-act="place-depts" data-open="0">${t('pl.closeAll')}</button></div>` : '';
  return `${noteLine('plInfo', t('pl.summary', uses.length), t('pl.hint'))}${letterBar(present, S.placeLetter, 'place-letter', t('pl.letters'))}${all}<div class="pl-depts">${body}</div>`;
}

/** New text entered for the place on row `i`. */
export const placeRowValue = (i) => placeValue('pl-' + i);

/* ---------- INSEE deaths ---------- */

let inseeBusy = null; // { done, total } during a check

const actDay = (s) => esc(longDate(actDateText(s)));

/** INSEE's record as a small card: who, born, died, certificate number. */
function actCard(a) {
  const where = (l) => esc(actPlace(l));
  const fact = (sym, day, place) => `<span><i aria-hidden="true">${sym}</i> ${day}${place ? `, ${place}` : ''}</span>`;
  return `<div class="ins-act"><span class="ins-tag">INSEE</span><div><b>${esc(a.first.join(' '))} ${esc(a.last)}</b>`
    + `<p>${fact('°', actDay(a.birthDate), where(a.birth))}${fact('†', actDay(a.deathDate), where(a.death))}`
    + (a.certificate ? `<span class="ins-no">${t('ins.actNo', esc(a.certificate))}</span>` : '') + '</p></div></div>';
}

/** One difference: what, the record's value struck out, INSEE's, "Report" at the end. */
function diffLine(id, x, k) {
  const shown = (v) => (x.field.endsWith('Date') ? esc(longDate(v)) : esc(v));
  // Full first names are added to the record's: nothing to strike out
  const values = x.field === 'deceased' ? ''
    : `${x.tree && x.field !== 'given' ? `<s>${shown(x.tree)}</s> → ` : ''}<b>${shown(x.insee)}</b>`;
  const apply = x.patch && S.canWrite
    ? `<button class="btn small" type="button" data-act="insee-apply" data-id="${esc(id)}" data-i="${k}">${t('ins.apply')}</button>` : '';
  return `<li class="${x.kind === 'fix' ? 'fix' : 'add'}"><span class="ins-f">${t('ins.f.' + x.field)}</span><span class="ins-v">${values}</span><span>${apply}</span></li>`;
}

function inseeRow(id, m, diffs) {
  const p = P(id);
  const fix = diffs.some((x) => x.kind === 'fix');
  const badge = `<span class="ins-badge ${m.level}">${t('ins.' + m.level)}</span>`
    + (m.others ? `<span class="ins-badge">${t('ins.others', m.others)}</span>` : '');
  const all = S.canWrite && diffs.filter((x) => x.patch).length > 1
    ? `<button class="btn small primary" type="button" data-act="insee-apply" data-id="${esc(id)}">${t('ins.applyAll')}</button>` : '';
  // Lead: the user can confirm it, its differences then become reportable
  const confirm = m.level === 'lead'
    ? `<button class="btn small primary" type="button" data-act="insee-confirm" data-id="${esc(id)}">${t('ins.confirm', p.sex === 'F')}</button>` : '';
  return `<li class="ins-card${fix ? ' fix' : ''}"><div class="ins-who"><img src="${esc(photoOf(p) || avatarOf(p.sex))}" alt="">`
    + `<div>${personLink(id)}<small>${esc(lifeYears(p))}</small></div><div class="ins-badges">${badge}</div></div>`
    + (diffs.length ? `<ul class="ins-rows">${diffs.map((x, k) => diffLine(id, x, k)).join('')}</ul>` : '')
    + actCard(m.act)
    + `<div class="ins-foot">${confirm}${all}<button class="btn small quiet" type="button" data-act="insee-ignore" data-id="${esc(id)}">${t('ins.ignore')}</button></div></li>`;
}

/** Feature of the local version: matchID refuses calls coming from a web page. */
const inseeLocal = () => `<section class="rel ins-local"><h3>${t('ins.localTitle')}</h3><p>${t('ins.localWhat')}</p>`
  + `<ol class="ins-steps">${t('ins.localSteps').map((x) => `<li>${x}</li>`).join('')}</ol>`
  + `<p class="hint an-hint">${t('ins.localWhy')}</p></section>`;

/** The three groups, as counters at the top: each one leads to its list. */
const INS_PARTS = [['fix', '!'], ['add', '+'], ['leads', '?']];

function inseeView() {
  if (!inseeAvailable()) return inseeLocal();
  const pending = inseePending();
  const results = inseeResults();
  const groups = { fix: [], add: [], leads: [] };
  const same = []; // matching records: full civil-registry first names and record number, for reference
  for (const id of S.people.keys()) {
    const entry = results[id];
    if (!entry || entry.ignored || entry.sig !== inseeSignature(inseeQuery(id))) continue;
    const m = inseeMatch(id);
    if (!m) continue;
    const diffs = m.level === 'lead' ? [] : deathDifferences(id, m.act);
    if (m.level === 'lead') groups.leads.push(inseeRow(id, m, diffs));
    else if (diffs.some((x) => x.kind === 'fix')) groups.fix.push(inseeRow(id, m, diffs));
    else if (diffs.some((x) => x.patch)) groups.add.push(inseeRow(id, m, diffs));
    else same.push(`<li>${personLink(id)} <small>${esc(lifeYears(P(id)))}</small>${actCard(m.act)}</li>`);
  }
  // Top: what is sent, the connection, and the check to run
  const run = inseeBusy
    ? `<div class="ins-progress" role="status"><span>${t('ins.progress', inseeBusy.done, inseeBusy.total)}</span>`
      + `<progress max="${inseeBusy.total}" value="${inseeBusy.done}"></progress></div>`
    : pending.length ? `<button class="btn primary" type="button" data-act="insee-check">${t('ins.check', pending.length)}</button>` : '';
  let html = noteLine('insInfo', '', t('ins.scope'), t('ins.privacy'))
    + `<div class="ins-head">${loginBlock()}${run}</div>`;
  const total = groups.fix.length + groups.add.length + groups.leads.length + same.length;
  if (total) {
    html += '<div class="ins-sum">' + INS_PARTS.map(([key, sym]) => `<a class="ins-count ${key}${groups[key].length ? '' : ' zero'}" href="#ins-${key}">`
      + `<span class="ins-sym" aria-hidden="true">${sym}</span><b>${groups[key].length}</b><small>${t('ins.' + key)}</small></a>`).join('')
      + `<span class="ins-count same"><span class="ins-sym" aria-hidden="true">✓</span><b>${same.length}</b><small>${t('ins.sameShort')}</small></span></div>`;
  } else if (!inseeBusy && !pending.length) {
    html += `<div class="empty-state"><p>${t('ins.nothing')}</p></div>`;
  }
  const part = (key, sym) => (groups[key].length
    ? `<section class="rel ins-part ${key}" id="ins-${key}"><h3><span class="ins-sym" aria-hidden="true">${sym}</span>${t('ins.' + key)} <span class="n">${groups[key].length}</span></h3>`
      + `<ul class="ins-cards">${groups[key].join('')}</ul></section>` : '');
  html += INS_PARTS.map(([key, sym]) => part(key, sym)).join('');
  if (same.length) html += `<details class="ins-same"><summary>✓ ${t('ins.same', same.length)}</summary><ul class="ins-cards ins-ok">${same.join('')}</ul></details>`;
  if (Object.keys(results).length && !inseeBusy) {
    html += `<p class="ins-forget"><button class="link" type="button" data-act="insee-forget">${t('ins.forget')}</button></p>`;
  }
  return html;
}

/* ---------- Certificates to request: deaths, births, marriages ---------- */

/** Which certificates the view is about (buttons at its top). */
const ACT_TYPES = ['death', 'birth', 'marriage'];
let actsType = 'death';

/** Department of a town written without one, when only one town has that name. */
const uniqueDept = (city) => {
  const depts = cityDepartments(city);
  return depts.length === 1 ? depts[0] : '';
};
const todayCommune = (where) => currentCommune(where.city, where.dept);

/** Certificates of type `type` to request, grouped by the town hall that holds them. */
function actGroups(type = actsType) {
  const line = directLine(actsMe());
  if (type === 'birth') return deathActsByCommune(birthActRows(uniqueDept, undefined, line), todayCommune);
  if (type === 'marriage') return deathActsByCommune(marriageActRows(uniqueDept, undefined, line), todayCommune);
  return deathGroups();
}

/** Chooses the certificates the view is about: deaths, births or marriages. */
export function setActsType(type) {
  actsType = ACT_TYPES.includes(type) ? type : 'death';
  renderAnalysis();
}

/** Records verified by INSEE (sure, likely or confirmed) with a certificate number, grouped by town of death. */
function deathGroups() {
  const results = inseeResults();
  const rows = [];
  for (const id of S.people.keys()) {
    if (hasDeathDocument(P(id))) continue; // certificate already in hand
    const entry = results[id];
    if (!entry || entry.ignored || entry.sig !== inseeSignature(inseeQuery(id))) continue;
    const m = inseeMatch(id);
    if (m && m.level !== 'lead' && m.act.certificate) rows.push({ id, act: m.act });
  }
  // Deaths before 1970, which INSEE can't have: from the records, without a number
  const known = new Set(rows.map((r) => r.id));
  for (const [id, p] of S.people) {
    const act = !known.has(id) && !hasDeathDocument(p) && recordDeathAct(p, uniqueDept);
    if (act) rows.push({ id, act });
  }
  return deathActsByCommune(rows, todayCommune);
}

/**
 * Where a request stands, the lists of the view: still to request, requested and waiting for an answer
 * (to remind after REMIND_DAYS without one, since it was sent or last reminded), or received: the
 * picture of the certificate is in one of the record's sources.
 */
const ACT_STATUSES = ['todo', 'waiting', 'received'];
let actsStatus = 'todo';
const REMIND_DAYS = 42;

/** "DD/MM/YYYY" as a date, or null. */
function dayOf(text) {
  const m = String(text || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}

/** Days since "DD/MM/YYYY". */
const daysSince = (text, now = new Date()) => {
  const d = dayOf(text);
  return d ? Math.floor((now - d) / 86400000) : 0;
};

/**
 * Where each type's request is kept: the record (death, birth) or the union (marriage), and
 * its fields for the day it was asked and last reminded.
 */
const REQUEST_FIELDS = {
  death: { collection: 'people', asked: 'actAsked', reminded: 'actReminded' },
  birth: { collection: 'people', asked: 'birthActAsked', reminded: 'birthActReminded' },
  marriage: { collection: 'unions', asked: 'actAsked', reminded: 'actReminded' },
};

/**
 * Certificates of the type shown already requested: { [record or union]: { on, reminded } }, kept in
 * the tree; for deaths, the requests marked before in this browser only still count.
 */
export function requestedActs(type = actsType) {
  const f = REQUEST_FIELDS[type];
  const out = {};
  if (type === 'death') for (const [id, on] of Object.entries(browserRequested())) if (S.people.has(id)) out[id] = { on, reminded: '' };
  for (const [id, x] of S[f.collection]) if (x[f.asked]) out[id] = { on: x[f.asked], reminded: x[f.reminded] || '' };
  return out;
}

/** What to write for row `id` of the type shown: `on` the day asked ('' to undo), `reminded` the last reminder. */
const requestPatch = (id, on, reminded = '') => {
  const f = REQUEST_FIELDS[actsType];
  return { collection: f.collection, id, patch: { [f.asked]: on, [f.reminded]: reminded } };
};

/** Days a requested certificate has waited since it was asked or last reminded. */
const waited = (a) => daysSince(a.reminded || a.on);
const rowStatus = (r, asked) => (!asked[r.id] ? 'todo' : waited(asked[r.id]) >= REMIND_DAYS ? 'late' : 'done');

/** Certificates of type `type` in hand, by name: [{ people, src, date, place }], `src` the source with their picture. */
function receivedActs(type = actsType) {
  const list = type === 'marriage'
    ? [...S.unions].map(([uid, u]) => ({ u, src: marriageDocument(uid) })).filter((x) => x.src && (P(x.u.a) || P(x.u.b)))
      .map(({ u, src }) => ({ people: [u.a, u.b].filter((id) => P(id)), src, date: u.date, place: u.place }))
    : [...S.people].map(([id, p]) => ({ id, p, src: (type === 'birth' ? birthDocument : deathDocument)(p) })).filter((x) => x.src)
      .map(({ id, p, src }) => ({ people: [id], src, date: type === 'birth' ? p.birthDate : p.deathDate, place: type === 'birth' ? p.birthPlace : p.deathPlace }));
  const name = (x) => norm(x.people.map((id) => [surname(P(id)) || maiden(P(id)), given(P(id))].join(' ')).join(' '));
  return list.sort((a, b) => name(a).localeCompare(name(b), 'fr'));
}

/**
 * Where the certificates of type `type` stand: { todo, waiting, late, received, towns }, `towns` the
 * town halls and archives still to write to.
 */
function actsTally(type, groups = actGroups(type)) {
  const asked = requestedActs(type);
  const n = { todo: 0, waiting: 0, late: 0, received: receivedActs(type).length, towns: 0 };
  const towns = new Set();
  for (const g of groups) {
    for (const r of g.rows) {
      if (!asked[r.id]) {
        n.todo++;
        towns.add(hallKey(g));
      } else {
        n.waiting++;
        if (waited(asked[r.id]) >= REMIND_DAYS) n.late++;
      }
    }
  }
  n.towns = towns.size;
  return n;
}

/** Each group keeping only the certificates `keep(g, row)` accepts; groups left empty are dropped. */
const keepRows = (groups, keep) => groups.map((g) => {
  const rows = g.rows.filter((r) => keep(g, r));
  return { ...g, rows, former: g.archives ? g.former : [...new Set(rows.map((r) => r.former).filter(Boolean))].sort() };
}).filter((g) => g.rows.length);

// Search of the view: the certificates of the people whose name (or place, date) holds every word
let actsQuery = '';
const byQuery = (groups) => {
  const words = queryWords(actsQuery);
  return words.length ? keepRows(groups, (g, r) => (r.people || [r.id]).some((id) => P(id) && matchesWords(P(id), words))) : groups;
};

/** The groups shown: the certificates still to request, or those waiting for an answer, searched by name. */
function shownActGroups(groups = actGroups()) {
  const asked = requestedActs();
  const waiting = actsStatus === 'waiting';
  return byQuery(keepRows(groups, (g, r) => Boolean(asked[r.id]) === waiting));
}

/** Searches the certificates by name; the field keeps the cursor through the redraw. */
export function setActsQuery(query) {
  actsQuery = query;
  renderAnalysis();
  const field = document.getElementById('acts-q');
  if (field) {
    field.focus();
    field.setSelectionRange?.(field.value.length, field.value.length);
  }
}

/** Whether every certificate of group `g` was already requested. */
const isRequested = (g, asked = requestedActs()) => g.rows.every((r) => asked[r.id]);

/** Today as "DD/MM/YYYY", the way dates are written in the records. */
const today = () => {
  const d = new Date();
  return [d.getDate(), d.getMonth() + 1].map((x) => String(x).padStart(2, '0')).join('/') + '/' + d.getFullYear();
};

/**
 * "Already requested" on group `i`: what to write in its records, as [{ id, patch }] — requested today,
 * or, when they all were, still to request.
 */
export function askedPatches(i) {
  const g = shownActGroups()[i];
  if (!g) return [];
  const on = isRequested(g) ? '' : today();
  return g.rows.map((r) => requestPatch(r.id, on));
}

/** "Remind" on group `i`: its certificates without an answer, reminded today, and the prefilled reminder e-mail when the address is known. */
export function remindPatches(i) {
  const g = shownActGroups()[i];
  if (!g) return { patches: [], url: '' };
  const asked = requestedActs();
  const late = g.rows.filter((r) => rowStatus(r, asked) === 'late');
  const found = halls.get(hallKey(g));
  const email = found && found.hall && found.hall.email;
  return {
    patches: late.map((r) => requestPatch(r.id, asked[r.id].on, today())),
    url: email && late.length ? reminderTo(email, { ...g, rows: late }, asked[late[0].id].on) : '',
  };
}

/** How long group `g`'s oldest request waits without an answer, in weeks; 0 when none is late. */
function lateWeeks(g, asked) {
  const days = g.rows.filter((r) => rowStatus(r, asked) === 'late').map((r) => waited(asked[r.id]));
  return days.length ? Math.floor(Math.max(...days) / 7) : 0;
}

/** Chooses the list shown: still to request, waiting for an answer, or received. */
export function setActsStatus(status) {
  actsStatus = ACT_STATUSES.includes(status) ? status : 'todo';
  renderAnalysis();
}

/** A cell of the summary: the certificates of `type` at `status` ("Births · To request"), shown below. */
export function pickActs(type, status) {
  actsType = ACT_TYPES.includes(type) ? type : 'death';
  setActsStatus(status);
}

/** A certificate in plain text, as written in a request to the town hall; `former`: town of death if since merged. */
const bornOf = (a) => longDate(a.type === 'birth' ? a.dateText : a.type ? '' : a.record ? a.birthText : actDateText(a.birthDate));
const diedOf = (a) => longDate(a.type ? (a.type === 'marriage' ? a.dateText : '') : a.record ? a.deathText : actDateText(a.deathDate));
/** "le 05 Juin 1940", or "en 1930" / "en Mars 1930" when the day isn't known (record dates). */
const onDate = (text) => (text ? t(dateParts(text) && dateParts(text).d ? 'acts.on' : 'acts.in', longDate(text)) : '');
const actRequestLine = (a, former) => (a.type === 'birth' ? t('acts.lineBirth', a.last, a.first.join(' '), onDate(a.dateText), former, a.married)
  : a.type === 'marriage' ? t('acts.lineMarriage', `${a.last} ${a.first.join(' ')}`, `${a.spouseLast} ${a.spouseFirst.join(' ')}`, onDate(a.dateText), former)
    : a.record
      ? t('acts.lineOld', a.last, a.first.join(' '), onDate(a.birthText), onDate(a.deathText), former, a.married)
      : t('acts.line', a.last, a.first.join(' '), bornOf(a), diedOf(a), a.certificate, former));

/** A certificate in the view's list, after the people it names. */
const actRowText = (act, former) => (act.type === 'birth' ? t('acts.rowBirth', esc(onDate(act.dateText)), esc(former))
  : act.type === 'marriage' ? t('acts.rowMarriage', esc(onDate(act.dateText)), esc(former))
    : act.record ? t('acts.rowOld', esc(onDate(act.deathText)), esc(former))
      : t('acts.row', actDay(act.deathDate), esc(act.certificate), esc(former)));

/** Who receives group `g`'s request: its town hall, or its department's archives (deaths before 1800). */
const groupTitle = (g) => (g.archives ? t('acts.archivesOf', g.place) : g.place || t('acts.unknown'));
/** Key of group `g` among the contacts looked up: a department's archives aren't a town named like it. */
const hallKey = (g) => (g.archives ? 'archives|' : '') + g.place;
/** Whether the directory can be searched for group `g`'s recipient. */
const canLookUp = (g) => g.archives || Boolean(g.city && g.dept);
/** Directory search page for group `g`'s recipient, when it isn't found automatically. */
const searchUrl = (g, found) => (g.archives ? archivesSearchUrl(departmentName(g.dept)) : townHallSearchUrl(found.city || g.city));

/** An ⓘ that shows `html` on hover, focus or touch, as a note beside it. */
export const infoTip = (id, html) => `<span class="info-tip"><button type="button" class="info-btn" aria-label="${t('info')}" aria-describedby="${id}">i</button>`
  + `<span class="info-pop" role="tooltip" id="${id}">${html}</span></span>`;

/** A view's short line, its explanations behind an ⓘ beside it (`summary`: what the view counts, or "About"). */
export const noteLine = (id, summary, ...hints) => `<div class="hint an-hint acts-summary">${summary || t('aboutView')} `
  + `${infoTip(id, hints.filter(Boolean).map((h) => `<span class="ip">${h}</span>`).join(''))}</div>`;

/** Under the buttons of the certificates: the research still to do in the records, a click away. */
function tasksLink() {
  const n = treeTasks({ status: 'open' }).length;
  return n ? `<p class="hint an-hint"><button class="link" type="button" data-act="analysis-view" data-view="tasks">${t('tasks.link', n)}</button></p>` : '';
}

/** The genealogists' sign of each type of certificate. */
const ACT_SIGNS = { death: '†', birth: '°', marriage: '×' };

/** At the top of the view: where the requests stand for each type, a click on a number showing its list. */
function actsRecap(tallies) {
  const cell = (type, status, n, extra = '') => {
    const on = type === actsType && status === actsStatus;
    return `<td><button type="button" class="ar-cell ${status}${n ? '' : ' zero'}" data-act="acts-pick" data-type="${type}" data-status="${status}" aria-pressed="${on}"`
      + ` aria-label="${esc(t('acts.pick', t('acts.type.' + type), t('acts.col.' + status), n))}"><span class="ar-n">${n}</span>${extra}</button></td>`;
  };
  const rows = ACT_TYPES.map((type) => {
    const n = tallies[type];
    return `<tr${type === actsType ? ' class="on"' : ''}><th scope="row"><span class="ar-sign" aria-hidden="true">${ACT_SIGNS[type]}</span>${t('acts.type.' + type)}</th>`
      + cell(type, 'todo', n.todo) + cell(type, 'waiting', n.waiting, n.late ? `<span class="ar-late">${t('acts.lateShort', n.late)}</span>` : '')
      + cell(type, 'received', n.received) + '</tr>';
  }).join('');
  return `<section class="acts-recap"><h3>${t('acts.recap')}</h3><table class="ar-table"><thead><tr><td></td>`
    + ACT_STATUSES.map((k) => `<th scope="col" class="${k}">${t('acts.col.' + k)}</th>`).join('') + `</tr></thead><tbody>${rows}</tbody></table>`
    + inseeNotice() + '</section>';
}

/** Under the summary: the records not yet checked with INSEE, whose deaths may still be missing from the lists. */
function inseeNotice() {
  if (!inseeAvailable()) return '';
  const n = inseePending().length;
  return n ? `<div class="ar-notice"><span>${t('acts.inseePending', n)}</span><button class="btn small" type="button" data-act="analysis-view" data-view="insee">${t('acts.inseeGo')}</button></div>`
    : `<p class="ar-fresh">✓ ${t('acts.inseeFresh')}</p>`;
}

/** A certificate in hand: its picture (a click enlarges it, or shows its reading), who and what. */
function receivedRow(x) {
  const pic = photoSrc(x.src.photo);
  const doc = x.src.source ? S.sources.get(x.src.source) : null;
  const label = esc(String(x.src.title || t('src.' + (x.src.kind || actsType))));
  const img = !pic ? '<span class="ag-pic none" aria-hidden="true"></span>' : doc && readSide(doc) >= 0
    ? `<img class="ag-pic zoomable" src="${esc(pic)}" alt="${label}" title="${t('htr.zoom')}" loading="lazy" data-act="read-open" data-source="${esc(x.src.source)}" data-back="0">`
    : `<img class="ag-pic zoomable" src="${esc(pic)}" alt="${label}" title="${t('lib.zoom')}" loading="lazy" data-act="photo-zoom">`;
  const when = [x.date ? onDate(x.date) : '', String(x.place || '').trim()].filter(Boolean).join(' · ');
  return `<li>${img}<div class="at-who"><span class="at-names">${x.people.map(personLink).join(' & ')}</span><small>${label}${when ? ' · ' + esc(when) : ''}</small></div></li>`;
}

/** The certificates received, searched by name. */
function receivedList() {
  const words = queryWords(actsQuery);
  const all = receivedActs();
  const list = words.length ? all.filter((x) => x.people.some((id) => matchesWords(P(id), words))) : all;
  if (!all.length) return `<p class="nofocus">${t('acts.emptyReceived')}</p>`;
  if (!list.length) return `<p class="nofocus">${t('acts.noneFound')}</p>`;
  return `<ul class="acts-got">${list.map(receivedRow).join('')}</ul>`;
}

/** The search over the list, and what can be done with it. */
function actsTools(groups) {
  const search = `<label class="find-box"><span class="sr">${t('lib.search')}</span><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
    + `<input id="acts-q" type="search" value="${esc(actsQuery)}" placeholder="${t('acts.searchPlaceholder')}" autocomplete="off"></label>`;
  if (actsStatus === 'received' || !groups.length) return `<div class="acts-tools">${search}</div>`;
  const cc = `<label class="acts-cc"><span>${t('acts.ccShort')}</span><input type="email" id="actsCc" autocomplete="email" value="${esc(ccEmail())}" placeholder="${t('acts.ccPlaceholder')}" title="${esc(t('acts.ccHint'))}"></label>`;
  const prepare = actsStatus === 'todo' && hallsToFind(groups).length && !hallsBusy
    ? `<button class="btn small primary" type="button" data-act="acts-halls">${t('acts.findAll')}</button>` : '';
  return `<div class="acts-tools">${search}<span class="acts-btns">${prepare}`
    + `<button class="btn small" type="button" data-act="acts-copy">${t('acts.copyAll')}</button>`
    + `<button class="btn small" type="button" data-act="acts-csv">${t('acts.csv')}</button></span>${actsStatus === 'todo' ? cc : ''}</div>`;
}

/** The user's own record in this tree, kept in this browser: '' if none or no longer in the tree. */
export function actsMe() {
  try {
    const id = (JSON.parse(localStorage.getItem(ME_KEY) || '{}') || {})[S.tree];
    return typeof id === 'string' && P(id) ? id : '';
  } catch (e) {
    return '';
  }
}

/** Chooses the user's own record in this tree (`id` empty: none), then redraws the list. */
export function setActsMe(id) {
  try {
    const all = JSON.parse(localStorage.getItem(ME_KEY) || '{}') || {};
    if (id && P(id)) all[S.tree] = id;
    else delete all[S.tree];
    localStorage.setItem(ME_KEY, JSON.stringify(all));
  } catch (e) {
    /* storage unavailable: nothing kept */
  }
  renderAnalysis();
}

/** "You in the tree": the record whose direct line's recent certificates (under FREE_AFTER years) the user may ask for. */
function actsMeField() {
  const me = P(actsMe());
  const what = me ? t('acts.meSet', directLine(actsMe()).size - 1, FREE_AFTER) : t('acts.meUnset', FREE_AFTER);
  const clear = me ? `<button class="btn small quiet" type="button" data-act="acts-me" data-id="">${t('acts.meClear')}</button>` : '';
  return `<div class="acts-me"><div class="fld pick"><label for="actsMe">${t('acts.me')}</label>`
    + `<input id="actsMe" type="search" value="${esc(me ? longName(me) : '')}" placeholder="${t('kin.pick')}"`
    + ` autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="actsMeList">`
    + `<ul class="find-list" id="actsMeList" role="listbox" aria-label="${t('find.list')}" hidden></ul></div>`
    + `<p class="hint">${what}</p>${clear}</div>`;
}

/** What the list shown holds and where it comes from, behind an ⓘ. */
function actsListHints(every) {
  const hint = (text) => (text ? `<span class="ip">${text}</span>` : '');
  if (actsStatus === 'received') return hint(t('acts.receivedHint'));
  if (actsStatus === 'waiting') return hint(t('acts.waitingHint'));
  const rows = every.flatMap((g) => g.rows);
  const archives = every.filter((g) => g.archives);
  const death = actsType === 'death';
  return hint(t(death ? 'acts.whyDeath' : 'acts.whyCivil.' + actsType, FREE_AFTER))
    + (death ? '' : hint(t('acts.recentHint', FREE_AFTER)))
    + (death && rows.some((r) => r.act.record) ? hint(t('acts.oldHint', rows.filter((r) => r.act.record).length)) : '')
    + (archives.length ? hint(t(death ? 'acts.archivesHint' : 'acts.archivesHintCivil', archives.reduce((n, g) => n + g.rows.length, 0), archives.length)) : '')
    + hint(t('acts.ccHint'));
}

/**
 * The certificates to request, as one summary and one list: for each type, how many are still to
 * request, waiting for an answer or received; a click on a number shows that list below.
 */
function actsView() {
  if (!communeChangesLoaded()) loadCommuneChanges().then(renderAnalysis); // today's communes, then redraw
  if (!communesLoaded()) loadCommunes().then(renderAnalysis); // departments of places written without one
  const groupsOf = Object.fromEntries(ACT_TYPES.map((type) => [type, actGroups(type)]));
  const tallies = Object.fromEntries(ACT_TYPES.map((type) => [type, actsTally(type, groupsOf[type])]));
  const every = groupsOf[actsType];
  const n = tallies[actsType];
  const count = actsStatus === 'todo' ? n.todo : actsStatus === 'waiting' ? n.waiting : n.received;
  const sub = actsStatus === 'todo' && n.todo ? `<span class="acts-sub">${t('acts.towns', n.towns)}</span>` : '';
  const head = `<div class="acts-head"><h3>${t(`acts.title.${actsStatus}.${actsType}`)} <span class="n">${count}</span></h3>${sub}${infoTip('actsInfo', actsListHints(every))}</div>`;
  let body;
  if (actsStatus === 'received') body = actsTools([]) + receivedList();
  else if (actsType === 'death' && !inseeAvailable()) body = inseeLocal();
  else {
    const groups = shownActGroups(every);
    const empty = actsStatus === 'todo' ? `<div class="empty-state ok"><h3>${t('acts.emptyTodo')}</h3><p>${t(actsType === 'death' ? 'acts.whyDeath' : 'acts.whyCivil.' + actsType, FREE_AFTER)}</p></div>`
      : `<p class="nofocus">${t('acts.emptyWaiting')}</p>`;
    body = actsTools(groups)
      + (actsType !== 'death' && actsStatus === 'todo' ? actsMeField() : '')
      + (hallsBusy ? `<p class="hint an-hint">${t('acts.hallsProgress', hallsBusy.done, hallsBusy.total)}</p>` : '')
      + (actsStatus === 'todo' ? readyBlock(groups) : '')
      + (groups.length ? groups.map(actsTown).join('') : count ? `<p class="nofocus">${t('acts.noneFound')}</p>` : empty);
  }
  return actsRecap(tallies) + `<section class="acts-list">${head}${body}</section>` + tasksLink();
}

const ICON_HALL = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6.5 8 3l6 3.5M3 13.5h10M4 7.5v4.5M6.7 7.5v4.5M9.3 7.5v4.5M12 7.5v4.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

/** One town hall (or archives) as a card: its state at the top, a row per certificate, then what to do. */
function actsTown(g, i) {
  const asked = requestedActs();
  const done = isRequested(g, asked);
  const weeks = lateWeeks(g, asked);
  const rows = g.rows.map(({ id, act, former, people }, r) => `<li><div class="at-who"><span class="at-names">${(people || [id]).map(personLink).join(' & ')}</span><small>${actRowText(act, former)}</small>`
    + (act.recent ? `<small class="at-recent${act.wider ? ' wider' : ''}" title="${esc(t(act.wider ? 'acts.widerTitle' : 'acts.recentTitle', FREE_AFTER))}">${t(act.wider ? 'acts.wider' : 'acts.recent', FREE_AFTER)}</small>` : '') + '</div>'
    + '<div class="at-side">'
    + (asked[id] ? `<small class="acts-asked">✓ ${t('acts.askedOn', esc(longDate(asked[id].on)))}`
      + (asked[id].reminded ? t('acts.remindedOn', esc(longDate(asked[id].reminded))) : '') + '</small>' : '')
    // Kept with the record's research to do, without leaving this list
    + (S.canWrite && !hasActTask(g, g.rows[r]) ? `<button class="btn small quiet act-task" type="button" data-act="act-task" data-i="${i}" data-r="${r}">${t('task.fromAct')}</button>` : '')
    + '</div></li>').join('');
  const state = weeks ? `<span class="at-state late">${t('acts.stateLate', weeks)}</span>`
    : done ? `<span class="at-state ok">✓ ${t('acts.stateAsked')}</span>` : '';
  const find = canLookUp(g) && !halls.has(hallKey(g))
    ? `<button class="btn small" type="button" data-act="acts-hall" data-i="${i}">${t(g.archives ? 'acts.findArchives' : 'acts.findHall')}</button>` : '';
  return `<section class="rel acts-town${done && !weeks ? ' done' : ''}${weeks ? ' late' : ''}">`
    + `<div class="at-head"><span class="at-ico">${ICON_HALL}</span><h3>${esc(groupTitle(g))}</h3><span class="at-n">${t('acts.n', g.rows.length)}</span>${state}</div>`
    + (g.former.length ? `<p class="at-former">${t('acts.former', esc(g.former.join(', ')))}</p>` : '')
    + `<ul class="at-rows">${rows}</ul>`
    + `${weeks ? `<p class="hint an-hint acts-late">${t('acts.lateFor', weeks)}</p>` : ''}${hallBlock(g)}`
    + `<div class="at-foot"><button class="btn small quiet" type="button" data-act="acts-copy" data-i="${i}">${ICON_COPY} ${t('acts.copy')}</button>${find}`
    + `<span class="at-end">${weeks ? `<button class="btn small primary" type="button" data-act="acts-remind" data-i="${i}">${t('acts.remind')}</button>` : ''}`
    + `<button class="btn small toggle" type="button" data-act="acts-asked" data-i="${i}" aria-pressed="${done}">${done ? '✓ ' : ''}${t('acts.asked')}</button></span></div></section>`;
}

/* ---------- Research to do (the records' tasks, model/tasks.js) ---------- */

/** The research to do that certificate row `row` of group `g` would add: { person, text, kind, place }. */
function rowTask(g, row) {
  return { person: (row.people || [row.id])[0], text: t('task.actText.' + actsType), kind: actsType, place: groupTitle(g) };
}

/** Whether the record already has that research among its open ones (the button then goes). */
function hasActTask(g, row) {
  const x = rowTask(g, row);
  return treeTasks({ status: 'open' }).some(({ person, task }) => person === x.person && task.text === x.text && task.kind === x.kind && task.place === x.place);
}

/** "Add to research" on row `r` of group `i` of the certificates shown: what to add, or null. */
export function actTask(i, r) {
  const g = shownActGroups()[i];
  const row = g && g.rows[r];
  return row ? rowTask(g, row) : null;
}

/** How the research is listed: grouped by person or by place, its category, open or done. */
const tasksShown = { by: 'person', kind: 'all', status: 'open' };

/** Changes how the research is listed ({ by, kind, status }); an unknown value is ignored. */
export function setTasksFilter({ by, kind, status }) {
  if (['person', 'place'].includes(by)) tasksShown.by = by;
  if (kind === 'all' || TASK_KINDS.includes(kind)) tasksShown.kind = kind;
  if (TASK_STATUSES.includes(status)) tasksShown.status = status;
  renderAnalysis();
}

/** The research of every record: grouped by person or by place, filtered by category and state. */
function tasksView() {
  const { by, status } = tasksShown;
  const total = treeTasks({ status: 'all' }).length;
  // Nothing noted yet: what this view is for, and where to start
  if (!total) {
    return `<div class="empty-state"><svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><rect x="9" y="6" width="30" height="36" rx="5" fill="none" stroke="currentColor" stroke-width="2"/>`
      + '<path d="m15 17 3 3 5-6M15 29l3 3 5-6M27 18h6M27 30h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      + `<h3>${t('tasks.emptyTitle')}</h3><p>${t('tasks.emptyText')}</p>`
      + `<button class="btn small" type="button" data-act="analysis-view" data-view="acts">${t('tasks.emptyActs')}</button></div>`;
  }
  const every = treeTasks({ status });
  const counts = countByKind(every);
  const kind = counts[tasksShown.kind] ? tasksShown.kind : 'all';
  const items = treeTasks({ kind, status });
  const open = treeTasks({ status: 'open' }).length;
  const toggles = (act, keys, chosen, label, n) => `<div class="flt-row" role="group" aria-label="${esc(label)}"><span class="flt-l">${esc(label)}</span>`
    + keys.map(([k, text]) => `<button type="button" class="btn small toggle" data-act="${act}" data-key="${k}" aria-pressed="${k === chosen}">${esc(text)}${n ? ` <span class="n">${n(k)}</span>` : ''}</button>`).join('') + '</div>';
  const byStatus = (k) => treeTasks({ status: k }).length;
  const kinds = ['all', ...TASK_KINDS].filter((k) => k === 'all' || counts[k]);
  const filters = '<div class="filter-panel">'
    + toggles('tasks-status', TASK_STATUSES.map((k) => [k, t('tasks.status.' + k)]), status, t('tasks.status'), byStatus)
    + (kinds.length > 2 ? toggles('tasks-kind', kinds.map((k) => [k, t(k === 'all' ? 'tasks.allKinds' : 'task.kind.' + k)]), kind, t('task.kind'), (k) => counts[k]) : '')
    + toggles('tasks-by', ['person', 'place'].map((k) => [k, t('tasks.by.' + k)]), by, t('tasks.byShort'))
    + '</div>';
  const head = `<div class="hint an-hint acts-summary">${t('tasks.summary', open, total - open)} ${infoTip('tasksInfo', `<span class="ip">${t('tasks.hint', 0)}</span>`)}</div>` + filters;
  if (!items.length) return head + `<p class="nofocus">${t('tasks.noneShown')}</p>`;
  const label = (key) => (by === 'place' ? key || t('tasks.noPlace') : fullName(P(key)));
  return head + groupTasks(items, by, label).map(({ key, items: list }) => `<section class="rel tasks-group"><h3>${by === 'place' ? esc(label(key)) : personLink(key)} <span class="n">${list.length}</span></h3>`
    + '<ul class="tasks">' + list.map(({ person, task }) => {
      // By place, the record each one is about; by person, the place is said under it
      const meta = taskMeta(by === 'place' ? { ...task, place: '' } : task);
      return `<li class="task${task.done ? ' done' : ''}"><span class="task-tick" aria-hidden="true"></span><div class="task-body">`
        + `<span class="task-text">${esc(task.text)}</span>${by === 'place' ? ` <small>${personLink(person)}</small>` : ''}`
        + (meta ? `<small>${esc(meta)}</small>` : '') + '</div>'
        + `<span class="task-tools"><button class="link" type="button" data-act="focus" data-id="${esc(person)}">${t('tasks.record')}</button></span></li>`;
    }).join('') + '</ul></section>').join('');
}

/* Town halls looked up in the service-public.fr directory: place -> { busy } | { hall } | { none } | { error } */
const halls = new Map();
const HALL_PAUSE = 300; // ms between two directory searches, to stay a light user

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

/** The user's address, copied on every request (kept in this browser), or ''. */
function ccEmail() {
  try {
    const cc = localStorage.getItem(CC_KEY) || '';
    return EMAIL.test(cc) ? cc : '';
  } catch (e) {
    return '';
  }
}

/** Saves the address to copy on requests; an empty field forgets it. */
export function setActsCc(value) {
  const cc = String(value || '').trim();
  if (cc && !EMAIL.test(cc)) {
    toast(t('acts.ccInvalid'), true);
    return;
  }
  try {
    if (cc) localStorage.setItem(CC_KEY, cc);
    else localStorage.removeItem(CC_KEY);
  } catch (e) {
    /* storage unavailable: the address only lasts until the page is reloaded */
  }
  renderAnalysis();
}

/** Prefilled e-mail asking the town hall or archives of group `g` for its certificates, with the user's address in copy. */
function mailTo(email, g) {
  const lines = g.rows.map(({ act, former }) => '- ' + actRequestLine(act, former)).join('\n');
  const civil = actsType !== 'death';
  const body = (g.archives ? t(civil ? 'acts.mailBodyArchivesCivil' : 'acts.mailBodyArchives', g.place, lines, t('acts.nounArchives.' + actsType))
    : civil ? t('acts.mailBodyCivil', g.place, lines, t('acts.noun.' + actsType), recentParagraphs(g))
      : t('acts.mailBody', g.place, lines, g.rows.some((r) => r.act.record))).replace(/\n/g, '\r\n');
  const subject = civil ? t('acts.mailSubjectCivil', t(g.archives ? 'acts.nounArchives.' + actsType : 'acts.noun.' + actsType))
    : t(g.archives ? 'acts.mailSubjectArchives' : 'acts.mailSubject');
  const cc = ccEmail();
  return `mailto:${email}?subject=${encodeURIComponent(subject)}${cc ? '&cc=' + encodeURIComponent(cc) : ''}&body=${encodeURIComponent(body)}`;
}

/**
 * What a request says of group `g`'s recent certificates (under FREE_AFTER years): the user descends
 * from the people of their direct line; for the others, their link to them, and that the town hall
 * may refuse (an extract without parents can still be delivered to anyone).
 */
function recentParagraphs(g) {
  const recent = g.rows.filter((r) => r.act.recent);
  if (!recent.length) return '';
  const wider = recent.filter((r) => r.act.wider);
  const me = actsMe();
  const plain = (id) => fullName(P(id));
  const link = ({ act, people }) => {
    const couple = t('acts.lineCouple', `${act.last} ${act.first.join(' ')}`, `${act.spouseLast} ${act.spouseFirst.join(' ')}`);
    const kin = me ? (people || []).map((id) => kinSentence(relationship(id, me), id, me, plain)).find(Boolean) : '';
    return '- ' + couple + ' : ' + (kin || t('acts.mailWiderNoLink'));
  };
  return (recent.length > wider.length ? t('acts.mailDirect', FREE_AFTER) : '')
    + (wider.length ? t('acts.mailWider', FREE_AFTER, wider.map(link).join('\n'), me ? plain(me) : '') : '');
}

/** Prefilled reminder to the town hall or archives of group `g`, for a request sent on `on`. */
function reminderTo(email, g, on) {
  const lines = g.rows.map(({ act, former }) => '- ' + actRequestLine(act, former)).join('\n');
  const body = t('acts.remindBody', longDate(on), lines, t('acts.noun.' + actsType)).replace(/\n/g, '\r\n');
  const cc = ccEmail();
  return `mailto:${email}?subject=${encodeURIComponent(t('acts.remindSubject', t('acts.noun.' + actsType)))}${cc ? '&cc=' + encodeURIComponent(cc) : ''}&body=${encodeURIComponent(body)}`;
}

/** What was found for the town hall of group `g`: contact details and prefilled e-mail. */
function hallBlock(g) {
  const found = halls.get(hallKey(g));
  if (!found) return '';
  if (found.busy) return `<p class="hint an-hint">${t('acts.hallBusy')}</p>`;
  const search = `<a href="${esc(searchUrl(g, found))}" target="_blank" rel="noopener noreferrer">${t('acts.hallSearch')}</a>`;
  if (found.error && found.page) {
    return `<div class="at-hall"><p class="hint">${t('acts.hallDownPage')}</p>`
      + `<a class="btn small primary" href="${esc(found.page)}" target="_blank" rel="noopener noreferrer">${t('acts.hallPage')}</a></div>`;
  }
  if (found.error) return `<p class="hint an-hint">${t(found.offline ? 'net.offline' : found.down ? 'acts.hallDown' : 'acts.hallError')} ${search}</p>`;
  if (found.none) return `<p class="hint an-hint">${t(g.archives ? 'acts.archivesNone' : 'acts.hallNone')} ${search}</p>`;
  const { hall } = found;
  const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const details = [
    hall.email && esc(hall.email), hall.phone && esc(hall.phone), hall.form && link(hall.form, t('acts.hallForm')), hall.site && link(hall.site, t('acts.hallSite')),
  ].filter(Boolean).join(' · ');
  return `<div class="at-hall"><p><b>${esc(hall.name)}</b>${details ? `<span>${details}</span>` : ''}<small>${t('acts.hallSource')}</small></p>`
    + (hall.email ? `<a class="btn small primary" href="${esc(mailTo(hall.email, g))}">${t('acts.mail')}</a>`
      : `<p class="hint">${t('acts.hallNoEmail')}</p>`) + '</div>';
}

/** Looks group `g`'s town hall (or department archives) up in the service-public.fr directory and keeps what was found. */
async function lookUpHall(g) {
  const city = g.archives ? '' : officialCommune(g.city, g.dept);
  try {
    const hall = await (g.archives ? findArchives(g.dept) : findTownHall(city, g.dept));
    halls.set(hallKey(g), hall ? { hall } : { none: true, city });
  } catch (e) {
    // An answer 5xx: the directory itself is out of order, not the connection
    const down = /^5\d\d$/.test(e.message);
    // Directory out of order: the town hall's own page on the site, which still works
    const page = down && !g.archives ? await townHallPage(city, g.dept).catch(() => null) : null;
    halls.set(hallKey(g), { error: true, offline: isOffline(), down, city, page });
  }
}

/** Looks up the town hall of group `i` in the service-public.fr directory, then shows how to write to it. */
export async function findActsHall(i) {
  await Promise.all([loadCommunes(), loadCommuneChanges()]);
  const g = shownActGroups()[i];
  if (!g || !canLookUp(g)) return;
  halls.set(hallKey(g), { busy: true });
  renderAnalysis();
  await lookUpHall(g);
  renderAnalysis();
}

let hallsBusy = null; // { done, total } while every town hall is being looked up

/** Town halls still to look up: French towns not found yet, or whose search failed. */
const hallsToFind = (groups) => groups.filter((g) => canLookUp(g) && !isRequested(g) && (!halls.has(hallKey(g)) || halls.get(hallKey(g)).error));

/** One click for every request: looks up all the town halls, one after the other. */
export async function findAllActsHalls() {
  if (hallsBusy) return;
  await Promise.all([loadCommunes(), loadCommuneChanges()]);
  const todo = hallsToFind(shownActGroups());
  if (!todo.length) return;
  hallsBusy = { done: 0, total: todo.length };
  for (const g of todo) halls.set(hallKey(g), { busy: true });
  renderAnalysis();
  for (const g of todo) {
    await lookUpHall(g);
    hallsBusy.done++;
    renderAnalysis();
    await sleep(HALL_PAUSE);
  }
  hallsBusy = null;
  renderAnalysis();
}

/** Requests ready to send: one link per town hall found with an e-mail; the others to do by hand. */
function readyBlock(groups) {
  const ready = [];
  const manual = [];
  for (const g of groups) {
    const found = halls.get(hallKey(g));
    if (!found || found.busy || isRequested(g)) continue;
    if (found.hall && found.hall.email) {
      ready.push(`<li><a href="${esc(mailTo(found.hall.email, g))}">${t(g.archives ? 'acts.writeToArchives' : 'acts.writeTo', esc(g.place))}</a> <small>${t('acts.count', g.rows.length)}</small></li>`);
    } else {
      // No e-mail: the town's contact form, its website, or else a search of the directory
      const hall = found.hall || {};
      const [url, label] = hall.form ? [hall.form, t('acts.hallForm')] : hall.site ? [hall.site, t('acts.hallSite')]
        : found.page ? [found.page, t('acts.hallPage')] : [searchUrl(g, found), t('acts.hallSearch')];
      manual.push(`<li>${esc(groupTitle(g))} : <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a> <small>${t('acts.count', g.rows.length)}</small></li>`);
    }
  }
  if (!ready.length && !manual.length) return '';
  return `<section class="rel acts-ready"><h3>${t('acts.ready')} <span class="n">${ready.length}</span></h3>`
    + (ready.length ? `<p class="hint an-hint">${t('acts.readyHint')}</p><ul class="ins-diffs">${ready.join('')}</ul>` : '')
    + (manual.length ? `<p class="hint an-hint">${t('acts.manual')}</p><ul class="ins-diffs">${manual.join('')}</ul>` : '')
    + '</section>';
}

/** Forgets the town halls found (tests). */
export const resetActsHalls = () => {
  halls.clear();
  hallsBusy = null;
  actsStatus = 'todo';
  actsType = 'death';
  actsQuery = '';
};

/** A town's list: its town hall, then one line per certificate. */
const townText = (g) => [g.archives ? groupTitle(g) : t('acts.townHall', g.place || t('acts.unknown')), ...g.rows.map(({ act, former }) => '- ' + actRequestLine(act, former))].join('\n');

/**
 * Copies the list of town `i`, ready to paste into a request to its town hall; without `i`,
 * the lists of every town, one after the other.
 */
export async function copyActs(i) {
  await Promise.all([loadCommunes(), loadCommuneChanges()]);
  const groups = shownActGroups();
  const chosen = i === undefined ? groups : groups.slice(i, i + 1);
  if (!chosen.length) return;
  try {
    await navigator.clipboard.writeText(chosen.map(townText).join('\n\n'));
    toast(i === undefined ? t('acts.copiedAll', groups.length) : t('acts.copied', groupTitle(chosen[0])));
  } catch (e) {
    toast(t('acts.copyFailed'), true);
  }
}

/** Downloads every certificate to request as a CSV file, for a spreadsheet. */
export async function exportActsCsv() {
  await Promise.all([loadCommunes(), loadCommuneChanges()]);
  const groups = shownActGroups();
  if (!groups.length) return;
  const name = `${fileBase()}-${t(actsType === 'death' ? 'acts.fileSuffix' : 'acts.fileSuffix.' + actsType)}.csv`;
  downloadBlob(name, buildActsCsv(groups, { born: bornOf, died: diedOf }), 'text/csv;charset=utf-8');
  toast(t('acts.saved', name));
}

/** Checks new or modified records, then redraws the view. */
export async function startInsee() {
  if (inseeBusy) return;
  const people = inseePending();
  if (!people.length) return;
  inseeBusy = { done: 0, total: people.length };
  renderAnalysis();
  try {
    await checkInsee(people, (done, total) => {
      inseeBusy = { done, total };
      if (S.tab === 'analysis' && S.analysis === 'insee') renderAnalysis();
    });
  } catch (e) {
    if (e.login) login = { ...login, needed: true };
    toast(e.login ? t('ins.loginNeeded') : isOffline() ? t('net.offline') : t('ins.failed', e.message), true);
  }
  inseeBusy = null;
  renderAnalysis();
}

/* Signing in to matchID: without an account, it only accepts a few searches */

let login = { status: null, asked: false, needed: false, email: '', sent: false, busy: false };

/** Sign-in block: connection status, or address then code received by e-mail. */
function loginBlock() {
  if (!login.asked) {
    login.asked = true;
    inseeStatus().then((s) => {
      login.status = s;
      if (S.tab === 'analysis' && S.analysis === 'insee') renderAnalysis();
    }, () => {});
  }
  const s = login.status;
  if (s && s.connected) {
    return `<p class="ins-status" title="${esc(s.user)}"><span class="ins-dot" aria-hidden="true"></span>${t('ins.connected', esc(s.user), s.expires ? esc(new Date(s.expires).toLocaleDateString(t('locale'))) : '')}</p>`;
  }
  if (!s && !login.needed) return '';
  const off = login.busy ? ' disabled' : '';
  const form = login.sent
    ? `<label class="fld"><span>${t('ins.code', esc(login.email))}</span><input id="insCode" autocomplete="one-time-code" inputmode="text"${off}></label>`
      + `<div class="row-btns"><button class="btn small" type="button" data-act="insee-auth"${off}>${t('ins.validate')}</button>`
      + `<button class="btn small quiet" type="button" data-act="insee-restart-login"${off}>${t('ins.otherEmail')}</button></div>`
    : `<label class="fld"><span>${t('ins.email')}</span><input id="insEmail" type="email" autocomplete="email" value="${esc(login.email)}"${off}></label>`
      + `<div class="row-btns"><button class="btn small" type="button" data-act="insee-register"${off}>${t('ins.sendCode')}</button></div>`;
  return `<section class="rel ins-login${login.needed ? ' warn' : ''}"><h3>${t('ins.loginTitle')}</h3><p class="hint an-hint">${t('ins.loginHint')}</p>${form}</section>`;
}

async function loginStep(run) {
  login.busy = true;
  renderAnalysis();
  try {
    await run();
  } catch (e) {
    toast(t('ins.loginFailed', e.message), true);
  }
  login.busy = false;
  renderAnalysis();
}

/** Asks matchID to send a code to the address entered. */
export function inseeSendCode() {
  const email = String(($('#insEmail') || {}).value || '').trim();
  if (!email) return;
  return loginStep(async () => {
    await inseeRegister(email);
    login = { ...login, email, sent: true };
    toast(t('ins.codeSent', email));
  });
}

/** Validates the code received: the check can resume. */
export function inseeSendAuth() {
  const code = String(($('#insCode') || {}).value || '').trim();
  if (!code) return;
  return loginStep(async () => {
    login.status = await inseeAuth(login.email, code);
    login = { ...login, needed: false, sent: false };
    toast(t('ins.loggedIn'));
  });
}

/** Goes back to entering the address. */
export function inseeOtherEmail() {
  login = { ...login, sent: false };
  renderAnalysis();
}

/** Forgets the checks: every record will be checked again. */
export function restartInsee() {
  forgetInsee();
  renderAnalysis();
}

/* ---------- Statistics ---------- */

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const share = (v, top) => +((v / top) * 100).toFixed(2);

/** A card of the dashboard: its title with an optional ⓘ note, then its body. */
const statCard = (title, body, info = '', cls = '') => `<section class="rel st-card${cls}"><h3>${title}${info ? ' ' + info : ''}</h3>${body}</section>`;

/** Legend of a chart with several series: a key in the series' color, the label in the text's. */
const statLegend = (items) => '<ul class="st-legend">' + items.map(([cls, label]) => `<li><i class="st-key ${cls}" aria-hidden="true"></i>${label}</li>`).join('') + '</ul>';

/** A chart's numbers as a table, folded under it: `head` the column titles, each row's first cell its header. */
const statTable = (head, rows) => `<details class="st-table"><summary>${t('stat.table')}</summary><div class="st-table-wrap"><table>`
  + `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>`
  + rows.map((r) => '<tr>' + r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('') + '</tr>').join('')
  + '</tbody></table></div></details>';

/** Tick labels of an axis, spread from 0 to the last tick; `reverse` for an axis that grows leftwards or upwards. */
const statScale = (ticks, cls, reverse = false) => `<span class="st-scale ${cls}" aria-hidden="true">${(reverse ? [...ticks].reverse() : ticks).map((v) => `<span>${v}</span>`).join('')}</span>`;

/** Gridlines behind a plot, one per tick: a background repeated once per step. */
const gridStyle = (ticks, vertical) => `background-size:${vertical ? `100% ${100 / (ticks.length - 1)}%` : `${100 / (ticks.length - 1)}% 100%`}`;

/** The headline figures, as compact tiles. */
function statTiles(st) {
  const long = st.longevity;
  // The ancestors found over all the generations climbed, as a share of the places to fill
  const found = st.completeness.reduce((n, r) => n + r.found, 0);
  const expected = st.completeness.reduce((n, r) => n + r.expected, 0);
  const years = st.births.length ? [st.births[0].from, st.births.at(-1).to] : null;
  const tile = (value, label, sub = '', extra = '') => `<div class="st-tile"><span class="st-big">${value}</span>`
    + `<span class="st-label">${label}</span>${sub ? `<span class="st-sub">${sub}</span>` : ''}${extra}</div>`;
  // Men and women in one bar, each part as wide as its share
  const split = st.people ? `<span class="st-split" title="${esc(t('stat.men'))} ${st.sexes.M} · ${esc(t('stat.women'))} ${st.sexes.F}">`
    + `<i class="m" data-style="width:${pct(st.sexes.M, st.people)}%"></i><i class="f" data-style="width:${pct(st.sexes.F, st.people)}%"></i></span>` : '';
  const sexes = [long.M !== null ? `♂ ${Math.round(long.M)}` : '', long.F !== null ? `♀ ${Math.round(long.F)}` : ''].filter(Boolean).join(' · ');
  return '<div class="st-tiles">' + tile(st.people, t('stat.people'), t('stat.sexLine', st.sexes.M, st.sexes.F, st.sexes.U), split)
    + tile(st.unions, t('stat.unions'), t('stat.livingLine', st.living))
    + tile(st.generations.length, t('stat.gensTile'), years ? t('stat.yearsLine', years[0], Math.min(years[1], new Date().getFullYear())) : '')
    + (long.n ? tile(t('stat.ageBig', Math.round(long.all)), t('stat.longevity'), [sexes, t('stat.oldestShort', long.oldest.age)].filter(Boolean).join(' · ')) : '')
    + (expected ? tile(pct(found, expected) + ' %', t('stat.complete'), t('stat.completeLine', st.completeness.length)) : '') + '</div>';
}

/** Ages at death as a pyramid: a band of ten years per row, the oldest on top, men left, women right, one scale. */
function pyramidCard({ pyramid, longevity: long }) {
  const title = t('stat.pyramid');
  if (!pyramid.bands.length) return statCard(title, `<p class="unknown">${t('stat.noLong')}</p>`);
  const bands = [...pyramid.bands].reverse();
  const ticks = niceTicks(Math.max(...bands.flatMap((b) => [b.M, b.F])));
  const top = ticks.at(-1);
  const grid = gridStyle(ticks, false);
  const sum = (k) => bands.reduce((n, b) => n + b[k], 0);
  const side = (cls, n) => `<span class="st-pyr-side ${cls}" data-style="${grid}"><i data-style="width:${share(n, top)}%"></i></span>`;
  const rows = bands.map((b) => `<div class="st-pyr-row st-tip" tabindex="-1" data-tip="${esc(t('stat.pyrRow', b.from, b.to, b.M, b.F))}">`
    + side('m', b.M) + `<span class="st-pyr-age">${t('stat.band', b.from, b.to)}</span>` + side('f', b.F) + '</div>').join('');
  const head = `<div class="st-pyr-row st-pyr-head">${statLegend([['m', `${t('stat.men')} · ${sum('M')}`]])}`
    + `<span class="st-pyr-age">${t('stat.ageBand')}</span>${statLegend([['f', `${t('stat.women')} · ${sum('F')}`]])}</div>`;
  const axis = `<div class="st-pyr-row st-pyr-axis">${statScale(ticks, 'm', true)}<span></span>${statScale(ticks, 'f')}</div>`;
  const notes = [t('stat.longN', long.n), pyramid.other ? t('stat.pyrOther', pyramid.other) : '', t('stat.oldest', personLink(long.oldest.id), long.oldest.age)];
  return statCard(title, `<div class="st-pyr" role="img" aria-label="${esc(title)}">${head}${rows}${axis}</div>`
    + `<p class="hint an-hint">${notes.filter(Boolean).join(' ')}</p>`
    + statTable([t('stat.ageBand'), t('stat.men'), t('stat.women')], pyramid.bands.map((b) => [t('stat.band', b.from, b.to), b.M, b.F])),
  infoTip('pyrInfo', `<span class="ip">${t('stat.pyramidHint')}</span>`));
}

/** Births decade after decade: thin columns on one count axis, the detail of each on hover. */
function birthsCard({ births }) {
  if (births.length < 2) return '';
  const title = t('stat.births');
  const ticks = niceTicks(Math.max(...births.map((b) => b.n)));
  const top = ticks.at(-1);
  const every = Math.ceil(births.length / 8); // a year written under one column in `every`
  const cols = births.map((b, i) => `<span class="st-col st-tip" tabindex="-1" data-tip="${esc(t('stat.birthsBar', b.from, b.to, b.n))}">`
    + `<i data-style="height:${share(b.n, top)}%"></i><small>${i % every ? '' : b.from}</small></span>`).join('');
  return statCard(title, `<div class="st-colchart" role="img" aria-label="${esc(title)}">${statScale(ticks, 'y', true)}`
    + `<div class="st-cols" data-style="${gridStyle(ticks, true)}">${cols}</div></div>`
    + statTable([t('stat.period'), t('stat.birthsN')], births.map((b) => [t('stat.band', b.from, b.to), b.n])));
}

/** Average age at death per generation: a bar for everyone, a dot for men and one for women, on one age axis. */
function lifeGensCard({ lifeGens, generations }) {
  if (!lifeGens.some((r) => r.n)) return '';
  const title = t('stat.lifeGen');
  const ticks = niceTicks(Math.max(...lifeGens.flatMap((r) => [r.all, r.M, r.F]).filter((v) => v !== null)));
  const top = ticks.at(-1);
  const grid = gridStyle(ticks, false);
  const age = (v) => (v === null ? '—' : Math.round(v));
  const dot = (cls, v) => (v === null ? '' : `<b class="st-dot ${cls}" data-style="left:${share(v, top)}%"></b>`);
  const rows = lifeGens.map((r) => {
    const tip = r.n ? [t('stat.lifeRow', r.gen, age(r.all), r.n), r.M !== null ? t('stat.lifeSex', t('stat.men'), age(r.M)) : '',
      r.F !== null ? t('stat.lifeSex', t('stat.women'), age(r.F)) : ''].filter(Boolean).join(' · ') : `${t('stat.genShort', r.gen)} · —`;
    return `<div class="st-life-row st-tip" tabindex="-1" data-tip="${esc(tip)}"><span class="st-life-g">${t('stat.genShort', r.gen)}</span>`
      + `<span class="st-life-track" data-style="${grid}">${r.n ? `<i data-style="width:${share(r.all, top)}%"></i>` : ''}${dot('m', r.M)}${dot('f', r.F)}</span>`
      + `<span class="st-life-v">${age(r.all)}</span></div>`;
  }).join('');
  const axis = `<div class="st-life-row st-life-axis"><span></span>${statScale(ticks, 'x')}<span>${t('stat.yearsUnit')}</span></div>`;
  const gens = new Map(generations.map((g) => [g.gen, g]));
  const table = statTable([t('stat.genCol'), t('stat.people'), t('stat.agesKnown'), t('stat.avg'), t('stat.men'), t('stat.women'), t('stat.kids')],
    lifeGens.map((r) => {
      const g = gens.get(r.gen) || { people: 0, parents: 0 };
      return [t('stat.genShort', r.gen), g.people, r.n, age(r.all), age(r.M), age(r.F), g.parents ? decimal(g.children / g.parents) : '—'];
    }));
  return statCard(title, statLegend([['all', t('stat.longAll')], ['m dot', t('stat.men')], ['f dot', t('stat.women')]])
    + `<div class="st-life" role="img" aria-label="${esc(title)}">${rows}${axis}</div>${table}`,
  infoTip('lifeGenInfo', `<span class="ip">${t('stat.lifeGenHint')}</span>`));
}

/** The most frequent first given names, a card per century, men and women side by side. */
function namesCard({ names }) {
  if (!names.length) return '';
  const list = (cls, label, rows) => {
    const max = Math.max(...rows.map((r) => r.n), 1);
    return `<div class="st-names-col">${statLegend([[cls, label]])}`
      + (rows.length ? '<ol class="st-names-list">' + rows.map((r) => `<li><span class="st-name" title="${esc(r.name)}">${esc(r.name)}</span><span class="st-n">${r.n}</span>`
        + `<span class="st-thin ${cls}"><i data-style="width:${share(r.n, max)}%"></i></span></li>`).join('') + '</ol>' : '<p class="unknown">—</p>') + '</div>';
  };
  const centuries = names.map((c) => `<div class="st-century"><h4>${t('stat.century', c.from)}</h4><div class="st-names-cols">`
    + list('m', t('stat.men'), c.M) + list('f', t('stat.women'), c.F) + '</div></div>').join('');
  return statCard(t('stat.names'), `<div class="st-centuries">${centuries}</div>`, infoTip('namesInfo', `<span class="ip">${t('stat.namesHint')}</span>`));
}

/** Ranking of names or places: position, name, bar beside it, count. */
function statRanked(rows) {
  const max = Math.max(...rows.map((r) => r.n), 1);
  return '<ol class="st-rank">' + rows.map((r, i) => `<li><span class="st-pos">${i + 1}</span><span class="st-name" title="${esc(r.name)}">${esc(r.name)}</span>`
    + `<span class="st-track"><i data-style="width:${share(r.n, max)}%"></i></span><span class="st-n">${r.n}</span></li>`).join('') + '</ol>';
}

/** Ancestors found as a funnel, each generation's bar centred, as full as it is found. */
const funnelCard = ({ completeness }) => (completeness.length ? statCard(t('stat.complete'), '<div class="st-funnel">'
  + completeness.map((r) => `<div class="st-fun-row" title="${t('percent', Math.round(r.pct * 10) / 10)}"><span class="st-fun-gen">${t('stat.genShort', r.gen)}</span>`
    + `<span class="st-fun-track"><i data-style="width:${r.pct}%"></i></span><span class="st-fun-n">${t('stat.completeRow', r.found, r.expected)}</span></div>`).join('')
  + '</div>', infoTip('completeInfo', `<span class="ip">${t('stat.completeHint', name(S.focus))}</span>`)) : '');

/**
 * A dashboard: the headline figures in tiles, then the charts (ages at death, lifespan by
 * generation, births over time, given names by century), each with its table, then the rankings.
 */
function statsView() {
  const st = treeStats();
  const ranks = [st.surnames.length ? statCard(t('stat.surnames'), statRanked(st.surnames)) : '',
    st.places.length ? statCard(t('stat.places'), statRanked(st.places)) : '', funnelCard(st)].join('');
  return `<div class="st-board">${statTiles(st)}<div class="st-pair">${pyramidCard(st)}${lifeGensCard(st)}</div>`
    + birthsCard(st) + namesCard(st) + (ranks ? `<div class="st-pair">${ranks}</div>` : '') + '</div>';
}

/* ---------- Anniversaries ---------- */

const SYMBOLS = { birth: '°', union: '×', death: '†' };

/** Years since an anniversary of year `y`; a round one (every 10 years) gets a badge. */
const yearsAgo = (y) => new Date().getFullYear() - y;
const isRound = (n) => n >= 10 && n % 10 === 0;

/** One anniversary as a small card: the faces, the names, what it is and how long ago. */
function calPerson(x) {
  const n = yearsAgo(x.y);
  const faces = x.ids.filter((id) => P(id)).map((id) => `<img src="${esc(photoOf(P(id)) || avatarOf(P(id).sex))}" alt="">`).join('');
  return `<li class="cal-p ${x.kind}${isRound(n) ? ' round' : ''}"><button type="button" data-act="person-open" data-id="${esc(x.ids[0])}" title="${t('cal.' + x.kind)}${x.d ? '' : ' · ' + t('cal.noDay')}">`
    + `<span class="cal-faces">${faces}</span><span class="cal-txt"><b>${x.ids.map(name).join(' × ')}</b>`
    + `<small><span class="cal-k">${SYMBOLS[x.kind]} ${t('cal.' + x.kind)}</span> · ${x.y}${n > 0 ? ' · ' + t('cal.ago', n) : ''}`
    + (isRound(n) ? ` <span class="cal-round">${t('cal.round', n)}</span>` : '') + '</small></span></button></li>';
}

/** A calendar leaf: the weekday, the day, and the month under it when `month` is given. */
const calLeaf = (date, d, month, cls = '') => `<div class="cal-leaf${cls}" aria-hidden="true"><small>${d ? esc(date.toLocaleDateString(t('locale'), { weekday: 'short' })) : ''}</small>`
  + `<b>${d || '?'}</b>${month ? `<span>${esc(month)}</span>` : ''}</div>`;

/** The next seven days' anniversaries, compact: each day once, its people side by side. */
function calWeek(now) {
  const rows = [];
  for (let k = 1; k <= 7; k++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    const dates = datesOfDay(day);
    if (!dates.length) continue;
    const when = esc(day.toLocaleDateString(t('locale'), { weekday: 'short', day: 'numeric', month: 'short' }));
    const people = dates.map((x) => `<span class="cal-wp"><span class="cal-k ${x.kind}" title="${t('cal.' + x.kind)}">${SYMBOLS[x.kind]}</span> `
      + `<button class="link" type="button" data-act="person-open" data-id="${esc(x.ids[0])}">${x.ids.map(name).join(' × ')}</button>`
      + ` <small>${t('cal.round', yearsAgo(x.y))}</small></span>`).join('');
    rows.push(`<li><span class="cal-when">${when}</span><span class="cal-wps">${people}</span></li>`);
  }
  return rows.length ? `<div class="cal-week"><h4>${t('cal.week')}</h4><ul>${rows.join('')}</ul></div>` : '';
}

function calView() {
  const now = new Date();
  const month = S.calMonth || now.getMonth() + 1;
  const months = t('months');
  const today = datesOfDay(now);
  const list = datesOfMonth(month);
  // Today, as a leaf torn from the calendar, the people of the day beside it
  const hero = '<section class="cal-hero">'
    + calLeaf(now, now.getDate(), months[now.getMonth()], ' big')
    + `<div class="cal-hero-body"><h3>${t('cal.today')}</h3>`
    + (today.length ? `<ul class="cal-ps">${today.map(calPerson).join('')}</ul>` : `<p class="cal-none">${t('cal.nothing')}</p>`)
    + `${calWeek(now)}</div></section>`;
  // The month: its counts by kind, then one leaf per day
  const counts = ['birth', 'union', 'death'].map((k) => [k, list.filter((x) => x.kind === k).length]).filter(([, n]) => n)
    .map(([k, n]) => `<span class="cal-count ${k}" title="${t('cal.' + k)}"><span aria-hidden="true">${SYMBOLS[k]}</span> ${n}</span>`).join('');
  const days = [...new Set(list.map((x) => x.d))];
  const isToday = (d) => month === now.getMonth() + 1 && d === now.getDate();
  const rows = days.map((d) => `<li class="cal-dayrow${isToday(d) ? ' today' : ''}">`
    + calLeaf(new Date(now.getFullYear(), month - 1, d || 1), d, '')
    + `<ul class="cal-ps">${list.filter((x) => x.d === d).map(calPerson).join('')}</ul></li>`).join('');
  return hero + '<section class="cal-month"><div class="cal-head">'
    + `<button class="zbtn" type="button" data-act="cal-month" data-d="-1" aria-label="${t('cal.prev')}">‹</button>`
    + `<div><h3>${esc(months[month - 1])}</h3>${counts ? `<p class="cal-counts">${counts}</p>` : ''}</div>`
    + `<button class="zbtn" type="button" data-act="cal-month" data-d="1" aria-label="${t('cal.next')}">›</button></div>`
    + (list.length ? `<ol class="cal-days">${rows}</ol>` : `<p class="cal-none">${t('cal.nothingMonth')}</p>`) + '</section>';
}

/* ---------- Duplicates ---------- */

/** How two values compare: a sign and a word, never the colour alone. */
const DUP_MARKS = { same: '=', differ: '≠', only: '+' };

const dupMark = (state) => `<span class="dup-mark ${state}" title="${t('dup.' + state)}"><span aria-hidden="true">${DUP_MARKS[state]}</span><span class="sr">${t('dup.' + state)}</span></span>`;

/** A record's value in the comparison: people as links, a dash when empty. */
function dupValue(field, v) {
  if (Array.isArray(v) ? !v.length : !v) return '<span class="dup-empty" aria-hidden="true">—</span>';
  if (Array.isArray(v)) return v.map(personLink).join(', ');
  return esc(field === 'sex' ? t('sex.' + v) : v);
}

/** A pair, side by side: the two records in columns, field by field, what agrees and what differs marked. */
function dupCard(x) {
  const rows = sideBySide(x.a, x.b);
  const tally = (state) => rows.filter((r) => r.state === state).length;
  const head = (id, n) => {
    const p = P(id);
    return `<th scope="col"><div class="dup-who"><img src="${esc(photoOf(p) || avatarOf(p.sex))}" alt="">`
      + `<div><span class="dup-n">${t('dup.record', n)}</span>${personLink(id)}<small>${esc(lifeYears(p))}</small></div></div></th>`;
  };
  const keep = (a, b, n) => (S.canWrite
    ? `<button class="btn small" type="button" data-act="dup-merge" data-keep="${esc(a)}" data-drop="${esc(b)}">${t('dup.keep', n)}</button>` : '');
  return `<li class="dup-card"><div class="dup-top"><ul class="dup-why">${x.reasons.map((r) => `<li>${t(r)}</li>`).join('')}</ul>`
    + `<span class="dup-tally">${t('dup.tally', tally('same'), tally('differ'))}</span></div>`
    + `<table class="dup-cmp"><thead><tr><th scope="col"><span class="sr">${t('dup.field')}</span></th>${head(x.a, 1)}${head(x.b, 2)}</tr></thead><tbody>`
    + rows.map((r) => `<tr class="${r.state}"><th scope="row">${dupMark(r.state)}${t('dup.f.' + r.field)}</th>`
      + `<td>${dupValue(r.field, r.a)}</td><td>${dupValue(r.field, r.b)}</td></tr>`).join('')
    + '</tbody></table>'
    + `<div class="dup-foot">${keep(x.a, x.b, 1)}${keep(x.b, x.a, 2)}`
    + `<button class="btn small quiet" type="button" data-act="dup-ignore" data-key="${esc(x.key)}">${t('dup.ignore')}</button></div></li>`;
}

function dupsView() {
  const pairs = findDuplicates(ignoredPairs());
  if (!pairs.length) return `<p class="okmsg an-ok">✓ ${t('dup.none')} ${infoTip('dupInfo', `<span class="ip">${t('dup.scope')}</span>`)}</p>`;
  const legend = `<p class="dup-legend">${Object.keys(DUP_MARKS).map((state) => `<span>${dupMark(state)}<span aria-hidden="true">${t('dup.' + state)}</span></span>`).join('')}</p>`;
  return noteLine('dupInfo', t('dup.summary', pairs.length), t('dup.scope'), t('dup.mergeHint')) + legend
    + `<ul class="dup-cards">${pairs.map(dupCard).join('')}</ul>`;
}

/* ---------- Timeline ---------- */

const TIME_SYMBOLS = { birth: '°', union: '×', death: '†', event: '•', history: '' };

/** The person's age in `year`, while alive then; null before their birth, after their death or without a birth year. */
function ageIn(p, year) {
  const born = dateParts(p.birthDate)?.y;
  const died = dateParts(p.deathDate)?.y;
  return born && year >= born && (!died || year <= died) ? year - born : null;
}

/**
 * The thread of a life: a line down the middle, the decades as milestones, each event a card
 * with its portrait, one side then the other; history as small pills on the line, with the age
 * the person had then.
 */
function timeView() {
  if (!P(S.focus)) return `<p class="nofocus">${t('record.pick')}</p>`;
  const main = P(S.focus);
  const rows = timelineOf(S.focus, S.timeFamily);
  const seg = [[false, 'time.person'], [true, 'time.family']].map(([family, label]) => `<button type="button" data-act="time-scope" data-family="${family}" aria-pressed="${S.timeFamily === family}">${t(label)}</button>`).join('');
  const head = `<div class="tl-top"><div class="seg an-scope" role="group">${seg}</div><p class="tl-who">${name(S.focus)}</p></div>`;
  if (!rows.length) return head + `<p class="unknown">${t('time.empty')}</p>`;
  const first = given(main) || fullName(main);
  let decade = null;
  let side = 0;
  const items = rows.map((r) => {
    let out = '';
    const d = Math.floor(r.year / 10) * 10;
    if (d !== decade) {
      decade = d;
      out += `<li class="tl-dec"><span>${d}</span></li>`;
    }
    const age = ageIn(main, r.year);
    if (r.kind === 'history') {
      return out + `<li class="tl-hist"><span class="tl-pill"><b>${r.year}</b> ${esc(r.label)}`
        + (age !== null ? `<small>${t('time.ageOf', esc(first), age)}</small>` : '') + '</span></li>';
    }
    const q = P(r.id);
    const own = (r.id === S.focus || r.kind === 'family') && age;
    const label = r.id ? `<button class="link" type="button" data-act="person-open" data-id="${esc(r.id)}">${esc(r.label)}</button>` : esc(r.label);
    const when = r.date && r.date !== String(r.year) ? `${esc(r.date)}` : String(r.year);
    side = 1 - side;
    return out + `<li class="tl-ev ${r.kind}${r.sub ? ' ' + r.sub : ''} ${side ? 'l' : 'r'}"><span class="tl-dot" aria-hidden="true">${TIME_SYMBOLS[r.sub || r.kind]}</span>`
      + `<div class="tl-card">${q ? `<img src="${esc(photoOf(q) || avatarOf(q.sex))}" alt="">` : ''}<div><small class="tl-when">${when}</small>${label}`
      + (own ? `<small class="tl-age">${t('time.at', age)}</small>` : '') + '</div></div></li>';
  }).join('');
  // A life still going on: today closes the thread, with the age reached
  const nowAge = isDead(main) ? null : ageIn(main, new Date().getFullYear());
  const end = nowAge !== null ? `<li class="tl-now"><span>${t('time.now')} · ${t('time.ageOf', esc(first), nowAge)}</span></li>` : '';
  return head + `<ol class="tl-thread">${items}${end}</ol>`;
}

/* ---------- Gallery ---------- */

/* ---------- Sources ---------- */

/**
 * Every document of the tree, once, with who cites it: [{ src, cites: [{ id, fact }] }], by kind
 * then title. A shared source is one entry; a record from before shared sources keeps its own.
 */
export function sourceLibrary(archives = false) {
  const byKey = new Map();
  for (const [id, p] of S.people) {
    for (const x of sourcesOfPerson(id)) {
      const key = x.source || 'own:' + id + ':' + x.id;
      if (!byKey.has(key)) byKey.set(key, { src: x, cites: [] });
      byKey.get(key).cites.push({ id, fact: x.fact, role: x.role });
    }
  }
  const order = (k) => (SOURCE_KINDS.includes(k) ? SOURCE_KINDS.indexOf(k) : SOURCE_KINDS.length);
  // Within a kind, by the person cited: the name shown (surname, or else maiden name), then the
  // given name, people without a name last; then by title, numbers in order
  const nameKey = (id) => surname(P(id)) || maiden(P(id));
  const byName = (a, b) => {
    const [na, nb] = [nameKey(a.id), nameKey(b.id)];
    if (!na !== !nb) return na ? -1 : 1;
    return na.localeCompare(nb, t('locale')) || given(P(a.id)).localeCompare(given(P(b.id)), t('locale'));
  };
  // The archives (family papers) apart from the other sources: each in its own view
  const list = [...byKey.values()].filter((x) => (x.src.kind === ARCHIVE_KIND) === archives);
  for (const x of list) x.cites.sort(byName);
  return list.sort((a, b) => order(a.src.kind) - order(b.src.kind)
    || byName(a.cites[0], b.cites[0])
    || String(a.src.title || '').localeCompare(String(b.src.title || ''), t('locale'), { numeric: true }));
}

// Filters of the Sources view: kind ('' = all) and text (title, place, number, who cites it)
let libKind = '';
let libQuery = '';
let libLetter = ''; // A to Z: the documents citing someone whose surname (or maiden name) starts with it

const libInitials = ({ cites }) => cites.flatMap((c) => (P(c.id) ? [surname(P(c.id)), maiden(P(c.id))] : [])).map(initial).filter(Boolean);

const kindOf = (src) => (SOURCE_KINDS.includes(src.kind) ? src.kind : 'other');

/** The Sources view, or with `archives` the Archives view (family papers, images archived from the gallery). */
function sourcesView(archives = false, p = '') {
  const list = sourceLibrary(archives);
  if (!list.length) return `<p class="nofocus">${t(archives ? 'lib.noArchive' : 'lib.none')}</p>`;
  const shared = list.filter((x) => new Set(x.cites.map((c) => c.id)).size > 1).length;
  const kinds = SOURCE_KINDS.filter((k) => list.some((x) => kindOf(x.src) === k));
  // Reading on this computer every document not read yet, one after the other
  const batch = batchState();
  const todo = S.canWrite && !batch ? unread().length : 0;
  const reading = batch
    ? `<p class="rd-batch" role="status">${t('htr.batch', batch.done, batch.total)} <button class="link" type="button" data-act="read-stop">${t('htr.stop')}</button></p>`
    : todo ? `<p class="rd-batch"><button class="btn small" type="button" data-act="read-all">${t('htr.readAll', todo)}</button> <span class="hint">${t('htr.allHint')}</span></p>` : '';
  // The kinds as the tree's filter buttons, each with its count; one kind (the archives): no choice
  const count = (k) => (k ? list.filter((x) => kindOf(x.src) === k).length : list.length);
  const chosen = kinds.includes(libKind) ? libKind : '';
  const kind = archives || kinds.length < 2 ? '' : `<div class="flt-row" role="group" aria-label="${esc(t('lib.kind'))}"><span class="flt-l">${t('lib.kind')}</span>`
    + ['', ...kinds].map((k) => `<button type="button" class="btn small toggle" data-act="lib-kind" data-key="${k}" aria-pressed="${k === chosen}">`
      + `${esc(k ? t('src.' + k) : t('lib.allKinds'))} <span class="n">${count(k)}</span></button>`).join('') + '</div>';
  const search = `<div class="filter-find"><label class="find-box"><span class="sr">${t('lib.search')}</span><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`
    + `<input id="${p}lib-q" type="search" value="${esc(libQuery)}" placeholder="${t('lib.searchPlaceholder')}" autocomplete="off"></label>`
    + `${libLetters(list)}</div>`;
  return noteLine(p + 'libInfo', t(archives ? 'lib.archiveSummary' : 'lib.summary', list.length, shared), t(archives ? 'lib.archiveHint' : 'lib.hint', list.length, shared)) + reading
    + `<div class="filter-panel lib-filters">${kind}${search}</div>`
    + `<div id="${p}libList">${libraryList(list, archives)}</div>`;
}

/** The row of letters over the documents: those of the surnames citing them. */
function libLetters(list) {
  const present = new Set(list.flatMap(libInitials));
  if (!present.has(libLetter)) libLetter = '';
  return letterBar(present, libLetter, 'lib-letter', t('reg.letters'));
}

/** Chooses the letter of the surnames shown; the same letter again shows them all. */
export function setLibraryLetter(letter) {
  libLetter = libLetter === letter ? '' : letter;
  for (const b of document.querySelectorAll('[data-act="lib-letter"]')) b.setAttribute('aria-pressed', String(b.dataset.letter === libLetter));
  setLibraryFilter();
}

/** Sets the Sources view's filters; the list alone is redrawn, the search field keeps the cursor. */
export function setLibraryFilter(kind, query) {
  if (kind !== undefined) {
    libKind = kind;
    // The buttons stay; only the one chosen changes (panel and full width alike)
    for (const b of document.querySelectorAll('[data-act="lib-kind"]')) b.setAttribute('aria-pressed', String(b.dataset.key === kind));
  }
  if (query !== undefined) libQuery = query;
  const el = document.getElementById('libList');
  const archives = S.analysis === 'archives';
  if (el) el.innerHTML = libraryList(sourceLibrary(archives), archives);
}

/**
 * A birth record, all written the same way: "Acte n°16 · Castelnau-d'Aude (11)", the town where
 * the child was born (or the record's place) and its department; the reference below when it isn't
 * the number. '' with neither number nor town: the record's own title is shown.
 */
function birthWhat(src, cites) {
  const child = cites.find((c) => !c.role && c.fact === 'birth') || cites.find((c) => !c.role);
  const town = birthTown(child && P(child.id)?.birthPlace) || birthTown(src.place);
  const no = actNumber(src);
  if (!no && !town) return '';
  const head = [no ? t('lib.actNo', no.n) : t('src.birth'), town].filter(Boolean).map(esc).join(' · ');
  const ref = no?.refIsNumber ? '' : String(src.ref || '').trim();
  return head + (ref ? `<small class="lib-ref">${esc(ref)}</small>` : '');
}

/** One document of the Sources view: its thumbnail(s), what it is, and who cites it. */
function libraryItem({ src, cites }, kind) {
  const pic = photoSrc(src.photo);
  const what = (kind === 'birth' ? birthWhat(src, cites) : '')
    || [src.title, src.place, src.ref].filter(Boolean).map((x) => esc(String(x))).join(' · ') || `<span class="muted">${t('lib.untitled')}</span>`;
  const who = cites.map((c) => {
    const part = [factLabel(c.id, c.fact), c.role ? t('role.' + c.role) : ''].filter(Boolean).join(', ');
    return personLink(c.id) + (part ? ` <small>(${esc(part)})</small>` : '');
  }).join(', ');
  // The document, and its back if it has one: a click shows it full size, as on the record
  const back = pic && photoSrc(src.back);
  const name = esc(String(src.title || t('src.' + kind)));
  // Front and back share data-pair: enlarged, one switches to the other (ui/events.js)
  const pair = (side) => (back ? ` data-pair="${esc(src.source || src.id || name)}" data-side="${side}"` : '');
  // A document with a text or a translation: a click shows it beside the image
  const doc = src.source ? S.sources.get(src.source) : null;
  const read = kind !== ARCHIVE_KIND && doc ? readSide(doc) : -1;
  const zoom = (url, label, side) => (read >= 0
    ? `<img class="lib-pic zoomable" src="${esc(url)}" alt="${label}" title="${t('htr.zoom')}" loading="lazy" data-act="read-open" data-source="${esc(src.source)}" data-back="${side ? 1 : 0}">`
    : kind === ARCHIVE_KIND && src.source
    // An archive opens in the gallery's viewer: the people on it, and what can be done with it
    ? `<img class="lib-pic zoomable" src="${esc(url)}" alt="${label}" title="${t('arc.open')}" loading="lazy" data-act="archive-open" data-id="${esc(src.source)}"${side ? ' data-back="1"' : ''}>`
    : `<img class="lib-pic zoomable" src="${esc(url)}" alt="${label}" title="${t('lib.zoom')}" loading="lazy" data-act="photo-zoom"${pair(side)}>`);
  return `<li class="lib-item">${pic ? zoom(pic, name, 0) + (back ? zoom(back, `${name} (${t('med.back')})`, 1) : '') : '<span class="lib-pic none" aria-hidden="true"></span>'}`
    + `<div class="lib-body"><p class="lib-what">${what}</p><p class="lib-who">${t('lib.citedBy')} ${who}</p>${readLink(src.source, S.sources.get(src.source))}</div>`
    + (kind === ARCHIVE_KIND && src.source && S.canWrite ? archiveTools(src.source) : '') + '</li>';
}

/** An archive's two actions in the list: back to the gallery, delete (confirmed in the viewer). */
function archiveTools(sid) {
  const id = esc(sid);
  return `<div class="lib-tools"><button class="icon-btn small" type="button" data-act="archive-to-gallery" data-id="${id}" aria-label="${t('arc.toGallery')}" title="${t('arc.toGallery')}">${ICON_TO_GALLERY}</button>`
    + `<button class="icon-btn small danger-hover" type="button" data-act="archive-delete" data-id="${id}" aria-label="${t('arc.delete')}" title="${t('arc.delete')}">${ICON_TRASH}</button></div>`;
}

/** Family a document is filed under: the name shown of the first person citing it, or '' (no name). */
const familyOf = ({ cites }) => (cites[0] ? surname(P(cites[0].id)) || maiden(P(cites[0].id)) : '');

function libraryList(all, archives = false) {
  // Every word of the search, in any order, as in the header's search: "raymond besserves" finds Raymond Victor BESSERVES
  const words = queryWords(libQuery);
  const text = ({ src, cites }) => norm([src.title, src.place, src.ref, src.note, readText(src),
    ...cites.flatMap((c) => [fullName(P(c.id)), maiden(P(c.id))])].filter(Boolean).join(' '));
  const list = all.filter((x) => (archives || !libKind || kindOf(x.src) === libKind) && (!words.length || words.every((w) => text(x).includes(w)))
    && (!libLetter || libInitials(x).includes(libLetter)));
  if (!list.length) return `<p class="nofocus">${t('lib.noMatch')}</p>`;
  const kinds = [...new Set(list.map((x) => kindOf(x.src)))];
  const shown = []; // archives in the order shown: the viewer's arrows follow it
  const html = kinds.map((kind) => {
    const items = list.filter((x) => kindOf(x.src) === kind);
    // Within the kind, one group per family, its name and count above (the list is already in that order)
    const families = [...new Set(items.map(familyOf))];
    const groups = families.map((family) => {
      const members = items.filter((x) => familyOf(x) === family);
      shown.push(...members.map((x) => x.src.source).filter(Boolean));
      return `<li class="lib-family"><h4>${esc(family || t('lib.noName'))} - ${t(archives ? 'lib.docCount' : 'lib.count', members.length)}</h4>`
        + `<ul class="lib-list">${members.map((x) => libraryItem(x, kind)).join('')}</ul></li>`;
    }).join('');
    return `<section class="rel lib-kind"><h3>${esc(t('src.' + kind))} <span class="n">${items.length}</span></h3><ul class="lib-families">${groups}</ul></section>`;
  }).join('');
  if (archives) mediaGroups.set('archives', shown);
  return html;
}

// The Gallery view: a mosaic of photos and acts (ui/gallery.js)
export { galleryHTML };

const galleryView = () => galleryHTML('all');

/* ---------- Rendering ---------- */

/** Redraws the map of the Analysis tab. */
const refreshMap = () => renderAnalysis();
setMapRefresh(refreshMap);

/** Locates the places still unknown; the map follows. */
export const startLocate = () => locateMissing(refreshMap);

export function renderAnalysis() {
  const count = S.people.size ? shownIssues().shown.length : 0;
  for (const id of ['#anCount', '#anCountAll']) {
    const el = $(id);
    if (el) el.textContent = count ? String(count) : '';
  }
  if (S.tab !== 'analysis') return;
  if (!S.people.size) {
    $('#paneAnalysis').innerHTML = `<p class="nofocus">${t('an.empty')}</p>`;
    return;
  }
  if (!S.kinA && P(S.focus)) S.kinA = S.focus;
  // A column of the views beside the content when the panel is wide, rows of buttons otherwise
  // On a computer the navigation picks the theme: only its views here; on a phone, every view
  const theme = AN_GROUPS.find(([space]) => space === groupOf(S.analysis))[1];
  const nav = GROUPS.filter(([group]) => narrow() || group === theme).map(([group, views]) => `<div class="an-grp"><span class="an-gl">${t(group)}</span><div class="an-items">`
    + views.map(([view, label]) => `<button type="button" data-act="analysis-view" data-view="${view}" aria-pressed="${S.analysis === view}">${t(label)}</button>`).join('')
    + '</div></div>').join('');
  const body = {
    kin: kinView, checks: checksView, places: placesView, dups: dupsView, insee: inseeView, acts: actsView, tasks: tasksView, stats: statsView, cal: calView, time: timeView, map: () => mapView(analysisMapSize()), gallery: galleryView, sources: () => sourcesView(), archives: () => sourcesView(true),
  }[S.analysis]();
  const before = S.analysis === 'map' && analysisMapSize();
  setHTML($('#paneAnalysis'), `<div class="an-layout"><nav class="an-nav" aria-label="${t('an.views')}" lang="${getLang()}">${nav}</nav>`
    + `<div class="an-body">${body}</div></div>`);
  // The map drawn before its place was known (first opening, panel resized): drawn again at its size
  const after = S.analysis === 'map' && analysisMapSize();
  if (after && after.w !== (before && before.w)) renderAnalysis();
}

const MAP_SIDE = 320; // the column beside a wide map (css: .map-side)

/**
 * Size of the map in the Analysis view, one unit for one pixel: the width of the view's content, as
 * high as the window below it; the notes in a column beside it when it is wide. The default size
 * until the view is on screen.
 */
function analysisMapSize() {
  const body = document.querySelector('#paneAnalysis .an-body');
  const width = body ? body.clientWidth : 0;
  if (!width) return undefined;
  const side = width >= 900;
  const top = body.getBoundingClientRect ? body.getBoundingClientRect().top : 0;
  return {
    w: Math.max(300, width - (side ? MAP_SIDE + 24 : 0)),
    h: Math.max(320, Math.min(900, (window.innerHeight || 800) - Math.max(0, top) - 120)),
    side,
  };
}
