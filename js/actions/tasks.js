/**
 * Research to do on a record: add, tick, change, delete (model/tasks.js). Each change is one
 * undoable action, saved like any change of the record.
 */
import { S } from '../state.js';
import { P } from '../model/people.js';
import { makeTask, withTask, changeTask, withoutTask } from '../model/tasks.js';
import { opSet, beginAction, commitAction } from '../services/storage.js';
import { afterData, renderSide } from '../ui/render.js';
import { toast, reportError } from '../ui/toast.js';
import { t } from '../i18n.js';

/** Whether the tasks of `person` can be changed now; says why not when a record is being edited. */
function canChange(person) {
  if (!S.canWrite || S.busy || !P(person)) return false;
  if (S.edit) {
    toast(t('finishFirst'));
    return false;
  }
  return true;
}

/** Writes the task list of `person` as one undoable action named `label`. Returns true once saved. */
async function writeTasks(person, tasks, label) {
  const next = { ...P(person), updatedAt: Date.now() };
  if (tasks.length) next.tasks = tasks;
  else delete next.tasks;
  S.busy = true;
  beginAction(label);
  try {
    await opSet('people', person, next);
  } catch (e) {
    reportError(e);
    return false;
  } finally {
    commitAction();
    S.busy = false;
    afterData();
  }
  return true;
}

/** Adds a task ({ text, kind, place }) to the record of `person`. Returns true once saved. */
export async function addTask(person, fields) {
  if (!canChange(person)) return false;
  const task = makeTask(fields);
  if (!task) {
    toast(t('task.empty'));
    return false;
  }
  return writeTasks(person, withTask(P(person), task), 'hist.taskAdd');
}

/** Ticks task `id` of `person` as done, or as still to do. */
export async function toggleTask(person, id) {
  if (!canChange(person)) return false;
  const task = (P(person).tasks || []).find((x) => x && x.id === id);
  if (!task) return false;
  return writeTasks(person, changeTask(P(person), id, { done: task.done !== true }), task.done ? 'hist.taskOpen' : 'hist.taskDone');
}

/** Opens task `id` of `person` for editing in the record (null closes it). */
export function editTask(person, id) {
  S.taskEdit = person && id ? { person, id } : null;
  renderSide();
}

/** Saves the task being edited with what was typed ({ text, kind, place }). */
export async function saveTask(person, id, fields) {
  if (!canChange(person)) return false;
  S.taskEdit = null;
  return writeTasks(person, changeTask(P(person), id, fields), 'hist.taskEdit');
}

/** Deletes task `id` of `person` (Ctrl+Z brings it back). */
export async function deleteTask(person, id) {
  if (!canChange(person)) return false;
  if (S.taskEdit && S.taskEdit.id === id) S.taskEdit = null;
  const done = await writeTasks(person, withoutTask(P(person), id), 'hist.taskDelete');
  if (done) toast(t('task.deleted'));
  return done;
}
