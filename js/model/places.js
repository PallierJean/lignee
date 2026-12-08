/** Places in the tree and moves from one generation to the next. */
import { S } from '../state.js';
import { P, eventsOf } from './people.js';
import { yearOf } from '../utils/dates.js';
import { departmentCode } from './departments.js';
import { countryName, isFrance } from './countries.js';

const clean = (x) => String(x || '').trim();

/**
 * Place entered in four parts, stored in a single text "Locality, City (Department), Country":
 * "Roussely, Orgnac-sur-Vézère (19)", "Bruxelles, Belgique". The country is only written outside
 * France: a place with no country is in France. GEDCOM, the map and search read this text as is.
 */
export function parsePlace(s) {
  let rest = clean(s).replace(/\s+/g, ' ');
  let country = '';
  const last = /^(.*),\s*([^,()]+)$/.exec(rest);
  if (last && countryName(last[2])) {
    rest = last[1].trim();
    country = isFrance(last[2]) ? '' : last[2].trim();
  } else if (!rest.includes(',') && !rest.includes('(') && countryName(rest) && !isFrance(rest)) {
    return { hamlet: '', city: '', dept: '', country: rest }; // the country alone: "Belgique"
  }
  let dept = '';
  const m = /^(.*?)\s*\(([^()]*)\)$/.exec(rest);
  if (m) {
    rest = m[1];
    dept = m[2].trim();
  }
  const parts = rest.split(',').map((x) => x.trim()).filter(Boolean);
  return { hamlet: parts.slice(0, -1).join(', '), city: parts.at(-1) || '', dept, country };
}

/**
 * A place as said aloud, in its parts: "Confolens, 16", "Confolens (Charente)", "Confolens en Charente",
 * "Confolens dans la Haute-Vienne", "la Borie, Hautefort", "Bruxelles en Belgique". `dept` is the
 * department's number when one was said ('' otherwise).
 */
