/**
 * Commune map: dots and migrations drawn in SVG over OpenStreetMap tiles (Web Mercator, the
 * projection of the tiles), with a simplified outline of France underneath when they can't load.
 * It can be explored: zoom (buttons, wheel), mouse drag, framing a department;
 * a click on a commune lists its people and highlights its migrations.
 * Migrations are each person's: birth → death, or a parent's birth commune → their own, coloured by
 * period of birth, filtered by a range of years, listed beside the map.
 */
import { S } from '../state.js';
import { $, esc } from '../utils/dom.js';
import { t } from '../i18n.js';
import { isOffline } from '../utils/helpers.js';
import { P, fullName, lifeYears } from '../model/people.js';
import { cityUses, datedBirths, parsePlace, personMoves, movePeriods, periodOf, movesBetween } from '../model/places.js';
import { departmentCode, departmentName } from '../model/departments.js';
import { knownPlaces, locatePlaces, placesToLocate, placesToRelocate } from '../services/geocode.js';
import { toast } from './toast.js';
import { noteLine, infoTip } from './analysis.js';

let W = 340;         // size of the map: the Analysis panel's, or the screen's full size
let H = 360;
const PAD = 26;
const MIN_SPAN = 0.4;  // degrees: a single commune isn't enlarged infinitely
const ZOOM = 1.6;      // factor of one zoom step
const K_MAX = 12000;   // pixels per degree of longitude at most
const RAD = Math.PI / 180;
const TILES = 'https://tile.openstreetmap.org';
const TILE = 256;      // pixels of a tile

// Very simplified outline of France, the only background landmark: [longitude, latitude]
const FRANCE = [[2.5, 51.1], [4.2, 50], [5.9, 49.5], [8.2, 49], [7.6, 47.6], [6.1, 46.2], [7, 45.9], [6.7, 45], [7.6, 44.1],
  [7.5, 43.8], [6, 43.1], [5.3, 43.3], [4.5, 43.4], [3.7, 43.4], [3, 42.5], [1.5, 42.5], [-1.7, 43.3], [-1.2, 44.6], [-1.2, 46.1],
  [-2.2, 47.2], [-3.1, 47.6], [-4.8, 48.4], [-2, 48.65], [-1.9, 49.7], [-1.3, 49.7], [-1.1, 49.3], [0.1, 49.5], [1.6, 50.4], [1.8, 50.9]];

let busy = null;     // { done, total } while locating
let view = null;     // { lon, lat, k }: centre and pixels per degree of longitude; null: show everything
let selected = '';   // chosen commune
let drag = null;     // { x, y, lon, lat, k, moved } during a drag
let year = null;     // timeline: people born up to this year; null: no upper bound
let since = null;    // timeline: people born from this year; null: no lower bound
let kind = null;     // migrations shown: 'life' (birth → death), 'origin' (parents → birth); null: chosen by the data
let playing = null;  // timer while the timeline plays
const STEP = 10;     // years per step of the timeline
const PLAY_MS = 900; // pause between two steps
const LIST_MAX = 150; // migrations listed beside the map at most
const TITLE_MAX = 6;  // people named in a migration's tooltip at most

/** Located communes: [{ name, n, ids, lat, lon }]. */
function located() {
  const known = knownPlaces();
  return cityUses().filter((u) => known.get(u.name)).map((u) => ({ ...u, ...known.get(u.name) }));
}

/** First and last decade of the dated births, or null when there are none. */
function span() {
  const years = datedBirths().map((b) => b.year);
  if (!years.length) return null;
  return { from: Math.floor(Math.min(...years) / STEP) * STEP, to: Math.ceil((Math.max(...years) + 1) / STEP) * STEP - 1 };
}

/**
 * The migrations shown: those chosen, else birth → death when the tree has some, else parents →
 * birth. A choice without any migration (another tree opened since) gives way to the other kind.
 */
