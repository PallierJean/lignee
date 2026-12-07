/** Recherches à faire sur une fiche : modèle, actions annulables, fiche, vue de l'analyse, fusion, GEDCOM. */
import assert from 'node:assert/strict';
import { test, describe, beforeEach } from 'node:test';
import { fire, FakeElement } from './setup.js';
import { S } from '../js/state.js';
import * as A from '../js/actions.js';
import { bindEvents } from '../js/events.js';
import { afterData } from '../js/ui/render.js';
import { resetHistory } from '../js/services/history.js';
import { recordHTML } from '../js/ui/record.js';
import { setTasksFilter, setActsType, actTask, renderAnalysis } from '../js/ui/analysis.js';
import { loadCommuneChanges } from '../js/model/communes.js';
import {
  cleanTask, tasksOf, openTasks, makeTask, withTask, changeTask, withoutTask, treeTasks, groupTasks, countByKind,
} from '../js/model/tasks.js';
import { mergeRecords } from '../js/services/merge.js';
import { buildBackup, parseBackup } from '../js/services/backup.js';
import { buildGedcom, parseGedcom } from '../js/services/gedcom.js';
import { mergedData } from '../js/model/duplicates.js';
import { pickCommand } from '../js/ui/search.js';
import { savePerson } from '../js/services/person-save.js';
import { inBatch } from '../js/services/storage.js';
import { loadTree, person, resetApp, html } from './helpers.js';

const el = (id) => document.getElementById(id);
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
let bound = false;
const bind = () => {
  if (!bound) bindEvents();
  bound = true;
};

const T1 = { id: 't1', text: 'Trouver le mariage vers 1850 à Tulle', kind: 'marriage', place: 'Tulle (19)', done: false, createdAt: 1 };
const T2 = { id: 't2', text: 'Demander l’acte de décès', kind: 'death', place: 'Brive (19)', done: true, createdAt: 2, doneAt: 3 };

function openTree() {
  resetApp();
  resetHistory();
  loadTree([
    person('a', { given: 'Jean', surname: 'Bertrand', sex: 'M', birthPlace: 'Tulle (19)', tasks: [T1, T2] }),
    person('b', { given: 'Marie', surname: 'Lacoste', sex: 'F', tasks: [{ id: 't3', text: 'Recensement de 1906', kind: 'census', done: false }] }),
    person('c', { given: 'Paul', surname: 'Maury', sex: 'M' }),
  ]);
  S.focus = 'a';
  afterData();
}

describe('recherches : modèle', () => {
  beforeEach(openTree);

  test('une tâche lue garde ses champs connus ; sans texte ou sans id, elle est écartée', () => {
    assert.equal(cleanTask(null), null);
    assert.equal(cleanTask({ id: 'x', text: '   ' }), null);
    assert.equal(cleanTask({ text: 'sans id' }), null);
    assert.deepEqual(cleanTask({ id: 'x', text: '  a\n b ', kind: 'zzz', place: ' ', done: 'yes', doneAt: 5, extra: 1 }), { id: 'x', text: 'a b', done: false });
    assert.equal(tasksOf({ tasks: 'abîmé' }).length, 0);
    assert.equal(tasksOf(null).length, 0);
    assert.deepEqual(openTasks(S.people.get('a')).map((x) => x.id), ['t1']);
  });

  test('ajouter, cocher, décocher, changer, retirer', () => {
    const p = S.people.get('c');
    assert.equal(makeTask({ text: ' ' }), null);
    const task = makeTask({ text: 'Registre matricule', kind: 'military', place: 'Tulle' }, 10);
    assert.match(task.id, /^t_/);
    assert.deepEqual({ ...task, id: '' }, { id: '', text: 'Registre matricule', kind: 'military', place: 'Tulle', done: false, createdAt: 10 });
    assert.equal(withTask(p, null).length, 0);
    const q = { tasks: withTask(p, task) };
    const done = { tasks: changeTask(q, task.id, { done: true }, 20) };
    assert.equal(done.tasks[0].doneAt, 20);
    const again = changeTask(done, task.id, { done: false }, 30);
    assert.equal(again[0].done, false);
    assert.equal(again[0].doneAt, undefined);
    assert.equal(changeTask(q, task.id, { text: '' }).length, 0, 'un texte effacé retire la tâche');
    assert.equal(changeTask(q, 'autre', { text: 'x' })[0].text, 'Registre matricule');
    assert.equal(withoutTask(q, task.id).length, 0);
  });

  test('toutes les recherches de l’arbre : filtres, regroupements, nombres', () => {
    assert.deepEqual(treeTasks().map((x) => x.task.id), ['t1', 't3']);
    assert.deepEqual(treeTasks({ status: 'done' }).map((x) => x.task.id), ['t2']);
    assert.deepEqual(treeTasks({ status: 'all', kind: 'death' }).map((x) => x.task.id), ['t2']);
    const all = treeTasks({ status: 'all' });
    assert.deepEqual(countByKind(all), { all: 3, birth: 0, marriage: 1, death: 1, census: 1, military: 0, other: 0 });
    const byPlace = groupTasks(all, 'place');
    assert.deepEqual(byPlace.map((g) => g.key), ['Brive (19)', 'Tulle (19)', ''], 'sans lieu en dernier');
    assert.deepEqual(groupTasks(all, 'person', (id) => S.people.get(id).surname).map((g) => g.key), ['a', 'b']);
  });
});

