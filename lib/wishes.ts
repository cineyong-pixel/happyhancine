import type { FamilyEvent, FamilyState, Task, Wish } from './types';
import { koreaDate } from './data';

/** View-only rows. Follow sourceWishId back to the Wish for every edit or completion. */
export type ActivityTask = Task & { sourceWishId?: string };
export type ActivityEvent = FamilyEvent & { sourceWishId?: string; wishCompleted?: boolean };

function validDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Undefined keeps legacy creation-day behavior; an explicit empty date opts out. */
export function wishDate(wish: Wish): string {
  if (wish.dueDate !== undefined) return wish.dueDate && validDateKey(wish.dueDate) ? wish.dueDate : '';
  // Legacy writers normally include Z/an offset. A naive legacy timestamp is Korean wall time.
  const timestamp = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(wish.createdAt) ? wish.createdAt : `${wish.createdAt}+09:00`;
  const created = new Date(timestamp);
  if (!Number.isFinite(created.getTime())) return '';
  const date = koreaDate(created);
  return validDateKey(date) ? date : '';
}

/**
 * Merge for rendering only. Neither the saved arrays nor Wish records are changed.
 * Colons are rejected by stored record IDs, so synthetic IDs cannot collide with them.
 */
export function buildWishActivities(state: FamilyState): { tasks: ActivityTask[]; events: ActivityEvent[] } {
  const tasks: ActivityTask[] = [...state.tasks];
  const events: ActivityEvent[] = [...state.events];
  for (const wish of state.wishes) {
    const date = wishDate(wish);
    if (!date) continue;
    const completed = wish.status === 'done';
    const from = state.members.find(member => member.id === wish.fromId)?.name;
    tasks.push({
      id: `wish-task:${wish.id}`,
      sourceWishId: wish.id,
      title: wish.title,
      memberId: wish.assigneeId,
      kind: 'task',
      date,
      repeat: 'once',
      points: 0,
      completions: completed ? [date] : [],
    });
    events.push({
      id: `wish-event:${wish.id}`,
      sourceWishId: wish.id,
      wishCompleted: completed,
      title: wish.title,
      date,
      time: wish.time || '',
      endTime: '',
      memberId: wish.assigneeId,
      note: from ? `부탁함에서 이어진 일정 · ${from}의 부탁` : '부탁함에서 이어진 일정',
    });
  }
  return { tasks, events };
}
