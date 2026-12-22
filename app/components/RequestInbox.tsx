'use client';
import {useState, useRef, type FormEvent} from 'react';
import {CalendarDays, Check, Heart, Pencil, Plus} from 'lucide-react';
import type {FamilyState,Wish} from '@/lib/types';
import {acceptProposal, clearProposal, proposeTime, wishDate, wishTurn} from '@/lib/wishes';
import {koreaDate} from '@/lib/data';
import {Avatar,Modal} from './Common';
import {Scene} from './PromiseDetail';

type Props={state:FamilyState; active:string; saving?:boolean; onOpen:(id:string)=>void; onAdd:()=>void; onSave:(w:Wish)=>Promise<boolean>};
function schedule(d:string,t?:string){
 if(!d)return '아직 정하지 않았어요';
 const day=new Date(d+'T12:00:00Z').toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'});
 const [h,m]=t?t.split(':').map(Number):[];
 return day+(t?' '+(h<12?'오전 ':'오후 ')+(h%12||12)+'시'+(m?' '+m+'분':''):'');
}
export default function RequestInbox({state,active,saving,onOpen,onAdd,onSave}:Props){
 const person=state.members.find(m=>m.id===active);
 const [who,setWho]=useState(person?.id||state.members[0]?.id||'');
 const id=person?.id||(state.members.some(m=>m.id===who)?who:state.members[0]?.id);
 const list=state.wishes.filter(w=>w.assigneeId==='all'||w.fromId===id||w.assigneeId===id).sort((a,b)=>
    Number(wishTurn(b,id))-Number(wishTurn(a,id)) || Number(a.status==='done')-Number(b.status==='done')|| b.createdAt.localeCompare(a.createdAt));
 const [box,setBox]=useState<'in'|'out'>(list[0]?.fromId===id?'out':'in');
 const [editing,setEditing]=useState<Wish|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const lock=useRef(false);
 const entries=list.filter(w=>box==='out'?w.fromId===id:w.fromId!==id);
 const name=(key:string)=>state.members.find(m=>m.id===key)?.name||'우리 가족';
 async function save(item:Wish){
   if(lock.current||saving)return;
   lock.current=true;setBusy(true);setError('');
   try{
    if(await onSave(item))setEditing(null);
    else setError('저장하지 못했어요. 다시 시도해 주세요.');
   }catch{setError('저장하지 못했어요. 연결을 확인해 주세요.')}
   finally{lock.current=false;setBusy(false)}
 }
 function suggest(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(!editing||lock.current||saving)return;
   const current=state.wishes.find(r=>r.id===editing.id);
   if(!current||JSON.stringify(current)!==JSON.stringify(editing)||!wishTurn(editing,id)){setError('부탁이 바뀌었어요. 닫고 다시 확인해 주세요.');return}
   const form=new FormData(e.currentTarget),day=String(form.get('day')||''),time=String(form.get('time')||'');
   if(!day || !time || day<koreaDate()){setError('오늘 이후의 날짜와 시간을 골라 주세요.');return}
   try{void save(proposeTime(editing,id,day,time))}catch{setError('제안할 시간을 다시 확인해 주세요.')}
 }
 return <section className="mp-inbox">
   {!person&&<label className="mp-viewer">누구의 부탁함을 볼까요?<select value={id} onChange={e=>{setWho(e.target.value);setBox('in')}}>{state.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
   <div className="mp-inbox-tabs">{(['in','out'] as const).map(tab=>{
     const count=list.filter(w=>wishTurn(w,id)&&(tab==='out'?w.fromId===id:w.fromId!==id)).length;
     return <button key={tab} aria-pressed={box===tab} onClick={()=>setBox(tab)}>{tab==='in'?'받은 부탁':'보낸 부탁'}{count>0&&<span>{count}</span>}</button>})}</div>
   {error&&!editing&&<p role="alert" className="mp-error">{error}</p>}
   {!entries.length&&<div className="mp-empty"><Heart/><h3>{box==='in'?'받은 부탁이 없어요':'보낸 부탁이 없어요'}</h3><p>같이 하고 싶은 일이 있으면 가족에게 부탁해 보세요.</p></div>}
   {entries.map(w=>{
      const sender=state.members.find(m=>m.id===w.fromId);
      const proposer=w.proposedBy||w.fromId, reply=proposer!==w.fromId;
      const day=w.proposalDate||wishDate(w),when=schedule(day,w.proposalTime||w.time);
      const turn=wishTurn(w,id),open=w.status==='open';
      const waiting=open&&w.pendingReply;
      const edit=()=>{setError('');setEditing(w)};
      return <article key={w.id} className="mp-letter">
        <div className="mp-inbox-title"><Avatar member={sender} size={44}/><b>{name(w.fromId)} → {name(w.assigneeId)}</b><button onClick={()=>onOpen(w.id)} aria-label={w.title+' 수정'}><Pencil size={18}/></button></div>
        <h3>{w.title}</h3>
        {open&&<Scene title={w.title} people={state.members.filter(m=>m.id===w.fromId||m.id===w.assigneeId)}/>}
        <h4>{!open?w.status==='done'?'함께 해냈어요':'함께하기로 했어요':reply?name(proposer)+'의 답장':'함께할 시간'}</h4>
        <div className="mp-note"><Avatar member={state.members.find(m=>m.id===proposer)} size={38}/><b>{when}{open&&day?' 어때?':''}</b><CalendarDays size={20}/></div>
        {waiting&&<p>{turn?day?'수락하면 약속과 일정에 추가돼요':'먼저 시간을 정해도 좋아요.':(reply?name(w.fromId):name(w.assigneeId))+'의 답장을 기다려요.'}</p>}
        {day&&!waiting&&<p>약속과 가족 일정에 연결됐어요.</p>}
        {open&&turn&&<div className="mp-response">
          <button className="mp-primary" disabled={saving||busy} onClick={()=>void save(acceptProposal(w,id))}><Check size={21}/>{day?'이 시간 좋아요':'내가 해줄게요'}</button>
          <button disabled={saving||busy} className="mp-text-btn" onClick={edit}>{day?'다른 시간 제안하기':'시간 제안하기'}</button></div>}
        {!open&&<button className={'mp-primary'+(w.status==='done'?' mp-muted':'')} disabled={saving||busy}
           onClick={()=>void save({...clearProposal(w),status:w.status==='done'?'accepted':'done'})}><Check size={20}/>{w.status==='done'?'완료 · 다시 열기':'다 했어요'}</button>}
      </article>
   })}
   <button className="mp-text-btn mp-write" onClick={onAdd}><Plus size={20}/>부탁 남기기</button>
   {editing&&<Modal title="시간 제안하기" onClose={()=>{if(!busy){setEditing(null);setError('')}}}>
     <form className="mp-proposal" onSubmit={suggest}>
      <p>{editing.title}</p>
      <label>날짜<input type="date" name="day" min={koreaDate()} required defaultValue={[koreaDate(),editing.proposalDate||wishDate(editing)].sort().pop()}/></label>
      <label>시간<input type="time" name="time" required defaultValue={editing.proposalTime||editing.time||'15:00'}/></label>
      {error&&<p className="mp-error" role="alert">{error}</p>}
      <button className="mp-primary" disabled={busy||saving} type="submit"><CalendarDays size={19}/>이 시간 제안하기</button>
     </form>
   </Modal>}
 </section>
}
