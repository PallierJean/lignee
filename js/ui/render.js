/** Overall rendering: header, tree and side panel. */
import { S, isLoading } from '../state.js';
import { $, setHTML } from '../utils/dom.js';
import { t } from '../i18n.js';
import { P, reindex, defaultFocus, allMedia } from '../model/people.js';
import { renderTree, scrollToFocus } from '../tree/render.js';
import { renderHeader, renderControls } from './header.js';
import { recordHTML } from './record.js';
import { formHTML } from './form.js';
import { renderRegister } from './register.js';
import { renderAnalysis, onStageRefresh, galleryHTML, sourceLibrary, stageSourcesHTML } from './analysis.js';
import { mapView } from './places.js';
import { refreshFind } from './search.js';
import { renderTrees } from './trees.js';
import { renderPersonDlg } from './person-dlg.js';
import { renderMedia } from './media.js';
import { renderReading } from './reading.js';

/**
 * "Record" tab: the form being edited, or the record of the focus person.
 * The form is not rebuilt (so as not to lose input) unless `force`.
 */
export function renderRecord(force) {
  const pane = $('#paneRecord');

  if (S.edit) {
    if (!force && pane.dataset.token === S.edit.token) return;
    pane.innerHTML = formHTML();
    pane.dataset.token = S.edit.token;
    return;
  }
  pane.dataset.token = '';

  if (isLoading()) {
    pane.innerHTML = `<p class="nofocus">${t('loading')}</p>`;
    return;
  }
  if (!P(S.focus)) {
    pane.innerHTML = S.people.size
      ? `<p class="nofocus">${t('record.pick')}</p>`
      : `<p class="nofocus">${t('record.intro')}</p>`;
    return;
  }
  pane.innerHTML = recordHTML(S.focus);
}

export function renderSide(force) {
  for (const [tab, id] of [['record', 'Record'], ['register', 'Register'], ['analysis', 'Analysis']]) {
    $('#pane' + id).hidden = S.tab !== tab;
  }
  // The panel's title: the navigation says where we are, the title what the panel shows
  $('#sideTitle').textContent = t('tab.' + S.tab);
  $('#regCount').textContent = S.tab === 'register' && S.people.size ? String(S.people.size) : '';
  renderRegister();
  renderAnalysis();
  renderRecord(force);
}

/** The whole gallery, or every source, over the tree (toolbar buttons): the tree stays drawn underneath, where it was. */
const SIDE = 320; // the column beside the full-size map (css: .map-side)

export function renderStageGallery() {
  const el = $('#stageGallery');
  const show = !!S.stage && !isLoading();
  el.hidden = !show;
  $('#canvas').hidden = show;
  if (!show) {
    el.innerHTML = '';
    return;
  }
  const back = `<button class="btn small" type="button" data-act="stage-${S.stage}">${t('sg.back')}</button></div>`;
  if (S.stage === 'map') {
    // As high as the window below the tools and above the timeline; on a wide screen, the
    // notes and migrations in a column on the right (SIDE pixels and the gap)
    const width = el.clientWidth || 800;
    const top = el.getBoundingClientRect ? el.getBoundingClientRect().top : 0;
    const side = width >= 900;
    const w = Math.max(300, width - 40 - (side ? SIDE + 24 : 0));
    const h = Math.max(300, (window.innerHeight || 800) - top - 190);
    setHTML(el, `<div class="sg-head"><h2>${t('ctl.map')}</h2>${back}<div class="stage-map">${mapView({ w, h, side })}</div>`);
    return;
  }
  const sources = S.stage === 'sources';
  const n = sources ? sourceLibrary().length : allMedia().filter(({ m }) => m && m.photo).length;
  setHTML(el, `<div class="sg-head"><h2>${t(sources ? 'ctl.sources' : 'ctl.gallery')} <span class="n">${n}</span></h2>${back}`
    + (sources ? stageSourcesHTML() : galleryHTML('stage')));
}

onStageRefresh(() => renderStageGallery());

export function renderAll(force) {
  renderHeader();
  renderControls();
  renderTree();
  renderStageGallery();
  renderSide(force);
  refreshFind();
  if (!S.treeEdit) renderTrees(); // not while typing in the "My trees" dialog
  renderPersonDlg();
  renderMedia();
  renderReading();
  if (S.scrollPending) requestAnimationFrame(scrollToFocus);
}

/** Call after any data change: recomputes the indexes, then redraws. */
export function afterData() {
  reindex();
  if (!isLoading()) {
    if (!S.focus || !S.people.has(S.focus)) {
      S.focus = defaultFocus();
      S.scrollPending = true;
    }
    if (S.edit && S.edit.id && !S.people.has(S.edit.id)) S.edit = null;
  }
  renderAll();
}