export function parseSpokenPlace(s) {
  let rest = clean(s).replace(/\s+/g, ' ').replace(/[.;]+$/, '');
  let dept = '';
  let country = '';
  // From the end, what isn't the city: a department, or a country
  for (let i = 0; i < 2; i++) {
    const m = /^(.+?)\s*(?:,\s*|\s+(?:en|dans(?: la| le| les| l['’])?|in)\s+|\s*\(\s*|\s+(?=\d{1,3}\)?$|2[AB]\)?$))\s*(?:la |le |les |l['’])?([^,()]+?)\s*\)?$/i.exec(rest);
    if (!m) break;
    const code = !dept && departmentCode(m[2]);
    if (code) {
      dept = code;
      rest = m[1];
    } else if (!country && countryName(m[2])) {
      country = isFrance(m[2]) ? '' : countryName(m[2]);
      rest = m[1];
    } else break;
  }
  const parts = rest.split(',').map((x) => x.trim()).filter(Boolean);
  return { hamlet: parts.slice(0, -1).join(', '), city: parts.at(-1) || '', dept, country };
}

/** A place's text from its parts; an empty part is omitted, and so is France. */
export function formatPlace({ hamlet = '', city = '', dept = '', country = '' }) {
  const head = [clean(hamlet), clean(city)].filter(Boolean).join(', ');
  const place = [head, clean(dept) ? `(${clean(dept)})` : ''].filter(Boolean).join(' ');
  if (isFrance(country)) return place;
  return place ? place + ', ' + clean(country) : clean(country);
}

/** Fields that hold a place, to rename it everywhere: [{ collection, id, patch }]. */
export function renamePatches(from, to) {
  const out = [];
  const same = (x) => clean(x) === from;
  for (const [id, p] of S.people) {
    const patch = {};
    if (same(p.birthPlace)) patch.birthPlace = to;
    if (same(p.deathPlace)) patch.deathPlace = to;
    if (eventsOf(p).some((e) => same(e.place))) patch.events = eventsOf(p).map((e) => (same(e.place) ? { ...e, place: to } : e));
    if (Object.keys(patch).length) out.push({ collection: 'people', id, patch });
  }
  for (const [id, u] of S.unions) if (same(u.place)) out.push({ collection: 'unions', id, patch: { place: to } });
  return out;
}

/** Places cited: [{ name, n, ids }], most cited first. */
export function placeUses() {
  const uses = new Map();
  const add = (place, id) => {
    const name = clean(place);
    if (!name) return;
    if (!uses.has(name)) uses.set(name, { name, n: 0, ids: new Set() });
    uses.get(name).n++;
    uses.get(name).ids.add(id);
  };
  for (const [id, p] of S.people) {
    add(p.birthPlace, id);
    add(p.deathPlace, id);
    for (const e of eventsOf(p)) add(e.place, id);
  }
  for (const u of S.unions.values()) add(u.place, u.a);
  return [...uses.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/**
 * Rank of a place: in France by department, 01 … 19, 2A, 2B, 21 … 95, 971 …; an unknown
 * or missing department comes after; abroad at the end, by country.
 */
function departmentRank(pl) {
  if (pl.country) return [2, pl.country];
  const code = departmentCode(pl.dept);
  if (!code) return [1, clean(pl.dept)];
  return [0, code === '2A' ? '020A' : code === '2B' ? '020B' : code.padStart(3, '0')];
}

/** Places cited, sorted by department (then abroad, by country), then by city, then by locality (none first). */
export function placesByDepartment() {
  const cmp = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' });
  const keyed = placeUses().map((u) => ({ u, pl: parsePlace(u.name) })).map((x) => ({ ...x, rank: departmentRank(x.pl) }));
  keyed.sort((a, b) => a.rank[0] - b.rank[0] || cmp(a.rank[1], b.rank[1])
    || cmp(a.pl.city, b.pl.city) || cmp(a.pl.hamlet, b.pl.hamlet) || cmp(a.u.name, b.u.name));
  return keyed.map((x) => x.u);
}

/**
 * The places view's groups: places by department (abroad by country, no department together), each
 * department's communes with their places. `i` is the place's index in placesByDepartment(), the
 * number of its fields. Counts: `n` mentions, `people` distinct people.
 * [{ key, code, country, n, people, communes: [{ name, city, n, people, places: [{ name, n, i }] }] }]
 */
export function placeGroups() {
  const groups = new Map();
  placesByDepartment().forEach((u, i) => {
    const pl = parsePlace(u.name);
    const [rank, value] = departmentRank(pl);
    const key = rank === 1 ? '?' : value;
    const g = groups.get(key) || groups.set(key, {
      key, code: rank === 0 ? departmentCode(pl.dept) : '', country: rank === 2 ? pl.country : '', n: 0, ids: new Set(), cities: new Map(),
    }).get(key);
    const name = cityOf(u.name);
    const c = g.cities.get(name) || g.cities.set(name, { name, city: pl.city || pl.country || u.name, n: 0, ids: new Set(), places: [] }).get(name);
    for (const x of [g, c]) {
      x.n += u.n;
      for (const id of u.ids) x.ids.add(id);
    }
    c.places.push({ name: u.name, n: u.n, i });
  });
  const cmp = (a, b) => a.city.localeCompare(b.city, 'fr', { sensitivity: 'base' }) || a.name.localeCompare(b.name);
  return [...groups.values()].map(({ ids, cities, ...g }) => ({
    ...g,
    people: ids.size,
    communes: [...cities.values()].sort(cmp).map(({ ids: who, ...c }) => ({ ...c, people: who.size })),
  }));
}

/**
 * A place's commune, without its locality: "Bourg, Masseret (19)" -> "Masseret (19)". The map only
 * places communes: a locality is rarely known to the geocoding service.
 */
export function cityOf(place) {
  const pl = parsePlace(place);
  return pl.city || pl.country ? formatPlace({ ...pl, hamlet: '' }) : clean(place);
}

/** Communes cited, localities merged: [{ name, n, ids }], most cited first. */
export function cityUses() {
  const cities = new Map();
  for (const u of placeUses()) {
    const name = cityOf(u.name);
    const c = cities.get(name) || cities.set(name, { name, n: 0, ids: new Set() }).get(name);
    c.n += u.n;
    for (const id of u.ids) c.ids.add(id);
  }
  return [...cities.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/**
 * Migrations: birth commune of a parent -> that of their child: [{ from, to, n, years }], `years` the
 * children's years of birth known. With `until`, only the children born that year or before.
 */
export function migrations(until = Infinity) {
  const moves = new Map();
  for (const p of S.people.values()) {
    const to = p.birthPlace && cityOf(p.birthPlace);
    if (!to) continue;
    const year = yearOf(p.birthDate);
    if (until !== Infinity && !(year && year <= until)) continue;
    for (const parent of new Set([p.fatherId, p.motherId])) {
      const from = P(parent) && P(parent).birthPlace && cityOf(P(parent).birthPlace);
      if (!from || from === to) continue;
      const key = from + '→' + to;
      if (!moves.has(key)) moves.set(key, { from, to, n: 0, years: [] });
      const m = moves.get(key);
      m.n++;
      if (year) m.years.push(year);
    }
  }
  return [...moves.values()];
}

/** Births with a known year and commune, for the map's timeline: [{ id, name, year }]. */
export function datedBirths() {
  const out = [];
  for (const [id, p] of S.people) {
    const year = yearOf(p.birthDate);
    const name = p.birthPlace && cityOf(p.birthPlace);
    if (year && name) out.push({ id, name, year });
  }
  return out;
}

/**
 * Each person's move, for the map: from their birth commune to their death commune (`kind` 'life'),
 * or from a parent's birth commune to their own ('origin'). `year` is the person's year of birth
 * (null when unknown), `end` their year of death. [{ id, from, to, year, end }]
 */
export function personMoves(kind = 'life') {
  const birthCity = (p) => (p && p.birthPlace ? cityOf(p.birthPlace) : '');
  const out = [];
  for (const [id, p] of S.people) {
    const birth = birthCity(p);
    if (!birth) continue;
    const froms = kind === 'life' ? [] : [...new Set([p.fatherId, p.motherId])].map((x) => birthCity(P(x)));
    const tos = kind === 'life' ? [p.deathPlace ? cityOf(p.deathPlace) : ''] : [];
    const move = { id, year: yearOf(p.birthDate) || null, end: yearOf(p.deathDate) || null };
    for (const to of tos) if (to && to !== birth) out.push({ ...move, from: birth, to });
    for (const from of froms) if (from && from !== birth) out.push({ ...move, from, to: birth });
  }
  return out;
}

const SERIES = 3; // periods on the map at most: three hues stay apart, colour-blind readers included

/**
 * Periods of birth that colour the moves: up to three spans of whole decades covering the dated
 * moves, an empty one left out. [{ from, to }], oldest first; [] without a dated move.
 */
export function movePeriods(moves) {
  const years = moves.map((m) => m.year).filter(Boolean);
  if (!years.length) return [];
  const a = Math.floor(Math.min(...years) / 10) * 10;
  const b = Math.ceil((Math.max(...years) + 1) / 10) * 10;
  const n = Math.min(SERIES, Math.max(1, Math.floor((b - a) / 30)));
  const step = Math.ceil((b - a) / n / 10) * 10;
  const periods = [];
  for (let k = 0; k < n; k++) periods.push({ from: a + k * step, to: a + (k + 1) * step - 1 });
  return periods.filter((x) => years.some((y) => y >= x.from && y <= x.to));
}

/** Index of year `year`'s period in `periods`; -1 for an unknown year. */
export const periodOf = (periods, year) => (year ? periods.findIndex((x) => year >= x.from && year <= x.to) : -1);

/**
 * Moves of the people born between `from` and `to` (null: no bound). An undated move is only kept
 * without any bound: it has no place on the timeline.
 */
export function movesBetween(moves, from = null, to = null) {
  if (from === null && to === null) return moves;
  return moves.filter((m) => m.year && (from === null || m.year >= from) && (to === null || m.year <= to));
}

/* ---------- Birth records ---------- */

// "Acte n°16", "n° 12", "No. 7", "numéro 3": the number after the word
const NUMBER_IN_TEXT = /(?:\bn\s*[°º.]|\bno\b\.?|\bnum[ée]ro\b)\s*(\d+)/i;
// A reference that is a number alone: "16", "n°16", "acte 16"
const NUMBER_ALONE = /^\s*(?:acte\s*)?(?:n\s*[°º.]?\s*)?(\d+)\s*$/i;

/**
 * The number of a record: in its title ("Acte n°16"), or its reference when it is a number or names
 * one ("16", "registre 1902, n°16"). `refIsNumber`: the reference says nothing more. null without one.
 */
export function actNumber(src) {
  const ref = String(src.ref || '');
  const alone = NUMBER_ALONE.exec(ref);
  const m = NUMBER_IN_TEXT.exec(String(src.title || '')) || alone || NUMBER_IN_TEXT.exec(ref);
  return m ? { n: m[1], refIsNumber: !!alone } : null;
}

/**
 * The town of a birth with its department's number: "Castelnau-d'Aude (11)", without the hamlet;
 * the country follows outside France. '' for no place.
 */
export function birthTown(place) {
  const { city, dept, country } = parsePlace(place);
  if (!city) return country;
  return formatPlace({ city, dept: departmentCode(dept) || dept, country });
}
