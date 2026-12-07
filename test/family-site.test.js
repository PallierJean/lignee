/**
 * Site familial : données réduites (règles de confidentialité, options), fichier HTML produit
 * (échappement, politique de sécurité, aucune adresse réseau) et fenêtre Exporter.
 */
import assert from 'node:assert/strict';
import { test, describe, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { S } from '../js/state.js';
import { setLang } from '../js/i18n.js';
import { DICT } from '../js/i18n.js';
import {
  presumedLiving, estimatedBirthYear, hiddenPeople, buildSiteData, sitePhotos, livingCount, knownDead,
  SITE_TEXTS, LIVING_YEARS,
} from '../js/model/family-site.js';
import {
  jsonForScript, buildSiteHtml, sha256, sitePolicy, loadViewer, embedPhotos, buildFamilySite, estimateSiteSize, formatSize,
  portableImage, VIEWER_FILES, PORTRAIT_BYTES, GALLERY_BYTES,
} from '../js/services/family-site.js';
import { makeDb, personHtml, page } from '../js/site/viewer.js';
import { openTransfer, renderSiteInfo, exportFamilySite } from '../js/ui/transfer.js';
import { afterData } from '../js/ui/render.js';
import { example, loadTree, person, resetApp } from './helpers.js';

const NOW = new Date('2026-12-07T12:00:00Z');
const PIC = 'data:image/jpeg;base64,/9j/AAAA';
const X = '"><img src=x onerror=alert(1)></script><!--';
const viewer = {
  script: readFileSync(new URL('../js/site/viewer.js', import.meta.url), 'utf8'),
  style: readFileSync(new URL('../js/site/viewer.css', import.meta.url), 'utf8'),
};
const el = (id) => document.getElementById(id);

/** Une famille : grands-parents morts, parents nés en 1950 et 1955 (vivants), un enfant de 1985. */
function family() {
  loadTree([
    person('gp', { given: 'Louis', surname: 'Garnier', sex: 'M', birthDate: '1890', deathDate: '1960', deathPlace: 'Lyon (69)', notes: 'Mineur' }),
    person('gm', { given: 'Rose', surname: 'Garnier', maidenName: 'Faure', sex: 'F', birthDate: '1895', deceased: true }),
    person('pa', { given: 'Paul', surname: 'Garnier', sex: 'M', birthDate: '1950', birthPlace: 'Lyon (69)', fatherId: 'gp', motherId: 'gm', notes: 'Vivant', photo: PIC }),
    person('ma', { given: 'Anne', surname: 'Garnier', maidenName: 'Roche', sex: 'F', birthDate: '1955' }),
    person('ki', { given: 'Léo', surname: 'Garnier', sex: 'M', birthDate: '1985', fatherId: 'pa', motherId: 'ma' }),
  ], [
    { id: 'u1', a: 'gp', b: 'gm', type: 'married', date: '1920', place: 'Lyon (69)' },
    { id: 'u2', a: 'pa', b: 'ma', type: 'married', date: '1980', place: 'Lyon (69)' },
  ]);
}

beforeEach(() => {
  resetApp();
  setLang('fr');
});

describe('personnes présumées vivantes', () => {
  test('décès connu : date, lieu, case, inhumation ou crémation', () => {
    assert.equal(knownDead({ deathDate: '1990' }), true);
    assert.equal(knownDead({ deathPlace: 'Lyon' }), true);
    assert.equal(knownDead({ deceased: true }), true);
    assert.equal(knownDead({ events: [{ id: 'e', type: 'burial' }] }), true);
    assert.equal(knownDead({ events: [{ id: 'e', type: 'cremation', date: '2001' }] }), true);
    assert.equal(knownDead({ events: [{ id: 'e', type: 'census', date: '1901' }] }), false);
    assert.equal(knownDead(null), false);
  });

  test(`né il y a moins de ${LIVING_YEARS} ans ou sans date : vivant ; plus vieux : non`, () => {
    loadTree([
      person('a', { birthDate: '1950' }),
      person('b', { birthDate: '1900' }),
      person('c', {}),
      person('d', { birthDate: 'vers 1930' }),
      person('e', { birthDate: '1927' }),
      person('f', { birthDate: '1926' }),
      person('g', { birthDate: '1950', deathDate: '2001' }),
    ]);
    const living = (id) => presumedLiving(id, NOW);
    assert.equal(living('a'), true);
    assert.equal(living('b'), false);
    assert.equal(living('c'), true, 'rien ne permet de dire : présumé vivant');
    assert.equal(living('d'), true);
    assert.equal(living('e'), true, '99 ans');
    assert.equal(living('f'), false, '100 ans');
    assert.equal(living('g'), false);
    assert.equal(living('inconnu'), false);
  });

  test('année de naissance estimée : baptême, première union, aîné', () => {
    loadTree([
      person('bap', { events: [{ id: 'e', type: 'baptism', date: '1910' }] }),
      person('par', {}),
      person('kid', { fatherId: 'par', birthDate: '1915' }),
      person('kid2', { fatherId: 'par', birthDate: '1920' }),
      person('sp1', {}),
      person('sp2', {}),
      person('none', {}),
    ], [{ id: 'u', a: 'sp1', b: 'sp2', date: '1930' }]);
    assert.equal(estimatedBirthYear('bap'), 1910);
    assert.equal(estimatedBirthYear('par'), 1900);
    assert.equal(estimatedBirthYear('sp1'), 1915);
    assert.equal(estimatedBirthYear('none'), 0);
    assert.equal(estimatedBirthYear('absent'), 0);
    assert.equal(presumedLiving('par', NOW), false);
    assert.equal(presumedLiving('sp2', NOW), false);
    assert.equal(presumedLiving('none', NOW), true);
  });

  test('montrer les vivants : personne n’est masqué', () => {
    family();
    assert.deepEqual([...hiddenPeople({ living: false }, NOW)].sort(), ['ki', 'ma', 'pa']);
    assert.equal(hiddenPeople({ living: true }, NOW).size, 0);
    assert.equal(livingCount(NOW), 3);
  });
});

describe('données du site', () => {
  test('une personne vivante ne garde que ses liens', () => {
    family();
    const data = buildSiteData({}, NOW);
    const paul = data.people.find((p) => p.f && data.people.find((q) => q.id === p.f).g === 'Louis');
    assert.deepEqual(Object.keys(paul).sort(), ['f', 'h', 'id', 'mo']);
    const text = JSON.stringify(data);
    for (const secret of ['Paul', 'Anne', 'ROCHE', 'Léo', '1950', '1955', '1985', 'Vivant', PIC, '1980']) {
      assert.ok(!text.includes(secret), secret);
    }
    // Their union: the link only
    const u2 = data.unions.find((u) => u.a === paul.id || u.b === paul.id);
    assert.deepEqual(Object.keys(u2).sort(), ['a', 'b']);
    // The grandparents are shown in full, and their union
    const louis = data.people.find((p) => p.g === 'Louis');
    assert.equal(louis.s, 'GARNIER');
    assert.equal(louis.n, 'Mineur');
    assert.deepEqual(louis.d, { d: '1960', p: 'Lyon (69)' });
    const u1 = data.unions.find((u) => u.a === louis.id || u.b === louis.id);
    assert.equal(u1.t, 'Mariage');
    assert.equal(u1.d, '1920');
    assert.equal(data.root, louis.id, 'le site s’ouvre sur une personne montrée');
    assert.match(data.intro.join(' '), /dont 3 personnes vivantes/);
  });

  test('aucun identifiant ni champ technique', () => {
    family();
    S.people.get('gp').createdAt = 123456789;
    S.people.get('gp').example = true;
    S.people.get('gp').citations = [];
    const data = buildSiteData({ living: true }, NOW);
    const text = JSON.stringify(data);
    for (const key of ['createdAt', 'updatedAt', 'example', 'citations', 'fatherId', 'token', 'repo']) assert.ok(!text.includes(key), key);
    for (const id of ['"gp"', '"gm"', '"pa"', '"u1"']) assert.ok(!text.includes(id), id);
    assert.ok(data.people.every((p) => /^p\d+$/.test(p.id)));
    const allowed = new Set(['id', 'g', 's', 'm', 'x', 'y', 'b', 'd', 'dead', 'age', 'o', 'ev', 'n', 'src', 'ph', 'f', 'mo', 'h']);
    for (const p of data.people) for (const k of Object.keys(p)) assert.ok(allowed.has(k), k);
  });

  test('montrer les vivants : tout y est, avec l’avertissement de l’option', () => {
    family();
    const data = buildSiteData({ living: true }, NOW);
    const paul = data.people.find((p) => p.g === 'Paul');
    assert.equal(paul.ph, PIC);
    assert.equal(paul.n, 'Vivant');
    assert.ok(!data.people.some((p) => p.h));
  });

  test('options : sans notes, sans sources, sans photos', () => {
    family();
    S.people.get('gp').events = [{ id: 'e1', type: 'burial', date: '1960', place: 'Lyon', note: 'Caveau' }];
    S.people.get('gp').photo = PIC;
    S.sources.set('s1', { kind: 'death', title: 'Acte de décès', ref: 'n°12', note: 'secret', photo: PIC });
    S.people.get('gp').citations = [{ id: 'c1', source: 's1', fact: 'death' }];
    S.media.set('m1', { photo: PIC, title: 'Noces', note: 'Légende', tags: [{ id: 'gp' }, { id: 'gm' }] });
    S.media.set('m2', { photo: PIC, title: 'Baptême', tags: [{ id: 'gp' }, { id: 'ki' }] });
    S.media.set('m3', { photo: PIC, title: 'Sans personne', tags: [] });

    const all = buildSiteData({ photos: true, notes: true, sources: true }, NOW);
    const louis = all.people.find((p) => p.g === 'Louis');
    assert.equal(louis.ev[0].n, 'Caveau');
    assert.deepEqual(louis.src, [{ t: 'Acte de décès', f: 'Décès' }]);
    assert.ok(!JSON.stringify(all).includes('n°12'), 'ni cote ni note des sources');
    assert.equal(louis.ph, PIC);
    assert.deepEqual(all.media.map((m) => m.t), ['Noces'], 'une photo où figure un vivant reste à part');
    assert.equal(all.media[0].n, 'Légende');
    assert.equal(all.media[0].who.length, 2);

    const none = buildSiteData({ photos: false, notes: false, sources: false }, NOW);
    const louis2 = none.people.find((p) => p.g === 'Louis');
    assert.equal(louis2.n, undefined);
    assert.equal(louis2.ev[0].n, undefined);
    assert.equal(louis2.src, undefined);
    assert.equal(louis2.ph, undefined);
    assert.deepEqual(none.media, []);
    assert.deepEqual(sitePhotos({ photos: false }, NOW), []);
    assert.deepEqual(sitePhotos({ photos: true }, NOW), [PIC, PIC]);
  });

  test('textes de la visionneuse dans les deux langues', () => {
    for (const k of SITE_TEXTS) {
      assert.ok(('site.' + k) in DICT.fr, k);
      assert.ok(('site.' + k) in DICT.en, k);
      assert.notEqual(typeof DICT.fr['site.' + k], 'function', k);
    }
    family();
    setLang('en');
    const data = buildSiteData({}, NOW);
    assert.equal(data.lang, 'en');
    assert.equal(data.texts.living, 'Living person');
    assert.match(data.intro[0], /5 people/);
    assert.equal(data.title, 'Mon arbre');
  });
});

describe('fichier HTML', () => {
  test('le JSON ne peut pas fermer son élément', () => {
    const json = jsonForScript({ n: '</script><!-- & >' });
    assert.ok(!/[<>&]/.test(json));
    assert.deepEqual(JSON.parse(json), { n: '</script><!-- & >' });
  });

  test('politique de sécurité : empreintes du script et du style, rien d’autre', async () => {
    const policy = await sitePolicy('a', 'b');
    assert.equal(await sha256('a'), 'ypeBEsobvcr6wjGzmiPcTaeG7/gUfE5yuYB3ha/uSLs=');
    assert.match(policy, /^default-src 'none'; script-src 'sha256-ypeBEsobvcr6wjGzmiPcTaeG7\/gUfE5yuYB3ha\/uSLs='; style-src 'sha256-/);
    assert.match(policy, /img-src data:; base-uri 'none'; form-action 'none'$/);
  });

  test('famille d’exemple : aucune adresse réseau, tout échappé', async () => {
    const ex = example();
    ex.people[0].notes = 'Note ' + X;
    ex.people[0].given = 'Louis' + X;
    loadTree(ex.people, ex.unions);
    S.trees.get('principal').name = 'Famille ' + X;
    const { html, data } = await buildFamilySite({}, { now: NOW, viewer });
    assert.ok(!/https?:\/\/|\/\/[a-z0-9-]+\.[a-z]/i.test(html), 'aucune adresse réseau');
    const page0 = html.replace(/<script[^>]*>.*?<\/script>/gs, '');
    assert.ok(!/<[^>]*\b(src|href)=(["']|(?!["']))(?!data:|#)/i.test(page0), 'aucune ressource externe');
    assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import\s*\(|localStorage|indexedDB)\b/.test(viewer.script), 'la visionneuse ne charge ni n’enregistre rien');
    assert.ok(!html.includes('<img src=x'), 'rien d’injecté');
    assert.equal(html.match(/<script/g).length, 2);
    assert.equal(html.match(/<\/script>/g).length, 2);
    assert.match(html, /<title>Famille &quot;&gt;&lt;img/);
    assert.match(html, new RegExp(`script-src &#39;sha256-${(await sha256(viewer.script)).replace(/[+/]/g, '\\$&')}&#39;`));
    assert.match(html, /<html lang="fr">/);
    // The viewer reads the data as it is embedded
    const json = /<script type="application\/json" id="site-data">(.*?)<\/script>/s.exec(html)[1];
    assert.deepEqual(JSON.parse(json), data);
    const db = makeDb(data);
    for (const p of data.people) assert.ok(!personHtml(db, p.id).includes('<img src=x'), p.id);
    assert.ok(!page(db, '').html.includes('<img src=x'));
  });

  test('un fichier de la visionneuse qui fermerait son élément est refusé', async () => {
    await assert.rejects(buildSiteHtml({ title: 'x' }, { script: 'a</script>', style: '' }), /viewer/);
    await assert.rejects(buildSiteHtml({ title: 'x' }, { script: '', style: '<!--' }), /viewer/);
  });

  test('visionneuse lue sur le serveur ou sur GitHub Pages, à côté des scripts', async () => {
    const read = async (url) => ({ ok: true, text: async () => readFileSync(url, 'utf8') });
    const got = await loadViewer(read);
    assert.equal(got.script, viewer.script);
    assert.equal(got.style, viewer.style);
    assert.match(VIEWER_FILES.script.href, /\/js\/site\/viewer\.js$/);
    await assert.rejects(loadViewer(async () => ({ ok: false, status: 404 })), /404/);
  });

  test('photos : intégrées en data URL, celles qu’on ne lit pas retirées', async () => {
    const data = {
      people: [{ id: 'p1', ph: 'photos/A/a.jpg' }, { id: 'p2', ph: 'photos/A/missing.jpg' }, { id: 'p3' }],
      media: [{ src: 'photos/galerie/g.jpg', who: ['p1'] }, { src: 'photos/galerie/missing.jpg', who: ['p1'] }],
    };
    await embedPhotos(data, async (ph) => (ph.includes('missing') ? '' : PIC));
    assert.equal(data.people[0].ph, PIC);
    assert.equal('ph' in data.people[1], false);
    assert.deepEqual(data.media.map((m) => m.src), [PIC]);
    assert.equal(await portableImage(PIC), PIC);
    assert.equal(await portableImage('https://exemple.org/a.jpg'), '');
    S.mode = 'local';
    assert.equal(await portableImage('photos/A/a.jpg'), '');
  });

  test('taille estimée : les photos comptent, un fichier selon son dossier', () => {
    family();
    S.people.get('gp').photo = 'photos/GARNIER_Louis/l.jpg';
    S.media.set('m1', { photo: 'photos/galerie/g.jpg', tags: [{ id: 'gp' }] });
    const without = estimateSiteSize({ photos: false }, NOW);
    const withPhotos = estimateSiteSize({ photos: true }, NOW);
    assert.equal(without.photos, 0);
    assert.equal(withPhotos.photos, PORTRAIT_BYTES + GALLERY_BYTES);
    assert.ok(withPhotos.total > without.total);
    assert.equal(formatSize(2048), '2 Ko');
    assert.equal(formatSize(10), '1 Ko');
    assert.equal(formatSize(2.5 * 1024 * 1024), '2,5 Mo');
    assert.equal(formatSize(25 * 1024 * 1024), '25 Mo');
    setLang('en');
    assert.equal(formatSize(2.5 * 1024 * 1024), '2.5 MB');
  });
});

describe('fenêtre Exporter', () => {
  beforeEach(() => {
    family();
    afterData();
    globalThis.URL.createObjectURL = () => 'blob:x';
    globalThis.URL.revokeObjectURL = () => {};
    for (const id of ['site-photos', 'site-notes', 'site-sources']) el(id).checked = true;
    el('site-living').checked = false;
  });

  test('qui est masqué, puis l’avertissement quand on montre les vivants', () => {
    openTransfer('export');
    assert.match(el('siteInfo').innerHTML, /3 personnes présumées vivantes/);
    assert.match(el('siteInfo').innerHTML, /Taille estimée du fichier : \d+ Ko/);
    el('site-living').checked = true;
    renderSiteInfo();
    assert.match(el('siteInfo').innerHTML, /class="err">Attention/);
  });

  test('le site se télécharge ; arbre vide : rien', async () => {
    const saved = globalThis.fetch;
    globalThis.fetch = async (url) => ({ ok: true, text: async () => readFileSync(url, 'utf8') });
    try {
      const button = el('siteGo');
      await exportFamilySite(button);
      assert.match(el('exportHint').textContent, /mon-arbre-site-familial\.html/);
      assert.equal(button.disabled, false);
      globalThis.fetch = async () => ({ ok: false, status: 500 });
      await exportFamilySite();
      assert.equal(el('exportHint').textContent, 'Le site familial n’a pas pu être créé.');
      loadTree([]);
      await exportFamilySite();
      assert.match(el('exportHint').textContent, /vide/);
    } finally {
      globalThis.fetch = saved;
    }
  });
});
