/**
 * Filling the records from an act read (parish register, civil register): what the language model
 * finds in the text, and the proposals the user accepts or rejects one by one.
 *
 * The model answers one JSON object, constrained by ACT_SCHEMA:
 *   { kind, date, place, people: [{ role, given, surname, sex, age, occupation, residence,
 *     birthDate, birthPlace, deathDate, deathPlace, deceased }] }
 * - kind: what the act records (birth, baptism, marriage, death, burial, other);
 * - date, place: the act's own, as written (a republican date stays "12 floréal an XII");
 * - role: the person's part in the act (ROLES): the newborn or the deceased is the "subject".
 *
 * `proposals()` turns it into one proposal per person named: the facts the act gives about them,
 * their links to the others (parents, spouse), and the people of the tree with the same name.
 * Pure: used by the page and by voice.js (server side).
 */
import { soundKey } from './voice.js';
import { norm } from '../utils/helpers.js';

/** What an act records. */
export const ACT_KINDS = ['birth', 'baptism', 'marriage', 'death', 'burial', 'other'];

/**
 * A person's part in the act. "subject": the newborn, the baptised child or the deceased;
 * father, mother, spouse: the subject's; groom, bride and their parents in a marriage act.
 */
export const ROLES = ['subject', 'father', 'mother', 'spouse', 'groom', 'bride', 'groomFather', 'groomMother',
  'brideFather', 'brideMother', 'witness', 'godfather', 'godmother', 'other'];

/** Text fields of a person named in the act. */
const TEXT_FIELDS = ['given', 'surname', 'age', 'occupation', 'residence', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace'];

/** Longest act text sent to the model: a page of a register is far shorter. */
export const MAX_ACT_TEXT = 8000;

/** Most people kept from one act: a marriage with its parents and four witnesses is about twelve. */
const MAX_PEOPLE = 20;

/** JSON schema of the answer, for the language model's constrained output. */
export const ACT_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ACT_KINDS },
    date: { type: 'string' },
    place: { type: 'string' },
    people: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string', enum: ROLES },
          sex: { type: 'string', enum: ['', 'M', 'F'] },
          deceased: { type: 'boolean' },
          ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string' }])),
        },
        required: ['role', 'given', 'surname'],
        additionalProperties: false,
      },
    },
  },
  required: ['kind', 'people'],
  additionalProperties: false,
};

const ACT_EXAMPLES = [
  ['L\'an mil sept cent soixante deux et le douze mars a été baptisée Marie fille légitime de Pierre Lacoste laboureur '
    + 'et de Jeanne Maury sa femme du village de la Borie, née d\'hier. Parrain Jean Maury, marraine Marie Bertrand. '
    + 'Paroisse de Hautefort.',
  { kind: 'baptism', date: '12 mars 1762', place: 'Hautefort', people: [
    { role: 'subject', given: 'Marie', surname: 'Lacoste', sex: 'F', birthDate: '11 mars 1762' },
    { role: 'father', given: 'Pierre', surname: 'Lacoste', sex: 'M', occupation: 'laboureur', residence: 'la Borie' },
    { role: 'mother', given: 'Jeanne', surname: 'Maury', sex: 'F', residence: 'la Borie' },
    { role: 'godfather', given: 'Jean', surname: 'Maury', sex: 'M' },
    { role: 'godmother', given: 'Marie', surname: 'Bertrand', sex: 'F' }] }],
  ['Le 3 floréal an XII, acte de décès de Jean Bertrand, cultivateur, âgé de soixante ans, veuf de Anne Roux, '
    + 'fils de feu Léonard Bertrand. Commune de Confolens.',
  { kind: 'death', date: '3 floréal an XII', place: 'Confolens', people: [
    { role: 'subject', given: 'Jean', surname: 'Bertrand', sex: 'M', age: '60 ans', occupation: 'cultivateur', deathDate: '3 floréal an XII', deathPlace: 'Confolens' },
    { role: 'spouse', given: 'Anne', surname: 'Roux', sex: 'F', deceased: true },
    { role: 'father', given: 'Léonard', surname: 'Bertrand', sex: 'M', deceased: true }] }],
  ['Le 20 juin 1835 en la mairie de Hautefort, mariage de Louis Maury, menuisier, âgé de 25 ans, fils de Pierre Maury '
    + 'et de Catherine Lacoste, et de Marguerite Roux, 21 ans, fille de feu Antoine Roux et de Jeanne Faure.',
  { kind: 'marriage', date: '20 juin 1835', place: 'Hautefort', people: [
    { role: 'groom', given: 'Louis', surname: 'Maury', sex: 'M', age: '25 ans', occupation: 'menuisier' },
    { role: 'groomFather', given: 'Pierre', surname: 'Maury', sex: 'M' },
    { role: 'groomMother', given: 'Catherine', surname: 'Lacoste', sex: 'F' },
    { role: 'bride', given: 'Marguerite', surname: 'Roux', sex: 'F', age: '21 ans' },
    { role: 'brideFather', given: 'Antoine', surname: 'Roux', sex: 'M', deceased: true },
    { role: 'brideMother', given: 'Jeanne', surname: 'Faure', sex: 'F' }] }],
];

