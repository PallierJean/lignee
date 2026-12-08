import assert from 'node:assert/strict';
import { test, describe, beforeEach } from 'node:test';
import { S } from '../js/state.js';
import * as A from '../js/actions.js';
import { renderHeader } from '../js/ui/header.js';
import { renderAll, afterData, renderRecord } from '../js/ui/render.js';
import { openPersonDlg, closePersonDlg } from '../js/ui/person-dlg.js';
import {
  openMedia, renderMedia, closeMedia, stepMedia, showMediaSide, placePin, addTag, removeTag, cancelPin, highlightTag, editCaption, saveCaption, onTagFind } from '../js/ui/media.js';
import { onFindInput, onFindKey, pickFind, showAllFind, closeFind, refreshFind } from '../js/ui/search.js';
import { onPickInput, onPickKey, closePick } from '../js/ui/person-pick.js';
import { resetHistory } from '../js/services/history.js';
import { setLang } from '../js/i18n.js';
import { mapZoom, mapFit, mapPick, mapDrag, mapPlay, setMapYear, setMapFrom, setMapKind, tilesSVG, mapView } from '../js/ui/places.js';
import { example, loadTree, person, resetApp, html } from './helpers.js';
import { markExported } from '../js/services/exported.js';
import { EXPORT_KEY } from '../js/config.js';
import { P, isDead } from '../js/model/people.js';

const el = (id) => document.getElementById(id);
const ex = example();

function openExample() {
  resetApp();
  resetHistory();
  loadTree(ex.people, ex.unions);
  S.focus = ex.people.find((p) => p.given === 'Camille').id;
  afterData();
}

const view = (name) => {
  S.tab = 'analysis';
  S.analysis = name;
  renderAll();
  return html('paneAnalysis');
};

describe('rendu général', () => {
  beforeEach(openExample);

  test('en-tête, arbre et registre reflètent les données', () => {
    assert.match(el('summary').textContent, /16 personnes/);
    assert.ok(html('reglist').includes('Camille'));
    assert.equal(el('sideTitle').textContent, 'Fiche');
    assert.equal(el('navTree').getAttribute('aria-current'), 'page');
    assert.ok(el('banner').innerHTML.includes('Famille d’exemple'));
  });

  test('bandeaux fermés : exemple puis mode local, l’arbre garde ses exemples', () => {
    S.mode = 'local';
    A.closeBanner('ex');
    assert.equal(el('banner').hidden, true, 'only the example family: nothing to lose');
    assert.equal(S.people.size, 16);
    S.closed = {};
    renderHeader();
    assert.ok(el('banner').innerHTML.includes('data-act="banner-close"'));
  });

  test('local mode: the banner reminds to export a tree of your own until it is exported', () => {
    const DAY = 86400000;
    S.mode = 'local';
    S.closed = { ex: true };
    localStorage.removeItem(EXPORT_KEY);
    [...S.people.values()][0].example = false;
    renderHeader();
    const banner = () => (el('banner').hidden ? '' : el('banner').innerHTML);
    assert.match(banner(), /que dans ce navigateur/);
    assert.match(banner(), /jamais été exporté/);
    assert.match(banner(), /data-act="export-open"/);
    assert.match(banner(), /data-act="repo-link-open"/);
    markExported(Date.now() - 40 * DAY);
    renderHeader();
    assert.match(banner(), /Dernier export il y a 40 jours/);
    markExported();
    renderHeader();
    assert.equal(banner(), '', 'exported recently');
    markExported(Date.now() - 40 * DAY);
    A.closeBanner('local');
    assert.equal(banner(), '', 'closed: snoozed');
    S.closed.local = Date.now() - 8 * DAY;
    renderHeader();
    assert.match(banner(), /il y a 40 jours/, 'back after a week');
    S.mode = 'file';
    renderHeader();
    assert.doesNotMatch(banner(), /que dans ce navigateur/, 'saved on disk by the local server');
    localStorage.removeItem(EXPORT_KEY);
  });

  test('fiche : faits, proches et actions', () => {
    const fiche = html('paneRecord');
    assert.ok(fiche.includes('Camille'));
    assert.ok(fiche.includes('Parents'));
    assert.ok(fiche.includes('data-act="edit"'));
    assert.ok(fiche.includes('data-act="family-book"'));
  });

  test('fiche d’une personne de moins de 17 ans : pas de bouton « Ajouter un enfant »', () => {
    const year = new Date().getFullYear();
    const camille = S.focus;
    const before = S.people.get(camille).birthDate;
    S.people.get(camille).birthDate = String(year - 5);
    renderRecord();
    assert.doesNotMatch(html('paneRecord'), /data-rel="child"/);
    assert.doesNotMatch(html('paneRecord'), /data-rel="spouse"/, 'moins de 15 ans : pas de conjoint non plus');
    A.startEdit(camille);
    assert.doesNotMatch(html('paneRecord'), /id="f-spouse"/, 'ni dans le formulaire');
    A.cancelEdit();
    S.people.get(camille).birthDate = before;
    renderRecord();
    assert.match(html('paneRecord'), /data-rel="child"/);
    assert.match(html('paneRecord'), /data-rel="spouse"/);
    A.startEdit(camille);
    assert.match(html('paneRecord'), /id="f-spouse"/);
    A.cancelEdit();
  });

  test('lecture seule : pas de boutons de modification', () => {
    S.canWrite = false;
    renderAll(true);
    assert.ok(!html('paneRecord').includes('data-act="edit"'));
    assert.equal(el('btnNew').hidden, true);
  });

  test('arbre vide et personne non choisie', () => {
    loadTree([]);
    S.focus = null;
    renderAll(true);
    assert.ok(html('paneRecord').includes('fiche de chaque personne'));
    assert.ok(el('reglist').innerHTML.includes('registre est vide'));
    assert.match(el('summary').textContent, /Aucune personne/);
    assert.ok(view('stats').includes('rien à analyser'));
  });

  test('recherche du registre : résultat et aucun résultat échappé', () => {
    S.query = 'camille';
    renderAll();
    assert.ok(html('reglist').includes('Camille'));
    assert.ok(!html('reglist').includes('Hugo'));
    S.query = '<zzz>';
    renderAll();
    assert.ok(html('reglist').includes('&lt;zzz&gt;'));
  });

  test('registre : les noms par initiale, de A à Z', () => {
    loadTree([person('a', { given: 'Jean', surname: 'Roux' }), person('b', { given: 'Anne', surname: 'Émery' }), person('c', { given: 'Paul', surname: 'Durand' })]);
    S.query = '';
    S.regLetter = 'E';
    renderAll();
    assert.ok(html('reglist').includes('Anne') && !html('reglist').includes('Jean'), 'Émery sous E');
    assert.match(html('reglist'), /data-letter="E" aria-pressed="true">E</);
    assert.match(html('reglist'), /data-letter="Z" aria-pressed="false" disabled>Z</, 'lettre sans nom grisée');
    S.regLetter = 'Z'; // plus aucun nom sous cette lettre : tous
    renderAll();
    assert.equal(S.regLetter, '');
    assert.ok(html('reglist').includes('Jean') && html('reglist').includes('Anne'));
  });

  test('roue d’ascendance à la place de l’arbre', () => {
    S.fan = true;
    renderAll();
    assert.ok(html('fan').includes('fan-s'));
    assert.equal(el('sizer').hidden, true);
  });

  test('en anglais', () => {
    setLang('en');
    renderAll(true);
    assert.ok(html('paneRecord').includes('Parents'));
    assert.match(el('summary').textContent, /16 people/);
    setLang('fr');
  });
});

