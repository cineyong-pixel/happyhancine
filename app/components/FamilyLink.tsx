'use client';

import Image from 'next/image';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Check, Clock3, Copy, Link2, MailOpen, Share2, Users } from 'lucide-react';
import { Modal } from './Common';
import { invitationHref, invitationRequest, readInvitation, type FamilyInvitation } from '@/lib/invite-link';
import '../invite.css';

type Props = { authorized:boolean; isDemo:boolean; expectedUserId?:string };
type ReadyLink = { url:string; id:string; label:string; expires:number };

function ReceivedLink() {
  const [text,setText] = useState('');
  const [error,setError] = useState('');
  function open() {
    const token = readInvitation(text,window.location.origin);
    if (!token) return setError('가족이 보낸 모아집 초대 링크를 그대로 붙여 넣어 주세요.');
    window.location.assign(invitationHref(window.location.origin,token));
  }
  return <div className="mi-received">
    <p>카카오톡이나 문자로 받은 링크를 누르면 바로 참여할 수 있어요.</p>
    <label className="field">받은 링크 붙여넣기
      <input type="text" autoComplete="off" spellCheck={false} autoCapitalize="none" value={text}
        maxLength={1024} placeholder="여기에 초대 링크를 붙여 넣으세요" onChange={e=>{setText(e.target.value);setError('')}} />
    </label>
    {error&&<p role="alert" className="mi-error">{error}</p>}
    <button type="button" className="mj-do" disabled={!text.trim()} onClick={open}>초대 확인하기</button>
  </div>;
}

function ShareLink({link,onReset}:{link:ReadyLink;onReset:()=>void}) {
  const [now,setNow] = useState(()=>Date.now());
  const [message,setMessage] = useState('');
  const [manual,setManual] = useState(false);
  const native = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  useEffect(()=>{
    const timer = window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(timer);
  },[]);
  const seconds = Math.max(0,Math.ceil((link.expires-now)/1000));
  async function copy() {
    if (Date.now()>=link.expires) return setNow(Date.now());
    try {
      await navigator.clipboard.writeText(link.url);
      setMessage('링크를 복사했어요. 가족 대화방에 붙여 넣어 주세요.');
    } catch { setManual(true);setMessage('아래 링크를 길게 눌러 복사해 주세요.'); }
  }
  async function share() {
    if (Date.now()>=link.expires) return setNow(Date.now());
    try {
      await navigator.share({title:'모아집 가족 초대',text:'우리 가족과 모아집을 함께 써요! 링크를 눌러 참여해 주세요.',url:link.url});
    } catch (err) {
      if ((err as Error).name!=='AbortError') setMessage('공유창을 열지 못했어요. 링크 복사를 눌러 주세요.');
    }
  }
  return <section className="mi-share">
    <Image unoptimized alt="" src="/art/letter1.webp" width="78" height="78"/>
    {!seconds ? <h3>초대 시간이 끝났어요</h3> : <>
      <h3>{link.label}에게 링크를 보내세요</h3>
      <span className="mi-time"><Clock3 size={17}/>{Math.floor(seconds/60)}분 {String(seconds%60).padStart(2,'0')}초 남음 · 한 명만 참여 가능</span>
      {native&&<button className="mj-do" onClick={share}><Share2 size={19}/>초대 링크 공유하기</button>}
      <button className={native?'mi-secondary':'mj-do'} onClick={copy}>{message.startsWith('링크를 복사')?<Check size={19}/>:<Copy size={19}/>}링크 복사</button>
      {message&&<p role="status">{message}</p>}
      {manual&&<input readOnly aria-label="복사할 초대 링크" value={link.url} onFocus={e=>e.target.select()}/>}
    </>}
    <button type="button" className="ma-link" onClick={onReset}>{seconds?'다른 가족 초대하기':'새 링크 만들기'}</button>
  </section>;
}

