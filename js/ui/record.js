/** Detailed record of a person ("Record" tab). */
import { S } from '../state.js';
import { esc } from '../utils/dom.js';
import { longDate, yearOf } from '../utils/dates.js';
import { t } from '../i18n.js';
import {
  P, given, surname, maiden, fullName, photoOf, photoSrc, avatarOf, lifeYears, ageInfo,
  partnersOf, childrenOf, siblingsOf, isMinor, UNION_AGE, situationText, eventsOf, sourcesOf, eventLabel, factLabel, SOURCE_KINDS, mediaOf, mediaLabel, unionTypeLabel, unionCauseText, unionEndText,
} from '../model/people.js';
import { sourcesOfPerson, inLifeOrder, modernText, readingOf, toCheckOf } from '../model/sources.js';
import { lifeOf } from '../model/timeline.js';
import { readLink, readSide } from './reading.js';
import { listenButton } from './listen.js';
import { occupationLabel } from '../model/occupations.js';
import { parsePlace } from '../model/places.js';
import { loadCommunes, placeDepartment } from '../model/communes.js';
import { departmentName } from '../model/departments.js';
import { findArchives, archivesSearchUrl } from '../services/town-hall.js';
import { toast } from './toast.js';
import { tasksOf, openTasks, TASK_KINDS, TASK_TEXT_MAX, TASK_PLACE_MAX } from '../model/tasks.js';

/** Gallery thumbnails; a click opens the viewer. */
/** Images of each grid shown, in order: group -> [id] (see ui/media.js). */
export const mediaGroups = new Map();

/** Thumbnails of images [{ id, m }] (model/media.js); `lead`: a first cell (adding images). */
export function mediaGrid(items, group = '', lead = '') {
  // On each thumbnail, the number of people identified
  const count = (m) => (Array.isArray(m.tags) ? m.tags.filter((x) => x && P(x.id)).length : 0);
  const shown = items.filter(({ m }) => photoSrc(m.photo));
  // The viewer goes from one image to the next in the order of this grid
  if (group) mediaGroups.set(group, shown.map(({ id }) => id));
  const cells = shown.map(({ id, m }) => `<button class="med" type="button" data-act="media-open" data-id="${esc(id)}"`
    + `${group ? ` data-group="${esc(group)}"` : ''} data-label="${esc(mediaLabel(m))}">`
    + `<img src="${esc(photoSrc(m.photo))}" alt="${esc(mediaLabel(m))}">`
    + (count(m) ? `<span class="med-n" title="${esc(t('med.taggedN', count(m)))}">${count(m)}</span>` : '')
    + (photoSrc(m.back) ? `<span class="med-rv" title="${t('med.hasBack')}">${t('med.rv')}</span>` : '') + '</button>');
  return cells.length || lead ? `<div class="meds">${lead}${cells.join('')}</div>` : '';
}

/**
 * First cell of a gallery: adds photos (they open in the viewer, to identify the people). With
 * `who`, on a person's record: the photos show them; without, in the tree's gallery: no one yet.
 */
export function addMediaTile(who = '') {
  if (!S.canWrite || (who && !P(who))) return '';
  // From a record too, the photos go to the tree's gallery: no one is identified on them by default
  const title = t('med.addTree');
  return `<label class="med med-add" title="${esc(title)}"><input type="file" accept="image/*" multiple class="sr" data-gal-add="${esc(who)}">`
    + `<span class="plus" aria-hidden="true">+</span><small>${t('med.add')}</small></label>`;
}

/** A source as read aloud: what it is, where, then its modern French text if any, its note otherwise. */
function sourceSpeech(s, kind, fact, where) {
  const modern = modernText(s) || modernText(S.sources.get(s.source));
  const head = [s.title || kind, fact, where].filter(Boolean).join('. ') + '.';
  return [head, modern || s.note || ''].filter(Boolean).join(' ');
}

/**
 * A person's sources: certificate, supported fact, reference, note and document. `pics`: the
 * images of the documents beside them (the record shows them apart, as thumbnails: see actsHTML).
 */
