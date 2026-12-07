/**
 * Family site: writes the read-only copy of the tree as a single HTML file, with nothing to load
 * from anywhere. The data comes from model/family-site.js; the viewer (js/site/viewer.js and
 * js/site/viewer.css) is read from the application's own files, then inlined. The page carries its
 * own security policy: only its inline script and style run (by their SHA-256), images come only
 * from the file itself (data URLs), and nothing may be fetched or sent.
 */
import { S } from '../state.js';
import { isPhotoData, isPhotoFile } from '../model/people.js';
import { buildSiteData, sitePhotos, SITE_DEFAULTS } from '../model/family-site.js';
import { GALLERY_FOLDER } from '../model/photo-folders.js';
import { photoData } from './storage.js';
import { pool } from '../utils/helpers.js';
import { t } from '../i18n.js';

/** Files of the viewer, next to the application's scripts. */
export const VIEWER_FILES = { script: new URL('../site/viewer.js', import.meta.url), style: new URL('../site/viewer.css', import.meta.url) };

/** Size of the viewer (script and style) counted in an estimate before it is read, in bytes. */
export const VIEWER_BYTES = 28000;

/** Estimated size of a photo saved as a file (local server), in bytes once embedded: a portrait, a gallery image. */
export const PORTRAIT_BYTES = 40000;
export const GALLERY_BYTES = 400000;

/** Photos read at the same time, in file mode. */
const PHOTO_READS = 4;

/** Characters escaped in the JSON so that it can't end its <script> element or start a comment. */
const JSON_ESCAPES = { '<': '\\u003c', '>': '\\u003e', '&': '\\u0026' };

/** JSON of `data`, safe inside <script type="application/json">: no "</script>", no "<!--". */
export const jsonForScript = (data) => JSON.stringify(data).replace(/[<>&]/g, (c) => JSON_ESCAPES[c]);

/** Escapes a value for HTML text or an attribute. */
const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** SHA-256 of a text, in base 64, as a security policy names an inline script or style. */
export async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  let bin = '';
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Reads the viewer's script and style from the application (local server or GitHub Pages alike). */
export async function loadViewer(read = (url) => fetch(url, { cache: 'no-store' })) {
  const [script, style] = await Promise.all([VIEWER_FILES.script, VIEWER_FILES.style].map(async (url) => {
    const res = await read(url);
    if (!res.ok) throw new Error(String(res.status));
    return res.text();
  }));
  return { script, style };
}

/** Security policy of the site: its own script and style, its embedded images, nothing else. */
export async function sitePolicy(script, style) {
  return `default-src 'none'; script-src 'sha256-${await sha256(script)}'; style-src 'sha256-${await sha256(style)}'; `
    + "img-src data:; base-uri 'none'; form-action 'none'";
}

/** The site's HTML file: data and viewer `{ script, style }` inlined. */
export async function buildSiteHtml(data, { script, style }) {
  // "</script", "<script" or "<!--" would end the element early or change how it is read: the viewer's files never hold them
  if (/<\/(script|style)|<!--|<script/i.test(script + style)) throw new Error('viewer');
  const lang = data.lang === 'en' ? 'en' : 'fr';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escHtml(await sitePolicy(script, style))}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="generator" content="Lignée">
<title>${escHtml(data.title)}</title>
<link rel="icon" href="data:,">
<style>${style}</style>
</head>
<body>
<div id="app"><noscript>${escHtml(data.title)}</noscript></div>
<script type="application/json" id="site-data">${jsonForScript(data)}</script>
<script type="module">${script}</script>
</body>
</html>
`;
}

/** A saved photo as a data URL, or '' if it can't be read (a file not found goes without it). */
export async function portableImage(photo) {
  if (isPhotoData(photo)) return photo;
  if (!isPhotoFile(photo) || S.mode !== 'file') return '';
  return photoData(photo).catch(() => '');
}

/** Replaces the saved photos of site data `data` by data URLs; those that can't be read go. */
export async function embedPhotos(data, toData = portableImage) {
  const people = data.people.filter((p) => p.ph);
  await pool(people, PHOTO_READS, async (p) => {
    const src = await toData(p.ph);
    if (src) p.ph = src;
    else delete p.ph;
  });
  await pool(data.media, PHOTO_READS, async (m) => { m.src = await toData(m.src); });
  data.media = data.media.filter((m) => m.src);
  return data;
}

/** Builds the family site of the open tree with `options`: { html, data }. */
export async function buildFamilySite(options = SITE_DEFAULTS, { now = new Date(), viewer = null } = {}) {
  const data = await embedPhotos(buildSiteData(options, now));
  return { html: await buildSiteHtml(data, viewer || await loadViewer()), data };
}

/** Estimated size in bytes of a saved photo once embedded. */
const photoBytes = (photo) => (isPhotoData(photo) ? photo.length
  : String(photo).startsWith('photos/' + GALLERY_FOLDER + '/') ? GALLERY_BYTES : PORTRAIT_BYTES);

/** Estimated size of the family site with `options`, in bytes: { total, photos }. */
export function estimateSiteSize(options = SITE_DEFAULTS, now = new Date()) {
  const text = jsonForScript(buildSiteData({ ...options, photos: false }, now));
  const photos = sitePhotos(options, now).reduce((n, photo) => n + photoBytes(photo), 0);
  return { total: VIEWER_BYTES + new TextEncoder().encode(text).length + photos, photos };
}

/** A size for people: "850 Ko", "2,4 Mo" ("850 KB", "2.4 MB"). */
export function formatSize(bytes) {
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return t('size.kb', Math.max(1, Math.round(bytes / 1024)));
  return t('size.mb', mb.toFixed(mb < 10 ? 1 : 0));
}
