/**
 * Research to do on a record ("find the marriage about 1850 in Tulle"): a list kept in the person's
 * `tasks` field, [{ id, text, kind, place, done, createdAt, doneAt }]. Pure functions: they read the
 * tree and return new lists, the actions write them (actions/tasks.js).
 */
import { S } from '../state.js';
import { rid, norm } from '../utils/helpers.js';

/** Categories of a task; the empty one means "not said". */
export const TASK_KINDS = ['birth', 'marriage', 'death', 'census', 'military', 'other'];

/** Longest text of a task and of its place, in characters: one line, not a note. */
export const TASK_TEXT_MAX = 300;
export const TASK_PLACE_MAX = 120;

/** Statuses the tree's list can show. */
export const TASK_STATUSES = ['open', 'done', 'all'];

const line = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A task read from a record: only the known fields, in their type; null when it has no text. */
export function cleanTask(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id) return null;
  const text = line(x.text, TASK_TEXT_MAX);
  if (!text) return null;
  const task = { id: x.id, text, done: x.done === true };
  if (TASK_KINDS.includes(x.kind)) task.kind = x.kind;
  const place = line(x.place, TASK_PLACE_MAX);
  if (place) task.place = place;
  if (Number.isFinite(x.createdAt)) task.createdAt = x.createdAt;
  if (task.done && Number.isFinite(x.doneAt)) task.doneAt = x.doneAt;
  return task;
}

/** The tasks of record `p`, in the order they were added; a malformed one is left out. */
export const tasksOf = (p) => (p && Array.isArray(p.tasks) ? p.tasks.map(cleanTask).filter(Boolean) : []);

/** The tasks of record `p` still to do. */
export const openTasks = (p) => tasksOf(p).filter((x) => !x.done);

/** A new task from what was typed ({ text, kind, place }); null without text. */
export function makeTask({ text, kind = '', place = '' }, now = Date.now()) {
  return cleanTask({ id: rid('t'), text, kind, place, done: false, createdAt: now });
}

/** The list of `p` with task `task` added at the end; unchanged when it has no text. */
export const withTask = (p, task) => (task ? [...tasksOf(p), task] : tasksOf(p));

/** The list of `p` with task `id` changed by `change` ({ text, kind, place, done }); a text emptied removes it. */
export function changeTask(p, id, change, now = Date.now()) {
  return tasksOf(p).flatMap((x) => {
    if (x.id !== id) return [x];
    const next = { ...x, ...change };
    if ('done' in change && change.done !== x.done) next.doneAt = change.done ? now : undefined;
    const clean = cleanTask(next);
    return clean ? [clean] : [];
  });
}

/** The list of `p` without task `id`. */
export const withoutTask = (p, id) => tasksOf(p).filter((x) => x.id !== id);

/**
 * Every task of the tree, as [{ person, task }], ordered by person then as added: `kind` a category
 * or 'all', `status` 'open', 'done' or 'all'.
 */
export function treeTasks({ kind = 'all', status = 'open' } = {}) {
  const out = [];
  for (const [person, p] of S.people) {
    for (const task of tasksOf(p)) {
      if (kind !== 'all' && (task.kind || 'other') !== kind) continue;
      if (status === 'open' && task.done) continue;
      if (status === 'done' && !task.done) continue;
      out.push({ person, task });
    }
  }
  return out;
}

/**
 * Tasks grouped `by` 'person' or 'place': [{ key, items }], the groups in alphabetical order of
 * `label(key)`, the tasks without a place last (key '').
 */
export function groupTasks(items, by, label = (k) => k) {
  const groups = new Map();
  for (const item of items) {
    const key = by === 'place' ? item.task.place || '' : item.person;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].map(([key, list]) => ({ key, items: list }))
    .sort((a, b) => (a.key === '') - (b.key === '') || norm(label(a.key)).localeCompare(norm(label(b.key))));
}

/** How many tasks of each category the items have: { all, birth, …, other }. */
export function countByKind(items) {
  const n = Object.fromEntries(['all', ...TASK_KINDS].map((k) => [k, 0]));
  for (const { task } of items) {
    n.all++;
    n[task.kind || 'other']++;
  }
  return n;
}