function moveKind() {
  const other = kind === 'origin' ? 'life' : 'origin';
  if (kind && (personMoves(kind).length || !personMoves(other).length)) return kind;
  return personMoves('life').length || !personMoves('origin').length ? 'life' : 'origin';
}

/** Every migration of the kind shown, their periods (the colours, whatever the timeline), and those of the timeline. */
function moveSet() {
  const all = personMoves(moveKind());
  const periods = movePeriods(all);
  const moves = movesBetween(all, since, year).map((m) => ({ ...m, s: periodOf(periods, m.year) }));
  return { all, periods, moves };
}

/** Series class of period index `s`: s0, s1, s2, or su for an unknown year. */
const seriesClass = (s) => (s < 0 ? 'su' : 's' + s);

/**
 * What the map shows: every commune cited, or, on the timeline, the communes of birth of the
 * people born in its range (born in its last decade: fresh); the migrations of the range, one line
 * per way and period, with the people who made it.
 */
function shown() {
  const all = located();
  const { moves } = moveSet();
  const lines = new Map();
  for (const m of moves) {
    const key = `${m.from}→${m.to}→${m.s}`;
    const line = lines.get(key) || lines.set(key, { from: m.from, to: m.to, s: m.s, ids: [], fresh: false }).get(key);
    line.ids.push(m.id);
    if (year !== null && m.year > year - STEP) line.fresh = true;
  }
  if (year === null && since === null) return { points: all, lines: [...lines.values()], frame: all };
  const known = knownPlaces();
  const cities = new Map();
  for (const b of datedBirths()) {
    if ((year !== null && b.year > year) || (since !== null && b.year < since) || !known.get(b.name)) continue;
    const c = cities.get(b.name) || cities.set(b.name, { name: b.name, n: 0, ids: new Set(), fresh: false, ...known.get(b.name) }).get(b.name);
    c.n++;
    c.ids.add(b.id);
    if (year !== null && b.year > year - STEP) c.fresh = true;
  }
  return { points: [...cities.values()], lines: [...lines.values()], frame: all };
}

/** Text of the timeline's range: all years, up to, from, or between two years. */
function rangeText() {
  if (year === null && since === null) return t('map.allYears');
  if (since === null) return t('map.until', year);
  if (year === null) return t('map.since', since);
  return t('map.between', since, year);
}

/** The timeline under the map: two sliders by decade (from, up to), play or pause, everything. */
function timelineHTML() {
  const s = span();
  if (!s || s.to - s.from < STEP) return '';
  const at = year === null ? s.to : year;
  return `<button class="btn small" type="button" data-act="map-play" aria-pressed="${!!playing}" aria-label="${t(playing ? 'map.pause' : 'map.play')}">${playing ? '⏸' : '▶'}</button>`
    + '<span class="map-range">'
    + `<input type="range" id="map-from" min="${s.from}" max="${s.to - STEP + 1}" step="${STEP}" value="${since === null ? s.from : since}" aria-label="${t('map.from')}">`
    + `<input type="range" id="map-year" min="${s.from + STEP - 1}" max="${s.to}" step="${STEP}" value="${at}" aria-label="${t('map.year')}">`
    + '</span>'
    + `<span class="map-year" id="mapYear">${rangeText()}</span>`
    + `<button class="btn small quiet" type="button" data-act="map-all" id="mapAll"${year === null && since === null ? ' hidden' : ''}>${t('map.all')}</button>`;
}

/** Shows the people born up to `y` (a year of the timeline), or without an upper bound with null. */
export function setMapYear(y) {
  const s = span();
  year = y === null || !s ? null : Math.min(s.to, Math.max(s.from + STEP - 1, Number(y)));
  if (y === null) since = null; // "All": the whole timeline again
  else if (year !== null && since !== null && since > year) since = year - STEP + 1;
  redraw();
}

/** Shows the people born from `y` (a year of the timeline); the first decade or null: no lower bound. */
export function setMapFrom(y) {
  const s = span();
  const from = y === null || !s ? null : Math.min(s.to - STEP + 1, Math.max(s.from, Number(y)));
  since = from === null || from <= s.from ? null : from;
  if (since !== null && year !== null && year < since) year = since + STEP - 1;
  redraw();
}

