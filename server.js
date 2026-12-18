/**
 * Lignée local server: serves the application and saves each tree
 * in data/arbres/<id>.json (Lignée backup format, with its name).
 * The tree's photos are files in data/arbres/<id>/photos/<folder>/ (a person's "DUPONT_Jean",
 * or "galerie"), named SURNAME-Firstname-<uuid>.jpg; the record keeps "photos/<folder>/<file>"
 * ("photos/<file>" for one saved before folders, until it is filed).
 *
 *   node server.js            → http://localhost:8000
 *   PORT=9000 node server.js  → another port
 *
 * GET    /api/trees                 : list of trees [{ id, name, count }]
 * GET    /api/trees/:id             : content of a tree (404 if it doesn't exist yet)
 * PUT    /api/trees/:id             : creates or replaces the tree (atomic write);
 *                                     deletes the photos it no longer uses, except with
 *                                     ?keepPhotos=1 (the application may still restore them)
 * DELETE /api/trees/:id             : deletes the tree and its photos
 * POST   /api/trees/:id/photos      : saves a photo { label, folder, data (data URL) }
 *                                     and returns { photo: 'photos/<folder>/<file>' }
 * POST   /api/trees/:id/photos/move : files a copy of photo { from, folder, name? } in that folder
 *                                     (under `name`, same extension, when given) and returns
 *                                     { photo }; the original goes with the next sweep
 * POST   /api/trees/:id/photos/sweep : deletes the photos the saved tree doesn't use
 * GET    /api/trees/:id/photos/:f   : a photo of the tree
 *
 * GET returns an ETag; PUT with If-Match refuses to overwrite (409) a tree changed in the meantime.
 *
 * GET    /api/insee?lastName=&firstName=&sex=&birthDate=
 *                                   : deaths from INSEE's file (since 1970), looked up at
 *                                     matchID (deces.matchid.io); only these four fields are sent.
 *                                     401 { error: 'login' }: you must sign in to matchID
 * GET    /api/insee/status          : { connected, user, expires } (matchID sign-in)
 * POST   /api/insee/register        : { email } — matchID sends a code to this address
 * POST   /api/insee/auth            : { email, code } — keeps the token in data/matchid.json
 *
 * POST   /api/trees/:id/photos/:f/read  : reads the handwriting of a photo (htr.js): { model, lines }
 * POST   /api/trees/:id/photos/:f/faces : who may be on a photo, from the faces identified in the
 *                                     saved tree (faces.js): { faces: [{ x, y, w, box, id?, score? }] }
 * GET    /api/trees/:id/faces       : the whole gallery (faces.js): { groups, portraits }, unknown
 *                                     faces seen on several photos, faces for the missing portraits
 * GET    /api/htr, /api/faces       : can this computer read handwriting, recognise faces? { ready }
 *
 * GET    /api/voice                 : voice commands on this computer (voice.js): { listen, understand, … }
 * POST   /api/voice/warm            : loads Whisper and the language model while the user speaks
 * POST   /api/voice/listen?lang=&hint= : a WAV recording → { text } (Whisper)
 * POST   /api/voice/understand      : { text } → { command } (Ollama, see js/model/voice.js)
 * POST   /api/voice/speak           : { text } → a WAV recording of it read aloud (Piper)
 * POST   /api/acts/extract          : { text } of an act read → { act } (Ollama, see js/model/act-fill.js)
 *
 * No dependencies. The server only listens on this computer (127.0.0.1) and refuses
 * requests coming from another site (Host and Origin headers).
 * Imported as a module, it provides createServer() (used by the tests).
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { htrStatus, readImage } from './htr.js';
import { facesStatus, findFaces, faceOverview } from './faces.js';
import { faceRefs, galleryImages, withoutPortrait } from './js/model/faces.js';
import { voiceStatus, transcribe, understand, warmUp, speak, extractAct } from './voice.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BODY = 20 * 1024 * 1024; // 20 MB

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ged': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// What the page may load: its own files (fonts included), the geocoding service and the map tiles;
// its manifest and service worker (sw.js, which does nothing here: see js/ui/offline.js);
// frame-ancestors: no other site can show it in a frame
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; "
  + "img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; connect-src 'self' https://nominatim.openstreetmap.org https://api-lannuaire.service-public.fr https://geo.api.gouv.fr https://api.github.com https://raw.githubusercontent.com; "
  + "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function send(res, status, body, type = 'text/plain; charset=utf-8', headers = {}) {
  res.writeHead(status, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    // The origin alone (never the page's path): OpenStreetMap refuses map tiles asked with no Referer
    'Content-Security-Policy': CSP, 'Referrer-Policy': 'strict-origin',
    // The page checks it: a server started before an update must not write a newer format
    'X-Lignee-Format': String(FORMAT_VERSION), ...headers,
  });
  res.end(body);
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * True if the request really comes from this computer and the application. Otherwise, a site
 * open in the browser could target the server: Host defeats "DNS rebinding"
 * (reading trees), Origin defeats submissions from another site (writing files).
 */
