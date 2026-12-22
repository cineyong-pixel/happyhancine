import type { FamilyState, Task } from './types';

export const AVATARS = ['bear', 'rabbit', 'squirrel','chick','dog','panda','fox','cat','koala'];
export const MOODS = ['😊', '🥰', '😌', '😴', '😔', '😤', '🤩', '🤗'];

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

export function koreaDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}-${parts.find(p => p.type === 'day')!.value}`;
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function makeEmptyState(familyName = '우리 가족'): FamilyState {
  return {
    schemaVersion: 1,
    family: { name: familyName, motto: '작은 약속이 모여, 다정한 우리집.' },
    members: [
      { id: 'dad', name: '아빠', role: 'adult', avatar: 'rabbit', birthday: '', mood: '😊' },
      { id: 'mom', name: '엄마', role: 'adult', avatar: 'bear', birthday: '', mood: '🥰' },
      { id: 'kid1', name: '첫째', role: 'child', avatar: 'squirrel', birthday: '', mood: '🤩' },
      { id: 'kid2', name: '둘째', role: 'child', avatar: 'chick', birthday: '', mood: '😊' },
    ],
    tasks: [], goals: [], events: [], transactions: [], redemptions: [], messages: [], wishes: [], photos: [], investments: [],
    rewards: [
      { id: 'reward-1', title: '함께 영화 보기', cost: 30, emoji: '🍿' },
      { id: 'reward-2', title: '가족 소풍 가기', cost: 50, emoji: '🧺' },
      { id: 'reward-3', title: '간식 고르기', cost: 15, emoji: '🍦' },
    ],
  };
}

export function makeDemoState(today: string = koreaDate()): FamilyState {
  const state = makeEmptyState('다정한 우리집');
  const yesterday = shiftDate(today, -1);
  const lastWeek = shiftDate(today, -7);
  const tomorrow = shiftDate(today, 1);
  const [dad,mom,child,little] = state.members;
  state.members = [{...child,name:'태호',rewardGoal:'reward-1'},dad,mom,{...little,name:'동생'}];
  state.rewards[0].title = '아빠랑 영화 보기';
  state.tasks = [
    { id:'task-1',pairId:'books',title:'책 10분 읽기',memberId:'kid1',kind:'promise',date:lastWeek,repeat:'daily',points:10,completions:[yesterday] },
    { id:'task-2',title:'내 방 정리하기',memberId:'kid1',kind:'promise',date:today,repeat:'daily',points:5,completions:[] },
    { id:'task-3',title:'양치하기',memberId:'kid1',kind:'promise',date:lastWeek,repeat:'daily',points:5,completions:[yesterday,today] },
    { id:'task-4',pairId:'books',title:'자기 전 책 읽어주기',memberId:'dad',kind:'promise',date:lastWeek,repeat:'daily',points:0,completions:[today] },
    { id:'task-5',title:'잠들기 전 안아주기',memberId:'mom',kind:'promise',date:today,repeat:'daily',points:0,completions:[] },
    { id:'task-6',title:'장난감 정리하기',memberId:'kid2',kind:'task',date:today,repeat:'daily',points:5,completions:[] },
    { id:'rule-1',title:'식사할 때는 휴대폰 쉬기',memberId:'all',kind:'rule',date:lastWeek,repeat:'daily',points:0,completions:[yesterday] },
  ];
  state.goals = [
    { id: 'goal-1', title: '우리 가족 함께 산책하기', memberId: 'all', target: 10, current: 6, unit: '번', emoji: '🌿', dueDate: shiftDate(today, 20) },
    { id: 'goal-2', title: '이번 달 책 5권 읽기', memberId: 'kid1', target: 5, current: 3, unit: '권', emoji: '📚', dueDate: shiftDate(today, 14) },
  ];
  state.events = [
    { id: 'event-1', title: '우리 가족 저녁 식사', date: today, time: '19:00', endTime: '20:00', memberId: 'all', note: '오늘 있었던 재미있는 일 하나씩 이야기해요.' },
    { id: 'event-2', title: '동네 한 바퀴 산책', date: tomorrow, time: '18:30', endTime: '19:00', memberId: 'all', note: '편한 운동화 챙기기' },
    { id: 'event-3', title: '도서관 가는 날', date: shiftDate(today, 3), time: '11:00', endTime: '12:00', memberId: 'kid1', note: '읽었던 책 반납하기' },
  ];
  state.transactions = [
    { id: 'tx-1', memberId: 'kid1', type: 'income', amount: 30000, note: '이번 주 용돈', date: lastWeek },
    { id: 'tx-2', memberId: 'kid1', type: 'expense', amount: 4500, note: '문구점에서 노트', date: yesterday },
    { id: 'tx-3', memberId: 'kid1', type: 'saving', amount: 10000, note: '사고 싶은 책을 위해', date: today },
    { id: 'tx-4', memberId: 'kid2', type: 'income', amount: 20000, note: '이번 주 용돈', date: lastWeek },
    { id: 'tx-5', memberId: 'kid2', type: 'saving', amount: 5000, note: '차곡차곡 저금', date: yesterday },
  ];
  state.messages = [
    { id: 'message-1', fromId: 'mom', toId: 'all', text: '오늘도 각자의 자리에서 수고했어. 저녁에 맛있는 거 먹자 💛', kind: 'message', createdAt: `${today}T08:30:00+09:00` },
    { id: 'message-2', fromId: 'kid1', toId: 'dad', text: '아침에 데려다줘서 고마워요!', kind: 'love', createdAt: `${today}T08:45:00+09:00` },
  ];
  state.wishes = [
    { id: 'wish-1', fromId: 'kid1', title: '같이 자전거 타요', assigneeId: 'dad', status: 'open', createdAt: `${today}T09:00:00+09:00`, dueDate: '', pendingReply:true, proposedBy:'dad', proposalDate:shiftDate(today,2), proposalTime:'15:00' },
    { id: 'wish-2', fromId: 'mom', title: '오는 길에 우유 사다 주세요', assigneeId: 'dad', status: 'open', createdAt: `${today}T15:30:00+09:00`, dueDate: today, time: '18:00' },
  ];
  state.investments = [{ id: 'investment-1', title: '가족 투자 공부 기록', invested: 100000, current: 102000, date: lastWeek, note: '직접 입력하는 예시 기록이에요.' }];
  return state;
}

export function todayTasks(state: FamilyState, date: string, memberId = 'all'): Task[] {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return state.tasks.filter(task => {
    if (memberId !== 'all' && task.memberId !== memberId && task.memberId !== 'all') return false;
    if (task.repeat === 'once') return task.date === date;
    if (task.date > date) return false;
    return task.repeat === 'daily' || (weekday !== 0 && weekday !== 6);
  });
}

// A reversal marks the original debit. It never creates a second credit.
export function returnedAcorns(state: FamilyState, memberId: string): number {
  return (state.acornReturns ?? []).reduce((sum, entry) =>
    !entry.undone && (memberId === 'all' || memberId === entry.memberId) ? sum + entry.amount : sum, 0);
}

export function pointsFor(state: FamilyState, memberId: string, asOfDate: string = koreaDate()): number {
  const today = asOfDate;
  const earned = state.tasks
    .filter(task => task.memberId !== 'all' && (memberId === 'all' || task.memberId === memberId))
    .reduce((sum, task) => {
      const dates = [...new Set(task.completions)].filter(date => {
        if (date > today || date < task.date) return false;
        if (task.repeat === 'once') return date === task.date;
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
        return task.repeat === 'daily' || (weekday !== 0 && weekday !== 6);
      });
      return sum + Math.min(dates.length, task.repeat === 'once' ? 1 : Infinity) * task.points;
    }, 0);
  const spent = state.redemptions
    .filter(item => item.status !== 'cancelled' && (memberId === 'all' || item.memberId === memberId))
    .reduce((sum, item) => sum + item.cost, 0);
  return earned - spent - returnedAcorns(state, memberId);
}

export function moneyFor(state: FamilyState, memberId: string): { balance: number; saved: number } {
  return state.transactions.filter(item => memberId === 'all' || item.memberId === memberId).reduce((totals, item) => {
    if (item.type === 'income') totals.balance += item.amount;
    if (item.type === 'expense') totals.balance -= item.amount;
    if (item.type === 'saving') { totals.balance -= item.amount; totals.saved += item.amount; }
    if (item.type === 'withdraw') { totals.balance += item.amount; totals.saved -= item.amount; }
    return totals;
  }, { balance: 0, saved: 0 });
}
