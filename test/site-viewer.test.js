/** Visionneuse du site familial (js/site/viewer.js) : fonctions pures, pages, démarrage. */
import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import {
  esc, fill, fold, safeImage, makeDb, nameOf, longNameOf, search, surnames, bearers, childrenOf, siblingsOf, familiesOf,
  ancestors, descendants, route, personLink, homeHtml, namesHtml, nameHtml, searchHtml, personHtml, chartHtml, upHtml,
  downHtml, page, shellHtml, start,
} from '../js/site/viewer.js';

const PIC = 'data:image/png;base64,iVBORw0KGgo=';
const X = '"><img src=x onerror=alert(1)>';

const T = {
  living: 'Personne vivante', noName: 'Sans nom', nee: 'née', unknownParent: 'Inconnu', gen: '{n}e génération',
  genUp: ['Parents', 'Grands-parents'], genDown: ['Enfants'], start: 'Commencer par {name}', exported: 'Exporté le {date}',
  searchFor: 'Résultats pour « {q} »', search: 'Rechercher', noResult: 'Aucun résultat', with: 'Avec',
  otherChildren: 'Autres enfants', notFound: 'Introuvable', livingNote: 'Masqué', privacy: 'Vivants masqués',
  readOnly: 'Lecture seule', ancestors: 'Ancêtres', descendants: 'Descendants', noAncestor: 'Aucun ancêtre',
  noDescendant: 'Aucun descendant', born: 'Naissance', died: 'Décès', age: 'Âge', occupation: 'Profession',
};

/**
 * Louis ∞ Rose ; leurs enfants Henri (∞ Simone) et Jeanne ; Henri et Simone ont un enfant vivant (p6)
 * et Henri un enfant d'une autre mère inconnue (p7).
 */
const DATA = {
  v: 1, lang: 'fr', title: 'Famille Durand', date: '7 décembre 2026', texts: T, root: 'p3',
  intro: ['7 personnes', 'dont 1 vivante'],
  people: [
    { id: 'p1', g: 'Louis', s: 'DURAND', x: 'M', y: '1890 – 1960', b: { d: '1890', p: 'Lyon' }, d: { d: '1960' }, dead: 1, age: '70 ans', o: 'Mineur', n: 'Note ' + X },
    { id: 'p2', g: 'Rose', s: 'DURAND', m: 'FAURE', x: 'F', y: '1895 – 1970', dead: 1 },
    { id: 'p3', g: 'Henri', s: 'DURAND', y: '1920 – 1990', f: 'p1', mo: 'p2', ph: PIC, ev: [{ l: 'Baptême', d: '1920', p: 'Lyon', n: 'Parrain' }], src: [{ t: 'Acte', k: 'Naissance', f: 'Naissance' }] },
    { id: 'p4', g: 'Jeanne', s: 'DURAND', y: '1925 – 2000', f: 'p1', mo: 'p2' },
    { id: 'p5', g: 'Simone', s: 'DURAND', m: 'ROUX', y: '1922 – 2010', dead: 1 },
    { id: 'p6', h: 1, f: 'p3', mo: 'p5' },
    { id: 'p7', g: 'Élise' + X, s: 'DURAND', y: '1950', f: 'p3' },
    { id: 'bad', g: 'Ignoré' },
  ],
  unions: [{ a: 'p1', b: 'p2', t: 'Mariage', d: '1919', p: 'Lyon' }, { a: 'p3', b: 'p5' }, { a: 'p3', b: 'nobody' }, null],
  media: [{ src: PIC, who: ['p3', 'p5', 'zz'], t: 'Noces', d: '1946', n: 'Légende' }, { src: 'https://exemple.org/x.jpg', who: ['p3'] }],
};
const db = makeDb(DATA);

