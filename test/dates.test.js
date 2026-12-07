import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { yearOf, splitQualifier, shortDate, longDate, fullDate, dateParts, dateBounds, isImpossibleDate, tidyDate } from '../js/utils/dates.js';
import { setLang } from '../js/i18n.js';

afterEach(() => setLang('fr'));

describe('yearOf', () => {
  test('trouve l’année dans toutes les formes saisies', () => {
    assert.equal(yearOf('12/03/1932'), 1932);
    assert.equal(yearOf('03/1932'), 1932);
    assert.equal(yearOf('vers 1850'), 1850);
    assert.equal(yearOf('after 1790'), 1790);
  });
  test('null sans année', () => {
    assert.equal(yearOf(''), null);
    assert.equal(yearOf(undefined), null);
    assert.equal(yearOf('12/03'), null);
  });
});

describe('splitQualifier', () => {
  for (const [input, q] of [
    ['vers 1850', 'abt'], ['env. 1850', 'abt'], ['about 1850', 'abt'], ['circa 1850', 'abt'], ['~1850', 'abt'],
    ['avant 1901', 'bef'], ['av. 1901', 'bef'], ['before 1901', 'bef'], ['BEF 1901', 'bef'],
    ['après 1790', 'aft'], ['apres 1790', 'aft'], ['after 1790', 'aft'],
  ]) {
    test(`« ${input} » -> ${q}`, () => {
      const r = splitQualifier(input);
      assert.equal(r.q, q);
      assert.match(r.rest, /^\d{4}$/);
    });
  }
  test('sans préfixe', () => {
    assert.deepEqual(splitQualifier('  12/03/1932 '), { q: '', rest: '12/03/1932' });
    assert.deepEqual(splitQualifier(null), { q: '', rest: '' });
  });
});

describe('fullDate', () => {
  test('décompose jj/mm/aaaa', () => {
    assert.deepEqual(fullDate('5/3/1932'), { y: 1932, m: 3, d: 5 });
  });
  test('null pour une date partielle, précédée d’un préfixe ou impossible', () => {
    assert.equal(fullDate('03/1932'), null);
    assert.equal(fullDate('vers 1932'), null);
    assert.equal(fullDate('vers 12/03/1932'), null);
    assert.equal(fullDate('31/04/1932'), null);
  });
});

describe('dateParts et isImpossibleDate', () => {
  test('dates reconnues', () => {
    assert.deepEqual(dateParts('vers 12/03/1932'), { q: 'abt', y: 1932, m: 3, d: 12 });
    assert.deepEqual(dateParts('1er mars 1932'), { q: '', y: 1932, m: 3, d: 1 }, '« 1er » dit ou tapé');
    assert.deepEqual(dateParts('03/1932'), { q: '', y: 1932, m: 3 });
    assert.deepEqual(dateParts('1932'), { q: '', y: 1932 });
    assert.deepEqual(dateParts('29/02/2000'), { q: '', y: 2000, m: 2, d: 29 });
  });
  test('jours et mois qui n’existent pas', () => {
    for (const s of ['31/02/1900', '29/02/1900', '31/04/1932', '00/01/1900', '32/01/1900', '13/1900', '00/1900', '01/13/1900', 'avant 30/02/1901']) {
      assert.equal(dateParts(s), null, s);
      assert.ok(isImpossibleDate(s), s);
    }
  });
  test('texte libre : pas une date reconnue, mais pas impossible non plus', () => {
    for (const s of ['', 'printemps 1944', 'entre 1850 et 1860', '1er mai 1900']) {
      assert.equal(isImpossibleDate(s), false, s);
    }
    assert.equal(dateParts('printemps 1944'), null);
  });
});

