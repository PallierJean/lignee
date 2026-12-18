/**
 * Page event listeners.
 * Each clickable element carries a data-act attribute naming the action to run.
 */
import { S, space } from './state.js';
import { narrow } from './config.js';
import { SPACES } from './ui/header.js';
import { toggleListen, toggleRecordListen, stopListening, listening } from './ui/listen.js';
import { $ } from './utils/dom.js';
import { t } from './i18n.js';
import { avatarOf, birthSurname, longName, DATED_SITUATIONS, situationOfUnion } from './model/people.js';
import { situationOptions } from './ui/form.js';
import * as A from './actions.js';
import {
  openTransfer, closeTransfer, exportGedcom, exportBackup, exportCsv, exportFamilySite, renderSiteInfo, readImportFile, importGo,
  pickRepoBackup, connectRepo, connectOpenedRepo,
} from './ui/transfer.js';
import { renderRegister } from './ui/register.js';
import {
  startLocate, placeRowValue, togglePlaceDept, setPlaceDepts, startInsee, restartInsee, inseeSendCode, inseeSendAuth, inseeOtherEmail, copyActs, exportActsCsv, findActsHall, findAllActsHalls, setActsCc, setActsMe, actsMe, pickActs, setActsQuery, askedPatches, remindPatches, setLibraryFilter, setLibraryLetter, renderAnalysis, VIEWS, actTask, setTasksFilter,
} from './ui/analysis.js';
import { setGallery } from './ui/gallery.js';
import { departmentHint, departmentFromCity } from './ui/form.js';
import {
  openMedia, openArchive, archiveToGallery, askArchiveDelete, closeMedia, stepMedia, showMediaSide, placePin, cancelPin, addTag, removeTag, highlightTag, editCaption, saveCaption, openDraftMedia, askMediaDelete, askMediaArchive, archiveMedia, deleteMedia, cropMedia, addGalleryPhotos, onTagFind, pickFirstTag, setMediaBack, acceptGuesses, dismissGuess, pickFace } from './ui/media.js';
import { closeCropFree, resetCropFree, cropFreeDrag, cropFreeOpen } from './ui/crop-free.js';
import { openFaces, closeFaces, facesOpen, onFacesFind, pickFirstFace, dropFace, skipGroup, skipPortrait, nameGroup, choosePortrait } from './ui/faces.js';
import { openReading, closeReading, cropReading, readingSide, runReading, lightLine, editLine, readAll, stopBatch, readingOpen, fitLine, readingSource } from './ui/reading.js';
import { runFill, rejectProposal, setFillMatch, closeFill } from './ui/act-fill.js';
import { openPersonDlg, closePersonDlg } from './ui/person-dlg.js';
import { fanHover, fanMove, fanClick, fanRecenter, fanBack } from './ui/fan-hover.js';
import { mapZoom, mapFit, mapPick, mapWheel, mapDrag, mapPlay, setMapYear, setMapFrom, setMapKind } from './ui/places.js';
import { closeCrop, cropZoomInput, cropWheel, cropDrag, cropOpen } from './ui/crop.js';
import { pinch } from './ui/pinch.js';
import { openArchives } from './ui/record.js';
import { defineDialogs, dialogOpen, closeTopDialog, closeOnBackdrop } from './ui/dialogs.js';
import { onFindInput, onFindKey, closeFind, pickFind, showAllFind, setCommands, pickCommand } from './ui/search.js';
import { toggleVoice, startVoice, closeVoice, pickVoice, newVoice, saveVoice, cancelVoice, toggleVoiceReply, answerConsent, understand, voiceOpen } from './ui/voice.js';
import { isPersonPick, onPickInput, onPickKey, closePick } from './ui/person-pick.js';
import { confirmRepoSave, saveRepo, forgetRepo, chooseRepoSave, closeRepoDiff } from './ui/repo-link.js';
import { applyUpdate } from './ui/offline.js';
import { onPeekOver, hidePeek } from './ui/peek.js';
import { onPersonPeekOver, hidePersonPeek } from './ui/person-peek.js';
import { onScrollToTop, scrollListTop, hideToTop } from './ui/to-top.js';
import { openPrint, closePrint, updatePrintInfo, printTree, printFamilyBook } from './ui/print.js';
import {
  openTrees, closeTrees, switchTree, newTree, askTree, cancelTreeEdit, submitRename, confirmDeleteTree,
} from './ui/trees.js';

/** True if the user is typing in a field. */
const typing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

/** Form with no photo: shows the avatar of the chosen sex. */
function updateFormAvatar(sex) {
  const img = document.getElementById('f-avatar');
  if (img) img.src = avatarOf(sex);
}

/** Form: inflects the situation labels ("Marié", "Mariée") for the chosen sex. */
function updateSituationLabels(sex) {
  const select = document.getElementById('f-situ');
  if (!select) return;
  const situation = select.value;
  select.innerHTML = situationOptions({ situation, sex });
}

/** Form: index of the last union, the one that sets the situation (-1 if there is none). */
const lastUnionRow = () => (S.edit ? S.edit.unions.findLastIndex((u) => !u.removed) : -1);

/** Form: the cause only shows for a remarriage, the deceased spouse only for a widowhood. */
function updateUnionCause(i) {
  const remarried = document.getElementById('u-type-' + i).value === 'remarried';
  document.getElementById('u-cause-row-' + i).hidden = !remarried;
  document.getElementById('u-former-row-' + i).hidden = document.getElementById('u-cause-' + i).value !== 'widowed';
}

