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
  const removeSchedule = nextStatus === 'cancelled' && redemption.eventId;
  if (removeSchedule) delete updated.eventId;
  return { ok: true, state: { ...state,
    events: removeSchedule ? state.events.filter(event => event.id !== removeSchedule) : state.events,
    redemptions: state.redemptions.map(item => item.id === redemptionId ? updated : item) }, redemption: updated };
}

/** A giver's reply, the preparation step and its calendar entry save atomically. */
export function prepareTrain(state: FamilyState, redemptionId: string, input: {
  giverId: string; reply: string; date: string; time: string; eventId: string;
}): TrainMutationResult {
  const original = state.redemptions.find(r => r.id === redemptionId);
  if (!original) return {ok:false, error:'기차가 돌아왔어요. 소식을 다시 확인해 주세요.'};
  const adult = state.members.find(m => m.role === 'adult' && m.id === input.giverId);
  const designated = state.members.find(m => m.role === 'adult' && m.id === original.giverId);
  if (!adult || (designated && designated.id !== adult.id)) return {ok:false, error:'이 선물을 준비할 어른의 프로필에서 답장을 남겨 주세요.'};
  if (input.time && (!input.date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))) return {ok:false,error:'함께할 날짜와 시간을 확인해 주세요.'};
  if (input.date && (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date)) || new Date(input.date).toISOString().slice(0,10) !== input.date)) return {ok:false,error:'함께할 날짜를 확인해 주세요.'};
  if (input.reply.trim().length>180) return {ok:false,error:'답장은 180자까지 남길 수 있어요.'};
  const result = transitionTrain(state,redemptionId,'preparing');
  if (!result.ok) return result;
  const previous = state.events.find(e => e.id === original.eventId);
  const eventId = previous?.id ?? input.eventId;
  if (input.date && !previous && (!/^[a-zA-Z0-9_-]{1,80}$/.test(eventId) || state.events.some(e=>e.id===eventId))) return {ok:false,error:'새 일정 번호를 준비하고 있어요. 다시 저장해 주세요.'};
  const reply = input.reply.trim();
  const updated = {...result.redemption,giverId:adult.id,reply,eventId:input.date?eventId:undefined};
  const recipient = state.members.find(m=>m.id===original.memberId);
  const events = previous ? state.events.filter(e=>e.id!==eventId) : [...state.events];
  if (input.date) events.push({
    id:eventId, title:previous?.title ?? original.title, memberId:previous?.memberId ?? 'all', date:input.date,
    time:input.time, endTime:previous?.time===input.time ? previous.endTime : '',
    note:previous?.note ?? [(recipient?.name||"가족")+"의 보상기차","함께할 가족 " + adult.name].join(' · '),
  });
  return {ok:true, redemption:updated, state:{...state,events,redemptions:state.redemptions.map(item=>item.id===redemptionId?updated:item)}};
}
