import { storySchema } from './story-schema';
import { z } from 'zod';
import type { FamilyState } from './types';
import { koreaDate, moneyFor, pointsFor } from './data';

const id = z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);
const title = z.string().trim().min(1).max(160);
const text = z.string().max(3000);
export const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const date = z.string().refine(value => { try { return isDate(value); } catch { return false; } }, '날짜를 확인해 주세요.');
const optionalDate = z.union([z.literal(''), date]);
const time = z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]);
const timestamp = z.string().max(48).refine(value => /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)), '시간 형식이 올바르지 않아요.');
const money = z.number().int().min(0).max(1_000_000_000_000);
const count = z.number().int().min(0).max(1_000_000_000);
const small = z.string().max(64);

export const familyStateSchema = z.object({
  schemaVersion: z.literal(1),
  story: storySchema.optional(),
  family: z.object({ name: z.string().trim().min(1).max(60), motto: z.string().max(200) }).strict(),
  members: z.array(z.object({ id, name: z.string().trim().min(1).max(40), role: z.enum(['adult', 'child']), avatar: z.string().min(1).max(128), birthday: optionalDate, mood: small, rewardGoal: id.optional() }).strict()).min(1).max(16),
  tasks: z.array(z.object({ id, title, memberId: id, kind: z.enum(['task', 'promise', 'rule']), date, repeat: z.enum(['once', 'daily', 'weekdays']), points: z.number().int().min(0).max(10000), pairId: id.optional(), completions: z.array(date).max(4000) }).strict()).max(1500),
  goals: z.array(z.object({ id, title, memberId: id, target: count.refine(v => v > 0), current: count, unit: z.string().min(1).max(20), emoji: small, dueDate: optionalDate }).strict()).max(500),
  events: z.array(z.object({ id, title, date, time, endTime: time, memberId: id, note: text }).strict()).max(3000),
  transactions: z.array(z.object({ id, memberId: id, type: z.enum(['income', 'expense', 'saving', 'withdraw']), amount: money.refine(v => v > 0), note: z.string().max(300), date }).strict()).max(5000),
  rewards: z.array(z.object({ id, title, cost: z.number().int().min(1).max(1_000_000), emoji: small }).strict()).max(200),
  redemptions: z.array(z.object({ id, rewardId: id, title, cost: z.number().int().min(1).max(1_000_000), memberId: id, date, status: z.enum(['requested', 'preparing', 'given', 'cancelled']), reply: z.string().max(180).optional(), eventId: id.optional(), giverId: id.optional() }).strict()).max(3000),
  acornReturns: z.array(z.object({
    id, memberId: id, byId: id, amount: z.number().int().min(1).max(1_000_000),
    reason: z.string().trim().min(1).max(100), date,
    undone: z.object({ byId: id, date }).strict().optional(),
  }).strict()).max(3000).optional(),
  messages: z.array(z.object({ id, fromId: id, toId: id, text: z.string().trim().min(1).max(3000), kind: z.enum(['message', 'love']), createdAt: timestamp }).strict()).max(5000),
  wishes: z.array(z.object({ id, fromId: id, title, assigneeId: id, status: z.enum(['open', 'accepted', 'done']), createdAt: timestamp, proposedBy: id.optional(), pendingReply: z.boolean().optional(), proposalDate: optionalDate.optional(), proposalTime: time.optional(), dueDate: optionalDate.optional(), time: time.optional() }).strict().refine(wish => !wish.time || wish.dueDate !== '', { message: '시간을 정하려면 부탁 날짜도 골라 주세요.', path: ['time'] })).max(1000),
  photos: z.array(z.object({ id, url: z.string().regex(/^\/api\/photos\/[a-zA-Z0-9_-]{1,80}$/), caption: z.string().max(500), date, memberId: id }).strict()).max(1000),
  investments: z.array(z.object({ id, title, invested: money, current: money, date, note: text }).strict()).max(1000),
}).strict();

