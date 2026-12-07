/**
 * Freely entered dates: "12/03/1932", "03/1932", "1932", "12 mars 1932", "1er mars 1932",
 * "mars 1932", "vers 1850", "avant 1901", "après 1790" (or "about", "before", "after").
 * They are shown in the interface language, in the format "04 Août 1961".
 * Dates of the republican calendar ("12 vendémiaire an III", republican.js) stay as written,
 * followed by their Gregorian equivalent, which every computation uses.
 * Remaining free text is shown as is.
 */
import { t, DICT } from '../i18n.js';
import { norm, editDistance } from './helpers.js';
import { parseRepublican, toGregorian, republicanSpan, withoutEquivalent } from './republican.js';

/** Year contained in the date (the Gregorian one for a republican date), or null. */
export function yearOf(s) {
  const p = dateParts(s);
  if (p) return p.y;
  const m = /(\d{4})/.exec(s || '');
  return m ? +m[1] : null;
}

// Prefixes recognised on input, in French and English
const QUALIFIERS = [
  ['abt', /^(vers|env\.?|environ|ca\.?|c\.|about|abt\.?|circa|~)\s*/i],
  ['bef', /^(avant|av\.|before|bef\.?)\s*/i],
  ['aft', /^(apr[eè]s|ap\.|after|aft\.?)\s*/i],
];

/** Splits "vers 1850" into { q: 'abt', rest: '1850' } (q empty with no prefix). */
export function splitQualifier(s) {
  s = String(s || '').trim();
  for (const [q, re] of QUALIFIERS) {
    const m = re.exec(s);
    if (m) return { q, rest: s.slice(m[0].length) };
  }
  return { q: '', rest: s };
}

/** True if the day exists in that month (leap years included). */
const validDay = (d, m, y) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

// Months written in full, in French and English, ignoring case and accents
const MONTH_NUMBER = new Map(Object.values(DICT).flatMap((d) => d.months.map((name, i) => [norm(name), i + 1])));

// Worth reading as a republican date: the word "an" (or "year") is in it
const REPUBLICAN_HINT = /(^|[\s'’])(an|year)\s/i;

/** The republican date written in `rest`: as parseRepublican(), but quicker on other texts. */
const republican = (rest) => (REPUBLICAN_HINT.test(rest) ? parseRepublican(rest) : null);

/** yyyymmdd number → milliseconds, for a middle day. */
const msOf = (n) => Date.UTC(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100);

/**
 * Parts of a republican date: the Gregorian day for a full date; for a month or a year,
 * which covers parts of two Gregorian months or years, the year of its middle day and `span`,
 * its first and last days. `rep` keeps the republican parts.
 */
function republicanParts(q, rep) {
  if (rep.d) return { q, ...toGregorian(rep.y, rep.m, rep.d), rep };
  const span = republicanSpan(rep);
  const middle = new Date((msOf(span.lo) + msOf(span.hi)) / 2);
  return { q, y: middle.getUTCFullYear(), rep, span };
}

/**
 * Recognised date: { q, y, m?, d? } for "dd/mm/yyyy", "mm/yyyy", "yyyy", "dd month yyyy"
 * or "month yyyy", with or without a prefix. A republican date adds `rep` (and `span`), with the
 * Gregorian year, month and day. null for free text or an impossible date (31/02/1900, 13/1900,
 * 31 brumaire an II).
 */
export function dateParts(s) {
  const { q, rest } = splitQualifier(s);
  const rep = republican(rest);
  if (rep) return rep.invalid ? null : republicanParts(q, rep);
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rest);
  if (m) return validDay(+m[1], +m[2], +m[3]) ? { q, y: +m[3], m: +m[2], d: +m[1] } : null;
  m = /^(\d{1,2})\/(\d{4})$/.exec(rest);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? { q, y: +m[2], m: +m[1] } : null;
  m = /^(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4})$/u.exec(rest);
  if (m) {
    const month = MONTH_NUMBER.get(norm(m[2]));
    return month && validDay(+m[1], month, +m[3]) ? { q, y: +m[3], m: month, d: +m[1] } : null;
  }
  m = /^(\p{L}+)\s+(\d{4})$/u.exec(rest);
  if (m) return MONTH_NUMBER.has(norm(m[1])) ? { q, y: +m[2], m: MONTH_NUMBER.get(norm(m[1])) } : null;
  m = /^(\d{4})$/.exec(rest);
  return m ? { q, y: +m[1] } : null;
}

// Months as written, in each language: [norm(name), name]
const MONTH_NAMES = Object.values(DICT).flatMap((d) => d.months.map((name) => [norm(name), name]));

/** A month's name well written ("juilet", "fevrier", "DECEMBRE" → "Juillet", "Février", "Décembre"); '' if none is close. */
function monthName(word) {
  const w = norm(word);
  const exact = MONTH_NAMES.find(([n]) => n === w);
  if (exact) return capitalized(exact[1]);
  if (w.length < 4) return '';
  const scored = MONTH_NAMES.map(([n, name]) => [editDistance(w, n), name]);
  const fewest = Math.min(...scored.map(([d]) => d));
  if (fewest > (w.length <= 5 ? 1 : 2)) return '';
  // As close to two months ("septembr": septembre, september): the one of the interface's language
  const close = [...new Set(scored.filter(([d]) => d === fewest).map(([, name]) => name))];
  const mine = close.filter((name) => t('months').includes(name));
  const name = close.length === 1 ? close[0] : mine.length === 1 ? mine[0] : '';
  return name ? capitalized(name) : '';
}