describe('onglet Analyse', () => {
  beforeEach(openExample);

  test('parenté : invite, lien, surlignage', () => {
    assert.ok(view('kin').includes('Choisissez deux personnes'));
    S.kinB = ex.people.find((p) => p.given === 'Michel').id;
    const text = view('kin');
    assert.ok(text.includes('fille de') || text.includes('la fille'), text.slice(0, 200));
    assert.ok(text.includes('data-act="kin-show"'));
    S.kinShow = true;
    assert.ok(view('kin').includes('data-act="kin-hide"'));
  });

  test('parenté : cartes des deux personnes, échange, chemin', () => {
    S.kinB = '';
    assert.match(view('kin'), /class="kin-card blank"/, 'la place vide en pointillés');
    const michel = ex.people.find((p) => p.given === 'Michel');
    S.kinB = michel.id;
    const text = view('kin');
    assert.ok(text.includes('data-act="kin-swap"'));
    assert.doesNotMatch(text, /kin-card blank/);
    assert.match(text, /<ol class="kin-path"/);
    assert.match(text, /class="kp-node top"><button type="button" data-act="person-open" data-id="[^"]+"/, 'l’ancêtre commun en avant');
  });

  test('parenté : les deux personnes cherchées comme dans l’en-tête', () => {
    const michel = ex.people.find((p) => p.given === 'Michel');
    S.kinB = michel.id;
    const text = view('kin');
    assert.match(text, /<input id="kinB"[^>]*role="combobox"/);
    assert.match(text, new RegExp(`id="kinB"[^>]*value="Michel`), 'le nom de la personne choisie');
    assert.doesNotMatch(text, /<select id="kin/, 'plus de liste de toutes les personnes');
    const input = el('kinA');
    input.value = 'mich';
    document.activeElement = input;
    onPickInput('kinA');
    assert.match(html('kinAList'), /data-act="kin-pick" data-field="kinA" data-id="/);
    let picked = null;
    assert.equal(onPickKey({ key: 'Enter' }, 'kinA', (id) => { picked = id; }), true);
    assert.equal(picked, michel.id);
    document.activeElement = null; // the field left
    closePick('kinA');
    assert.equal(el('kinAList').hidden, true);
  });

    test('parenté : même personne, conjoints, alliance, aucun lien', () => {
    loadTree([person('a', { sex: 'F' }), person('b', { sex: 'M' }), person('c', { sex: 'M', fatherId: 'b' }), person('z')], [{ id: 'u', a: 'a', b: 'b' }]);
    S.focus = 'a';
    S.kinA = 'a';
    S.kinB = 'a';
    assert.ok(view('kin').includes('même personne'));
    S.kinB = 'b';
    assert.ok(view('kin').includes('conjointe'));
    S.kinB = 'c';
    assert.ok(view('kin').includes('Par alliance'));
    S.kinB = 'z';
    assert.ok(view('kin').includes('Aucun lien'));
  });

  test('cohérence : rien, puis erreurs et points à vérifier', () => {
    assert.ok(view('checks').includes('Aucune incohérence'));
    loadTree([
      person('m', { given: 'Mia', sex: 'F', birthDate: '1900', deathDate: '1950' }),
      person('c', { given: 'Léo', motherId: 'm', birthDate: '1908' }),
      person('v', { given: 'Vieux', birthDate: '1700', deathDate: '1830' }),
      person('x', { fatherId: 'y' }), person('y', { fatherId: 'x' }),
      person('e', { given: 'Eve', birthDate: '1900', events: [{ id: 'e1', type: 'census', date: '1890' }] }),
    ]);
    const out = view('checks');
    assert.ok(out.includes('Erreurs'));
    assert.ok(out.includes('À vérifier'));
    assert.ok(out.includes('Boucle de parenté'));
    assert.match(out, /<a class="chk-count error" href="#chk-error"><span class="chk-ico" aria-hidden="true">✕<\/span><b>\d+<\/b><small>Erreurs<\/small><\/a>/, 'un compteur par gravité');
    assert.match(out, /<li class="chk-row info"><span class="chk-sev info"><span class="chk-ico" aria-hidden="true">i<\/span>Info<\/span>.*décès manquant/, 'une information : décès manquant');
    assert.match(out, /<li class="chk-row error"><span class="chk-sev error"><span class="chk-ico" aria-hidden="true">✕<\/span>Erreur<\/span>/, 'badge : signe et mot');
    assert.match(out, /data-act="person-edit" data-id="[^"]+">Modifier<\/button><button class="btn small quiet" type="button" data-act="person-open"/, 'modifier, ouvrir');
    assert.ok(out.includes('data-act="chk-ignore"'));
    assert.ok(out.indexOf('id="chk-error"') < out.indexOf('id="chk-warn"'), 'les erreurs d’abord');
    S.canWrite = false;
    const read = view('checks');
    assert.ok(!read.includes('data-act="person-edit"'), 'lecture seule : rien à corriger');
    assert.ok(read.includes('data-act="person-open"'));
    assert.ok(out.includes('avant la naissance'));
    assert.ok(el('anCount').textContent);
  });

  test('doublons : aucun, puis une paire avec ses boutons', () => {
    assert.ok(view('dups').includes('Aucun doublon'));
    loadTree([person('a', { given: 'Jean', surname: 'Martin', birthDate: '1900' }), person('b', { given: 'Jean', surname: 'Martin', birthDate: '1900' })]);
    const out = view('dups');
    assert.ok(out.includes('data-act="dup-merge"'));
    assert.ok(out.includes('Fusionner, garder la fiche 2'));
    assert.match(out, /<table class="dup-cmp">/, 'les deux fiches côte à côte');
    assert.match(out, /<tr class="same"><th scope="row"><span class="dup-mark same" title="Identique"><span aria-hidden="true">=<\/span>/, 'signe et mot, pas la couleur seule');
    assert.match(out, /<th scope="col"><div class="dup-who">.*Fiche 1.*Fiche 2/);
    assert.ok(out.includes('data-act="dup-ignore"'));
    S.canWrite = false;
    assert.ok(!view('dups').includes('data-act="dup-merge"'));
  });

  test('statistiques : naissances par décennie, par quart de siècle sur plus de 250 ans', async () => {
    const { births } = await import('../js/model/stats.js');
    const people = (years) => new Map(years.map((y, i) => [String(i), { birthDate: y }]));
    assert.deepEqual(births(people(['1902', '1915', '1919', 'vers 1931', ''])).map((b) => [b.from, b.n]), [[1900, 1], [1910, 2], [1920, 0], [1930, 1]]);
    assert.deepEqual(births(people(['1610', '1990'])).map((b) => b.from).slice(0, 2), [1600, 1625]);
    assert.deepEqual(births(people(['', 'inconnue'])), []);
  });

  test('statistiques, éphémérides, frise, carte, galerie', () => {
    const stats = view('stats');
    assert.ok(stats.includes('Lieux les plus cités'));
    assert.match(stats, /<div class="st-tile"><span class="st-big">\d+<\/span><span class="st-label">Personnes<\/span>/, 'les grands chiffres en tuiles');
    assert.ok(stats.includes('Naissances au fil du temps'));
    assert.match(stats, /class="st-col st-tip" tabindex="-1" data-tip="\d{4}–\d{4} : \d+ naissances?"/, 'une colonne par décennie, son détail au survol');
    assert.match(stats, /<div class="st-pyr" role="img" aria-label="Âge au décès">/, 'la pyramide des âges au décès');
    assert.match(stats, /<li><i class="st-key m" aria-hidden="true"><\/i>Hommes · \d+<\/li>/, 'sa légende, en couleur de texte');
    assert.match(stats, /data-tip="G1 : \d+ ans en moyenne sur \d+ personnes?/, 'la longévité par génération');
    assert.ok(stats.includes('Prénoms les plus fréquents par siècle') && stats.includes('XXe siècle'), 'les prénoms par siècle');
    assert.equal(stats.match(/<details class="st-table"><summary>Voir en tableau<\/summary>/g).length, 3, 'chaque graphique a son tableau');
    assert.match(stats, /<th scope="row">G1<\/th><td>\d+<\/td>/, 'tableau des générations');
    S.calMonth = 6;
    const cal = view('cal');
    assert.ok(cal.includes('juin'));
    assert.match(cal, /<section class="cal-hero"><div class="cal-leaf big"/, 'aujourd’hui en feuille de calendrier');
    assert.match(cal, /<li class="cal-p (birth|union|death)( round)?"><button type="button" data-act="person-open"/, 'une carte par date');
    const year = new Date().getFullYear();
    loadTree([person('r', { given: 'Rond', birthDate: `15/06/${year - 50}` })]);
    S.focus = 'r';
    assert.match(view('cal'), /class="cal-p birth round".*<span class="cal-round">50 ans<\/span>/, 'anniversaire rond');
    openExample();
    assert.ok(view('time').includes('Naissance'));
    const thread = view('time');
    assert.match(thread, /<ol class="tl-thread"><li class="tl-dec"><span>\d{3}0<\/span><\/li><li class="tl-ev birth l">/, 'une décennie, puis la naissance à gauche');
    assert.match(thread, /<li class="tl-hist"><span class="tl-pill"><b>\d{4}<\/b> [^<]+<small>\S+ a \d+ ans?<\/small>/, 'l’histoire avec l’âge de la personne');
    if (!isDead(P(S.focus))) assert.match(thread, /<li class="tl-now"><span>Aujourd’hui · \S+ a \d+ ans?<\/span><\/li><\/ol>/, 'aujourd’hui ferme le fil');
    S.timeFamily = true;
    assert.ok(view('time').includes('Union'));
    assert.ok(view('map').includes('Localiser'));
    assert.ok(view('gallery').includes('Aucune image'));
  });

  test('frise et statistiques sans données', () => {
    loadTree([person('a', { given: 'A' })]);
    S.focus = 'a';
    assert.ok(view('time').includes('Aucune date'));
    assert.ok(view('stats').includes('Aucune personne n’a des dates'));
    assert.ok(view('map').includes('Aucun lieu'));
  });

  test('carte : lieux déjà localisés, migrations, lieu introuvable', () => {
    localStorage.setItem('lignee.geo.v2', JSON.stringify({ Lyon: { lat: 45.7, lon: 4.8 }, Paris: { lat: 48.8, lon: 2.3 }, Nantes: null }));
    loadTree([
      person('p', { birthPlace: 'Lyon' }), person('c', { birthPlace: 'Paris', fatherId: 'p' }), person('d', { birthPlace: 'Nantes' }),
    ]);
    const out = view('map');
    assert.ok(out.includes('class="pt"'));
    assert.match(out, /<path class="mv su" d="M[^"]+" marker-end="url\(#mvEnd-su\)"\/>/, 'sans naissance → décès : celles des parents, date inconnue en gris');
    assert.doesNotMatch(out, /data-act="map-kind"/, 'une seule sorte de migration : pas de choix');
    assert.ok(out.includes('Introuvables : Nantes'));
    assert.match(out, /class="map[^"]*" viewBox="0 0 800 /, 'dessinée à la largeur de la vue, pas étirée');
    assert.match(out, /<h3>Migrations <span class="n">1<\/span><\/h3><ul class="mv-list"><li><span class="mv-key su"[^>]*><\/span>.*Lyon → Paris/);
    assert.doesNotMatch(out, /class="mv-legend"/, 'une seule série : pas de légende');
    assert.ok(out.includes('© les contributeurs d’<a href="https://www.openstreetmap.org/copyright"'), 'mention de la licence ODbL');
  });

  test('carte : fond OpenStreetMap, tuiles alignées sur la projection', () => {
    mapView(); // la carte de 340 × 360 par défaut
    // Monde entier sur une tuile de 256 pixels : la tuile 0/0/0, centrée
    const one = tilesSVG({ lon: 0, lat: 0, k: 256 / 360 });
    assert.match(one, /href="https:\/\/tile\.openstreetmap\.org\/0\/0\/0\.png" x="42\.0" y="52\.0" width="256\.6"/);
    // Plus près : niveau de zoom plus fin, tuiles voisines, colonne qui fait le tour du monde
    const near = tilesSVG({ lon: 1.77, lat: 45.27, k: 3000 });
    assert.ok(near.includes('/13/'), near.slice(0, 200));
    assert.ok((near.match(/<image/g) || []).length <= 16);
    assert.match(tilesSVG({ lon: -179.9, lat: 0, k: 2 }), /\/2\/3\//, 'à l’ouest de −180°, les tuiles de l’est');
  });

  test('carte explorable : commune choisie, zoom, département, glisser', () => {
    localStorage.setItem('lignee.geo.v2', JSON.stringify({ 'Tulle (19)': { lat: 45.27, lon: 1.77 }, 'Brive-la-Gaillarde (19)': { lat: 45.16, lon: 1.53 }, 'Bordeaux (33)': { lat: 44.84, lon: -0.58 } }));
    loadTree([
      person('p', { given: 'Jean', surname: 'Roux', birthPlace: 'Le Bourg, Tulle (19)' }),
      person('c', { given: 'Anne', surname: 'Roux', birthPlace: 'Brive-la-Gaillarde (19)', deathPlace: 'Bordeaux (33)', fatherId: 'p' }),
    ]);
    const out = view('map');
    assert.match(out, /data-act="map-region" data-key="19">Corrèze · 2</);
    assert.match(out, /data-act="map-region" data-key="33">Gironde · 1</);
    assert.match(out, /data-act="map-point" data-name="Tulle \(19\)"/, 'lieu-dit réuni à sa commune');
    const svg = () => document.getElementById('mapBox').innerHTML;
    const cx = (name) => +new RegExp(`cx="([\\d.-]+)"[^>]*data-name="${name.replace(/[()]/g, '\\$&')}"`).exec(svg())[1];

    // Commune choisie : ses personnes, ses migrations en évidence ; un second clic la quitte
    assert.match(out, /data-act="map-kind" data-kind="life" aria-pressed="true"/, 'naissance → décès d’abord');
    assert.match(out, /<title>Brive-la-Gaillarde \(19\) → Bordeaux \(33\)\nAnne ROUX<\/title><path class="mv-hit"/, 'au survol : le trajet et la personne');
    mapPick('Brive-la-Gaillarde (19)');
    assert.match(document.getElementById('mapPlace').innerHTML, /Brive-la-Gaillarde \(19\) <span class="n">1 mention<\/span>.*Anne ROUX/);
    assert.match(svg(), /class="map picking"/);
    assert.match(svg(), /class="mv su on"/);
    mapPick('Brive-la-Gaillarde (19)');
    assert.equal(document.getElementById('mapPlace').innerHTML, '');

    // Des parents à l'enfant : de Tulle à Brive ; puis retour à naissance → décès
    setMapKind('origin');
    assert.match(svg(), /<title>Tulle \(19\) → Brive-la-Gaillarde \(19\)\nAnne ROUX<\/title>/);
    assert.doesNotMatch(svg(), /→ Bordeaux/);
    assert.match(document.getElementById('mapMoves').innerHTML, /Tulle \(19\) → Brive-la-Gaillarde \(19\)/);
    setMapKind('life');
    assert.match(svg(), /→ Bordeaux/);

    // Recadrage sur la Corrèze (Bordeaux sort du cadre), zoom (les communes s'écartent), puis tout voir
    mapFit('19');
    assert.doesNotMatch(svg(), /data-name="Bordeaux \(33\)"/, 'Bordeaux hors du cadre de la Corrèze');
    const gap = cx('Tulle (19)') - cx('Brive-la-Gaillarde (19)');
    mapZoom(1);
    assert.ok(cx('Tulle (19)') - cx('Brive-la-Gaillarde (19)') > gap * 1.5);
    mapFit('');
    assert.match(svg(), /data-name="Bordeaux \(33\)"/);

    // Glisser : la carte suit ; le clic qui termine le glissé ne choisit pas de commune
    const before = cx('Tulle (19)');
    const target = document.getElementById('mapBox');
    target.closest = (sel) => (sel === '#mapBox' ? target : null);
    mapDrag({ type: 'pointerdown', button: 0, clientX: 10, clientY: 10, target });
    mapDrag({ type: 'pointermove', clientX: 15, clientY: 10, target });
    assert.ok(cx('Tulle (19)') > before);
    mapDrag({ type: 'pointerup', target });
    mapPick('Tulle (19)');
    assert.equal(document.getElementById('mapPlace').innerHTML, '', 'fin de glissé, pas un clic');
    mapFit('');
  });

  test('carte : la frise des décennies, naissances et migrations au fil du temps', () => {
    localStorage.setItem('lignee.geo.v2', JSON.stringify({ 'Tulle (19)': { lat: 45.27, lon: 1.77 }, 'Brive-la-Gaillarde (19)': { lat: 45.16, lon: 1.53 }, 'Bordeaux (33)': { lat: 44.84, lon: -0.58 } }));
    loadTree([
      person('p', { given: 'Jean', surname: 'Roux', birthDate: '1852', birthPlace: 'Tulle (19)' }),
      person('c', { given: 'Anne', surname: 'Roux', birthDate: '1884', birthPlace: 'Brive-la-Gaillarde (19)', fatherId: 'p' }),
      person('g', { given: 'Paul', surname: 'Roux', birthDate: '1913', birthPlace: 'Bordeaux (33)', fatherId: 'c' }),
    ]);
    const out = view('map');
    const svg = () => document.getElementById('mapBox').innerHTML;
    const time = () => document.getElementById('mapTime').innerHTML;
    assert.match(out, /<input type="range" id="map-year" min="1859" max="1919" step="10" value="1919"/);
    assert.match(out, /Toutes les années/);
    const frame = /cx="([\d.-]+)"[^>]*data-name="Tulle/.exec(out)[1];

    setMapYear(1889);
    assert.match(time(), /Jusqu’en 1889/);
    assert.match(svg(), /data-name="Brive-la-Gaillarde \(19\)"/);
    assert.doesNotMatch(svg(), /data-name="Bordeaux \(33\)"/, 'pas encore né à Bordeaux');
    assert.match(svg(), /class="pt fresh"[^>]*data-name="Brive/, 'née dans la décennie');
    assert.match(svg(), /class="mv s0 fresh"/, 'migration de la décennie');
    assert.equal(/cx="([\d.-]+)"[^>]*data-name="Tulle/.exec(svg())[1], frame, 'le cadre ne bouge pas');
    setMapYear(1919);
    assert.match(svg(), /class="mv s0"/, 'migration d’avant : plus en évidence');
    assert.match(svg(), /class="mv s0 fresh"/);

    // Borne basse : nés à partir de 1900 seulement ; elle repousse la borne haute
    assert.match(out, /<input type="range" id="map-from" min="1850" max="1910" step="10" value="1850"/);
    setMapFrom(1900);
    assert.match(time(), /De 1900 à 1919/);
    assert.doesNotMatch(svg(), /→ Brive/, 'Anne, née en 1884 : hors de la période');
    assert.match(svg(), /→ Bordeaux/);
    assert.doesNotMatch(svg(), /data-name="Tulle/);
    assert.match(document.getElementById('mapMoves').innerHTML, /Migrations <span class="n">1<\/span>.*Paul ROUX/);
    setMapYear(1889);
    assert.match(time(), /De 1880 à 1889/, 'la borne haute avant la basse : la basse suit');
    setMapFrom(1900);
    assert.match(time(), /De 1900 à 1909/);
    assert.match(document.getElementById('mapMoves').innerHTML, /Aucune migration pour ces années/);
    setMapFrom(1850);
    assert.match(time(), /Jusqu’en 1909/, 'la première décennie : pas de borne basse');
    setMapYear(null);
    setMapFrom(1900);
    assert.match(time(), /Depuis 1900/);
    setMapFrom(null);
    setMapYear(1919);

    // Lecture : depuis la première décennie, puis pause ; « Tout » revient à toute la carte
    mapPlay();
    assert.match(time(), /data-act="map-play" aria-pressed="true"/);
    assert.match(time(), /Jusqu’en 1859/);
    mapPlay();
    assert.match(time(), /data-act="map-play" aria-pressed="false"/);
    setMapYear(null);
    assert.match(time(), /Toutes les années/);
    assert.match(time(), /data-act="map-all" id="mapAll" hidden>/);
  });

  test('carte : migrations en couleur par période, légende et liste', () => {
    localStorage.setItem('lignee.geo.v2', JSON.stringify({ 'Tulle (19)': { lat: 45.27, lon: 1.77 }, 'Brive-la-Gaillarde (19)': { lat: 45.16, lon: 1.53 }, 'Bordeaux (33)': { lat: 44.84, lon: -0.58 } }));
    loadTree([
      person('a', { given: 'Ana', surname: 'Ferrand', birthDate: '1705', birthPlace: 'Tulle (19)', deathPlace: 'Bordeaux (33)' }),
      person('b', { given: 'Basile', surname: 'Ferrand', birthDate: '1801', birthPlace: 'Tulle (19)', deathPlace: 'Brive-la-Gaillarde (19)' }),
      person('c', { given: 'Céleste', surname: 'Ferrand', birthDate: '1902', birthPlace: 'Brive-la-Gaillarde (19)', deathPlace: 'Bordeaux (33)' }),
      person('d', { given: 'Denis', surname: 'Ferrand', birthPlace: 'Bordeaux (33)', deathPlace: 'Tulle (19)' }),
    ]);
    const out = view('map');
    const legend = () => document.getElementById('mapLegend').innerHTML;
    setMapYear(null); // legend and list redrawn in their places
    assert.match(out, /class="mv s0"[^>]*mvEnd-s0/);
    assert.match(out, /class="mv s1"/);
    assert.match(out, /class="mv s2"/);
    assert.match(out, /class="mv su"/);
    assert.match(legend(), /<ul class="mv-legend" aria-label="Période de naissance"><li><span class="mv-key s0" aria-hidden="true"><\/span>1700–1769 <span class="n">1<\/span><\/li>/);
    assert.match(legend(), /1770–1839.*1840–1909.*Date inconnue <span class="n">1<\/span>/);
    const list = document.getElementById('mapMoves').innerHTML;
    assert.match(list, /Ana FERRAND.*Basile FERRAND.*Céleste FERRAND.*Denis FERRAND/, 'les plus anciennes naissances d’abord, date inconnue à la fin');
    // Sur la frise : les dates inconnues sortent, les couleurs restent celles de leur période
    setMapYear(1849);
    assert.match(legend(), /1840–1909 <span class="n">0<\/span>.*Date inconnue <span class="n">0<\/span>/);
    assert.doesNotMatch(document.getElementById('mapBox').innerHTML, /class="mv su/);
    assert.match(document.getElementById('mapBox').innerHTML, /class="mv s1/);
    setMapYear(null);
  });
});

describe('fiche : événements, sources, galerie', () => {
  const rich = () => loadTree([
    person('a', {
      given: 'Anne', surname: 'Roux', sex: 'F', situation: 'married', birthDate: '12/03/1932', deathDate: '1990', birthPlace: 'Lyon', notes: 'Note',
      events: [{ id: 'e1', type: 'baptism', date: '1932', place: 'Lyon', note: 'Parrain' }],
      sources: [{ id: 's1', fact: 'birth', kind: 'birth', title: 'Acte', place: 'AD', ref: '3E', note: 'Texte', photo: 'data:image/jpeg;base64,AAAA' }],
      media: [{ id: 'm1', photo: 'data:image/jpeg;base64,AAAA', title: 'Noce', date: '1950', note: 'Lyon', tags: [{ id: 'b', x: 'bad"', y: 20 }] }],
    }),
    person('b', { given: 'Paul', surname: 'Blanc', sex: 'M' }),
    person('c', { given: 'Léa', sex: 'F', motherId: 'a', fatherId: 'b' }),
    person('z', { given: 'Yves', sex: 'M' }),
  ], [
    { id: 'u1', a: 'a', b: 'b', type: 'married', date: '1950', end: 'divorce', endDate: '1960', place: 'Lyon' },
    { id: 'u2', a: 'a', b: 'z', type: 'cohabiting', date: '1970', place: '' },
  ]);

  beforeEach(() => {
    resetApp();
    rich();
    S.focus = 'a';
    renderAll(true);
  });

  test('sources, événements, fin d’union, ajout d’enfant par conjoint', () => {
    const fiche = html('paneRecord');
    assert.ok(fiche.includes('Baptême'));
    assert.ok(fiche.includes('Acte'));
    assert.ok(fiche.includes('fin : Divorce, 1960'));
    assert.ok(fiche.includes('Ajouter un enfant avec Yves BLANC') || fiche.includes('Ajouter un enfant avec Yves'));
    assert.ok(fiche.includes('class="meds"'));
    assert.match(fiche, /Ouvrez une photo pour identifier les personnes/);
    assert.match(fiche, /<span class="med-n" title="2 personnes identifiées">2<\/span>/, 'sa fiche (sans repère) et Paul');
  });

  test('fiche en fenêtre : frise de vie, ouverture et fermeture', () => {
    openPersonDlg('a');
    const card = html('personCard');
    assert.ok(card.includes('Mariage'));
    assert.ok(card.includes('Divorce'));
    assert.equal(el('personDlg').hidden, false);
    closePersonDlg();
    assert.equal(el('personDlg').hidden, true);
  });

  test('visionneuse : repère neutralisé, identification, retrait', async () => {
    S.media.get('m1').note = 'Lyon, avec Léa et Yves';
    openMedia('m1');
    assert.ok(html('mediaCard').includes('left:0%;top:20%'), 'position piégée remise à zéro');
    assert.match(html('mediaCard'), /class="hint tag-hint">Pour identifier quelqu’un, cliquez sur son visage/);
    assert.match(html('mediaCard'), /class="media-pic can-tag"/);
    // Repères invisibles, sans numéro ; le survol d'un nom éclaire son repère
    assert.match(html('mediaCard'), /class="tag-pin" type="button" data-tag="1"[^>]*><span class="tag-name"><b>Paul <span class="sur">BLANC<\/span><\/b><\/span><\/button>/);
    assert.equal((html('mediaCard').match(/class="tag-pin/g) || []).length, 1, 'Anne, sans repère : pas sur l’image');
    assert.match(html('mediaCard'), /<li class="tag-chip" data-tag="0"><button class="tag-who" type="button" data-act="media-person" data-id="a">/, 'mais dans la liste');
    assert.match(html('mediaCard'), /<li class="tag-chip" data-tag="1"><button class="tag-who"/);
    assert.doesNotMatch(html('mediaCard'), /class="tag-n"/);
    const pinEl = document.querySelector('.tag-pin[data-tag="1"]');
    const row = { closest: () => ({ dataset: { tag: '1' } }) };
    highlightTag(row, true);
    assert.ok(pinEl.classList.contains('lit'));
    highlightTag(row, false);
    assert.ok(!pinEl.classList.contains('lit'));
    highlightTag({ closest: () => null }, true); // ailleurs que sur un nom : rien
    assert.ok(html('mediaCard').includes('Paul BLANC'));
    const pic = el('mediaPic');
    pic.querySelector = () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }) });
    placePin(pic, { target: { closest: () => null }, clientX: 100, clientY: 50 });
    assert.ok(html('mediaCard').includes('id="tagFind"'), 'un champ de recherche, pas une liste de 200 noms');
    assert.match(html('mediaCard'), /Tapez un nom/, 'personne nommée dans la légende : rien à proposer d’office');
    S.media.get('m1').note = 'Avec Léa Blanc';
    S.people.get('c').surname = 'Blanc';
    placePin(pic, { target: { closest: () => null }, clientX: 100, clientY: 50 });
    assert.match(html('mediaCard'), /data-act="tag-pick" data-id="c">Léa BLANC/, 'nommée dans la légende : proposée d’office');
    // La recherche ne redessine que les résultats ; les personnes déjà identifiées ne sont pas proposées
    onTagFind('blanc');
    assert.match(el('tagHits').innerHTML, /data-id="c">Léa BLANC/);
    assert.doesNotMatch(el('tagHits').innerHTML, /Paul BLANC/, 'déjà identifié');
    onTagFind('zzz');
    assert.match(el('tagHits').innerHTML, /Personne ne correspond/);
    cancelPin();
    assert.ok(!html('mediaCard').includes('id="tagFind"'));
    placePin(pic, { target: { closest: () => null }, clientX: 100, clientY: 50 });
    await addTag('c');
    assert.equal(S.media.get('m1').tags.length, 3);
    await removeTag(0);
    assert.equal(S.media.get('m1').tags.length, 2);
    closeMedia();
    assert.equal(el('mediaDlg').hidden, true);
  });

  test('visionneuse : modifier la légende sur place, annulable', async () => {
    openMedia('m1');
    assert.match(html('mediaCard'), /data-act="caption-edit">modifier le titre, la date, la légende</);
    assert.match(html('mediaCard'), /<h2 id="mdTitle">[^<]*<\/h2><button class="icon-btn md-pen" type="button" data-act="caption-edit"/, 'le titre se modifie depuis l’en-tête');
    editCaption(true);
    assert.match(html('mediaCard'), /id="mdEditNote" rows="3">Lyon</);
    el('mdEditTitle').value = 'Mariage';
    el('mdEditDate').value = '1950';
    el('mdEditNote').value = ' Geneviève (en haut), Paul ';
    await saveCaption();
    const m = S.media.get('m1');
    assert.deepEqual([m.title, m.date, m.note], ['Mariage', '1950', 'Geneviève (en haut), Paul']);
    assert.ok(m.tags.length, 'les identifications restent');
    assert.match(html('mediaCard'), /<h2 id="mdTitle">Mariage<\/h2>/);
    await A.undo();
    assert.equal(S.media.get('m1').title, 'Noce');
    // Fiche d'une personne identifiée en cours de saisie : son enregistrement réécrirait l'image
    A.startEdit('a');
    editCaption(true);
    assert.doesNotMatch(html('mediaCard'), /id="mdEditNote"/);
    A.cancelEdit();
    closeMedia();
  });

  test('visionneuse : image précédente et suivante, dans l’ordre de la galerie, au bouton ou au clavier', () => {
    loadTree([
      person('a', { given: 'Anne', surname: 'Roux', sex: 'F', media: [
        { id: 'm1', photo: 'data:image/jpeg;base64,AAAA', title: 'Noce' },
        { id: 'm2', photo: 'data:image/jpeg;base64,AAAA', title: 'Baptême' },
      ] }),
      person('b', { given: 'Paul', surname: 'Blanc', sex: 'M', media: [{ id: 'm3', photo: 'data:image/jpeg;base64,AAAA', title: 'Pêche', tags: [{ id: 'a', x: 5, y: 5 }] }] }),
    ]);
    S.focus = 'a';
    S.tab = 'record';
    renderAll();
    assert.match(html('paneRecord'), /data-act="media-open" data-id="m1" data-group="person:a"/);
    openMedia('m1', 'person:a');
    assert.match(html('mediaCard'), /<span class="n">1 \/ 3<\/span>/, 'ses images et celles où elle est identifiée');
    assert.ok(stepMedia(1));
    assert.match(html('mediaCard'), /Baptême.*2 \/ 3/s);
    stepMedia(1);
    assert.match(html('mediaCard'), /Pêche.*3 \/ 3/s);
    stepMedia(1);
    assert.match(html('mediaCard'), /Noce.*1 \/ 3/s, 'on repart du début');
    stepMedia(-1);
    assert.match(html('mediaCard'), /Pêche/, 'et à l’envers');
    // Pas pendant qu'un repère attend sa personne
    const pic = { querySelector: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) }) };
    placePin(pic, { target: { closest: () => null }, clientX: 10, clientY: 10 });
    assert.equal(stepMedia(1), false);
    cancelPin();
    closeMedia();
    // Ouverte hors d'une galerie, ou avec une seule image : pas de navigation
    openMedia('m3');
    assert.doesNotMatch(html('mediaCard'), /media-step/);
    assert.equal(stepMedia(1), false);
    closeMedia();
  });

  test('recto et verso : badge sur la vignette, deux faces dans la visionneuse, identification sur le recto', () => {
    loadTree([
      person('a', { given: 'Anne', surname: 'Roux', sex: 'F', media: [
        { id: 'm1', photo: 'data:image/jpeg;base64,RECTO', back: 'data:image/jpeg;base64,VERSO', title: 'Contrat', tags: [{ id: 'a', x: 10, y: 10 }] },
        { id: 'm2', photo: 'data:image/jpeg;base64,SEUL', title: 'Portrait' },
      ] }),
    ]);
    S.focus = 'a';
    S.tab = 'record';
    renderAll();
    assert.match(html('paneRecord'), /data-id="m1"[^>]*>.*<span class="med-rv" title="Recto et verso">R\/V<\/span>/s);
    openMedia('m1', 'person:a');
    let card = html('mediaCard');
    assert.match(card, /data-act="media-side" data-back="0" aria-pressed="true">Recto/);
    assert.match(card, /src="data:image\/jpeg;base64,RECTO"/);
    assert.match(card, /tag-pin/, 'les personnes sur le recto');
    showMediaSide(true);
    card = html('mediaCard');
    assert.match(card, /src="data:image\/jpeg;base64,VERSO" alt="Contrat \(Verso\)"/);
    assert.doesNotMatch(card, /tag-pin|can-tag/, 'pas d’identification sur le verso');
    assert.match(card, /Les personnes s’identifient sur le recto/);
    const pic = { querySelector: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) }) };
    placePin(pic, { target: { closest: () => null }, clientX: 10, clientY: 10 });
    assert.doesNotMatch(html('mediaCard'), /tag-pick/, 'aucun repère posé sur le verso');
    stepMedia(1); // image suivante : de nouveau le recto
    card = html('mediaCard');
    assert.match(card, /SEUL/);
    assert.doesNotMatch(card, /media-sides/, 'une seule face : pas de bascule');
    stepMedia(1);
    assert.match(html('mediaCard'), /RECTO/);
    closeMedia();
    showMediaSide(true); // visionneuse fermée : rien
  });

  test('image supprimée : la visionneuse se ferme', () => {
    openMedia('absente');
    assert.equal(el('mediaDlg').hidden, true);
    openMedia('m1');
    S.media.delete('m1');
    renderMedia();
    assert.equal(el('mediaDlg').hidden, true, 'disparue pendant qu’elle s’affiche');
  });
});

describe('recherche rapide', () => {
  const find = el('find');
  beforeEach(() => {
    openExample();
    find.value = 'cam';
    document.activeElement = find;
    onFindInput();
  });

  test('suggestions, aucune correspondance', () => {
    assert.ok(html('findList').includes('Camille'));
    find.value = 'zzz';
    onFindInput();
    assert.ok(html('findList').includes('Aucune personne'));
  });

  test('clavier : flèches, Entrée, Échap, autre touche', () => {
    assert.equal(onFindKey({ key: 'ArrowDown' }, () => {}), true);
    assert.equal(onFindKey({ key: 'ArrowUp' }, () => {}), true);
    let picked = null;
    assert.equal(onFindKey({ key: 'Enter' }, (id) => { picked = id; }), true);
    assert.ok(picked);
    find.value = 'cam';
    assert.equal(onFindKey({ key: 'Escape' }, () => {}), true);
    assert.equal(find.value, '');
    assert.equal(onFindKey({ key: 'Escape' }, () => {}), true);
    assert.equal(onFindKey({ key: 'a' }, () => {}), false);
  });

  test('voir tout, choix, fermeture, actualisation', () => {
    find.value = 'bertrand';
    onFindInput();
    let shown = false;
    showAllFind(() => { shown = true; });
    assert.ok(shown);
    assert.equal(S.query, 'bertrand');
    find.value = 'cam';
    onFindInput();
    let got = null;
    pickFind('x', (id) => { got = id; });
    assert.equal(got, 'x');
    closeFind(false);
    el('findList').hidden = false;
    document.activeElement = find;
    find.value = 'cam';
    refreshFind();
    assert.ok(html('findList').includes('Camille'));
  });

  test('liste longue : lien vers le registre', () => {
    const many = Array.from({ length: 12 }, (_, i) => person('p' + i, { given: 'Jean' + i, surname: 'Martin' }));
    loadTree(many);
    find.value = 'martin';
    document.activeElement = find;
    onFindInput();
    assert.ok(html('findList').includes('Voir les 12 résultats'));
  });
});

describe('choix d’un conjoint', () => {
  const input = el('f-spouse');
  beforeEach(() => {
    openExample();
    S.edit = { id: S.focus, unions: [], draft: {} };
    input.value = 'mi';
    document.activeElement = input;
    onPickInput('f-spouse');
  });

  test('suggestions, clavier, Échap', () => {
    assert.ok(html('f-spouseList').includes('role="option"'));
    assert.equal(onPickKey({ key: 'ArrowDown' }, 'f-spouse', () => {}), true);
    let picked = null;
    assert.equal(onPickKey({ key: 'Enter' }, 'f-spouse', (id) => { picked = id; }), true);
    assert.ok(picked);
    assert.equal(onPickKey({ key: 'Escape' }, 'f-spouse', () => {}), true);
    assert.equal(input.value, '');
    assert.equal(onPickKey({ key: 'x' }, 'f-spouse', () => {}), false);
    closePick('f-spouse');
  });

  test('aucun résultat, liste longue', () => {
    input.value = 'zzz';
    onPickInput('f-spouse');
    assert.ok(html('f-spouseList').includes('Aucune personne'));
    loadTree(Array.from({ length: 15 }, (_, i) => person('p' + i, { given: 'Jean', surname: 'Martin' })));
    input.value = 'martin';
    onPickInput('f-spouse');
    assert.ok(html('f-spouseList').includes('autres') || html('f-spouseList').includes('3 autre'));
  });
});

describe('bibliothèque de sources', () => {
  beforeEach(openExample);

  test('chaque document une fois, avec qui le cite ; avertissement dans le formulaire', async () => {
    const { sourceLibrary } = await import('../js/ui/analysis.js');
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', citations: [{ id: 'c1', source: 'S1', fact: 'union:u' }] }),
      person('b', { given: 'Marie', surname: 'Roux', citations: [{ id: 'c2', source: 'S1', fact: 'union:u' }] }),
      person('c', { given: 'Paul', sources: [{ id: 'old', kind: 'census', title: 'Recensement 1906' }] }),
    ], [{ id: 'u', a: 'a', b: 'b' }]);
    S.sources.set('S1', { kind: 'marriage', title: 'Mariage', place: 'Lyon', ref: 'n°12' });
    const lib = sourceLibrary();
    assert.deepEqual(lib.map((x) => [x.src.title, x.cites.map((c) => c.id)]), [['Mariage', ['a', 'b']], ['Recensement 1906', ['c']]]);
    S.focus = 'a';
    const out = view('sources');
    assert.ok(out.includes('2 documents, dont 1 partagé'));
    assert.ok(out.includes('Mariage · Lyon · n°12'));
    S.sources.set('S1', { ...S.sources.get('S1'), photo: 'data:image/png;base64,A', back: 'data:image/png;base64,B' });
    const zoomable = view('sources');
    assert.match(zoomable, /<img class="lib-pic zoomable" src="data:image\/png;base64,A" alt="Mariage"[^>]*data-act="photo-zoom"[^>]*data-pair="S1" data-side="0">/, 'le document s’agrandit au clic');
    assert.match(zoomable, /src="data:image\/png;base64,B" alt="Mariage \(Verso\)"/, 'son verso aussi');
    assert.ok(out.includes('data-id="b"'));
    S.tab = 'record';
    A.startEdit('a');
    renderAll(true);
    assert.ok(html('paneRecord').includes('aussi cité par Marie ROUX'), 'formulaire : document partagé signalé');
    A.cancelEdit();
  });
});

