/**
 * Family site: the tree reduced to what a read-only copy for the family shows (services/family-site.js
 * writes it into a single HTML file, js/site/viewer.js displays it).
 *
 * Privacy rules (docs/security.md):
 * - A person is presumed living unless they are known to be dead (date, place or "deceased" box, a
 *   burial or a cremation) or were born LIVING_YEARS years ago or more. With no birth date, the
 *   birth year is estimated from a baptism, else from the first union or the eldest child
 *   (PARENT_AGE years before). With nothing to go on, the person is presumed living.
 * - Unless `living` is chosen, a living person keeps only their links (parents, unions, children):
 *   no name, sex, date, place, occupation, note, source or photo; their unions lose date and place.
 * - Identifiers are replaced by new ones ("p1", "p2"…); nothing technical goes in (creation
 *   dates, GitHub repository, photo file names, example flag).
 * - Notes, sources and photos only go in when their option is chosen; sources give their title and
 *   kind, never their image, reference, note or text read.
 */
import { S } from '../state.js';
import { yearOf, longDate } from '../utils/dates.js';
import { t, getLang } from '../i18n.js';
import {
  P, given, surname, maiden, isDead, lifeYears, ageInfo, eventsOf, eventLabel, factLabel, childrenOf, partnersOf,
  unionTypeLabel, unionEndText, unionCauseText, defaultFocus, mediaLabel, SOURCE_KINDS,
} from './people.js';
import { sourcesOfPerson, inLifeOrder } from './sources.js';
import { occupationLabel } from './occupations.js';
import { tagsOf } from './media.js';

/** A person born this many years ago or more is no longer presumed living. */
export const LIVING_YEARS = 100;

/** Age assumed at a first union or a first child, to estimate a missing birth year. */
export const PARENT_AGE = 15;

/** Version of the data the viewer reads (js/site/viewer.js checks it). */
export const SITE_FORMAT = 1;

/** Default options: what goes in a family site unless the user chooses otherwise. */
export const SITE_DEFAULTS = Object.freeze({ photos: true, notes: true, sources: true, living: false });

/** Texts of the viewer, in the export language: keys "site.<name>" of i18n/fr.js and i18n/en.js. */
export const SITE_TEXTS = [
  'home', 'search', 'searchFor', 'searchHint', 'noResult', 'surnames', 'surnamesHint', 'start', 'living', 'livingNote',
  'noName', 'nee', 'born', 'died', 'age', 'occupation', 'parents', 'father', 'mother', 'unions', 'with', 'otherChildren',
  'siblings', 'events', 'notes', 'sources', 'photos', 'ancestors', 'descendants', 'noAncestor', 'noDescendant', 'genUp',
  'genDown', 'gen', 'unknownParent', 'exported', 'readOnly', 'notFound', 'privacy',
];

/** The person's years of a dated event of type `types`, earliest first. */
const eventYears = (p, types) => eventsOf(p).filter((e) => types.includes(e.type)).map((e) => yearOf(e.date)).filter(Boolean);

/** True if the person is known to be dead: isDead(), or a burial or a cremation. */
export const knownDead = (p) => !!p && (isDead(p) || eventsOf(p).some((e) => ['burial', 'cremation'].includes(e.type)));

/**
 * Birth year of person `id`, or estimated: a baptism, else the first union or the eldest child,
 * PARENT_AGE years before. 0 if nothing tells.
 */
export function estimatedBirthYear(id) {
  const p = P(id);
  if (!p) return 0;
  const own = yearOf(p.birthDate) || eventYears(p, ['baptism'])[0];
  if (own) return own;
  const later = [
    ...partnersOf(id).map((x) => x.uid && S.unions.get(x.uid)).filter(Boolean).map((u) => yearOf(u.date)),
    ...childrenOf(id).map((k) => P(k) && (yearOf(P(k).birthDate) || eventYears(P(k), ['baptism'])[0])),
  ].filter(Boolean);
  return later.length ? Math.min(...later) - PARENT_AGE : 0;
}

