'use client';

import { useState, type ReactNode } from 'react';
import { BookHeart, CalendarDays, Check, CheckCheck, Heart, MessageCircle, Plus, Sprout, Users } from 'lucide-react';
import type { FamilyState, Goal } from '@/lib/types';
import type { ActivityTask } from '@/lib/wishes';
import { todayTasks } from '@/lib/data';
import { Avatar } from './Common';

type Props = {
  state: FamilyState; tasks: ActivityTask[]; today: string; active: string; mode: string;
  onMode: (mode: string) => void; onAdd: () => void; onSchedule: () => void;
  renderTask: (task: ActivityTask) => ReactNode; renderGoal: (goal: Goal) => ReactNode; renderWishes: () => ReactNode;
};
function complete(t: ActivityTask, date: string) { return t.completions.includes(t.repeat === 'once' ? t.date : date); }
function dateText(date: string) { return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`; }

export default function PromiseStory({ state, tasks, today, active, mode, onMode, onAdd, onSchedule, renderTask, renderGoal, renderWishes }: Props) {
  const [range, setRange] = useState<'today' | 'all'>('today');
  const [historyCount, setHistoryCount] = useState(12);
  const belongs = (id: string) => active === 'all' || id === active || id === 'all';
  const visible = tasks.filter(t => belongs(t.memberId));
  const dueIds = new Set(todayTasks({ ...state, tasks }, today, active).map(t => t.id));
  const due = visible.filter(t => dueIds.has(t.id) || (t.repeat === 'once' && t.date < today && !complete(t, today)));
  const entries = (range === 'today' ? due : visible).sort((a, b) => Number(complete(a, today)) - Number(complete(b, today)) || a.date.localeCompare(b.date));
  const rules = visible.filter(t => t.kind === 'rule');
  const goals = state.goals.filter(g => belongs(g.memberId));
  const pending = state.wishes.filter(w => w.status === 'open' && (active === 'all' || w.fromId === active || w.assigneeId === active || w.assigneeId === 'all')).length;
  const history = visible.flatMap(t => [...new Set(t.completions)].filter(date => date <= today).map(date => ({ task: t, date }))).sort((a, b) => b.date.localeCompare(a.date));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - 6 + i);
    const key = date.toISOString().slice(0, 10);
    const daily = todayTasks({ ...state, tasks }, key, active);
    return { date: key, total: daily.length, done: daily.filter(task => complete(task, key)).length };
  });
  const weekTotal = week.reduce((sum, day) => sum + day.total, 0);
  const weekDone = week.reduce((sum, day) => sum + day.done, 0);
  const roles = [
    { role: 'child', title: '아이의 약속', caption: '하나씩, 내 힘으로 해봐요', icon: Sprout },
    { role: 'adult', title: '어른의 약속', caption: '엄마도 아빠도 함께 지켜요', icon: Heart },
    { role: 'all', title: '함께하는 약속', caption: '우리 가족 모두의 작은 실천', icon: Users },
  ];
  const tabs = [{ id: 'list', title: '약속', icon: Heart }, { id: 'wishes', title: '부탁함', icon: MessageCircle }, { id: 'history', title: '함께한 기록', icon: BookHeart }, { id: 'goals', title: '목표', icon: Sprout }, { id: 'rules', title: '규칙', icon: Users }];
  return <div className="ps-story">
    <header className="ps-heading"><div><span className="ps-kicker">작은 실천이 모이는 곳</span><h1>우리집 약속이야기</h1><p>아이도, 어른도. 함께 정하고 하나씩 지켜요.</p></div><button className="ps-calendar" onClick={onSchedule}><CalendarDays size={19}/><span>달력</span></button></header>
    <nav className="ps-tabs" aria-label="약속이야기 메뉴">{tabs.map(item => <button key={item.id} aria-current={mode === item.id ? 'page' : undefined} className={mode === item.id ? 'active' : ''} onClick={() => onMode(item.id)}><item.icon size={18}/>{item.title}{item.id === 'wishes' && pending > 0 && <span className="ps-count">{pending}</span>}</button>)}</nav>
    {mode === 'list' && <>
      <div className="ps-toolbar"><div className="ps-range" aria-label="약속 기간"><button className={range === 'today' ? 'active' : ''} aria-pressed={range === 'today'} onClick={() => setRange('today')}>오늘 할 약속</button><button className={range === 'all' ? 'active' : ''} aria-pressed={range === 'all'} onClick={() => setRange('all')}>전체</button></div><button className="ps-add" onClick={onAdd}><Plus size={18}/>약속 만들기</button></div>
      <div className="ps-groups">{roles.map(group => {
        const items = entries.filter(t => group.role === 'all' ? t.memberId === 'all' : state.members.find(m => m.id === t.memberId)?.role === group.role);
        if (!items.length) return null;
        return <section className={`ps-group ps-${group.role}`} key={group.role}><div className="ps-group-heading"><span className="ps-group-icon"><group.icon size={20}/></span><div><h2>{group.title}<span>{items.filter(t => complete(t, today)).length}/{items.length}</span></h2><p>{group.caption}</p></div><div className="ps-group-faces">{state.members.filter(m => group.role === 'all' || m.role === group.role).slice(0, 4).map(m => <Avatar member={m} size={32} key={m.id}/>)}</div></div><div>{items.map(t => <div key={t.id}>{renderTask(t)}</div>)}</div></section>;
      })}</div>
      {!entries.length && <div className="ps-empty"><img src="/brand/mascot-scene.svg" width="220" height="127" alt=""/><h2>{range === 'today' ? '오늘은 어떤 약속을 해볼까요?' : '우리집 첫 약속을 만들어요'}</h2><p>책 읽기, 먼저 인사하기처럼 작은 일부터 함께해요.</p><button className="ps-add" onClick={onAdd}><Plus size={18}/>약속 만들기</button>{range === 'today' && visible.some(t => t.kind !== 'rule') && <button className="ps-text-button" onClick={() => setRange('all')}>다른 날의 약속 보기</button>}</div>}
      <p className="ps-point-note"><img src="/train/acorn.svg" width="20" height="20" alt=""/>개인 약속은 정해둔 도토리를 모아요. 함께하는 약속은 가족의 기록으로 남아요.</p>
    </>}
    {mode === 'wishes' && <div className="ps-wishes">{renderWishes()}</div>}
    {mode === 'goals' && <><div className="ps-toolbar"><h2>함께 키우는 목표</h2><button className="ps-add" onClick={onAdd}><Plus size={18}/>목표 만들기</button></div><div className="full-goals-grid">{goals.map(g => <div key={g.id}>{renderGoal(g)}</div>)}</div>{!goals.length && <div className="ps-empty"><Sprout size={36}/><h2>우리의 다음 목표를 정해요</h2><p>책 한 권, 가족 산책 네 번. 함께 기록해요.</p><button className="ps-add" onClick={onAdd}><Plus size={18}/>목표 만들기</button></div>}</>}
    {mode === 'rules' && <><div className="ps-toolbar"><h2>서로를 위한 우리집 규칙</h2><button className="ps-add" onClick={onAdd}><Plus size={18}/>규칙 만들기</button></div><section className="ps-group ps-all">{rules.map(t => <div key={t.id}>{renderTask(t)}</div>)}{!rules.length && <div className="ps-empty"><Users size={36}/><h2>우리집만의 다정한 규칙</h2><p>식사할 때 휴대폰 쉬기처럼 함께 정해보세요.</p></div>}</section></>}
    {mode === 'history' && <section className="ps-history"><div className="ps-week"><div><span>최근 7일, 함께한 발걸음</span><strong>{weekDone}<small> / {weekTotal}개</small></strong><p>{weekTotal ? Math.round(weekDone / weekTotal * 100) : 0}%의 약속을 지켰어요.</p></div><ol aria-label="최근 7일 약속 기록">{week.map(day => <li key={day.date} aria-label={`${dateText(day.date)} 약속 ${day.total}개 중 ${day.done}개 완료`}><span>{day.done}<small>/{day.total}</small></span><div><i style={{height: `${day.total ? day.done / day.total * 100 : 0}%`}}/></div><small>{day.date.slice(5).replace('-', '.')}</small></li>)}</ol></div><div className="ps-history-intro"><span><CheckCheck size={24}/></span><div><h2>함께 지킨 약속 {history.length}개</h2><p>하나씩 해낸 순간이 우리집 이야기가 돼요.</p></div></div>{history.slice(0, historyCount).map(({ task, date }) => {
      const member = state.members.find(m => m.id === task.memberId);
      return <article className="ps-memory" key={`${task.id}-${date}`}><Avatar member={member} size={42}/><div><span>{date === today ? '오늘' : dateText(date)} · {member?.name || '가족 모두'}</span><h3>{task.title}</h3></div>{task.points > 0 && task.memberId !== 'all' ? <strong><img src="/train/acorn.svg" width="20" height="20" alt="도토리"/>+{task.points}</strong> : <span className="ps-memory-check"><Check size={18}/>함께했어요</span>}</article>;
    })}{!history.length && <div className="ps-empty"><BookHeart size={40}/><h2>첫 이야기를 기다려요</h2><p>약속을 지키면 이곳에 차곡차곡 남아요.</p></div>}{history.length > historyCount && <button className="ps-history-more" onClick={() => setHistoryCount(n => n + 12)}>이전 기록 더 보기</button>}</section>}
  </div>;
}
