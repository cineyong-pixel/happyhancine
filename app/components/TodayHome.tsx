'use client';

import { useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, DoorOpen, Heart, MessageCircle, Plus, Sparkles, Users } from 'lucide-react';
import type { FamilyState, Goal, Member } from '@/lib/types';
import { pointsFor } from '@/lib/data';
import type { ActivityEvent, ActivityTask } from '@/lib/wishes';
import { Avatar } from './Common';

type HomeView = 'today' | 'promises' | 'schedule' | 'wallet' | 'family' | 'porch';
type HomeSection = 'train' | 'wishes' | 'album' | 'settings' | 'money' | 'investments' | 'heart';

export interface TodayHomeProps {
  state: FamilyState;
  activityTasks: ActivityTask[];
  events: ActivityEvent[];
  today: string;
  active: string;
  saving: boolean;
  onSelectMember: (id: string) => void;
  onToggleTask: (task: ActivityTask) => void;
  onEditTask: (task: ActivityTask) => void;
  onAddTask: () => void;
  onAddWish: () => void;
  onOpenWish: (id: string) => void;
  onNavigate: (view: HomeView, section?: HomeSection) => void;
  onEditEvent: (event: ActivityEvent) => void;
  onGoalProgress: (goal: Goal) => void;
  onOpenGoals: () => void;
}

function finished(task: ActivityTask, today: string): boolean {
  return task.completions.includes(task.repeat === 'once' ? task.date : today);
}

function memberMatches(id: string, active: string): boolean {
  return active === 'all' || id === 'all' || id === active;
}

function dateLabel(date: string, today?: string): string {
  if (date === today) return '오늘';
  const pieces = date.split('-');
  return `${Number(pieces[1])}월 ${Number(pieces[2])}일`;
}

function displayName(state: FamilyState, id: string): string {
  return id === 'all' ? '우리 모두' : state.members.find(member => member.id === id)?.name || '가족';
}

/** Keep a parent's, a child's, and a shared promise visible when those records exist. */
function representativeTasks(tasks: ActivityTask[], state: FamilyState, today: string, active: string): ActivityTask[] {
  const sorted = [...tasks].sort((a, b) => Number(finished(a, today)) - Number(finished(b, today)) ||
    (a.repeat === 'once' ? a.date : today).localeCompare(b.repeat === 'once' ? b.date : today));
  if (active !== 'all' || sorted.length <= 3) return sorted.slice(0, 3);

  const selected: ActivityTask[] = [];
  const add = (task?: ActivityTask) => {
    if (task && !selected.some(item => item.id === task.id)) selected.push(task);
  };
  add(sorted.find(task => task.memberId === 'all'));
  add(sorted.find(task => state.members.some(member => member.id === task.memberId && member.role === 'child')));
  add(sorted.find(task => state.members.some(member => member.id === task.memberId && member.role === 'adult')));
  // Give another family member a place before filling with a single person's tasks.
  for (const task of sorted) {
    if (selected.length >= 3) break;
    if (!selected.some(item => item.memberId === task.memberId)) add(task);
  }
  for (const task of sorted) {
    if (selected.length >= 3) break;
    add(task);
  }
  return selected;
}

function Acorn({ size = 22, className = '' }: { size?: number; className?: string }) {
  return <img className={`mh-acorn ${className}`} src="/train/acorn.svg" width={size} height={size} alt="" aria-hidden="true" />;
}

