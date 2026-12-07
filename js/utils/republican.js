/**
 * French republican calendar (1792-1805), as civil registers write it: "12 vendémiaire an III",
 * "3 frimaire an 2", "1er jour complémentaire de l'an IV", "an XIV". Reads such a date and gives
 * its Gregorian equivalent; dates.js keeps the text as written and computes with the equivalent.
 *
 * A year has twelve months of 30 days, then five complementary days (the sansculottides), six in
 * the sextile years III, VII and XI. The calendar ended after 10 nivôse an XIV (31 December 1805).
 */
import { norm, editDistance } from './helpers.js';

/** Months as they are written, then the complementary days (month 13). */
export const REPUBLICAN_MONTHS = ['vendémiaire', 'brumaire', 'frimaire', 'nivôse', 'pluviôse', 'ventôse',
  'germinal', 'floréal', 'prairial', 'messidor', 'thermidor', 'fructidor'];
const MONTH_KEYS = REPUBLICAN_MONTHS.map(norm);
const COMPLEMENTARY = 13;

/** GEDCOM codes of the months (calendar escape @#DFRENCH R@), complementary days last. */
export const GEDCOM_MONTHS = ['VEND', 'BRUM', 'FRIM', 'NIVO', 'PLUV', 'VENT', 'GERM', 'FLOR', 'PRAI', 'MESS', 'THER', 'FRUC', 'COMP'];

const DAY_MS = 86400000;
const MONTH_DAYS = 30;
const LAST_YEAR = 14;
// 10 nivôse an XIV, the last day of the calendar: month and day
const LAST_MONTH = 4;
const LAST_DAY = 10;
// Day of September of 1 vendémiaire, years I to XIV (the standard concordance table); year N starts in 1791 + N
const NEW_YEAR = [22, 22, 22, 23, 22, 22, 22, 23, 23, 23, 23, 24, 23, 23];
const FIRST_GREGORIAN_YEAR = 1791;
const SEPTEMBER = 8; // month index for Date.UTC
// Sextile years: six complementary days instead of five
const SEXTILE = new Set([3, 7, 11]);

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv'];
const YEAR_WORDS = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze'];
// The six complementary days have a name: "jour de la vertu" is the first
const FEASTS = ['de la vertu', 'du genie', 'du travail', "de l'opinion", 'des recompenses', 'de la revolution'];
// Shortest month abbreviation read ("niv.", "brum.")
const MIN_ABBREVIATION = 3;
// Length from which a misspelt month is still read ("termidor" for thermidor)
const MIN_FUZZY = 6;

/** Year number in roman figures: 3 → "III". */
export const roman = (n) => ROMAN[n - 1].toUpperCase();

/** Number of complementary days in a year: 6 in the sextile years, else 5. */
export const complementaryDays = (y) => (SEXTILE.has(y) ? 6 : 5);

/** Month number (1-12, 13 for the complementary days) of a written month, or 0. */
function monthOf(word) {
  const w = word.replace(/\.$/, '');
  if (/^(jours? )?(compl|comp$)|^sans-? ?culottides?$/.test(w)) return COMPLEMENTARY;
  if (w.length < MIN_ABBREVIATION) return 0;
  const starts = MONTH_KEYS.flatMap((k, i) => (k.startsWith(w) ? [i + 1] : []));
  if (starts.length === 1) return starts[0];
  if (w.length < MIN_FUZZY) return 0;
  const close = MONTH_KEYS.flatMap((k, i) => (editDistance(w, k) <= 1 ? [i + 1] : []));
  return close.length === 1 ? close[0] : 0;
}

/** Year number of "III", "3" or "trois", or 0 (a year past XIV is 0 too). */
function yearNumber(word) {
  if (/^\d+$/.test(word)) return +word >= 1 && +word <= LAST_YEAR ? +word : 0;
  return ROMAN.indexOf(word) + 1 || YEAR_WORDS.indexOf(word) + 1;
}

// "12 vendemiaire an iii", "1er jour complementaire de l'an iv", "frimaire l'an 2", "an xiv", once normalised
const SHAPE = new RegExp(String.raw`^(?:le )?(?:(\d{1,2}|premier)(?:er|re|e|eme)? )?`
  + String.raw`((?:jours? )?[a-z-]+(?: complementaires?| compl\.?)?\.?,? |(?:jours?|fete) (?:${FEASTS.join('|')}),? )?`
  + String.raw`(?:de l' ?|l' ?)?(?:an|year) ([ivxlc]+|\d{1,2}|[a-z]+)`
  + String.raw`(?: de la republique(?: francaise)?(?: une et indivisible)?)?\.?$`);

