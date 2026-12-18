import assert from 'node:assert/strict';
import { test, describe, beforeEach } from 'node:test';
import { S } from '../js/state.js';
import { lifeOf } from '../js/model/timeline.js';
import { noteFlags, notesGaps, toCheckOf, checkedPatches } from '../js/model/sources.js';
import { recordHTML, actsHTML, toCheckHTML, lifeHTML, sourcesHTML } from '../js/ui/record.js';
import { loadTree, person, resetApp } from './helpers.js';

const IMG = 'data:image/png;base64,A';

/** A small family: Paul and Lucie married, two children; documents of Paul. */
function family() {
  loadTree([
    person('p', {
      given: 'Paul', surname: 'Verdier', sex: 'M', birthDate: '1850-03-02', birthPlace: 'Tulle (19)', deathDate: '1920-11-04', deceased: true,
      events: [{ id: 'e1', type: 'census', date: '1906' }],
      notes: 'Homme de la terre.\nActe de baptême (1850) : la mère y est nommée Lucie, et non Lucienne.',
      citations: [{ id: 'c1', source: 'S1', fact: 'birth' }, { id: 'c2', source: 'S2', fact: 'death' }, { id: 'c3', source: 'S3' }],
    }),
    person('l', { given: 'Lucie', surname: 'Verdier', maidenName: 'Aubert', sex: 'F', birthDate: '1852' }),
    person('k1', { given: 'Jeanne', surname: 'Verdier', sex: 'F', birthDate: '1876-01-05', fatherId: 'p', motherId: 'l' }),
    person('k2', { given: 'Louis', surname: 'Verdier', sex: 'M', birthDate: '1875-12-20', fatherId: 'p', motherId: 'l' }),
  ], [{ id: 'u', a: 'p', b: 'l', date: '1875-06-01', type: 'marriage' }]);
  S.sources = new Map([
    ['S1', { kind: 'baptism', title: 'Baptême', photo: IMG, note: 'AD 19, vue 4\nEn français moderne : Paul est baptisé.\nÀ noter : la mère y est nommée Lucie, et non Lucienne.',
      text: { of: IMG, lines: [{ box: [0, 0, 1, 1], text: 'Paul', conf: 0.9 }] } }],
    ['S2', { kind: 'death', title: 'Décès', photo: 'data:image/png;base64,B', note: 'À noter : âge donné de 72 ans.' }],
    ['S3', { kind: 'census', title: 'Recensement', note: 'Liste nominative' }],
  ]);
}

