import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRepublican, toGregorian, republicanSpan, republicanText, complementaryDays, roman, withoutEquivalent,
} from '../js/utils/republican.js';

const iso = (g) => `${g.y}-${String(g.m).padStart(2, '0')}-${String(g.d).padStart(2, '0')}`;

describe('calendrier républicain : conversion', () => {
  // Concordances connues (table des 1er vendémiaire et dates historiques)
  for (const [text, gregorian] of [
    ['1 vendémiaire an I', '1792-09-22'],
    ['1 vendémiaire an II', '1793-09-22'],
    ['1 vendémiaire an III', '1794-09-22'],
    ['1 vendémiaire an IV', '1795-09-23'],
    ['1 vendémiaire an V', '1796-09-22'],
    ['1 vendémiaire an VI', '1797-09-22'],
    ['1 vendémiaire an VII', '1798-09-22'],
    ['1 vendémiaire an VIII', '1799-09-23'],
    ['1 vendémiaire an IX', '1800-09-23'],
    ['1 vendémiaire an X', '1801-09-23'],
    ['1 vendémiaire an XI', '1802-09-23'],
    ['1 vendémiaire an XII', '1803-09-24'],
    ['1 vendémiaire an XIII', '1804-09-23'],
    ['1 vendémiaire an XIV', '1805-09-23'],
    ['12 vendémiaire an III', '1794-10-03'],
    ['3 frimaire an 2', '1793-11-23'],
    ['1 pluviôse an II', '1794-01-20'],
    ['9 thermidor an II', '1794-07-27'],
    ['13 vendémiaire an IV', '1795-10-05'],
    ['18 fructidor an V', '1797-09-04'],
    ['18 brumaire an VIII', '1799-11-09'],
    ['30 ventôse an XII', '1804-03-21'],
    ['11 frimaire an XIV', '1805-12-02'],
    ['10 nivôse an XIV', '1805-12-31'],
    ['1er jour complémentaire de l’an IV', '1796-09-17'],
    ['5e jour complémentaire an II', '1794-09-21'],
    ['6e jour complémentaire an III', '1795-09-22'],
    ['jour de la révolution an XI', '1803-09-23'],
    ['30 fructidor an VII', '1799-09-16'],
  ]) {
    test(`${text} = ${gregorian}`, () => {
      const r = parseRepublican(text);
      assert.equal(iso(toGregorian(r.y, r.m, r.d)), gregorian);
    });
  }

  test('chaque année va du 1er vendémiaire au dernier jour complémentaire, la veille du suivant', () => {
    for (let y = 1; y < 14; y++) {
      const last = toGregorian(y, 13, complementaryDays(y));
      const next = toGregorian(y + 1, 1, 1);
      assert.equal(Date.UTC(next.y, next.m - 1, next.d) - Date.UTC(last.y, last.m - 1, last.d), 86400000, 'an ' + roman(y));
    }
    assert.deepEqual([3, 7, 11].map(complementaryDays), [6, 6, 6], 'années sextiles');
    assert.equal(complementaryDays(4), 5);
  });

  test('étendue d’un mois, d’une année, et de l’an XIV qui s’arrête au 10 nivôse', () => {
    assert.deepEqual(republicanSpan({ y: 3, m: 4 }), { lo: 17941221, hi: 17950119 });
    assert.deepEqual(republicanSpan({ y: 3 }), { lo: 17940922, hi: 17950922 });
    assert.deepEqual(republicanSpan({ y: 7, m: 13 }), { lo: 17990917, hi: 17990922 });
    assert.deepEqual(republicanSpan({ y: 14 }), { lo: 18050923, hi: 18051231 });
    assert.deepEqual(republicanSpan({ y: 14, m: 4 }), { lo: 18051222, hi: 18051231 });
  });
});

describe('calendrier républicain : lecture', () => {
  test('toutes les écritures d’une même date', () => {
    for (const s of ['12 vendémiaire an III', '12 Vendemiaire an iii', '12 VENDÉMIAIRE AN 3', '12 vend. an III',
      '12 vendémiaire de l’an III', "12 vendémiaire l'an trois", '12 vendémiaire an III de la République française',
      '12 vendémiaire an III (3 octobre 1794)', 'le 12 vendémiaire an III', '12 vendemaire an III']) {
      assert.deepEqual(parseRepublican(s), { y: 3, m: 1, d: 12 }, s);
    }
  });

  test('premier jour, jours complémentaires, sansculottides', () => {
    assert.deepEqual(parseRepublican('1er germinal an V'), { y: 5, m: 7, d: 1 });
    assert.deepEqual(parseRepublican('premier germinal an V'), { y: 5, m: 7, d: 1 });
    assert.deepEqual(parseRepublican('2e jour complémentaire an IX'), { y: 9, m: 13, d: 2 });
    assert.deepEqual(parseRepublican('3 sansculottide an II'), { y: 2, m: 13, d: 3 });
    assert.deepEqual(parseRepublican('4 compl. an X'), { y: 10, m: 13, d: 4 });
    assert.deepEqual(parseRepublican('fête du génie an VI'), { y: 6, m: 13, d: 2 });
    assert.deepEqual(parseRepublican('jours complémentaires an VII'), { y: 7, m: 13 });
  });

  test('mois seul, année seule, en anglais', () => {
    assert.deepEqual(parseRepublican('brumaire an VIII'), { y: 8, m: 2 });
    assert.deepEqual(parseRepublican('an XIV'), { y: 14 });
    assert.deepEqual(parseRepublican("l'an II"), { y: 2 });
    assert.deepEqual(parseRepublican('12 Vendémiaire year III'), { y: 3, m: 1, d: 12 });
  });

  test('dates qui n’existent pas', () => {
    for (const s of ['31 brumaire an II', '0 brumaire an II', '6e jour complémentaire an IV', 'an XX', 'an 15', 'an XV',
      '11 nivôse an XIV', 'pluviôse an XIV']) {
      assert.deepEqual(parseRepublican(s), { invalid: true }, s);
    }
  });

  test('ce qui n’est pas une date républicaine', () => {
    for (const s of ['', '12/03/1932', '12 mars 1932', 'un an de plus', 'an de grâce 1650', '12 ven an III', '12 an III',
      'octobre an III', 'le jour de l’an 1800', 'an 1794']) {
      assert.equal(parseRepublican(s), null, s);
    }
  });

  test('texte d’une date, l’équivalent écarté', () => {
    assert.equal(republicanText({ y: 3, m: 1, d: 12 }), '12 vendémiaire an III');
    assert.equal(republicanText({ y: 5, m: 7, d: 1 }), '1er germinal an V');
    assert.equal(republicanText({ y: 4, m: 13, d: 1 }), '1er jour complémentaire an IV');
    assert.equal(republicanText({ y: 4, m: 13, d: 3 }), '3e jour complémentaire an IV');
    assert.equal(republicanText({ y: 4, m: 13 }), 'jours complémentaires an IV');
    assert.equal(republicanText({ y: 8, m: 2 }), 'brumaire an VIII');
    assert.equal(republicanText({ y: 14 }), 'an XIV');
    assert.equal(withoutEquivalent('an III (du 22 septembre 1794 au 22 septembre 1795)'), 'an III');
    assert.equal(withoutEquivalent('an III (acte tardif)'), 'an III (acte tardif)');
  });
});
