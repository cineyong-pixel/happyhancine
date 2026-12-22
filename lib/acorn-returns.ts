import type { AcornReturn, FamilyState } from './types';
import { koreaDate, pointsFor } from './data';

export type ReturnChange =
  | { type: 'take'; id: string; byId: string; memberId: string; amount: number; reason: string }
  | { type: 'restore'; id: string; byId: string };

type Result = { ok: true; state: FamilyState; receipt: AcornReturn } | { ok: false; error: string };

export function changeAcorns(state: FamilyState, change: ReturnChange): Result {
  const actor = state.members.find(m => m.id === change.byId);
  if (!actor || actor.role !== 'adult' || actor.id === 'all') {
    return { ok: false, error: '도토리를 관리할 어른 가족을 선택해 주세요.' };
  }
  const records = state.acornReturns ?? [];
  const existing = records.find(r => r.id === change.id);
  const date = koreaDate();
  if (change.type === 'restore') {
    if (!existing || existing.undone) return { ok: false, error: '이미 돌려줬거나 내역이 변경됐어요.' };
    const receipt = { ...existing, undone: { byId: actor.id, date } };
    const next = records.map(r => r.id === existing.id ? receipt : r);
    return { ok: true, receipt, state: { ...state, acornReturns: next } };
  }
  if (existing || !/^[a-zA-Z0-9_-]{1,80}$/.test(change.id)) {
    return { ok: false, error: '같은 내역으로 다시 회수할 수 없어요.' };
  }
  if (records.length >= 3000) return { ok: false, error: '도토리 회수 기록이 가득 찼어요.' };
  const { memberId, amount } = change;
  if (memberId === 'all' || !state.members.some(m => m.id === memberId)) {
    return { ok: false, error: '도토리를 회수할 가족 한 명을 골라 주세요.' };
  }
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000 || amount > pointsFor(state, memberId, date)) {
    return { ok: false, error: '남은 도토리 안에서 회수할 개수를 다시 확인해 주세요.' };
  }
  const reason = change.reason.trim();
  if (!reason || reason.length > 100) return { ok: false, error: '회수하는 이유를 100자 이내로 적어 주세요.' };
  const receipt = { id: change.id, byId: actor.id, memberId, amount, reason, date };
  return { ok: true, receipt, state: { ...state, acornReturns: [...records, receipt] } };
}
