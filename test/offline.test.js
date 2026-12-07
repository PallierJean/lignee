import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { requestPolicy, cacheName, staleCaches, CACHE_PREFIX } from '../js/model/offline.js';
import { appFiles, referencedFiles, siteVersion, fillWorker, buildWorker, APP_PARTS } from '../scripts/precache.mjs';
import { S } from '../js/state.js';
import { t } from '../js/i18n.js';
import { setupOffline, applyUpdate, watchNetwork } from '../js/ui/offline.js';
import { saveRepo, networkChanged } from '../js/ui/repo-link.js';
import { locateMissing } from '../js/ui/places.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCOPE = 'https://compte.github.io/lignee/';
const KEPT = new Set(['index.html', 'js/main.js', 'css/base.css', 'package.json']);
const get = (url, mode = 'cors') => ({ method: 'GET', url, mode });

// The device's network, as navigator.onLine says it
let online = true;
Object.defineProperty(globalThis.navigator, 'onLine', { get: () => online, configurable: true });

describe('requêtes gardées pour le hors-ligne', () => {
  test('les fichiers de l’application viennent du cache, la page aussi', () => {
    assert.equal(requestPolicy(get(SCOPE + 'js/main.js'), SCOPE, KEPT), 'cache');
    assert.equal(requestPolicy(get(SCOPE + 'package.json'), SCOPE, KEPT), 'cache');
    assert.equal(requestPolicy(get(SCOPE, 'navigate'), SCOPE, KEPT), 'shell');
    assert.equal(requestPolicy(get(SCOPE + 'index.html?lang=en', 'navigate'), SCOPE, KEPT), 'shell');
  });

  test('jamais les routes du serveur local, les arbres, les photos ni un autre site', () => {
    const local = 'http://localhost:8000/';
    for (const url of [local + 'api/trees', local + 'api/trees/famille/photos/photos/a.jpg', local + 'api/insee?lastName=X']) {
      assert.equal(requestPolicy(get(url), local, new Set(['api/trees'])), 'network', url);
    }
    for (const url of [SCOPE + 'data/arbres/exemple-famille-bertrand.json', SCOPE + 'data', SCOPE + 'api/trees']) {
      assert.equal(requestPolicy(get(url), SCOPE, new Set(['data/arbres/exemple-famille-bertrand.json'])), 'network', url);
    }
    for (const url of ['https://api.github.com/repos/a/b', 'https://nominatim.openstreetmap.org/search?q=x', 'https://cdn.jsdelivr.net/npm/x', 'https://tile.openstreetmap.org/1/1/1.png']) {
      assert.equal(requestPolicy(get(url), SCOPE, KEPT), 'network', url);
    }
  });

  test('hors de l’application, autre méthode, paramètres, fichier inconnu : le réseau', () => {
    assert.equal(requestPolicy(get('https://compte.github.io/autre/js/main.js'), SCOPE, KEPT), 'network');
    assert.equal(requestPolicy({ method: 'POST', url: SCOPE + 'js/main.js' }, SCOPE, KEPT), 'network');
    assert.equal(requestPolicy(get(SCOPE + 'js/main.js?v=2'), SCOPE, KEPT), 'network');
    assert.equal(requestPolicy(get(SCOPE + 'js/absent.js'), SCOPE, KEPT), 'network');
    assert.equal(requestPolicy(get(SCOPE + 'docs/', 'navigate'), SCOPE, KEPT), 'network');
    assert.equal(requestPolicy(get('pas une adresse'), SCOPE, KEPT), 'network');
  });

  test('un cache par version, les anciens supprimés, jamais ceux des autres', () => {
    assert.equal(cacheName('4.15.1-abc'), CACHE_PREFIX + '4.15.1-abc');
    assert.deepEqual(staleCaches(['lignee-4.15.0-x', 'lignee-4.15.1-abc', 'transformers-cache', 'webllm/model'], '4.15.1-abc'), ['lignee-4.15.0-x']);
  });
});