function MemberPromise({ task, member, today, state, saving, onToggle, onEdit }: {
  task: ActivityTask; member?: Member; today: string; state: FamilyState; saving: boolean;
  onToggle: () => void; onEdit: () => void;
}) {
  const done = finished(task, today);
  const wish = task.sourceWishId ? state.wishes.find(item => item.id === task.sourceWishId) : undefined;
  const isOverdue = task.repeat === 'once' && task.date < today && !done;
  const frequency = isOverdue ? `${dateLabel(task.date)} 약속` : task.repeat === 'daily' ? '매일' : task.repeat === 'weekdays' ? '평일마다' : wish?.time || '오늘';
  return <li className={`mh-promise-row${done ? ' is-done' : ''}${task.memberId === 'all' ? ' is-together' : ''}`}>
    <span className="mh-promise-avatar" aria-hidden="true"><Avatar member={member} size={43} /></span>
    <button type="button" className="mh-promise-copy" onClick={onEdit} aria-label={`${task.title}, ${displayName(state, task.memberId)}의 약속 상세 보기`}>
      <span className="mh-promise-meta">
        <span>{displayName(state, task.memberId)}</span>
        <span className="mh-meta-dot" aria-hidden="true">·</span>
        <span>{frequency}</span>
        {task.points > 0 && task.memberId !== 'all' && <span className="mh-promise-points"><Acorn size={16} /><span>{done ? '+' : ''}{task.points}</span><span className="sr-only">도토리</span></span>}
      </span>
      <strong>{task.title}</strong>
      {wish && <span className="mh-linked-request">{displayName(state, wish.fromId)}의 부탁</span>}
    </button>
    <button type="button" className="mh-check" aria-label={`${displayName(state, task.memberId)}, ${task.title} ${done ? '완료 취소' : '완료하기'}`} aria-pressed={done} disabled={saving} onClick={onToggle}>
      <span className="mh-check-mark">{done && <Check size={19} strokeWidth={3} />}</span>
    </button>
  </li>;
}

