'use client';

import { useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight, ChevronDown, Gift, Heart, Camera, Pencil, Plus, TrainFront, Play, CalendarDays, X } from 'lucide-react';
import type { FamilyState, Redemption, Reward } from '@/lib/types';
import { koreaDate, pointsFor, returnedAcorns, uid } from '@/lib/data';
import { Avatar } from './Common';
import { AcornHistory, AcornReturns } from './AcornReturns';
import { TrainRide, type RideProps } from './TrainRide';
import { createTrainRequest, prepareTrain, transitionTrain } from '@/lib/train';

type Props = {
  state: FamilyState;
  memberId: string;
  viewerId: string;
  onChange: (next: FamilyState) => Promise<boolean>;
  notify: (text: string) => void;
  isDemo: boolean;
  onAddReward: () => void;
  onEditReward: (reward: Reward) => void;
  onEarnAcorns?: () => void;
  onStartFamily?: () => void;
  onAlbum?: () => void;
  onSchedule?: (date:string) => void;
};
type Sheet = { kind: 'send'; id: string; rewardId: string; memberId: string; cost: number; title: string } | { kind: 'receive' | 'cancel' | 'prepare'; id: string } | null;
const number = (value: number) => value.toLocaleString('ko-KR');
function TrainDialog({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy: boolean }) {
  const node = useRef<HTMLDivElement>(null), titleId = useId(), current = useRef({ onClose, busy });
  useLayoutEffect(() => { current.current = { onClose, busy }; }, [onClose,busy]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => (node.current?.querySelector<HTMLElement>('select:not(:disabled),input:not(:disabled),[data-initial-focus]:not(:disabled),button:not(:disabled)') ?? node.current)?.focus(), 25);
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !current.current.busy) { event.preventDefault(); current.current.onClose(); }
      if (event.key !== 'Tab') return;
      const fields = Array.from(node.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]') ?? []);
      if (!fields.length) { event.preventDefault(); node.current?.focus(); return; }
      if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields[fields.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === fields[fields.length - 1]) { event.preventDefault(); fields[0].focus(); }
    };
    document.addEventListener('keydown', handle);
    return () => { window.clearTimeout(timer); document.body.style.overflow = overflow; document.removeEventListener('keydown', handle); before?.focus(); };
  }, []);
  return createPortal(<div className="tn-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><div className="tn-dialog rail-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={node} tabIndex={-1}><div className="tn-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="tn-icon-button" onClick={onClose} disabled={busy} aria-label="닫기"><X size={22}/></button></div>{children}</div></div>, document.body);
}


const Acorn = () => <img className="rail-acorn" src="/art/acorn.webp" alt="도토리"/>;
const pending = (r: Redemption) => r.status === 'requested' || r.status === 'preparing';

function illustration(title: string) {
  if (/영화|극장|시네마/.test(title)) return '/art/cinema.webp';
  if (/소풍|피크닉|산책|야외|공원|여행|캠핑/.test(title)) return '/art/picnic.webp';
  if (/아이스|간식|카페|케이크|빵|피자|치킨|먹기|맛집|과자/.test(title)) return '/art/snack.webp';
  return '';
}
function RewardArt({ reward, ticket }: {reward: Reward; ticket?: boolean}) {
  const url = illustration(reward.title);
  return <span className={'rail-art' + (ticket ? ' full' : '')} aria-hidden="true">
    {url ? <img src={url} alt=""/> : <span>{reward.emoji || '🎁'}</span>}
  </span>;
}
function subject(name: string) {
  const code=name.charCodeAt(name.length-1)-0xac00;
  return name+(code>=0&&code<=11171&&code%28?'이':'가');
}
const day = (date:string) => new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Seoul'}).format(new Date(date+'T12:00:00+09:00'));