function allowed(req) {
  const host = String(req.headers.host || '');
  if (!LOCAL_HOSTS.has(host.replace(/:\d+$/, ''))) return false;
  const { origin } = req.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch (e) {
    return false;
  }
}

/** Fingerprint of a tree's content: its version. */
const versionOf = (text) => '"' + createHash('sha256').update(text).digest('hex').slice(0, 32) + '"';

async function readBody(req) {
  return (await readBytes(req)).toString('utf8');
}

async function readBytes(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Fichier trop volumineux'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/* ---------- Photos ---------- */

// "photos/<file>" or "photos/<folder>/<file>"; a folder never starts with a dot (no "..")
const PHOTO_REF = /^photos\/((?:[^/\\.][^/\\]*\/)?[^/\\]+\.(?:jpg|png|webp|gif))$/;
// Backup format this server knows (= FORMAT_VERSION in js/services/backup.js, checked by the tests)
const FORMAT_VERSION = 3;
const PHOTO_EXT = { jpeg: '.jpg', png: '.png', webp: '.webp', gif: '.gif' };

/** Text usable as a file or folder name (without / \ : * ? " < > |). */
export function safeName(s, fallback) {
  const t = String(s || '').normalize('NFC')
    .replace(/[\u0000-\u001f/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s-]+|[.\s]+$/g, '')
    .slice(0, 80);
  return t || fallback;
}

/** Photo files cited by a tree's records: portraits, source documents, gallery (backs included). */
function photoRefs(o) {
  const refs = new Set();
  // Every "photos/…" string of the tree, wherever it is: a field added later (a newer format)
  // still keeps its photos
  const walk = (x) => {
    if (typeof x === 'string') {
      const m = PHOTO_REF.exec(x);
      if (m) refs.add(m[1]);
    } else if (x && typeof x === 'object') {
      for (const v of Object.values(x)) walk(v);
    }
  };
  walk(o);
  return refs;
}

/** Deletes photos (paths relative to `dir`), then the folders left empty. */
async function removePhotos(dir, files) {
  for (const f of files) await fs.rm(path.join(dir, f), { force: true });
  for (const sub of new Set(files.filter((f) => f.includes('/')).map((f) => f.split('/')[0]))) {
    await fs.rmdir(path.join(dir, sub)).catch(() => {}); // not empty: kept
  }
  for (const d of [dir, path.dirname(dir)]) {
    try {
      await fs.rmdir(d);
    } catch (e) {
      break; // folder missing or not empty
    }
  }
}

/** Photo files in `dir` and its folders, as "file" and "folder/file". */
async function photoFiles(dir) {
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const out = [];
  for (const e of entries) {
    if (e.isFile()) out.push(e.name);
    else if (e.isDirectory()) for (const f of await fs.readdir(path.join(dir, e.name))) out.push(e.name + '/' + f);
  }
  return out.filter((f) => PHOTO_REF.test('photos/' + f));
}

/** Folder name of a photo: a person's or "galerie" ('' : none, directly in photos/). */
const photoFolder = (s) => safeName(s, '');

/* ---------- INSEE deaths (matchID) ---------- */

const MATCHID = 'https://deces.matchid.io/deces/api/v1';
const DAY = 24 * 3600 * 1000;
const INSEE_FIELDS = { lastName: /^[\p{L}' -]{1,60}$/u, firstName: /^[\p{L}' -]{1,60}$/u, sex: /^[MF]$/, birthDate: /^(\d{2}\/\d{2}\/\d{4}|\d{4}(-\d{4})?)$/ };

/** Place of a death or birth at matchID -> { city, dept, country }. */
const placeOf = (l = {}) => ({
  city: [].concat(l.city || [])[0] || '', dept: l.departmentCode || '', country: l.country || '',
});

const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

/**
 * matchID client. Without a token, matchID only accepts a few searches; signing up is
 * free: a code received by e-mail gives a token, kept in `tokenFile` and renewed
 * the day before it expires.
 */
export function matchidClient(tokenFile) {
  const call = (route, init = {}) => fetch(MATCHID + route, { signal: AbortSignal.timeout(20000), ...init });
  const readToken = () => fs.readFile(tokenFile, 'utf8').then(JSON.parse, () => null);
  const saveToken = async (t) => {
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, JSON.stringify(t, null, 2) + '\n', { mode: 0o600 });
  };
  // matchID dates its tokens in Unix seconds ("1796334878"); an ISO date is also accepted
  const when = (v) => (/^\d+$/.test(String(v || '')) ? +v * 1000 : Date.parse(v || '') || 0);
  const expires = (t) => when(t && t.expiration_date);
  const iso = (t) => (expires(t) ? new Date(expires(t)).toISOString() : '');

  /** Valid token, renewed if it expires in less than a day; null when not signed in. */
  async function token() {
    const t = await readToken();
    if (!t || !t.access_token) return null;
    if (expires(t) && expires(t) < Date.now()) return null;
    if (expires(t) && expires(t) - Date.now() < DAY) {
      const res = await call('/auth?refresh=true', { headers: { Authorization: 'Bearer ' + t.access_token } }).catch(() => null);
      if (res && res.ok) {
        const fresh = { ...t, ...(await res.json()) };
        await saveToken(fresh);
        return fresh.access_token;
      }
    }
    return t.access_token;
  }

  /** matchID's error message, if it gives one. */
  const reason = async (res) => {
    const o = await res.json().catch(() => ({}));
    return String(o.message || o.msg || o.error || '');
  };

  return {
    /** Deaths found: [{ first, last, sex, birthDate, birth, deathDate, death, certificate }]. */
    async search(params) {
      const jwt = await token();
      const res = await call('/search?' + new URLSearchParams(params), jwt ? { headers: { Authorization: 'Bearer ' + jwt } } : {});
      if (res.status === 401 || res.status === 422) {
        const why = await reason(res);
        if (res.status === 401 || /token|anonymous|register/i.test(why)) throw httpError(401, 'Connexion à matchID nécessaire', { body: { error: 'login' } });
        throw httpError(502, why || 'Service des décès indisponible');
      }
      if (!res.ok) throw httpError(502, 'Service des décès indisponible');
      const persons = ((await res.json()).response || {}).persons || [];
      return persons.map((p) => ({
        first: [].concat((p.name || {}).first || []), last: (p.name || {}).last || '', sex: p.sex || '',
        birthDate: (p.birth || {}).date || '', birth: placeOf((p.birth || {}).location),
        deathDate: (p.death || {}).date || '', death: placeOf((p.death || {}).location),
        certificate: (p.death || {}).certificateId || '',
      }));
    },
    /** Asks matchID to send a code to this address. */
    async register(email) {
      const res = await call('/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: email }) });
      const o = await res.json().catch(() => ({}));
      if (!res.ok || o.valid === false) throw httpError(502, String(o.msg || o.message || 'Inscription refusée par matchID'));
      return { sent: true };
    },
    /** Exchanges the code received for a token, kept in tokenFile. */
    async auth(email, code) {
      const res = await call('/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: email, password: code }) });
      const o = await res.json().catch(() => ({}));
      if (!res.ok || !o.access_token) throw httpError(400, String(o.msg || o.message || 'Code refusé par matchID'));
      await saveToken({ user: email, ...o });
      return { connected: true, user: email, expires: iso(o) };
    },
    async status() {
      const t = await readToken();
      const ok = !!(t && t.access_token && (!expires(t) || expires(t) > Date.now()));
      return { connected: ok, user: ok ? t.user || '' : '', expires: ok ? iso(t) : '' };
    },
  };
}

/* ---------- Data: one file per tree in dataDir ---------- */

function paths(dataDir) {
  const treeFile = (id) => path.join(dataDir, id + '.json');
  const photoDir = (id) => path.join(dataDir, id, 'photos');

  /** Saved content of a tree, or null. */
  async function readTree(id) {
    try {
      return JSON.parse(await fs.readFile(treeFile(id), 'utf8'));
    } catch (e) {
      return null;
    }
  }

  /** Ids of the trees present in dataDir. */
  async function treeIds() {
    let names = [];
    try {
      names = await fs.readdir(dataDir);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    return names.filter((f) => f.endsWith('.json') && SAFE_ID.test(f.slice(0, -5))).map((f) => f.slice(0, -5));
  }

  return { treeFile, photoDir, readTree, treeIds };
}

/**
 * Lignée HTTP server (without listening): the application in `root`,
 * the trees in `dataDir`.
 */
export function createServer({
  root = ROOT, dataDir = path.join(root, 'data', 'arbres'), tokenFile = path.join(root, 'data', 'matchid.json'),
  deaths = matchidClient(tokenFile),
  htr = { status: htrStatus, read: readImage },
  faces = { status: facesStatus, find: findFaces, overview: faceOverview },
  voice = { status: voiceStatus, listen: transcribe, understand, warm: warmUp, speak, extract: extractAct },
} = {}) {
  const { treeFile, photoDir, readTree, treeIds } = paths(dataDir);

  // Writes go one after the other, in order of arrival
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn, fn));

  /** List of trees: [{ id, name, count }]. */
  async function listTrees(res) {
    const trees = [];
    for (const id of await treeIds()) {
      const o = await readTree(id);
      if (!o) continue; // unreadable file: ignored
      trees.push({ id, name: o.name || id, count: Array.isArray(o.people) ? o.people.length : 0, createdAt: o.createdAt || 0 });
    }
    trees.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
    send(res, 200, JSON.stringify(trees), TYPES['.json']);
  }

  async function getTree(res, id) {
    try {
      const text = await fs.readFile(treeFile(id), 'utf8');
      send(res, 200, text, TYPES['.json'], { ETag: versionOf(text) });
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      send(res, 404, 'Arbre introuvable');
    }
  }

  async function putTree(req, res, id, keepPhotos) {
    const text = await readBody(req);
    let o;
    try {
      o = JSON.parse(text);
    } catch (e) {
      send(res, 400, 'JSON illisible');
      return;
    }
    if (!o || o.format !== 'lignee' || !Array.isArray(o.people) || !Array.isArray(o.unions)) {
      send(res, 400, 'Ce contenu n’est pas une sauvegarde Lignée');
      return;
    }
    const json = JSON.stringify(o, null, 2) + '\n';
    const expected = req.headers['if-match'];
    let conflict = false;
    await enqueue(async () => {
      if (expected) {
        const current = await fs.readFile(treeFile(id), 'utf8').catch(() => null);
        if (current !== null && versionOf(current) !== expected) {
          conflict = true;
          return;
        }
      }
      const before = await readTree(id);
      // A tree from a newer Lignée is never overwritten by this one, nor its photos deleted
      if (before && Number(before.version) > FORMAT_VERSION && !(Number(o.version) > FORMAT_VERSION)) {
        conflict = true;
        return;
      }
      const tmp = treeFile(id) + '.tmp';
      await fs.mkdir(dataDir, { recursive: true });
      await fs.writeFile(tmp, json, 'utf8');
      await fs.rename(tmp, treeFile(id));
      // Photos removed from the records: deleted
      const kept = photoRefs(o);
      if (before && !keepPhotos) await removePhotos(photoDir(id), [...photoRefs(before)].filter((f) => !kept.has(f)));
    });
    if (conflict) send(res, 409, 'Arbre modifié entre-temps');
    else send(res, 204, '', undefined, { ETag: versionOf(json) });
  }

  async function deleteTree(res, id) {
    await enqueue(async () => {
      await fs.rm(treeFile(id), { force: true });
      await fs.rm(path.dirname(photoDir(id)), { recursive: true, force: true }); // photos kept for Undo included
    });
    send(res, 204, '');
  }

  async function postPhoto(req, res, id) {
    let o;
    try {
      o = JSON.parse(await readBody(req));
    } catch (e) {
      if (e.status) throw e;
      send(res, 400, 'JSON illisible');
      return;
    }
    const m = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String((o && o.data) || ''));
    if (!m) {
      send(res, 400, 'Ce contenu n’est pas une image');
      return;
    }
    const folder = photoFolder(o.folder);
    const file = (folder ? folder + '/' : '') + safeName(o.label, 'photo') + '-' + randomUUID() + PHOTO_EXT[m[1]];
    await enqueue(async () => {
      await fs.mkdir(path.dirname(path.join(photoDir(id), file)), { recursive: true });
      await fs.writeFile(path.join(photoDir(id), file), Buffer.from(m[2], 'base64'));
    });
    send(res, 201, JSON.stringify({ photo: 'photos/' + file }), TYPES['.json']);
  }

  /**
   * Files a copy of a photo in a folder, under the same file name or `name` (a person renamed: same
   * extension, a plain file name): the record then cites the copy, and the
   * original, cited by no record once the tree is saved, goes with the next sweep (Undo still finds it until then).
   */
  async function movePhoto(req, res, id) {
    let o;
    try {
      o = JSON.parse(await readBody(req));
    } catch (e) {
      if (e.status) throw e;
      return send(res, 400, 'JSON illisible');
    }
    const from = PHOTO_REF.exec(String((o && o.from) || ''));
    const folder = photoFolder(o && o.folder);
    const name = o && o.name ? String(o.name) : path.basename(from ? from[1] : '');
    const sameExt = from && path.extname(name).toLowerCase() === path.extname(from[1]).toLowerCase();
    if (!from || !folder || !sameExt || safeName(name, '') !== name || !PHOTO_REF.test('photos/' + name)) return send(res, 400, 'Photo ou dossier invalide');
    const file = folder + '/' + name;
    if (file === from[1]) return send(res, 200, JSON.stringify({ photo: 'photos/' + file }), TYPES['.json']);
    let missing = false;
    await enqueue(async () => {
      try {
        await fs.mkdir(path.join(photoDir(id), folder), { recursive: true });
        await fs.copyFile(path.join(photoDir(id), from[1]), path.join(photoDir(id), file));
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        missing = true;
      }
    });
    if (missing) return send(res, 404, 'Photo introuvable');
    send(res, 201, JSON.stringify({ photo: 'photos/' + file }), TYPES['.json']);
  }

  /** Deletes the folder's photos that the saved tree no longer cites. */
  async function sweepPhotos(res, id) {
    await enqueue(async () => {
      const tree = await readTree(id);
      if (!tree) return; // unreadable tree: nothing is touched
      if (Number(tree.version) > FORMAT_VERSION) return; // written by a newer Lignée: nothing is touched
      const kept = photoRefs(tree);
      await removePhotos(photoDir(id), (await photoFiles(photoDir(id))).filter((f) => !kept.has(f)));
    });
    send(res, 204, '');
  }

  async function getPhoto(res, id, file) {
    if (!PHOTO_REF.test('photos/' + file)) return send(res, 400, 'Nom de photo invalide');
    try {
      const body = await fs.readFile(path.join(photoDir(id), file));
      send(res, 200, body, TYPES[path.extname(file)]);
    } catch (e) {
      send(res, 404, 'Photo introuvable');
    }
  }

  /** Reads the handwriting of a photo of the tree, on this computer (htr.js): { model, lines }. */
  async function readPhoto(res, id, file) {
    if (!PHOTO_REF.test('photos/' + file)) return send(res, 400, 'Nom de photo invalide');
    const full = path.join(photoDir(id), file);
    try {
      await fs.access(full);
    } catch (e) {
      return send(res, 404, 'Photo introuvable');
    }
    send(res, 200, JSON.stringify(await htr.read(full)), TYPES['.json']);
  }

  /**
   * Who may be on a photo of the tree (faces.js): the faces identified in the saved tree (markers,
   * portraits) compared with those of the photo. { faces: [{ x, y, id, score }] }
   */
  async function photoFaces(res, id, file) {
    if (!PHOTO_REF.test('photos/' + file)) return send(res, 400, 'Nom de photo invalide');
    const full = path.join(photoDir(id), file);
    try {
      await fs.access(full);
    } catch (e) {
      return send(res, 404, 'Photo introuvable');
    }
    const { tags, refs } = faceRefs(await readTree(id), 'photos/' + file);
    send(res, 200, JSON.stringify({ faces: await faces.find(full, filesOf(id, refs).map(({ photo, ...r }) => r), tags) }), TYPES['.json']);
  }

  /** Photos `list` ({ photo: 'photos/…', … }) of tree `id` with their path (`file`); invalid names left out. */
  const filesOf = (id, list) => list.filter((r) => PHOTO_REF.test(r.photo)).map((r) => ({ ...r, file: path.join(photoDir(id), r.photo.slice(7)) }));

  /** The whole gallery (faces.js): unknown faces seen on several photos, faces for the missing portraits. */
  async function treeFaces(res, id) {
    const tree = await readTree(id);
    if (!tree) return send(res, 404, 'Arbre introuvable');
    const { refs } = faceRefs(tree, '');
    const o = await faces.overview(filesOf(id, galleryImages(tree)), filesOf(id, refs), withoutPortrait(tree));
    send(res, 200, JSON.stringify(o), TYPES['.json']);
  }

  /**
   * Voice commands, on this computer (voice.js): GET /api/voice → what it can do;
   * POST /api/voice/warm → loads the models while the user speaks;
   * POST /api/voice/listen?lang=&hint= (a WAV recording) → { text };
   * POST /api/voice/understand { text } → { command };
   * POST /api/voice/speak { text } → the text read aloud, a WAV recording.
   */
  async function voiceApi(req, res, pathname, query) {
    const json = (o) => send(res, 200, JSON.stringify(o), TYPES['.json']);
    if (pathname === '/api/voice') {
      if (req.method !== 'GET') return send(res, 405, 'Méthode non autorisée');
      return json(await voice.status());
    }
    if (req.method !== 'POST') return send(res, 405, 'Méthode non autorisée');
    if (pathname === '/api/voice/warm') {
      voice.warm().catch(() => {});
      return json({ ok: true });
    }
    if (pathname === '/api/voice/listen') {
      const wav = await readBytes(req);
      if (wav.length < 44 || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 12) !== 'WAVE') return send(res, 400, 'Enregistrement WAV attendu');
      const q = new URLSearchParams(query);
      const lang = /^[a-z]{2}$/.test(q.get('lang') || '') ? q.get('lang') : 'fr';
      return json(await voice.listen(wav, { lang, hint: q.get('hint') || '' }));
    }
    if (pathname === '/api/voice/understand') {
      let o;
      try {
        o = JSON.parse(await readBody(req));
      } catch (e) {
        return send(res, 400, 'JSON invalide');
      }
      if (!o || typeof o.text !== 'string' || !o.text.trim()) return send(res, 400, 'Phrase attendue');
      return json(await voice.understand(o.text));
    }
    if (pathname === '/api/voice/speak') {
      let o;
      try {
        o = JSON.parse(await readBody(req));
      } catch (e) {
        return send(res, 400, 'JSON invalide');
      }
      if (!o || typeof o.text !== 'string' || !o.text.trim()) return send(res, 400, 'Texte attendu');
      if (typeof voice.speak !== 'function') return send(res, 503, 'Lecture à voix haute indisponible');
      return send(res, 200, await voice.speak(o.text), 'audio/wav');
    }
    send(res, 404, 'Introuvable');
  }

  /**
   * Filling the records from an act (voice.js, Ollama on this computer): POST /api/acts/extract
   * { text } → { act }, the people, dates and places the language model found in the text.
   */
  async function actsApi(req, res) {
    if (req.method !== 'POST') return send(res, 405, 'Méthode non autorisée');
    let o;
    try {
      o = JSON.parse(await readBody(req));
    } catch (e) {
      return send(res, 400, 'JSON invalide');
    }
    if (!o || typeof o.text !== 'string' || !o.text.trim()) return send(res, 400, 'Texte attendu');
    if (typeof voice.extract !== 'function') return send(res, 503, 'Modèle de langue indisponible');
    send(res, 200, JSON.stringify(await voice.extract(o.text)), TYPES['.json']);
  }

  async function api(req, res, rel, query) {
    if (rel === '') {
      if (req.method === 'GET') return listTrees(res);
    } else {
      const [idPart, sub, filePart, ...rest] = rel.split('/');
      const id = decodeURIComponent(idPart);
      if (!SAFE_ID.test(id)) return send(res, 400, 'Identifiant d’arbre invalide');
      if (sub === undefined) {
        if (req.method === 'GET') return getTree(res, id);
        if (req.method === 'PUT') return putTree(req, res, id, query.includes('keepPhotos=1'));
        if (req.method === 'DELETE') return deleteTree(res, id);
      } else if (sub === 'photos' && filePart && rest.length === 1 && rest[0] === 'read') {
        if (req.method === 'POST') return readPhoto(res, id, decodeURIComponent(filePart));
      } else if (sub === 'faces' && filePart === undefined) {
        if (req.method === 'GET') return treeFaces(res, id);
      } else if (sub === 'photos' && filePart && rest.length === 1 && rest[0] === 'faces') {
        if (req.method === 'POST') return photoFaces(res, id, decodeURIComponent(filePart));
      } else if (sub === 'photos' && !rest.length) {
        if (!filePart && req.method === 'POST') return postPhoto(req, res, id);
        if (filePart === 'sweep' && req.method === 'POST') return sweepPhotos(res, id);
        if (filePart === 'move' && req.method === 'POST') return movePhoto(req, res, id);
        if (filePart && req.method === 'GET') return getPhoto(res, id, decodeURIComponent(filePart));
      } else {
        return send(res, 404, 'Introuvable');
      }
    }
    send(res, 405, 'Méthode non autorisée');
  }

  /** INSEE deaths for a name: only the expected, well-formed fields are passed on. */
  async function insee(res, query) {
    const asked = new URLSearchParams(query);
    const params = {};
    for (const [k, re] of Object.entries(INSEE_FIELDS)) {
      const v = (asked.get(k) || '').trim();
      if (!v) continue;
      if (!re.test(v)) return send(res, 400, 'Champ invalide : ' + k);
      params[k] = v;
    }
    if (!params.lastName) return send(res, 400, 'Nom manquant');
    send(res, 200, JSON.stringify(await deaths.search(params)), TYPES['.json']);
  }

  const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,}$/i;
  const CODE = /^[A-Za-z0-9-]{3,64}$/;

  /** matchID sign-in: status, sending the code, code received. */
  async function inseeLogin(req, res, step) {
    if (step === 'status' && req.method === 'GET') return send(res, 200, JSON.stringify(await deaths.status()), TYPES['.json']);
    if (req.method !== 'POST' || !['register', 'auth'].includes(step)) return send(res, 405, 'Méthode non autorisée');
    let o;
    try {
      o = JSON.parse(await readBody(req));
    } catch (e) {
      if (e.status) throw e;
      return send(res, 400, 'JSON illisible');
    }
    const email = String((o && o.email) || '').trim();
    if (!EMAIL.test(email)) return send(res, 400, 'Adresse e-mail invalide');
    if (step === 'register') return send(res, 200, JSON.stringify(await deaths.register(email)), TYPES['.json']);
    const code = String(o.code || '').trim();
    if (!CODE.test(code)) return send(res, 400, 'Code invalide');
    send(res, 200, JSON.stringify(await deaths.auth(email, code)), TYPES['.json']);
  }

  /* ---------- Application files ---------- */

  // Only the files the site also publishes (scripts/build-site.sh): no .git, no .env.test,
  // no matchID token, no personal trees (served by /api/trees)
  const PUBLIC = /^(index\.html|package\.json|manifest\.webmanifest|sw\.js|(assets|css|images|js)\/.+|data\/arbres\/exemple-famille-bertrand\.json)$/;

  async function serveFile(req, res) {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(root, rel));
    const pub = path.relative(root, file).split(path.sep).join('/');
    if (!file.startsWith(root + path.sep) || file === path.normalize(tokenFile) || !PUBLIC.test(pub)) {
      send(res, 403, 'Accès refusé');
      return;
    }
    try {
      const body = await fs.readFile(file);
      send(res, 200, body, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    } catch (e) {
      send(res, 404, 'Introuvable');
    }
  }

  return http.createServer(async (req, res) => {
    try {
      if (!allowed(req)) {
        send(res, 403, 'Accès refusé');
        return;
      }
      const [pathname, query = ''] = req.url.split('?');
      const route = pathname.match(/^\/api\/trees\/?(.*)$/);
      if (route) {
        await api(req, res, route[1], query);
      } else if (pathname === '/api/htr') {
        if (req.method === 'GET') send(res, 200, JSON.stringify(await htr.status()), TYPES['.json']);
        else send(res, 405, 'Méthode non autorisée');
      } else if (pathname === '/api/faces') {
        if (req.method === 'GET') send(res, 200, JSON.stringify(await faces.status()), TYPES['.json']);
        else send(res, 405, 'Méthode non autorisée');
      } else if (pathname.startsWith('/api/voice')) {
        await voiceApi(req, res, pathname, query);
      } else if (pathname === '/api/acts/extract') {
        await actsApi(req, res);
      } else if (pathname === '/api/insee') {
        if (req.method === 'GET') await insee(res, query);
        else send(res, 405, 'Méthode non autorisée');
      } else if (/^\/api\/insee\/(status|register|auth)$/.test(pathname)) {
        await inseeLogin(req, res, pathname.split('/').pop());
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveFile(req, res);
      } else {
        send(res, 405, 'Méthode non autorisée');
      }
    } catch (e) {
      if (!e.status || e.status >= 500) console.error(e.status ? e.message : e);
      if (res.headersSent) return;
      if (e.body) send(res, e.status, JSON.stringify(e.body), TYPES['.json']);
      else send(res, e.status || 500, e.status ? e.message : 'Erreur du serveur');
    }
  });
}

/* ---------- Launch: node server.js ---------- */

if (import.meta.main) {
  const PORT = Number(process.env.PORT) || 8000;
  const dataDir = path.join(ROOT, 'data', 'arbres');
  const server = createServer({ dataDir });
  // Port already taken (often a Lignée started earlier, still open): a clear message, not a stack trace
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`Le port ${PORT} est déjà utilisé, sans doute par un Lignée lancé plus tôt.`);
    console.error(`Arrêtez-le (Ctrl+C dans son terminal), ou lancez sur un autre port : PORT=${PORT + 1} npm start`);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Lignée : http://localhost:${PORT}`);
    console.log(`Données : ${path.relative(process.cwd(), dataDir) || dataDir}`);
  });
}
