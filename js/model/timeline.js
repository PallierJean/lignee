/** Timeline of a person or their close family, with historical landmarks. */
import { S } from '../state.js';
import { yearOf, longDate, dateBounds } from '../utils/dates.js';
import { t, getLang } from '../i18n.js';
import { P, fullName, birthFullName, partnersOf, childrenOf, siblingsOf, eventsOf, eventLabel, isDead, unionTypeLabel, UNION_ENDS } from './people.js';
import { HISTORY } from './history-data.js';

/** People on the timeline: the person alone, or with parents, siblings, spouses and children. */
function peopleOf(id, family) {
  if (!family) return [id];
  const p = P(id);
  return [...new Set([id, p.fatherId, p.motherId, ...siblingsOf(id).map((x) => x.id), ...partnersOf(id).map((x) => x.id), ...childrenOf(id)])]
    .filter((x) => x && S.people.has(x));
}

/**
 * What happened to the person's close ones during their life, seen from them: the births of their
 * siblings, children and grandchildren, the deaths of their parents, grandparents, spouses,
 * siblings and children. Rows of kind 'family', `sub` 'birth' or 'death', `id` the relative.
 */
function closeOnes(id, now) {
  const p = P(id);
  const born = yearOf(p.birthDate);
  if (!born) return [];
  const end = isDead(p) ? yearOf(p.deathDate) || born + 100 : now.getFullYear();
  const parents = [p.fatherId, p.motherId].filter((x) => x && S.people.has(x));
  const grand = parents.flatMap((x) => [P(x).fatherId, P(x).motherId]).filter((x) => x && S.people.has(x));
  const children = childrenOf(id);
  const out = [];
  const add = (sub, rel, who) => {
    const q = P(who);
    const year = yearOf(sub === 'birth' ? q.birthDate : q.deathDate);
    if (!year || year < born || year > end) return;
    const female = q.sex === 'F';
    out.push({ year, kind: 'family', sub, label: t('time.ctx.' + sub, t(`time.rel.${rel}.${female ? 'f' : 'm'}`), fullName(q)), date: longDate(sub === 'birth' ? q.birthDate : q.deathDate), id: who });
  };
  for (const x of siblingsOf(id)) add('birth', 'sibling', x.id), add('death', 'sibling', x.id);
  for (const x of children) add('birth', 'child', x), add('death', 'child', x);
  for (const x of children.flatMap(childrenOf)) add('birth', 'grandchild', x);
  for (const x of parents) add('death', 'parent', x);
  for (const x of grand) add('death', 'grandparent', x);
  for (const { id: x } of partnersOf(id)) add('death', 'spouse', x);
  return out;
}

/** Rows { year, kind: 'birth'|'union'|'event'|'death'|'history', label, date, id? }, by year. */
export function timelineOf(id, family, now = new Date()) {
  const ids = peopleOf(id, family);
  const rows = [];
  const add = (kind, date, label, who) => {
    const year = yearOf(date);
    if (year) rows.push({ year, kind, label, date: longDate(date), id: who });
  };
  const seenUnions = new Set();
  for (const x of ids) {
    const p = P(x);
    const named = (label) => (family ? `${label} · ${fullName(p)}` : label);
    // At birth, a woman bears her maiden name, not her married one
    add('birth', p.birthDate, family ? `${t('birth')} · ${birthFullName(p)}` : t('birth'), x);
    for (const e of eventsOf(p)) add('event', e.date, named([eventLabel(e), e.note].filter(Boolean).join(' : ')), x);
    add('death', p.deathDate, named(t('death')), x);
    for (const { id: other, uid } of partnersOf(x)) {
      if (!uid || seenUnions.has(uid)) continue;
      seenUnions.add(uid);
      const u = S.unions.get(uid);
      add('union', u.date, `${unionTypeLabel(u) || t('union')} · ${fullName(p)} × ${fullName(P(other))}`, x);
      if (UNION_ENDS.includes(u.end)) add('event', u.endDate, `${t('ue.' + u.end)} · ${fullName(p)} × ${fullName(P(other))}`, x);
    }
  }
  if (!rows.length) return [];
  const main = P(id);
  if (!family) rows.push(...closeOnes(id, now));
  const first = Math.min(...rows.map((r) => r.year));
  const last = family || isDead(main) ? Math.max(...rows.map((r) => r.year)) : now.getFullYear();
  for (const [year, fr, en] of HISTORY) {
    if (year >= first && year <= last) rows.push({ year, kind: 'history', label: getLang() === 'fr' ? fr : en, date: '' });
  }
  return rows.sort((a, b) => a.year - b.year || (a.kind === 'history') - (b.kind === 'history'));
}

/** In the same year: the birth first, the death last, the rest by date. */
const LIFE_ORDER = { birth: 0, union: 1, child: 1, event: 1, death: 2 };

/**
 * The person's own life, for the strip of their record: their birth, unions (and how they ended),
 * events, their children's births and their death. Rows { year, kind: 'birth'|'union'|'child'|
 * 'event'|'death', label, date, id? } in date order; `id` is the other person of a union or the child.
 */
export function lifeOf(id) {
  const p = P(id);
  if (!p) return [];
  const rows = [];
  const add = (kind, date, label, who) => {
    const year = yearOf(date);
    const b = dateBounds(date);
    if (year) rows.push({ year, at: b && Number.isFinite(b.lo) ? b.lo : year * 10000, kind, label, date: longDate(date), ...(who ? { id: who } : {}) });
  };
  add('birth', p.birthDate, t('birth'));
  for (const { id: other, uid } of partnersOf(id)) {
    const u = uid && S.unions.get(uid);
    if (!u) continue;
    const q = P(other);
    add('union', u.date, `${unionTypeLabel(u) || t('union')} · ${fullName(q)}`, other);
    if (UNION_ENDS.includes(u.end)) add('event', u.endDate, `${t('ue.' + u.end)} · ${fullName(q)}`, other);
  }
  for (const c of childrenOf(id)) {
    const q = P(c);
    add('child', q.birthDate, t('time.ctx.birth', t(`time.rel.child.${q.sex === 'F' ? 'f' : 'm'}`), fullName(q)), c);
  }
  for (const e of eventsOf(p)) add('event', e.date, [eventLabel(e), e.note].filter(Boolean).join(' : '));
  add('death', p.deathDate, t('death'));
  return rows.sort((a, b) => a.year - b.year || LIFE_ORDER[a.kind] - LIFE_ORDER[b.kind] || a.at - b.at)
    .map(({ at, ...r }) => r);
}
