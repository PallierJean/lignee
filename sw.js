/**
 * Service worker of the installed application: keeps Lignée's files so that it opens without network.
 * Registered by js/ui/offline.js in browser mode only (GitHub Pages site or any static hosting),
 * never with the local server (npm start), whose trees must always come fresh from the disk.
 *
 * scripts/build-site.sh (scripts/precache.mjs) writes VERSION and FILES below: the version of
 * package.json followed by a fingerprint of every file, so each change of the site makes a new
 * worker, a new cache, and the page offers to reload. Not built (VERSION 'dev'), the worker
 * does nothing but delete the caches an earlier one left.
 *
 * Every file is kept at installation, the page included, and answered from that cache: the page
 * and its modules always come from the same version. What is not kept (api/, data/, other
 * sites) goes to the network untouched: see js/model/offline.js.
 */
import { cacheName, staleCaches, requestPolicy, DEV_VERSION } from './js/model/offline.js';

const VERSION = 'dev';
const FILES = [];

const built = VERSION !== DEV_VERSION;
const scope = () => self.registration.scope;
const precached = new Set(FILES);

self.addEventListener('install', (event) => {
  if (!built) {
    self.skipWaiting();
    return;
  }
  // reload: past the browser's HTTP cache, which could still hold files of the previous version
  event.waitUntil(caches.open(cacheName(VERSION))
    .then((cache) => cache.addAll(FILES.map((f) => new Request(new URL(f, scope()), { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all((built ? staleCaches(names, VERSION) : staleCaches(names, ''))
      .map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// The page asks for the new version once the user chose to reload (js/ui/offline.js)
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (!built) return;
  const policy = requestPolicy(event.request, scope(), precached);
  if (policy === 'network') return;
  const key = policy === 'shell' ? new URL('index.html', scope()).href : event.request;
  event.respondWith(caches.open(cacheName(VERSION))
    .then((cache) => cache.match(key))
    // Missing from the cache (storage cleared by the browser): the network, as without a worker
    .then((hit) => hit || fetch(event.request)));
});
