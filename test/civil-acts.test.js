import assert from 'node:assert/strict';
import { test, describe, beforeEach } from 'node:test';
import { S } from '../js/state.js';
import * as A from '../js/actions.js';
import { resetHistory } from '../js/services/history.js';
import { recordBirthAct, recordMarriageAct, hasBirthDocument, hasMarriageDocument, directLine } from '../js/model/civil-acts.js';
import { renderAnalysis, copyActs, resetActsHalls, pickActs, askedPatches, setActsMe, actsMe, findActsHall } from '../js/ui/analysis.js';
import { loadCommuneChanges } from '../js/model/communes.js';
import { resetTownHalls } from '../js/services/town-hall.js';
import { hasDeathDocument } from '../js/model/people.js';
import { loadTree, person, resetApp, html } from './helpers.js';

const NOW = new Date(2026, 10, 20);

describe('actes de naissance et de mariage à demander', () => {
  beforeEach(() => {
    resetApp();
    resetHistory();
    resetActsHalls();
  });

  test('naissance : date, commune en France, plus de 75 ans ; nom de naissance', () => {
    const rec = (fields) => recordBirthAct({ given: 'Marie Jeanne', surname: 'Durand', maidenName: 'Faure', sex: 'F', ...fields }, () => '87', NOW);
    assert.deepEqual(rec({ birthDate: '12/03/1900', birthPlace: 'Limoges' }), {
      type: 'birth', first: ['Marie', 'Jeanne'], last: 'Faure', married: 'Durand', sex: 'F',
      date: '19000312', dateText: '12/03/1900', place: { city: 'Limoges', dept: '87', country: '' }, certificate: '', record: true,
    });
    assert.equal(rec({ birthDate: '1951', birthPlace: 'Limoges' }), null, 'moins de 75 ans');
    assert.equal(rec({ birthDate: '1950', birthPlace: 'Limoges' }).date, '19500000', '75 ans passés');
    assert.ok(rec({ birthDate: '20/11/1951', birthPlace: 'Limoges' }), '75 ans ce jour');
    assert.equal(rec({ birthDate: '21/11/1951', birthPlace: 'Limoges' }), null, '75 ans demain');
    assert.equal(rec({ birthDate: 'vers 1900', birthPlace: 'Limoges' }), null, 'date incertaine');
    assert.equal(rec({ birthDate: '1900', birthPlace: 'Liège, Belgique' }), null, 'à l’étranger');
    assert.equal(rec({ birthDate: '1900', birthPlace: '' }), null, 'sans lieu');
  });

  test('mariage : les deux époux dans l’arbre, un mariage civil daté et situé', () => {
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', sex: 'M' }),
      person('b', { given: 'Anne', surname: 'Roux', maidenName: 'Petit', sex: 'F' }),
    ]);
    const u = (fields) => recordMarriageAct({ a: 'a', b: 'b', date: '04/05/1925', place: 'Tulle (19)', ...fields }, () => '', NOW);
    assert.deepEqual(u({ type: 'married' }), {
      type: 'marriage', first: ['Jean'], last: 'Roux', married: '', sex: 'M', spouseFirst: ['Anne'], spouseLast: 'Petit',
      date: '19250504', dateText: '04/05/1925', place: { city: 'Tulle', dept: '19', country: '' }, certificate: '', record: true,
    });
    assert.ok(u({}), 'sans type : un mariage');
    assert.equal(u({ type: 'pacs' }), null);
    assert.equal(u({ type: 'religious' }), null, 'le mariage religieux n’est pas en mairie');
    assert.equal(u({ b: 'x' }), null, 'époux absent');
    assert.equal(u({ date: '1960' }), null, 'moins de 75 ans');
  });

  test('déjà en main : la photo de l’acte dans une source', () => {
    loadTree([
      person('a', { given: 'Jean', sex: 'M', sources: [{ kind: 'birth', title: 'Acte', photo: 'data:image/png;base64,A' }] }),
      person('b', { given: 'Anne', sex: 'F', sources: [{ kind: 'marriage', title: 'Mariage', fact: 'union:u1', photo: 'data:image/png;base64,B' }] }),
      person('c', { given: 'Paul', sex: 'M', sources: [{ kind: 'birth', title: 'Acte sans photo' }] }),
    ], [{ id: 'u1', a: 'a', b: 'b', date: '1925', place: 'Tulle' }, { id: 'u2', a: 'a', b: 'c', date: '1930', place: 'Tulle' }]);
    assert.equal(hasBirthDocument(S.people.get('a')), true);
    assert.equal(hasBirthDocument(S.people.get('c')), false, 'sans photo');
    assert.equal(hasMarriageDocument('u1'), true, 'dans les sources d’un époux, pour cette union');
    assert.equal(hasMarriageDocument('u2'), false);
    // Un acte de naissance cité pour l'union (mariage noté en marge) n'est pas l'acte de mariage
    S.people.get('c').citations.push({ id: 'cx', source: S.people.get('a').citations[0].source, fact: 'union:u2' });
    assert.equal(hasMarriageDocument('u2'), false, 'la naissance mentionne le mariage, sans en être l’acte');
  });

  test('seul l’acte de la personne compte, pas celui d’un enfant où elle est citée', () => {
    const photo = 'data:image/png;base64,A';
    const cite = (source, fact = '', role) => ({ id: 'c' + source + fact + (role || ''), source, fact, ...(role ? { role } : {}) });
    S.sources = new Map([
      ['B', { id: 'B', kind: 'baptism', title: 'Baptême de Jean', photo }],
      ['D', { id: 'D', kind: 'death', title: 'Décès de Jean', photo }],
      ['O', { id: 'O', kind: 'baptism', title: 'Baptême ancien', photo }],
    ]);
    S.people = new Map([
      ['enfant', person('enfant', { citations: [cite('B', 'birth'), cite('D', 'death')] })],
      ['pere', person('pere', { citations: [cite('B'), cite('D', '', 'father')] })],
      ['mere', person('mere', { citations: [cite('B', 'birth', 'mother')] })],
      ['seul', person('seul', { citations: [cite('O')] })],
    ]);
    const P = (id) => S.people.get(id);
    assert.equal(hasBirthDocument(P('enfant')), true, 'son baptême');
    assert.equal(hasBirthDocument(P('pere')), false, 'cité sans rôle sur le baptême de son fils');
    assert.equal(hasBirthDocument(P('mere')), false, 'citée comme mère');
    assert.equal(hasBirthDocument(P('seul')), true, 'un baptême sans fait cité, dont il est le seul sujet');
    assert.equal(hasDeathDocument(P('enfant')), true);
    assert.equal(hasDeathDocument(P('pere')), false, 'cité comme père sur le décès de son fils');
  });

  test('moins de 75 ans : seulement votre fiche et vos ancêtres directs, et leurs mariages', async () => {
    S.mode = 'local';
    const tree = () => loadTree([
      person('g1', { given: 'Jean', surname: 'Roux', sex: 'M', birthDate: '10/05/1920', birthPlace: 'Tulle (19)' }),
      person('g2', { given: 'Anne', surname: 'Roux', maidenName: 'Petit', sex: 'F', birthDate: '11/11/1956', birthPlace: 'Tulle (19)' }),
      person('c', { given: 'Marc', surname: 'Roux', sex: 'M', birthDate: '03/02/1961', birthPlace: 'Limoges (87)', fatherId: 'g1', motherId: 'g2' }),
      person('o', { given: 'Luc', surname: 'Roux', sex: 'M', birthDate: '1958', birthPlace: 'Limoges (87)', fatherId: 'g1', motherId: 'g2' }),
      person('m', { given: 'Léa', surname: 'Roux', sex: 'F', birthDate: '01/06/1990', birthPlace: 'Limoges (87)', fatherId: 'c' }),
      person('w', { given: 'Zoé', surname: 'Roux', maidenName: 'Blanc', sex: 'F' }),
    ], [
      { id: 'u1', a: 'g1', b: 'g2', type: 'married', date: '11/05/1955', place: 'Tulle (19)' },
      { id: 'u2', a: 'o', b: 'w', type: 'married', date: '1985', place: 'Limoges (87)' },
    ]);
    tree();
    assert.deepEqual([...directLine('m')].sort(), ['c', 'g1', 'g2', 'm']);
    assert.equal(directLine('inconnu').size, 0);
    assert.equal(recordMarriageAct(S.unions.get('u1'), () => '', NOW), null, 'moins de 75 ans : personne');
    assert.equal(recordMarriageAct(S.unions.get('u1'), () => '', NOW, true).recent, true, 'pour la famille : marqué récent');
    assert.equal(recordBirthAct(S.people.get('g1'), () => '', NOW, true).recent, undefined, 'plus de 75 ans : pas marqué');

    A.setTab('analysis');
    A.setAnalysisView('acts');
    await loadCommuneChanges();
    pickActs('birth', 'todo');
    let out = html('paneAnalysis');
    assert.match(out, /<label for="actsMe">Vous dans l’arbre<\/label>/);
    assert.match(out, /Choisissez votre fiche/);
    assert.doesNotMatch(out, /Marc ROUX|réservé à la famille/, 'sans votre fiche : rien de récent');

    setActsMe('m');
    assert.equal(actsMe(), 'm');
    assert.deepEqual(JSON.parse(localStorage.getItem('lignee.me.v1')), { [S.tree]: 'm' }, 'gardée pour cet arbre');
    out = html('paneAnalysis');
    assert.match(out, /id="actsMe"[^>]*value="Léa ROUX"/);
    assert.match(out, /de votre fiche et de vos 3 ancêtres directs/);
    assert.match(out, /Marc ROUX<\/button><\/span><small>naissance le 03 Février 1961<\/small><small class="at-recent"[^>]*>moins de 75 ans · réservé à la famille/);
    assert.match(out, /Léa ROUX/, 'votre propre acte');
    assert.match(out, /Anne ROUX/, 'grand-mère née en 1956');
    assert.doesNotMatch(out, /Luc ROUX/, 'un oncle : pas votre ancêtre');

    pickActs('marriage', 'todo');
    out = html('paneAnalysis');
    assert.match(out, /mariage le 11 Mai 1955<\/small><small class="at-recent"/, 'le mariage de vos grands-parents');
    assert.match(out, /mariage en 1985<\/small><small class="at-recent wider"[^>]*>moins de 75 ans · hors famille directe : la mairie peut refuser/, 'le mariage d’un oncle : proposé, refus possible');

    // Le courriel préparé dit que vous en descendez
    const fetchWas = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ results: [{ nom: 'Mairie - Tulle', adresse_courriel: 'etat-civil@tulle.fr' }] }) });
    try {
      resetTownHalls();
      await findActsHall(0);
      const mail = decodeURIComponent(html('paneAnalysis').match(/href="(mailto:[^"]+)"/)[1].replace(/&amp;/g, '&'));
      assert.match(mail, /Certains de ces actes ont moins de 75 ans : je descends directement des personnes concernées/);
      assert.doesNotMatch(mail, /ne concernent pas ma famille directe/, 'Tulle : seulement la lignée directe');

      // Hors lignée directe : le lien de parenté, et le refus possible avec un extrait sans filiation
      await findActsHall(1);
      const other = decodeURIComponent([...html('paneAnalysis').matchAll(/href="(mailto:[^"]+)"/g)].at(-1)[1].replace(/&amp;/g, '&'));
      assert.match(other, /ne concernent pas ma famille directe\. Je les demande dans le cadre de recherches généalogiques, pour retracer l’histoire de ma famille \(je suis Léa ROUX\)/);
      assert.match(other, /- Mariage de Roux Luc et de Blanc Zoé : Luc ROUX est l’oncle de Léa ROUX\./);
      assert.match(other, /vous pouvez donc refuser ma demande\. Dans ce cas, un extrait sans filiation/);
      assert.doesNotMatch(other, /je descends directement/);
    } finally {
      globalThis.fetch = fetchWas;
      resetTownHalls();
    }

    setActsMe('');
    assert.equal(actsMe(), '');
    assert.match(html('paneAnalysis'), /11 Mai 1955<\/small><small class="at-recent wider"/, 'fiche retirée : le lien n’est plus connu, refus possible');
  });

  test('vue Actes : naissances et mariages par mairie, copiés, suivis dans la fiche ou l’union', async () => {
    S.mode = 'local'; // naissances et mariages : sans l'INSEE
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', sex: 'M', birthDate: '02/01/1900', birthPlace: 'Tulle (19)' }),
      person('b', { given: 'Anne', surname: 'Roux', maidenName: 'Petit', sex: 'F', birthDate: '1902', birthPlace: 'Limoges (87)' }),
      person('c', { given: 'Paul', surname: 'Roux', sex: 'M', birthDate: '1990', birthPlace: 'Tulle (19)' }),
    ], [{ id: 'u1', a: 'a', b: 'b', type: 'married', date: '04/05/1925', place: 'Tulle (19)' }]);
    A.setTab('analysis');
    A.setAnalysisView('acts');
    await loadCommuneChanges();
    pickActs('birth', 'todo');
    let out = html('paneAnalysis');
    // Le récapitulatif : chaque type, ce qui reste à demander, en attente, reçu
    assert.match(out, /<h3>Où en sont mes demandes<\/h3>/);
    assert.match(out, /data-type="death" data-status="todo" aria-pressed="false" aria-label="Décès, à demander : 0"><span class="ar-n">0<\/span>/);
    assert.match(out, /data-type="birth" data-status="todo" aria-pressed="true" aria-label="Naissances, à demander : 2"><span class="ar-n">2<\/span>/);
    assert.match(out, /data-type="marriage" data-status="todo" aria-pressed="false" aria-label="Mariages, à demander : 1">/);
    assert.match(out, /<h3>Naissances à demander <span class="n">2<\/span><\/h3><span class="acts-sub">à 2 destinataires<\/span>/);
    assert.doesNotMatch(out, /ar-notice|ar-fresh/, 'sans l’INSEE : pas de rappel');
    assert.match(out, /Jean ROUX<\/button><\/span><small>naissance le 02 Janvier 1900<\/small>/);
    assert.doesNotMatch(out, /Paul ROUX/, 'moins de 75 ans');
    let copied = null;
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (x) => { copied = x; } } }, configurable: true });
    await copyActs();
    assert.match(copied, /Mairie de Tulle \(19\)\n- Roux Jean, né\(e\) le 02 Janvier 1900 \(numéro d’acte inconnu\)/);
    assert.match(copied, /Mairie de Limoges \(87\)\n- Petit Anne \(épouse Roux\), né\(e\) en 1902 \(numéro d’acte inconnu\)/);

    // Déjà demandé : dans la fiche, à part de l'acte de décès
    await A.setActRequests(askedPatches(0)); // Tulle (19), avant Limoges (87)
    assert.match(S.people.get('a').birthActAsked, /^\d{2}\/\d{2}\/\d{4}$/);
    assert.equal(S.people.get('b').birthActAsked, undefined);
    assert.equal(S.people.get('a').actAsked, undefined, 'l’acte de décès reste à part');

    out = html('paneAnalysis');
    assert.doesNotMatch(out, /Jean ROUX/, 'demandé : plus dans la liste à demander');
    assert.match(out, /data-type="birth" data-status="waiting" aria-pressed="false" aria-label="Naissances, en attente : 1">/);
    pickActs('birth', 'waiting');
    assert.match(html('paneAnalysis'), /<h3>Naissances en attente de réponse <span class="n">1<\/span><\/h3>.*Jean ROUX/s);

    pickActs('marriage', 'todo');
    out = html('paneAnalysis');
    assert.match(out, /Jean ROUX<\/button> & <button[^>]*>Anne ROUX<\/button><\/span><small>mariage le 04 Mai 1925<\/small>/);
    await copyActs();
    assert.equal(copied, 'Mairie de Tulle (19)\n- Mariage de Roux Jean et de Petit Anne, le 04 Mai 1925 (numéro d’acte inconnu)');
    await A.setActRequests(askedPatches(0));
    assert.match(S.unions.get('u1').actAsked, /^\d{2}\/\d{2}\/\d{4}$/, 'gardé dans l’union');
    assert.match(html('paneAnalysis'), /Rien à demander pour l’instant/);
    pickActs('marriage', 'waiting');
    assert.match(html('paneAnalysis'), /acts-town done/);
    await A.undo();
    assert.equal(S.unions.get('u1').actAsked, undefined);

    // Reçus : la photo de l'acte dans une source de la fiche
    S.sources.set('N1', { id: 'N1', kind: 'birth', title: 'Acte n° 3', photo: 'data:image/png;base64,A' });
    S.people.get('b').citations = [{ id: 'cN1', source: 'N1', fact: 'birth' }];
    pickActs('birth', 'received');
    out = html('paneAnalysis');
    assert.match(out, /aria-label="Naissances, reçus : 1"/);
    assert.match(out, /<h3>Actes de naissance reçus <span class="n">1<\/span><\/h3>/);
    assert.match(out, /<ul class="acts-got"><li><img class="ag-pic zoomable"[^>]*data-act="photo-zoom"><div class="at-who"><span class="at-names"><button[^>]*>Anne ROUX<\/button><\/span><small>Acte n° 3 · en 1902 · Limoges \(87\)<\/small>/);
    pickActs('marriage', 'received');
    assert.match(html('paneAnalysis'), /Aucun acte reçu pour l’instant/);
    pickActs('death', 'todo');
  });
});
