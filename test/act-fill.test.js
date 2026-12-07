import assert from 'node:assert/strict';
import { test, describe, before, after } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  ACT_PROMPT, ACT_SCHEMA, ROLES, cleanAct, actFromText, actYear, ageYears, frenchNumber, birthFromAge, factsOf, factOfRole,
  candidatesFor, proposals, actText, MAX_ACT_TEXT,
} from '../js/model/act-fill.js';
import { createServer } from '../server.js';
import { loadTree, person, resetApp } from './helpers.js';

/** A baptism read in a parish register, as the model would answer it. */
const BAPTISM = {
  kind: 'baptism', date: '12 mars 1762', place: 'Hautefort', people: [
    { role: 'subject', given: 'Marie', surname: 'Lacoste', sex: 'F', birthDate: '11 mars 1762' },
    { role: 'father', given: 'Pierre', surname: 'Lacoste', occupation: 'laboureur', age: 'âgé de quarante ans', residence: 'la Borie' },
    { role: 'mother', given: 'Jeanne', surname: 'Mauri', sex: 'F' },
    { role: 'godfather', given: 'Jean', surname: 'Maury', sex: 'M' },
  ],
};

describe('remplir les fiches : réponse du modèle', () => {
  test('seules les valeurs connues ; une personne sans nom ne compte pas ; un texte illisible ne donne rien', () => {
    const a = cleanAct({
      kind: 'sacre', date: '  12  mars 1762 ', people: [
        { role: 'cousin', given: ' Jean ', surname: 'Roux', sex: 'm', deceased: 'oui', age: 40 },
        { role: 'witness', given: '', surname: '' }, 'rien',
      ],
    });
    assert.deepEqual(a, {
      kind: 'other', date: '12 mars 1762', place: '', people: [{
        role: 'other', given: 'Jean', surname: 'Roux', age: '', occupation: '', residence: '', birthDate: '', birthPlace: '',
        deathDate: '', deathPlace: '', sex: 'M', deceased: false,
      }],
    });
    assert.deepEqual(actFromText('{pas du json'), { kind: 'other', date: '', place: '', people: [] });
    assert.equal(actFromText(JSON.stringify(BAPTISM)).people.length, 4);
  });

  test('le schéma contraint les rôles ; la consigne montre des exemples valides', () => {
    assert.deepEqual(ACT_SCHEMA.properties.people.items.properties.role.enum, ROLES);
    const examples = [...ACT_PROMPT.matchAll(/→ (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
    assert.equal(examples.length, 3);
    for (const e of examples) assert.deepEqual(cleanAct(e).people.map((p) => p.role), e.people.map((p) => p.role));
    assert.match(ACT_PROMPT, /floréal an XII/, 'une date républicaine gardée telle quelle');
  });
});

describe('remplir les fiches : âges et années', () => {
  test('année d’une date, y compris républicaine', () => {
    assert.equal(actYear('12 mars 1762'), 1762);
    assert.equal(actYear('3 floréal an XII'), 1804);
    assert.equal(actYear('le 5 nivôse an 9'), 1800); // 26 December 1800
    assert.equal(actYear('1 vendémiaire an XII'), 1803);
    assert.equal(actYear('an IV'), 1796);
    assert.equal(actYear('le jour de Pâques'), null);
    assert.equal(actYear(''), null);
  });

  test('nombres en toutes lettres, âges en chiffres ou en lettres', () => {
    assert.equal(frenchNumber('quarante'), 40);
    assert.equal(frenchNumber('soixante-quinze'), 75);
    assert.equal(frenchNumber('quatre-vingt-deux'), 82);
    assert.equal(frenchNumber('vingt et un'), 21);
    assert.equal(frenchNumber('beaucoup'), null);
    assert.equal(frenchNumber(''), null);
    assert.equal(ageYears('âgé de 40 ans'), 40);
    assert.equal(ageYears('âgée de quarante ans'), 40);
    assert.equal(ageYears('environ 60 ans'), 60);
    assert.equal(ageYears('soixante-dix ans'), 70);
    assert.equal(ageYears('3 mois'), 0);
    assert.equal(ageYears('aged 52 years'), 52);
    assert.equal(ageYears('52'), 52);
    assert.equal(ageYears('fort vieux'), null);
    assert.equal(ageYears('300 ans'), null);
    assert.equal(birthFromAge('âgé de 40 ans', '20 juin 1835'), 'vers 1795');
    assert.equal(birthFromAge('60 ans', '3 floréal an XII'), 'vers 1744');
    assert.equal(birthFromAge('', '1835'), '');
    assert.equal(birthFromAge('40 ans', 'sans date'), '');
  });
});

describe('remplir les fiches : propositions', () => {
  test('faits de chaque personne : baptême, sépulture, décès, mariage ; âge en année de naissance', () => {
    const a = cleanAct(BAPTISM);
    assert.deepEqual(factsOf(a, a.people[0]), {
      fields: { given: 'Marie', surname: 'Lacoste', sex: 'F', birthDate: '11 mars 1762', birthPlace: 'Hautefort', deathDate: '', deathPlace: '', occupation: '' },
      events: [{ type: 'baptism', date: '12 mars 1762', place: 'Hautefort' }],
      deceased: false,
    });
    const father = factsOf(a, a.people[1]);
    assert.equal(father.fields.sex, 'M', 'le sexe suit le rôle');
    assert.equal(father.fields.birthDate, 'vers 1722');
    assert.deepEqual(father.events, [{ type: 'residence', date: '12 mars 1762', place: 'la Borie' }]);
    const burial = cleanAct({ kind: 'burial', date: '2 mai 1790', place: 'Hautefort', people: [{ role: 'subject', given: 'Jean', surname: 'Roux' }] });
    const f = factsOf(burial, burial.people[0]);
    assert.equal(f.deceased, true);
    assert.equal(f.fields.deathPlace, 'Hautefort');
    assert.deepEqual(f.events, [{ type: 'burial', date: '2 mai 1790', place: 'Hautefort' }]);
    const birth = cleanAct({ kind: 'birth', date: '1 mai 1880', place: 'Confolens', people: [{ role: 'subject', given: 'Paul', surname: 'Roux', age: '0' }] });
    assert.equal(factsOf(birth, birth.people[0]).fields.birthDate, '1 mai 1880');
    const death = cleanAct({ kind: 'death', date: '1 mai 1880', place: 'Confolens', people: [{ role: 'subject', given: 'Paul', surname: 'Roux' }] });
    assert.equal(factsOf(death, death.people[0]).fields.deathDate, '1 mai 1880');
    assert.equal(factOfRole('baptism', 'subject'), 'birth');
    assert.equal(factOfRole('burial', 'subject'), 'death');
    assert.equal(factOfRole('marriage', 'bride'), 'union');
    assert.equal(factOfRole('marriage', 'witness'), '');
    assert.equal(factOfRole('other', 'subject'), '');
  });

  test('homonymes de l’arbre, les proches du document d’abord ; orthographe ancienne', () => {
    const people = new Map([
      ['x', { given: 'Pierre', surname: 'LACOSTE', sex: 'M' }],
      ['y', { given: 'Pierre Jean', surname: 'Lacoste', sex: 'M' }],
      ['z', { given: 'Pierrette', surname: 'Lacoste', sex: 'F' }],
      ['w', { given: 'Jeanne', surname: 'DUPONT', maidenName: 'Maury', sex: 'F' }],
      ['v', { given: 'Pierre', surname: 'Lacoste', sex: 'F' }],
    ]);
    assert.deepEqual(candidatesFor({ given: 'Pierre', surname: 'Lacoste', sex: 'M' }, people, ['y']), ['y', 'x']);
    assert.deepEqual(candidatesFor({ given: 'Jeanne', surname: 'Mauri', sex: 'F' }, people), ['w'], 'nom de naissance, Mauri pour Maury');
    assert.deepEqual(candidatesFor({ given: 'Pierre', surname: '' }, people), []);
  });

  test('liens entre les personnes de l’acte ; un homonyme proche est proposé, un lointain laissé au choix', () => {
    const people = new Map([['p1', { given: 'Pierre', surname: 'Lacoste', sex: 'M' }], ['g1', { given: 'Jean', surname: 'Maury', sex: 'M' }]]);
    const list = proposals(cleanAct(BAPTISM), people, ['p1']);
    const [child, father, mother, godfather] = list;
    assert.equal(child.father, father.key);
    assert.equal(child.mother, mother.key);
    assert.equal(father.spouse, mother.key);
    assert.equal(father.match, 'p1', 'proche du document');
    assert.deepEqual(godfather.candidates, ['g1']);
    assert.equal(godfather.match, '', 'un homonyme lointain n’est pas choisi d’office');
    assert.equal(godfather.citeRole, 'witness');
    assert.equal(child.fact, 'birth');

    const wedding = proposals(cleanAct({ kind: 'marriage', date: '20 juin 1835', place: 'Hautefort', people: [
      { role: 'groom', given: 'Louis', surname: 'Maury' }, { role: 'bride', given: 'Marguerite', surname: 'Roux' },
      { role: 'brideFather', given: 'Antoine', surname: 'Roux', deceased: true },
    ] }));
    assert.equal(wedding[0].spouse, wedding[1].key);
    assert.deepEqual(wedding[1].union, { date: '20 juin 1835', place: 'Hautefort' });
    assert.equal(wedding[1].father, wedding[2].key);
    assert.equal(wedding[2].facts.deceased, true);
    const death = proposals(cleanAct({ kind: 'death', people: [{ role: 'subject', given: 'Jean', surname: 'Roux' }, { role: 'spouse', given: 'Anne', surname: 'Roux' }] }));
    assert.equal(death[0].spouse, death[1].key);
    assert.equal(death[0].union, null);
  });

  test('texte donné au modèle : les lignes lues, puis la traduction ; borné', () => {
    assert.equal(actText([' L an mil ', '', 'sept cent'], 'Le 12 mars 1762'), 'L an mil\nsept cent\n\nEn français moderne : Le 12 mars 1762');
    assert.equal(actText(['a'.repeat(MAX_ACT_TEXT + 10)]).length, MAX_ACT_TEXT);
  });
});

describe('remplir les fiches : serveur local', () => {
  let dataDir;
  let srv;
  let url;
  const asked = [];
  before(async () => {
    dataDir = await mkdtemp(path.join(tmpdir(), 'lignee-act-'));
    const voice = { status: async () => ({}), extract: async (text) => { asked.push(text); return { act: cleanAct(BAPTISM) }; } };
    srv = createServer({ dataDir, voice });
    await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
    url = (rel) => `http://127.0.0.1:${srv.address().port}/${rel}`;
  });
  after(async () => {
    srv.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  test('POST d’un texte → l’acte ; entrées refusées ; autre site refusé', async () => {
    const r = await fetch(url('api/acts/extract'), { method: 'POST', body: JSON.stringify({ text: 'L an mil sept cent' }) });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).act.kind, 'baptism');
    assert.deepEqual(asked, ['L an mil sept cent']);
    assert.equal((await fetch(url('api/acts/extract'))).status, 405);
    assert.equal((await fetch(url('api/acts/extract'), { method: 'POST', body: '{' })).status, 400);
    assert.equal((await fetch(url('api/acts/extract'), { method: 'POST', body: '{"text":" "}' })).status, 400);
    const foreign = await fetch(url('api/acts/extract'), { method: 'POST', headers: { Origin: 'https://example.com' }, body: '{"text":"x"}' });
    assert.equal(foreign.status, 403);
    assert.equal(asked.length, 1);
  });

  test('sans modèle de langue : 503', async () => {
    const other = createServer({ dataDir, voice: { status: async () => ({}) } });
    await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
    const r = await fetch(`http://127.0.0.1:${other.address().port}/api/acts/extract`, { method: 'POST', body: '{"text":"x"}' });
    assert.equal(r.status, 503);
    other.close();
  });
});

describe('remplir les fiches : dans la fenêtre du document', () => {
  const nativeFetch = globalThis.fetch;
  after(() => { globalThis.fetch = nativeFetch; });

  test('bouton avec Ollama, propositions, accepter (fiche existante complétée, nouvelles fiches reliées), rejeter, annuler', async () => {
    const { S } = await import('../js/state.js');
    const reading = await import('../js/ui/reading.js');
    const fillUi = await import('../js/ui/act-fill.js');
    const { acceptFill } = await import('../js/actions/act-fill.js');
    const { undo } = await import('../js/actions/view.js');
    const { resetVoiceEngines } = await import('../js/services/voice.js');
    const { checkFill, canFill } = await import('../js/services/act-fill.js');
    const { P, unionIdBetween } = await import('../js/model/people.js');
    resetApp();
    resetVoiceEngines();
    const sent = [];
    let answer = { act: BAPTISM };
    globalThis.fetch = async (u, init) => {
      if (String(u) === 'api/voice') return new Response('{"listen":false,"understand":true}', { headers: { 'Content-Type': 'application/json' } });
      if (String(u) === 'api/acts/extract') {
        sent.push(JSON.parse(init.body).text);
        return answer ? new Response(JSON.stringify(answer)) : new Response('Ollama indisponible', { status: 503 });
      }
      return new Response('{}');
    };
    const lines = [{ box: [0, 0, 1, 0.1], text: 'L an mil sept cent soixante deux', conf: 0.9 }];
    loadTree([
      person('p1', { given: 'Pierre', surname: 'Lacoste', sex: 'M', occupation: 'tisserand', citations: [{ id: 'c1', source: 'S1', fact: '' }] }),
      person('g1', { given: 'Jean', surname: 'Maury', sex: 'M' }),
    ]);
    S.sources = new Map([['S1', { kind: 'baptism', title: 'Baptême de Marie', photo: 'photos/Bapteme.jpg', text: { of: 'photos/Bapteme.jpg', model: 'm', lines } }]]);
    S.mode = 'local';
    assert.equal(await checkFill(), false, 'sans serveur local, pas de modèle');
    S.mode = 'file';
    S.tree = 'arbre';
    S.focus = 'p1';
    assert.equal(await checkFill(), true);
    assert.equal(canFill(), true);

    reading.openReading('S1');
    const card = () => document.getElementById('readCard').innerHTML;
    assert.match(card(), /data-act="fill-run">Remplir les fiches/);
    assert.equal(fillUi.fillButton('S2'), '', 'un document sans texte');

    // Le serveur échoue : le message, puis on recommence
    answer = null;
    await fillUi.runFill('S1');
    assert.match(card(), /Ollama indisponible/);
    answer = { act: BAPTISM };
    await fillUi.runFill('S1');
    assert.equal(sent.at(-1), 'L an mil sept cent soixante deux');
    assert.match(card(), /Acte de baptême, 12 mars 1762, Hautefort/);
    assert.match(card(), /<strong>Marie Lacoste<\/strong> <span class="fill-role">Personne de l’acte/);
    assert.match(card(), /Enfant de Pierre Lacoste et de Jeanne Mauri/);
    assert.match(card(), /<option value="p1" selected>/, 'le père, déjà cité par le document');
    assert.match(card(), /Accepter les 4 propositions/);
    assert.doesNotMatch(card(), /data-act="fill-run"/, 'le bouton laisse la place aux propositions');

    // Le parrain : rejeté, rien d’écrit
    fillUi.rejectProposal('a3');
    assert.match(card(), /Proposition rejetée/);
    assert.equal(S.people.size, 2);

    // Le père, fiche existante : complétée, sa profession différente notée
    await acceptFill(['a1']);
    const p1 = P('p1');
    assert.equal(p1.occupation, 'tisserand', 'une valeur déjà là est gardée');
    assert.equal(p1.birthDate, 'Vers 1722');
    assert.match(p1.notes, /D’après l’acte du 12 mars 1762 : Profession : laboureur/);
    assert.equal(p1.events[0].type, 'residence');
    assert.equal(p1.citations.filter((c) => c.source === 'S1').length, 1, 'déjà cité par le document : pas en double');
    assert.match(card(), /Enregistré dans la fiche de Pierre LACOSTE/);

    // L'enfant et la mère, nouvelles fiches, reliées entre elles et au père
    fillUi.setFillMatch('a2', 'inconnu');
    await acceptFill();
    const child = [...S.people].find(([, p]) => p.given === 'Marie');
    const mother = [...S.people].find(([, p]) => p.given === 'Jeanne');
    assert.ok(child && mother);
    assert.equal(child[1].fatherId, 'p1');
    assert.equal(child[1].motherId, mother[0]);
    assert.equal(child[1].birthDate, '11 Mars 1762');
    assert.equal(child[1].events[0].type, 'baptism');
    assert.equal(child[1].citations[0].fact, 'birth');
    assert.equal(mother[1].citations[0].role, 'mother');
    assert.ok(unionIdBetween('p1', mother[0]), 'les parents unis');
    assert.equal(S.people.size, 4);
    assert.doesNotMatch(card(), /data-act="fill-accept"/, 'plus rien à accepter');

    // Ctrl+Z : l'enfant et la mère disparaissent, leurs propositions reviennent
    await undo();
    assert.equal(S.people.size, 2);
    assert.match(card(), /data-act="fill-accept" data-key="a0"/);
    await undo();
    assert.equal(P('p1').occupation, 'tisserand');
    assert.equal(P('p1').notes || '', '');

    // Un formulaire ouvert : rien d'écrit
    S.edit = { id: 'p1' };
    await acceptFill(['a0']);
    assert.equal(S.people.size, 2);
    S.edit = null;

    fillUi.closeFill();
    assert.doesNotMatch(card(), /rd-fill"/);
    reading.closeReading();
    assert.equal(fillUi.fillState(), null);
    S.mode = 'local';
  });

  test('mariage : les deux époux acceptés, le document va à leur union', async () => {
    const { S } = await import('../js/state.js');
    const reading = await import('../js/ui/reading.js');
    const fillUi = await import('../js/ui/act-fill.js');
    const { acceptFill } = await import('../js/actions/act-fill.js');
    const { unionIdBetween } = await import('../js/model/people.js');
    resetApp();
    globalThis.fetch = async (u) => {
      if (String(u) === 'api/voice') return new Response('{"understand":true}', { headers: { 'Content-Type': 'application/json' } });
      if (String(u) === 'api/acts/extract') {
        return new Response(JSON.stringify({ act: { kind: 'marriage', date: '20 juin 1835', place: 'Hautefort', people: [
          { role: 'groom', given: 'Louis', surname: 'Maury', age: '25 ans' }, { role: 'bride', given: 'Marguerite', surname: 'Roux' },
        ] } }));
      }
      return new Response('{}');
    };
    loadTree([person('m', { given: 'Louis', surname: 'Maury', sex: 'M', birthDate: '1810' })]);
    S.sources = new Map([['S9', { kind: 'marriage', photo: 'photos/Mariage.jpg', note: 'En français moderne : Le 20 juin 1835, mariage de Louis Maury et Marguerite Roux.' }]]);
    S.mode = 'file';
    S.focus = 'm';
    reading.openReading('S9');
    await fillUi.runFill('S9');
    assert.equal(fillUi.fillState().items[0].match, 'm', 'la personne au centre');
    await acceptFill(['a0']);
    assert.equal(S.people.get('m').citations.at(-1).fact, '', 'sans l’épouse : cité sur la fiche');
    assert.match(S.people.get('m').notes, /Date de naissance : vers 1810/, 'l’âge diffère de la date connue');
    await acceptFill(['a1']);
    const bride = [...S.people].find(([, p]) => p.given === 'Marguerite')[0];
    const uid = unionIdBetween('m', bride);
    const u = S.unions.get(uid);
    assert.equal(u.date, '20 Juin 1835');
    assert.equal(u.place, 'Hautefort');
    assert.equal(u.type, 'married');
    assert.equal(u.citations[0].source, 'S9');
    assert.equal((S.people.get('m').citations || []).filter((c) => c.source === 'S9').length, 0, 'l’union le cite à sa place');
    reading.closeReading();
    S.mode = 'local';
  });
});