describe('shortDate et longDate', () => {
  test('en français', () => {
    assert.equal(shortDate('12/03/1932'), '1932');
    assert.equal(shortDate('vers 1850'), 'v. 1850');
    assert.equal(longDate('12/03/1932'), '12 Mars 1932');
    assert.equal(longDate('01/05/1900'), '01 Mai 1900');
    assert.equal(longDate('03/1932'), 'Mars 1932');
    assert.equal(longDate('vers 1850'), 'vers 1850');
    assert.equal(longDate('avant 01/05/1900'), 'avant 01 Mai 1900');
  });
  test('en anglais, quelle que soit la langue de saisie', () => {
    setLang('en');
    assert.equal(shortDate('vers 1850'), 'c. 1850');
    assert.match(longDate('12/03/1932'), /March/);
    assert.match(longDate('vers 1850'), /^about 1850$/i);
  });
  test('texte libre et dates impossibles affichés tels que saisis', () => {
    assert.equal(longDate('printemps 1944'), 'printemps 1944');
    assert.equal(longDate('31/02/1900'), '31/02/1900');
    assert.equal(longDate('13/1900'), '13/1900');
    assert.equal(shortDate(''), '');
  });
});

describe('dates en toutes lettres', () => {
  test('format d’affichage demandé', () => {
    assert.equal(longDate('04/08/1961'), '04 Août 1961');
  });

  test('toutes les écritures donnent la même date', () => {
    for (const d of ['04 Août 1961', '4 aout 1961', '04 AOUT 1961', '04 Aout 1961', '4 August 1961']) {
      assert.deepEqual(dateParts(d), { q: '', y: 1961, m: 8, d: 4 }, d);
      assert.equal(longDate(d), '04 Août 1961');
    }
    assert.deepEqual(dateParts('Mars 1961'), { q: '', y: 1961, m: 3 });
    assert.deepEqual(dateParts('vers 5 Mai 1906'), { q: 'abt', y: 1906, m: 5, d: 5 });
    assert.equal(longDate('13 Fevrier 1855'), '13 Février 1855');
  });

  test('mois mal écrits, jours impossibles et doubles dates : texte libre, tel quel', () => {
    for (const d of ['12 Javier 1950', '31 Février 1900', '19/29 Octobre 1861', '22 avril/aout 1869', 'printemps 1944']) {
      assert.equal(dateParts(d), null, d);
      assert.equal(longDate(d), d);
    }
  });
});

test('date en toutes lettres impossible : signalée', () => {
  assert.equal(isImpossibleDate('31 Février 1900'), true);
  assert.equal(isImpossibleDate('12 Javier 1950'), false); // mois inconnu : texte libre
  assert.equal(isImpossibleDate('28 Février 1900'), false);
});

test('dates mises en forme : jour et mois sur deux chiffres, mois bien écrit', () => {
  assert.equal(tidyDate('4 jUIllet 1961'), '04 Juillet 1961');
  assert.equal(tidyDate('1er fevrier 1900'), '01 Février 1900', 'accents remis');
  assert.equal(tidyDate('12 decembre 1999'), '12 Décembre 1999');
  assert.equal(tidyDate('juilet 1961'), 'Juillet 1961', 'une lettre oubliée');
  assert.equal(tidyDate('janvie 1900'), 'Janvier 1900');
  assert.equal(tidyDate('septembr 1944'), 'Septembre 1944', 'aussi proche de september : la langue de l’interface');
  assert.equal(tidyDate('4/7/1961'), '04 Juillet 1961', 'les chiffres écrits en toutes lettres');
  assert.equal(tidyDate('10-12-1995'), '10 Décembre 1995');
  assert.equal(tidyDate('04.08.1961'), '04 Août 1961');
  assert.equal(tidyDate('7/1961'), 'Juillet 1961');
  assert.equal(tidyDate('vers 4/7/1961'), 'Vers 04 Juillet 1961');
  assert.equal(tidyDate('VERS 1850'), 'Vers 1850');
  assert.equal(tidyDate('31/2/1900'), '31/02/1900', 'une date qui n’existe pas reste en chiffres');
  assert.equal(tidyDate('avant 3 aout 1914'), 'Avant 03 Août 1914', 'le préfixe reste, avec une majuscule');
  assert.equal(tidyDate('  2  mars   1920 '), '02 Mars 1920');
  assert.equal(tidyDate('5 july 1950'), '05 July 1950');
  assert.equal(tidyDate('vers 1850'), 'Vers 1850');
  assert.equal(tidyDate('apres 1900'), 'Après 1900', 'l’accent remis');
  for (const free of ['1932', '28', 'mais 1920', '4 Agosto 1961', '']) assert.equal(tidyDate(free), free, free);
  assert.equal(dateParts(tidyDate('4 jUIllet 1961')).d, 4, 'toujours lue');
});