/** Migrations shown: 'life' (birth → death) or 'origin' (parents' birth → birth). */
export function setMapKind(k) {
  kind = k === 'origin' ? 'origin' : 'life';
  redraw();
}

/** Plays the timeline, decade after decade from the first of its range; a second press pauses it. */
export function mapPlay() {
  if (playing) {
    clearInterval(playing);
    playing = null;
    redraw();
    return;
  }
  const s = span();
  if (!s) return;
  const first = (since === null ? s.from : since) + STEP - 1;
  if (year === null || year >= s.to) year = first;
  playing = setInterval(() => {
    // The map left the screen (another view, another tab): the timeline stops
    if (!$('#mapBox') || year >= s.to) {
      clearInterval(playing);
      playing = null;
    } else year = Math.min(s.to, year + STEP);
    redraw();
  }, PLAY_MS);
  redraw();
}


/** View that shows all these communes. */
function fit(points) {
  const lons = points.map((x) => x.lon);
  const ys = points.map((x) => mercY(x.lat));
  const lon = (Math.min(...lons) + Math.max(...lons)) / 2;
  const lat = latOf((Math.min(...ys) + Math.max(...ys)) / 2);
  const spanX = Math.max(Math.max(...lons) - Math.min(...lons), MIN_SPAN);
  const spanY = Math.max(Math.max(...ys) - Math.min(...ys), MIN_SPAN);
  return { lon, lat, k: Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY, K_MAX) };
}

/** Web Mercator: latitude ↔ vertical position, in degrees like the longitude. */
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const latOf = (y) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;

/** View `v` moved so that coordinates (lon, lat) are at map point (x, y). */
const placeAt = (k, lon, lat, x, y) => ({ k, lon: lon - (x - W / 2) / k, lat: latOf(mercY(lat) + (y - H / 2) / k) });

/** Conversion from coordinates to the map (xy) and back (lonLat), for view `v`. */
function projector(v) {
  const cy = mercY(v.lat);
  return {
    xy: (lon, lat) => [W / 2 + (lon - v.lon) * v.k, H / 2 - (mercY(lat) - cy) * v.k],
    lonLat: (x, y) => [v.lon + (x - W / 2) / v.k, latOf(cy - (y - H / 2) / v.k)],
  };
}

/** OpenStreetMap tiles covering view `v`, at the zoom level just finer than the map. */
export function tilesSVG(v) {
  const z = Math.max(0, Math.min(18, Math.ceil(Math.log2((v.k * 360) / TILE))));
  const n = 2 ** z;
  const size = (v.k * 360) / n; // a tile on the map
  const tx = ((v.lon + 180) / 360) * n;
  const ty = ((1 - mercY(v.lat) / 180) / 2) * n;
  const out = [];
  for (let j = Math.max(0, Math.floor(ty - H / 2 / size)); j <= Math.min(n - 1, Math.floor(ty + H / 2 / size)); j++) {
    for (let i = Math.floor(tx - W / 2 / size); i <= Math.floor(tx + W / 2 / size); i++) {
      const x = W / 2 + (i - tx) * size;
      const y = H / 2 + (j - ty) * size;
      // A hair wider than the tile: no seam between two of them
      out.push(`<image href="${TILES}/${z}/${((i % n) + n) % n}/${j}.png" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(size + 0.6).toFixed(1)}" height="${(size + 0.6).toFixed(1)}" preserveAspectRatio="none"/>`);
    }
  }
  return `<g class="tiles">${out.join('')}</g>`;
}

/** Dark theme: the tiles are darkened to match. */
function darkTheme() {
  try {
    return getComputedStyle(document.documentElement).colorScheme.includes('dark');
  } catch (e) {
    return false;
  }
}