describe('outils', () => {
  test('échappement, textes à trous, recherche sans accents', () => {
    assert.equal(esc(X), '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
    assert.equal(esc(null), '');
    assert.equal(esc("l'a & b"), 'l&#39;a &amp; b');
    assert.equal(fill('Génération {n} de {who}', { n: 3 }), 'Génération 3 de {who}');
    assert.equal(fill(null), '');
    assert.equal(fold('Élise ÇÀ'), 'elise ca');
  });

  test('seules les images intégrées s’affichent', () => {
    assert.equal(safeImage(PIC), PIC);
    assert.equal(safeImage('data:image/jpeg;base64,/9j/+A=='), 'data:image/jpeg;base64,/9j/+A==');
    for (const bad of ['https://exemple.org/a.jpg', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html,<b>', PIC + '"x', '', null]) {
      assert.equal(safeImage(bad), '', String(bad));
    }
  });

  test('adresses : pages reconnues, le reste mène à l’accueil', () => {
    assert.deepEqual(route('#/p/p12'), { view: 'p', id: 'p12' });
    assert.deepEqual(route('#/up/p3'), { view: 'up', id: 'p3' });
    assert.deepEqual(route('#/down/p3'), { view: 'down', id: 'p3' });
    assert.deepEqual(route('#/p/<script>'), { view: 'home' });
    assert.deepEqual(route('#/names'), { view: 'names' });
    assert.deepEqual(route('#/names/D%C3%89SIR%C3%89'), { view: 'name', name: 'DÉSIRÉ' });
    assert.deepEqual(route('#/search/le%20roux'), { view: 'search', q: 'le roux' });
    assert.deepEqual(route('#/search/%E0%A4%A'), { view: 'search', q: '' });
    assert.deepEqual(route(''), { view: 'home' });
    assert.deepEqual(route(undefined), { view: 'home' });
  });
});

describe('données', () => {
  test('index : identifiants valides, enfants, conjoints, photos', () => {
    assert.equal(db.byId.has('bad'), false);
    assert.deepEqual(childrenOf(db, 'p1'), ['p3', 'p4']);
    assert.deepEqual(childrenOf(db, 'p3'), ['p7', 'p6'], 'les vivants masqués en dernier');
    assert.deepEqual(db.spouses.get('p3').map((x) => x.id), ['p5']);
    assert.equal(db.media.get('p3').length, 1);
    assert.equal(db.media.has('zz'), false);
    const empty = makeDb(null);
    assert.equal(empty.byId.size, 0);
    assert.equal(empty.lang, 'fr');
    assert.equal(makeDb({ lang: 'en' }).lang, 'en');
  });

  test('noms : vivant masqué, nom de jeune fille, sans nom', () => {
    assert.equal(nameOf(db, 'p6'), 'Personne vivante');
    assert.equal(longNameOf(db, 'p5'), 'Simone DURAND née ROUX');
    assert.equal(nameOf(db, 'zz'), 'Inconnu');
    const d2 = makeDb({ texts: T, people: [{ id: 'p1' }, { id: 'p2', m: 'FAURE' }] });
    assert.equal(nameOf(d2, 'p1'), 'Sans nom');
    assert.equal(nameOf(d2, 'p2'), 'FAURE');
    assert.equal(nameOf(makeDb({ people: [{ id: 'p1', h: 1 }] }), 'p1'), 'living', 'sans texte : la clé');
  });

  test('recherche : tous les mots, sans accents, jamais un vivant masqué', () => {
    assert.deepEqual(search(db, 'durand lyon'), ['p1']);
    assert.deepEqual(search(db, 'ELISE'), ['p7']);
    assert.deepEqual(search(db, 'roux'), ['p5']);
    assert.deepEqual(search(db, '  '), []);
    assert.ok(!search(db, 'durand').includes('p6'));
  });

  test('noms de famille et porteurs', () => {
    assert.deepEqual(surnames(db), [{ name: 'DURAND', count: 6 }, { name: 'FAURE', count: 1 }, { name: 'ROUX', count: 1 }]);
    assert.deepEqual(bearers(db, 'FAURE'), ['p2']);
    assert.deepEqual(bearers(db, 'DURAND').slice(0, 2), ['p1', 'p2']);
  });

  test('frères et sœurs, familles', () => {
    assert.deepEqual(siblingsOf(db, 'p3'), ['p4']);
    assert.deepEqual(siblingsOf(db, 'p7'), ['p6'], 'demi-frère par le père');
    assert.deepEqual(siblingsOf(db, 'zz'), []);
    const fams = familiesOf(db, 'p3');
    assert.deepEqual(fams.map((f) => [f.spouse, f.children]), [['p5', ['p6']], ['', ['p7']]]);
    assert.deepEqual(familiesOf(db, 'p1').map((f) => f.children), [['p3', 'p4']]);
  });

  test('ancêtres avec leur numéro Sosa, descendants par génération', () => {
    assert.deepEqual(ancestors(db, 'p6'), [[{ id: 'p3', sosa: 2 }, { id: 'p5', sosa: 3 }], [{ id: 'p1', sosa: 4 }, { id: 'p2', sosa: 5 }]]);
    assert.deepEqual(ancestors(db, 'p6', 1).length, 1);
    assert.deepEqual(ancestors(db, 'p1'), []);
    assert.deepEqual(descendants(db, 'p1'), [['p3', 'p4'], ['p7', 'p6']]);
    assert.deepEqual(descendants(db, 'p1', 1), [['p3', 'p4']]);
    // A loop in the data doesn't go round forever
    const loop = makeDb({ people: [{ id: 'p1', f: 'p2' }, { id: 'p2', f: 'p1' }] });
    assert.equal(ancestors(loop, 'p1').length, 1);
    assert.equal(descendants(loop, 'p1').length, 1);
  });
});

describe('pages', () => {
  const noInjection = (html) => assert.ok(!html.includes('<img src=x'), html);

  test('fiche complète', () => {
    const html = personHtml(db, 'p3');
    assert.match(html, /<img class="portrait" src="data:image\/png/);
    assert.match(html, /href="#\/p\/p1">Louis DURAND<\/a>/);
    assert.match(html, /Baptême<\/b> · 1920, Lyon/);
    assert.match(html, /Parrain/);
    assert.match(html, /Acte <span class="muted">\(Naissance, Naissance\)/);
    assert.match(html, /Noces · 1946/);
    assert.match(html, /Autres enfants/);
    assert.match(html, /href="#\/up\/p3"/);
    assert.ok(!html.includes('exemple.org'));
    const louis = personHtml(db, 'p1');
    assert.match(louis, /Mariage · 1919, Lyon/);
    assert.match(louis, /<dt>Profession<\/dt><dd>Mineur/);
    assert.match(louis, /Note &quot;&gt;&lt;img/);
    assert.match(personHtml(db, 'p7'), /<dt>mother<\/dt><dd><span class="muted">Inconnu/, 'texte absent : sa clé');
    noInjection(louis);
    noInjection(personHtml(db, 'p7'));
    assert.match(personHtml(db, 'p2'), /<dt>Décès<\/dt><dd>†/);
    assert.match(personHtml(db, 'zz'), /Introuvable/);
  });

  test('fiche d’un vivant masqué : ses liens seulement', () => {
    const html = personHtml(db, 'p6');
    assert.match(html, /<h1>Personne vivante<\/h1>/);
    assert.match(html, /Masqué/);
    assert.match(html, /Henri DURAND/);
    assert.ok(!/<dl class="facts"><dt>Naissance/.test(html));
    assert.equal(personLink(db, 'p6'), '<a class="pl hidden" href="#/p/p6">Personne vivante</a>');
  });

  test('accueil, noms, recherche', () => {
    const home = homeHtml(db);
    assert.match(home, /<h1>Famille Durand<\/h1>/);
    assert.match(home, /Commencer par Henri DURAND/);
    assert.match(home, /Vivants masqués/);
    assert.match(home, /href="#\/names\/FAURE"/);
    assert.ok(!homeHtml(makeDb({ title: 'T' })).includes('Commencer'));
    assert.match(namesHtml(db), /ROUX<\/a> <span class="count">1/);
    assert.match(nameHtml(db, 'ROUX'), /Simone/);
    assert.match(nameHtml(db, 'NUL'), /Aucun résultat/);
    assert.match(searchHtml(db, 'faure'), /Résultats pour « faure »/);
    assert.match(searchHtml(db, 'zzz'), /Aucun résultat/);
    noInjection(searchHtml(db, X));
  });

  test('ancêtres : schéma et générations ; descendants : familles', () => {
    const up = upHtml(db, 'p6');
    assert.match(up, /class="chart"/);
    assert.match(up, /<span class="sosa">5<\/span>/);
    assert.match(up, /Grands-parents/);
    assert.match(upHtml(db, 'p1'), /Aucun ancêtre/);
    assert.match(upHtml(db, 'zz'), /Introuvable/);
    assert.match(chartHtml(db, 'p7'), /card empty/, 'la mère inconnue garde sa place');
    const down = downHtml(db, 'p1');
    assert.match(down, /∞ <a class="pl" href="#\/p\/p2">/);
    assert.match(down, /Enfants <span class="count">2/);
    assert.match(down, /2e génération <span class="count">2/);
    assert.match(downHtml(db, 'p6'), /Aucun descendant/);
    assert.match(downHtml(db, 'zz'), /Introuvable/);
  });

  test('titre de chaque page', () => {
    assert.equal(page(db, '#/p/p3').title, 'Henri DURAND · Famille Durand');
    assert.equal(page(db, '#/up/p3').title, 'Ancêtres · Henri DURAND · Famille Durand');
    assert.equal(page(db, '#/down/p3').title, 'Descendants · Henri DURAND · Famille Durand');
    assert.match(page(db, '#/names').title, /Famille Durand/);
    assert.equal(page(db, '#/names/ROUX').title, 'ROUX · Famille Durand');
    assert.equal(page(db, '#/search/x').title, 'Rechercher · Famille Durand');
    assert.equal(page(db, '#/').title, 'Famille Durand');
    assert.match(shellHtml(db), /id="q" type="search"/);
  });
});

describe('démarrage', () => {
  /** Page minimale : éléments par identifiant, écouteurs, adresse. */
  function fakePage(hash) {
    const els = {};
    const make = (id) => (els[id] = els[id] || { id, innerHTML: '', value: '', textContent: '', listeners: {}, focus() { this.focused = true; }, addEventListener(t, fn) { this.listeners[t] = fn; } });
    make('site-data').textContent = JSON.stringify(DATA);
    const doc = { title: '', getElementById: make };
    const win = {
      location: { hash },
      listeners: {},
      addEventListener(t, fn) { this.listeners[t] = fn; },
      scrollTo() { this.scrolled = true; },
      history: { replaceState: (s, t, h) => { win.location.hash = h; } },
    };
    return { els, doc, win };
  }

  test('page demandée, liens suivis, recherche tapée', () => {
    const { els, doc, win } = fakePage('#/search/roux');
    start(doc, win);
    assert.equal(els.q.value, 'roux');
    assert.match(els.main.innerHTML, /Simone/);
    assert.match(els.app.innerHTML, /<header class="top">/);
    win.location.hash = '#/p/p1';
    win.listeners.hashchange();
    assert.equal(doc.title, 'Louis DURAND · Famille Durand');
    assert.equal(win.scrolled, true);
    assert.equal(els.main.focused, true);
    els.q.value = 'jeanne';
    els.q.listeners.input();
    assert.equal(win.location.hash, '#/search/jeanne');
    assert.match(els.main.innerHTML, /Jeanne DURAND/);
    els.q.value = '';
    win.history.replaceState = () => { throw new Error('refusé'); };
    els.q.listeners.input();
    assert.match(els.main.innerHTML, /Famille Durand/);
  });
});