/** True if person `id` is presumed living on `now` (rule at the top of this file). */
export function presumedLiving(id, now = new Date()) {
  const p = P(id);
  if (!p || knownDead(p)) return false;
  const year = estimatedBirthYear(id);
  return !year || now.getFullYear() - year < LIVING_YEARS;
}

/** Ids of the people whose details the site hides: the presumed living, unless `living` is chosen. */
export function hiddenPeople(options = SITE_DEFAULTS, now = new Date()) {
  if (options.living) return new Set();
  return new Set([...S.people.keys()].filter((id) => presumedLiving(id, now)));
}

/** "{date}, {place}" fact of a record: { d, p } without the empty ones, or null. */
function fact(date, place) {
  const out = {};
  if (String(date || '').trim()) out.d = longDate(String(date).trim());
  if (String(place || '').trim()) out.p = String(place).trim();
  return Object.keys(out).length ? out : null;
}

/** Fields of a person shown in full. `photo` keeps the saved value: the service makes it portable. */
function shownPerson(id, p, newId, options) {
  const out = { id: newId(id) };
  const g = given(p);
  if (g) out.g = g;
  if (surname(p)) out.s = surname(p);
  if (maiden(p)) out.m = maiden(p);
  if (p.sex === 'M' || p.sex === 'F') out.x = p.sex;
  const life = lifeYears(p);
  if (life) out.y = life;
  const birth = fact(p.birthDate, p.birthPlace);
  if (birth) out.b = birth;
  const death = fact(p.deathDate, p.deathPlace);
  if (death) out.d = death;
  if (knownDead(p)) out.dead = 1;
  const age = out.dead && ageInfo(p);
  if (age) out.age = age.text;
  const occ = occupationLabel(p);
  if (occ) out.o = occ;
  const events = eventsOf(p).map((e) => {
    const ev = { l: eventLabel(e), ...(fact(e.date, e.place) || {}) };
    if (options.notes && String(e.note || '').trim()) ev.n = String(e.note).trim();
    return ev;
  });
  if (events.length) out.ev = events;
  if (options.notes && String(p.notes || '').trim()) out.n = String(p.notes).trim();
  if (options.sources) {
    const docs = inLifeOrder(sourcesOfPerson(id)).map((src) => {
      const kind = SOURCE_KINDS.includes(src.kind) ? t('src.' + src.kind) : '';
      const title = String(src.title || '').trim() || kind;
      return title ? { t: title, ...(kind && kind !== title ? { k: kind } : {}), ...(factLabel(id, src.fact) ? { f: factLabel(id, src.fact) } : {}) } : null;
    }).filter(Boolean);
    if (docs.length) out.src = docs;
  }
  if (options.photos && p.photo) out.ph = p.photo;
  return out;
}

/** Union fields; only the link when either spouse is hidden. */
function shownUnion(u, a, b, hidden, newId) {
  const out = { a: newId(a), b: newId(b) };
  if (!u || hidden.has(a) || hidden.has(b)) return out;
  const type = unionTypeLabel(u);
  if (type) out.t = type;
  const when = fact(u.date, u.place);
  if (when) Object.assign(out, when);
  const end = [unionCauseText(u), unionEndText(u)].filter(Boolean).join(' · ');
  if (end) out.e = end;
  return out;
}

/** Person the site opens on: the centred person, or their nearest shown ancestor, or the first shown. */
function rootOf(hidden) {
  const start = S.focus && P(S.focus) ? S.focus : defaultFocus();
  const seen = new Set();
  for (let row = start ? [start] : []; row.length;) {
    const found = row.find((id) => !hidden.has(id));
    if (found) return found;
    row.forEach((id) => seen.add(id));
    row = row.flatMap((id) => [P(id).fatherId, P(id).motherId]).filter((k) => P(k) && !seen.has(k));
  }
  return [...S.people.keys()].find((id) => !hidden.has(id)) || start || '';
}

/** Gallery images a site may show: each with someone shown identified on it, and no one hidden. */
function shownMedia(hidden) {
  return [...S.media].filter(([, m]) => {
    const ids = tagsOf(m).map((x) => x.id).filter((id) => S.people.has(id));
    return m && m.photo && ids.length && ids.every((id) => !hidden.has(id));
  });
}