/** Form: the situation follows the last union. */
function situationFromUnion(i) {
  if (i !== lastUnionRow()) return;
  const select = document.getElementById('f-situ');
  const type = document.getElementById('u-type-' + i).value;
  let end = document.getElementById('u-end-' + i).value;
  // Union ended by the person's own death: they are not widowed
  if (end === 'death' && (document.getElementById('f-ddate').value.trim() || document.getElementById('f-deceased').checked)) end = '';
  const code = situationOfUnion(type, end);
  if (!code || (code === 'married' && select.value === 'remarried' && type !== 'remarried' && !end)) return;
  select.value = code;
  document.getElementById('f-situdate-row').hidden = !DATED_SITUATIONS.has(code);
  document.getElementById('f-situdate').value = DATED_SITUATIONS.has(code) ? document.getElementById('u-date-' + i).value : '';
}

/** Form: the last union follows the situation. */
function unionFromSituation(code) {
  const i = lastUnionRow();
  if (i < 0) return;
  const type = document.getElementById('u-type-' + i);
  const end = { widowed: 'death', divorced: 'divorce', separated: 'separation' }[code];
  if (end) document.getElementById('u-end-' + i).value = end;
  else if (code && code !== 'single') {
    document.getElementById('u-end-' + i).value = '';
    document.getElementById('u-enddate-' + i).value = '';
    if (!(type.value === 'religious' && ['married', 'remarried'].includes(code))) type.value = code;
    updateUnionCause(i);
  }
}

/**
 * Form: derives the birth surname from the father's (or the mother's).
 * It fills the surname when the parents change; for a woman, the maiden name only.
 */
function updateNames(parentsChanged) {
  const father = document.getElementById('f-father');
  if (!father) return;
  const auto = birthSurname(father.value, document.getElementById('f-mother').value);
  const fill = (input) => {
    // A surname typed by hand is not replaced
    const v = input.value.trim().toUpperCase();
    if (v && v !== (input.dataset.auto || '').toUpperCase()) return;
    input.value = auto;
    input.dataset.auto = auto;
  };
  const sur = document.getElementById('f-surname');
  const sex = document.querySelector('input[name="f-sex"]:checked');
  if (sex && sex.value === 'F') {
    // A woman: her father's name is her maiden name only; the surname in use is for a marriage
    const was = sur.value.trim().toUpperCase();
    fill(document.getElementById('f-maiden'));
    if (was && (was === (sur.dataset.auto || '').toUpperCase() || was === auto.toUpperCase())) sur.value = '';
  } else if (parentsChanged || !sur.value.trim()) fill(sur);
}

// Faces of the document enlarged: its front and back (data-pair), or the image alone
let zoomFaces = [];

/** Shows face `i` of the enlarged document; the Front / Back buttons follow. */
function showZoomFace(i) {
  const face = zoomFaces[i];
  if (!face) return;
  const big = document.getElementById('photoZoomImg');
  big.src = face.src;
  big.alt = face.alt;
  const sides = document.getElementById('photoZoomSides');
  sides.hidden = zoomFaces.length < 2;
  sides.innerHTML = zoomFaces.length < 2 ? '' : zoomFaces.map((_, k) => `<button type="button" data-face="${k}" aria-pressed="${k === i}">${t(k ? 'med.back' : 'med.front')}</button>`).join('');
}

/** Enlarges a photo in the middle of the screen; a document with a back can switch sides there. */
function openPhotoZoom(img) {
  const pair = img.dataset.pair;
  const scope = img.parentElement || document;
  zoomFaces = pair
    ? [...scope.querySelectorAll('img[data-pair]')].filter((x) => x.dataset.pair === pair).sort((a, b) => (+a.dataset.side || 0) - (+b.dataset.side || 0))
    : [img];
  document.getElementById('photoZoom').hidden = false;
  showZoomFace(Math.max(0, zoomFaces.indexOf(img)));
}

/** Front or back, with the arrow keys: the other side. */
function stepZoomFace(d) {
  if (zoomFaces.length < 2) return false;
  const at = zoomFaces.findIndex((x) => x.src === document.getElementById('photoZoomImg').src);
  showZoomFace((Math.max(0, at) + d + zoomFaces.length) % zoomFaces.length);
  return true;
}

function closePhotoZoom() {
  document.getElementById('photoZoom').hidden = true;
  zoomFaces = [];
}

/** Disables the button during a long action. */
/** Opens a prefilled e-mail in the user's mail program (a mailto: link). */
function openMail(url) {
  const link = document.createElement('a');
  link.href = url;
  link.click();
}

const once = (fn) => (el) => {
  el.disabled = true;
  return fn(el);
};