/** Tooltip of a migration: its way, then the people who made it, with their years. */
function lineTitle(line) {
  const who = line.ids.filter((id) => P(id)).map((id) => {
    const years = lifeYears(P(id));
    return fullName(P(id)) + (years ? ` (${years})` : '');
  });
  const more = who.length > TITLE_MAX ? '\n' + t('map.more', who.length - TITLE_MAX) : '';
  return `${line.from} → ${line.to}\n${who.slice(0, TITLE_MAX).join('\n')}${more}`;
}

function mapSVG(points, lines, v) {
  const { xy } = projector(v);
  const at = new Map(points.map((p) => [p.name, xy(p.lon, p.lat)]));
  // The ends of a migration are placed even when their dot isn't shown (timeline)
  const ends = new Map(located().map((p) => [p.name, xy(p.lon, p.lat)]));
  const inside = ([x, y]) => x > -20 && x < W + 20 && y > -20 && y < H + 20;
  const outline = FRANCE.map(([lon, lat]) => xy(lon, lat).map((n) => n.toFixed(1)).join(',')).join(' ');
  const maxN = Math.max(1, ...points.map((p) => p.n));
  // Oldest periods underneath; each line has a wider invisible twin, easier to hover or touch
  const paths = lines.filter((m) => ends.has(m.from) && ends.has(m.to)).sort((a, b) => (a.s < 0) - (b.s < 0) || a.s - b.s).map((m) => {
    const [ax, ay] = ends.get(m.from);
    const [bx, by] = ends.get(m.to);
    const cx = (ax + bx) / 2 + (by - ay) * 0.14;
    const cy = (ay + by) / 2 - (bx - ax) * 0.14;
    const d = `M${ax.toFixed(1)},${ay.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`;
    const on = (selected && (m.from === selected || m.to === selected) ? ' on' : '') + (m.fresh ? ' fresh' : '');
    const s = seriesClass(m.s);
    return `<g class="mvg"><title>${esc(lineTitle(m))}</title><path class="mv-hit" d="${d}"/>`
      + `<path class="mv ${s}${on}" d="${d}" marker-end="url(#mvEnd-${s})"/></g>`;
  }).join('');
  const shownPoints = points.filter((p) => inside(at.get(p.name)));
  const dots = shownPoints.map((p) => {
    const [x, y] = at.get(p.name);
    return `<circle class="pt${p.name === selected ? ' sel' : ''}${p.fresh ? ' fresh' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(3 + 6 * Math.sqrt(p.n / maxN)).toFixed(1)}"`
      + ` data-act="map-point" data-name="${esc(p.name)}"><title>${esc(p.name)} (${p.n})</title></circle>`;
  }).join('');
  // Most cited communes first (the chosen one above all); a label that would overlap another is left out
  const placed = [];
  const labels = [...shownPoints].sort((a, b) => (b.name === selected) - (a.name === selected) || b.n - a.n).map((p) => {
    const [x, y] = at.get(p.name);
    const w = 6 + p.name.length * 5.2;
    const right = x < W * 0.7;
    const x0 = right ? x + 9 : x - 9 - w;
    if (placed.some(([px, py, pw]) => x0 < px + pw && px < x0 + w && Math.abs(py - y) < 12)) return '';
    placed.push([x0, y, w]);
    return `<text class="pl-t" x="${(x + (right ? 9 : -9)).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(p.name)}</text>`;
  }).join('');
  const markers = ['s0', 's1', 's2', 'su'].map((s) => `<marker id="mvEnd-${s}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L8,4L0,8Z" class="mv-end ${s}"/></marker>`).join('');
  return `<svg class="map${selected ? ' picking' : ''}${darkTheme() ? ' dark' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('map.label')}">`
    + `<defs>${markers}</defs><polygon class="fr" points="${outline}"/>${tilesSVG(v)}${paths}${dots}${labels}</svg>`;
}

/** Label of a series: its period ("1850–1899"), or "date unknown". */
const seriesLabel = (periods, s) => (s < 0 ? t('map.undated') : t('map.period', periods[s].from, periods[s].to));