/** Different surnames among the shown people, and the years their births and deaths span. */
function counts(hidden) {
  const shown = [...S.people].filter(([id]) => !hidden.has(id)).map(([, p]) => p);
  const names = new Set(shown.flatMap((p) => [surname(p), maiden(p)]).filter(Boolean));
  const years = shown.flatMap((p) => [yearOf(p.birthDate), yearOf(p.deathDate)]).filter(Boolean);
  return { names: names.size, from: years.length ? Math.min(...years) : 0, to: years.length ? Math.max(...years) : 0 };
}

/**
 * The open tree reduced for a family site, with `options` ({ photos, notes, sources, living }):
 * { v, lang, title, date, texts, intro, root, people, unions, media }. A hidden person is { id, h: 1,
 * f?, mo? }. Photos (`ph`, media `src`) are the saved values: data URLs or photo files.
 */
export function buildSiteData(options = SITE_DEFAULTS, now = new Date()) {
  const opts = { ...SITE_DEFAULTS, ...options };
  const hidden = hiddenPeople(opts, now);
  const ids = new Map([...S.people.keys()].map((id, i) => [id, 'p' + (i + 1)]));
  const newId = (id) => ids.get(id);

  const people = [...S.people].map(([id, p]) => {
    const out = hidden.has(id) ? { id: newId(id), h: 1 } : shownPerson(id, p, newId, opts);
    if (ids.has(p.fatherId) && p.fatherId !== id) out.f = newId(p.fatherId);
    if (ids.has(p.motherId) && p.motherId !== id) out.mo = newId(p.motherId);
    return out;
  });

  // Declared unions, then the couples only their children tell of
  const unions = [];
  const seen = new Set();
  for (const id of S.people.keys()) {
    for (const { id: other, uid } of partnersOf(id)) {
      const key = [id, other].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      unions.push(shownUnion(uid && S.unions.get(uid), id, other, hidden, newId));
    }
  }

  const media = opts.photos ? shownMedia(hidden).map(([, m]) => {
    const out = { src: m.photo, who: [...new Set(tagsOf(m).map((x) => x.id).filter((id) => ids.has(id)))].map(newId) };
    const label = mediaLabel(m);
    if (label) out.t = label;
    if (String(m.date || '').trim() && !label.includes(String(m.date).trim())) out.d = String(m.date).trim();
    if (opts.notes && String(m.note || '').trim()) out.n = String(m.note).trim();
    return out;
  }) : [];

  const c = counts(hidden);
  const lang = getLang();
  return {
    v: SITE_FORMAT,
    lang,
    title: String((S.trees.get(S.tree) || {}).name || '').trim() || t('site.untitled'),
    date: now.toLocaleDateString(t('locale'), { day: 'numeric', month: 'long', year: 'numeric' }),
    intro: [
      t('site.count', people.length),
      hidden.size ? t('site.hiddenCount', hidden.size) : '',
      t('site.unionCount', unions.length),
      c.names ? t('site.nameCount', c.names) : '',
      c.from && c.to > c.from ? t('site.span', c.from, c.to) : '',
    ].filter(Boolean),
    texts: Object.fromEntries(SITE_TEXTS.map((k) => [k, t('site.' + k)])),
    root: newId(rootOf(hidden)) || '',
    people,
    unions,
    media,
  };
}

/** Saved photos the site would carry with `options` (people's portraits and gallery images). */
export function sitePhotos(options = SITE_DEFAULTS, now = new Date()) {
  if (!options.photos) return [];
  const hidden = hiddenPeople(options, now);
  const portraits = [...S.people].filter(([id, p]) => p.photo && !hidden.has(id)).map(([, p]) => p.photo);
  return [...portraits, ...shownMedia(hidden).map(([, m]) => m.photo)];
}

/** Number of people presumed living in the open tree. */
export const livingCount = (now = new Date()) => hiddenPeople({ living: false }, now).size;