describe('liste des fichiers gardés', () => {
  const files = appFiles(ROOT);

  test('chaque fichier chargé par l’application est gardé', () => {
    const missing = referencedFiles(ROOT).filter((f) => f !== 'sw.js' && !files.includes(f));
    assert.deepEqual(missing, [], 'add these files to scripts/precache.mjs (APP_PARTS)');
    // The walk does follow the imports: static, dynamic, fonts of the CSS, images cited by the JS, icons
    const seen = referencedFiles(ROOT);
    for (const f of ['js/ui/ambient/scenes/noel.js', 'js/data/communes.js', 'assets/fonts/gloock-400-latin.woff2', 'images/avatar_neutre.jpeg', 'assets/icons/icon-maskable-512.png', 'js/model/offline.js']) {
      assert.ok(seen.includes(f), f);
    }
  });

  test('ni les arbres, ni le service worker, ni les fichiers privés', () => {
    assert.ok(files.includes('index.html') && files.includes('manifest.webmanifest') && files.includes('js/data/communes.js'));
    assert.ok(!files.some((f) => f.startsWith('data/') || f === 'sw.js' || f.startsWith('.') || f.includes('/.') || f.endsWith('.txt')));
  });

  test('le site publié contient chaque partie de l’application', () => {
    const build = readFileSync(path.join(ROOT, 'scripts/build-site.sh'), 'utf8');
    const copied = build.match(/^cp -R (.+) _site\/$/m)[1].split(/\s+/);
    for (const part of [...APP_PARTS, 'sw.js']) assert.ok(copied.includes(part), part);
    assert.match(build, /manifest-src 'self'/);
    assert.match(build, /worker-src 'self'/);
    assert.match(build, /node scripts\/precache\.mjs _site/);
  });

  test('le manifeste : installable, adresses relatives (sous-dossier de GitHub Pages)', () => {
    const m = JSON.parse(readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
    assert.equal(m.display, 'standalone');
    assert.equal(m.start_url, './');
    assert.equal(m.scope, './');
    const sizes = m.icons.filter((i) => i.type === 'image/png').map((i) => i.sizes + ' ' + i.purpose);
    assert.ok(sizes.includes('192x192 any') && sizes.includes('512x512 any') && sizes.includes('512x512 maskable'));
    assert.ok(m.icons.every((i) => !i.src.startsWith('/')));
    assert.match(readFileSync(path.join(ROOT, 'index.html'), 'utf8'), /<link rel="manifest" href="manifest.webmanifest">/);
  });
});

describe('version écrite dans sw.js', () => {
  test('la version change avec un fichier, la liste remplace la place prévue', () => {
    const site = mkdtempSync(path.join(tmpdir(), 'lignee-site-'));
    try {
      mkdirSync(path.join(site, 'js'));
      writeFileSync(path.join(site, 'package.json'), '{"version":"1.2.3"}');
      writeFileSync(path.join(site, 'index.html'), '<p>');
      writeFileSync(path.join(site, 'js/a.js'), 'export const a = 1;');
      cpSync(path.join(ROOT, 'sw.js'), path.join(site, 'sw.js'));
      const before = siteVersion(site);
      assert.match(before, /^1\.2\.3-[0-9a-f]{12}$/);
      writeFileSync(path.join(site, 'js/a.js'), 'export const a = 2;');
      assert.notEqual(siteVersion(site), before, 'a changed file, a new cache');
      const version = buildWorker(site);
      const sw = readFileSync(path.join(site, 'sw.js'), 'utf8');
      assert.ok(sw.includes(`const VERSION = "${version}";`));
      assert.ok(sw.includes('const FILES = ["index.html","js/a.js","package.json"];'));
      assert.throws(() => fillWorker(sw, 'x', []), /not found/);
    } finally {
      rmSync(site, { recursive: true, force: true });
    }
  });
});

/* ---------- The service worker itself, in a fake worker scope ---------- */

function fakeScope() {
  const on = {};
  const store = new Map();
  const scope = {
    registration: { scope: SCOPE },
    addEventListener: (type, fn) => { on[type] = fn; },
    skipWaiting: () => { scope.skipped = true; },
    clients: { claim: async () => { scope.claimed = true; } },
  };
  const caches = {
    open: async (name) => {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name);
      return {
        addAll: async (reqs) => reqs.forEach((r) => m.set(r.url, { body: r.url, cache: r.cache })),
        match: async (key) => m.get(typeof key === 'string' ? key : key.url),
      };
    },
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
  };
  globalThis.self = scope;
  globalThis.caches = caches;
  return { scope, on, store };
}

const event = (extra = {}) => ({ ...extra, waitUntil(p) { this.done = p; }, respondWith(p) { this.answer = p; } });