describe('bibliothèque de sources : actes de naissance', () => {
  beforeEach(openExample);

  test('tous écrits « Acte n°16 · Ville (département) »', async () => {
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', birthPlace: 'la Borie, Hautefort (Dordogne)', citations: [{ id: 'c1', source: 'S1', fact: 'birth' }] }),
      person('f', { given: 'Paul', surname: 'Roux', citations: [{ id: 'c2', source: 'S1', fact: 'birth', role: 'father' }] }),
      person('b', { given: 'Marie', surname: 'Roux', birthPlace: 'Lyon (69)', citations: [{ id: 'c3', source: 'S2', fact: 'birth' }] }),
      person('c', { given: 'Anne', surname: 'Roux', citations: [{ id: 'c4', source: 'S3', fact: 'birth' }] }),
      person('d', { given: 'Luc', surname: 'Roux', citations: [{ id: 'c5', source: 'S4', fact: 'birth' }] }),
    ]);
    S.sources = new Map([
      ['S1', { kind: 'birth', title: 'Acte n°4' }],
      ['S2', { kind: 'birth', title: 'Naissance de Marie', ref: '16' }],
      ['S3', { kind: 'birth', title: 'Naissance d’Anne', place: 'Tulle (19)', ref: 'AD19, 4 E 12, vue 35' }],
      ['S4', { kind: 'birth', title: 'Naissance de Luc' }],
    ]);
    S.focus = 'a';
    const out = view('sources');
    assert.ok(out.includes('Acte n°4 · Hautefort (24)'), 'ville de naissance de l’enfant, pas du père ; numéro du département');
    assert.ok(out.includes('Acte n°16 · Lyon (69)</p>'), 'numéro pris dans la référence, pas répété');
    assert.ok(out.includes('Acte de naissance · Tulle (19)<small class="lib-ref">AD19, 4 E 12, vue 35</small>'), 'sans numéro : la cote dessous');
    assert.ok(out.includes('Naissance de Luc'), 'ni numéro ni lieu : le titre tel quel');
  });
});

