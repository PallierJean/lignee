/**
 * Viewer of a family site: the read-only copy of a tree that Lignée exports as a single HTML file
 * (services/family-site.js). It runs inside that file, inlined as a module: no import, no network,
 * no storage. The data is the JSON of the page's element "site-data" (of type application/json), built by
 * model/family-site.js; every text taken from it is escaped (esc) before going into the page.
 *
 * Pages, chosen by the address after "#": home, "#/p/<id>" a person, "#/up/<id>" their ancestors,
 * "#/down/<id>" their descendants, "#/names" the surnames, "#/names/<name>" the people of a name,
 * "#/search/<words>" a search.
 */

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes a value before it goes into HTML (text or attribute). */
export function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** Text `s` with each "{key}" replaced by values[key]. */
export const fill = (s, values = {}) => String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m));

/** Lowercase, without accents: the form searches compare. */
export const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** An embedded image (data URL of a JPEG, PNG, WebP or GIF), or '': nothing else is displayed. */
const IMAGE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const safeImage = (s) => (IMAGE.test(String(s || '')) ? String(s) : '');

/** A person's id as the data gives them ("p12"); anything else is refused. */
const ID = /^p\d{1,7}$/;

/** Generations at most in the ancestor and descendant pages, and in the ancestor chart. */
export const MAX_GENERATIONS = 12;
export const CHART_GENERATIONS = 4;

/** First year in a text ("1932 – 2004" → 1932), or 9999 to sort it last. */
const firstYear = (s) => {
  const m = /\d{3,4}/.exec(String(s || ''));
  return m ? +m[0] : 9999;
};

/**
 * Indexes of the site's data: { data, T (texts), lang, byId, children, spouses, media }.
 * `spouses`: id -> [{ id, u }] (u: the union's fields).
 */
export function makeDb(data) {
  const d = data && typeof data === 'object' ? data : {};
  const people = Array.isArray(d.people) ? d.people.filter((p) => p && ID.test(p.id)) : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const children = new Map();
  for (const p of people) {
    for (const parent of new Set([p.f, p.mo])) {
      if (!byId.has(parent)) continue;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(p.id);
    }
  }
  const db = { data: d, T: d.texts || {}, lang: d.lang === 'en' ? 'en' : 'fr', byId, children, spouses: new Map(), media: new Map() };
  for (const list of children.values()) list.sort((a, b) => byBirth(db, a, b));
  for (const u of Array.isArray(d.unions) ? d.unions : []) {
    if (!u || !byId.has(u.a) || !byId.has(u.b) || u.a === u.b) continue;
    for (const [x, y] of [[u.a, u.b], [u.b, u.a]]) {
      if (!db.spouses.has(x)) db.spouses.set(x, []);
      db.spouses.get(x).push({ id: y, u });
    }
  }
  for (const m of Array.isArray(d.media) ? d.media : []) {
    if (!m || !safeImage(m.src)) continue;
    for (const id of Array.isArray(m.who) ? m.who : []) {
      if (!byId.has(id)) continue;
      if (!db.media.has(id)) db.media.set(id, []);
      db.media.get(id).push(m);
    }
  }
  return db;
}

/** Sort by year of birth, then by name; hidden people last. */
function byBirth(db, a, b) {
  const pa = db.byId.get(a);
  const pb = db.byId.get(b);
  return (!!(pa && pa.h) - !!(pb && pb.h)) || firstYear(pa && pa.y) - firstYear(pb && pb.y)
    || nameOf(db, a).localeCompare(nameOf(db, b), db.lang);
}

/** Text of the viewer in the site's language. */
const tx = (db, key, values) => fill(db.T[key] || key, values);

/** A person's name: "Henri BERTRAND", "Living person" for a hidden one. */
export function nameOf(db, id) {
  const p = db.byId.get(id);
  if (!p) return tx(db, 'unknownParent');
  if (p.h) return tx(db, 'living');
  return [p.g, p.s || p.m].filter(Boolean).join(' ') || tx(db, 'noName');
}

/** Name with the maiden name: "Marguerite BERTRAND née FAURE". */
export function longNameOf(db, id) {
  const p = db.byId.get(id);
  return nameOf(db, id) + (p && !p.h && p.s && p.m ? ' ' + tx(db, 'nee') + ' ' + p.m : '');
}

