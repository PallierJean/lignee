/**
 * The gallery's mosaic: the tree's photos (S.media) and the pictures of its acts (sources with a
 * photo, the family papers aside: they have the Archives view), grouped by person or by period.
 *
 *   item: { type: 'photo' | 'act', id, img, kind?, people: [person id], year, after? }
 *
 * A photo's year is its date, else a year written in its title or caption; without one, `after`
 * says it was taken no earlier than the birth of the youngest person identified on it (a bound,
 * not a date: it doesn't place the photo in a period). An act's year is
 * the date of the fact it supports, else a year in its title or modern French text.
 */
import { S } from '../state.js';
import { P, given, surname, maiden, photoSrc, ARCHIVE_KIND } from './people.js';
import { allMedia, tagsOf } from './media.js';
import { sourcesOfPerson, modernText } from './sources.js';
import { yearOf } from '../utils/dates.js';

/** Width of a period, in years: a quarter of a century. */
export const ERA = 25;

/** First year of the period of `year`: 1689 -> 1675. */
export const eraOf = (year) => Math.floor(year / ERA) * ERA;

/** A plausible year (1500 to 2100) written in a free text, or null. */
export function yearIn(text) {
  const m = /\b(1[5-9]\d\d|20\d\d|2100)\b/.exec(String(text || ''));
  return m ? +m[1] : null;
}

const listOf = (v) => (Array.isArray(v) ? v : []);

/** Year of the fact a citation supports, for the person cited as the subject. */
function factYear(pid, fact, kind) {
  const p = P(pid);
  if (!p) return null;
  const f = String(fact || '');
  if (f === 'birth' || (!f && (kind === 'birth' || kind === 'baptism'))) return yearOf(p.birthDate);
  if (f === 'death' || (!f && (kind === 'death' || kind === 'burial'))) return yearOf(p.deathDate);
  if (f.startsWith('union:')) {
    const u = S.unions.get(f.slice(6));
    return u ? yearOf(u.date) : null;
  }
  const e = listOf(p.events).find((x) => x && x.id === f);
  return e ? yearOf(e.date) : null;
}

/** The tree's photos as items. */
export function photoItems(media = S.media) {
  return allMedia(media).filter(({ m }) => photoSrc(m.photo)).map(({ id, m }) => {
    const people = [...new Set(tagsOf(m).map((x) => x.id).filter((x) => P(x)))];
    const written = yearOf(m.date) || yearIn(m.title) || yearIn(m.note);
    const births = people.map((x) => yearOf(P(x).birthDate)).filter(Boolean);
    const after = !written && births.length ? Math.max(...births) : null;
    return { type: 'photo', id, img: m.photo, people, year: written || null, ...(after ? { after } : {}) };
  });
}

/** The acts with a picture as items: each source once, with the people it is about. */
export function actItems() {
  const byId = new Map();
  for (const [pid] of S.people) {
    for (const x of sourcesOfPerson(pid)) {
      const src = x.source && S.sources.get(x.source);
      if (!src || src.kind === ARCHIVE_KIND || !photoSrc(src.photo)) continue;
      if (!byId.has(x.source)) {
        byId.set(x.source, { type: 'act', id: x.source, img: src.photo, kind: src.kind, title: src.title || '', people: [], year: null });
      }
      const item = byId.get(x.source);
      // The act is about its subject (a spouse for a marriage); a parent or a witness is only named in it
      if (x.role && x.role !== 'subject' && x.role !== 'spouse') continue;
      if (!item.people.includes(pid)) item.people.push(pid);
      if (item.year == null) item.year = factYear(pid, x.fact, src.kind);
    }
  }
  for (const item of byId.values()) {
    if (item.year == null) item.year = yearIn(item.title) || yearIn(modernText(S.sources.get(item.id)));
  }
  return [...byId.values()];
}

/** Every item of the mosaic; `kind`: '' (all), 'photo' or 'act'. */
export function galleryItems(kind = '') {
  return [...(kind === 'act' ? [] : photoItems()), ...(kind === 'photo' ? [] : actItems())];
}

const byYear = (a, b) => (a.year ?? Infinity) - (b.year ?? Infinity);

/** Items by period, oldest first: [{ era, items }], era null for the undated (last). */
export function byEra(items) {
  const groups = new Map();
  for (const x of [...items].sort(byYear)) {
    const era = x.year == null ? null : eraOf(x.year);
    if (!groups.has(era)) groups.set(era, []);
    groups.get(era).push(x);
  }
  return [...groups].map(([era, list]) => ({ era, items: list }));
}

/** Name used to sort people: surname (or maiden name), then given name. */
const sortKey = (id) => [surname(P(id)) || maiden(P(id)) || '￿', given(P(id))];

/**
 * Items by person, in name order: [{ id, items }], id '' for the items naming no one (last).
 * An image showing several people is in each of their groups.
 */
export function byPerson(items, locale = 'fr') {
  const groups = new Map();
  for (const x of [...items].sort(byYear)) {
    for (const id of x.people.length ? x.people : ['']) {
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(x);
    }
  }
  const cmp = (a, b) => {
    if (!a || !b) return a ? -1 : b ? 1 : 0;
    const [ka, kb] = [sortKey(a), sortKey(b)];
    return ka[0].localeCompare(kb[0], locale) || ka[1].localeCompare(kb[1], locale);
  };
  return [...groups].sort(([a], [b]) => cmp(a, b)).map(([id, list]) => ({ id, items: list }));
}