describe('bibliothèque de sources : filtres', () => {
  beforeEach(openExample);

  test('par nature et par texte, sans redessiner le champ de recherche', async () => {
    const { setLibraryFilter } = await import('../js/ui/analysis.js');
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', citations: [{ id: 'c1', source: 'S1', fact: '' }, { id: 'c2', source: 'S2', fact: '' }] }),
      person('b', { given: 'Marie', surname: 'Durand', citations: [{ id: 'c3', source: 'S3', fact: '' }] }),
    ]);
    S.sources = new Map([['S1', { kind: 'marriage', title: 'Mariage', place: 'Lyon' }], ['S2', { kind: 'census', title: 'Recensement 1906' }], ['S3', { kind: 'birth', title: 'Naissance', place: 'Paris' }]]);
    S.focus = 'a';
    const out = view('sources');
    assert.match(out, /data-act="lib-kind" data-key="" aria-pressed="true">Toutes <span class="n">3<\/span>/, 'les natures en boutons, avec leur nombre');
    assert.ok(out.includes('id="lib-q"'));
    const list = () => document.getElementById('libList').innerHTML;
    setLibraryFilter('census');
    assert.ok(list().includes('Recensement 1906') && !list().includes('Mariage'));
    setLibraryFilter('', 'lyon');
    assert.ok(list().includes('Mariage') && !list().includes('Recensement'));
    setLibraryFilter('', 'marie durand');
    assert.ok(list().includes('Paris'), 'prénom puis nom');
    setLibraryFilter('', 'durand marie');
    assert.ok(list().includes('Paris'), 'nom puis prénom');
    setLibraryFilter('', 'durand');
    assert.ok(list().includes('Paris') && !list().includes('Mariage'), 'recherche par personne');
    setLibraryFilter('', 'zzz');
    assert.ok(list().includes('Aucun document ne correspond'));
    setLibraryFilter('', '');
  });

  test('par lettre du nom, à côté de la recherche', async () => {
    const { setLibraryLetter } = await import('../js/ui/analysis.js');
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', citations: [{ id: 'c1', source: 'S1', fact: '' }] }),
      person('b', { given: 'Marie', surname: 'Durand', citations: [{ id: 'c3', source: 'S3', fact: '' }] }),
    ]);
    S.sources = new Map([['S1', { kind: 'marriage', title: 'Mariage', place: 'Lyon' }], ['S3', { kind: 'birth', title: 'Naissance', place: 'Paris' }]]);
    S.focus = 'a';
    const out = view('sources');
    assert.match(out, /<div class="filter-find"><label class="find-box">.*id="lib-q".*<nav class="reg-letters"/, 'les lettres sur la ligne de la recherche');
    assert.match(out, /data-act="lib-letter" data-letter="R" aria-pressed="false">R/);
    assert.match(out, /data-act="lib-letter" data-letter="B" aria-pressed="false" disabled>/, 'lettre sans nom grisée');
    const list = () => document.getElementById('libList').innerHTML;
    setLibraryLetter('D');
    assert.ok(list().includes('Paris') && !list().includes('Lyon'));
    setLibraryLetter('D');
    assert.ok(list().includes('Paris') && list().includes('Lyon'), 'la même lettre : tout revient');
  });
});

