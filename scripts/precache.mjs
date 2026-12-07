/**
 * Files kept by the service worker of the installed application (sw.js), from the project's files.
 *
 *   node scripts/precache.mjs _site   → writes the version and the list of files into _site/sw.js
 *
 * Run by scripts/build-site.sh once the site is copied. Also imported by the tests, which check
 * that every file the page loads (HTML, CSS, imported modules, images) is in the list.
 * No dependencies; plain Node.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** What makes the application: files and folders copied to the site by scripts/build-site.sh (sw.js aside). */
export const APP_PARTS = ['index.html', 'package.json', 'manifest.webmanifest', 'assets', 'css', 'images', 'js'];

// Not needed to run the application: hidden files, licences of the fonts
const SKIP = /(^|\/)\.|\.txt$/;

const toPosix = (p) => p.split(path.sep).join('/');

function walk(root, rel, out) {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) return;
  if (statSync(abs).isDirectory()) {
    for (const name of readdirSync(abs).sort()) walk(root, path.join(rel, name), out);
  } else if (!SKIP.test(toPosix(rel))) {
    out.push(toPosix(rel));
  }
}

/** Files to keep for working offline, relative to `root` (the project or the built site), sorted. */
export function appFiles(root) {
  const out = [];
  for (const part of APP_PARTS) walk(root, part, out);
  return out.sort();
}

// References to another file: HTML attributes, CSS url() and @import, JS imports, addresses in strings
const HTML_REF = /\b(?:href|src)="([^"#]+)"/g;
const CSS_REF = /url\(\s*['"]?([^'")]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]/g;
const JS_IMPORT = /\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const JS_ASSET = /['"`]((?:assets|css|images)\/[^'"`$]+\.[a-z0-9]+)['"`]/g;
// Another site, a data: address, or a fragment (url(#gradient) in an SVG drawn by the CSS)
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/|#|%23)/i;

/** Paths cited by file `rel` (relative to `root`), resolved from the project's root. */
function citedBy(root, rel) {
  const text = readFileSync(path.join(root, rel), 'utf8');
  const dir = path.posix.dirname(rel);
  const fromHere = (ref) => path.posix.normalize(path.posix.join(dir, ref));
  const refs = [];
  const take = (re, resolve) => {
    for (const m of text.matchAll(re)) {
      const ref = m[1] || m[2];
      if (ref && !EXTERNAL.test(ref)) refs.push(resolve(ref.split('?')[0]));
    }
  };
  if (rel.endsWith('.html')) take(HTML_REF, (r) => path.posix.normalize(r));
  if (rel.endsWith('.css')) take(CSS_REF, fromHere);
  if (rel.endsWith('.js')) {
    take(JS_IMPORT, fromHere);
    take(JS_ASSET, (r) => r); // addresses used by the page: relative to the page, not the module
  }
  if (rel.endsWith('.webmanifest')) {
    for (const icon of JSON.parse(text).icons || []) refs.push(path.posix.normalize(icon.src));
  }
  return refs;
}

/**
 * Every file the application loads, starting from index.html, the manifest and the service worker:
 * stylesheets and their fonts, modules and the modules they import (dynamic imports included),
 * images cited, and package.json (the version shown). sw.js itself is among them.
 */
export function referencedFiles(root) {
  const seen = new Set();
  const queue = ['index.html', 'manifest.webmanifest', 'sw.js', 'package.json'];
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (!existsSync(path.join(root, rel))) continue;
    if (/\.(html|css|js|webmanifest)$/.test(rel)) queue.push(...citedBy(root, rel));
  }
  return [...seen].sort();
}

/** Fingerprint of the files' content: changes as soon as one file changes. */
export function fingerprint(root, files) {
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update('\0').update(readFileSync(path.join(root, f))).update('\0');
  return hash.digest('hex').slice(0, 12);
}

/** Version of the built application: package.json's, then the files' fingerprint. */
export function siteVersion(root, files = appFiles(root)) {
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  return `${version}-${fingerprint(root, files)}`;
}

/** sw.js's text with the version and the files written in. Throws if sw.js no longer has their place. */
export function fillWorker(source, version, files) {
  const lines = [[/^const VERSION = 'dev';$/m, `const VERSION = ${JSON.stringify(version)};`], [/^const FILES = \[\];$/m, `const FILES = ${JSON.stringify(files)};`]];
  return lines.reduce((text, [re, line]) => {
    if (!re.test(text)) throw new Error(`sw.js: ${re} not found`);
    return text.replace(re, line);
  }, source);
}

/** Writes the version and the files into `site`/sw.js; returns the version. */
export function buildWorker(site) {
  const files = appFiles(site);
  const version = siteVersion(site, files);
  const sw = path.join(site, 'sw.js');
  writeFileSync(sw, fillWorker(readFileSync(sw, 'utf8'), version, files));
  return version;
}

// Run directly (not imported): works on any recent Node, the site's build needs no setup
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const site = process.argv[2];
  if (!site) {
    console.error('Usage: node scripts/precache.mjs <site folder>');
    process.exit(1);
  }
  console.log(`sw.js : version ${buildWorker(site)}`);
}