describe('recherches : sur la fiche', () => {
  beforeEach(openTree);

  test('la partie Recherches : ouvertes puis faites, nombre discret dans le sommaire', () => {
    const out = recordHTML('a');
    assert.match(out, /data-to="tasks">Recherches <span class="n">1<\/span>/);
    assert.match(out, /data-rj="tasks"><h3>Recherches <span class="n">1<\/span>/);
    assert.ok(out.indexOf('Trouver le mariage') < out.indexOf('Demander l’acte'), 'à faire d’abord');
    assert.match(out, /Mariage · Tulle \(19\) · Ajoutée le/);
    assert.match(out, /Décès · Brive \(19\) · Faite le/);
    assert.match(out, /id="taskForm" data-id="a"/);
    assert.match(out, /aria-pressed="true" title="Remettre à faire"/);
    // Sans droit d'écriture : la liste seule
    S.canWrite = false;
    const read = recordHTML('a');
    assert.doesNotMatch(read, /taskForm|data-act="task-/);
    assert.doesNotMatch(recordHTML('c'), /data-rj="tasks"/, 'rien à montrer');
    S.canWrite = true;
    assert.match(recordHTML('c'), /Aucune recherche en cours/);
  });

  test('ajouter, cocher, modifier, supprimer : chaque fois enregistré et annulable', async () => {
    assert.equal(await A.addTask('c', { text: '  ' }), false);
    assert.match(el('toast').textContent, /Écrivez d’abord/);
    assert.equal(await A.addTask('c', { text: 'Registre matricule', kind: 'military', place: 'Tulle' }), true);
    const [task] = S.people.get('c').tasks;
    assert.equal(task.kind, 'military');
    await A.toggleTask('c', task.id);
    assert.equal(S.people.get('c').tasks[0].done, true);
    assert.ok(S.people.get('c').tasks[0].doneAt > 0);
    await A.undo();
    assert.equal(S.people.get('c').tasks[0].done, false, 'Ctrl+Z la remet à faire');

    A.editTask('c', task.id);
    assert.deepEqual(S.taskEdit, { person: 'c', id: task.id });
    S.focus = 'c';
    afterData();
    assert.match(html('paneRecord'), /id="taskEditForm" data-id="c" data-task="/);
    await A.saveTask('c', task.id, { text: 'Registre matricule de 1890', kind: '', place: '' });
    assert.equal(S.taskEdit, null);
    assert.deepEqual(S.people.get('c').tasks.map((x) => [x.text, x.kind, x.place]), [['Registre matricule de 1890', undefined, undefined]]);

    await A.deleteTask('c', task.id);
    assert.equal(S.people.get('c').tasks, undefined, 'plus de liste vide dans la fiche');
    assert.match(el('toast').textContent, /Recherche supprimée/);
    await A.undo();
    assert.equal(S.people.get('c').tasks.length, 1);
    assert.equal(await A.toggleTask('c', 'inconnue'), false);
  });

  test('refusé pendant une saisie ou en lecture seule ; le formulaire garde les recherches', async () => {
    S.canWrite = false;
    assert.equal(await A.addTask('a', { text: 'x' }), false);
    S.canWrite = true;
    A.startEdit('a');
    assert.equal(await A.addTask('a', { text: 'x' }), false);
    assert.match(el('toast').textContent, /Enregistrez ou annulez/);
    await inBatch(() => savePerson(S.edit));
    A.cancelEdit();
    assert.deepEqual(S.people.get('a').tasks.map((x) => x.id), ['t1', 't2'], 'enregistrer la fiche ne les perd pas');
  });

  test('par la page : formulaire d’ajout, case, modifier, supprimer', async () => {
    bind();
    for (const id of ['photoZoom', 'personDlg', 'mediaDlg', 'transfer', 'printDlg', 'treesDlg', 'leaveDlg', 'cropDlg', 'repoDiffDlg']) el(id).hidden = true;
    S.focus = 'c';
    afterData();
    el('task-text').value = 'Trouver la naissance';
    el('task-kind').value = 'birth';
    el('task-place').value = 'Brive';
    fire('submit', { target: Object.assign(new FakeElement('taskForm', 'form'), { dataset: { id: 'c' } }), preventDefault() {} });
    await settle();
    await settle();
    const [task] = S.people.get('c').tasks;
    assert.deepEqual([task.text, task.kind, task.place], ['Trouver la naissance', 'birth', 'Brive']);
    const click = (dataset) => fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset }) });
    click({ act: 'task-toggle', id: 'c', task: task.id });
    await settle();
    assert.equal(S.people.get('c').tasks[0].done, true);
    click({ act: 'task-edit', id: 'c', task: task.id });
    assert.equal(S.taskEdit.id, task.id);
    el('task-e-text').value = 'Trouver le baptême';
    el('task-e-kind').value = 'birth';
    el('task-e-place').value = '';
    fire('submit', { target: Object.assign(new FakeElement('taskEditForm', 'form'), { dataset: { id: 'c', task: task.id } }), preventDefault() {} });
    await settle();
    assert.equal(S.people.get('c').tasks[0].text, 'Trouver le baptême');
    click({ act: 'task-edit' });
    assert.equal(S.taskEdit, null);
    click({ act: 'task-delete', id: 'c', task: task.id });
    await settle();
    assert.equal(S.people.get('c').tasks, undefined);
    // Une autre fiche : la modification en cours se ferme
    A.editTask('a', 't1');
    A.setFocus('b');
    assert.equal(S.taskEdit, null);
  });
});