describe('calendrier républicain : dans les dates de Lignée', () => {
  test('dateParts donne la date grégorienne, et garde la républicaine', () => {
    assert.deepEqual(dateParts('vers 12 vendémiaire an III'), { q: 'abt', y: 1794, m: 10, d: 3, rep: { y: 3, m: 1, d: 12 } });
    assert.deepEqual(fullDate('18 brumaire an VIII'), { y: 1799, m: 11, d: 9 });
    assert.equal(dateParts('31 brumaire an II'), null);
  });

  test('mois et année : l’année du milieu, les bornes exactes', () => {
    assert.equal(yearOf('an III'), 1795);
    assert.equal(yearOf('vendémiaire an III'), 1794);
    assert.deepEqual(dateBounds('nivôse an III'), { lo: 17941221, hi: 17950119 });
    assert.deepEqual(dateBounds('avant an V'), { lo: -Infinity, hi: 17970921 });
    assert.deepEqual(dateBounds('après an V'), { lo: 17960922, hi: Infinity });
    assert.deepEqual(dateBounds('vers an V'), { lo: 17910922, hi: 18020921 });
  });

  test('impossible : signalé par la cohérence', () => {
    assert.equal(isImpossibleDate('31 brumaire an II'), true);
    assert.equal(isImpossibleDate('avant an XX'), true);
    assert.equal(isImpossibleDate('12 vendémiaire an III'), false);
  });

  test('affichée telle que saisie, avec son équivalent', () => {
    assert.equal(longDate('12 vendémiaire an III'), '12 vendémiaire an III (3 octobre 1794)');
    assert.equal(longDate('1 vendémiaire an I'), '1 vendémiaire an I (22 septembre 1792)');
    assert.equal(longDate('germinal an V'), 'germinal an V (du 21 mars au 19 avril 1797)');
    assert.equal(longDate('an III'), 'an III (du 22 septembre 1794 au 22 septembre 1795)');
    assert.equal(longDate('avant   3 frimaire an 2'), 'avant 3 frimaire an 2 (23 novembre 1793)');
    assert.equal(longDate('12 vendémiaire an III (2 octobre 1794)'), '12 vendémiaire an III (3 octobre 1794)', 'équivalent faux remplacé');
    assert.equal(longDate('31 brumaire an II'), '31 brumaire an II');
    assert.equal(shortDate('vers 12 vendémiaire an III'), 'v. 1794');
  });

  test('en anglais : le même texte, l’équivalent en anglais', () => {
    setLang('en');
    assert.equal(longDate('vers 12 vendémiaire an III'), 'about 12 vendémiaire an III (3 October 1794)');
    assert.equal(longDate('germinal an V'), 'germinal an V (21 March to 19 April 1797)');
  });

  test('mise en forme : le texte saisi reste, sans l’équivalent', () => {
    assert.equal(tidyDate('12 vendémiaire an III'), '12 vendémiaire an III');
    assert.equal(tidyDate('  vers 3  frimaire an 2 '), 'Vers 3 frimaire an 2');
    assert.equal(tidyDate('12 vendémiaire an III (3 octobre 1794)'), '12 vendémiaire an III');
    assert.equal(tidyDate('an XIV'), 'an XIV');
  });
});
