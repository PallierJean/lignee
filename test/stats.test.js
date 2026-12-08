import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import { S } from '../js/state.js';
import { treeStats, agePyramid, lifeByGeneration, namesByCentury, niceTicks } from '../js/model/stats.js';
import { loadTree, person } from './helpers.js';

describe('statistiques', () => {
  test('noms, lieux, longévité, générations, complétude', () => {
    loadTree([
      person('gp', { surname: 'Martin', sex: 'M', birthDate: '01/06/1900', deathDate: '01/05/1980', birthPlace: 'Lyon' }),
      person('gm', { surname: 'Martin', maidenName: 'Roux', sex: 'F', birthDate: '1902', deathDate: '1992', birthPlace: 'lyon' }),
      person('p', { surname: 'Martin', sex: 'M', fatherId: 'gp', motherId: 'gm', birthDate: '1930', deathDate: 'avant 1990' }),
      person('c', { surname: 'Martin', sex: 'F', fatherId: 'p' }),
    ]);
    S.focus = 'c';
    const st = treeStats();
    assert.deepEqual(st.surnames, [{ name: 'MARTIN', n: 3 }, { name: 'ROUX', n: 1 }]);
    assert.deepEqual(st.places, [{ name: 'Lyon', n: 2 }]);
    assert.equal(st.longevity.n, 2);
    assert.equal(st.longevity.all, (79 + 90) / 2);
    assert.deepEqual(st.longevity.oldest, { id: 'gm', age: 90 });
    assert.deepEqual(st.generations.map((g) => [g.gen, g.people]), [[1, 2], [2, 1], [3, 1]]);
    assert.deepEqual(st.completeness.map((r) => [r.gen, r.found, r.expected]), [[1, 1, 2], [2, 2, 4]]);
  });

  test('pyramide des âges au décès, longévité par génération, prénoms par siècle', () => {
    loadTree([
      person('a', { given: 'Anatole Jules', surname: 'Fictif', sex: 'M', birthDate: '1801', deathDate: '1865' }),
      person('b', { given: 'Berthe', surname: 'Fictif', sex: 'F', birthDate: '1805', deathDate: '1890' }),
      person('c', { given: 'Anatole', surname: 'Fictif', sex: 'M', fatherId: 'a', motherId: 'b', birthDate: '1830', deathDate: '1838' }),
      person('d', { given: 'Céleste', surname: 'Fictif', sex: 'F', fatherId: 'a', motherId: 'b', birthDate: '1902', deathDate: 'avant 1990' }),
      person('e', { given: 'Dom', surname: 'Fictif', sex: 'U', birthDate: '1900', deathDate: '1950' }),
      person('f', { given: 'Berthe', sex: 'F', birthDate: '1910' }),
    ]);
    const pyr = agePyramid();
    assert.equal(pyr.bands.length, 9, 'from 0–9 up to the 80–89 band');
    assert.deepEqual(pyr.bands[0], { from: 0, to: 9, M: 1, F: 0 });
    assert.deepEqual([pyr.bands[6].M, pyr.bands[8].F], [1, 1]);
    assert.equal(pyr.other, 1, 'unknown sex apart');
    assert.deepEqual(agePyramid(new Map()), { bands: [], other: 0 });

    const gens = new Map([['a', 0], ['b', 0], ['c', 1], ['d', 1], ['f', 2]]);
    assert.deepEqual(lifeByGeneration(gens), [
      { gen: 1, n: 2, all: (64 + 85) / 2, M: 64, F: 85 },
      { gen: 2, n: 1, all: 8, M: 8, F: null },
      { gen: 3, n: 0, all: null, M: null, F: null },
    ]);

    const names = namesByCentury();
    assert.deepEqual(names.map((c) => c.from), [1800, 1900]);
    assert.deepEqual(names[0].M, [{ name: 'Anatole', n: 2 }], 'first given name only, variants merged');
    assert.deepEqual(names[1].F.map((r) => r.name), ['Berthe', 'Céleste']);
    assert.deepEqual(names[1].M, [], 'unknown sex left out');
    assert.equal(namesByCentury(S.people, 1)[1].F.length, 1);
  });

  test('graduations rondes d’un axe', () => {
    assert.deepEqual(niceTicks(0), [0, 1]);
    assert.deepEqual(niceTicks(3), [0, 1, 2, 3]);
    assert.deepEqual(niceTicks(13), [0, 5, 10, 15]);
    assert.deepEqual(niceTicks(97), [0, 25, 50, 75, 100]);
    assert.deepEqual(niceTicks(1234), [0, 500, 1000, 1500]);
  });

  test('un arbre à boucle ne bloque pas le calcul', () => {
    loadTree([person('a', { fatherId: 'b', motherId: 'b2' }), person('b', { fatherId: 'a' }), person('b2', { motherId: 'a' })]);
    S.focus = 'a';
    assert.ok(treeStats().completeness.length <= 30);
  });
});