/**
 * Legend of the colours, when there are two series or more (periods, date unknown): a key, the
 * period and the migrations shown in it. Nothing for a single series: the note names it.
 */
function legendHTML() {
  const { all, periods, moves } = moveSet();
  const series = periods.map((_, s) => s);
  if (all.some((m) => !m.year)) series.push(-1);
  if (series.length < 2) return '';
  return `<ul class="mv-legend" aria-label="${t('map.legendTitle')}">` + series.map((s) => `<li><span class="mv-key ${seriesClass(s)}" aria-hidden="true"></span>`
    + `${esc(seriesLabel(periods, s))} <span class="n">${moves.filter((m) => m.s === s).length}</span></li>`).join('') + '</ul>';
}

/** Choice of the migrations shown: birth → death, or parents' birth → birth. */
function kindHTML() {
  const k = moveKind();
  return `<div class="map-kind" role="group" aria-label="${t('map.kind')}">`
    + ['life', 'origin'].map((x) => `<button class="btn small" type="button" data-act="map-kind" data-kind="${x}" aria-pressed="${k === x}">${t('map.kind.' + x)}</button>`).join('')
    + '</div>';
}

/**
 * The migrations of the timeline's range as a list, the map's table: period key, person (a link to
 * their record), years, from → to. Oldest births first, unknown dates last.
 */
function movesHTML() {
  const { periods, moves } = moveSet();
  const sorted = moves.filter((m) => P(m.id)).sort((a, b) => (a.year || 1e9) - (b.year || 1e9) || a.from.localeCompare(b.from));
  const head = `<h3>${t('map.movesList')} <span class="n">${sorted.length}</span></h3>`;
  if (!sorted.length) return head + `<p class="hint an-hint">${t('map.noMoves')}</p>`;
  const rows = sorted.slice(0, LIST_MAX).map((m) => `<li><span class="mv-key ${seriesClass(m.s)}" title="${esc(seriesLabel(periods, m.s))}"></span>`
    + `<span class="mv-who"><button class="link" type="button" data-act="person-open" data-id="${esc(m.id)}">${esc(fullName(P(m.id)))}</button> <small>${esc(lifeYears(P(m.id)))}</small></span>`
    + `<span class="mv-way">${esc(m.from)} → ${esc(m.to)}</span></li>`).join('');
  const more = sorted.length > LIST_MAX ? `<p class="hint an-hint">${t('map.more', sorted.length - LIST_MAX)}</p>` : '';
  return `${head}<ul class="mv-list">${rows}</ul>${more}`;
}

/** Departments (or countries) of the located communes, most cited first: [{ key, label, n, points }]. */
function regions(points) {
  const groups = new Map();
  for (const p of points) {
    const pl = parsePlace(p.name);
    const code = pl.country ? '' : departmentCode(pl.dept);
    const key = pl.country || code;
    if (!key) continue;
    const label = pl.country || departmentName(code);
    const g = groups.get(key) || groups.set(key, { key, label, n: 0, points: [] }).get(key);
    g.n += p.n;
    g.points.push(p);
  }
  return [...groups.values()].sort((a, b) => b.n - a.n);
}

/** People of the chosen commune, with a link to their record. */
function placeHTML(points) {
  const p = points.find((x) => x.name === selected);
  if (!p) return '';
  const ids = [...p.ids].filter((id) => P(id)).sort((a, b) => fullName(P(a)).localeCompare(fullName(P(b))));
  return `<section class="rel map-place"><h3>${esc(p.name)} <span class="n">${esc(t('map.mentions', p.n))}</span></h3><ul class="map-people">`
    + ids.map((id) => `<li><button class="link" type="button" data-act="person-open" data-id="${esc(id)}">${esc(fullName(P(id)))}</button> <small>${esc(lifeYears(P(id)))}</small></li>`).join('')
    + '</ul></section>';
}

let refresher = null; // redraws whichever view shows the map
let relocating = false;

/** How the map is redrawn while places are located without a click (set by ui/analysis.js). */
export const setMapRefresh = (fn) => {
  refresher = fn;
};