/** Instructions for the language model. */
export const ACT_PROMPT = `You read the text of a French genealogical act (parish register, civil register, notary)
and list the people it names, as one JSON object. The text was read by a handwriting recognition program: it has
spelling mistakes, old French ("led.", "dud.", "feu", "icelle"), Latin words, abbreviations. Never invent anything.

kind: what the act records: "birth", "baptism", "marriage", "death", "burial" (inhumation, sépulture), or "other".
date: the date of the act, written with figures for the day and year ("mil sept cent soixante deux" → "1762"):
"12 mars 1762". A republican date stays as written: "3 floréal an XII". place: the parish or the town only.
people: every person named, with:
- role: "subject" (the child born or baptised, or the deceased), "father", "mother", "spouse" (of the subject:
  "veuve de", "époux de"), "groom", "bride", "groomFather", "groomMother", "brideFather", "brideMother",
  "witness", "godfather" (parrain), "godmother" (marraine), or "other";
- given (first names) and surname, as written; a married woman under her birth surname when it is given;
- sex: "M" or "F" from the words ("fils", "fille", "veuve", "née", "parrain"…);
- age as written with its unit ("40 ans", "3 mois"); occupation; residence (village or town where they live);
- birthDate, birthPlace, deathDate, deathPlace when the act gives them ("née d'hier" → the day before the act);
- deceased: true when the act says the person is dead ("feu", "défunt", "décédé").
Leave out what is not said.

Examples:
${ACT_EXAMPLES.map(([s, a]) => `"${s}" → ${JSON.stringify(a)}`).join('\n')}`;

const str = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** The act, with only known values (from a language model, which may stray). */
export function cleanAct(o) {
  const a = o && typeof o === 'object' ? o : {};
  const people = listOf(a.people).map((p) => {
    const out = { role: ROLES.includes(p.role) ? p.role : 'other' };
    for (const f of TEXT_FIELDS) out[f] = str(p[f]);
    out.sex = ['M', 'F'].includes(str(p.sex).toUpperCase()) ? str(p.sex).toUpperCase() : '';
    out.deceased = p.deceased === true;
    return out;
  }).filter((p) => p.given || p.surname).slice(0, MAX_PEOPLE);
  return { kind: ACT_KINDS.includes(a.kind) ? a.kind : 'other', date: str(a.date), place: str(a.place), people };
}

/** The act in the model's answer (JSON text); an empty act if it can't be read. */
export function actFromText(text) {
  try {
    return cleanAct(JSON.parse(String(text || '')));
  } catch (e) {
    return cleanAct(null);
  }
}

/* ---------- Ages and years ---------- */

/** A Roman numeral ("XII") as a number, or 0. */
function roman(s) {
  const value = { i: 1, v: 5, x: 10, l: 50, c: 100 };
  const w = String(s).toLowerCase();
  if (!/^[ivxlc]+$/.test(w)) return 0;
  let n = 0;
  for (let i = 0; i < w.length; i++) n += value[w[i]] < (value[w[i + 1]] || 0) ? -value[w[i]] : value[w[i]];
  return n;
}

/**
 * Year of a date as written: the four figures ("12 mars 1762"), or for a republican date the year
 * most of it falls in ("an XII" → 1804: the year II began in September 1793); null without one.
 */
