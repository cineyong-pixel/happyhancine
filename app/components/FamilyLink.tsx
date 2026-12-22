'use client'
import {useEffect, useState} from 'react';
import {Copy,Users,UserPlus} from 'lucide-react';
import {Modal} from './Common';
type Entry={id:string;label:string;connected:number;expires:number};
export default function FamilyLink({authorized,isDemo}:{authorized:boolean;isDemo:boolean}){
 const [open,setOpen]=useState(false),[key,setKey]=useState(''),[created,setCreated]=useState(''),[notice,setNotice]=useState(''),[label,setLabel]=useState(''),[links,setLinks]=useState<Entry[]>([]),[joined,setJoined]=useState(false),[busy,setBusy]=useState(false);
 async function request(action:string,id=''){
   setBusy(true);setNotice('');
   try {
    const response=await fetch('/api/family-link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,code:key.trim().replaceAll('-',''),label:label.trim()})});
    const data=await response.json() as {links:Entry[];joined:boolean;token?:string;error?:string};
    if(!response.ok)throw Error(data.error||'가족 연결을 다시 시도해 주세요.');
    if(['join','leave'].includes(action)){window.location.replace('/');return}
    setJoined(data.joined);setLinks(data.links);
    if(data.token){setLabel('');setCreated(data.token)}
    if(action==='remove')setCreated('');
   }catch(e){setNotice(e instanceof Error?e.message:'다시 시도해 주세요.')}finally{setBusy(false)}
 }
 return <>
  <button className="mj-connect" onClick={()=>{setOpen(true);if(authorized)void request('list')}}><Users size={20}/>가족 초대 · 초대 코드로 참여</button>
  {open&&<Modal title="우리집 함께 쓰기" onClose={()=>setOpen(false)}>
   <div className="mj-join">
    {!authorized?<><p>각자 로그인한 뒤 초대 코드로 같은 집에 참여할 수 있어요.</p><a className="mj-do" target="_top" href="/signin-with-chatgpt?return_to=%2F%3Fview%3Dfamily%26section%3Dsettings">로그인하고 참여하기</a></>:joined?<><p>초대받은 우리집을 함께 쓰고 있어요. 연결을 끊으면 전에 쓰던 내 기록으로 돌아가요.</p><button className="button secondary" disabled={busy} onClick={()=>{if(confirm('공유를 끝내고 내 기록으로 돌아갈까요?'))void request('leave')}}>공유 중인 집 나가기</button></>:<>
     <p>연결한 가족은 사진과 대화, 용돈을 포함한 <b>우리집 기록 전체를 보고 수정·삭제</b>할 수 있어요. 믿을 수 있는 가족에게만 코드를 알려 주세요.</p>
     {!isDemo&&<>
      <label className="field">초대할 가족 이름<input maxLength={32} value={label} onChange={e=>setLabel(e.target.value)} placeholder="예) 아빠"/></label>
      <button className="mj-do" disabled={busy||!label.trim()} onClick={()=>request('invite')}><UserPlus size={20}/>15분짜리 초대 코드 만들기</button>
      {created&&<button className="mj-token" onClick={async()=>{try{await navigator.clipboard.writeText(created);setNotice('초대 코드를 복사했어요.')}catch{setNotice('코드를 길게 눌러 복사해 주세요.')}}}>{created}<Copy size={20}/></button>}
      {links.map(item=><div className="mj-linked" key={item.id}><b>{item.label}</b><span>{item.connected?'연결됨':'초대 중'}</span><button disabled={busy} onClick={()=>{if(confirm(item.label+' 연결이나 초대를 취소할까요?'))void request('remove',item.id)}}>{item.connected?'연결 끊기':'초대 취소'}</button></div>)}
     </>}
     <label className="field">받은 초대 코드<input maxLength={48} value={key} onChange={e=>setKey(e.target.value)} placeholder="초대 코드를 붙여 넣으세요"/></label>
     <button disabled={busy||!key.trim()} className="button primary full" onClick={()=>{if(confirm('초대받은 집에 참여할까요? 기존 내 기록은 합쳐지지 않고 따로 보관돼요.'))void request('join')}}>초대받은 집에 참여하기</button>
    </>}
    {notice&&<p role="status">{notice}</p>}
   </div>
  </Modal>}
 </>
}
