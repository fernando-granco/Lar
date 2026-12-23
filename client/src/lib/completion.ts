import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from './api';
import { getPrefs } from './store';
import type { ShoppingItem, Task } from '@shared/types';

/**
 * Checking things off.
 *
 * A check is saved the moment it is tapped, so closing the app never loses it.
 * What the device's "After checking an item" preference decides is only how
 * long the row stays where it was, checked, so a mistaken tap can be undone
 * with a second one. While a row is kept in place it has an entry here; the
 * lists show it at its old spot no matter what the server already says.
 */

type Kind = 'task' | 'shopping';
type Item = Task | ShoppingItem;

type Kept = {
  kind: Kind;
  id: number;
  /** What the person wants, and what the server last confirmed. */
  checked: boolean;
  saved: boolean;
  savedAt: number;
  /** False when it started out checked (reopening from history): that row just waits for the server. */
  wasOpen: boolean;
  recurrence: Task['recurrence'];
  /** The next occurrence of a repeating to-do, not shown until this row lets go. */
  nextId: number | null;
  sending: boolean;
  refreshing: number;
  /** The preferred moment has passed; let go as soon as the server is up to date. */
  expired: boolean;
  timer?: number;
};

let kept: ReadonlyMap<string, Kept> = new Map();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const keyOf = (kind: Kind, id: number) => `${kind}:${id}`;

function emit(change: (next: Map<string, Kept>) => void) {
  const next = new Map(kept);
  change(next);
  kept = next;
  listeners.forEach((fn) => fn());
}

const patch = (entry: Kept, values: Partial<Kept>) => emit(() => Object.assign(entry, values));

function letGo(entry: Kept) {
  window.clearTimeout(entry.timer);
  const key = keyOf(entry.kind, entry.id);
  if (kept.get(key) === entry) emit((next) => next.delete(key));
}

function letGoIfSettled(entry: Kept) {
  if (entry.sending || entry.refreshing || entry.checked !== entry.saved) return;
  if (entry.expired || !entry.checked || !entry.wasOpen) letGo(entry);
}

function refresh(qc: QueryClient, kind: Kind) {
  // The calendar may wait on calendars from the internet, so nothing here waits for it.
  if (kind === 'task') void qc.invalidateQueries({ queryKey: ['calendar', 'agenda'] });
  const roots = [kind === 'task' ? 'tasks' : 'shopping', 'project', 'projects', 'summary'];
  return Promise.all(roots.map((root) => qc.invalidateQueries({ queryKey: [root] })));
}

/** Tell the server until it agrees with the checkbox. Quick repeat taps settle on the last one. */
async function save(qc: QueryClient, entry: Kept) {
  if (entry.sending) return;
  entry.sending = true;
  try {
    while (entry.checked !== entry.saved) {
      const want = entry.checked;
      let nextId: number | null = null;
      if (entry.kind === 'task') nextId = (await (want ? api.completeTask(entry.id) : api.reopenTask(entry.id))).next_task_id;
      else await (want ? api.checkShoppingItem(entry.id) : api.uncheckShoppingItem(entry.id));
      patch(entry, { saved: want, savedAt: Date.now(), nextId });
    }
  } catch (error) {
    const offline = error instanceof TypeError; // fetch() could not reach the server at all
    window.dispatchEvent(new CustomEvent('lar-error', { detail: offline ? "Couldn't reach Lar, so that wasn't saved. Try again." : (error as Error).message || 'Something went wrong.' }));
    letGo(entry);
  } finally {
    entry.sending = false;
  }
  entry.refreshing++;
  await refresh(qc, entry.kind).catch(() => {});
  entry.refreshing--;
  letGoIfSettled(entry);
}

function toggle(qc: QueryClient, kind: Kind, item: Item, done: boolean) {
  const key = keyOf(kind, item.id);
  let entry = kept.get(key);
  if (entry) patch(entry, { checked: !entry.checked, expired: false });
  else {
    entry = {
      kind,
      id: item.id,
      checked: !done,
      saved: done,
      savedAt: 0,
      wasOpen: !done,
      recurrence: 'recurrence' in item ? item.recurrence : null,
      nextId: null,
      sending: false,
      refreshing: 0,
      expired: false,
    };
    const added = entry;
    emit((next) => next.set(key, added));
  }
  const current = entry;
  window.clearTimeout(current.timer);
  if (current.checked && current.wasOpen) {
    const { completionMode, completionDelaySeconds } = getPrefs();
    if (completionMode === 'instant') current.expired = true;
    if (completionMode === 'delay') {
      current.timer = window.setTimeout(() => {
        current.expired = true;
        letGoIfSettled(current);
      }, completionDelaySeconds * 1000);
    }
  }
  void save(qc, current);
}