export default function TodayHome({ state, activityTasks, events, today, active, saving, onSelectMember, onToggleTask, onEditTask, onAddTask, onAddWish, onOpenWish, onNavigate, onEditEvent, onGoalProgress, onOpenGoals }: TodayHomeProps) {
  const [walletMemberId, setWalletMemberId] = useState('');
  const chosenMember = state.members.find(member => member.id === active);
  const walletMember = state.members.find(member => member.id === (active === 'all' ? walletMemberId : active)) || state.members.find(member => member.role === 'child') || state.members[0];
  const personalPoints = walletMember ? pointsFor(state, walletMember.id, today) : 0;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const openWishes = state.wishes.filter(wish => wish.status === 'open' &&
    (active === 'all' || wish.assigneeId === active || wish.assigneeId === 'all' || wish.fromId === active))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = activityTasks.filter(task => {
    if (!memberMatches(task.memberId, active)) return false;
    if (task.repeat === 'once') return task.date === today || (task.date < today && !finished(task, today));
    if (task.date > today) return false;
    return task.repeat === 'daily' || (weekday !== 0 && weekday !== 6);
  });
  const visibleTasks = representativeTasks(tasks, state, today, active);
  const completed = tasks.filter(task => finished(task, today)).length;
  const remaining = tasks.length - completed;
  const upcoming = events.filter(event => event.date >= today && !event.wishCompleted &&
    memberMatches(event.memberId, active))
    .sort((a, b) => `${a.date}${a.time || '99:99'}`.localeCompare(`${b.date}${b.time || '99:99'}`));
  const goals = state.goals.filter(goal => memberMatches(goal.memberId, active));
  const goal = goals.find(item => item.memberId === 'all' && item.current < item.target) || goals.find(item => item.current < item.target) || goals[0];
  const latestMessage = [...state.messages].filter(message => active === 'all' || message.toId === 'all' || message.toId === active || message.fromId === active)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const personalRedemptions = walletMember ? state.redemptions.filter(item => item.memberId === walletMember.id && item.status !== 'cancelled') : [];
  const trip = [...personalRedemptions].filter(item => item.status !== 'given').sort((a, b) => b.date.localeCompare(a.date))[0];
  const recommendation = [...state.rewards].filter(reward => reward.cost > 0).sort((a, b) => a.cost - b.cost)[0];
  const rewardProgress = recommendation ? Math.min(100, Math.max(0, personalPoints / recommendation.cost * 100)) : 0;
  const dayText = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' }).format(new Date(`${today}T12:00:00+09:00`));
  const openReward = () => {
    if (walletMember) onSelectMember(walletMember.id);
    onNavigate('wallet', 'train');
  };

  return <div className="mh-home">
    <section className="mh-welcome" aria-labelledby="mh-home-title">
      <div className="mh-welcome-copy">
        <p className="mh-date">{dayText}</p>
        <h1 id="mh-home-title">오늘도, 함께해요.</h1>
        <p className="mh-family-name">{state.family.name}</p>
        <button type="button" className="mh-porch-button" onClick={() => onNavigate('porch')}><DoorOpen size={17} />우리집 현관<ChevronRight size={16} /></button>
      </div>
      <img className="mh-family-scene" src="/brand/mascot-scene.svg" width="520" height="300" alt="" aria-hidden="true" />
    </section>

    <div className="mh-member-bar" role="group" aria-label="가족별 오늘의 약속 보기">
      <button type="button" className={`mh-member${active === 'all' ? ' is-selected' : ''}`} aria-pressed={active === 'all'} onClick={() => onSelectMember('all')}>
        <span className="mh-member-portrait mh-everyone" aria-hidden="true"><Users size={25} strokeWidth={1.6} /></span><span>우리 모두</span>
      </button>
      {state.members.map(member => <button type="button" key={member.id} className={`mh-member${active === member.id ? ' is-selected' : ''}`} aria-pressed={active === member.id} onClick={() => onSelectMember(member.id)}>
        <span className="mh-member-portrait" aria-hidden="true"><Avatar member={member} size={47} /><span className="mh-member-mood">{member.mood}</span></span><span>{member.name}</span>
      </button>)}
    </div>

    {walletMember && <button type="button" className="mh-mobile-wallet" onClick={openReward} aria-label={`${walletMember.name}의 도토리 ${personalPoints.toLocaleString()}개, 보상기차 보기`}>
      <Acorn size={28} />
      <span className="mh-mobile-wallet-copy">
        <span className="mh-mobile-wallet-balance"><span>{walletMember.name} 도토리</span><strong>{personalPoints.toLocaleString()}개</strong></span>
        <span className="mh-mobile-wallet-status">{trip ? trip.status === 'preparing' ? '보상을 준비하고 있어요' : '신청한 보상이 있어요' : recommendation ? personalPoints >= recommendation.cost ? '지금 보상 신청 가능' : `추천 보상까지 ${Math.max(0, recommendation.cost - personalPoints)}개` : '보상을 함께 정해요'}</span>
      </span>
      <span className="mh-mobile-wallet-link">보상기차<ChevronRight size={17} /></span>
    </button>}

    <div className="mh-main-grid">
      <section className="mh-promises mh-surface" aria-labelledby="mh-promises-title">
        <div className="mh-section-heading">
          <div><span className="mh-eyebrow">{chosenMember ? `${chosenMember.name}도 함께` : state.members.some(member => member.role === 'adult') && state.members.some(member => member.role === 'child') ? '부모도 아이도, 같이' : '우리 가족, 함께'} </span><h2 id="mh-promises-title">우리집 약속이야기</h2></div>
          <button type="button" className="mh-icon-button" onClick={onAddTask} aria-label="새 약속 만들기"><Plus size={22} /></button>
        </div>

        {tasks.length > 0 ? <>
          <div className="mh-today-line"><span>오늘 지킬 약속</span><span>{remaining === 0 ? <><Check size={16} />모두 지켰어요</> : `${completed} / ${tasks.length}개 완료`}</span></div>
          <ul className="mh-promise-list">
            {visibleTasks.map(task => <MemberPromise key={task.id} task={task} member={state.members.find(member => member.id === task.memberId)} state={state} today={today} saving={saving} onToggle={() => onToggleTask(task)} onEdit={() => onEditTask(task)} />)}
          </ul>
          {tasks.length > visibleTasks.length && <button type="button" className="mh-all-promises" onClick={() => onNavigate('promises')}>오늘의 약속 {tasks.length}개 모두 보기<ChevronRight size={17} /></button>}
        </> : <div className="mh-empty-promises"><span className="mh-empty-heart" aria-hidden="true"><Heart size={29} strokeWidth={1.5} /></span><h3>작은 약속 하나, 함께할까요?</h3><p>우리 모두가 지킬 약속을 정해요.</p><button type="button" className="mh-primary" onClick={onAddTask}><Plus size={17} />첫 약속 만들기</button></div>}

        {openWishes.length > 0 && <div className="mh-request-preview">
          <button type="button" className="mh-request-main" onClick={() => onOpenWish(openWishes[0].id)}>
            <span className="mh-request-icon" aria-hidden="true"><MessageCircle size={20} /></span>
            <span className="mh-request-copy"><span className="mh-request-from">{displayName(state, openWishes[0].fromId)}의 부탁</span><strong>{openWishes[0].title}</strong></span>
            <span className="mh-request-action">{active !== 'all' && openWishes[0].fromId === active ? '보기' : '답장'}<ChevronRight size={14} /></span>
          </button>
          {openWishes.length > 1 && <button type="button" className="mh-other-requests" onClick={() => onNavigate('family', 'wishes')}>부탁 {openWishes.length}개 보기<ChevronRight size={15} /></button>}
        </div>}

        <div className="mh-promise-footer">
          <button type="button" className="mh-request-button" onClick={onAddWish}><MessageCircle size={18} />함께하고 싶어요</button>
          <button type="button" className="mh-text-button" onClick={() => onNavigate('promises')}>약속 모두<ChevronRight size={17} /></button>
        </div>
      </section>

      <section className="mh-reward" aria-labelledby="mh-reward-title">
        <div className="mh-reward-heading"><h2 id="mh-reward-title">도토리와 보상기차</h2><Sparkles size={19} aria-hidden="true" /></div>
        {walletMember ? <>
          <div className="mh-wallet-owner">
            <Avatar member={walletMember} size={29} />
            {active === 'all' ? <label className="mh-wallet-select"><span className="sr-only">도토리를 볼 가족</span><select value={walletMember.id} onChange={event => setWalletMemberId(event.target.value)}>{state.members.map(member => <option value={member.id} key={member.id}>{member.name}의 도토리</option>)}</select><ChevronDown size={15} aria-hidden="true" /></label> : <span>{walletMember.name}의 도토리</span>}
          </div>
          <div className="mh-wallet-scene"><div><div className="mh-balance"><Acorn size={34} /><strong>{personalPoints.toLocaleString()}</strong><span>개</span></div><p>지금 사용할 수 있어요</p></div><img className="mh-train-art" src={trip ? '/train/gift-train.svg' : '/train/acorn-train.svg'} width="360" height="160" alt="" aria-hidden="true" /></div>

          {trip ? <div className="mh-trip">
            <span className="mh-reward-kicker">{trip.status === 'preparing' ? trip.giverId ? `${displayName(state, trip.giverId)} · 보상 준비 중` : '가족이 보상을 준비하고 있어요' : '신청한 보상을 기다려요'}</span>
            <h3>{trip.title}</h3>
            <ol className="mh-trip-stops" aria-label="보상기차 진행 상태"><li className="is-passed"><span><Check size={13} /></span>신청</li><li className={trip.status === 'preparing' ? 'is-current' : ''}><span>{trip.status === 'preparing' ? <span className="mh-stop-dot" /> : null}</span>준비</li><li><span />전달</li></ol>
            <button type="button" className="mh-primary mh-reward-cta" onClick={openReward}>내 보상기차 보기</button>
          </div> : recommendation ? <div className="mh-reward-idea">
            <span className="mh-reward-kicker">이런 보상은 어때요?</span>
            <div className="mh-reward-name"><span aria-hidden="true">{recommendation.emoji || '🎁'}</span><h3>{recommendation.title}</h3></div>
            <div className="mh-reward-meter" role="progressbar" aria-label={`${walletMember.name}, ${recommendation.title}에 필요한 도토리`} aria-valuenow={Math.min(Math.max(0, personalPoints), recommendation.cost)} aria-valuemin={0} aria-valuemax={recommendation.cost}><span style={{ width: `${rewardProgress}%` }} /></div>
            <p className="mh-reward-needed">{personalPoints >= recommendation.cost ? <><Check size={15} />필요한 도토리 {recommendation.cost}개를 모았어요</> : <><strong>{Math.max(0, recommendation.cost - personalPoints)}개</strong> 더 모으면 신청할 수 있어요</>}</p>
            <button type="button" className="mh-primary mh-reward-cta" onClick={openReward}>보상 고르기</button>
          </div> : <div className="mh-reward-idea"><h3>어떤 보상이 기다리면 좋을까요?</h3><p>가족이 함께 정한 보상을 담아요.</p><button type="button" className="mh-primary mh-reward-cta" onClick={openReward}>보상 정하러 가기</button></div>}
        </> : <div className="mh-reward-idea"><h3>우리 가족부터 만나볼까요?</h3><p>가족을 등록하고 도토리를 모아요.</p><button type="button" className="mh-primary mh-reward-cta" onClick={() => onNavigate('family', 'settings')}>가족 설정</button></div>}
      </section>
    </div>

    <div className="mh-support-grid">
      <section className="mh-schedule mh-surface" aria-labelledby="mh-schedule-title">
        <div className="mh-section-heading"><div><span className="mh-eyebrow">우리의 시간을 맞춰요</span><h2 id="mh-schedule-title">다가오는 가족 일정</h2></div><button type="button" className="mh-icon-button" onClick={() => onNavigate('schedule')} aria-label="가족 달력 보기"><CalendarDays size={21} /></button></div>
        {upcoming.length ? <ul className="mh-event-list">{upcoming.slice(0, 3).map(event => <li key={event.id}><button type="button" className="mh-event" onClick={() => onEditEvent(event)}><span className={`mh-event-date${event.date === today ? ' is-today' : ''}`}><span>{event.date === today ? '오늘' : `${Number(event.date.slice(5, 7))}월`}</span><strong>{Number(event.date.slice(8, 10))}</strong></span><span className="mh-event-copy"><span>{event.time || '하루 종일'}<span aria-hidden="true"> · </span>{displayName(state, event.memberId)}</span><strong>{event.title}</strong></span><ChevronRight size={17} /></button></li>)}</ul> : <div className="mh-quiet-empty"><p>다가오는 일정이 아직 없어요.</p><span>함께할 시간을 달력에 담아보세요.</span></div>}
        <button type="button" className="mh-section-link" onClick={() => onNavigate('schedule')}>우리 가족 달력 열기</button>
      </section>

      <div className="mh-little-stories">
        <section className="mh-goal mh-surface" aria-labelledby="mh-goal-title">
          <div className="mh-goal-top"><span className="mh-goal-emoji" aria-hidden="true">{goal?.emoji || '🌱'}</span><h2 id="mh-goal-title">함께 키우는 목표</h2><button type="button" className="mh-icon-button" onClick={onOpenGoals} aria-label="목표 모두 보기"><ChevronRight size={20} /></button></div>
          {goal ? <><h3>{goal.title}</h3><div className="mh-goal-bottom"><span><strong>{goal.current.toLocaleString()}</strong> / {goal.target.toLocaleString()} {goal.unit}</span><button type="button" className="mh-goal-record" disabled={saving} onClick={() => onGoalProgress(goal)}>{goal.current >= goal.target ? '기록 보기' : '기록하기'}<Plus size={15} /></button></div><div className="mh-goal-meter" role="progressbar" aria-label={goal.title} aria-valuenow={Math.min(Math.max(0, goal.current), goal.target)} aria-valuemin={0} aria-valuemax={goal.target}><span style={{ width: `${goal.target ? Math.min(100, Math.max(0, goal.current / goal.target * 100)) : 0}%` }} /></div></> : <><p>우리 가족의 다음 꿈은 뭘까요?</p><button type="button" className="mh-text-button" onClick={onOpenGoals}>첫 목표 정하기</button></>}
        </section>
        <section className="mh-note" aria-labelledby="mh-note-title">
          <div className="mh-note-heading"><Heart size={18} aria-hidden="true" /><h2 id="mh-note-title">우리집에 모인 마음</h2></div>
          {latestMessage ? <><p className="mh-note-text">{latestMessage.text}</p><div className="mh-note-footer"><span><Avatar member={state.members.find(member => member.id === latestMessage.fromId)} size={24} />{displayName(state, latestMessage.fromId)}</span><button type="button" className="mh-text-button" onClick={() => onNavigate('family', 'heart')}>마음 나누기<ChevronRight size={16} /></button></div></> : <><p className="mh-note-text">오늘 전하고 싶은 말이 있나요?</p><button type="button" className="mh-text-button" onClick={() => onNavigate('family', 'heart')}>첫 마음 보내기</button></>}
        </section>
      </div>
    </div>

    <button type="button" className="mh-porch-strip" onClick={() => onNavigate('porch')}><img src="/porch/porch-lamp-compact.svg" width="75" height="66" alt="" aria-hidden="true" /><span><strong>우리집 현관에 들러볼까요?</strong><span>응원등과 다정한 엽서를 만나요.</span></span><ChevronRight size={21} /></button>
  </div>;
}
