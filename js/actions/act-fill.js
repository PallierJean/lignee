/**
 * Accepting the proposals drawn from an act (ui/act-fill.js): each one fills a record through the
 * normal save path (services/person-save.js), so the checks of the form apply and Ctrl+Z undoes it.
 *
 * A record only gets what it lacks: a field already filled keeps its value, and what the act says
 * differently is added to its notes. The links follow the proposals already accepted: a child to its
 * father and mother, a spouse to the other (the marriage's date and place when the act is the
 * marriage). The person cites the document, for the fact it supports.
 */
import { S } from '../state.js';
import { rid, norm } from '../utils/helpers.js';
import { tidyDate } from '../utils/dates.js';
import { t } from '../i18n.js';
import { P, reindex, unionIdBetween } from '../model/people.js';
import { RECORD_FIELDS } from '../model/act-fill.js';
import { inBatch, beginAction, commitAction, opUpdate } from '../services/storage.js';
import { savePerson } from '../services/person-save.js';
import { blankDraft } from '../ui/form.js';
import { fillState } from '../ui/act-fill.js';
import { afterData } from '../ui/render.js';
import { toast, reportError } from '../ui/toast.js';
import { editState, draftUnion } from './edit.js';

/** Same value, however written ("12 mars 1762" and "12 Mars 1762", "Jehan" and "jehan"). */
const same = (a, b) => norm(tidyDate(a)).replace(/\s+/g, ' ') === norm(tidyDate(b)).replace(/\s+/g, ' ');

/**
 * A name of the act that the record already has: one of its first names ("Jean" for "Jean Pierre"),
 * or a woman's maiden name.
 */
function sameName(d, k, v) {
  if (k === 'given') return norm(d.given).split(/[\s-]+/).includes(norm(v).split(/[\s-]+/)[0]);
  return k === 'surname' && same(d.maidenName, v);
}

/** The form's state for proposal `x`: the record it goes to, or a new one. */
function stateFor(x) {
  if (x.match && S.people.has(x.match)) return editState(x.match);
  return { id: null, rel: null, of: null, draft: blankDraft(), unions: [], events: [], sources: [], media: [] };
}

/** The fields of the act on draft `d`: the empty ones filled, the others noted when they differ. */
function fillFields(d, x, notes) {
  for (const k of RECORD_FIELDS) {
    const v = x.facts.fields[k];
    if (!v) continue;
    const cur = String(d[k] || '').trim();
    if (k === 'sex') {
      if (!cur || cur === 'U') d.sex = v;
    } else if (!cur) d[k] = v;
    else if (!same(cur, v) && !sameName(d, k, v)) notes.push(t('fill.f.' + k) + ' : ' + v);
  }
  if (x.facts.deceased && !String(d.deathDate).trim()) d.deceased = true;
}

/** Parent `field` ('fatherId', 'motherId') of the draft: the one accepted, unless it has another. */
function fillParent(d, field, parentId, notes) {
  if (!parentId) return;
  if (!d[field]) d[field] = parentId;
  else if (d[field] !== parentId) notes.push(t(field === 'fatherId' ? 'fill.otherFather' : 'fill.otherMother', longNameOf(parentId)));
}

const longNameOf = (id) => {
  const p = P(id);
  return p ? [p.given, p.surname].filter(Boolean).join(' ') : '';
};

/** The union with `other` in the form's state, completed with the act's marriage, or added. */
function fillUnion(e, other, act) {
  if (!other || other === e.id) return;
  // Written as the form writes it: the couple's situation takes this date as it is
  const union = act && { date: tidyDate(act.date), place: act.place };
  const row = e.unions.find((u) => !u.removed && u.other === other);
  if (!row) {
    e.unions.push({ ...draftUnion(other), type: union ? 'married' : '', date: union ? union.date : '', place: union ? union.place : '' });
  } else if (union) {
    if (!row.type) row.type = 'married';
    if (!String(row.date).trim()) row.date = union.date;
    if (!String(row.place).trim()) row.place = union.place;
  }
}