/** The person moved to another screen: checked rows move to where they belong. */
export function releaseKept() {
  for (const entry of [...kept.values()]) {
    entry.expired = true;
    letGoIfSettled(entry);
  }
}

/** Something was deleted, here or on another device: stop showing it. */
export function forgetKept(kind: Kind, id: number) {
  const entry = kept.get(keyOf(kind, id));
  if (entry) letGo(entry);
}

/** Checked rows still shown in place, so "Clear" leaves them alone. */
export const keptIds = (kind: Kind) => [...kept.values()].filter((e) => e.kind === kind && e.wasOpen).map((e) => e.id);

/** Shown among the open ones, but already checked off: leave it out of "N to go" counts. */
export const isKeptChecked = (kind: Kind, id: number) => {
  const entry = kept.get(keyOf(kind, id));
  return !!entry && entry.wasOpen && entry.checked;
};

const isDone = (item: Item) => ('checked_at' in item ? !!item.checked_at : item.status === 'done');

/** The checkbox of one row. */
export function useCompletion(kind: Kind, item: Item) {
  const qc = useQueryClient();
  const entries = useSyncExternalStore(subscribe, () => kept);
  const entry = entries.get(keyOf(kind, item.id));
  const done = isDone(item);
  const checked = entry ? entry.checked : done;
  return { checked, pending: !!entry && entry.wasOpen && entry.checked, toggle: () => toggle(qc, kind, item, done) };
}

/**
 * The list as the screen should show it: rows kept in place look open and hold
 * their position. Pass `openOnly` when the query leaves checked things out, so
 * a kept row missing from fresh data is put back rather than taken as deleted.
 */
export function useKeptInPlace<T extends Item>(kind: Kind, data: T[] | undefined, updatedAt: number, { openOnly = false } = {}): T[] | undefined {
  const entries = useSyncExternalStore(subscribe, () => kept);
  const shown = useRef<T[]>([]);

  const list = useMemo(() => {
    const mine = [...entries.values()].filter((e) => e.kind === kind && e.wasOpen);
    if (!data || !mine.length) return data;
    const byId = new Map(mine.map((e) => [e.id, e]));
    const hidden = new Set(mine.map((e) => e.nextId));
    const fresh = new Map(data.map((x) => [x.id, x]));
    const before = shown.current;
    const seen = new Set(before.map((x) => x.id));
    const asOpen = (x: T): T => (kind === 'task' ? { ...x, status: 'open', completed_at: null, completed_by: null, recurrence: byId.get(x.id)!.recurrence } : { ...x, checked_at: null, checked_by: null });

    // Everything else in server order, then each kept row back after the row it used to follow.
    const out = data.filter((x) => !hidden.has(x.id) && !(byId.has(x.id) && seen.has(x.id))).map((x) => (byId.has(x.id) ? asOpen(x) : x));
    before.forEach((old, i) => {
      if (!byId.has(old.id)) return;
      const now = fresh.get(old.id) ?? (openOnly ? old : undefined);
      if (!now) return;
      let at = 0;
      for (let j = i - 1; j >= 0; j--) {
        const k = out.findIndex((x) => x.id === before[j]!.id);
        if (k >= 0) {
          at = k + 1;
          break;
        }
      }
      out.splice(at, 0, asOpen(now));
    });
    return out;
  }, [data, entries, kind, openOnly]);

  useEffect(() => {
    shown.current = list ?? [];
  }, [list]);

  // Fresh data says it is open although our check was saved: someone else put it back.
  useEffect(() => {
    for (const x of data ?? []) {
      const entry = kept.get(keyOf(kind, x.id));
      if (entry && entry.wasOpen && entry.checked && entry.saved && !entry.sending && updatedAt > entry.savedAt && !isDone(x)) letGo(entry);
    }
  }, [data, kind, updatedAt]);

  return list;
}