describe('recherches : vue de l’analyse', () => {
  beforeEach(openTree);

  test('par personne, par lieu, par catégorie, à faire ou faites', () => {
    A.setTab('analysis');
    A.setAnalysisView('tasks');
    let out = html('paneAnalysis');
    assert.match(out, /data-view="tasks" aria-pressed="true">Recherches à faire/);
    assert.match(out, /2 à faire · 1 faite/);
    assert.match(out, /data-act="tasks-status" data-key="open" aria-pressed="true">À faire <span class="n">2<\/span>/, 'les filtres en boutons, comme ceux de l’arbre');
    assert.match(out, /Jean BERTRAND<\/button> <span class="n">1<\/span>/);
    assert.match(out, /data-act="focus" data-id="b">Ouvrir la fiche/);
    assert.doesNotMatch(out, /Demander l’acte de décès/, 'les faites sont cachées');

    bind();
    el('photoZoom').hidden = true;
    fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset: { act: 'tasks-by', key: 'place' } }) });
    out = html('paneAnalysis');
    assert.match(out, /<h3>Tulle \(19\) <span class="n">1<\/span>/);
    assert.match(out, /<h3>Lieu non précisé <span class="n">1<\/span>/);

    fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset: { act: 'tasks-kind', key: 'census' } }) });
    out = html('paneAnalysis');
    assert.match(out, /data-key="census" aria-pressed="true">Recensement <span class="n">1<\/span>/);
    assert.doesNotMatch(out, /Trouver le mariage/);

    fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset: { act: 'tasks-status', key: 'done' } }) });
    setTasksFilter({ kind: 'zzz', by: 'zzz', status: 'zzz' });
    out = html('paneAnalysis');
    assert.match(out, /Demander l’acte de décès/);
    assert.doesNotMatch(out, /data-act="tasks-kind"/, 'une seule catégorie : pas de choix');

    // Rien de fait : l'état « Faites » ne montre rien (sans toucher aux recherches du modèle)
    for (const id of ['a', 'b']) S.people.get(id).tasks = S.people.get(id).tasks.map((x) => ({ ...x, done: false }));
    setTasksFilter({ status: 'done', kind: 'all' });
    assert.match(html('paneAnalysis'), /Aucune recherche ne correspond/);
    for (const id of ['a', 'b']) S.people.get(id).tasks = [];
    setTasksFilter({ status: 'open', by: 'person', kind: 'all' });
    assert.match(html('paneAnalysis'), /class="empty-state".*Aucune recherche en cours.*data-view="acts"/s, 'rien de noté : à quoi sert la vue, et par où commencer');
  });

  test('« Recherches à faire » dans la recherche de commandes', () => {
    bind();
    S.tab = 'record';
    pickCommand('an-tasks');
    assert.equal(S.analysis, 'tasks');
    assert.equal(S.tab, 'analysis');
  });

  test('depuis les actes à demander : « Ajouter aux recherches », une seule fois', async () => {
    S.mode = 'local';
    loadTree([
      person('a', { given: 'Jean', surname: 'Roux', sex: 'M', birthDate: '02/01/1900', birthPlace: 'Tulle (19)' }),
    ]);
    S.focus = 'a';
    afterData();
    A.setTab('analysis');
    A.setAnalysisView('acts');
    await loadCommuneChanges();
    setActsType('birth');
    assert.match(html('paneAnalysis'), /data-act="act-task" data-i="0" data-r="0">\+ Ajouter aux recherches/);
    assert.equal(actTask(5, 0), null);
    const task = actTask(0, 0);
    assert.deepEqual(task, { person: 'a', text: 'Demander l’acte de naissance', kind: 'birth', place: 'Tulle (19)' });
    bind();
    el('photoZoom').hidden = true;
    fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset: { act: 'act-task', i: '0', r: '0' } }) });
    await settle();
    assert.equal(S.people.get('a').tasks[0].text, 'Demander l’acte de naissance');
    fire('click', { target: Object.assign(new FakeElement('', 'button'), { dataset: { act: 'act-task', i: '9', r: '0' } }) });
    await settle();
    assert.equal(S.people.get('a').tasks.length, 1);
    A.setAnalysisView('acts');
    const out = html('paneAnalysis');
    assert.doesNotMatch(out, /data-act="act-task"/, 'déjà dans les recherches');
    assert.match(out, /data-view="tasks">1 recherche à faire dans les fiches ›/);
    setActsType('death');
    renderAnalysis();
  });
});