describe('service worker', () => {
  test('construit : garde chaque fichier, répond du cache, laisse passer le reste', async () => {
    const { scope, on, store } = fakeScope();
    store.set('lignee-ancienne', new Map());
    store.set('modeles-de-la-voix', new Map());
    const dir = mkdtempSync(path.join(tmpdir(), 'lignee-sw-'));
    const rules = pathToFileURL(path.join(ROOT, 'js/model/offline.js')).href;
    const source = fillWorker(readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), '9.9.9-abc', ['index.html', 'js/main.js'])
      .replace('./js/model/offline.js', rules);
    writeFileSync(path.join(dir, 'sw.mjs'), source);
    try {
      await import(pathToFileURL(path.join(dir, 'sw.mjs')).href);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const install = event();
    on.install(install);
    await install.done;
    const cache = store.get('lignee-9.9.9-abc');
    assert.deepEqual([...cache.keys()], [SCOPE + 'index.html', SCOPE + 'js/main.js']);
    assert.ok([...cache.values()].every((r) => r.cache === 'reload'), 'past the HTTP cache');

    const activate = event();
    on.activate(activate);
    await activate.done;
    assert.deepEqual([...store.keys()].sort(), ['lignee-9.9.9-abc', 'modeles-de-la-voix']);
    assert.ok(scope.claimed);

    const page = event({ request: get(SCOPE, 'navigate') });
    on.fetch(page);
    assert.equal((await page.answer).body, SCOPE + 'index.html');
    const module = event({ request: get(SCOPE + 'js/main.js') });
    on.fetch(module);
    assert.equal((await module.answer).body, SCOPE + 'js/main.js');
    const tree = event({ request: get(SCOPE + 'data/arbres/exemple-famille-bertrand.json') });
    on.fetch(tree);
    assert.equal(tree.answer, undefined, 'the trees never go through the worker');

    // Cache cleared by the browser: the network answers, as without a worker
    cache.clear();
    globalThis.fetch = async (req) => ({ body: 'réseau ' + req.url });
    const again = event({ request: get(SCOPE + 'js/main.js') });
    on.fetch(again);
    assert.equal((await again.answer).body, 'réseau ' + SCOPE + 'js/main.js');

    on.message({ data: 'autre' });
    assert.ok(!scope.skipped);
    on.message({ data: 'skip-waiting' });
    assert.ok(scope.skipped);
  });

  test('non construit (serveur local) : ne répond à rien et efface les caches de Lignée', async () => {
    const { scope, on, store } = fakeScope();
    store.set('lignee-4.0.0-x', new Map());
    store.set('modeles-de-la-voix', new Map());
    await import('../sw.js?dev');
    const install = event();
    on.install(install);
    assert.equal(install.done, undefined);
    assert.ok(scope.skipped, 'takes over at once, to clear what an earlier worker left');
    const activate = event();
    on.activate(activate);
    await activate.done;
    assert.deepEqual([...store.keys()], ['modeles-de-la-voix']);
    const page = event({ request: get(SCOPE, 'navigate') });
    on.fetch(page);
    assert.equal(page.answer, undefined);
  });
});

/* ---------- The page: registration, new version, network ---------- */

class FakeTarget {
  constructor() { this.on = {}; }
  addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
  emit(type) { for (const fn of this.on[type] || []) fn(); }
}

function fakeContainer({ controller = null, waiting = null, fail = false } = {}) {
  const sw = new FakeTarget();
  sw.controller = controller;
  sw.unregistered = 0;
  sw.reg = Object.assign(new FakeTarget(), { waiting, installing: null, unregister: async () => { sw.unregistered++; } });
  sw.register = async (url, options) => {
    if (fail) throw new Error('SecurityError');
    sw.registered = { url, options };
    return sw.reg;
  };
  sw.getRegistrations = async () => [sw.reg];
  return sw;
}

const worker = () => Object.assign(new FakeTarget(), { state: 'installing', sent: [], postMessage(m) { this.sent.push(m); } });