export function sourcesHTML(id, { pics = true } = {}) {
  const items = inLifeOrder(sourcesOfPerson(id)).map((s, i) => {
    const img = pics ? photoSrc(s.photo) : '';
    const back = photoSrc(s.back); // second side: a marriage contract, a two-sided certificate
    const kind = t('src.' + (SOURCE_KINDS.includes(s.kind) ? s.kind : 'other'));
    const where = [s.place, s.ref].map((x) => String(x || '').trim()).filter(Boolean).join(' · ');
    const fact = [factLabel(id, s.fact), s.role ? t('role.' + s.role) : ''].filter(Boolean).join(' · ');
    return '<li class="src">'
      // Front and back share data-pair: enlarged, one switches to the other (ui/events.js)
      + (img ? `<img class="src-doc zoomable" src="${esc(img)}" alt="${esc(s.title || kind)}${back ? ' (' + t('med.front') + ')' : ''}" data-act="photo-zoom"${back ? ` data-pair="${esc(s.id)}" data-side="0"` : ''}>` : '')
      + (img && back ? `<img class="src-doc zoomable" src="${esc(back)}" alt="${esc(s.title || kind)} (${t('med.back')})" data-act="photo-zoom" data-pair="${esc(s.id)}" data-side="1">` : '')
      + `<div><b>${esc(s.title || kind)}</b>${fact ? ` <span class="src-fact">${esc(fact)}</span>` : ''}`
      + (where ? `<small>${esc(where)}</small>` : '') + (s.note ? `<p>${esc(s.note)}</p>` : '')
      + `<div class="src-acts">${readLink(s.source, S.sources.get(s.source))}${listenButton('src:' + id + ':' + i, sourceSpeech(s, kind, fact, where))}</div></div></li>`;
  });
  return items.length ? `<ul class="srcs">${items.join('')}</ul>` : '';
}

/**
 * The person's acts as thumbnails, in the order of their life, each document once: a tap opens
 * the reading (ui/reading.js), its image beside the text read and the text in modern French.
 * Marks tell which of the two there is.
 */
