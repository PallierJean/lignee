import assert from 'node:assert/strict';
import { test } from 'node:test';
import { S } from '../js/state.js';
import { loadTree, person } from './helpers.js';
import { personCard, cardPlace, onPersonPeekOver, hidePersonPeek } from '../js/ui/person-peek.js';

test('fiche au survol : dates, lieux, profession, parents, unions, enfants', () => {
  loadTree([
    person('p', { given: 'Paul', surname: 'Roux', sex: 'M' }),
    person('a', { given: 'Anne', surname: 'Roux', sex: 'F', birthDate: '04/07/1961', birthPlace: 'Tulle (19)', occupation: 'Institutrice', fatherId: 'p' }),
    person('c', { given: 'Léa', surname: 'Roux', motherId: 'a' }),
  ]);
  const html = personCard('a');
  assert.match(html, /<b>Anne ROUX<\/b>/);
  assert.match(html, /°<\/span>04 Juillet 1961, Tulle \(19\)/);
  assert.match(html, /Institutrice/);
  assert.match(html, /<dt>Parents<\/dt><dd>Paul ROUX<\/dd>/);
  assert.match(html, /<dt>Enfants<\/dt><dd>1<\/dd>/);
  assert.doesNotMatch(html, /†/, 'pas de décès connu : pas de ligne');
  assert.equal(personCard('inconnu'), '');
  assert.ok(S.people.size);
});

test('fiche au survol : à droite du lien, sinon à gauche ; dans la fenêtre', () => {
  const view = { w: 1000, h: 800 };
  assert.deepEqual(cardPlace({ left: 100, right: 300, top: 200 }, 250, view), { left: 310, top: 192 });
  assert.deepEqual(cardPlace({ left: 600, right: 900, top: 700 }, 250, view), { left: 290, top: 542 });
});

test('fiche au survol : pas sur l’éventail, qui a déjà sa bulle', async () => {
  loadTree([person('a', { given: 'Anne', surname: 'Roux' })]);
  const had = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
  const over = (dataset) => onPersonPeekOver({ closest: () => ({ dataset, getBoundingClientRect: () => ({ left: 0, right: 10, top: 0 }) }) });
  const shown = () => (document.getElementById('personPeek') || { classList: { contains: () => false } }).classList.contains('on');
  try {
    over({ act: 'person-open', id: 'a', sosa: '1' });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(shown(), false, 'secteur de l’éventail : sa propre bulle suffit');
    over({ act: 'person-open', id: 'a' });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(shown(), true, 'nom dans une liste : la fiche');
  } finally {
    hidePersonPeek();
    globalThis.matchMedia = had;
  }
});
