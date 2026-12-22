'use client';
import {useState} from 'react';
import {Check, ChevronRight, CircleCheck, Clock3, Ellipsis, Heart, Pencil, Sparkles, Trash2} from 'lucide-react';
import type {FamilyState, Member} from '@/lib/types';
import type {ActivityTask} from '@/lib/wishes';
import {Avatar, Modal} from './Common';

const topics = [
  {test:/자전거|라이딩|사이클/, picture:'cycle', emoji:'🚲', done:'다 탔어요'},
  {test:/양치|치실|이\s*닦|칫솔/, icon:'brush', done:'다 닦았어요'},
  {test:/정리|장난감|제자리|치우|치웠|치우기/, icon:'box', done:'다 정리했어요'},
  {test:/책\s*읽어|읽어\s*주/, icon:'book', picture:'reading', done:'읽어 줬어요'},
  {test:/독서|읽기|읽을|읽자|그림책|책을|책\s*\d+분/, icon:'book',picture:'reading',done:'다 읽었어요'},
  {test:/영화|영화관|극장/, picture:'cinema',emoji:'🍿',done:'같이 봤어요'},
  {test:/공부|숙제|수학|일기|받아쓰기|학습|문제집|연필|쓰기|영어/, emoji:'✏️'},
  {test:/산책|산에|등산|걷기|공원/,emoji:'🌳'},
  {test:/축구|공차기/,emoji:'⚽'},
  {test:/농구/,emoji:'🏀'},
  {test:/태권도|운동|체조|달리기|줄넘기|수영/,emoji:'🏃'},
  {test:/청소|쓸기|닦기|먼지/,emoji:'🧹'},
  {test:/쓰레기|분리수거|재활용/,emoji:'♻️'},
  {test:/설거지|식탁|요리|밥상|식사/,emoji:'🍽️'},
  {test:/야채|채소|골고루|편식|밥\s*먹|과일/,emoji:'🥗'},
  {test:/우유|마시기|물\s*컵/,emoji:'🥛'},
  {test:/이불|잠자|일찍\s*자|취침|잠\s*들/,emoji:'🌙'},
  {test:/목욕|샤워|세수|씻기|비누/,emoji:'🫧'},
  {test:/등교|학교|가방/,emoji:'🎒'},
  {test:/스마트폰|휴대폰|핸드폰|유튜브|미디어|화면/,emoji:'📱'},
  {test:/게임|놀이/,emoji:'🎮'},
  {test:/음악|노래|피아노|악기/,emoji:'🎵'},
  {test:/캠핑|여행|소풍/,emoji:'🏕️'},
  {test:/강아지|반려견|고양이/,emoji:'🐾'},
  {test:/꽃|화분|식물/,emoji:'🌱'},
  {test:/인사|사랑|칭찬|고맙|고마|안아|대화|이야기/,emoji:'💗'},
];
const topic = (title:string) => topics.find(item=>item.test.test(title));
export function doneLabel(title:string){return topic(title)?.done || '다 했어요'}
export function TaskIcon({title}:{title:string}){
  const item=topic(title);
  return <span className="mp-icon" aria-hidden="true">{item?.icon ? <img src={'/art/'+item.icon+'.webp'} alt=""/> : item?.emoji || '⭐'}</span>;
}
export function getPartner(state:FamilyState,task:ActivityTask){
  return task.pairId ? state.tasks.find(t=>t.id!==task.id && t.pairId===task.pairId) : undefined;
}
export function isFinished(t:ActivityTask,day:string){return t.completions.includes(t.repeat==='once'?t.date:day)}
export function canCheck(t:ActivityTask,day:string){
  return t.date<=day && !(t.repeat==='weekdays' && [0,6].includes(new Date(day+'T12:00:00Z').getUTCDay()));
}

export function Scene({title,people}:{title:string;people:Member[]}){
  const pic=topic(title)?.picture;
  if(pic && people.length===2 && people.some(m=>m.avatar==='squirrel') && people.some(m=>m.avatar==='rabbit')){
    return <img className="mp-hero" src={'/art/'+pic+'.webp'} alt=""/>;
  }
  const group=people.length>2;
  return <div className={'mp-hero mp-scene'+(group?' is-group':'')} aria-hidden="true">
    <Sparkles className="spark-left"/><Sparkles className="spark-right"/>
    <div className="mp-cast">{people.map(person=><Avatar member={person} key={person.id} size={group?46:76}/>)}</div>
    <TaskIcon title={title}/>
  </div>;
}
export function Acorns({n}:{n:number}){return <span className="mp-nuts"><img src="/art/acorn.webp" alt="도토리"/>+{n.toLocaleString('ko-KR')}</span>}

