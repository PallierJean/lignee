/** Display actions: focus person, tabs, generations, zoom, panel, theme, language, undo / redo. */
import { AN_SPACES, groupOf, firstView } from '../model/analysis-groups.js';
import { ZOOMS, narrow } from '../config.js';
import { S, savePrefs, space } from '../state.js';
import { $ } from '../utils/dom.js';
import { undoAction, redoAction } from '../services/storage.js';
import { renderTree, scrollToFocus, treeMargins } from '../tree/render.js';
import { renderAll, renderSide, afterData, renderStageGallery } from '../ui/render.js';
import { renderControls } from '../ui/header.js';
import { captureDraft } from '../ui/form.js';
import { toast, reportError } from '../ui/toast.js';
import { t, getLang, setLang } from '../i18n.js';
import { updatePrintInfo } from '../ui/print.js';
import { applyTheme } from '../ui/theme.js';
import { askLeave } from '../ui/leave-dlg.js';

/** On a phone, opens the side panel over the tree; the Back button closes it. */
export function showSide() {
  if (!narrow() || S.sheet) return;
  S.sheet = true;
  history.pushState({ sheet: true }, '');
  renderControls();
}

/** Makes the side panel visible: unfolded on a computer, opened over the tree on a phone. */
export function revealPanel() {
  if (narrow()) return showSide();
  if (S.panel) return;
  S.panel = true;
  savePrefs();
  renderControls();
  renderTree();
  requestAnimationFrame(recenter);
}

/** Closes the side panel opened over the tree on a phone. `fromHistory`: the Back button already went back. */
export function closeSheet(fromHistory) {
  if (!S.sheet) return;
  S.sheet = false;
  if (!fromHistory && history.state && history.state.sheet) history.back();
  renderControls();
}

/* ---------- Navigation and display ---------- */

export function setFocus(id, fromList) {
  if (!S.people.has(id)) return;
  if (S.edit) {
    if (S.edit.id === id) setTab('record');
    else askLeave(id, () => setFocus(id, fromList));
    return;
  }
  const same = id === S.focus;
  S.focus = id;
  S.confirmDel = false;
  if (!same) S.taskEdit = null;
  S.tab = 'record';
  savePrefs();
  if (!same) S.scrollPending = true;
  renderAll();
  if (fromList) showSide();
}

export function setTab(tab) {
  if (tab === 'record') {
    setSpace(S.stage || 'tree');
    if (narrow()) showSide();
    else if (!S.panel) togglePanel();
    return undefined;
  }
  return setSpace(tab === 'analysis' && S.analysis === 'acts' ? 'acts' : tab);
}

/** Views of the Analysis tab other than the certificates, the last one seen: the "Analysis" space reopens it. */
let lastAnalysis = 'kin';
const lastOf = {}; // the last view seen in each theme of the analysis

/**
 * Goes to a space of the navigation ('tree', 'register', 'acts', 'analysis', a theme of the
 * analysis 'check' / 'docs' / 'time' / 'images', 'sources', 'gallery', 'map'). On a computer, the register and the analysis open in a wide panel beside the tree; on a
 * phone, in place of the tree, and the Back button comes back to the tree. `fromHistory`: the Back
 * button already went back.
 */
export function setSpace(name, fromHistory) {
  const before = space();
  if (S.tab === 'analysis' && S.analysis !== 'acts') {
    lastAnalysis = S.analysis;
    lastOf[groupOf(S.analysis)] = S.analysis;
  }
  if (name === 'register') S.tab = 'register';
  else if (AN_SPACES.includes(name)) {
    // A theme of the analysis: the view last seen in it, or its first
    S.tab = 'analysis';
    S.analysis = lastOf[name] || firstView(name);
  } else if (name === 'acts') {
    S.tab = 'analysis';
    S.analysis = 'acts';
  } else if (name === 'analysis') {
    S.tab = 'analysis';
    if (S.analysis === 'acts') S.analysis = lastAnalysis;
  } else {
    S.tab = 'record';
    S.stage = name === 'tree' ? '' : name;
  }
  // The register and the analysis hide the tree and what replaces it: the full-size map, sources
  // or gallery close, or the Analysis map would think it is shown there
  if (S.tab !== 'record') S.stage = '';
  if (narrow()) {
    if (S.sheet && S.tab !== 'record') closeSheet();
    // Back from a space comes back to the tree, as in a phone app
    const away = space() !== 'tree';
    const marked = history.state && history.state.space;
    if (away && !marked && !fromHistory) history.pushState({ space: true }, '');
    else if (!away && marked && !fromHistory) history.back();
  } else if (S.tab !== 'record' && !S.panel) {
    S.panel = true;
    savePrefs();
  }
  renderControls();
  renderTree(); // its margins follow the width left by the panel
  renderStageGallery();
  renderSide();
  if (S.tab === 'register' && !narrow()) {
    const search = $('#q');
    if (search) search.focus({ preventScroll: true });
  }
  if (before !== space() && S.tab === 'record' && !S.stage) requestAnimationFrame(recenter);
}

/**
 * Navigation (button, key, command): like setSpace, and the tree or what replaces it (map,
 * sources, gallery) is shown again even if the record was wide, since a wide panel hides it.
 */
export function goSpace(name) {
  if (S.recordWide && ['tree', 'sources', 'gallery', 'map'].includes(name)) {
    S.recordWide = false;
    savePrefs();
  }
  setSpace(name);
}