describe('application installée, côté page', () => {
  test('serveur local : pas de service worker, celui d’une visite passée est retiré', async () => {
    S.mode = 'file';
    const sw = fakeContainer();
    const { store } = fakeScope();
    store.set('lignee-1.0.0-x', new Map());
    store.set('autre', new Map());
    assert.equal(await setupOffline(sw), null);
    assert.equal(sw.registered, undefined);
    assert.equal(sw.unregistered, 1);
    assert.deepEqual([...store.keys()], ['autre']);
    assert.equal(await setupOffline(null), null, 'browser without service workers');
  });

  test('mode navigateur : enregistré en module ; première installation annoncée', async () => {
    S.mode = 'local';
    const sw = fakeContainer();
    const installing = worker();
    sw.reg.installing = installing;
    assert.equal(await setupOffline(sw), sw.reg);
    assert.deepEqual(sw.registered, { url: 'sw.js', options: { type: 'module', scope: './' } });
    sw.reg.emit('updatefound'); // the same worker: followed once
    installing.state = 'activated';
    installing.emit('statechange');
    assert.equal(document.getElementById('toast').textContent, t('app.offlineReady'));
    assert.equal(await setupOffline(fakeContainer({ fail: true })), null, 'not https: the application works online');
  });

  test('nouvelle version prête : message avec « Recharger », qui active la nouvelle version', async () => {
    S.mode = 'local';
    const reloads = [];
    globalThis.location = { reload: () => reloads.push(1) };
    const sw = fakeContainer({ controller: {} });
    await setupOffline(sw);
    const next = worker();
    sw.reg.installing = next;
    sw.reg.emit('updatefound');
    next.state = 'installed';
    next.emit('statechange');
    const el = document.getElementById('toast');
    assert.ok(el.innerHTML.includes('data-act="app-reload"') && el.innerHTML.includes(t('app.update')));
    assert.equal(el.hidden, false);
    sw.emit('controllerchange');
    assert.equal(reloads.length, 0, 'no reload before the choice');
    applyUpdate();
    assert.deepEqual(next.sent, ['skip-waiting']);
    sw.emit('controllerchange');
    assert.equal(reloads.length, 1);

    // A version already waiting at the opening is offered too
    const waiting = worker();
    el.innerHTML = '';
    await setupOffline(fakeContainer({ controller: {}, waiting }));
    assert.ok(el.innerHTML.includes('app-reload'));
  });
});

describe('sans réseau', () => {
  const sent = []; // calls to the repository
  const api = async (url) => {
    sent.push(url);
    throw new TypeError('network');
  };
  const link = (mustConfirm) => {
    S.repoLink = { tree: S.tree, name: 'compte/depot', path: 'famille.json', repo: { name: 'compte/depot', head: 'h', api }, photos: new Map(), mustConfirm, base: { people: new Map(), unions: new Map(), sources: new Map() } };
    S.repoError = '';
    S.repoWaitsNetwork = false;
  };

  test('sauvegarde GitHub : rien n’est envoyé, le bandeau le dit, l’envoi repart au retour du réseau', async () => {
    const toastEl = document.getElementById('toast');
    online = false;
    link(true);
    await saveRepo(true);
    assert.equal(S.repoError, t('repo.offline'));
    assert.ok(S.repoWaitsNetwork);
    assert.ok(document.getElementById('repoBanner').innerHTML.includes(t('repo.offline')));
    assert.deepEqual(sent, []);

    // Changes made offline: the message once, not at each change
    link(false);
    toastEl.textContent = '';
    await saveRepo(false, undefined, { auto: true });
    assert.equal(toastEl.textContent, t('repo.offline'));
    toastEl.textContent = '';
    await saveRepo(false, undefined, { auto: true });
    assert.equal(toastEl.textContent, '');

    networkChanged(); // still offline: nothing
    assert.ok(S.repoWaitsNetwork);

    const target = new FakeTarget();
    watchNetwork(target);
    online = true;
    target.emit('online');
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(!S.repoWaitsNetwork);
    assert.deepEqual(sent, ['/commits/HEAD'], 'the save starts again');
    assert.notEqual(S.repoError, t('repo.offline'));

    // Back online with a first save to confirm: the banner only drops the message
    link(true);
    online = false;
    await saveRepo(true);
    online = true;
    networkChanged();
    assert.equal(S.repoError, '');
    S.repoLink = null;
  });

  test('localisation des lieux : le message dit qu’il manque la connexion', async () => {
    globalThis.fetch = async () => { throw new TypeError('network'); };
    const toastEl = document.getElementById('toast');
    online = false;
    await locateMissing(() => {}, ['Lyon']);
    assert.equal(toastEl.textContent, t('net.offline'));
    online = true;
    await locateMissing(() => {}, ['Lyon']);
    assert.equal(toastEl.textContent, t('map.failed'));
  });
});
