/**
 * Rules of the offline application (sw.js): which requests the service worker answers from its cache,
 * and the name of that cache. Pure functions, shared by the service worker and the tests.
 *
 * Only the application's own files are kept: never the local server's routes (api/), never the
 * trees and photos of data/ (always fresh: the server checks their version, an old copy would
 * cause conflicts), never another site (GitHub, OpenStreetMap, models of the voice…).
 */

/** Start of the names of Lignée's caches: the others (voice models…) are never touched. */
export const CACHE_PREFIX = 'lignee-';

/** Version of the files written in sw.js before scripts/build-site.sh: the worker then does nothing. */
export const DEV_VERSION = 'dev';

/** Name of the cache holding version `version` of the application. */
export const cacheName = (version) => CACHE_PREFIX + version;

/** Caches of other versions of the application, to delete once the new one is active. */
export const staleCaches = (names, version) => names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== cacheName(version));

// Paths never answered from the cache: the local server's routes, the trees and their photos
const NEVER = /^(api|data)(\/|$)/;

/**
 * What the service worker does with request `req` ({ method, url, mode }):
 * - 'shell': the page itself (a visit to the application), answered with the cached index.html;
 * - 'cache': a file of the application kept at installation, answered from the cache;
 * - 'network': the worker stays out of it, the browser asks the network as usual.
 * `scope`: address of the application (the worker's scope, ending with '/');
 * `precached`: paths of the files kept, relative to the scope.
 */
export function requestPolicy(req, scope, precached) {
  if ((req.method || 'GET') !== 'GET') return 'network';
  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return 'network';
  }
  const base = new URL(scope);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return 'network';
  const path = decodeURIComponent(url.pathname.slice(base.pathname.length));
  if (NEVER.test(path)) return 'network';
  if (req.mode === 'navigate') return path === '' || path === 'index.html' ? 'shell' : 'network';
  if (url.search) return 'network';
  return precached.has(path) ? 'cache' : 'network';
}
