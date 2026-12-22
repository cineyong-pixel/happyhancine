'use client';
import { Check,ChevronRight,Plus,CalendarDays,Heart,Clock3, BookOpen,TrainFront,PartyPopper,MapPin } from 'lucide-react';
import type {FamilyState,Member,Reward,Task} from '@/lib/types';
import {pointsFor} from '@/lib/data';
import {wishTurn, type ActivityTask, type ActivityEvent} from '@/lib/wishes';
import {Avatar,Progress} from './Common';
import {type Go} from './FamilyDirectory';
import {TaskIcon, getPartner,doneLabel} from './PromiseDetail';
type Props={state:FamilyState; tasks:ActivityTask[];events:ActivityEvent[];today:string;active:string;saving:boolean;go:Go;onAdd:()=>void;onOpen:(t:ActivityTask)=>void;onToggle:(t:ActivityTask)=>void;onSelect:(id:string)=>void;onGoals:()=>void;earned?:number};
function greeting(name:string){
 if(!name)return '오늘도, 안녕!';
 const c=(name.charCodeAt(name.length-1)-44032);
 return name+(c>=0&&c<=11171?(c%28?'아':'야'):'')+', 안녕!';
}
export function nextGoal(state:FamilyState,m?:Member){return state.rewards.find(r=>r.id===m?.rewardGoal)||state.rewards[0]}
function done(t:Task,day:string){return t.completions.includes(t.repeat==='once'?t.date:day)}
function Track({state,member,go,earned}:{state:FamilyState;member?:Member;go:()=>void;earned?:number}){
 const goal=nextGoal(state,member),balance=pointsFor(state,member?.id||'all');
 const ongoing=state.redemptions.find(r=>r.memberId===member?.id&&['preparing','requested'].includes(r.status));
 const title=ongoing?.title||goal?.title||'보상기차';
 const dest= /영화|시네마/.test(title)?'movie':/소풍|캠핑|여행/.test(title)?'picnic':/간식|아이스크림/.test(title)?'snack':'';
 const ratio=goal?Math.min(1,balance/goal.cost):.3;
 return <button className="mj-track" onClick={go}>
   <span className="mj-track-title"><b>{title}</b><strong><img src="/art/acorn.webp" alt="도토리"/>{balance.toLocaleString()}{goal&&!ongoing?' / '+goal.cost.toLocaleString():''}개</strong></span>
   <span className="mj-field" aria-hidden="true"><span className="mj-ridge"/>
    <span className="mj-railroad"/>
    <span className="mj-dest">{dest?<img src={'/art/'+dest+'.webp'} alt=""/>:<span>{goal?.emoji||'🎁'}</span>}</span>
    <span className="mj-loco" style={{left:(1+(ongoing?.status==='preparing'?22:ongoing?12:ratio*21))+'%'}}>
     <img src="/art/puff.webp" alt=""/><i/><i/><i/>
     {earned&&<span className="mj-flying"><img src="/art/acorn.webp" alt=""/>+{earned}</span>}
    </span>
   </span>
   <span className="mj-track-hint">{ongoing?ongoing.status==='preparing'?(state.members.find(m=>m.id===ongoing.giverId)?.name||'가족')+' · 선물 준비 중':'기차가 출발했어요!':!goal?'함께 선물 정하기':balance>=goal.cost?'도토리를 다 모았어! 출발할까?':(goal.cost-balance).toLocaleString()+'개만 더 모으면 출발!'}<ChevronRight size={20}/></span>
 </button>
}