/**
 * The map view, `size` units wide and high: the Analysis panel's by default, the screen's full
 * size in place of the tree (one unit for one pixel, labels keep their size). With `size.side`,
 * the notes, the chosen commune and the migrations are in a column beside the map, not under it.
 */
export function mapView(size = { w: 340, h: 360 }) {
  // Another size (panel, full size, window resized): everything framed again, nothing cut off
  if (Math.round(size.w) !== W || Math.round(size.h) !== H) view = null;
  W = Math.round(size.w);
  H = Math.round(size.h);
  const uses = cityUses();
  const again = !busy && !relocating && refresher ? placesToRelocate(uses.map((u) => u.name)) : [];
  if (again.length) {
    relocating = true;
    setTimeout(() => locateMissing(refresher, again));
  }
  if (!uses.length) return `<p class="nofocus">${t('map.empty')}</p>`;
  const known = knownPlaces();
  const points = located();
  const missing = placesToLocate(uses.map((u) => u.name));
  const notFound = uses.filter((u) => known.get(u.name) === null);
  const life = personMoves('life').length;
  const origin = personMoves('origin').length;
  const legend = t(moveKind() === 'life' ? 'map.legend.life' : 'map.legend.origin');

  let html = '';
  let main = '';
  if (points.length) {
    const chips = regions(points).slice(0, 8)
      .map((g) => `<button class="btn small" type="button" data-act="map-region" data-key="${esc(g.key)}">${esc(g.label)} · ${g.n}</button>`).join('');
    main = `<div class="row-btns map-tools"><button class="btn small" type="button" data-act="map-zoom" data-d="1" aria-label="${t('ctl.zoomIn')}">+</button>`
      + `<button class="btn small" type="button" data-act="map-zoom" data-d="-1" aria-label="${t('ctl.zoomOut')}">−</button>`
      + `<button class="btn small" type="button" data-act="map-region">${t('map.fit')}</button>${chips}</div>`
      + (life && origin ? kindHTML() : '') // a choice only between two kinds that both have migrations
      + `<div class="map-box" id="mapBox">${mapBox()}</div><div class="map-time" id="mapTime">${timelineHTML()}</div>`
      + `<div id="mapLegend">${legendHTML()}</div>`;
    html += noteLine('mapInfo', '', t('map.help'), legend)
      + `<p class="hint an-hint map-credit">${t('map.credit')}</p><div id="mapPlace">${placeHTML(points)}</div>`;
  } else {
    main = `<p class="nofocus">${t('map.none')}</p>`;
    html += noteLine('mapInfo', '', legend);
  }
  if (busy) html += `<p class="hint an-hint">${t('map.progress', busy.done, busy.total)}</p>`;
  else if (missing.length) {
    // What is sent, and where, behind the ⓘ beside the button that sends it
    html += `<div class="row-btns reg-tools"><button class="btn small" type="button" data-act="map-locate">${t('map.locate', missing.length)}</button>`
      + `${infoTip('mapPrivacy', `<span class="ip">${t('map.privacy')}</span>`)}</div>`;
  }
  if (notFound.length) html += `<p class="hint an-hint">${t('map.notFound', esc(notFound.map((x) => x.name).join(', ')))}</p>`;
  if (life || origin) html += `<section class="rel mv-moves" id="mapMoves">${movesHTML()}</section>`;
  return size.side ? `<div class="map-split"><div class="map-main">${main}</div><aside class="map-side">${html}</aside></div>` : main + html;
}

/** The map as framed. */
function mapBox() {
  const { points, lines, frame } = shown();
  return mapSVG(points, lines, view || fit(frame));
}

/** Replaces the content of element `#id`, when it is on screen. */
function fill(id, html) {
  const el = $('#' + id);
  if (el) el.innerHTML = html;
}

