/**
 * Installed application and use without network.
 *
 * In browser mode (GitHub Pages site, or any static hosting), registers the service worker (sw.js),
 * which keeps the application's files: once visited, Lignée opens and works offline. When a new
 * version is ready, a message offers to reload. With the local server (npm start), no worker:
 * its trees must always come fresh from the disk, and one left by an earlier visit is removed.
 *
 * Also follows the network coming and going, for the features that need it (GitHub save).
 */
import { S } from '../state.js';
import { t } from '../i18n.js';
import { toast, toastAction } from './toast.js';
import { networkChanged } from './repo-link.js';
import { CACHE_PREFIX } from '../model/offline.js';

let waiting = null; // the new version's worker, installed, waiting for the reload
let reloading = false;
const followed = new WeakSet(); // a worker is followed once, whichever event shows it first

const container = () => (typeof navigator !== 'undefined' && navigator.serviceWorker) || null;

/** Shows the message offering the new version. */
function offerUpdate(worker) {
  waiting = worker;
  toastAction(t('app.update'), t('app.reload'), 'app-reload');
}

/** Follows the worker being installed: first installation done, or new version ready. */
function follow(worker, sw, first) {
  if (!worker || followed.has(worker)) return;
  followed.add(worker);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && sw.controller) offerUpdate(worker);
    if (worker.state === 'activated' && first) toast(t('app.offlineReady'));
  });
}

/** Removes the workers and Lignée's caches an earlier visit left (local server). */
async function forgetWorkers(sw) {
  for (const reg of await sw.getRegistrations()) await reg.unregister();
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
}

/**
 * Registers the service worker in browser mode, after the tree is open (S.mode known).
 * Returns the registration, or null (no worker: local server, browser without service workers,
 * page not served over https or localhost). `sw`: navigator.serviceWorker, given by the tests.
 */
export async function setupOffline(sw = container()) {
  if (!sw) return null;
  try {
    if (S.mode !== 'local') {
      await forgetWorkers(sw);
      return null;
    }
    const first = !sw.controller;
    // A module, like the rest of the application (Chrome, Edge, Safari; elsewhere the page works online)
    const reg = await sw.register('sw.js', { type: 'module', scope: './' });
    sw.addEventListener('controllerchange', () => {
      if (reloading) location.reload();
    });
    if (reg.waiting && sw.controller) offerUpdate(reg.waiting);
    follow(reg.installing, sw, first);
    reg.addEventListener('updatefound', () => follow(reg.installing, sw, first));
    return reg;
  } catch (e) {
    return null; // no offline use, the application works as before
  }
}

/** "Reload" in the message: the new version takes over, then the page reloads (controllerchange). */
export function applyUpdate() {
  if (!waiting) {
    location.reload();
    return;
  }
  reloading = true;
  waiting.postMessage('skip-waiting');
}

/** Follows the network: the features waiting for it start again when it comes back. */
export function watchNetwork(target = globalThis) {
  target.addEventListener('online', networkChanged);
  target.addEventListener('offline', networkChanged);
}