export default function Daily({state,tasks,events,today,active,saving,go,onAdd,onOpen,onToggle,onSelect,onGoals,earned}:Props){
 const member=state.members.find(m=>m.id===active),wallet=member||state.members.find(m=>m.role==='child')||state.members[0];
 const daily=tasks.filter(t=>t.kind!=='rule'),task=daily.find(t=>!done(t,today));
 const count=daily.filter(t=>done(t,today)).length,partner=task&&getPartner(state,task),pal=partner&&state.members.find(m=>m.id===partner.memberId);
 const assignee=state.members.find(m=>m.id===task?.memberId);
 const goal=state.goals.find(g=>g.memberId==='all'||g.memberId===active);
 const next=events[0];
 const cover=state.photos.find(p=>p.id===state.story?.cover);
 const unread=state.wishes.find(w=>active==='all'?w.status==='open':wishTurn(w,active));
 const who=state.members.find(m=>m.id===unread?.fromId);
 return <div className="mj-daily">
  <div className="mj-greeting">
    <img src="/art/house.webp" alt=""/>
    <div><h1>{member?.role==='child'?greeting(member.name):member?member.name+', 안녕!':'우리 가족, 안녕!'}</h1>
    <button onClick={()=>go('porch')}>우리집 현관<ChevronRight size={18} strokeWidth={2.6}/></button></div>
  </div>
  <section className="mj-focus">
    <div className="mj-title"><h2>오늘의 약속</h2><span>{count} / {daily.length}</span></div>
    <Progress value={daily.length?count/daily.length*100:0} color="var(--coral)"/>
    {task?<article className="mj-mission" key={task.id}>
      <button className="mj-mission-head" onClick={()=>onOpen(task)}>
       <TaskIcon title={task.title}/><b>{task.title}</b>
       {task.points>0&&task.memberId!=='all'&&<strong><img src="/art/acorn.webp" alt="도토리"/>+{task.points}</strong>}
      </button>
      <div className="mj-buddy">
       <Avatar member={pal||assignee} size={38}/>
       <span>{pal&&partner?(done(partner,today)?pal.name+(/읽어/.test(partner.title)?((pal.name.charCodeAt(pal.name.length-1)-44032)%28===0?'가':'이')+' 읽어줬어요':' · 약속을 지켰어요!'):pal.name+' · '+partner.title):task.memberId==='all'?'우리 가족이 함께해요':!member?assignee?.name+'의 약속':task.sourceWishId?'가족의 부탁이에요':task.repeat==='daily'?'매일 조금씩, 오늘도 해봐요':task.repeat==='weekdays'?'평일마다 지켜요':'오늘 한번 해봐요'}</span>
       {partner&&done(partner,today)&&<i><Check size={16} strokeWidth={3.6}/></i>}
      </div>
      <button className="mj-do" disabled={saving} onClick={()=>onToggle(task)}><Check size={24} strokeWidth={3.4}/>{doneLabel(task.title)}</button>
    </article>:<article className="mj-done">
      <img src={count?'/art/reading.webp':'/art/family.webp'} alt=""/>
      <div><b>{count?'오늘 약속을 다 지켰어!':'첫 약속을 정해 볼까?'}</b>
      <button className="mj-do" onClick={count?()=>go('promises'):onAdd}>{count?'약속 기록 보기':'약속 만들기'}</button></div>
    </article>}
  </section>
  <Track state={state} member={wallet} go={()=>{onSelect(wallet.id);go('wallet','train')}} earned={earned}/>
  <aside className="mj-side">
    <button className="mj-diary" onClick={()=>go('family','album')}>
      <span className="mj-title"><b>우리 가족 이야기</b><ChevronRight/></span>
      <span className="mj-frame"><img src={cover?.url||'/art/room.webp'} alt={cover?.caption||'우리집 미니룸'}/></span>
      <span className="mj-diary-info"><span className="mj-orbit">{state.members.slice(0,6).map(m=><Avatar key={m.id} member={m} size={36}/>)}</span><span className="mj-caption">{cover?.caption||'추억 앨범 열기'}</span></span>
    </button>
    <div className="mj-home-info">
     <button onClick={()=>go('schedule')}><img src="/art/calendar.webp" alt=""/><span><b>가족 일정</b><small>{next?(next.date===today?'오늘':next.date.slice(5).replace('-','/'))+' '+next.time+' · '+next.title:'함께할 시간을 정해요'}</small></span><ChevronRight/></button>
     {unread&&<button onClick={()=>go('promises','wishes')}><img src="/art/wish.webp" alt=""/><span><b>부탁함</b><small>{who?.name} · {unread.title}</small></span><ChevronRight/></button>}
     {goal&&<button onClick={onGoals}><img src="/art/letter2.webp" alt=""/><span><b>함께 키우는 목표</b><small>{goal.title} · {goal.current}/{goal.target}{goal.unit}</small></span><ChevronRight/></button>}
    </div>
  </aside>
 </div>
}