export function actYear(date) {
  const s = String(date || '');
  const m = /(?<!\d)(1\d{3}|20\d{2})(?!\d)/.exec(s);
  if (m) return +m[1];
  const r = /\ban\s+([ivxlc]+|\d{1,2})\b/i.exec(s);
  const n = r ? (/^\d+$/.test(r[1]) ? +r[1] : roman(r[1])) : 0;
  return n >= 1 && n <= 14 ? 1792 + n : null;
}

const UNITS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11,
  douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16 };
const TENS = { vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, octante: 80, nonante: 90 };

/** A number written in French words ("soixante-quinze", "quatre-vingt-deux"), or null. */
export function frenchNumber(words) {
  const parts = norm(words).replace(/[-\s]+et[-\s]+/g, ' ').split(/[-\s]+/).filter(Boolean);
  if (!parts.length) return null;
  let n = 0;
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (w === 'quatre' && /^vingts?$/.test(parts[i + 1] || '')) {
      n += 80;
      i++;
    } else if (TENS[w]) n += TENS[w];
    else if (UNITS[w]) n += UNITS[w];
    else return null;
  }
  return n;
}

/** Age in years said in the act ("40 ans", "âgé de quarante ans", "3 mois" → 0), or null. */
export function ageYears(age) {
  const s = norm(age).replace(/^(?:age|agee)s?\s+(?:de\s+)?|^(?:environ|d'environ|aged?)\s+/g, '').trim();
  const m = /^(?:environ\s+)?(\d{1,3}|[a-z][a-z\s-]*?)\s*(ans?|annees?|years?|mois|months?|jours?|days?|semaines?|weeks?)?\.?$/.exec(s);
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? +m[1] : frenchNumber(m[1]);
  if (n === null || n > 120) return null;
  return !m[2] || /^(ans?|annees?|years?)$/.test(m[2]) ? n : 0;
}

/** An approximate birth date from an age said in an act of `actDate`: "vers 1750", or ''. */
export function birthFromAge(age, actDate) {
  const years = ageYears(age);
  const year = actYear(actDate);
  return years === null || !year ? '' : 'vers ' + (year - years);
}

/* ---------- Proposals ---------- */

/** Fields a proposal may write on a record (those of the form). */
export const RECORD_FIELDS = ['given', 'surname', 'sex', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'occupation'];

/** Parents of each role: [father's role, mother's role]. */
const PARENTS = { subject: ['father', 'mother'], groom: ['groomFather', 'groomMother'], bride: ['brideFather', 'brideMother'] };

/** Part in the act → role of the citation (model/sources.js CITATION_ROLES). */
const CITATION_ROLE = {
  father: 'father', mother: 'mother', groomFather: 'father', groomMother: 'mother', brideFather: 'father', brideMother: 'mother',
  spouse: 'spouse', witness: 'witness', godfather: 'witness', godmother: 'witness', other: 'witness',
};

const SEX_OF_ROLE = { father: 'M', groom: 'M', groomFather: 'M', brideFather: 'M', godfather: 'M',
  mother: 'F', bride: 'F', groomMother: 'F', brideMother: 'F', godmother: 'F' };

/**
 * What a person named in act `act` gives to their record: { fields, events, deceased }.
 * The subject's birth or death is the act's date and place; an age gives "vers <year>" of birth.
 */
export function factsOf(act, p) {
  const fields = { given: p.given, surname: p.surname, sex: p.sex || SEX_OF_ROLE[p.role] || '' };
  const events = [];
  const subject = p.role === 'subject';
  fields.birthDate = p.birthDate || (subject && act.kind === 'birth' ? act.date : '');
  fields.birthPlace = p.birthPlace || (subject && ['birth', 'baptism'].includes(act.kind) ? act.place : '');
  fields.deathDate = p.deathDate || (subject && act.kind === 'death' ? act.date : '');
  fields.deathPlace = p.deathPlace || (subject && ['death', 'burial'].includes(act.kind) ? act.place : '');
  fields.occupation = p.occupation;
  if (!fields.birthDate && !(subject && ['birth', 'baptism'].includes(act.kind))) fields.birthDate = birthFromAge(p.age, act.date);
  if (subject && (act.kind === 'baptism' || act.kind === 'burial') && (act.date || act.place)) {
    events.push({ type: act.kind, date: act.date, place: act.place });
  }
  if (p.residence) events.push({ type: 'residence', date: act.date, place: p.residence });
  const deceased = p.deceased || (subject && ['death', 'burial'].includes(act.kind));
  return { fields, events, deceased };
}

/** Fact the act supports for a person of role `role`: 'birth', 'death', 'union' or ''. */
export function factOfRole(kind, role) {
  if (role === 'subject') return ['birth', 'baptism'].includes(kind) ? 'birth' : ['death', 'burial'].includes(kind) ? 'death' : '';
  return kind === 'marriage' && (role === 'groom' || role === 'bride') ? 'union' : '';
}

const firstWord = (s) => norm(s).split(/[\s,-]+/)[0] || '';

/** True if `a` and `b` are the same first name, however old registers spell it ("Jehan", "Jean"). */
function sameGiven(a, b) {
  const x = firstWord(a);
  const y = firstWord(b);
  return !!x && (x === y || (!!soundKey(x) && soundKey(x) === soundKey(y)));
}

/** True if surname `a` sounds like `b` ("Lacoste", "Lacotte" no; "Mauri", "Maury" yes). */
function sameSurname(a, b) {
  const x = norm(a).replace(/[^a-z]/g, '');
  const y = norm(b).replace(/[^a-z]/g, '');
  return !!x && (x === y || (!!soundKey(x) && soundKey(x) === soundKey(y)));
}

/**
 * People of the tree (`people`: Map id → person) who may be person `p` of the act: same first name,
 * surname (or maiden name) that sounds the same. Those of `near` (the people of the document and
 * their relatives) first, in its order, then the others.
 */
export function candidatesFor(p, people, near = []) {
  if (!p.given || !p.surname) return [];
  const found = [];
  for (const [id, q] of people) {
    if (!q || !sameGiven(p.given, q.given)) continue;
    if (!sameSurname(p.surname, q.surname) && !sameSurname(p.surname, q.maidenName)) continue;
    if (p.sex && q.sex && q.sex !== 'U' && q.sex !== p.sex) continue;
    found.push(id);
  }
  const rank = (id) => (near.includes(id) ? near.indexOf(id) : near.length);
  return found.sort((a, b) => rank(a) - rank(b));
}

/**
 * One proposal per person of act `act`: { key, role, person, facts, fact, citeRole, father, mother,
 * spouse, union, candidates, match }.
 * - father, mother, spouse: keys of the other proposals this person is linked to;
 * - union: { date, place } of the marriage the act records (groom and bride);
 * - candidates: people of the tree with the same name (see candidatesFor); match: the one proposed,
 *   '' for a new person. Only someone close to the document is proposed at once; another
 *   namesake is left to the user's choice.
 */
export function proposals(act, people = new Map(), near = []) {
  const list = act.people.map((p, i) => {
    const candidates = candidatesFor(p, people, near);
    const close = candidates.find((id) => near.includes(id));
    return {
      key: 'a' + i, role: p.role, person: p, facts: factsOf(act, p), fact: factOfRole(act.kind, p.role),
      citeRole: CITATION_ROLE[p.role] || '', father: '', mother: '', spouse: '', union: null,
      candidates, match: close || '',
    };
  });
  const byRole = (role) => list.find((x) => x.role === role);
  for (const [child, [fatherRole, motherRole]] of Object.entries(PARENTS)) {
    const c = byRole(child);
    const f = byRole(fatherRole);
    const m = byRole(motherRole);
    if (c && f) c.father = f.key;
    if (c && m) c.mother = m.key;
    if (f && m) {
      f.spouse = m.key;
      m.spouse = f.key;
    }
  }
  const subject = byRole('subject');
  const spouse = byRole('spouse');
  if (subject && spouse) {
    subject.spouse = spouse.key;
    spouse.spouse = subject.key;
  }
  const groom = byRole('groom');
  const bride = byRole('bride');
  if (groom && bride) {
    groom.spouse = bride.key;
    bride.spouse = groom.key;
    if (act.kind === 'marriage') groom.union = bride.union = { date: act.date, place: act.place };
  }
  return list;
}

/** The text of an act for the model: the text read (front, then back) and its modern translation. */
export function actText(lines, modern = '') {
  const read = lines.map((l) => str(l)).filter(Boolean).join('\n');
  const text = modern ? `${read}\n\nEn français moderne : ${str(modern)}` : read;
  return text.slice(0, MAX_ACT_TEXT);
}
