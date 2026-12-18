/**
 * Birth and marriage certificates to request from town halls, as the death certificates of
 * model/insee.js: each one an `act` for deathActsByCommune() ({ type, first, last, date, dateText,
 * place, record: true }), its record or union as `id`, the people it names as `people`.
 * Certificates under 75 years old are only delivered to the people named and their close
 * family: they aren't listed.
 */
import { S } from '../state.js';
import { P, sourcesOf, isOwnRecord, isDead, hasDeathDocument, passesFilter } from './people.js';
import { dateParts } from '../utils/dates.js';
import { parsePlace } from './places.js';
import { isFrance } from './countries.js';

/** Years after which a birth or marriage certificate can be delivered to anyone. */
export const FREE_AFTER = 75;

const sortable = (d) => String(d.y) + String(d.m || 0).padStart(2, '0') + String(d.d || 0).padStart(2, '0');

/** Name at birth: the maiden name of a woman, else the surname. */
const birthName = (p) => (p.sex === 'F' && String(p.maidenName || '').trim()) || String(p.surname || '').trim();
const firstNames = (p) => String(p.given || '').trim().split(/\s+/).filter(Boolean);

/**
 * Date and place of a certificate to request, or null: exact enough, in France, old enough to be
 * delivered to anyone, or else (`family`) to the user, as a direct descendant: then `recent` is set.
 */
function when(dateText, placeText, deptOf, now, family = false) {
  const d = dateParts(dateText);
  if (!d || d.q) return null;
  // Over FREE_AFTER years to the day; a month or a day unknown counts as the latest one
  const limit = (now.getFullYear() - FREE_AFTER) * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  const recent = d.y * 10000 + (d.m || 12) * 100 + (d.d || 31) > limit;
  if (recent && !family) return null;
  const place = parsePlace(placeText);
  if (!place.city || !isFrance(place.country)) return null;
  return { date: sortable(d), dateText: String(dateText).trim(), place: { city: place.city, dept: place.dept || deptOf(place.city) || '', country: '' }, ...(recent ? { recent: true } : {}) };
}

/**
 * Person `me` and their direct ancestors: whose recent birth and marriage certificates (under
 * FREE_AFTER years) the user may ask for, as themselves or a descendant. Empty without `me`.
 */
export function directLine(me) {
  const line = new Set();
  const stack = P(me) ? [me] : [];
  while (stack.length) {
    const id = stack.pop();
    if (line.has(id) || !P(id)) continue;
    line.add(id);
    stack.push(...[P(id).fatherId, P(id).motherId].filter(Boolean));
  }
  return line;
}

/** The picture of `p`'s own birth or baptism certificate among their sources (isOwnRecord), or null. */
export const birthDocument = (p) => sourcesOf(p).find((src) => isOwnRecord(p, src, 'birth', ['birth', 'baptism'])) || null;
export const hasBirthDocument = (p) => Boolean(birthDocument(p));

/** Certificates of another event: cited for a union (a marriage noted in a birth's margin), they aren't its certificate. */
const OTHER_EVENTS = ['birth', 'baptism', 'death', 'burial'];

/** The picture of the marriage certificate of union `uid` among its sources or its spouses', or null. */
export function marriageDocument(uid) {
  const u = S.unions.get(uid);
  if (!u) return null;
  const docs = [...sourcesOf(u), ...[u.a, u.b].flatMap((id) => sourcesOf(P(id)).filter((src) => src.fact === 'union:' + uid))];
  return docs.find((src) => src.photo && !OTHER_EVENTS.includes(src.kind)) || null;
}
export const hasMarriageDocument = (uid) => Boolean(marriageDocument(uid));

/** Unions that make a marriage certificate: a marriage (or without a type), not a civil union or a cohabitation. */
const isMarriage = (u) => !u.type || u.type === 'married' || u.type === 'remarried';

/**
 * Which certificates of record `id` are in hand: { birth, marriage, death }, each true or false, or
 * null when there is none to have (never married, still alive).
 */
export function personActs(id) {
  const p = P(id);
  if (!p) return { birth: false, marriage: null, death: null };
  const unions = [...S.unions].filter(([, u]) => u && (u.a === id || u.b === id) && isMarriage(u)).map(([uid]) => uid);
  return {
    birth: hasBirthDocument(p),
    marriage: unions.length ? unions.some(hasMarriageDocument) : null,
    death: isDead(p) ? hasDeathDocument(p) : null,
  };
}

/** The tree's filters with the acts on: the signs only, or one certificate in hand, or one missing. */
export const ACT_FILTERS = ['acts', 'acts-birth', 'acts-marriage', 'acts-death', 'acts-missing'];

/**
 * Whether record `id` stays sharp under tree filter `filter`: the certificates (ACT_FILTERS) are
 * checked here, the others by passesFilter.
 */
export function passesTreeFilter(id, filter) {
  if (!filter || filter === 'acts') return true;
  if (!filter.startsWith('acts-')) return passesFilter(P(id), filter);
  const acts = personActs(id);
  if (filter === 'acts-missing') return Object.values(acts).some((x) => x === false);
  return acts[filter.slice(5)] === true;
}

/** Birth certificate of `p` to request, or null; `family`: the user may ask for it even if recent. */
export function recordBirthAct(p, deptOf = () => '', now = new Date(), family = false) {
  const at = p && when(p.birthDate, p.birthPlace, deptOf, now, family);
  if (!at) return null;
  const surname = String(p.surname || '').trim();
  return { type: 'birth', first: firstNames(p), last: birthName(p), married: birthName(p) !== surname ? surname : '', sex: p.sex || '', ...at, certificate: '', record: true };
}

/**
 * Marriage certificate of union `u` to request, or null: both spouses in the tree, a marriage (not a
 * civil union); `family`: the user may ask for it even if recent.
 */
export function recordMarriageAct(u, deptOf = () => '', now = new Date(), family = false) {
  if (!u || !P(u.a) || !P(u.b) || (u.type && u.type !== 'married' && u.type !== 'remarried')) return null;
  const at = when(u.date, u.place, deptOf, now, family);
  if (!at) return null;
  const [a, b] = [P(u.a), P(u.b)];
  return {
    type: 'marriage', first: firstNames(a), last: birthName(a), married: '', sex: a.sex || '',
    spouseFirst: firstNames(b), spouseLast: birthName(b), ...at, certificate: '', record: true,
  };
}

/**
 * Birth certificates to request: [{ id, act, people }], those already in hand left out; `line`: the
 * user and their ancestors (directLine), whose recent ones count too.
 */
export function birthActRows(deptOf, now, line = new Set()) {
  const rows = [];
  for (const [id, p] of S.people) {
    const act = !hasBirthDocument(p) && recordBirthAct(p, deptOf, now, line.has(id));
    if (act) rows.push({ id, act, people: [id] });
  }
  return rows;
}

/**
 * Marriage certificates to request: [{ id: union, act, people: [spouses] }], those already in hand
 * left out. A recent one (under FREE_AFTER years) too: the user's right when a spouse is in `line`
 * (directLine), else asked for as genealogy (`wider`), which the town hall may refuse.
 */
export function marriageActRows(deptOf, now, line = new Set()) {
  const rows = [];
  for (const [uid, u] of S.unions) {
    let act = !hasMarriageDocument(uid) && recordMarriageAct(u, deptOf, now, true);
    if (act && act.recent && !line.has(u.a) && !line.has(u.b)) act = { ...act, wider: true };
    if (act) rows.push({ id: uid, act, people: [u.a, u.b] });
  }
  return rows;
}