/** The text without the Gregorian equivalent written after it in brackets ("(3 octobre 1794)"). */
export const withoutEquivalent = (text) => String(text ?? '').replace(/\s*\([^()]*\d{4}[^()]*\)\s*$/, '').trim();

/**
 * The republican date written in `text` (without "vers", "avant"…): { y, m?, d? } with m 13 for the
 * complementary days; { invalid: true } for such a date that doesn't exist ("31 brumaire an II",
 * "6e jour complémentaire an IV", "an XX"); null when the text isn't a republican date. A Gregorian
 * equivalent written after it in brackets is left aside: "12 vendémiaire an III (3 octobre 1794)".
 */
export function parseRepublican(text) {
  const s = norm(withoutEquivalent(text)).replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  if (!/(^|[\s'])(an|year) /.test(s)) return null;
  const m = SHAPE.exec(s);
  if (!m) return null;
  const word = (m[2] || '').replace(/,? $/, '');
  const feast = /^(?:jours?|fete) (.+)$/.exec(word);
  const feastDay = feast ? FEASTS.indexOf(feast[1]) + 1 : 0;
  const month = feastDay ? COMPLEMENTARY : word ? monthOf(word) : 0;
  if (word && !month) return null;
  if (m[1] && !month) return null;
  const y = yearNumber(m[3]);
  // "an" followed by something that isn't a year: free text ("un an de plus")
  if (!y && !/^([ivxlc]+|\d+)$/.test(m[3])) return null;
  const d = feastDay || (m[1] ? (m[1] === 'premier' ? 1 : +m[1]) : 0);
  const parts = { y, ...(month ? { m: month } : {}), ...(m[1] || feastDay ? { d } : {}) };
  return y && validRepublican(parts) ? parts : { invalid: true };
}

/** True if the day exists: 30 days a month, 5 or 6 complementary days, nothing after 10 nivôse an XIV. */
function validRepublican({ y, m, d }) {
  if (y < 1 || y > LAST_YEAR) return false;
  const length = m === COMPLEMENTARY ? complementaryDays(y) : MONTH_DAYS;
  if (d !== undefined && (d < 1 || d > length)) return false;
  if (y === LAST_YEAR && m && (m > LAST_MONTH || (m === LAST_MONTH && d > LAST_DAY))) return false;
  return true;
}

/** Gregorian date of a republican day: { y, m, d }. */
export function toGregorian(y, m, d) {
  const start = Date.UTC(FIRST_GREGORIAN_YEAR + y, SEPTEMBER, NEW_YEAR[y - 1]);
  const day = new Date(start + ((m - 1) * MONTH_DAYS + d - 1) * DAY_MS);
  return { y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate() };
}

const number = (g) => g.y * 10000 + g.m * 100 + g.d;

/**
 * First and last Gregorian days covered by a republican date, as yyyymmdd numbers: the day itself,
 * the whole month, or the whole year ("an XIV" ends on 31 December 1805).
 */
export function republicanSpan({ y, m, d }) {
  const lastMonth = y === LAST_YEAR ? LAST_MONTH : COMPLEMENTARY;
  const lastDay = (month) => (y === LAST_YEAR && month === LAST_MONTH ? LAST_DAY : month === COMPLEMENTARY ? complementaryDays(y) : MONTH_DAYS);
  const lo = toGregorian(y, m || 1, d || 1);
  const hi = d ? lo : toGregorian(y, m || lastMonth, lastDay(m || lastMonth));
  return { lo: number(lo), hi: number(hi) };
}

/** Text of a republican date: "12 vendémiaire an III", "1er jour complémentaire an IV", "an XIV". */
export function republicanText({ y, m, d }) {
  const year = 'an ' + roman(y);
  if (m === COMPLEMENTARY) return d ? `${d === 1 ? '1er' : d + 'e'} jour complémentaire ${year}` : 'jours complémentaires ' + year;
  if (!m) return year;
  return (d ? (d === 1 ? '1er' : d) + ' ' : '') + REPUBLICAN_MONTHS[m - 1] + ' ' + year;
}