export function actsHTML(id) {
  const seen = new Set();
  const cells = inLifeOrder(sourcesOfPerson(id)).filter((s) => {
    const key = s.source || s.id;
    if (!photoSrc(s.photo) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((s) => {
    const src = (s.source && S.sources.get(s.source)) || null;
    const kind = t('src.' + (SOURCE_KINDS.includes(s.kind) ? s.kind : 'other'));
    const title = s.title || kind;
    const sub = [factLabel(id, s.fact), s.role ? t('role.' + s.role) : ''].filter(Boolean).join(' · ');
    const read = src && (readingOf(src) || readingOf(src, true));
    const modern = modernText(src || s);
    const marks = (read ? `<span class="act-mk">${t('rec.actRead')}</span>` : '')
      + (modern ? `<span class="act-mk">${t('rec.actModern')}</span>` : '');
    const body = `<img src="${esc(photoSrc(s.photo))}" alt="" loading="lazy">`
      + `<span class="act-cap"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`
      + (marks ? `<span class="act-mks">${marks}</span>` : '');
    // A document from before shared sources has no reading: its image is enlarged
    return src
      ? `<button class="act-th" type="button" data-act="read-open" data-source="${esc(s.source)}" data-back="${readSide(src) === 1 ? 1 : 0}"`
        + ` title="${esc(t('rec.actOpen', title))}" aria-label="${esc(t('rec.actOpen', title))}">${body}</button>`
      : `<div class="act-th"><img class="zoomable" src="${esc(photoSrc(s.photo))}" alt="${esc(title)}" data-act="photo-zoom">`
        + `<span class="act-cap"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></div>`;
  });
  return cells.length ? `<div class="acts">${cells.join('')}</div>` : '';
}

/**
 * "To check": the discrepancies the record's notes tell of and the remarks "À noter :" of its
 * documents, in a callout under the header; a remark from a document opens its reading.
 */
export function toCheckHTML(id) {
  const items = toCheckOf(id);
  if (!items.length) return '';
  const lis = items.map((x, i) => {
    const src = x.source && S.sources.get(x.source);
    const label = x.title || (src && src.title) || t('sources');
    const doc = src && photoSrc(src.photo)
      ? ` <button class="link rc-doc" type="button" data-act="read-open" data-source="${esc(x.source)}" data-back="${readSide(src) === 1 ? 1 : 0}">${esc(label)}</button>`
      : x.title ? ` <small class="rc-doc">${esc(x.title)}</small>` : '';
    const done = S.canWrite ? ` <button class="btn small quiet rc-done" type="button" data-act="check-done" data-id="${esc(id)}" data-i="${i}" title="${esc(t('rec.checkedTitle'))}">✓ ${t('rec.checked')}</button>` : '';
    return `<li>${esc(x.text)}${doc}${done}</li>`;
  }).join('');
  return `<aside class="rec-check" aria-label="${esc(t('rec.check'))}"><h3><span class="rc-ico" aria-hidden="true">!</span>${t('rec.check')} <span class="n">${items.length}</span></h3>`
    + `<ul>${lis}</ul><p class="hint">${t('rec.checkHint')}</p></aside>`;
}

const LIFE_SYMBOLS = { birth: '°', union: '×', child: '+', event: '•', death: '†' };

/**
 * The strip of a life on the record: birth, unions, children's births, events and death, with the
 * age the person had then; a relative's name leads to their record.
 */
export function lifeHTML(id) {
  const rows = lifeOf(id);
  if (rows.length < 2) return '';
  const born = yearOf(P(id).birthDate);
  const items = rows.map((r) => {
    const age = born && r.kind !== 'birth' && r.year >= born ? r.year - born : null;
    const label = r.id && P(r.id)
      ? `<button class="link" type="button" data-act="focus" data-id="${esc(r.id)}">${esc(r.label)}</button>`
      : esc(r.label);
    return `<li class="lf lf-${r.kind}"><span class="lf-y">${r.year}</span><span class="lf-dot" aria-hidden="true">${LIFE_SYMBOLS[r.kind]}</span>`
      + `<span class="lf-l">${label}<small>${esc([r.date, age !== null ? t('time.at', age) : ''].filter(Boolean).join(' · '))}</small></span></li>`;
  }).join('');
  return `<section class="rel rec-life" data-rj="life"><h3>${t('rec.life')}</h3><ol class="lf-list">${items}</ol>`
    + `<button class="link lf-all" type="button" data-act="time-open">${t('rec.lifeAll')}</button></section>`;
}

/** Button to another person, with their years and an optional note. */
function chip(id, extra, label) {
  const q = P(id);
  if (!q) return '';
  const sub = [label, extra].filter(Boolean).join(' · ');
  // A row: their portrait in a circle, the whole name, what links them; the years on the right
  const face = photoOf(q) || avatarOf(q.sex);
  return `<button class="chip" type="button" data-act="focus" data-id="${esc(id)}">`
    + `<img class="cav" src="${esc(face)}" alt="" loading="lazy">`
    + `<span class="cbody"><span class="cn">${esc(fullName(q))}</span>${sub ? `<span class="cx">${esc(sub)}</span>` : ''}</span>`
    + `<span class="cy">${esc(lifeYears(q))}</span></button>`;
}

/** "+ Add…" button, only if the user can edit the tree. */
function addButton(rel, of, label, withId) {
  if (!S.canWrite) return '';
  return `<button class="addline" type="button" data-act="add" data-rel="${rel}" data-of="${esc(of)}"${withId ? ` data-with="${esc(withId)}"` : ''}>+ ${esc(label)}</button>`;
}

function unionText(partner) {
  if (!partner.uid) return t('record.commonKids');
  const u = S.unions.get(partner.uid) || {};
  const d = longDate(u.date);
  const parts = [unionTypeLabel(u), unionCauseText(u), d, String(u.place || '').trim()].filter(Boolean);
  const end = unionEndText(u);
  return '× ' + (parts.join(', ') || t('record.union')) + (end ? ' · ' + t('ue.ended', end) : '');
}

/**
 * Date and place of a fact; a place in France gets a link to its departmental archives, where
 * the registers of births, marriages and deaths are often online.
 */
function fact(date, place) {
  const where = String(place || '').trim();
  const text = [longDate(date), where].filter(Boolean).join(', ');
  if (!text) return `<span class="muted">${t('record.notSet')}</span>`;
  const pl = parsePlace(where);
  const french = !pl.country && (pl.city || pl.dept);
  return esc(text) + (french ? ` <button class="link archives-link" type="button" data-act="archives-open" data-place="${esc(where)}" title="${esc(t('record.archivesHint'))}">${t('record.archives')}</button>` : '');
}

/**
 * Opens the website of the departmental archives of `place` (found in the service-public.fr
 * directory, only the department's number is sent), or the directory's search for them.
 * The tab is opened at once, while the click still allows it, then sent there.
 */
export async function openArchives(place) {
  const tab = window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  await loadCommunes();
  const dept = placeDepartment(place);
  if (!dept) {
    if (tab) tab.close();
    toast(t('record.archivesNone', place), true);
    return;
  }
  const found = await findArchives(dept).catch(() => null);
  const url = (found && found.site) || archivesSearchUrl(departmentName(dept));
  if (tab) tab.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

/** A day given in milliseconds since 1970, in the interface's language ("7 déc. 2026"). */
export const dayOf = (ms) => (Number.isFinite(ms) ? new Date(ms).toLocaleDateString(t('locale'), { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Menu of the task categories, `kind` chosen; the first choice says none. */
export const taskKindOptions = (kind = '') => `<option value="">${t('task.kindNone')}</option>`
  + TASK_KINDS.map((k) => `<option value="${k}"${k === kind ? ' selected' : ''}>${t('task.kind.' + k)}</option>`).join('');

/** Fields of a task being typed (text, category, place), their ids starting with `pre`. */
function taskFields(pre, task = {}) {
  return `<input id="${pre}-text" class="task-in" type="text" maxlength="${TASK_TEXT_MAX}" required value="${esc(task.text || '')}"`
    + ` placeholder="${esc(t('task.placeholder'))}" aria-label="${esc(t('task.text'))}">`
    + `<select id="${pre}-kind" aria-label="${esc(t('task.kind'))}">${taskKindOptions(task.kind)}</select>`
    + `<input id="${pre}-place" class="task-where" type="text" maxlength="${TASK_PLACE_MAX}" value="${esc(task.place || '')}"`
    + ` placeholder="${esc(t('task.placePh'))}" aria-label="${esc(t('task.place'))}">`;
}

/** What is said under a task: its category, where, when it was added or done. */
export function taskMeta(task) {
  const when = task.done
    ? (task.doneAt ? t('task.doneOn', dayOf(task.doneAt)) : t('task.isDone'))
    : (task.createdAt ? t('task.addedOn', dayOf(task.createdAt)) : '');
  return [task.kind ? t('task.kind.' + task.kind) : '', task.place || '', when].filter(Boolean).join(' · ');
}

/**
 * The research to do on the record of `id`: the open ones first, then those done; each ticks, changes
 * and deletes in place, and a line at the bottom adds one.
 */
export function tasksHTML(id) {
  const all = tasksOf(P(id));
  const list = [...all.filter((x) => !x.done), ...all.filter((x) => x.done)];
  const editing = S.taskEdit && S.taskEdit.person === id ? S.taskEdit.id : '';
  const data = (task) => `data-id="${esc(id)}" data-task="${esc(task.id)}"`;
  const items = list.map((task) => {
    if (S.canWrite && task.id === editing) {
      return `<li class="task editing"><form class="task-form" id="taskEditForm" ${data(task)}>${taskFields('task-e', task)}`
        + `<span class="task-btns"><button class="btn small primary" type="submit">${t('save')}</button>`
        + `<button class="btn small" type="button" data-act="task-edit">${t('cancel')}</button></span></form></li>`;
    }
    const meta = taskMeta(task);
    const tickLabel = esc(t(task.done ? 'task.reopen' : 'task.tick'));
    const tick = S.canWrite
      ? `<button class="task-tick" type="button" data-act="task-toggle" ${data(task)} aria-pressed="${task.done}" title="${tickLabel}" aria-label="${tickLabel}"></button>`
      : '<span class="task-tick" aria-hidden="true"></span>';
    return `<li class="task${task.done ? ' done' : ''}">${tick}<div class="task-body"><span class="task-text">${esc(task.text)}</span>`
      + `${meta ? `<small>${esc(meta)}</small>` : ''}</div>`
      + (S.canWrite ? `<span class="task-tools"><button class="link" type="button" data-act="task-edit" ${data(task)}>${t('task.edit')}</button>`
        + `<button class="link task-del" type="button" data-act="task-delete" ${data(task)} title="${esc(t('task.delete'))}" aria-label="${esc(t('task.delete'))}">×</button></span>` : '')
      + '</li>';
  }).join('');
  const add = S.canWrite ? `<form class="task-form task-add" id="taskForm" data-id="${esc(id)}">${taskFields('task')}`
    + `<button class="btn small" type="submit">${t('task.add')}</button></form>` : '';
  return (items ? `<ul class="tasks">${items}</ul>` : `<p class="unknown">${t('task.none')}</p>`) + add;
}

export function recordHTML(id) {
  const p = P(id);
  const sexWord = t(p.sex === 'F' || p.sex === 'M' ? 'sex.' + p.sex : 'sex.U');
  const partners = partnersOf(id);
  const kids = childrenOf(id);
  const siblings = siblingsOf(id);
  const age = ageInfo(p);
  const hasDeathInfo = String(p.deathDate || '').trim() || String(p.deathPlace || '').trim();
  const death = hasDeathInfo ? fact(p.deathDate, p.deathPlace) : p.deceased ? t('record.unknownDate') : '<span class="muted">—</span>';

  const parentLine = (rel, parentId, label) => {
    if (parentId && S.people.has(parentId)) return chip(parentId, '', label);
    if (S.canWrite) return addButton(rel, id, t(rel === 'father' ? 'addFather' : 'addMother'));
    return `<p class="unknown">${t(rel === 'father' ? 'fatherUnknown' : 'motherUnknown')}</p>`;
  };
  // Parents' other spouses: "Mother's spouse", "Father's spouse"
  const stepChips = [[p.fatherId, p.motherId, false], [p.motherId, p.fatherId, true]]
    .filter(([parentId]) => parentId && S.people.has(parentId))
    .flatMap(([parentId, otherId, ofMother]) => partnersOf(parentId)
      .filter((pt) => pt.id !== otherId && pt.id !== id)
      .map((pt) => chip(pt.id, '', t('stepOf', P(pt.id).sex === 'F', ofMother))))
    .join('');
  const severalPartners = partners.length > 1;
  const minor = isMinor(P(id)); // under 17: no child to add
  const young = isMinor(P(id), undefined, UNION_AGE); // under 15: no spouse to add
  const childChip = (k) => {
    const c = P(k);
    const other = c.fatherId === id ? c.motherId : c.fatherId;
    return chip(k, severalPartners && other && S.people.has(other) ? t('with', fullName(P(other))) : '');
  };

  const photo = photoOf(p);
  const avatar = photo ? '' : avatarOf(p.sex);
  const open = openTasks(p).length;
  // Summary at the top of the record, kept in view: a tap goes to that part
  const parts = [['facts', t('rj.facts')], ...(lifeOf(id).length > 1 ? [['life', t('rj.life')]] : []), ['family', t('rj.family')],
    ...(sourcesOfPerson(id).length ? [['sources', t('sources')]] : []),
    ...(p.notes ? [['notes', t('notes')]] : []),
    ...(tasksOf(p).length || S.canWrite ? [['tasks', t('task.title')]] : []),
    // The gallery last: the photos below what the records say
    ...(mediaOf(id).length || S.canWrite ? [['media', t('media')]] : [])];
  const jump = `<nav class="rec-jump" aria-label="${t('rj.label')}">`
    + parts.map(([to, label]) => `<button type="button" data-act="rec-jump" data-to="${to}">${esc(label)}`
      // The research still to do, counted discreetly
      + (to === 'tasks' && open ? ` <span class="n">${open}</span>` : '') + '</button>').join('') + '</nav>';

  // Events and situation below the header; birth, death and age are in it
  const rows = eventsOf(p).map((e) => `<div><dt>${esc(eventLabel(e))}</dt><dd>${fact(e.date, e.place)}${e.note ? `<small class="ev-note">${esc(e.note)}</small>` : ''}</dd></div>`)
    .concat(situationText(p, id) ? [`<div><dt>${t('situation')}</dt><dd>${esc(situationText(p, id))}</dd></div>`] : []);
  const years = lifeYears(p);
  const vital = (sym, label, text) => `<li><span class="rv-s" title="${esc(label)}" aria-label="${esc(label)}">${sym}</span><span>${text}</span></li>`;

  let html = `<article class="record">
    <header class="record-head rec-band" data-rj="facts">
      ${photo ? `<img class="photo zoomable" src="${esc(photo)}" alt="${esc(t('photoOf', fullName(p)))}" data-act="photo-zoom">` : ''}
      ${avatar ? `<img class="photo avatar" src="${esc(avatar)}" alt="">` : ''}
      <div class="rec-id">
        <p class="eyebrow"><i class="sx ${esc(p.sex || 'U')}"></i>${sexWord}${years ? ` <span class="rec-years">${esc(years)}</span>` : ''}${p.example ? ` <span class="tag">${t('example')}</span>` : ''}</p>
        <h2 class="name">${esc(given(p))} <span class="sur">${esc(surname(p) || maiden(p))}</span></h2>
        ${maiden(p) && surname(p) ? `<p class="maiden">${t('nee')} <span class="sur">${esc(maiden(p))}</span></p>` : ''}
        ${p.occupation ? `<p class="occ">${esc(occupationLabel(p))}</p>` : ''}
        <ul class="rec-vitals">${vital('°', t('birth'), fact(p.birthDate, p.birthPlace))}${hasDeathInfo || p.deceased ? vital('†', t('death'), death) : ''}</ul>
        ${age ? `<p class="rec-age${age.dead ? ' dead' : ''}">${esc(age.label)} · <b>${esc(age.text)}</b></p>` : ''}
      </div>
    </header>
    ${jump}
    ${toCheckHTML(id)}
    ${rows.length ? `<dl class="facts">${rows.join('')}</dl>` : ''}
    ${lifeHTML(id)}

    <section class="rel" data-rj="family">
      <h3>${t('parents')}</h3>
      <div class="chips">${parentLine('father', p.fatherId, t('father'))}${parentLine('mother', p.motherId, t('mother'))}${stepChips}</div>
    </section>

    <section class="rel">
      <h3>${t('unions')} <span class="n">${partners.length || ''}</span></h3>
      <div class="chips">
        ${partners.map((pt) => chip(pt.id, unionText(pt))).join('')}
        ${young ? '' : addButton('spouse', id, t('addSpouse'))}
        ${!partners.length && (!S.canWrite || young) ? `<p class="unknown">${t('noUnion')}</p>` : ''}
      </div>
    </section>

    <section class="rel">
      <h3>${t('children')} <span class="n">${kids.length || ''}</span></h3>
      <div class="chips">
        ${kids.map(childChip).join('')}
        ${minor ? '' : severalPartners
          ? partners.map((pt) => addButton('child', id, t('addChildWith', fullName(P(pt.id))), pt.id)).join('')
          : addButton('child', id, t('addChild'))}
        ${!kids.length && (!S.canWrite || minor) ? `<p class="unknown">${t('noChild')}</p>` : ''}
      </div>
    </section>

    ${siblings.length || S.canWrite ? `<section class="rel">
      <h3>${t('siblings')} <span class="n">${siblings.length || ''}</span></h3>
      <div class="chips">
        ${siblings.map((s) => chip(s.id, s.half)).join('')}
        ${addButton('sibling', id, t('addSibling'))}
      </div>
    </section>` : ''}

    ${sourcesOfPerson(id).length ? `<section class="rel" data-rj="sources"><h3>${t('sources')} <span class="n">${sourcesOfPerson(id).length}</span></h3>${actsHTML(id)}${sourcesHTML(id, { pics: false })}</section>` : ''}

    ${p.notes ? `<section class="rel" data-rj="notes"><h3>${t('notes')}</h3><p class="notes">${esc(p.notes)}</p></section>` : ''}

    ${tasksOf(p).length || S.canWrite ? `<section class="rel rec-tasks" data-rj="tasks"><h3>${t('task.title')} <span class="n">${open || ''}</span></h3>${tasksHTML(id)}</section>` : ''}

    ${mediaOf(id).length || S.canWrite ? `<section class="rel" data-rj="media"><h3>${t('media')} <span class="n">${mediaOf(id).length || ''}</span></h3>${mediaGrid(mediaOf(id), 'person:' + id, addMediaTile(id))}`
      + `${S.canWrite ? `<p class="hint">${t('med.galleryHint')}</p>` : ''}</section>` : ''}

    <div class="record-tools"><button class="link" type="button" data-act="family-book" data-id="${esc(id)}">${t('fb.open')}</button>`
    + `<button class="link" type="button" data-act="kin-open" data-id="${esc(id)}">${t('kin.ask')}</button></div>`;

  if (S.canWrite) {
    html += '<div class="actions">';
    html += S.confirmDel === id
      ? `<div class="confirm"><p>${esc(t('deleteAsk', fullName(p)))}</p>`
        + `<button class="btn danger" type="button" data-act="delete-yes">${t('delete')}</button>`
        + `<button class="btn" type="button" data-act="delete-no">${t('cancel')}</button></div>`
      : `<button class="btn primary" type="button" data-act="edit">${t('editRecord')}</button>`
        + `<button class="btn quiet" type="button" data-act="delete-ask">${t('delete')}</button>`;
    html += '</div>';
  }
  return html + '</article>';
}