describe('archives : une vue à part des sources', () => {
  beforeEach(openExample);

  test('les papiers de famille dans Archives, plus parmi les actes', async () => {
    const { setLibraryFilter } = await import('../js/ui/analysis.js');
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', citations: [{ id: 'c1', source: 'S1', fact: '' }, { id: 'c2', source: 'F1', fact: '' }] }),
      person('b', { given: 'Marie', surname: 'Durand', citations: [{ id: 'c3', source: 'F2', fact: '' }] }),
    ]);
    S.sources = new Map([['S1', { kind: 'marriage', title: 'Mariage' }], ['F1', { kind: 'family', title: 'Lettre de 1915' }], ['F2', { kind: 'family', title: 'Carte postale' }]]);
    S.focus = 'a';
    const sources = view('sources');
    assert.ok(sources.includes('Mariage') && !sources.includes('Lettre de 1915'), 'pas parmi les actes');
    assert.ok(sources.includes('1 document.'));
    assert.ok(!sources.includes('<option value="family"'));
    const archives = view('archives');
    assert.ok(archives.includes('data-view="archives" aria-pressed="true">Archives'));
    assert.ok(archives.includes('Lettre de 1915') && archives.includes('Carte postale') && !archives.includes('Mariage'));
    assert.ok(archives.includes('2 documents : les papiers de famille'));
    assert.ok(!archives.includes('data-act="lib-kind"') && archives.includes('id="lib-q"'), 'une seule nature : pas de choix');
    assert.ok(archives.includes('ROUX - 1 document'));
    setLibraryFilter(undefined, 'durand');
    const list = document.getElementById('libList').innerHTML;
    assert.ok(list.includes('Carte postale') && !list.includes('Lettre'));
    setLibraryFilter('', '');
    S.sources = new Map([['S1', { kind: 'marriage', title: 'Mariage' }]]);
    assert.ok(view('archives').includes('Aucune archive dans cet arbre'));
  });
});

