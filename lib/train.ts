import type { FamilyState, Redemption } from './types';
import { pointsFor } from './data';

export type TrainStatus = Redemption['status'];
export type TrainMutationResult =
  | { ok: true; state: FamilyState; redemption: Redemption }
  | { ok: false; error: string };
export interface TrainRequestInput {
  id: string;
  date: string;
  rewardId: string;
  memberId: string;
  giverId: string;
}

const transitions: Record<TrainStatus, readonly TrainStatus[]> = {
  requested: ['preparing', 'cancelled'],
  preparing: ['given', 'cancelled'],
  given: [],
  cancelled: [],
};

export function canTransitionTrain(from: TrainStatus, to: TrainStatus): boolean {
  if (!Object.prototype.hasOwnProperty.call(transitions, from) || !Object.prototype.hasOwnProperty.call(transitions, to)) return false;
  return from === to || transitions[from].includes(to);
}

/** Uses supplied id/date and returns a new snapshot; no clocks, random values or writes. */
export function createTrainRequest(state: FamilyState, input: TrainRequestInput): TrainMutationResult {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(input.id) || state.redemptions.some(item => item.id === input.id)) {
    return { ok: false, error: '같은 기차를 다시 보낼 수 없어요. 화면을 확인해 주세요.' };
  }
  const date = new Date(`${input.date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) {
    return { ok: false, error: '기차를 보낼 날짜를 확인해 주세요.' };
  }
  const member = state.members.find(item => item.id === input.memberId);
  if (!member || member.id === 'all') return { ok: false, error: '기차를 보낼 가족을 골라 주세요.' };
  const giver = state.members.find(item => item.id === input.giverId);
  if (!giver || giver.role !== 'adult') return { ok: false, error: '선물을 준비해 줄 어른 가족을 골라 주세요.' };
  const reward = state.rewards.find(item => item.id === input.rewardId);
  if (!reward || !Number.isSafeInteger(reward.cost) || reward.cost < 1 || reward.cost > 1_000_000) {
    return { ok: false, error: '기차에 실을 선물을 다시 골라 주세요.' };
  }
  const available = pointsFor(state, member.id, input.date);
  if (available < reward.cost) {
    return { ok: false, error: `도토리 ${(reward.cost - available).toLocaleString('ko-KR')}개를 더 모으면 기차를 보낼 수 있어요.` };
  }
  // Title and cost are captured once. Later reward edits never alter this delivery.
  const redemption: Redemption = {
    id: input.id,
    rewardId: reward.id,
    title: reward.title,
    cost: reward.cost,
    memberId: member.id,
    giverId: giver.id,
    date: input.date,
    status: 'requested',
  };
  return { ok: true, state: { ...state, redemptions: [...state.redemptions, redemption] }, redemption };
}

/** Idempotent status changes keep the original reward/cost and retain cancelled history. */
export function transitionTrain(state: FamilyState, redemptionId: string, nextStatus: TrainStatus): TrainMutationResult {
  const redemption = state.redemptions.find(item => item.id === redemptionId);
  if (!redemption) return { ok: false, error: '이 기차의 기록을 찾을 수 없어요. 새로고침 후 확인해 주세요.' };
  if (!canTransitionTrain(redemption.status, nextStatus)) {
    return {
      ok: false,
      error: redemption.status === 'given' ? '이미 받은 선물은 취소하거나 다시 준비할 수 없어요.'
        : redemption.status === 'cancelled' ? '취소한 기차는 다시 출발할 수 없어요. 새 기차를 보내 주세요.'
          : '선물을 준비한 다음, 실제로 받았을 때 완료해 주세요.',
    };
  }
  if (redemption.status === nextStatus) return { ok: true, state, redemption };
  const updated: Redemption = { ...redemption, status: nextStatus };
  return { ok: true, state: { ...state, redemptions: state.redemptions.map(item => item.id === redemptionId ? updated : item) }, redemption: updated };
}