const CLICK_ACTIONS = {
  // Record photo
  'photo-zoom': (el) => openPhotoZoom(el),
  'archives-open': (el) => openArchives(el.dataset.place),

  // Record dialog
  // In the fan chart, the record waits a moment: a double-click recentres the fan (ui/fan-hover.js)
  'person-open': (el) => (el.closest('#fan') ? fanClick(el.dataset.id) : openPersonDlg(el.dataset.id)),
  'person-close': () => closePersonDlg(),

  // Fan chart: go back to the person left (going down: #fanKids list, see 'change')
  'fan-back': () => {
    const id = fanBack();
    if (id) A.setFocus(id);
  },
  'person-center': (el) => {
    closePersonDlg();
    A.setFocus(el.dataset.id);
  },
  'person-edit': (el) => {
    closePersonDlg();
    A.editPerson(el.dataset.id);
  },
  'leave-resume': () => A.leaveEdit(false),
  'leave-drop': () => A.leaveEdit(true),

  // Tree and navigation
  focus: (el) => A.setFocus(el.dataset.id, !!el.closest('#reglist')),
  'to-top': () => scrollListTop(),
  'lib-kind': (el) => setLibraryFilter(el.dataset.key),
  'gal-kind': (el) => { setGallery({ kind: el.dataset.key }); renderAnalysis(); },
  'gal-by': (el) => { setGallery({ by: el.dataset.key }); renderAnalysis(); },
  'gal-type': (el) => { setGallery({ type: el.dataset.key }); renderAnalysis(); },
  'lib-letter': (el) => setLibraryLetter(el.dataset.letter),
  'place-letter': (el) => {
    S.placeLetter = S.placeLetter === el.dataset.letter ? '' : el.dataset.letter;
    renderAnalysis();
  },
  'reg-letter': (el) => {
    S.regLetter = S.regLetter === el.dataset.letter ? '' : el.dataset.letter; // a second click shows them all again
    renderRegister();
  },
  tab: (el) => A.setTab(el.dataset.tab),
  space: (el) => A.goSpace(el.dataset.space),
  listen: (el) => toggleListen(el),
  'side-wide': () => A.toggleRecordWide(),
  peek: () => A.setTab('record'),
  'rec-jump': (el) => {
    const part = el.closest('.record').querySelector(`[data-rj="${el.dataset.to}"]`);
    if (part) part.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  up: (el) => A.setGenerations('up', +el.dataset.n),
  down: (el) => A.setGenerations('down', +el.dataset.n),
  zoom: (el) => A.zoomBy(+el.dataset.d),
  center: () => A.recenter(),
  full: () => A.toggleFull(),
  fan: () => A.toggleFan(),
  line: () => A.toggleLine(),
  photos: () => A.togglePhotos(),
  filter: (el) => A.toggleFilter(el.dataset.filter),
  panel: () => A.togglePanel(),
  lang: () => A.toggleLang(),
  undo: () => A.undo(),
  redo: () => A.redo(),

  // Analysis
  'analysis-view': (el) => A.setAnalysisView(el.dataset.view),
  // From the strip of a life on the record: its full timeline
  'time-open': () => {
    A.setSpace('analysis');
    A.setAnalysisView('time');
  },
  'cal-month': (el) => A.shiftMonth(+el.dataset.d),
  'kin-open': (el) => A.openKin(el.dataset.id),
  'kin-show': () => A.showKin(),
  'kin-swap': () => {
    const a = S.kinA;
    S.kinA = S.kinB;
    A.setKin('kinB', a);
  },
  'kin-hide': () => A.hideKin(),
  'dup-merge': once((el) => A.mergePeople(el.dataset.keep, el.dataset.drop)),
  'dup-ignore': (el) => A.ignoreDuplicate(el.dataset.key),
  'chk-ignore': (el) => A.ignoreCheck(el.dataset.key),
  'chk-occupation': once((el) => A.fixOccupation(el.dataset.id, el.dataset.value)),
  'check-done': once((el) => A.markChecked(el.dataset.id, +el.dataset.i)),
  'chk-restore': () => A.restoreChecks(),
  'time-scope': (el) => A.setTimeScope(el.dataset.family === 'true'),
  'map-locate': () => startLocate(),
  'crop-ok': () => closeCrop(true),
  'crop-cancel': () => closeCrop(false),
  'map-zoom': (el) => mapZoom(+el.dataset.d),
  'map-region': (el) => mapFit(el.dataset.key || ''),
  'map-point': (el) => mapPick(el.dataset.name),
  'map-play': () => mapPlay(),
  'map-all': () => setMapYear(null),
  'map-kind': (el) => setMapKind(el.dataset.kind),
  'place-dept': (el) => togglePlaceDept(el.dataset.key),
  'place-depts': (el) => setPlaceDepts(el.dataset.open === '1'),
  'place-rename': (el) => A.renamePlace(el.dataset.from, placeRowValue(+el.dataset.i)),
  'insee-check': () => startInsee(),
  'acts-copy': (el) => copyActs(el.dataset.i === undefined ? undefined : Number(el.dataset.i)),
  'acts-csv': () => exportActsCsv(),
  'acts-hall': (el) => findActsHall(Number(el.dataset.i)),
  'acts-me': (el) => setActsMe(el.dataset.id),
  'acts-pick': (el) => pickActs(el.dataset.type, el.dataset.status),
  'acts-asked': once((el) => A.setActRequests(askedPatches(Number(el.dataset.i)))),
  'acts-remind': once((el) => {
    const { patches, url } = remindPatches(Number(el.dataset.i));
    if (url) openMail(url);
    return A.setActRequests(patches);
  }),
  'acts-halls': () => findAllActsHalls(),
  'act-task': once((el) => {
    const task = actTask(Number(el.dataset.i), Number(el.dataset.r));
    return task ? A.addTask(task.person, task) : undefined;
  }),

  // Research to do on a record
  'task-toggle': once((el) => A.toggleTask(el.dataset.id, el.dataset.task)),
  'task-edit': (el) => A.editTask(el.dataset.id, el.dataset.task),
  'task-delete': once((el) => A.deleteTask(el.dataset.id, el.dataset.task)),
  'tasks-by': (el) => setTasksFilter({ by: el.dataset.key }),
  'tasks-kind': (el) => setTasksFilter({ kind: el.dataset.key }),
  'tasks-status': (el) => setTasksFilter({ status: el.dataset.key }),
  'insee-register': () => inseeSendCode(),
  'insee-auth': () => inseeSendAuth(),
  'insee-restart-login': () => inseeOtherEmail(),
  'insee-forget': () => restartInsee(),
  'insee-apply': once((el) => A.applyInsee(el.dataset.id, el.dataset.i === undefined ? undefined : +el.dataset.i)),
  'insee-ignore': (el) => A.ignoreInseeOf(el.dataset.id),
  'insee-confirm': (el) => A.confirmInseeOf(el.dataset.id),

  // Gallery
  'media-open': (el) => openMedia(el.dataset.id, el.dataset.group),
  'archive-open': (el) => openArchive(el.dataset.id, el.dataset.back === '1'),
  'archive-to-gallery': once((el) => archiveToGallery(el.dataset.id || undefined)),
  'archive-delete': (el) => askArchiveDelete(el.dataset.id),
  'media-step': (el) => stepMedia(Number(el.dataset.d)),
  'media-side': (el) => showMediaSide(el.dataset.back === '1'),
  'media-close': () => closeMedia(),
  'read-open': (el) => openReading(el.dataset.source, el.dataset.back === '1'),
  'read-close': () => closeReading(),
  'read-crop': once(() => cropReading()),
  'read-side': (el) => readingSide(el.dataset.back === '1'),
  'read-run': () => runReading(),
  'read-all': () => readAll(),
  'read-stop': () => stopBatch(),
  'fill-run': () => runFill(readingSource()),
  'fill-accept': (el) => A.acceptFill([el.dataset.key]),
  'fill-all': () => A.acceptFill(),
  'fill-reject': (el) => rejectProposal(el.dataset.key),
  'fill-close': () => closeFill(),
  'media-person': (el) => {
    closeMedia();
    openPersonDlg(el.dataset.id);
  },
  'media-pic': (el, ev) => placePin(el, ev),
  'tag-cancel': () => cancelPin(),
  'caption-edit': () => editCaption(true),
  'caption-cancel': () => editCaption(false),
  'caption-save': once(() => saveCaption()),
  'tag-remove': (el) => removeTag(+el.dataset.i),

  // Tree collection
  'trees-open': () => openTrees(),
  'trees-close': () => closeTrees(),
  'tree-open': (el) => switchTree(el.dataset.id),
  'tree-rename': (el) => askTree('rename', el.dataset.id),
  'tree-delete': (el) => askTree('delete', el.dataset.id),
  'tree-cancel': () => cancelTreeEdit(),
  'tree-delete-yes': once((el) => confirmDeleteTree(el.dataset.id)),

  // Printing
  'print-open': () => openPrint(),
  'print-close': () => closePrint(),
  'print-go': () => printTree(),
  'family-book': (el) => {
    closePersonDlg();
    printFamilyBook(el.dataset.id);
  },

  // Quick search
  'find-cmd': (el) => pickCommand(el.dataset.cmd),
  'find-pick': (el) => pickFind(el.dataset.id, (id) => A.setFocus(id, true)),
  'find-all': () => showAllFind(() => A.setTab('register')),

  // Voice commands
  voice: () => toggleVoice(),
  'voice-close': () => closeVoice(),
  'voice-retry': () => {
    closeVoice();
    startVoice();
  },
  'voice-pick': (el) => pickVoice(el.dataset.id),
  'voice-new': () => newVoice(),
  'voice-save': () => saveVoice(),
  'voice-cancel': () => cancelVoice(),
  'voice-reply-pref': (el) => toggleVoiceReply(el.checked),
  'voice-consent': (el) => answerConsent(el.dataset.what, el.dataset.yes === '1'),
  'voice-understand': () => understand($('#voiceText').value),
  'spouse-pick': (el) => A.addDraftUnion(el.dataset.id),
  'kin-pick': (el) => A.setKin(el.dataset.field, el.dataset.id),
  'tidy': () => A.tidyRecords(),

  // Adding and editing
  new: () => A.startNew(),
  add: (el) => A.startAdd(el.dataset.rel, el.dataset.of, el.dataset.with),
  edit: () => A.startEdit(S.focus),
  'cancel-edit': () => A.cancelEdit(),
  'u-remove': (el) => A.removeDraftUnion(+el.dataset.i),
  'photo-remove': () => A.removeDraftPhoto(),
  'ev-add': () => A.addDraftEvent(),
  'ev-remove': (el) => A.removeDraftEvent(+el.dataset.i),
  'src-add': () => A.addDraftSource(),
  'med-tag': (el) => openDraftMedia(+el.dataset.i),
  'media-delete': () => askMediaDelete(true),
  'tag-pick': once((el) => addTag(el.dataset.id)),
  'guess-yes': once((el) => acceptGuesses([el.dataset.id])),
  'guess-all': once(() => acceptGuesses()),
  'guess-no': (el) => dismissGuess(el.dataset.id),
  'face-pick': (el) => pickFace(+el.dataset.x, +el.dataset.y),
  'faces-open': () => openFaces(),
  'faces-close': () => closeFaces(),
  'fc-drop': (el) => dropFace(+el.dataset.g, +el.dataset.k),
  'fc-skip': (el) => skipGroup(+el.dataset.g),
  'fc-name': once((el) => nameGroup(+el.dataset.g, el.dataset.id)),
  'fc-portrait': once((el) => choosePortrait(el.dataset.id)),
  'fc-portrait-skip': (el) => skipPortrait(el.dataset.id),
  'media-crop': once(() => cropMedia()),
  'media-back-remove': once(() => setMediaBack(null)),
  'med-crop': (el) => A.cropDraftMedia(+el.dataset.i),
  'freecrop-ok': () => closeCropFree(true),
  'freecrop-cancel': () => closeCropFree(false),
  'freecrop-reset': () => resetCropFree(),
  'media-delete-no': () => askMediaDelete(false),
  'media-delete-yes': once(() => deleteMedia()),
  'media-archive': () => askMediaArchive(true),
  'media-archive-no': () => askMediaArchive(false),
  'media-archive-yes': once(() => archiveMedia()),
  'med-remove': (el) => A.removeDraftMedia(+el.dataset.i),
  'med-back-remove': (el) => A.removeDraftMediaBack(+el.dataset.i),
  'src-back-remove': (el) => A.removeDraftSourceBack(+el.dataset.i),
  'src-remove': (el) => A.removeDraftSource(+el.dataset.i),
  'src-photo-remove': (el) => A.removeDraftSourcePhoto(+el.dataset.i),

  // Deletion
  'delete-ask': (el) => A.confirmDelete(true, el.dataset.id || S.focus),
  'delete-no': () => A.confirmDelete(false),
  'delete-yes': once((el) => A.doDelete(el.dataset.id || S.focus)),
  // Form: the confirmation shows without redrawing the input in progress
  'form-delete-ask': (el) => {
    document.getElementById('f-delconfirm').hidden = false;
    el.hidden = true;
  },
  'form-delete-no': () => {
    document.getElementById('f-delconfirm').hidden = true;
    document.querySelector('.f-del').hidden = false;
  },

  // Example family
  'banner-close': (el) => A.closeBanner(el.dataset.kind),
  'sheet-close': () => A.closeSheet(),
  'ex-ask': () => A.confirmRemoveExamples(true),
  'ex-no': () => A.confirmRemoveExamples(false),
  'ex-yes': once(() => A.removeExamples()),

  // Import, export
  'import-open': () => openTransfer('import'),
  'export-open': () => openTransfer('export'),
  'transfer-close': () => closeTransfer(),
  'export-ged': () => exportGedcom(),
  'export-json': () => exportBackup(),
  'export-csv': () => exportCsv(),
  'export-site': (el) => exportFamilySite(el),
  'register-csv': () => {
    openTransfer('export');
    exportCsv();
  },
  'repo-connect': (el) => connectRepo(el),
  'repo-connect-open': once(connectOpenedRepo),
  'repo-link-open': () => {
    openTransfer('import');
    setTimeout(() => {
      const url = document.getElementById('repoUrl');
      url.focus();
      url.setSelectionRange?.(url.value.length, url.value.length); // typing goes after "https://github.com/"
    }, 40);
  },
  'repo-reconnect': () => {
    openTransfer('import');
    setTimeout(() => document.getElementById('repoToken').focus(), 40);
  },
  'repo-save': once(() => saveRepo(false)),
  'repo-save-no': () => confirmRepoSave(false),
  'repo-diff-merge': once(() => chooseRepoSave('merge')),
  'repo-diff-replace': once(() => chooseRepoSave('replace')),
  'repo-diff-close': () => closeRepoDiff(),
  'repo-keep-mine': once(() => saveRepo(true, 'mine')),
  'repo-keep-theirs': once(() => saveRepo(true, 'theirs')),
  'repo-forget': () => forgetRepo(),
  'app-reload': () => applyUpdate(),
  'import-repo-pick': once((el) => pickRepoBackup(+el.dataset.i)),
  'import-go': once(() => importGo(false)),
  'import-new': once(() => importGo(true)),
};

/** Dialogs from the topmost to the lowest (ui/dialogs.js): Escape closes the first open one. */
function popMenu(id) {
  const menu = document.getElementById(id);
  return {
    id,
    menu: true,
    isOpen: () => menu.open,
    close: () => {
      menu.open = false;
      menu.querySelector('summary').focus();
    },
  };
}

const DIALOGS = () => [
  { id: 'leaveDlg', close: () => A.leaveEdit(false) },
  { id: 'cropDlg', close: () => closeCrop(false), isOpen: cropOpen },
  { id: 'freeCropDlg', close: () => closeCropFree(false), isOpen: cropFreeOpen },
  popMenu('appearance'),
  popMenu('filtersPop'),
  { id: 'photoZoom', close: closePhotoZoom },
  { id: 'mediaDlg', close: closeMedia, backdrop: true },
  { id: 'facesDlg', close: closeFaces, backdrop: true, isOpen: facesOpen },
  { id: 'readDlg', close: closeReading, backdrop: true, isOpen: readingOpen },
  { id: 'personDlg', close: closePersonDlg, backdrop: true },
  { id: 'repoDiffDlg', close: closeRepoDiff, backdrop: true },
  { id: 'transfer', close: closeTransfer, backdrop: true },
  { id: 'printDlg', close: closePrint, backdrop: true },
  // Escape first leaves the rename or delete in progress; the backdrop closes the dialog
  { id: 'treesDlg', close: () => (S.treeEdit ? cancelTreeEdit() : closeTrees()), backdrop: closeTrees },
];

/**
 * Commands of the search field: the spaces (keys 1 to 9), each view of the analysis, and the
 * actions otherwise in menus. Labels in the current language.
 */
function commandList() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';
  const list = SPACES.map(([name, , label, key]) => ({ id: 'space-' + name, label: t(label), key, run: () => A.goSpace(name) }));
  for (const [view, label] of VIEWS) {
    if (view === 'gallery') continue; // the Gallery space already
    list.push({ id: 'an-' + view, label: t('cmd.analysis', t(label)), key: '', run: () => {
      A.setSpace('analysis');
      A.setAnalysisView(view);
    } });
  }
  list.push(
    { id: 'fan', label: t('ctl.fan'), key: '', run: () => A.toggleFan() },
    { id: 'full', label: t('ctl.full'), key: '', run: () => A.toggleFull() },
    { id: 'print', label: t('ctl.print'), key: '', run: () => openPrint() },
    { id: 'panel', label: t('ctl.panelTitle').replace(/\s*\(.*\)$/, ''), key: mod + 'B', run: () => A.togglePanel() },
    { id: 'wide', label: t('side.wide'), key: '', run: () => A.toggleRecordWide() },
    { id: 'listen', label: t('listen.record'), key: 'L', run: () => toggleRecordListen() },
    { id: 'export', label: t('btn.export'), key: '', run: () => openTransfer('export') },
    { id: 'theme', label: t('menu.title'), key: '', run: () => openMenu('appearance') },
    { id: 'lang', label: t('menu.lang'), key: '', run: () => A.toggleLang() },
    { id: 'trees', label: t('treeSwitch.title'), key: '', run: () => openTrees() },
  );
  if (S.canWrite) {
    list.push(
      { id: 'new', label: t('btn.new'), key: '', run: () => A.startNew() },
      { id: 'import', label: t('btn.import'), key: '', run: () => openTransfer('import') },
      { id: 'undo', label: t('ctl.undo'), key: mod + 'Z', run: () => A.undo() },
    );
  }
  return list;
}

