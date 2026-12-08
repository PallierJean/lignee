/**
 * The Gallery view (Analysis, theme Images): a mosaic of the tree's photos and of the pictures
 * of its acts, by period or by person, with a filter: everything, family photos, acts.
 * A photo opens in the viewer (ui/media.js), an act in its reading: text read and modern text.
 */
import { S } from '../state.js';
import { esc } from '../utils/dom.js';
import { t } from '../i18n.js';
import { P, fullName, lifeYears, photoOf, avatarOf, photoSrc, mediaLabel } from '../model/people.js';
import { galleryItems, byEra, byPerson, ERA } from '../model/gallery.js';
import { addMediaTile, mediaGroups } from './record.js';
import { facesButton } from './faces.js';

// The view's choices: what is shown ('' all, 'photo', 'act') and how it is grouped ('era', 'person')
let galKind = '';
let galBy = 'era';

/** Sets what the gallery shows and how it is grouped (an unknown value keeps the current one). */
export function setGallery({ kind, by } = {}) {
  if (['', 'photo', 'act'].includes(kind)) galKind = kind;
  if (['era', 'person'].includes(by)) galBy = by;
}

export const galleryState = () => ({ kind: galKind, by: galBy });

const ACT_KINDS = ['birth', 'baptism', 'marriage', 'death', 'burial'];

/** A thumbnail: a photo opens the viewer (going through the `group`), an act its reading. */
function tile(x, group) {
  if (x.type === 'photo') {
    const m = S.media.get(x.id);
    const label = mediaLabel(m);
    return `<button class="med" type="button" data-act="media-open" data-id="${esc(x.id)}" data-group="${esc(group)}" data-label="${esc(label)}">`
      + `<img src="${esc(photoSrc(m.photo))}" alt="${esc(label)}" loading="lazy">`
      + (x.people.length ? `<span class="med-n" title="${esc(t('med.taggedN', x.people.length))}">${x.people.length}</span>` : '')
      + (photoSrc(m.back) ? `<span class="med-rv" title="${t('med.hasBack')}">${t('med.rv')}</span>` : '')
      + (x.year ? `<span class="med-y${x.estimated ? ' est' : ''}" title="${esc(x.estimated ? t('gal.estimated', x.year) : String(x.year))}">${x.estimated ? '≥ ' : ''}${x.year}</span>` : '')
      + '</button>';
  }
  const kind = t('gal.k.' + (ACT_KINDS.includes(x.kind) ? x.kind : 'other'));
  const label = x.title || kind;
  return `<button class="med med-act" type="button" data-act="read-open" data-source="${esc(x.id)}" data-back="0" data-label="${esc(label)}">`
    + `<img src="${esc(photoSrc(x.img))}" alt="${esc(label)}" loading="lazy">`
    + `<span class="med-kind ${esc(x.kind || 'other')}">${esc(kind)}${x.year ? ' ' + x.year : ''}</span></button>`;
}

/** Heading of a group: the period, or the person (opening their record). */
function heading(g) {
  const n = `<span class="n">${g.items.length}</span>`;
  if (galBy === 'era') return `<h3 class="gal-h">${g.era == null ? t('gal.undated') : `${g.era} – ${g.era + ERA - 1}`} ${n}</h3>`;
  const p = P(g.id);
  if (!p) return `<h3 class="gal-h">${t('gal.nobody')} ${n}</h3>`;
  return `<h3 class="gal-h"><button class="gal-who" type="button" data-act="person-open" data-id="${esc(g.id)}">`
    + `<img src="${esc(photoOf(p) || avatarOf(p.sex))}" alt="">`
    + `<span><b>${esc(fullName(p))}</b>${lifeYears(p) ? `<small>${esc(lifeYears(p))}</small>` : ''}</span></button> ${n}</h3>`;
}

/** The filter and grouping buttons, each choice with its count. */
function controls(counts) {
  const btn = (act, key, on, label, n) => `<button type="button" class="btn small toggle" data-act="${act}" data-key="${key}" aria-pressed="${on}">`
    + `${esc(label)}${n == null ? '' : ` <span class="n">${n}</span>`}</button>`;
  return `<div class="filter-panel gal-filters"><div class="flt-row" role="group" aria-label="${esc(t('gal.show'))}"><span class="flt-l">${t('gal.show')}</span>`
    + btn('gal-kind', '', galKind === '', t('gal.all'), counts.all)
    + btn('gal-kind', 'photo', galKind === 'photo', t('gal.photos'), counts.photo)
    + btn('gal-kind', 'act', galKind === 'act', t('gal.acts'), counts.act) + '</div>'
    + `<div class="flt-row" role="group" aria-label="${esc(t('gal.group'))}"><span class="flt-l">${t('gal.group')}</span>`
    + btn('gal-by', 'era', galBy === 'era', t('gal.byEra'))
    + btn('gal-by', 'person', galBy === 'person', t('gal.byPerson')) + '</div></div>';
}

/** Every image of the tree as a mosaic; the viewer goes through the photos in this order as `group`. */
export function galleryHTML(group = 'all') {
  const every = galleryItems();
  const counts = { all: every.length, photo: every.filter((x) => x.type === 'photo').length, act: every.filter((x) => x.type === 'act').length };
  const items = galKind ? every.filter((x) => x.type === galKind) : every;
  // First cell: add photos to the tree's gallery, identifying no one yet (not among the acts)
  const lead = galKind === 'act' ? '' : addMediaTile();
  if (!every.length) return lead ? `<div class="meds">${lead}</div><p class="nofocus">${t('med.empty')}</p>` : `<p class="nofocus">${t('med.empty')}</p>`;
  const groups = galBy === 'person' ? byPerson(items, t('locale')) : byEra(items);
  // The viewer's arrows follow the photos as shown, each once
  const order = [];
  for (const g of groups) for (const x of g.items) if (x.type === 'photo' && !order.includes(x.id)) order.push(x.id);
  mediaGroups.set(group, order);
  const sections = groups.map((g, i) => `<section class="gal-sec">${heading(g)}<div class="meds">${i === 0 ? lead : ''}${g.items.map((x) => tile(x, group)).join('')}</div></section>`).join('');
  return controls(counts) + (galKind === 'act' ? '' : facesButton())
    + (groups.length ? `<div class="gal-${galBy}">${sections}</div>` : (lead ? `<div class="meds">${lead}</div>` : '') + `<p class="nofocus">${t('gal.none')}</p>`);
}