/** Search words in names, places, occupation and years: the shown people who have them all, by name. */
export function search(db, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const text = (p) => fold([p.g, p.s, p.m, p.o, p.y, p.b && p.b.p, p.d && p.d.p].filter(Boolean).join(' '));
  return [...db.byId.values()].filter((p) => !p.h && words.every((w) => text(p).includes(w)))
    .sort((a, b) => (a.s || a.m || '~').localeCompare(b.s || b.m || '~', db.lang) || byBirth(db, a.id, b.id))
    .map((p) => p.id);
}

/** Surnames of the shown people, in use and maiden: [{ name, count }], in alphabetical order. */
export function surnames(db) {
  const counts = new Map();
  for (const p of db.byId.values()) {
    if (p.h) continue;
    for (const n of new Set([p.s, p.m].filter(Boolean))) counts.set(n, (counts.get(n) || 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, db.lang));
}

/** Shown people who bear surname `name` (in use or maiden), by birth. */
export const bearers = (db, name) => [...db.byId.values()].filter((p) => !p.h && (p.s === name || p.m === name))
  .map((p) => p.id).sort((a, b) => byBirth(db, a, b));

/** Children of person `id`, by birth. */
export const childrenOf = (db, id) => db.children.get(id) || [];

/** Brothers and sisters, half ones included, by birth. */
export function siblingsOf(db, id) {
  const p = db.byId.get(id);
  if (!p) return [];
  const out = new Set([...childrenOf(db, p.f), ...childrenOf(db, p.mo)]);
  out.delete(id);
  return [...out].sort((a, b) => byBirth(db, a, b));
}

/**
 * Families of person `id`: [{ spouse, u, children }] for each union, then { spouse: '', children }
 * for the children whose other parent isn't one of the spouses.
 */
export function familiesOf(db, id) {
  const kids = childrenOf(db, id);
  const otherParent = (k) => {
    const c = db.byId.get(k);
    return c.f === id ? c.mo : c.f;
  };
  const families = (db.spouses.get(id) || []).map(({ id: spouse, u }) => ({ spouse, u, children: kids.filter((k) => otherParent(k) === spouse) }));
  const rest = kids.filter((k) => !families.some((f) => f.spouse === otherParent(k)));
  return rest.length ? [...families, { spouse: '', u: null, children: rest }] : families;
}

/** Ancestors generation by generation: [[{ id, sosa }] parents, [grandparents]…], the person being Sosa 1. */
export function ancestors(db, id, max = MAX_GENERATIONS) {
  const rows = [];
  let row = [{ id, sosa: 1 }];
  const seen = new Set([id]);
  for (let g = 0; g < max; g++) {
    const next = [];
    for (const x of row) {
      const p = db.byId.get(x.id);
      [[p && p.f, 0], [p && p.mo, 1]].forEach(([k, side]) => {
        if (db.byId.has(k) && !seen.has(k)) {
          seen.add(k);
          next.push({ id: k, sosa: x.sosa * 2 + side });
        }
      });
    }
    if (!next.length) break;
    rows.push(next);
    row = next;
  }
  return rows;
}

/** Descendants generation by generation: [[children], [grandchildren]…]. */
export function descendants(db, id, max = MAX_GENERATIONS) {
  const rows = [];
  let row = [id];
  const seen = new Set(row);
  for (let g = 0; g < max; g++) {
    const next = row.flatMap((x) => childrenOf(db, x)).filter((k) => !seen.has(k) && seen.add(k));
    if (!next.length) break;
    rows.push(next);
    row = next;
  }
  return rows;
}

/** Page asked for by the address after "#": { view, id?, name?, q? }. */
export function route(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/');
  let arg = '';
  try {
    arg = decodeURIComponent(parts.slice(1).join('/'));
  } catch (e) {
    arg = '';
  }
  if (['p', 'up', 'down'].includes(parts[0]) && ID.test(arg)) return { view: parts[0], id: arg };
  if (parts[0] === 'names') return arg ? { view: 'name', name: arg } : { view: 'names' };
  if (parts[0] === 'search') return { view: 'search', q: arg };
  return { view: 'home' };
}

/* ---------- Pages, as HTML ---------- */

/** Heading of a generation: "Parents", "Grandparents"… then "Generation 5". */
function genTitle(db, list, n) {
  const names = Array.isArray(db.T[list]) ? db.T[list] : [];
  return names[n - 1] || tx(db, 'gen', { n });
}

/** Link to a person, with their years. */
export function personLink(db, id) {
  const p = db.byId.get(id);
  if (!p) return `<span class="muted">${esc(tx(db, 'unknownParent'))}</span>`;
  const years = !p.h && p.y ? ` <span class="yrs">${esc(p.y)}</span>` : '';
  return `<a class="pl${p.h ? ' hidden' : ''}" href="#/p/${esc(id)}">${esc(longNameOf(db, id))}</a>${years}`;
}

const list = (db, ids) => `<ul class="people">${ids.map((k) => `<li>${personLink(db, k)}</li>`).join('')}</ul>`;
const section = (title, body) => (body ? `<section><h2>${esc(title)}</h2>${body}</section>` : '');
const factLine = (f) => [f && f.d, f && f.p].filter(Boolean).map(esc).join(', ');
const textBlock = (s) => `<p class="text">${esc(s)}</p>`;

/** Home page: title, counts, where to start, surnames. */
export function homeHtml(db) {
  const d = db.data;
  const root = db.byId.has(d.root) ? d.root : '';
  const intro = (Array.isArray(d.intro) ? d.intro : []).map((x) => `<li>${esc(x)}</li>`).join('');
  const hidden = [...db.byId.values()].some((p) => p.h);
  return `<section class="hero"><h1>${esc(d.title)}</h1>`
    + `<p class="muted">${esc(tx(db, 'exported', { date: d.date || '' }))}</p>`
    + `<ul class="facts">${intro}</ul>`
    + (root ? `<p><a class="btn" href="#/p/${esc(root)}">${esc(tx(db, 'start', { name: longNameOf(db, root) }))}</a></p>` : '')
    + `<p class="muted">${esc(tx(db, 'readOnly'))}${hidden ? ' ' + esc(tx(db, 'privacy')) : ''}</p></section>`
    + section(tx(db, 'surnames'), namesList(db));
}

/** Surnames as links, with their number of people. */
function namesList(db) {
  const names = surnames(db);
  return names.length ? `<ul class="names">${names.map((n) => `<li><a href="#/names/${esc(encodeURIComponent(n.name))}">${esc(n.name)}</a> <span class="count">${n.count}</span></li>`).join('')}</ul>` : '';
}

export const namesHtml = (db) => `<h1>${esc(tx(db, 'surnames'))}</h1><p class="muted">${esc(tx(db, 'surnamesHint'))}</p>${namesList(db)}`;

export function nameHtml(db, name) {
  const ids = bearers(db, name);
  return `<h1>${esc(name)}</h1>` + (ids.length ? list(db, ids) : `<p>${esc(tx(db, 'noResult'))}</p>`);
}

export function searchHtml(db, q) {
  const ids = search(db, q);
  return `<h1>${esc(q ? tx(db, 'searchFor', { q }) : tx(db, 'search'))}</h1>`
    + (ids.length ? list(db, ids) : `<p>${esc(tx(db, q ? 'noResult' : 'searchHint'))}</p>`);
}

/** Facts of a shown person, as a definition list. */
function factsHtml(db, p) {
  const rows = [
    ['born', factLine(p.b)],
    ['died', factLine(p.d) || (p.dead && !p.d ? '†' : '')],
    ['age', esc(p.age || '')],
    ['occupation', esc(p.o || '')],
  ].filter(([, v]) => v);
  return rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<dt>${esc(tx(db, k))}</dt><dd>${v}</dd>`).join('')}</dl>` : '';
}

/** A union and its children. */
function familyHtml(db, f) {
  const u = f.u || {};
  const info = [esc(u.t || ''), factLine(u), esc(u.e || '')].filter(Boolean).join(' · ');
  const head = f.spouse
    ? `<p class="union">${esc(tx(db, 'with'))} ${personLink(db, f.spouse)}${info ? `<br><span class="muted">${info}</span>` : ''}</p>`
    : `<p class="union muted">${esc(tx(db, 'otherChildren'))}</p>`;
  return `<div class="family">${head}${f.children.length ? list(db, f.children) : ''}</div>`;
}

/** Buttons to the person's ancestors and descendants. */
const lineButtons = (db, id) => `<p class="row"><a class="btn" href="#/up/${esc(id)}">${esc(tx(db, 'ancestors'))}</a>`
  + ` <a class="btn" href="#/down/${esc(id)}">${esc(tx(db, 'descendants'))}</a></p>`;

/** Page of a person. */
export function personHtml(db, id) {
  const p = db.byId.get(id);
  if (!p) return `<p>${esc(tx(db, 'notFound'))}</p>`;
  const photo = !p.h && safeImage(p.ph);
  let html = `<header class="person${photo ? ' with-photo' : ''}">`
    + (photo ? `<img class="portrait" src="${esc(photo)}" alt="${esc(nameOf(db, id))}">` : '')
    + `<div><h1>${esc(longNameOf(db, id))}</h1>${!p.h && p.y ? `<p class="yrs big">${esc(p.y)}</p>` : ''}</div></header>`;
  if (p.h) html += `<p class="note-living">${esc(tx(db, 'livingNote'))}</p>`;
  else html += factsHtml(db, p);
  html += lineButtons(db, id);
  const parents = p.f || p.mo
    ? `<dl class="facts"><dt>${esc(tx(db, 'father'))}</dt><dd>${personLink(db, p.f)}</dd><dt>${esc(tx(db, 'mother'))}</dt><dd>${personLink(db, p.mo)}</dd></dl>` : '';
  html += section(tx(db, 'parents'), parents);
  html += section(tx(db, 'unions'), familiesOf(db, id).map((f) => familyHtml(db, f)).join(''));
  const sibs = siblingsOf(db, id);
  html += section(tx(db, 'siblings'), sibs.length ? list(db, sibs) : '');
  if (p.h) return html;
  const events = (Array.isArray(p.ev) ? p.ev : []).map((e) => `<li><b>${esc(e.l)}</b>${factLine(e) ? ' · ' + factLine(e) : ''}${e.n ? `<br><span class="text muted">${esc(e.n)}</span>` : ''}</li>`).join('');
  html += section(tx(db, 'events'), events && `<ul class="plain">${events}</ul>`);
  html += section(tx(db, 'notes'), p.n ? textBlock(p.n) : '');
  const sources = (Array.isArray(p.src) ? p.src : []).map((s) => `<li>${esc(s.t)}${[s.k, s.f].filter(Boolean).length ? ` <span class="muted">(${[s.k, s.f].filter(Boolean).map(esc).join(', ')})</span>` : ''}</li>`).join('');
  html += section(tx(db, 'sources'), sources && `<ul class="plain">${sources}</ul>`);
  const media = (db.media.get(id) || []).map((m) => `<figure><img src="${esc(safeImage(m.src))}" alt="${esc(m.t || '')}" loading="lazy">`
    + `<figcaption>${[m.t, m.d].filter(Boolean).map(esc).join(' · ')}${m.n ? `<br><span class="text muted">${esc(m.n)}</span>` : ''}</figcaption></figure>`).join('');
  html += section(tx(db, 'photos'), media && `<div class="gallery">${media}</div>`);
  return html;
}

/** Ancestor chart over a few generations: the person on the left, their parents to the right. */
export function chartHtml(db, id, depth = CHART_GENERATIONS - 1, seen = new Set()) {
  const p = db.byId.get(id);
  const card = p ? `<div class="card${p.h ? ' hidden' : ''}">${personLink(db, id)}</div>` : `<div class="card empty">?</div>`;
  seen.add(id);
  const up = p && depth > 0 && [p.f, p.mo].some((k) => db.byId.has(k) && !seen.has(k))
    ? `<div class="ped-up">${[p.f, p.mo].map((k) => chartHtml(db, db.byId.has(k) && !seen.has(k) ? k : '', depth - 1, seen)).join('')}</div>` : '';
  return `<div class="ped">${card}${up}</div>`;
}

/** Ancestors page: the chart, then every generation with Sosa numbers. */
export function upHtml(db, id) {
  if (!db.byId.has(id)) return `<p>${esc(tx(db, 'notFound'))}</p>`;
  const rows = ancestors(db, id);
  const head = `<h1>${esc(tx(db, 'ancestors'))}</h1><p>${personLink(db, id)}</p>`;
  if (!rows.length) return head + `<p>${esc(tx(db, 'noAncestor'))}</p>`;
  return head + `<div class="chart">${chartHtml(db, id)}</div>`
    + rows.map((row, i) => section(genTitle(db, 'genUp', i + 1),
      `<ul class="people">${row.map((x) => `<li><span class="sosa">${x.sosa}</span> ${personLink(db, x.id)}</li>`).join('')}</ul>`)).join('');
}

/** A person, their unions and, under each, their children, down `depth` generations. */
function outline(db, id, depth, seen) {
  seen.add(id);
  const fams = depth > 0 ? familiesOf(db, id) : [];
  const inner = fams.map((f) => {
    const kids = f.children.filter((k) => !seen.has(k));
    const spouse = f.spouse ? `<span class="spouse">∞ ${personLink(db, f.spouse)}</span>` : '';
    return (spouse || kids.length) ? `<li class="fam">${spouse}${kids.length ? `<ul>${kids.map((k) => outline(db, k, depth - 1, seen)).join('')}</ul>` : ''}</li>` : '';
  }).join('');
  return `<li>${personLink(db, id)}${inner ? `<ul class="fams">${inner}</ul>` : ''}</li>`;
}

/** Descendants page: a tree of the families, then the count of each generation. */
export function downHtml(db, id) {
  if (!db.byId.has(id)) return `<p>${esc(tx(db, 'notFound'))}</p>`;
  const rows = descendants(db, id);
  const head = `<h1>${esc(tx(db, 'descendants'))}</h1>`;
  if (!rows.length) return head + `<p>${personLink(db, id)}</p><p>${esc(tx(db, 'noDescendant'))}</p>`;
  return head + `<ul class="outline">${outline(db, id, MAX_GENERATIONS, new Set())}</ul>`
    + `<ul class="facts">${rows.map((row, i) => `<li>${esc(genTitle(db, 'genDown', i + 1))} <span class="count">${row.length}</span></li>`).join('')}</ul>`;
}

/** The page for an address: { title, html }. */
export function page(db, hash) {
  const r = route(hash);
  const title = db.data.title || '';
  const named = (id, label) => [label, longNameOf(db, id), title].filter(Boolean).join(' · ');
  if (r.view === 'p') return { title: named(r.id), html: personHtml(db, r.id) };
  if (r.view === 'up') return { title: named(r.id, tx(db, 'ancestors')), html: upHtml(db, r.id) };
  if (r.view === 'down') return { title: named(r.id, tx(db, 'descendants')), html: downHtml(db, r.id) };
  if (r.view === 'names') return { title: tx(db, 'surnames') + ' · ' + title, html: namesHtml(db) };
  if (r.view === 'name') return { title: r.name + ' · ' + title, html: nameHtml(db, r.name) };
  if (r.view === 'search') return { title: tx(db, 'search') + ' · ' + title, html: searchHtml(db, r.q) };
  return { title, html: homeHtml(db) };
}

/** Frame of the page: title, search field, links to home and surnames. */
export function shellHtml(db) {
  return `<header class="top"><a class="brand" href="#/">${esc(db.data.title || '')}</a>`
    + `<nav><a href="#/">${esc(tx(db, 'home'))}</a><a href="#/names">${esc(tx(db, 'surnames'))}</a></nav>`
    + `<input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(tx(db, 'searchHint'))}" aria-label="${esc(tx(db, 'search'))}">`
    + `</header><main id="main" tabindex="-1"></main>`
    + `<footer class="muted">${esc(tx(db, 'exported', { date: db.data.date || '' }))}</footer>`;
}

/** Starts the viewer in document `doc`: reads the data, draws the page asked for, follows the links. */
export function start(doc, win) {
  const db = makeDb(JSON.parse(doc.getElementById('site-data').textContent));
  const app = doc.getElementById('app');
  app.innerHTML = shellHtml(db);
  const main = doc.getElementById('main');
  const input = doc.getElementById('q');
  const show = (hash, keepFocus) => {
    const pg = page(db, hash);
    main.innerHTML = pg.html;
    doc.title = pg.title;
    if (!keepFocus) {
      win.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  };
  win.addEventListener('hashchange', () => show(win.location.hash));
  input.addEventListener('input', () => {
    const q = input.value.trim();
    const hash = q ? '#/search/' + encodeURIComponent(q) : '#/';
    try {
      win.history.replaceState(null, '', hash);
    } catch (e) {
      /* a file opened from a disk may refuse it: the page still shows the results */
    }
    show(hash, true);
  });
  const r = route(win.location.hash);
  if (r.view === 'search') input.value = r.q;
  show(win.location.hash, true);
}

// In the exported file (and only there), the data is in the page: start
const holder = typeof document !== 'undefined' && document.getElementById && document.getElementById('site-data');
if (holder && holder.type === 'application/json') start(document, window);