export default function TrainStation({ state, memberId, viewerId, onChange, notify, isDemo, onAddReward, onEditReward, onEarnAcorns, onStartFamily, onAlbum, onSchedule }: Props) {
  const member = state.members.find(m=>m.id===memberId);
  const adult = member?.role==='adult';
  const adults = state.members.filter(m=>m.role==='adult');
  const canManage = adults.some(m => viewerId === 'all' || m.id === viewerId);
  const [managing, setManaging] = useState(false);
  const balance = pointsFor(state,memberId);
  const taken = returnedAcorns(state, memberId);
  const [whole, setWhole] = useState(adult);
  const own = state.redemptions.filter(r=>r.memberId===memberId);
  const visible = (whole?state.redemptions:own).slice().reverse();
  const underway = visible.filter(pending);
  const previous = visible.filter(r=>!pending(r));
  const used = own.reduce((v,r)=>v+(r.status==='cancelled'?0:r.cost),0);
  const [news, setNews] = useState(underway.length>0);
  const [selectedId, select] = useState('');
  const goal = state.rewards.find(r=>r.id===member?.rewardGoal) ?? state.rewards[0];
  const selected = state.rewards.find(r=>r.id===selectedId) ?? goal;
  const [editing, setEditing] = useState(false);
  const [ledger,setLedger] = useState(false);
  const [ride,showRide] = useState<Omit<RideProps,'onClose'>|null>(null);
  const [sheet,setSheet] = useState<Sheet>(null);
  const [giverId,setGiver] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>|null>(null);
  const locked = useRef(false), alive = useRef(true);
  const latest = useRef(state);
  useLayoutEffect(() => { latest.current = state; }, [state]);
  const ticket = sheet?.kind==='send'?sheet:null;
  const changing = sheet && sheet.kind!=='send' ? state.redemptions.find(r=>r.id===sheet.id):undefined;
  const schedule = state.events.find(e=>e.id===changing?.eventId);
  const person = (id?:string)=>state.members.find(m=>m.id===id);
  const preferred = (title:string) => adults.find(a=>title.includes(a.name)) ?? adults.find(a=>a.id!==memberId) ?? adults[0];
  const missing = selected ? Math.max(0,selected.cost-balance):0;
  const ready = selected && !missing;
  const family = (id?:string)=>person(id)?.name ?? '우리 가족';

  useEffect(()=>{
    alive.current = true;
    return ()=> {alive.current=false;if(timer.current)clearTimeout(timer.current);};
  },[]);
  if (sheet && !ticket && !changing) {
    setSheet(null);
    setError('기차 소식이 바뀌었어요. 다시 확인해 주세요.');
  }

  function pick(reward:Reward) {
    select(reward.id);setError('');setLoaded(true);
    if(timer.current)clearTimeout(timer.current);
    timer.current=setTimeout(()=>setLoaded(false),760);
  }
  function closeSheet(){if(!locked.current){setError('');setSheet(null);}}
  function preview(train:Redemption){
    showRide({stage:train.status==='given'?'arrival':'departure',title:train.title,member:family(train.memberId),partner:family(train.giverId),memberAvatar:person(train.memberId)?.avatar,partnerAvatar:person(train.giverId)?.avatar,cost:train.cost});
  }
  async function save(next:FamilyState,onSuccess:()=>void){
    if(locked.current)return;
    locked.current=true; setBusy(true);setError('');
    try{
      const ok=await onChange(next);if(!alive.current)return;
      if(!ok){setError('저장되지 않았어요. 최신 기록을 확인하고 다시 시도해 주세요.');return;}
      setSheet(null);onSuccess();
    }catch{if(alive.current)setError('연결이 끊겼어요. 기록을 확인하고 다시 시도해 주세요.');}
    finally{locked.current=false;if(alive.current)setBusy(false);}
  }
  function pinGoal(){
    if(!selected)return;
    void save({...state,members:state.members.map(m=>m.id===memberId?{...m,rewardGoal:selected.id}:m)},()=>notify('홈에서 이 선물까지 남은 도토리를 보여 줄게요.'));
  }
  function confirmSend(){
    if(!selected||!ready)return;
    const giver=preferred(selected.title);
    if(!giver){setError('우리집에서 선물을 준비해 줄 어른을 등록해 주세요.');return;}
    setGiver(giver.id);setError('');setSheet({kind:'send',id:uid(),rewardId:selected.id,title:selected.title,cost:selected.cost,memberId});
  }
  function depart(){
    if(!ticket||locked.current)return;
    const snapshot=latest.current;
    const reward=snapshot.rewards.find(r=>r.id===ticket.rewardId);
    if(!reward||reward.cost!==ticket.cost||reward.title!==ticket.title){setError('선물이 달라졌어요. 다시 골라 주세요.');return;}
    const result=createTrainRequest(snapshot,{id:ticket.id,rewardId:ticket.rewardId,date:koreaDate(),memberId:ticket.memberId,giverId});
    if(!result.ok){setError(result.error);return;}
    void save(result.state,()=>{setNews(true);setWhole(false);select('');preview(result.redemption);});
  }
  function changeStatus(form?:FormData){
    if(!sheet||sheet.kind==='send'||!changing||locked.current)return;
    const snapshot=latest.current;
    const result=sheet.kind==='prepare'&&form?prepareTrain(snapshot,changing.id,{giverId:memberId,reply:String(form.get('reply')||''),date:String(form.get('date')||''),time:String(form.get('time')||''),eventId:uid()}):
      transitionTrain(snapshot,changing.id,sheet.kind==='receive'?'given':'cancelled');
    if(!result.ok){setError(result.error);return;}
    void save(result.state,()=>{
      const r=result.redemption;
      if(r.status==='given'){preview(r);return}
      notify(r.status==='preparing'?(r.eventId?'답장을 보내고 가족 일정에 담았어요.':'준비를 시작했다고 전했어요.'):
        '도토리 '+number(r.cost)+'개가 돌아왔어요.');
    });
  }
  function update(kind:'cancel'|'prepare'|'receive',id:string){setError('');setSheet({kind,id});}
  function changePage(next:boolean){setNews(next);setError('');setEditing(false);}
  function photo(id:string){
    try{sessionStorage.setItem('moaStoryLink','reward:'+id);}catch{}
    onAlbum?.();
  }
  function newsCard(r:Redemption){
    const giver=person(r.giverId),recipient=person(r.memberId);
    const isGiver = adult && (r.giverId===memberId||!giver||giver.role!=='adult');
    const partner=giver?.name||'어른 가족';
    const event=state.events.find(e=>e.id===r.eventId);
    const completed=r.status==='given',cancelled=r.status==='cancelled',preparing=r.status==='preparing';
    const index=completed?2:preparing?1:0;
    const heading = cancelled?'기차가 돌아왔어요':completed?'선물이 도착했어요!':preparing?subject(partner)+' 준비하고 있어요':isGiver?subject(recipient?.name||'가족')+' 선물을 골랐어요':partner+'의 답장을 기다려요';
    return <article className="rail-news" key={r.id}>
      <div className="rail-news-top"><span>{family(r.memberId)}의 기차 · {day(r.date)}</span>
        {!cancelled&&<button type="button" onClick={()=>preview(r)}><Play size={15} fill="currentColor"/>다시 보기</button>}
      </div>
      <h3>{heading}</h3>
      <div className="rail-news-name">{r.title}<span><Acorn/>{number(r.cost)}개{cancelled?' 반환':''}</span></div>
      {!cancelled&&<ol className="rail-progress" aria-label="선물 진행 상황">
        {['출발','준비 중','도착'].map((s,i)=><li key={s} aria-current={i===index?'step':undefined} className={i<=index?'reached':''}><span>{(i<index||completed)&&<Check strokeWidth={3.5} size={18}/>}</span>{s}</li>)}
      </ol>}
      {r.reply&&<div className="rail-reply"><Avatar member={giver} size={40}/><span><b>{partner}의 답장</b>{r.reply}</span></div>}
      {event&&!cancelled&&<button type="button" className="rail-schedule" disabled={!onSchedule} onClick={()=>onSchedule?.(event.date)}>
        <CalendarDays size={19}/><span>{day(event.date)} {event.time}</span>가족 일정<ChevronRight size={16}/>
      </button>}
      {pending(r)&&<div className="rail-actions">
        {isGiver&&<button type="button" className={preparing?'rail-link':'rail-primary'} disabled={busy} onClick={()=>update('prepare',r.id)}>{preparing?'답장 · 일정 수정':'선물 준비할게요'}</button>}
        {preparing&&(r.memberId===memberId||isGiver)&&<button type="button" className="rail-primary" disabled={busy} onClick={()=>update('receive',r.id)}><Gift size={20}/>선물 받았어요</button>}
        {!preparing&&!isGiver&&<p>{partner} 프로필에서 준비 소식을 보낼 수 있어요.</p>}
        {(r.memberId===memberId||isGiver)&&<button type="button" className="rail-link" disabled={busy} onClick={()=>update('cancel',r.id)}>기차 취소</button>}
      </div>}
      {completed&&onAlbum&&<button type="button" className="rail-secondary" onClick={()=>photo(r.id)}><Camera size={18}/>함께한 사진 남기기</button>}
    </article>
  }
  const busyNote=error&&<p className="rail-error" role="alert">{error}</p>;
  return <div className="rail-station">
    {news ? <div className="rail-arrival"><img src="/art/ride.webp" alt="선물이 도착하는 기차역"/></div> :
      <div className={'rail-sky'+(loaded?' loaded':'')}>
        <div className="rail-purse"><span>{member?.name}의 도토리</span>
          <strong className={balance>99999?'big':''}><Acorn/>{number(balance)}개</strong>
          <button type="button" onClick={()=>setLedger(true)}>내역 <ChevronRight size={17}/></button>
        </div>
        <button type="button" className="rail-engine" onClick={()=>showRide({stage:'preview',title:selected?.title||'우리 가족의 선물',member:family(memberId),memberAvatar:member?.avatar,partner:preferred(selected?.title||'')?.name||'가족',partnerAvatar:preferred(selected?.title||'')?.avatar,cost:selected?.cost||1})} aria-label="움직이는 보상기차 미리 보기">
          <img src="/art/train.webp" alt=""/><i><Play size={14} fill="currentColor"/>미리 보기</i>
          {loaded&&<span aria-hidden="true"><Acorn/><Acorn/><Acorn/></span>}
        </button>
      </div>}
    <div className="rail-tabs" role="group" aria-label="보상기차 메뉴">
      <button type="button" aria-pressed={!news} onClick={()=>changePage(false)}>선물 고르기</button>
      <button type="button" aria-pressed={news} onClick={()=>changePage(true)}>기차 소식{underway.length>0&&<span>{underway.length}</span>}</button>
      {canManage && <button type="button" className="ac-open" disabled={busy} aria-haspopup="dialog"
        onClick={() => { setError(''); setManaging(true); }}>도토리 회수</button>}
    </div>
    {!news ? <>
      <header className="rail-head"><h2>우리집 선물함</h2>
        {state.rewards.length>0&&<button className="rail-link" type="button" onClick={()=>setEditing(!editing)}>{editing?'완료':'편집'}</button>}
        <button type="button" className="rail-add" onClick={onAddReward} aria-label="선물 추가"><Plus size={22}/></button>
      </header>
      <div className="rail-list">{state.rewards.map(reward=>{
        const checked=selected?.id===reward.id;
        return <button type="button" className="rail-card" key={reward.id} aria-pressed={checked&&!editing} disabled={busy} onClick={()=>editing?onEditReward(reward):pick(reward)}>
          <RewardArt reward={reward}/>
          <span className="rail-product"><strong>{reward.title}</strong><span><Acorn/>{number(reward.cost)}개</span></span>
          {editing?<Pencil size={19}/>:checked?<span className="rail-tick"><Check size={18} strokeWidth={3}/></span>:reward.cost>balance?<small>{number(reward.cost-balance)}개 부족</small>:<ChevronRight size={21}/>}
        </button>
      })}</div>
      {!selected ? <div className="rail-empty"><Gift size={36}/>가족과 함께 첫 선물을 정해 보세요.</div> :
        !editing&&<div className="rail-select">
          {missing>0&&<p aria-live="polite">도토리 <b>{number(missing)}개</b>만 더 모으면 출발!</p>}
          {ready ? <button className="rail-primary" disabled={busy} type="button" onClick={confirmSend}><TrainFront/>기차에 싣기</button> :
            goal?.id!==selected.id ? <button type="button" className="rail-primary" disabled={busy} onClick={pinGoal}><Heart/>이 선물을 목표로 정하기</button> :
            <button type="button" className="rail-primary" onClick={onEarnAcorns}>약속 지키러 가기</button>}
          {ready&&goal?.id!==selected.id&&<button type="button" className="rail-link" disabled={busy} onClick={pinGoal}>홈에서 이 선물 모으기</button>}
        </div>}
      <p className="rail-note">함께 놀자는 부탁은 도토리 없이도 할 수 있어요.</p>
    </>:<>
      <div className="rail-scope">
        <button type="button" aria-pressed={!whole} onClick={()=>setWhole(false)}>내 기차</button>
        <button type="button" aria-pressed={whole} onClick={()=>setWhole(true)}>가족 기차</button>
      </div>
      {underway.map(newsCard)}
      {!underway.length&&previous.length>0&&newsCard(previous[0])}
      {!visible.length&&<div className="rail-empty"><TrainFront size={34}/>아직 출발한 기차가 없어요.</div>}
      {previous.length>(underway.length?0:1)&&<details className="rail-past"><summary>지난 기차 이야기<ChevronDown size={18}/></summary>{previous.slice(underway.length?0:1).map(newsCard)}</details>}
    </>}
    {!sheet&&!managing&&busyNote}
    {isDemo&&onStartFamily&&<button type="button" className="rail-demo" onClick={onStartFamily}>체험 중 · 우리 가족 시작하기 <ChevronRight size={15}/></button>}

    {managing && canManage && <TrainDialog title="도토리 회수" busy={busy}
      onClose={() => { setManaging(false); setError(''); }}>
      <AcornReturns state={state} viewerId={viewerId} passengerId={memberId} busy={busy} save={save} error={error} clearError={() => setError('')}/>
    </TrainDialog>}

    {ledger&&<TrainDialog title="도토리 내역" busy={false} onClose={()=>setLedger(false)}>
      <dl className="rail-ledger"><div><dt>모은 도토리</dt><dd>{number(used+balance+taken)}개</dd></div>
        <div><dt>사용한 도토리</dt><dd>−{number(used)}개</dd></div>
        {taken>0&&<div><dt>회수한 도토리</dt><dd>−{number(taken)}개</dd></div>}
        <div><dt>남은 도토리</dt><dd>{number(balance)}개</dd></div></dl>
      <AcornHistory state={state} memberId={memberId}/>
      <p className="rail-note">선물을 고르는 동안은 도토리가 그대로예요. 기차가 출발할 때 한 번만 사용하고 선물을 받기 전 취소하면 돌려받아요.</p>
      <p className="rail-note">선물은 지정한 가족이 직접 준비해요. 기차 영상은 다시 봐도 도토리가 줄지 않아요.</p>
      {own.slice().reverse().map(r=><div className="rail-history" key={r.id}><span>{day(r.date)} · {r.title}</span><b>{r.status==='cancelled'?'취소':'−'+number(r.cost)+'개'}</b></div>)}
    </TrainDialog>}

    {ticket&&<TrainDialog title="출발 확인" busy={busy} onClose={closeSheet}>
      <div className="rail-paper">
        <RewardArt reward={selected?.id===ticket.rewardId?selected:{id:ticket.id,cost:ticket.cost,title:ticket.title,emoji:'🎁'}} ticket/>
        <h3>{ticket.title}</h3>
        <div className="rail-math">
          <label><Avatar member={person(giverId)} size={37}/><b>함께할 사람</b><select aria-label="함께할 사람" value={giverId} onChange={e=>setGiver(e.target.value)} disabled={busy}>{adults.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <div><Acorn/>내 도토리<b>{number(balance)}개</b></div>
          <div><Acorn/>사용할 도토리<b className="spent">−{number(ticket.cost)}개</b></div>
          <div><Acorn/>남은 도토리<b>{number(Math.max(0,balance-ticket.cost))}개</b></div>
        </div>
      </div>
      {isDemo&&<p className="rail-note">체험용 기차예요. 실제 가족 기록에는 남지 않아요.</p>}
      {busyNote}
      <button type="button" className="rail-primary" disabled={busy||!adults.some(a=>a.id===giverId)||balance<ticket.cost} onClick={depart}><TrainFront/>{busy?'저장 중…':'기차 출발!'}</button>
    </TrainDialog>}

    {sheet?.kind==='prepare'&&changing&&<TrainDialog title={changing.status==='preparing'?'답장과 일정':'선물 준비하기'} busy={busy} onClose={closeSheet}>
      <form className="rail-form" onSubmit={e=>{e.preventDefault();changeStatus(new FormData(e.currentTarget));}}>
        <div className="rail-reply"><Avatar member={person(changing.memberId)} size={44}/><span><b>{family(changing.memberId)}의 선물</b>{changing.title}</span></div>
        <label>한마디 남기기<input type="text" name="reply" defaultValue={changing.reply} maxLength={180} placeholder="토요일에 같이 하자!"/></label>
        <label>함께할 날짜 <small>선택</small><input type="date" name="date" defaultValue={schedule?.date}/></label>
        <label>시간 <small>선택</small><input type="time" name="time" defaultValue={schedule?.time}/></label>
        <p className="rail-note">{schedule?'날짜를 지우면 연결된 가족 일정도 지워져요.':'날짜를 정하면 가족 일정에도 추가해요.'}</p>
        {busyNote}
        <button type="submit" className="rail-primary" disabled={busy}>{busy?'저장 중…':'준비 소식 보내기'}</button>
      </form>
    </TrainDialog>}
    {(sheet?.kind==='cancel'||sheet?.kind==='receive')&&changing&&<TrainDialog title={sheet.kind==='cancel'?'기차를 돌아오게 할까요?':'선물을 받았나요?'} busy={busy} onClose={closeSheet}>
      <div className="rail-form">
        <strong>{family(changing.memberId)} · {changing.title}</strong>
        <p>{sheet.kind==='cancel'?'도토리 '+number(changing.cost)+'개가 돌아와요.'+(schedule?' 연결된 가족 일정도 지워져요.':''):'실제로 선물을 받았다면 완료해 주세요. 완료 후에는 취소하거나 도토리를 돌려받을 수 없어요.'}</p>
        {busyNote}
        <button type="button" className="rail-primary" disabled={busy} onClick={()=>changeStatus()}>{busy?'저장 중…':sheet.kind==='cancel'?'취소하고 도토리 돌려받기':'선물을 받았어요'}</button>
      </div>
    </TrainDialog>}
    {ride&&<TrainRide {...ride} onClose={()=>showRide(null)}/>}
  </div>;
}
