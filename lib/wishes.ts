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
    if (wish.status === "open" && wish.pendingReply) continue;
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

/** A proposed date is private to the request until the other person accepts it.
 * Older dated requests keep their linked calendar entries without migration. */
export function wishTurn(w: Wish, person: string): boolean {
  if (w.status !== 'open' || person === 'all') return false;
  const sender = w.proposedBy || w.fromId;
  if (sender !== w.fromId) return person === w.fromId;
  return (w.assigneeId === 'all' && person !== w.fromId) || person === w.assigneeId;
}

export function clearProposal(w: Wish): Wish {
  const item={...w};
  delete item.pendingReply;
  delete item.proposedBy;
  delete item.proposalDate;
  delete item.proposalTime;
  return item;
}

export function proposeTime(w: Wish, person: string, day: string, time: string): Wish {
  if (!wishTurn(w,person) || !validDateKey(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('부탁 내용과 시간을 다시 확인해 주세요.');
  return {...w, pendingReply:true, proposedBy:person, proposalDate:day, proposalTime:time,
    assigneeId:w.assigneeId==='all' ? person : w.assigneeId};
}

export function acceptProposal(w: Wish, person: string): Wish {
  if (!wishTurn(w,person)) throw new Error('답장할 가족을 확인해 주세요.');
  return {...clearProposal(w), status:'accepted',
    assigneeId:w.assigneeId==='all'?person:w.assigneeId,
    dueDate:w.proposalDate||wishDate(w), time:w.proposalDate?(w.proposalTime||''):(w.time||'')};
}

// A home preview must open the same request in the same order as the inbox.
export function inboxFor(wishes:Wish[], person:string):Wish[] {
  return wishes.filter(w=>person==='all'||w.assigneeId==='all'||w.fromId===person||w.assigneeId===person)
    .sort((a,b)=>Number(wishTurn(b,person))-Number(wishTurn(a,person)) ||
       Number(a.status==='done')-Number(b.status==='done') || b.createdAt.localeCompare(a.createdAt));
}