export default function FamilyLink({authorized,isDemo,expectedUserId}:Props) {
  const [open,setOpen]=useState(false);
  const [label,setLabel]=useState('');
  const [created,setCreated]=useState<ReadyLink|null>(null);
  const [links,setLinks]=useState<FamilyInvitation[]>([]);
  const [notice,setNotice]=useState('');
  const [joined,setJoined]=useState(false);
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(!open)return;
    const tick=window.setInterval(()=>setNow(Date.now()),5000);
    return ()=>window.clearInterval(tick);
  },[open]);
  const locked=useRef(false);
  const listOnEntry=useEffectEvent(()=>{void request('list')});
  useEffect(()=>{
    const url=new URL(location.href);
    if (url.searchParams.get('invite')!=='1'||!authorized||isDemo)return;
    const timer=window.setTimeout(()=>{
      url.searchParams.delete('invite');
      history.replaceState(history.state,'',url.pathname+url.search+url.hash);
      setOpen(true);
      listOnEntry();
    },0);
    return ()=>window.clearTimeout(timer);
  },[authorized,isDemo]);

  async function request(action:'invite'|'remove'|'list'|'leave',id?:string) {
    if(locked.current)return;
    locked.current=true;setBusy(true);setNotice('');
    try {
      const name=label.trim()||'가족 '+(links.length+1);
      const data=await invitationRequest(action,{expectedUserId,id,label:name});
      if(data.error)return setNotice(data.error);
      if(action==='leave'){window.location.replace('/');return;}
      setJoined(!!data.joined);setLinks(data.links??[]);
      if(data.token&&data.invitationId&&data.expires) {
        setCreated({url:invitationHref(location.origin,data.token),id:data.invitationId,label:name,expires:data.expires});
        setLabel('');
      } else if (!data.links?.some(item=>item.id===created?.id&&!item.connected)) setCreated(null);
    } catch { setNotice('가족 초대를 확인할 수 없어요. 연결을 확인해 주세요.'); }
    finally { locked.current=false;setBusy(false); }
  }
  return <>
    <button className="mj-connect" onClick={()=>{setOpen(true);if(authorized)void request('list')}}>
      {isDemo?<MailOpen size={20}/>:<Users size={20}/>}{isDemo?'초대 링크를 받았어요':'가족 초대 · 연결 관리'}
    </button>
    {open&&<Modal title={isDemo?'가족 초대 받기':'우리집 함께 쓰기'} onClose={()=>setOpen(false)}>
      <div className="mi-invite">
        {!authorized?<><p>가족이 보낸 링크를 열어 로그인하면 함께할 수 있어요.</p><ReceivedLink/></>
        :joined?<><p>지금은 초대받은 집을 함께 쓰고 있어요. 연결을 끊으면 전에 쓰던 내 기록으로 돌아가요.</p>
          <button className="mi-secondary" disabled={busy} onClick={()=>{if(confirm('공유를 끝내고 내 기록으로 돌아갈까요?'))void request('leave')}}>공유 중인 집 나가기</button></>
        :isDemo?<ReceivedLink/>:<>
          {created?<ShareLink key={created.id} link={created} onReset={()=>{setCreated(null);void request('list')}}/>
          :<form onSubmit={e=>{e.preventDefault();void request('invite')}}>
            <label className="field">초대할 가족 이름 (선택)
              <input maxLength={32} value={label} disabled={busy} onChange={e=>setLabel(e.target.value)} placeholder="예) 아빠, 할머니"/>
            </label>
            <button type="submit" className="mj-do" disabled={busy}><Link2 size={21}/>초대 링크 만들기</button>
            <p>15분 안에 한 명만 참여할 수 있어요. 링크를 받은 가족은 사진, 대화, 용돈을 포함한 모든 기록을 보고 수정하거나 삭제할 수 있어요.</p>
          </form>}
          {links.length>0&&<div className="mi-list"><h3>초대와 연결</h3>{links.map(item=>
            <div className="mi-person" key={item.id}><b>{item.label}</b><span>{item.connected?'연결됨':item.expires<=now?'만료됨':'초대 중'}</span>
              <button disabled={busy} onClick={()=>{if(confirm(item.label+(item.connected?' 연결을 끊을까요?':' 초대를 취소할까요?')))void request('remove',item.id)}}>{item.connected?'연결 끊기':'초대 취소'}</button>
            </div>)}</div>}
          <details><summary>초대 링크를 받았어요</summary><ReceivedLink/></details>
        </>}
        {notice&&<p role="alert" className="mi-error">{notice}</p>}
      </div>
    </Modal>}
  </>;
}
