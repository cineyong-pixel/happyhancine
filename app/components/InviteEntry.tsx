'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Clock3, HouseHeart } from 'lucide-react';
import { invitationRequest, readInvitation, type InviteResult } from '@/lib/invite-link';
import AccountPanel from './AccountPanel';
import '../invite.css';

type Props = {
  account?: { id?:string; username?:string; ready:boolean; smsReady:boolean };
  sitesUser?:boolean;
};
const pendingKey='moa.invite.pending';
function forget() {
  try { sessionStorage.removeItem(pendingKey); } catch {}
}
function exit(path='/') {
  forget();
  window.location.replace(path);
}
function currentInvite() {
  const {href,origin,hash}=window.location;
  // Keep the link only for the current tab's login/registration round trip.
  if (hash) {
    forget();
    const code=readInvitation(href,origin);
    if (code) {
      try {
        sessionStorage.setItem(pendingKey, JSON.stringify({code,until:Date.now()+900000}));
        history.replaceState(history.state,'','/?join=1');
      } catch { /* With storage blocked, keep the fragment for a same-tab reload. */ }
    }
    return code;
  }
  try {
    const item=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
    if(item?.until>Date.now()&&typeof item.code==='string')return readInvitation(item.code,origin);
  } catch {}
  forget();
  return '';
}

export default function InviteEntry({account,sitesUser}:Props) {
  const [code,setCode]=useState('');
  const [info,setInfo]=useState<InviteResult>({});
  const [pending,setPending]=useState(false);
  const [retry,setRetry]=useState(false);
  const [timeout,setTimeoutReached]=useState(false);
  const [complete,setComplete]=useState(false);
  const signedIn=!!(account?.id||sitesUser);

  useEffect(()=>{
    const controller=new AbortController();
    const retryOnError=()=>{if(!controller.signal.aborted)setRetry(true)};
    const reload=()=>window.location.reload();
    const session=(e:StorageEvent)=>{if(e.key==='moa.session.changed')reload()};
    const load=async()=>{
      const key=currentInvite();
      if(!key){setInfo({error:'초대 링크가 끊어졌어요. 가족이 보낸 링크를 다시 눌러 주세요.'});return;}
      setCode(key);
      if(!signedIn)return;
      const response=await invitationRequest('preview',{code:key,expectedUserId:account?.id},controller.signal);
      if(controller.signal.aborted)return;
      if(response.error&&!response.code){setRetry(true);return}
      if(response.error)forget();
      setInfo(response);
    };
    void load().catch(retryOnError);
    window.addEventListener('hashchange',reload);
    window.addEventListener('storage',session);
    return ()=>{controller.abort();window.removeEventListener('hashchange',reload);window.removeEventListener('storage',session)};
  },[account?.id,signedIn]);

  useEffect(()=>{
    const timer=window.setTimeout(()=>{setTimeoutReached(true);forget()},info.expires?Math.max(0,info.expires-Date.now()):900000);
    return ()=>window.clearTimeout(timer);
  },[info.expires]);

  async function accept() {
    if (pending||!info.familyName||!code||timeout)return;
    setPending(true);
    try {
      const data=await invitationRequest('join',{code,expectedUserId:account?.id});
      if (data.ok) {
        forget();
        try {localStorage.setItem('moa.session.changed',String(Date.now()))}catch{}
        setComplete(true);
      } else if (data.code) {forget();setInfo(data)}
      else setRetry(true);
    } catch {setRetry(true)}
    finally {setPending(false)}
  }
  return <main className="ma-entry">
    <section className="ma-card mi-arrive">
      <Image unoptimized src={complete?'/art/family.webp':'/art/letter1.webp'} width="94" height="82" alt=""/>
      {complete?<><h1>한 가족이 되었어요!</h1><p>{info.familyName}에서 함께 약속을 만들어 봐요.</p>
        <button className="ma-main" onClick={()=>exit()}>우리집 들어가기</button></>
      :timeout||info.error?<><h1>초대를 확인해 주세요</h1>
        <p role="alert">{timeout?'초대 시간이 끝났어요. 가족에게 새 링크를 받아 주세요.':info.error}</p>
        {info.code==='ALREADY_JOINED'&&<button className="ma-main" onClick={()=>exit('/?view=family&section=settings')}>가족 관리 열기</button>}</>
      :retry?<><h1>초대를 확인할 수 없어요</h1><p>연결 상태와 로그인한 계정을 확인해 주세요.</p>
        <button className="ma-main" onClick={()=>window.location.reload()}>다시 확인하기</button></>
      :!code||signedIn&&!info.familyName?<p role="status">초대장을 열고 있어요…</p>
      :!signedIn?<><h1>가족 초대장이 왔어요</h1><p>로그인하거나 가입하면 초대받은 집을 확인할 수 있어요.</p>
        {account?<AccountPanel {...account} initial="login" onClose={()=>exit()} reloadAfterLogin/>
        :<a className="ma-main" target="_top" href="/signin-with-chatgpt?return_to=%2F%3Fjoin%3D1">로그인하고 초대 확인</a>}</>
      :<><h1>{info.familyName}에<br/>함께할까요?</h1>
        {account?.username&&<p><b>{account.username}</b> 아이디로 참여해요.</p>}
        <div className="mi-terms">가족이 사진, 대화, 용돈을 함께 보고 수정하거나 삭제할 수 있어요. 기존 내 기록은 따로 보관돼요.</div>
        <span className="mi-time"><Clock3 size={17}/>{new Date(info.expires!).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'})}까지 참여 가능</span>
        <button className="ma-main" onClick={accept} disabled={pending}><HouseHeart size={20}/>{pending?'참여하는 중…':'가족으로 참여하기'}</button>
      </>}
      {!complete&&<button className="ma-link" disabled={pending} onClick={()=>exit()}>{info.error||timeout?'모아집으로 돌아가기':'다음에 할게요'}</button>}
    </section>
  </main>;
}