describe('bibliothèque de sources : ordre', () => {
  beforeEach(openExample);

  test('par nature, puis par personne citée (nom puis prénom), puis par numéro', async () => {
    const { sourceLibrary } = await import('../js/ui/analysis.js');
    loadTree([
      person('g', { given: 'Georges', surname: 'BOURREL', citations: [{ id: 'c1', source: 'D10', fact: 'death' }] }),
      person('o', { given: 'Olivier', surname: 'BOURREL', citations: [{ id: 'c2', source: 'D1094', fact: 'death' }] }),
      person('a', { given: 'Alice', surname: 'BOURREL', citations: [{ id: 'c3', source: 'D14', fact: 'death' }, { id: 'c4', source: 'D3', fact: 'death' }] }),
      person('m', { given: 'Monique', surname: 'LAMBORRE', citations: [{ id: 'c5', source: 'B2', fact: 'birth' }] }),
      // Une femme enregistrée avec son seul nom de jeune fille : rangée à ce nom, pas en tête
      person('z', { given: 'Anna', surname: '', maidenName: 'BOURREL', sex: 'F', citations: [{ id: 'c6', source: 'D757', fact: 'death' }] }),
      person('x', { given: 'Sans nom', citations: [{ id: 'c7', source: 'D1', fact: 'death' }] }),
    ]);
    S.sources = new Map([['D10', { kind: 'death', title: 'Acte n°10' }], ['D1094', { kind: 'death', title: 'Acte n°1094' }],
      ['D14', { kind: 'death', title: 'Acte n°14' }], ['D3', { kind: 'death', title: 'Acte n°3' }], ['B2', { kind: 'birth', title: 'Acte n°2' }],
      ['D757', { kind: 'death', title: 'Acte n°757' }], ['D1', { kind: 'death', title: 'Acte n°1' }]]);
    assert.deepEqual(sourceLibrary().map((x) => x.src.title), ['Acte n°2', 'Acte n°3', 'Acte n°14', 'Acte n°757', 'Acte n°10', 'Acte n°1094', 'Acte n°1']);
    // Un en-tête par famille, avec son nombre d'actes ; les fiches sans nom à la fin
    S.focus = 'g';
    const out = view('sources');
    const heads = [...out.matchAll(/<h4>([^<]*)<\/h4>/g)].map((m) => m[1]);
    assert.deepEqual(heads, ['LAMBORRE - 1 acte', 'BOURREL - 5 actes', 'Sans nom - 1 acte']);
  });
});