export const stateUpdateSchema = z.object({ state: familyStateSchema, version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1) }).strict();

export function validateRelationships(state: FamilyState): string | null {
  const today = koreaDate();
  const members = new Set(state.members.map(member => member.id));
  if (members.has('all')) return '가족 구성원의 이름표가 올바르지 않아요.';
  const reference = (value: string) => value === 'all' || members.has(value);
  for (const key of ['members', 'tasks', 'goals', 'events', 'transactions', 'rewards', 'redemptions', 'messages', 'wishes', 'photos', 'investments'] as const) {
    if (new Set(state[key].map(item => item.id)).size !== state[key].length) return '같은 기록이 중복되어 있어요.';
  }
  for (const item of [...state.tasks, ...state.goals, ...state.events, ...state.transactions, ...state.redemptions, ...state.photos]) {
    if (!reference(item.memberId)) return '기록에 연결된 가족 구성원을 확인해 주세요.';
  }
  for (const item of state.messages) {
    if (!members.has(item.fromId) || !reference(item.toId)) return '메시지를 보낸 가족과 받는 가족을 확인해 주세요.';
  }
  for (const item of state.wishes) {
    if (!members.has(item.fromId) || !reference(item.assigneeId)) return '부탁에 연결된 가족 구성원을 확인해 주세요.';
  }
  const rewardIds = new Set(state.rewards.map(item => item.id));
  for (const item of state.redemptions) {
    if (!rewardIds.has(item.rewardId)) return '이미 신청한 선물은 선물 목록에 남겨 주세요.';
    if (item.giverId !== undefined && !members.has(item.giverId)) return '선물을 준비해 줄 가족을 확인해 주세요.';
  }
  const returnIds = new Set<string>();
  for (const item of state.acornReturns ?? []) {
    if (returnIds.has(item.id)) return '도토리 회수 기록이 중복되어 있어요.';
    returnIds.add(item.id);
    // Existing receipts survive a later profile role change, like gift records.
    if (!members.has(item.memberId) || !members.has(item.byId) ||
        (item.undone && !members.has(item.undone.byId))) return '도토리 회수 기록의 가족을 확인해 주세요.';
    if (item.date > today || (item.undone && (item.undone.date < item.date || item.undone.date > today))) {
      return '도토리 회수 날짜를 확인해 주세요.';
    }
  }
  for (const task of state.tasks) {
    if (new Set(task.completions).size !== task.completions.length) return '같은 날의 완료 기록이 중복되어 있어요.';
    for (const day of task.completions) {
      if (day > today || day < task.date || (task.repeat === 'once' && day !== task.date)) return '완료일과 약속 날짜를 확인해 주세요.';
      const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
      if (task.repeat === 'weekdays' && (weekday === 0 || weekday === 6)) return '평일 약속의 완료일을 확인해 주세요.';
    }
  }
  for (const event of state.events) {
    if (event.endTime && (!event.time || event.endTime < event.time)) return '일정의 시작·종료 시간을 확인해 주세요.';
  }
  for (const memberId of [...members, 'all']) {
    if (pointsFor(state, memberId, today) < 0) return '도토리가 부족해요. 선물 신청과 회수 내역을 확인해 주세요.';
    const wallet = moneyFor(state, memberId);
    if (wallet.balance < 0 || wallet.saved < 0) return '지갑 잔액 또는 저금한 금액이 부족해요.';
    if (!Number.isSafeInteger(wallet.balance) || !Number.isSafeInteger(wallet.saved)) return '지갑 금액이 기록 가능한 범위를 넘었어요.';
  }
  // The family wallet is a distinct ledger even while the aggregate UI includes everyone.
  const familyWallet = moneyFor({ ...state, transactions: state.transactions.filter(item => item.memberId === 'all') }, 'all');
  if (familyWallet.balance < 0 || familyWallet.saved < 0) return '가족 공동 지갑의 잔액이 부족해요.';
  return null;
}