/** Menus that open over the page (settings, tree filters): open one, close the others. */
const MENUS = ['appearance', 'filtersPop'];

function openMenu(id) {
  const menu = document.getElementById(id);
  menu.open = true;
  const first = menu.querySelector('.appearance-menu select, .pop-menu button');
  if (first) first.focus();
}

/**
 * The filters menu is in the tree's toolbar, which scrolls sideways and would cut it off: it is
 * placed over the page, under its button, inside the window.
 */
function placeMenu(details) {
  const menu = details.querySelector('.pop-menu');
  if (!menu || !details.open) return;
  const r = details.querySelector('summary').getBoundingClientRect();
  const w = menu.offsetWidth || 260;
  menu.style.top = Math.round(r.bottom + 6) + 'px';
  menu.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))) + 'px';
}

/** Side panel's grip: dragged with the mouse or a finger, or moved with the arrow keys. */
function bindGrip() {
  const grip = document.getElementById('sideGrip');
  if (!grip || !grip.addEventListener) return;
  let drag = null;
  const widthAt = (x) => {
    const main = document.getElementById('main').getBoundingClientRect();
    return main.right - x;
  };
  grip.addEventListener('pointerdown', (ev) => {
    drag = ev.pointerId;
    grip.setPointerCapture(ev.pointerId);
    document.body.classList.add('resizing');
    ev.preventDefault();
  });
  grip.addEventListener('pointermove', (ev) => {
    if (drag === ev.pointerId) A.setPanelWidth(widthAt(ev.clientX), false);
  });
  const end = (ev) => {
    if (drag !== ev.pointerId) return;
    drag = null;
    document.body.classList.remove('resizing');
    A.setPanelWidth(widthAt(ev.clientX), true);
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  // Double-click: back to the default width
  grip.addEventListener('dblclick', () => A.setPanelWidth(null, true));
  grip.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const now = document.querySelector('.side').getBoundingClientRect().width;
    A.setPanelWidth(now + (ev.key === 'ArrowLeft' ? 32 : -32), true);
  });
}