/**
 * A date written the same way as the others: the day and month on two figures, the month's
 * name well spelled with its accents and capital ("4 jUIllet 1961" → "04 Juillet 1961",
 * "4/7/1961" → "04/07/1961", "1er fevrier 1900" → "01 Février 1900"). Free text stays as is.
 */
export function tidyDate(s) {
  const text = String(s ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return text;
  const { rest } = splitQualifier(text);
  // "avant 3 aout 1914" → "Avant 03 Août 1914": the word before the date takes a capital too
  const before = text.slice(0, text.length - rest.length);
  const word = before.toLowerCase().replace(/^apres/, 'après');
  const prefix = word.charAt(0).toUpperCase() + word.slice(1);
  const two = (n) => String(+n).padStart(2, '0');
  // Republican: as written, without a Gregorian equivalent in brackets (the display adds it)
  if (republican(rest)) return prefix + withoutEquivalent(rest);
  // In figures: the month written in words ("4/7/1961" → "04 Juillet 1961"); a date that doesn't exist stays in figures
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(rest);
  if (m) return prefix + longDate(two(m[1]) + '/' + two(m[2]) + '/' + m[3]);
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(rest);
  if (m) return prefix + longDate(two(m[1]) + '/' + m[2]);
  m = /^(\d{1,2})(?:er|re|st|nd|rd|th)?\s+(\p{L}+)\.?\s+(\d{4})$/u.exec(rest);
  const month = m && monthName(m[2]);
  if (month) return prefix + two(m[1]) + ' ' + month + ' ' + m[3];
  m = /^(\p{L}+)\.?\s+(\d{4})$/u.exec(rest);
  const alone = m && monthName(m[1]);
  if (alone) return prefix + alone + ' ' + m[2];
  return /^\d{4}$/.test(rest) ? prefix + rest : text;
}

/**
 * True if the date has the form dd/mm/yyyy, mm/yyyy, "dd month yyyy" or of a republican date
 * but doesn't exist ("31 brumaire an II", "an XX").
 */
export function isImpossibleDate(s) {
  const { rest } = splitQualifier(s);
  const rep = republican(rest);
  if (rep) return !!rep.invalid;
  const words = /^\d{1,2}\s+(\p{L}+)\s+\d{4}$/u.exec(rest);
  const shaped = /^\d{1,2}\/(\d{1,2}\/)?\d{4}$/.test(rest) || (words && MONTH_NUMBER.has(norm(words[1])));
  return !!shaped && !dateParts(s);
}

/** Short form for tree cards: "1932", "v. 1850" ("c. 1850" in English). */
export function shortDate(s) {
  s = String(s || '').trim();
  if (!s) return '';
  const y = yearOf(s);
  const { q } = splitQualifier(s);
  return y ? (q ? t('date.' + q + 'Short') : '') + y : s.slice(0, 12);
}

const capitalized = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A yyyymmdd number in words: "3 octobre 1794", without the year if `year` is false. */
function dayText(n, year = true) {
  const y = Math.floor(n / 10000);
  return t('date.day', n % 100, t('months')[Math.floor(n / 100) % 100 - 1], year ? y : '');
}

/** Gregorian equivalent of a republican date: "3 octobre 1794", "du 22 septembre au 21 octobre 1794". */
function gregorianText(p) {
  if (!p.span) return dayText(p.y * 10000 + p.m * 100 + p.d);
  const { lo, hi } = p.span;
  const sameYear = Math.floor(lo / 10000) === Math.floor(hi / 10000);
  return t('date.span', dayText(lo, !sameYear), dayText(hi));
}

/**
 * Long form for the detailed record: "04 Août 1961", "Mars 1932", "vers 1850"; a republican
 * date as written, with its Gregorian equivalent: "12 vendémiaire an III (3 octobre 1794)".
 */
export function longDate(s) {
  const { q, rest } = splitQualifier(s);
  if (!rest) return String(s || '').trim();
  const months = t('months').map(capitalized);
  const prefix = q ? t('date.' + q) : '';
  const p = dateParts(s);
  if (p && p.rep) return prefix + withoutEquivalent(rest).replace(/\s+/g, ' ') + ' (' + gregorianText(p) + ')';
  if (p && p.d) return prefix + String(p.d).padStart(2, '0') + ' ' + months[p.m - 1] + ' ' + p.y;
  if (p && p.m) return prefix + months[p.m - 1] + ' ' + p.y;
  return prefix + rest; // year alone, free text or impossible date: as entered
}

/** Full date dd/mm/yyyy (no prefix) split up, or null. */
export function fullDate(s) {
  const p = dateParts(s);
  return p && !p.q && p.d ? { y: p.y, m: p.m, d: p.d } : null;
}

/**
 * Bounds of a date as yyyymmdd numbers: { lo, hi }, or null for free text.
 * "1932" covers the year, a republican month or year its Gregorian days, "vers" adds five years on each side, "avant" and "après"
 * leave one side open. Checks only flag what these bounds make certain.
 */
export function dateBounds(s) {
  const p = dateParts(s);
  if (!p) return null;
  const lo = p.span ? p.span.lo : p.y * 10000 + (p.m || 1) * 100 + (p.d || 1);
  const hi = p.span ? p.span.hi : p.y * 10000 + (p.m || 12) * 100 + (p.d || 31);
  if (p.q === 'abt') return { lo: lo - 50000, hi: hi + 50000 };
  if (p.q === 'bef') return { lo: -Infinity, hi };
  if (p.q === 'aft') return { lo, hi: Infinity };
  return { lo, hi };
}

/** Number of full years between two yyyymmdd numbers. */
export const yearsBetween = (from, to) => Math.floor((to - from) / 10000);
