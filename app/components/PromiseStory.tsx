'use client';
import {useState, type ReactNode} from 'react';
import {CalendarDays,Check,ChevronLeft,ChevronRight,ClipboardCheck,Heart,Plus,BookOpen,Target,ShieldCheck,Mail} from 'lucide-react';
import type {FamilyState, Goal, Wish} from '@/lib/types';
import {todayTasks} from '@/lib/data';
import {wishTurn, type ActivityTask} from '@/lib/wishes';
import {Avatar} from './Common';
import PromiseHistory from './PromiseHistory';
import {Acorns,canCheck,isFinished,getPartner,TaskIcon} from './PromiseDetail';
import RequestInbox from './RequestInbox';

type Props = {
  state: FamilyState; tasks: ActivityTask[]; today: string; active: string; mode: PromiseMode; calendar:ReactNode;
  onMode: (mode: PromiseMode) => void; onAdd: () => void;
  renderTask?: (task: ActivityTask) => ReactNode; renderGoal: (goal: Goal) => ReactNode; renderWishes?: () => ReactNode;
  onDetail: (task:ActivityTask)=>void; onToggle:(task:ActivityTask)=>void; saving?:boolean;
  onAddWish:()=>void; onOpenWish:(id:string)=>void; onSaveWish:(updated:Wish)=>Promise<boolean>;
};
function shift(day:string,amount:number){
  const date=new Date(day+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
const pretty=(day:string)=>Number(day.slice(5,7))+'월 '+Number(day.slice(8))+'일';
const labels=['월','화','수','목','금','토','일'];
const modes=[
  ['list','약속',Heart], ['history','기록',BookOpen], ['goals','목표',Target],
  ['rules','규칙',ShieldCheck], ['wishes','부탁함',Mail], ['calendar','달력',CalendarDays]
] as const;
export type PromiseMode=typeof modes[number][0];
export function promiseMode(value?:string):PromiseMode{
  return modes.find(([key])=>key===value)?.[0]??'list';
}

function PromiseMenu({mode,onMode,pending}:{mode:PromiseMode;onMode:Props['onMode'];pending:number}){
  return <nav className="mp-tools" aria-label="약속 메뉴">
    {modes.map(([key,label,Icon])=><button key={key} type="button" className={'mp-nav-'+key}
      aria-current={key===mode?'page':undefined}
      aria-label={key==='wishes'&&pending?label+', 답장할 부탁 '+pending+'개':label}
      onClick={()=>{if(mode!==key)onMode(key);else window.scrollTo({top:0,behavior:'instant'})}}>
      <span className="mp-nav-icon"><Icon aria-hidden="true" size={26} strokeWidth={2.25}/>
        {key==='wishes'&&mode!=='wishes'&&pending>0&&<i aria-hidden="true">{pending>99?'99+':pending}</i>}
      </span>
      <span>{label}</span>
    </button>)}
  </nav>;
}

function PromiseList({state,tasks,today,active,onDetail,onToggle,saving,onAdd,onMode}:Props){
  const [day,setDay]=useState(today);
  const [allDates,setAllDates]=useState(false);
  const [filter,setFilter]=useState(0);
  const start=(new Date(day+'T12:00:00Z').getUTCDay()+6)%7;
  const week=labels.map((_,i)=>shift(day,i-start));
  const current=state.members.find(m=>m.id===active);
  const name=(id?:string)=>state.members.find(m=>m.id===id)?.name??'가족';
  const wishById=new Map(state.wishes.map(w=>[w.id,w]));
  const entries=new Set(todayTasks({...state,tasks},day,'all').map(t=>t.id));
  const isShared=(task:ActivityTask)=>task.memberId==='all'||!!task.pairId||!!task.sourceWishId;
  const visible=tasks.filter(t=>{
    if(t.kind==="rule")return false;
    const from=t.sourceWishId?wishById.get(t.sourceWishId)?.fromId:undefined;
    if(active!=='all'&&active!==t.memberId&&t.memberId!=='all'&&active!==from)return false;
    if(filter===1&&(t.memberId==='all'||(active!=='all'&&t.memberId!==active)))return false;
    if(filter===2&&!isShared(t))return false;
    if(allDates)return true;
    return entries.has(t.id)||(day===today&&t.repeat==='once'&&t.date<today&&!isFinished(t,today));
  });
  const completed=visible.filter(t=>isFinished(t,day));
  const doneCount=completed.length;
  const facts=new Map(state.tasks.map(t=>[t.id,t]));
  const partners=active==='all'?[]:visible.map(t=>getPartner(state,t)).filter((t):t is NonNullable<typeof t>=>!!t&&!isFinished(t,day)&&facts.has(t.id)&&!visible.some(a=>a.id===t.id));
  const main=visible.filter(t=>!isFinished(t,day)).sort((a,b)=>a.date.localeCompare(b.date));
  const check=(task:ActivityTask,paired=false)=>{
    const complete=isFinished(task,day);
    const allow=day===today&&canCheck(task,today);
    return <button className={'mp-verify'+(paired?' is-side':'')} aria-label={task.title+(complete?' 완료 취소':' 완료')} aria-pressed={complete} disabled={!allow||saving} onClick={()=>onToggle(task)}>
      <span>{complete&&<Check size={17} strokeWidth={3.5}/>}</span>
    </button>
  };
  function meta(task:ActivityTask){
    const partner=getPartner(state,task);
    const owner=task.memberId==='all'?'우리 가족':name(task.memberId);
    const prefix=active==='all'||task.memberId!==active?owner+' · ':'';
    const wish=task.sourceWishId && wishById.get(task.sourceWishId);
    const overdue=task.repeat==='once'&&task.date<day&&!isFinished(task,day);
    if(isFinished(task,day))return prefix+'완료';
    if(overdue)return prefix+pretty(task.date)+' 약속';
    if(allDates)return prefix+(task.repeat==='once'?pretty(task.date):task.repeat==='daily'?'매일':'평일');
    if(wish)return prefix+name(wish.fromId)+'의 부탁'+(wish.time?' · '+wish.time:'');
    if(partner)return prefix+name(partner.memberId)+'와 함께';

    if(task.memberId==='all')return '우리 가족 모두';
    return active==='all'?owner:'혼자서';
  }
  function pick(value:string){setDay(value);setAllDates(false)}
  return <>
    <div className="mp-days" role="group" aria-label="약속 날짜">
      <button className="mp-arrow" aria-label="지난주" onClick={()=>pick(shift(day,-7))}><ChevronLeft size={18}/></button>
      {week.map((key,i)=><button key={key} aria-label={pretty(key)+' '+labels[i]+'요일'} aria-pressed={day===key&&!allDates} className={key===today?'is-today':''} onClick={()=>pick(key)}><small>{labels[i]}</small><span>{Number(key.slice(8))}</span></button>)}
      <button className="mp-arrow" aria-label="다음 주" onClick={()=>pick(shift(day,7))}><ChevronRight size={18}/></button>
    </div>
    <div className="mp-filters" role="group" aria-label="누구의 약속">{['전체',current?'내 약속':'개인 약속','함께하는 약속'].map((s,i)=><button key={s} aria-pressed={filter===i} onClick={()=>setFilter(i)}>{s}</button>)}</div>
    <div className="mp-progress-head"><h2>{allDates?'모든 약속':day===today?'오늘의 약속':pretty(day)+' 약속'}</h2><span>{(day!==today||allDates)&&<button onClick={()=>pick(today)}>오늘로</button>}{doneCount} / {visible.length}</span></div>
    <div className="mp-progress" role="progressbar" aria-label="지킨 약속" aria-valuemin={0} aria-valuemax={visible.length||1} aria-valuenow={doneCount}><i style={{width:(visible.length?doneCount/visible.length*100:0)+'%'}}/></div>
    <div className="mp-workspace">
      <div className="mp-rows">
        {!main.length&&doneCount>0&&<div className="mp-cleared" role="status">
          <Check size={24} aria-hidden="true"/><strong>{day===today&&!allDates?'오늘의 ':''}약속을 다 지켰어요!</strong>
          <button type="button" onClick={()=>onMode('history')}>기록 보기<ChevronRight size={16}/></button>
        </div>}
        {!visible.length&&<div className="mp-empty"><ClipboardCheck size={31}/><h3>아직 적어 둔 약속이 없어요</h3><p>{filter?'다른 약속도 살펴볼까요?':'가족과 하고 싶은 일을 하나 정해 보세요.'}</p></div>}
        {main.map(t=><article key={t.id} className="mp-item">
          <button className="mp-summary" onClick={()=>onDetail(t)}>
            <TaskIcon title={t.title}/>
            <span><strong>{t.title}</strong><small>{meta(t)}</small></span>
            {t.points>0&&t.memberId!=='all'&&<Acorns n={t.points}/>}
          </button>
          {check(t)}
        </article>)}
      </div>
      {partners.length>0&&<section className="mp-others">
        <h3>{new Set(partners.map(m=>m.memberId)).size===1?name(partners[0].memberId)+'의 약속':'함께하는 가족의 약속'}</h3>
        {partners.map(t=><article className="mp-item" key={t.id}>
          <button className="mp-summary" onClick={()=>onDetail(t)}><Avatar member={state.members.find(m=>m.id===t.memberId)} size={47}/><span><strong>{t.title}</strong><small>{name(t.memberId)} · {isFinished(t,day)?'완료':'함께하기로 했어요'}</small></span></button>
          {check(t,true)}
        </article>)}
      </section>}
    </div>
    {doneCount>0&&<details className="mp-archive" key={day+':'+filter+':'+allDates+':'+doneCount}>
      <summary>지킨 약속 {doneCount}개 보기</summary>
      {completed.map(t=><div key={t.id} className="mp-archive-item">
        <span><b>{t.title}</b><small>{t.memberId==='all'?'우리 가족':name(t.memberId)}{t.points>0&&t.memberId!=='all'?' · 도토리 +'+t.points+'개':''}</small></span>
        {day===today&&<button disabled={saving} type="button" onClick={()=>onDetail(t)} aria-label={t.title+' 완료 내역'}>확인 · 취소</button>}
      </div>)}
    </details>}
    <button className="mp-primary" onClick={onAdd}><Plus size={22} strokeWidth={3}/>약속하기</button>
    {!allDates&&<button className="mp-all-dates" onClick={()=>{setDay(today);setAllDates(true)}}>다른 날짜의 약속 모두 보기<ChevronRight size={16}/></button>}
  </>;
}
export default function PromiseStory(props:Props) {
 const {state,tasks,today,active,mode,onMode,onAdd,calendar,renderGoal,onSaveWish,onOpenWish,onAddWish,saving,onDetail}=props;
 const belongs=(id:string)=>active==='all'||id===active||id==='all';
 const goals=state.goals.filter(g=>belongs(g.memberId));
 const rules=tasks.filter(t=>t.kind==='rule'&&belongs(t.memberId));
 const pending=state.wishes.filter(w=>active==='all'?w.status==='open':wishTurn(w,active)).length;
 return <div className={'mp-story mp-mode-'+mode}>
    <PromiseMenu mode={mode} onMode={onMode} pending={pending}/>
    {mode==='calendar'&&<div className="mj-view-schedule">{calendar}</div>}
    {mode==='list'&&<PromiseList {...props} key={active+today}/>}
    {mode==='wishes'&&<RequestInbox key={active} state={state} active={active} saving={saving} onOpen={onOpenWish} onAdd={onAddWish} onSave={onSaveWish}/>}
    {mode==='history'&&<PromiseHistory onDetail={onDetail} tasks={tasks} active={active} state={state} today={today}/>}
    {mode==='rules'&&<><h2>우리집 규칙</h2><div className="mp-rows">{rules.map(r=><article key={r.id} className="mp-item"><button className="mp-summary" onClick={()=>onDetail(r)}><TaskIcon title={r.title}/><span><strong>{r.title}</strong><small>{state.members.find(m=>m.id===r.memberId)?.name||'가족 모두'}</small></span><ChevronRight size={18}/></button></article>)}
      {!rules.length&&<div className="mp-empty"><Heart/><h3>우리 가족만의 규칙을 정해요</h3><p>식사 시간에 휴대폰 쉬기처럼 작은 일부터 시작해요.</p></div>}</div>
      <button onClick={onAdd} className="mp-primary"><Plus size={20}/>규칙 만들기</button></>}
    {mode==='goals'&&<><h2>함께 키우는 목표</h2><div className="full-goals-grid">{goals.map(g=><div key={g.id}>{renderGoal(g)}</div>)}</div>
      {!goals.length&&<div className="mp-empty"><Heart/><h3>다음 목표를 정해요</h3><p>책 한 권 읽기, 가족 산책 네 번. 함께 기록해요.</p></div>}
      <button onClick={onAdd} className="mp-primary"><Plus size={20}/>목표 만들기</button></>}
 </div>
}