export function bindEvents() {
  setCommands(commandList);
  bindGrip();
  // Menus over the page: placed when they open
  document.addEventListener('toggle', (ev) => {
    if (ev.target.classList && ev.target.classList.contains('pop')) placeMenu(ev.target);
  }, true);
  // The full-size map follows the window's size
  let resized = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resized);
    resized = setTimeout(() => {
      hideToTop(); // its corner moved
      if (S.tab === 'analysis' && S.analysis === 'map') renderAnalysis();
    }, 150);
  });
  defineDialogs(DIALOGS());
  // A click in the suggestions must not take the cursor out of the search field
  document.getElementById('findList').addEventListener('mousedown', (ev) => ev.preventDefault());
  document.getElementById('find').addEventListener('focus', onFindInput);
  document.getElementById('find').addEventListener('blur', () => closeFind(false));

  // Add-a-union field: the form is recreated on every render, hence the delegation
  document.addEventListener('mousedown', (ev) => {
    if (ev.target.closest('#f-spouseList, #kinAList, #kinBList, #actsMeList')) ev.preventDefault();
  });
  // Viewer: hovering an identified name lights up the person on the photo
  document.addEventListener('mouseover', (ev) => {
    highlightTag(ev.target, true);
    onPeekOver(ev.target); // larger preview of a gallery thumbnail
    onPersonPeekOver(ev.target); // a person's card on a link to them
  });
  // The preview goes as soon as the page moves or a click opens the viewer
  document.addEventListener('scroll', (ev) => {
    hidePeek();
    hidePersonPeek();
    onScrollToTop(ev.target); // the arrow back to the top of a long list
  }, true);
  document.addEventListener('mousedown', () => {
    hidePeek();
    hidePersonPeek();
  }, true);
  // Reading a document: hovering a line of text lights it up on the image
  document.addEventListener('mouseover', (ev) => {
    const line = ev.target.closest && ev.target.closest('#readCard [data-line]');
    if (line) lightLine(+line.dataset.line);
  });
  document.addEventListener('mouseout', (ev) => highlightTag(ev.target, false));
  // Fan chart: label and path on hover, double-click to recentre
  document.addEventListener('mouseover', (ev) => fanHover(ev.target, true, ev));
  document.addEventListener('mouseout', (ev) => fanHover(ev.target, false, ev));
  document.addEventListener('mousemove', fanMove);
  // Places map: wheel to zoom, drag to move
  document.addEventListener('wheel', mapWheel, { passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, mapDrag);
  // Photo crop: drag, wheel, zoom slider
  document.addEventListener('wheel', cropWheel, { passive: false });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, cropDrag);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, cropFreeDrag);
  // Tree: pinch with two fingers to zoom
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, pinch);
  // Phone: the Back button closes the side panel opened over the tree
  // and, from a space (register, map…), comes back to the tree
  window.addEventListener('popstate', () => {
    const state = history.state || {};
    if (!state.sheet) A.closeSheet(true);
    if (!state.sheet && !state.space && narrow() && space() !== 'tree') A.setSpace('tree', true);
  });
  document.addEventListener('dblclick', (ev) => {
    const id = fanRecenter(ev.target);
    if (id) A.setFocus(id);
  });
  document.addEventListener('focusout', (ev) => fanHover(ev.target, false, ev));

  document.addEventListener('focusin', (ev) => {
    highlightTag(ev.target, true);
    if (ev.target.dataset && ev.target.dataset.rdLine !== undefined) lightLine(+ev.target.dataset.rdLine);
    fanHover(ev.target, true);
    if (ev.target.id === 'f-spouse') onPickInput('f-spouse');
    // A person of the kinship view: typing replaces the name shown
    if (['kinA', 'kinB', 'actsMe'].includes(ev.target.id)) ev.target.select();
  });
  document.addEventListener('focusout', (ev) => {
    if (!isPersonPick(ev.target.id)) return;
    closePick(ev.target.id);
    // Left without choosing: the person chosen before, by name
    if (['kinA', 'kinB', 'actsMe'].includes(ev.target.id)) {
      const p = S.people.get(ev.target.id === 'actsMe' ? actsMe() : S[ev.target.id]);
      ev.target.value = p ? longName(p) : '';
    }
  });

  document.addEventListener('click', (ev) => {
    // Display menu: a click elsewhere closes it
    for (const id of MENUS) {
      const menu = document.getElementById(id);
      if (menu.open && !menu.contains(ev.target)) menu.open = false;
    }
    const look = document.getElementById('appearance');
    if (look.open && look.contains(ev.target) && ev.target.closest && ev.target.closest('.menu-acts [data-act]')) look.open = false;
    // Enlarged photo: Front / Back switch sides, any other click closes it
    if (!document.getElementById('photoZoom').hidden) {
      const face = ev.target.closest && ev.target.closest('[data-face]');
      if (face) showZoomFace(+face.dataset.face);
      else closePhotoZoom();
      return;
    }
    if (closeOnBackdrop(ev.target)) return;
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const action = CLICK_ACTIONS[el.dataset.act];
    if (action) action(el, ev);
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.dataset && el.dataset.rdLine !== undefined) {
      editLine(+el.dataset.rdLine, el.value);
      return;
    }
    if (el.dataset && el.dataset.fillMatch !== undefined) {
      setFillMatch(el.dataset.fillMatch, el.value);
      return;
    }
    if (el.name === 'f-sex') {
      document.getElementById('f-maiden-row').hidden = el.value !== 'F';
      updateFormAvatar(el.value);
      updateSituationLabels(el.value);
    }
    if (el.id === 'fanKids' && el.value) A.setFocus(el.value);
    if (String(el.id || '').startsWith('site-')) renderSiteInfo();
    if (el.id === 'themeSel') A.setTheme(el.value);
    if (el.id === 'actsCc') setActsCc(el.value);
    if (el.id === 'src-cite' && el.value) A.citeDraftSource(el.value);
    if (el.id === 'textSel') A.setTextSize(el.value);
    if (el.name === 'f-sex') updateNames(false);
    if (el.id === 'f-father' || el.id === 'f-mother') updateNames(true);
    if (el.id === 'f-situ') {
      document.getElementById('f-situdate-row').hidden = !DATED_SITUATIONS.has(el.value);
      unionFromSituation(el.value);
    }
    const row = /^u-(type|end|cause|date)-(\d+)$/.exec(el.id || '');
    if (row) {
      updateUnionCause(+row[2]);
      situationFromUnion(+row[2]);
    }
    if (el.id === 'importFile') readImportFile(el);
    if (el.closest('#printDlg')) updatePrintInfo();
    if (el.id === 'f-photo' && el.files[0]) A.setDraftPhoto(el.files[0]);
    if (el.matches('[data-src-photo]') && el.files[0]) A.setDraftSourcePhoto(+el.dataset.srcPhoto, el.files[0]);
    if (el.matches('[data-med-back]') && el.files[0]) A.setDraftMediaBack(+el.dataset.medBack, el.files[0]);
    if (el.matches('[data-media-back]') && el.files[0]) {
      setMediaBack(el.files[0]);
      el.value = '';
    }
    if (el.matches('[data-gal-add]') && el.files.length) {
      addGalleryPhotos(el.dataset.galAdd, el.files);
      el.value = '';
    }
    if (el.matches('[data-src-back]') && el.files[0]) A.setDraftSourceBack(+el.dataset.srcBack, el.files[0]);
    if (el.matches('[id^="ev-type-"]')) A.refreshDraft();
    if (el.id === 'f-media' && el.files.length) A.addDraftMedia([...el.files]);
    // City or country changed: the department follows the city, in France only
    if (el.id && (el.id.endsWith('-city') || el.id.endsWith('-country'))) departmentFromCity(el.id.replace(/-(city|country)$/, ''));
  });

  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'cropZoom') cropZoomInput(ev.target.value);
    if (ev.target.dataset && ev.target.dataset.rdLine !== undefined) fitLine(ev.target);
    if (ev.target.id === 'find') onFindInput();
    if (isPersonPick(ev.target.id)) onPickInput(ev.target.id);
    if (ev.target.id.endsWith('-dept')) {
      const label = document.getElementById(ev.target.id + 'name');
      if (label) label.textContent = departmentHint(ev.target.id.slice(0, -'-dept'.length));
    }
    if (ev.target.id === 'lib-q') setLibraryFilter(undefined, ev.target.value);
    if (ev.target.id === 'acts-q') setActsQuery(ev.target.value);
    if (ev.target.id === 'map-year') setMapYear(ev.target.value);
    if (ev.target.id === 'map-from') setMapFrom(ev.target.value);
    if (ev.target.id === 'tagFind') onTagFind(ev.target.value);
    if (ev.target.classList && ev.target.classList.contains('fc-find')) onFacesFind(+ev.target.dataset.g, ev.target.value);
    if (ev.target.id === 'q') {
      S.query = ev.target.value;
      renderRegister();
    }
  });

  document.addEventListener('submit', (ev) => {
    if (ev.target.id === 'editForm') {
      ev.preventDefault();
      A.submitEdit();
    }
    // Research to do: a line added, or the one being changed saved
    if (ev.target.id === 'taskForm' || ev.target.id === 'taskEditForm') {
      ev.preventDefault();
      const pre = ev.target.id === 'taskForm' ? 'task' : 'task-e';
      const fields = Object.fromEntries(['text', 'kind', 'place'].map((k) => [k, document.getElementById(pre + '-' + k).value]));
      const { id, task } = ev.target.dataset;
      if (task) A.saveTask(id, task, fields);
      else A.addTask(id, fields).then((done) => {
        if (done) document.getElementById('task-text').focus(); // the next one can be typed at once
      });
    }
    if (ev.target.id === 'newTreeForm') {
      ev.preventDefault();
      newTree(document.getElementById('newTreeName').value);
    }
    if (ev.target.id === 'renameForm') {
      ev.preventDefault();
      submitRename(ev.target.dataset.id, document.getElementById('renameInput').value);
    }
  });

  document.addEventListener('keydown', (ev) => {
    // Reading a document: Enter keeps the line and goes to the next one, arrows go up and down
    if (ev.target.dataset && ev.target.dataset.rdLine !== undefined && ['Enter', 'ArrowDown', 'ArrowUp'].includes(ev.key)) {
      const next = document.querySelector(`#readCard [data-rd-line="${+ev.target.dataset.rdLine + (ev.key === 'ArrowUp' ? -1 : 1)}"]`);
      ev.preventDefault();
      if (next) next.focus();
      else ev.target.blur();
      return;
    }
    // Enlarged document with a back: the arrow keys switch sides
    if (!document.getElementById('photoZoom').hidden && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
      if (stepZoomFace(ev.key === 'ArrowRight' ? 1 : -1)) ev.preventDefault();
      return;
    }
    if (ev.target.id === 'find') {
      if (onFindKey(ev, (id) => A.setFocus(id, true))) ev.preventDefault();
      return;
    }
    // Voice: the sentence heard, corrected by hand, then Enter
    if (ev.target.id === 'voiceText' && ev.key === 'Enter') {
      ev.preventDefault();
      understand(ev.target.value);
      return;
    }
    // Whom to identify on a photo: Enter takes the first result
    if (ev.target.id === 'tagFind' && ev.key === 'Enter') {
      ev.preventDefault();
      pickFirstTag();
      return;
    }
    // Naming a group of faces: Enter takes the first result
    if (ev.target.classList && ev.target.classList.contains('fc-find') && ev.key === 'Enter') {
      ev.preventDefault();
      pickFirstFace(+ev.target.dataset.g);
      return;
    }
    if (isPersonPick(ev.target.id)) {
      const id = ev.target.id;
      if (onPickKey(ev, id, (pid) => (id === 'f-spouse' ? A.addDraftUnion(pid) : id === 'actsMe' ? setActsMe(pid) : A.setKin(id, pid)))) {
        ev.preventDefault();
        return;
      }
    }
    // Fan chart: SVG sectors are not native buttons
    if (ev.key === 'Enter' && ev.target.closest && ev.target.closest('.fan-s')) {
      openPersonDlg(ev.target.closest('.fan-s').dataset.id);
      return;
    }
    // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y: in a field, it's the input's own undo
    const key = String(ev.key || '').toLowerCase(); // no key on an autofill
    const blocked = dialogOpen();
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (key === 'z' || key === 'y') && !typing(ev.target)
      && S.canWrite && !S.edit && !blocked) {
      ev.preventDefault();
      if (key === 'y' || ev.shiftKey) A.redo();
      else A.undo();
      return;
    }
    // Ctrl+B (Cmd+B on Mac): panel, like the VS Code side bar
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && key === 'b' && !typing(ev.target) && !blocked) {
      ev.preventDefault();
      A.togglePanel();
      return;
    }
    // Shortcuts: "/" or Ctrl+K (Cmd+K on Mac) to search
    const shortcut = (ev.key === '/' && !typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey)
      || (key === 'k' && (ev.ctrlKey || ev.metaKey));
    if (shortcut && !blocked) {
      ev.preventDefault();
      const find = document.getElementById('find');
      find.focus();
      find.select();
      return;
    }
    // ?: the commands, in the search field
    if (ev.key === '?' && !typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !blocked) {
      ev.preventDefault();
      const find = document.getElementById('find');
      find.value = '>';
      find.focus();
      onFindInput();
      return;
    }
    // 1 to 9: the spaces of the navigation
    if (/^[1-9]$/.test(ev.key) && !typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !blocked && !S.edit) {
      ev.preventDefault();
      A.goSpace(SPACES.find((x) => x[3] === ev.key)[0]);
      return;
    }
    // L: the record read aloud, or the reading stopped
    if (key === 'l' && !typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !blocked) {
      ev.preventDefault();
      toggleRecordListen();
      return;
    }
    // M: speak a command (when this device can listen)
    if (key === 'm' && !typing(ev.target) && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !blocked) {
      ev.preventDefault();
      toggleVoice();
      return;
    }
    // Gallery viewer: the arrow keys go from one image to the next
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !typing(ev.target)
      && !document.getElementById('mediaDlg').hidden && stepMedia(ev.key === 'ArrowLeft' ? -1 : 1)) {
      ev.preventDefault();
      return;
    }
    if (ev.key !== 'Escape') return;
    // Escape first stops a reading aloud
    if (listening()) {
      stopListening();
      return;
    }
    if (voiceOpen()) {
      closeVoice();
      return;
    }
    if (closeTopDialog()) return;
    if (S.edit && !S.busy) A.cancelEdit();
    else if (S.sheet) A.closeSheet();
  });
}