describe('fiche : vie, actes et écarts', () => {
  beforeEach(() => {
    resetApp();
    family();
  });

  test('la vie de la personne, dans l’ordre : naissance, union, enfants, événements, décès', () => {
    const rows = lifeOf('p');
    assert.deepEqual(rows.map((r) => r.kind), ['birth', 'union', 'child', 'child', 'event', 'death']);
    assert.equal(rows[2].id, 'k2', 'dans la même année : par date');
    assert.match(rows[1].label, /Lucie VERDIER/);
    assert.equal(rows[1].id, 'l');
    assert.deepEqual(lifeOf('nobody'), []);
  });

  test('les lignes « À noter » d’une note, et les écarts des notes de la fiche', () => {
    assert.deepEqual(noteFlags('vue 3\nÀ noter : rature.\nà noter : âge faux'), ['rature.', 'âge faux']);
    assert.deepEqual(noteFlags(''), []);
    assert.deepEqual(notesGaps('Gentil.\nActe de mariage : témoin oublié\nSon âge au lieu de celui du père\nÀ noter : surnom'),
      ['Son âge au lieu de celui du père', 'surnom'], 'une ligne qui cite un acte sans écart n’est pas à vérifier');
    assert.deepEqual(notesGaps('Rapprochement INSEE écarté : homonyme.\nDeux écarts de date.\nVérifié : né le 2 et non le 3.'),
      ['Deux écarts de date.'], '« écarté » n’est pas un écart ; une ligne vérifiée non plus');
  });

  test('traité : la ligne devient « Vérifié : … » dans l’acte et dans la fiche, et sort du cadre', () => {
    const [copied, own] = toCheckOf('p');
    const patches = checkedPatches('p', copied);
    assert.deepEqual(patches.map((x) => x.collection + ':' + x.id), ['sources:S1', 'people:p']);
    assert.equal(patches[0].patch.note, 'AD 19, vue 4\nEn français moderne : Paul est baptisé.\nVérifié : la mère y est nommée Lucie, et non Lucienne.');
    assert.equal(patches[1].patch.notes, 'Homme de la terre.\nVérifié : Acte de baptême (1850) : la mère y est nommée Lucie, et non Lucienne.');
    for (const { collection, id, patch } of patches) Object.assign((collection === 'people' ? S.people : S.sources).get(id), patch);
    assert.deepEqual(toCheckOf('p'), [own], 'il ne reste que l’autre remarque');
    assert.deepEqual(checkedPatches('p', own), [{ collection: 'sources', id: 'S2', patch: { note: 'Vérifié : âge donné de 72 ans.' } }]);
    assert.deepEqual(checkedPatches('p', copied), [], 'déjà traitée : rien');
    assert.deepEqual(checkedPatches('nobody', own), []);
  });

  test('à vérifier : les écarts de la fiche, une remarque recopiée une fois, avec son acte', () => {
    const items = toCheckOf('p');
    assert.equal(items.length, 2);
    assert.equal(items[0].source, 'S1', 'la remarque recopiée dans les notes rattachée à son acte');
    assert.match(items[0].text, /^Acte de baptême/);
    assert.deepEqual(items[1], { text: 'âge donné de 72 ans.', source: 'S2', title: 'Décès' });
    assert.deepEqual(toCheckOf('l'), []);
    assert.deepEqual(toCheckOf('nobody'), []);
    const html = toCheckHTML('p');
    assert.match(html, /<aside class="rec-check"/);
    assert.match(html, /data-act="read-open" data-source="S1"/);
    S.canWrite = true;
    assert.match(toCheckHTML('p'), /data-act="check-done" data-id="p" data-i="1"[^>]*>✓ Traité<\/button>/);
    S.canWrite = false;
    assert.doesNotMatch(toCheckHTML('p'), /check-done/, 'arbre en lecture seule : pas de bouton');
    assert.equal(toCheckHTML('l'), '');
  });

  test('les actes en vignettes ouvrent la lecture ; texte lu et moderne signalés', () => {
    const html = actsHTML('p');
    assert.equal(html.match(/class="act-th"/g).length, 2, 'les documents sans image n’ont pas de vignette');
    assert.match(html, /<button class="act-th" type="button" data-act="read-open" data-source="S1" data-back="0"/);
    assert.match(html, /texte lu<\/span><span class="act-mk">texte moderne/);
    assert.doesNotMatch(html.split('data-source="S2"')[1], /act-mk/);
    assert.doesNotMatch(sourcesHTML('p', { pics: false }), /src-doc/);
    assert.match(sourcesHTML('p'), /src-doc/, 'ailleurs, les images restent à côté');
    // No document: no thumbnails
    S.people.get('l').citations = [];
    assert.equal(actsHTML('l'), '');
  });

  test('la fiche : bandeau, à vérifier, frise de la vie et vignettes', () => {
    const html = recordHTML('p');
    assert.match(html, /<header class="record-head rec-band" data-rj="facts">/);
    assert.match(html, /<span class="rec-years">1850 – 1920<\/span>/);
    assert.match(html, /class="rec-vitals"><li><span class="rv-s"[^>]*>°/);
    assert.match(html, /data-act="archives-open" data-place="Tulle \(19\)"/);
    assert.match(html, /class="rec-age dead">Âge au décès · <b>[^<]*70 ans<\/b>/);
    assert.match(html, /class="rec-check"/);
    assert.match(html, /class="rel rec-life" data-rj="life"/);
    assert.match(html, /data-act="rec-jump" data-to="life"/);
    assert.match(html, /data-act="time-open"/);
    assert.match(html, /class="acts"/);
    assert.match(lifeHTML('p'), /<button class="link" type="button" data-act="focus" data-id="k1">/);
    assert.match(lifeHTML('p'), /à 25 ans/);
    // Someone barely known: no strip, no death line, no callout
    const little = recordHTML('k1');
    assert.doesNotMatch(little, /rec-life|rec-check|rv-s" title="Décès/);
  });
});