type Props={
  state:FamilyState; task:ActivityTask; today:string; saving?:boolean; onClose:()=>void;
  onToggle:(t:ActivityTask)=>void; onEdit:(t:ActivityTask)=>void; onDelete:(t:ActivityTask)=>void; onMessage?:(id:string)=>void;
};
function label(t:ActivityTask){
 if(t.repeat==='daily')return '매일';
 if(t.repeat==='weekdays')return '월요일부터 금요일까지';
 return t.date.split('-').map(Number).join('. ') + '.';
}
export default function PromiseDetail({state,task,today,saving,onClose,onToggle,onEdit,onDelete,onMessage}:Props){
  const [options,setOptions]=useState(false);
  const owner=state.members.find(m=>m.id===task.memberId);
  const paired=getPartner(state,task);
  const wish=task.sourceWishId? state.wishes.find(w=>w.id===task.sourceWishId):undefined;
  const partner=state.members.find(m=>m.id===(paired?.memberId ?? wish?.fromId));
  const cast=task.memberId==='all'?state.members:state.members.filter(m=>m.id===owner?.id||m.id===partner?.id);
  const done=isFinished(task,today), available=canCheck(task,today);
  const message=partner && owner ? state.messages.filter(m=>m.fromId===partner.id && (m.toId===owner.id||m.toId==='all')).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0] : undefined;
  const title=task.kind==='rule'?'규칙':wish?'부탁':'약속';
  const act=(fn:(t:ActivityTask)=>void)=>{onClose();fn(task)};
  function panel(row:ActivityTask,other=false){
    const member=state.members.find(m=>m.id===row.memberId);
    const completed=isFinished(row,today);
    return <div className={'mp-actor'+(other?' other':'')}>
      <div><Avatar member={member} size={48}/><b>{member?.name??'가족 모두'}</b></div>
      <strong>{row.title}</strong>
      <span className={completed?'complete':''}>{completed?<CircleCheck size={21}/>:<Clock3 size={20}/>}{completed?'완료':!canCheck(row,today)?'예정':'아직 안 했어요'}</span>
    </div>
  }
  return <Modal title={title+' 상세'} onClose={onClose}>
   <div className="mp-detail">
    <button className="mp-more" onClick={()=>setOptions(!options)} aria-label={title+' 관리'} aria-expanded={options}><Ellipsis/></button>
    {options&& <div className="mp-options"><button onClick={()=>act(onEdit)}><Pencil size={16}/>수정</button><button onClick={()=>act(onDelete)}><Trash2 size={16}/>삭제</button></div>}
    <Scene title={task.title} people={cast}/>
    <div className="mp-task-title"><h3>{task.title}</h3>{task.points>0 && owner&&<Acorns n={task.points}/>}</div>
    <div className="mp-when"><Clock3 size={19}/>{label(task)}{wish?.time?' · '+wish.time:''}{!paired&&<> · {owner?.name||'가족 모두'}</>}</div>
    {paired && <div className="mp-pair">{panel(task)}<Heart fill="currentColor" stroke="white" strokeWidth={1}/>{panel(paired,true)}</div>}
    {partner && partner.id!==owner?.id && message && <div className="mp-note"><Avatar member={partner} size={41}/><div><b>{partner.name}의 한마디</b><p>{message.text}</p></div></div>}
    {partner && partner.id!==owner?.id && !message && onMessage&&<button className="mp-note" onClick={()=>{onClose();onMessage(partner.id)}}><Avatar member={partner} size={41}/><b>{partner.name}에게 한마디 남기기</b><ChevronRight size={18}/></button>}
    <button type="button" className={'mp-primary'+(done?' mp-muted':'')} disabled={!available||saving} onClick={()=>act(onToggle)}>
      {available&&!done&&<Check size={22} strokeWidth={3}/>}
      {done?'완료 취소':available?doneLabel(task.title):'아직 약속할 날이 아니에요'}
    </button>
   </div>
  </Modal>
}