/** Writes proposal `x` (inside a batch); `ids`: key → record of the proposals accepted. Returns the record's id. */
async function acceptOne(f, x, ids) {
  const e = stateFor(x);
  const d = e.draft;
  const notes = [];
  fillFields(d, x, notes);
  fillParent(d, 'fatherId', ids.get(x.father), notes);
  fillParent(d, 'motherId', ids.get(x.mother), notes);
  const spouse = ids.get(x.spouse);
  fillUnion(e, spouse, x.union);
  for (const ev of x.facts.events) {
    if (e.events.some((y) => !y.removed && y.type === ev.type && same(y.date, ev.date))) continue;
    e.events.push({ id: rid('e'), type: ev.type, date: ev.date, place: ev.place, note: '', removed: false });
  }
  // The document: on the union for a marriage both spouses accepted, otherwise on the person
  const src = S.sources.get(f.sid);
  const fact = x.fact === 'union' ? (spouse ? 'union' : '') : x.fact;
  if (src && fact !== 'union' && !e.sources.some((s) => !s.removed && s.source === f.sid && (s.fact || '') === fact)) {
    const text = (k) => (src[k] == null ? '' : String(src[k]));
    e.sources.push({
      ...src, id: rid('s'), source: f.sid, fact, role: x.citeRole, kind: src.kind || 'other',
      title: text('title'), place: text('place'), ref: text('ref'), note: text('note'), removed: false,
    });
  }
  if (notes.length) d.notes = (d.notes ? d.notes.trim() + '\n' : '') + t('fill.note', f.act.date) + ' ' + notes.join(' ; ');
  const id = await savePerson(e);
  reindex();

  // The children already accepted get this parent; the marriage document goes to the union
  for (const y of f.items) {
    const child = P(ids.get(y.key));
    if (!child) continue;
    if (y.father === x.key && !child.fatherId) await opUpdate('people', ids.get(y.key), { fatherId: id, updatedAt: Date.now() });
    if (y.mother === x.key && !child.motherId) await opUpdate('people', ids.get(y.key), { motherId: id, updatedAt: Date.now() });
  }
  reindex();
  const uid = fact === 'union' && unionIdBetween(id, spouse);
  const u = uid && S.unions.get(uid);
  if (u && !(u.citations || []).some((c) => c && c.source === f.sid)) {
    await opUpdate('unions', uid, { citations: [...(u.citations || []), { id: rid('c'), source: f.sid }] });
    // The spouse accepted first cited it on their record: the union's citation replaces it
    const other = P(spouse);
    const kept = (other.citations || []).filter((c) => !(c && c.source === f.sid && !c.fact));
    if (kept.length !== (other.citations || []).length) await opUpdate('people', spouse, { citations: kept });
  }
  return id;
}

/**
 * Accepts the proposals `keys` (all those still open if none is given): one undoable action,
 * saved whole or not at all.
 */
export async function acceptFill(keys) {
  const f = fillState();
  if (!f || f.busy || !S.canWrite || S.busy) return;
  if (S.edit) {
    toast(t('finishFirst'));
    return;
  }
  const todo = f.items.filter((x) => x.status === 'open' && (!keys || keys.includes(x.key)));
  if (!todo.length) return;
  const ids = new Map(f.items.filter((x) => x.status === 'done' && S.people.has(x.id)).map((x) => [x.key, x.id]));
  beginAction('hist.actFill');
  try {
    await inBatch(async () => {
      for (const x of todo) ids.set(x.key, await acceptOne(f, x, ids));
    });
    for (const x of todo) {
      x.status = 'done';
      x.id = ids.get(x.key);
    }
    toast(t('fill.saved', todo.length));
  } catch (err) {
    reportError(err);
  } finally {
    commitAction();
    afterData();
  }
}