/** Redraws the map, its timeline, legend, list and the chosen commune, without the rest of the view (drag, wheel, timeline). */
function redraw() {
  const box = $('#mapBox');
  const points = located();
  if (!box || !points.length) return;
  box.innerHTML = mapBox();
  fill('mapPlace', placeHTML(points));
  fill('mapLegend', legendHTML());
  fill('mapMoves', movesHTML());
  for (const b of document.querySelectorAll('[data-act="map-kind"]')) b.setAttribute('aria-pressed', String(b.dataset.kind === moveKind()));
  const time = $('#mapTime');
  if (!time) return;
  // The slider being dragged stays in place: its label, the other slider and the "All" button follow
  const active = document.activeElement && document.activeElement.id;
  if (active === 'map-year' || active === 'map-from') {
    const s = span();
    $('#mapYear').textContent = rangeText();
    $('#mapAll').hidden = year === null && since === null;
    if (active === 'map-from') $('#map-year').value = String(year === null ? s.to : year);
    else $('#map-from').value = String(since === null ? s.from : since);
  } else time.innerHTML = timelineHTML();
}

/** Zooms one step (`d` = 1 in, -1 out) around map point (x, y), the centre by default. */
export function mapZoom(d, x = W / 2, y = H / 2) {
  const points = located();
  if (!points.length) return;
  const v = view || fit(points);
  const [lon, lat] = projector(v).lonLat(x, y);
  // The target point stays under the mouse
  view = placeAt(Math.min(K_MAX, Math.max(5, v.k * ZOOM ** d)), lon, lat, x, y);
  redraw();
}

/** Frames a department or a country (`key`), or all communes (empty `key`). */
export function mapFit(key) {
  const g = key && regions(located()).find((x) => x.key === key);
  view = g ? fit(g.points) : null;
  redraw();
}

/** Click on a commune: its people; a second click leaves it. */
export function mapPick(name) {
  if (drag && drag.moved) return; // end of a drag, not a click
  selected = selected === name ? '' : name;
  redraw();
}

/** Map point (SVG coordinates) under the mouse. */
function mapPoint(ev) {
  const r = $('#mapBox svg').getBoundingClientRect();
  return [((ev.clientX - r.left) * W) / r.width, ((ev.clientY - r.top) * H) / r.height];
}

/** Wheel on the map: zoom around the mouse. */
export function mapWheel(ev) {
  if (!ev.target.closest || !ev.target.closest('#mapBox')) return;
  ev.preventDefault();
  mapZoom(ev.deltaY < 0 ? 1 : -1, ...mapPoint(ev));
}

/** Dragging the map: press, move, release. */
export function mapDrag(ev) {
  if (ev.type === 'pointerdown') {
    if (!ev.target.closest || !ev.target.closest('#mapBox') || ev.button !== 0) return;
    const points = located();
    if (!points.length) return;
    const v = view || fit(points);
    drag = { x: ev.clientX, y: ev.clientY, lon: v.lon, lat: v.lat, k: v.k, moved: false };
    return;
  }
  if (!drag) return;
  if (ev.type === 'pointermove') {
    const r = $('#mapBox svg').getBoundingClientRect();
    const dx = ((ev.clientX - drag.x) * W) / r.width;
    const dy = ((ev.clientY - drag.y) * H) / r.height;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    view = placeAt(drag.k, drag.lon, drag.lat, W / 2 + dx, H / 2 + dy);
    redraw();
    return;
  }
  // Released: the next click still sees the drag (mapPick ignores it), then it is forgotten
  const done = drag;
  setTimeout(() => {
    if (drag === done) drag = null;
  }, 0);
}

/** Locates the places still unknown, then redraws the map. */
export async function locateMissing(refresh, only = null) {
  if (busy) return;
  const names = only || placesToLocate(cityUses().map((u) => u.name));
  busy = { done: 0, total: names.length };
  refresh();
  try {
    await locatePlaces(names, (done, total) => {
      busy = { done, total };
      if (S.tab === 'analysis' && S.analysis === 'map') refresh();
    });
  } catch (e) {
    toast(t(isOffline() ? 'net.offline' : 'map.failed'), true);
  }
  busy = null;
  refresh();
}