/** Computer: the record in the whole width, in columns, in place of the tree; or back beside it. */
export function toggleRecordWide() {
  S.recordWide = !S.recordWide;
  savePrefs();
  renderControls();
  renderTree();
  requestAnimationFrame(recenter);
}

/** Width of the side panel dragged with its grip (px, null for the default): the panel being shown, wide or not. `done`: the drag is over. */
export function setPanelWidth(px, done) {
  const main = $('#main');
  const room = main.clientWidth || 1200;
  // null: back to the default width (css/layout.css)
  const w = px === null ? 0 : Math.round(Math.max(300, Math.min(px, room - 360)));
  if (S.tab !== 'record' || S.recordWide) S.wideW = w;
  else S.sideW = w;
  renderControls();
  if (done) {
    savePrefs();
    renderTree();
    if (S.stage === 'map') renderStageGallery();
  }
}

/** Number of generations shown: kind = 'up' (ancestors) or 'down' (descendants). */
export function setGenerations(kind, n) {
  S[kind] = n;
  savePrefs();
  S.scrollPending = true;
  renderControls();
  renderTree();
  requestAnimationFrame(scrollToFocus);
}

/** Zoom in (+1) or out (-1), keeping the centre of the view. */
export function zoomBy(step) {
  const canvas = $('#canvas');
  // Tree point at the centre of the view, kept there after zooming
  let m = treeMargins();
  const cx = (canvas.scrollLeft + canvas.clientWidth / 2 - m.x) / S.zoom;
  const cy = (canvas.scrollTop + canvas.clientHeight / 2 - m.y) / S.zoom;
  const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(S.zoom) + step));
  S.zoom = ZOOMS[i];
  savePrefs();
  renderControls();
  renderTree();
  m = treeMargins();
  canvas.scrollLeft = m.x + cx * S.zoom - canvas.clientWidth / 2;
  canvas.scrollTop = m.y + cy * S.zoom - canvas.clientHeight / 2;
}

/** Switches between the view centred on a person and the whole tree, flat. */
export function toggleFull() {
  S.full = S.fan ? true : !S.full;
  S.fan = false;
  savePrefs();
  S.scrollPending = true;
  renderControls();
  renderTree();
  requestAnimationFrame(scrollToFocus);
}

/** Switches between the tree and the fan chart. */
/** Shows `what` ('gallery', 'sources' or 'map') in place of the tree, or the tree again. */
export function toggleStage(what) {
  setSpace(S.stage === what ? 'tree' : what);
}

/** Shows the whole gallery in place of the tree, or the tree again. */
export const toggleStageGallery = () => toggleStage('gallery');

/** Shows every source in place of the tree, or the tree again. */
export const toggleStageSources = () => toggleStage('sources');

/** Shows the map of places in place of the tree, or the tree again. */
export const toggleStageMap = () => toggleStage('map');

export function toggleFan() {
  S.fan = !S.fan;
  savePrefs();
  S.scrollPending = true;
  renderControls();
  renderTree();
  requestAnimationFrame(scrollToFocus);
}

/** Shows or removes the direct-line halo. */
export function toggleLine() {
  S.line = !S.line;
  savePrefs();
  renderControls();
  renderTree();
}

/** Shows the tree as round photos, the name on hover, or as full cards. */
export function togglePhotos() {
  S.photos = !S.photos;
  S.scrollPending = true;
  savePrefs();
  renderControls();
  renderTree();
}

/** Turns tree filter `kind` on ('living', 'certificate'), or off if it is already on: the other cards fade. */
export function toggleFilter(kind) {
  S.filter = S.filter === kind ? '' : kind;
  savePrefs();
  renderControls();
  renderTree();
}

/** Shows or hides the record/register panel: the tree takes the full width. */
export function togglePanel() {
  if (narrow()) {
    if (S.sheet) closeSheet();
    else showSide();
    return;
  }
  if (S.panel && S.tab !== 'record') return setSpace(S.stage || 'tree');
  S.panel = !S.panel;
  savePrefs();
  renderControls();
  renderTree(); // its margins follow the canvas width
  requestAnimationFrame(recenter);
}

export function recenter() {
  S.scrollPending = true;
  scrollToFocus();
}

/** Changes the colour theme; redraws what reads colours at display time (map…). */
export function setTheme(theme) {
  S.theme = theme;
  savePrefs();
  applyTheme();
  renderAll(true);
}

/** Changes the interface text size; the panels re-layout. */
export function setTextSize(size) {
  S.textSize = size;
  savePrefs();
  applyTheme();
  renderAll(true);
}

/** Switches the interface between French and English, without losing the input in progress. */
export function toggleLang() {
  captureDraft();
  setLang(getLang() === 'fr' ? 'en' : 'fr');
  renderAll(true);
  if (!$('#printDlg').hidden) updatePrintInfo();
}

/* ---------- Undo / redo ---------- */

async function runHistory(run, doneKey) {
  if (S.busy) return;
  if (S.edit) {
    toast(t('finishFirst'));
    return;
  }
  S.busy = true;
  let action = null;
  try {
    action = await run();
  } catch (e) {
    reportError(e);
  }
  S.busy = false;
  if (action) {
    const focus = doneKey === 'hist.undone' ? action.focus : action.after;
    if (focus && S.people.has(focus)) S.focus = focus;
    S.scrollPending = true;
    savePrefs();
    toast(t(doneKey, t(action.label)));
  }
  afterData();
}

export const undo = () => runHistory(undoAction, 'hist.undone');
export const redo = () => runHistory(redoAction, 'hist.redone');