describe('recherches : sauvegardes, fusion, GEDCOM', () => {
  beforeEach(openTree);

  test('sauvegarde : gardées telles quelles ; une ancienne sauvegarde sans recherches s’ouvre', () => {
    const back = parseBackup(buildBackup());
    assert.deepEqual(back.people.find((x) => x.id === 'a').data.tasks, [T1, T2]);
    const old = parseBackup(JSON.stringify({ format: 'lignee', version: 3, people: [{ id: 'p1', given: 'Jean' }], unions: [] }));
    assert.equal(old.people[0].data.tasks, undefined);
    assert.deepEqual(tasksOf(old.people[0].data), []);
  });

  test('fusion à trois voies : tâche par tâche, par identifiant', () => {
    const base = new Map([['a', { given: 'Jean', tasks: [T1] }]]);
    const mine = new Map([['a', { given: 'Jean', tasks: [{ ...T1, done: true, doneAt: 9 }, T2] }]]);
    const theirs = new Map([['a', { given: 'Jean', tasks: [T1, { id: 't9', text: 'Archives de Tulle', done: false }] }]]);
    const { result, conflicts } = mergeRecords(base, mine, theirs);
    assert.deepEqual(conflicts, []);
    assert.deepEqual(result.get('a').tasks.map((x) => [x.id, x.done]), [['t1', true], ['t2', true], ['t9', false]]);

    // Supprimée d'un côté, inchangée de l'autre : elle part ; changée des deux côtés : conflit
    const gone = mergeRecords(base, new Map([['a', { given: 'Jean', tasks: [T2] }]]), new Map([['a', { given: 'Jean', tasks: [T1, T2] }]]));
    assert.deepEqual(gone.result.get('a').tasks.map((x) => x.id), ['t2']);
    const clash = mergeRecords(base, new Map([['a', { given: 'Jean', tasks: [{ ...T1, text: 'A' }] }]]),
      new Map([['a', { given: 'Jean', tasks: [{ ...T1, text: 'B' }] }]]), 'theirs');
    assert.deepEqual(clash.conflicts, ['a']);
    assert.equal(clash.result.get('a').tasks[0].text, 'B');
    const none = mergeRecords(base, new Map([['a', { given: 'Jean' }]]), new Map([['a', { given: 'Jean', tasks: [] }]]));
    assert.equal(none.result.get('a').tasks, undefined, 'toutes retirées : plus de liste');
  });

  test('fiches fusionnées (doublons) : les recherches des deux, chacune une fois', () => {
    const out = mergedData({ given: 'Jean', tasks: [T1] }, { given: 'Jean', tasks: [T1, T2] });
    assert.deepEqual(out.tasks.map((x) => x.id), ['t1', 't2']);
    assert.equal(mergedData({ given: 'Jean' }, { given: 'Jean' }).tasks, undefined);
  });

  test('GEDCOM : _TODO à l’export, relu à l’import ; celui de Legacy aussi', () => {
    const ged = buildGedcom();
    assert.match(ged, /1 _TODO\r\n2 DESC Trouver le mariage vers 1850 à Tulle\r\n2 _CAT marriage\r\n2 _LOCL Tulle \(19\)\r\n2 DATE \d+ JAN 1970/);
    assert.match(ged, /2 _CAT death\r\n2 _LOCL Brive \(19\)\r\n2 DATE \d+ [A-Z]{3} 1970\r\n2 _CDATE \d+ [A-Z]{3} 1970/);
    const back = parseGedcom(ged).people.map((x) => x.data).find((x) => x.given === 'Jean');
    assert.deepEqual(back.tasks.map((x) => [x.text, x.kind, x.place, x.done]), [[T1.text, 'marriage', 'Tulle (19)', false], [T2.text, 'death', 'Brive (19)', true]]);

    const legacy = ['0 HEAD', '0 @I1@ INDI', '1 NAME Anne /Maury/', '1 _TODO Chercher au recensement', '2 _CAT Census records', '2 DATE 3 MAR 2020',
      '1 _TODO', '2 NOTE Livret militaire', '2 _CAT Armée', '2 _CDATE Y', '1 _TODO', '2 _CAT Autre chose', '1 _TODO', '2 DESC Baptême', '2 _CAT Baptism', '0 TRLR'].join('\n');
    const [anne] = parseGedcom(legacy).people.map((x) => x.data);
    assert.deepEqual(anne.tasks.map((x) => [x.text, x.kind, x.done]), [['Chercher au recensement', 'census', false], ['Livret militaire', 'military', true], ['Baptême', 'birth', false]]);
    assert.equal(new Date(anne.tasks[0].createdAt).getFullYear(), 2020);
    assert.equal(anne.tasks[1].doneAt, undefined);
  });
});
