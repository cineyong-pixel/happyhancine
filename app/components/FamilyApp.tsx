'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Home,Heart,CalendarDays,Wallet as WalletIcon,Users,Plus,ArrowUpRight,ArrowRight,ChevronRight,ChevronLeft,Check,CheckCheck,MoreHorizontal,Settings,Sun,CloudCheck,CloudOff,RefreshCw,Sprout,Gift,MessageCircle,Target,NotebookPen,Menu,X,Pencil,Trash2,Calendar,Clock,Leaf,Star,Bell,CheckCircle2,DoorOpen,TrainFront,ArrowLeft} from 'lucide-react';
import type {FamilyState,Task,Goal,FamilyEvent,Member,Wish} from '@/lib/types';
import {makeDemoState,makeEmptyState,koreaDate,uid,pointsFor,todayTasks} from '@/lib/data';
import {Avatar,Modal,Empty,Progress} from './Common';
import Wallet from './Wallet';
import Family from './Family';
import FrontDoor from './FrontDoor';
import Daily, {nextGoal} from './Daily';
import PromiseDetail, {getPartner} from './PromiseDetail';
import {TrainRide,type RideProps} from './TrainRide';
import {wishTurn} from '@/lib/wishes';
import {readChoice, rememberChoice, restoreViewer} from '@/lib/viewer';
import FamilyLink from './FamilyLink';
import AccountPanel from './AccountPanel';
import { useAppInstall } from './AppInstall';
import FamilyDirectory, {type AppSection} from './FamilyDirectory';
import PromiseStory, {promiseMode, type PromiseMode} from './PromiseStory';
import WishEditor from './WishEditor';
import {buildWishActivities,type ActivityTask,type ActivityEvent} from '@/lib/wishes';
type Tab='today'|'promises'|'schedule'|'wallet'|'family'|'porch';
type Sheet={type:'account'}|{type:'profile'}|{type:'news'}|{type:'task',item?:Task,kind?:Task['kind']}|{type:'goal',item?:Goal}|{type:'progress',item:Goal}|{type:'event',item?:FamilyEvent,date?:string}|{type:'wish',item?:Wish}|{type:'start'}|{type:'quick'}|null;
const BookHeartIcon=Heart;
const NAV=[{id:'today',label:'홈',icon:Home},{id:'promises',label:'약속',icon:BookHeartIcon},{id:'wallet',label:'보상기차',icon:TrainFront},{id:'family',label:'우리집',icon:Users}] as const;
const VALID_VIEWS:Tab[]=['today','promises','schedule','wallet','family','porch'];
const KINDS={task:'할 일',promise:'약속',rule:'가족 규칙'};
const REPEATS={once:'한 번',daily:'매일',weekdays:'평일마다'};
function addDays(s:string,n:number){const d=new Date(s+'T12:00:00+09:00');d.setDate(d.getDate()+n);return koreaDate(d)}
function shortDate(s:string){if(!s)return '';const [y,m,d]=s.split('-');return `${Number(m)}월 ${Number(d)}일`}
function completeKey(t:Task,date:string){return t.repeat==='once'?t.date:date}
function isDone(t:Task,date:string){return t.completions.includes(completeKey(t,date))}
function matchesMember(id:string,active:string){return active==='all'||id==='all'||id===active}
function dueTasks(state:FamilyState,date:string,active='all'):ActivityTask[]{
 const matches=(t:ActivityTask)=>matchesMember(t.memberId,active)||!!t.sourceWishId&&state.wishes.some(w=>w.id===t.sourceWishId&&w.fromId===active);
 const normal=(todayTasks(state,date,'all') as ActivityTask[]).filter(matches);
 const overdue=state.tasks.filter(t=>t.repeat==='once'&&t.date<date&&!isDone(t,date)&&matches(t)) as ActivityTask[];
 return [...overdue,...normal].sort((a,b)=>Number(isDone(a,date))-Number(isDone(b,date))||(a.repeat==='once'?a.date:date).localeCompare(b.repeat==='once'?b.date:date)||Number(!!b.sourceWishId)-Number(!!a.sourceWishId));
}
function wishSourceLabel(state:FamilyState,wishId?:string){return state.wishes.find(w=>w.id===wishId)?.dueDate===undefined?'부탁함 · 등록일 기준':'부탁함 연결'}
type Account = {ready:boolean; smsReady:boolean; username?:string; phoneLinked?:boolean; id?:string};
export default function FamilyApp({initialView='today',initialSection,previewOnly,account}:{initialView?:string;initialSection?:string;previewOnly:boolean;account?:Account}){
 const { shortcut, guide, menuAction } = useAppInstall();
 const [browsing,setBrowsing]=useState(false);
 useEffect(()=>{
   if(!account)return;
   const onSession=(e:StorageEvent)=>{if(e.key==='moa.session.changed')window.location.reload()};
   const restored=(e:PageTransitionEvent)=>{if(e.persisted)window.location.reload()};
   window.addEventListener('storage',onSession);
   window.addEventListener('pageshow',restored);
   return ()=>{window.removeEventListener('storage',onSession);window.removeEventListener('pageshow',restored)};
 },[account]);
 const [state,setState]=useState<FamilyState>(()=>makeDemoState());const [tab,setTab]=useState<Tab>(()=>initialView==='family'&&initialSection==='wishes'?'promises':VALID_VIEWS.includes(initialView as Tab)?initialView as Tab:'today');const [walletTab,setWalletTab]=useState<'money'|'rewards'|'investments'>(initialSection==='train'?'rewards':initialSection==='investments'?'investments':'money');const [familyTab,setFamilyTab]=useState<'home'|'heart'|'wishes'|'album'|'settings'>(['heart','wishes','album','settings'].includes(initialSection||'')?initialSection as 'heart'|'wishes'|'album'|'settings':'home');const [active,setActive]=useState('kid1');
 const [ride,setRide]=useState<Omit<RideProps,'onClose'>|null>(null);
 const [earned,setEarned]=useState<number>();
 const [calendarStart,setCalendarStart]=useState('');
 const [seen,setSeen]=useState(''),[detailId,setDetailId]=useState('');
 const [scope,setScope]=useState('');
 const scopeRef=useRef('');
 const [passenger,setPassenger]=useState<string>();
 const [isDemo,setDemo]=useState(true);const [loaded,setLoaded]=useState(false);const [authorized,setAuthorized]=useState(false);const [saving,setSaving]=useState(false);const [connection,setConnection]=useState<'ok'|'offline'|'preview'>('ok');const [sheet,setSheet]=useState<Sheet>(null);const [toast,setToast]=useState('');const [conf,setConf]=useState<{title:string,body:string,action:()=>Promise<void>}|null>(null);const [mobileMenu,setMobileMenu]=useState(false);const [promiseTab,setPromiseTab]=useState<PromiseMode>(()=>promiseMode(initialSection));const [today,setToday]=useState(koreaDate());
 const loadSequence=useRef(0);const version=useRef(0),savingRef=useRef(false),stateRef=useRef(state),demoRef=useRef(true),toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 function notify(text:string){setToast(text);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),4200)}
 function acceptState(next:FamilyState){stateRef.current=next;setState(next);setActive(a=>a==='all'||next.members.some(m=>m.id===a)?a:'all')}
 async function load(initial=false, refreshAfterConflict=false){
  if(previewOnly){if(initial)setActive(restoreViewer(stateRef.current.members,readChoice('moa.profile.preview')));setLoaded(true);return}
  const requestedVersion=version.current,sequence=++loadSequence.current;
  const obsolete=()=>sequence!==loadSequence.current||(!refreshAfterConflict&&savingRef.current)||requestedVersion!==version.current;
  try{const res=await fetch('/api/state',{cache:'no-store'});if(obsolete())return;if(res.status===401){if(account?.id||!demoRef.current){window.location.reload();return}setAuthorized(false);setConnection('preview');return}if(!res.ok)throw Error();const json=await res.json() as {state:FamilyState|null,version:number,scope?:string};if(obsolete())return;if(account?.id && json.scope?.split(':')[0]!==account.id){window.location.reload();return}
 setAuthorized(true);setConnection('ok');if(!initial&&!demoRef.current&&((json.scope||'')!==scopeRef.current||!json.state)){window.location.reload();return}
 scopeRef.current=json.scope||'';setScope(scopeRef.current);
 if(json.state){if(!demoRef.current&&version.current===json.version)return;
 if(demoRef.current)setActive(restoreViewer(json.state.members,readChoice('moa.profile.'+(json.scope||''))))
 version.current=json.version;demoRef.current=false;setDemo(false);acceptState(json.state)}else if(initial){version.current=0;demoRef.current=true;setDemo(true);
  const current=new URL(window.location.href);
  if(!account&&current.searchParams.get('start')==='1'){
   current.searchParams.delete('start');
   window.history.replaceState(null,'',current.pathname+current.search+current.hash);
   setSheet({type:'start'});
  }
 }}catch{if(!obsolete())setConnection('offline')}finally{if(sequence===loadSequence.current)setLoaded(true)}}
 useEffect(()=>{
  const focus=()=>{if(!document.hidden&&!savingRef.current){setToday(koreaDate());void load()}};
  const controller=new AbortController();
  const options={signal:controller.signal};
  window.addEventListener('focus',focus,options);
  window.addEventListener('online',focus,options);
  const timer=setInterval(focus,30000);
  // Let the first render settle and avoid a duplicate initial GET in Strict Mode.
  queueMicrotask(()=>{if(!controller.signal.aborted)void load(true)});
  return()=>{controller.abort();clearInterval(timer)};
 },[]);
 async function commit(next:FamilyState,real=false,expectedVersion?:number,immediate=false):Promise<boolean>{
  if(expectedVersion!==undefined&&expectedVersion!==version.current){notify('새 기록이 들어왔어요. 내용을 확인하고 다시 저장해 주세요.');return false}
  if(savingRef.current){notify('저장 중이에요. 잠시만 기다려 주세요.');return false}
  if(!next.members.length){notify('가족은 한 명 이상이어야 해요.');return false}
  const saveDay=koreaDate();
  if(next.members.some(m=>pointsFor(next,m.id,saveDay)<0)){
    notify('도토리가 부족해요. 선물 신청과 회수 내역을 확인해 주세요.');return false
  }
  if(demoRef.current&&!real){acceptState(next);return true}
  if(!authorized){notify('기록을 저장하려면 먼저 로그인해 주세요.');return false}
  savingRef.current=true;setSaving(true);
  // Only preview reversible actions. The confirmed version and snapshot stay
  // unchanged until the server accepts this exact write.
  if(immediate)setState(next);
  try{
    const res=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json','x-moa-family':scope},body:JSON.stringify({state:next,version:version.current})});
    if(res.status===409){
      if(immediate)setState(stateRef.current);
      await load(false,true);
      notify('다른 기기에서 기록이 바뀌었어요. 확인 후 다시 눌러 주세요.');return false
    }
    const json=await res.json() as {version?:number,error?:string};
    if(!res.ok){
      if(res.status===401){setAuthorized(false);if(account?.id)window.location.reload()}
      if(res.status>=500)setConnection('offline');
      notify(json.error||'기록을 저장하지 못했어요.');return false
    }
    if(json.version!==version.current+1)throw Error('저장 결과를 확인하지 못했어요. 새로고침 후 확인해 주세요.');
    version.current=json.version;acceptState(next);demoRef.current=false;setDemo(false);setConnection('ok');return true
  }catch(err){
    notify(err instanceof TypeError?'연결을 확인한 뒤 다시 눌러 주세요.':'저장 결과를 확인하지 못했어요. 다시 연결해 주세요.');
    setConnection('offline');return false
  }finally{
    if(immediate)setState(stateRef.current);
    savingRef.current=false;setSaving(false)
  }
 }
 function selectLocation(next:Tab,section?:AppSection){ if(next!=='schedule')setCalendarStart('');
  if(next==='family'&&section==='wishes'){next='promises';}
  setPassenger(undefined);setDetailId('');setTab(next);setWalletTab(section==='train'?'rewards':section==='investments'?'investments':'money');
  setFamilyTab(section==='album'?'album':section==='settings'?'settings':section==='heart'?'heart':'home');
  setPromiseTab(promiseMode(section));setMobileMenu(false);setSheet(null);setConf(null);
 }
 function navigate(next:Tab,section?:AppSection){
  if(next==='family'&&section==='wishes')next='promises';
  selectLocation(next,section);const url=new URL(window.location.href);
  if(next==='today')url.searchParams.delete('view');else url.searchParams.set('view',next);
  if(section)url.searchParams.set('section',section);else url.searchParams.delete('section');
  const path=url.pathname+url.search+url.hash;if(path!==window.location.pathname+window.location.search+window.location.hash)window.history.pushState(null,'',path);
  window.scrollTo({top:0,behavior:'instant'});
  requestAnimationFrame(()=>{const heading=document.querySelector<HTMLElement>('#main-content h1');heading?.setAttribute('tabindex','-1');heading?.focus({preventScroll:true});});
 }
 useEffect(()=>{const back=()=>{const url=new URL(window.location.href);const view=url.searchParams.get('view') as Tab;selectLocation(VALID_VIEWS.includes(view)?view:'today',url.searchParams.get('section') as AppSection||undefined);};window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);},[]);
 function primaryNavigate(view:Tab){navigate(view,view==='wallet'?'train':undefined)}

 function openWish(wishId:string){const wish=stateRef.current.wishes.find(w=>w.id===wishId);if(!wish){notify('이미 정리된 부탁이에요. 목록을 다시 확인해 주세요.');return}setSheet({type:'wish',item:wish})}
 function openTask(task:ActivityTask){if(task.sourceWishId){openWish(task.sourceWishId);return}setSheet({type:'task',item:task})}
 function openEvent(event:ActivityEvent){if(event.sourceWishId){openWish(event.sourceWishId);return}setSheet({type:'event',item:event})}
 async function toggle(t:ActivityTask){if(t.sourceWishId){const wish=stateRef.current.wishes.find(w=>w.id===t.sourceWishId);if(!wish){notify('이미 정리된 부탁이에요.');return}const done=wish.status==='done';if(await commit({...stateRef.current,wishes:stateRef.current.wishes.map(w=>w.id===wish.id?{...w,status:done?'accepted':'done'}:w)},false,renderVersion,true))notify(done?'부탁을 다시 열었어요. 약속과 일정에도 반영했어요.':'부탁을 해냈어요! 부탁함에도 완료로 표시했어요.');return}const key=completeKey(t,today),done=t.completions.includes(key);const next={...stateRef.current,tasks:stateRef.current.tasks.map(x=>x.id===t.id?{...x,completions:done?x.completions.filter(d=>d!==key):[...x.completions,key]}:x)};const before=pointsFor(stateRef.current,t.memberId);
 if(await commit(next,false,renderVersion,true)){
  const m=next.members.find(m=>m.id===t.memberId);
  if(m&&!done&&t.points>0){
    const r=nextGoal(next,m), other=getPartner(next,t);
    setEarned(t.points);setTimeout(()=>setEarned(undefined),1800);
    if(r&&before<r.cost&&pointsFor(next,m.id)>=r.cost){
      const guardian=next.members.find(x=>x.id!==m.id&&r.title.includes(x.name))||next.members.find(x=>x.id===other?.memberId)||next.members.find(x=>x.role==='adult'&&x.id!==m.id);
      setRide({stage:'goal',before,cost:r.cost,task:t.title,earned:t.points,title:r.title,member:m.name,partner:guardian?.name||'우리 가족',memberAvatar:m.avatar,partnerAvatar:guardian?.avatar});return
    }
  }
  notify(done?'완료를 취소했어요.':t.memberId==='all'?'우리 가족이 함께 해냈어요!':`${stateRef.current.members.find(m=>m.id===t.memberId)?.name||'가족'}${stateRef.current.members.find(m=>m.id===t.memberId)?.role==='adult'?'도':'가'} 약속을 지켰어요${t.points>0?' · 도토리 +'+t.points+'개 🌰':''}`)}
 }
 function removeTask(t:ActivityTask){if(t.sourceWishId){setConf({title:'이 부탁을 지울까요?',body:'부탁함과 연결된 약속·일정에서도 함께 정리돼요.',action:async()=>{if(await commit({...stateRef.current,wishes:stateRef.current.wishes.filter(w=>w.id!==t.sourceWishId)})){setConf(null);notify('부탁과 연결된 약속·일정을 정리했어요.')}}});return}setConf({title:'이 약속을 지울까요?',body:'완료 기록과 모은 도토리도 함께 정리돼요. 이미 쓴 도토리가 있다면 삭제할 수 없어요.',action:async()=>{if(await commit({...stateRef.current,tasks:stateRef.current.tasks.filter(x=>x.id!==t.id).map(x=>t.pairId&&x.pairId===t.pairId?{...x,pairId:undefined}:x)})){setConf(null);notify('약속을 삭제했어요.')}}})}
 const activityState=useMemo(()=>({...state,...buildWishActivities(state)}),[state]);
 const renderVersion=version.current;const currentMember=state.members.find(m=>m.id===active);const tasks=dueTasks(activityState,today,active);const done=tasks.filter(t=>isDone(t,today)).length;const ratio=tasks.length?Math.round(done/tasks.length*100):0;const goals=state.goals.filter(g=>matchesMember(g.memberId,active));const remaining=tasks.length-done;const upcoming=activityState.events.filter(e=>e.date>=today&&!e.wishCompleted&&(matchesMember(e.memberId,active)||state.wishes.some(w=>w.id===e.sourceWishId&&w.fromId===active))).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));const week=Array.from({length:7},(_,i)=>{const date=addDays(today,i-6),ts=todayTasks(activityState,date,active);return {date,total:ts.length,done:ts.filter(t=>isDone(t,date)).length}});const weekTotal=week.reduce((a,x)=>a+x.total,0),weekDone=week.reduce((a,x)=>a+x.done,0);const primary=tab==='today'?'today':tab==='promises'?'promises':tab==='wallet'&&walletTab==='rewards'?'wallet':'family';const pageLabel=tab==='porch'?'우리집 현관':tab==='schedule'?'가족 일정':tab==='wallet'?(walletTab==='rewards'?'보상기차':'가족 지갑'):tab==='family'?(familyTab==='home'?'우리집':familyTab==='heart'?'마음 나눔':familyTab==='album'?'우리집 앨범':'가족과 설정'):NAV.find(n=>n.id===tab)?.label||'우리집';
 const mainTitle = tab==='promises'?'우리집 약속이야기':tab==='family'&&familyTab==='heart'?'가족톡':pageLabel;
 const isStory=tab==='family'&&familyTab==='album';
 const switched=(id:string)=>{
  setActive(id);setPassenger(undefined);setSheet(null);
  rememberChoice('moa.profile.'+(previewOnly?'preview':scope),id);
 };
 const homeName=tab==='today'?'모아집':tab==='family'&&familyTab==='home'?'우리집':'';
 function backPage(){
  if(tab==='promises'&&promiseTab!=='list'){navigate('promises');return}
  if(tab==='porch'||tab==='schedule'||tab==='family'||(tab==='wallet'&&walletTab!=='rewards')){navigate('family');return}
  navigate('today')
 }
 const notices=state.wishes.filter(w=>active==='all'?w.status==='open':wishTurn(w,active)), gifts=state.redemptions.filter(r=>(r.status==='requested'||r.status==='preparing')&&(active==='all'||r.memberId===active||r.giverId===active||(!r.giverId&&currentMember?.role==='adult'))),notes=state.messages.filter(m=>m.toId==='all'||active==='all'||m.toId===active).slice(-3).reverse();
 const signature=JSON.stringify([active,notices,gifts,notes]);
 const selectedTask=activityState.tasks.find(t=>t.id===detailId);
 const hasAlerts=!!(notices.length+gifts.length+notes.length)&&signature!==seen;
 const nav=<nav aria-label="주 메뉴" className="mj-tabs">{NAV.map(n=><button key={n.id} aria-current={n.id===primary?'page':undefined} onClick={()=>primaryNavigate(n.id)}><n.icon size={25} strokeWidth={n.id===primary?2.35:1.95}/>{n.label}</button>)}</nav>;
 const profileButton=<button className="mj-profile" onClick={()=>setSheet({type:'profile'})} aria-label="보는 가족 선택"><Avatar member={currentMember} size={42}/><span>{currentMember?.name||'가족 전체'}</span></button>;
 const startButton=previewOnly
  ? <button className="mj-start" aria-label="체험 중, 로그인 또는 회원가입" onClick={()=>setSheet({type:'account'})}>로그인<span> · 회원가입</span></button>
  : isDemo&&loaded&&!(tab==='family'&&familyTab==='settings')?<button className="mj-start" aria-label="예시 둘러보기, 우리 가족 시작하기" onClick={()=>setSheet({type:'start'})}>체험 중<span> · 시작하기</span></button>:null;
 const brand=<button className="mj-brand" onClick={()=>navigate('today')}><img src="/art/logo.webp" alt=""/>{homeName||'모아집'}</button>;
 if(!loaded)return <div className="mj-opening" role="status"><img src="/art/logo.webp" width="66" height="66" alt=""/>모아집</div>;
 const openAccount=()=>setSheet({type:'account'});
 const closeSheet=()=>setSheet(null);
 const accountModal=sheet?.type==='account'&&account&&<Modal title="모아집 계정" onClose={closeSheet}>
   <AccountPanel {...account} initial={account.username?'account':'login'} onClose={closeSheet}/>
 </Modal>;
 if(account && !account.id && account.ready && !browsing) return <main className="ma-entry">
   <section className="ma-card">
    <AccountPanel {...account} initial="login" headerAction={shortcut} onClose={()=>setBrowsing(true)} reloadAfterLogin={initialView==='family'&&initialSection==='settings'}/>
    <button className="ma-link ma-demo" onClick={()=>setBrowsing(true)}>예시 가족으로 체험하기<ChevronRight size={18}/></button>
   </section>
   {guide}
 </main>;
 if(account?.id && isDemo) return <main className="ma-entry mj-app">
   <section className="ma-card ma-first">
    <div className="mj-welcome-tools"><img src="/art/logo.webp" width="68" height="68" alt="모아집"/>{shortcut}</div>
    <h1>{account.username}님, 반가워요!</h1>
    {connection==='offline'?<><p>가족 기록을 불러오지 못했어요.</p><button className="ma-main" onClick={()=>load(true)}>다시 불러오기</button></>:<>
     <p>우리집을 만들거나 가족이 보내 준 초대 링크를 눌러 참여해 보세요.</p>
     <button className="ma-main" onClick={()=>setSheet({type:'start'})}>우리집 만들기</button>
     <FamilyLink expectedUserId={account?.id} authorized={authorized} isDemo/>
    </>}
    <button className="ma-link" onClick={openAccount}>내 계정 · 로그아웃</button>
    {toast&&<p className="ma-error" role="alert">{toast}</p>}
   </section>
   {sheet?.type==='start'&&<StartModal authorized={authorized} saving={saving} onClose={closeSheet} onStart={async next=>{
     if(await commit(next,true)){switched(next.members.find(m=>m.role==='child')?.id||'all');navigate('today');notify('우리집이 생겼어요!')}
   }}/>}
   {accountModal}
   {guide}
 </main>;
 return <div className="app-shell refined-app mj-app">
 {accountModal}
 <a className="skip-link" href="#main-content">본문으로 바로가기</a>
 <header className={'mj-bar'+(isStory?' is-story':'')}>
  <div className="mj-bar-inner">
   <div className="mj-bar-wide"><button className="mj-brand" onClick={()=>navigate('today')}><img src="/art/logo.webp" alt=""/>모아집</button></div>
   <div className="mj-bar-narrow">{homeName?brand:<><button aria-label="뒤로" onClick={backPage}><ChevronLeft size={27}/></button><b>{mainTitle}</b></>}</div>
   {nav}
   <div className="mj-tools">
    {shortcut}
    {startButton}
    {saving&&<span className="mj-saver" role="status" aria-label="저장 중"><RefreshCw className="spin" size={17}/></span>}
    <button className={('mj-bell'+(hasAlerts?' has-new':'')+(tab!=='today'?' desk':'')).trim()} aria-label="가족 소식" onClick={()=>{setSeen(signature);setSheet({type:'news'})}}><Bell size={25}/></button>
    {profileButton}
   </div>
  </div>
 </header>
 <main id="main-content" key={isDemo?'demo':'family'} className={'mj-content mj-view-'+(tab==='wallet'?walletTab:tab==='family'?familyTab==='home'?'hub':familyTab:tab)}>
 {tab!=='today'&&!isStory&&<div className="mj-desk-title">{!homeName&&<button aria-label="뒤로" onClick={backPage}><ChevronLeft/></button>}<h1>{mainTitle}</h1></div>}
 {connection==='offline'&&<div className="connection-banner">연결을 확인해 주세요. 새 기록은 저장되지 않을 수 있어요.<button onClick={()=>load()}>다시 연결</button></div>}
 {previewOnly&&tab==='today'&&<p className="ma-sample">체험 중 · 새로고침하면 기록이 사라져요.</p>}
 {tab==='today'&&<Daily state={state} tasks={tasks} events={upcoming} today={today} active={active} saving={saving} onToggle={toggle} onOpen={t=>setDetailId(t.id)} onAdd={()=>setSheet({type:'task',kind:'promise'})} go={navigate} onAddWish={()=>setSheet({type:'wish'})} earned={earned}/>}
 {tab==='promises'&&<PromiseStory state={state} tasks={activityState.tasks} today={today} active={active} mode={promiseTab} onMode={mode=>navigate('promises',mode==='list'?undefined:mode)} onAdd={()=>setSheet(promiseTab==='goals'?{type:'goal'}:{type:'task',kind:promiseTab==='rules'?'rule':'promise'})} calendar={<Schedule initialDate={today} state={activityState} active={active} today={today} onAdd={date=>setSheet({type:'event',date})} onEdit={openEvent}/>} onDetail={t=>setDetailId(t.id)} onToggle={toggle} saving={saving} onAddWish={()=>setSheet({type:'wish'})} onOpenWish={openWish} onSaveWish={item=>commit({...state,wishes:state.wishes.map(w=>w.id===item.id?item:w)},false,renderVersion,true)} renderGoal={g=><GoalCard goal={g} state={state} onEdit={()=>setSheet({type:'goal',item:g})} onProgress={()=>setSheet({type:'progress',item:g})}/>}/>}
 {tab==='schedule'&&<Schedule initialDate={calendarStart||today} state={activityState} active={active} today={today} onAdd={date=>setSheet({type:'event',date})} onEdit={openEvent}/>}
 {tab==='wallet'&&<Wallet key={JSON.stringify([active,walletTab,passenger])} initialPassengerId={passenger} initialTab={walletTab} onStartFamily={previewOnly?undefined:()=>setSheet({type:'start'})} onEarnAcorns={()=>navigate('promises')} onSchedule={date=>{setCalendarStart(date);navigate('schedule')}} onAlbum={()=>navigate('family','album')} state={state} activeMemberId={active} onChange={next=>commit(next,false,renderVersion)} notify={notify} isDemo={isDemo}/>}
 {tab==='family'&&(familyTab==='home'?<FamilyDirectory state={state} active={active} onSelect={id=>{switched(id);navigate('today')}} onQuick={()=>setSheet({type:'quick'})} onNavigate={navigate} onInstall={menuAction}/>:<>
 {familyTab==='settings'&&account&&<button className="mj-connect" onClick={openAccount}><Users size={20}/>{account.username?'내 계정 · '+account.username:'로그인 · 회원가입'}</button>}
 {familyTab==='settings'&&!previewOnly&&<><FamilyLink expectedUserId={account?.id} authorized={authorized} isDemo={isDemo}/>{isDemo&&<button className="mj-do" onClick={()=>setSheet({type:'start'})}>우리 가족 시작하기</button>}</>}
 <Family key={familyTab} familyScope={scope} supabase={!!account} onSync={()=>load()} embedded onBack={()=>navigate('family')} initialTab={familyTab} state={state} activeMemberId={active} onChange={next=>commit(next,false,renderVersion)} notify={notify} isDemo={isDemo}/>
 </>)}
 {tab==='porch'&&<FrontDoor key={JSON.stringify([scope,active,authorized,isDemo])} familyScope={account?.id?scope:undefined} preferenceKey={'moa.porch.'+(isDemo?'preview':scope)+'.'+active} previewOnly={previewOnly} state={state} activeMemberId={active} isDemo={isDemo} authorized={authorized} onStartFamily={()=>setSheet({type:'start'})} notify={notify}/>}
 </main>
 <div className="mj-dock">{nav}</div>
 {selectedTask&&<PromiseDetail state={state} task={selectedTask} today={today} saving={saving} onClose={()=>setDetailId('')} onToggle={toggle} onEdit={openTask} onDelete={removeTask} onMessage={()=>navigate('family','heart')}/>}
 {ride&&<TrainRide {...ride} onClose={()=>setRide(null)}/>}
 {sheet?.type==='profile'&&<Modal title="누구의 하루를 볼까요?" onClose={()=>setSheet(null)}>
  <div className="mj-identities">{[undefined,...state.members].map(m=><button key={m?.id||'all'} aria-pressed={(m?.id||'all')===active} onClick={()=>switched(m?.id||'all')}><Avatar member={m} size={56}/><span>{m?.name||'가족 전체'}</span></button>)}</div>
  <button className="mj-connect" onClick={()=>navigate('family','settings')}><Settings size={20}/>{previewOnly?'가족 관리':'가족 관리 · 초대'}</button>
  {isDemo&&!previewOnly&&<button className="mj-do" onClick={()=>setSheet({type:'start'})}>우리 가족 시작하기</button>}
  {account&&<button className="mj-connect" onClick={openAccount}><Users size={20}/>{account.username?'내 계정 · 로그아웃':'로그인 · 회원가입'}</button>}
  {!account&&!isDemo&&<a className="mj-logout"  target="_top" href="/signout-with-chatgpt?return_to=%2F">로그아웃</a>}
 </Modal>}
 {sheet?.type==='news'&&<Modal title="가족 소식" onClose={()=>setSheet(null)}>
 <div className="mj-home-info">
 {notices.map(w=><button key={w.id} onClick={()=>navigate('promises','wishes')}><img src="/art/wish.webp" alt=""/><span><b>부탁함 · 답장 기다리는 중</b><small>{w.title}</small></span><ChevronRight/></button>)}
 {gifts.map(r=><button key={r.id} onClick={()=>{navigate('wallet','train');setPassenger(r.memberId)}}><img src="/art/acorn.webp" alt=""/><span><b>{r.title}</b><small>{r.reply||'보상기차 소식이 있어요.'}</small></span><ChevronRight/></button>)}
 {notes.map(m=><button key={m.id} onClick={()=>navigate('family','heart')}><Avatar member={state.members.find(o=>o.id===m.fromId)}/><span><b>{state.members.find(o=>o.id===m.fromId)?.name}</b><small>{m.text}</small></span><ChevronRight/></button>)}
 {!notices.length&&!gifts.length&&!notes.length&&<p>새 소식이 오면 여기에서 알려드릴게요.</p>}
 </div>
 </Modal>}
 {toast&&<div className="toast" role="status"><CheckCircle2 size={19}/>{toast}<button aria-label="알림 닫기" onClick={()=>setToast('')}><X size={15}/></button></div>}
 {sheet?.type==='quick'&&<Modal title="무엇을 모아볼까요?" subtitle="우리 가족의 하루에 작은 기록을 더해요." onClose={()=>setSheet(null)}><div className="quick-grid">{[{label:'할 일 · 약속',desc:'오늘 해낼 작은 일',icon:CheckCheck,type:'task'},{label:'가족 일정',desc:'함께 보내는 시간',icon:CalendarDays,type:'event'},{label:'함께하는 목표',desc:'하나씩 이루는 꿈',icon:Target,type:'goal'},{label:'마음 한 조각',desc:'고마움과 사랑 표현',icon:Heart,type:'love'}].map(x=><button key={x.type} onClick={()=>{if(x.type==='love'){setSheet(null);navigate('family','heart')}else setSheet({type:x.type} as Sheet)}}><x.icon size={25}/><strong>{x.label}</strong><span>{x.desc}</span></button>)}</div></Modal>}
 {sheet?.type==='start'&&previewOnly&&<Modal title="모아집 체험 중" subtitle="예시 가족과 함께 약속과 보상을 써 볼 수 있어요. 새로고침하면 체험 기록이 사라져요." onClose={()=>setSheet(null)}>
   <button className="mj-do" onClick={()=>setSheet(null)}>계속 둘러보기</button>
 </Modal>}
 {sheet?.type==='start'&&!previewOnly&&<StartModal authorized={authorized} saving={saving} onClose={()=>setSheet(null)} onStart={async next=>{if(await commit(next,true)){switched(next.members.find(m=>m.role==='child')?.id||'all');navigate('today');setSheet(null);notify('우리 가족의 모아집이 생겼어요. 반가워요! 🏡')}}}/>}
 {sheet?.type==='task'&&<TaskModal item={sheet.item} kind={sheet.kind} state={state} active={active} today={today} saving={saving} onClose={()=>setSheet(null)} onSave={async (item,pair)=>{const exists=state.tasks.some(t=>t.id===item.id);if(await commit({...stateRef.current,tasks:exists?stateRef.current.tasks.map(t=>t.id===item.id?item:t):[...stateRef.current.tasks,item,...(pair?[pair]:[])]})){setSheet(null);notify('약속을 저장했어요.')}}}/>}
 {sheet?.type==='wish'&&<WishEditor state={state} wish={sheet.item} currentId={active==='all'?state.members[0]?.id||'':active} saving={saving} onClose={()=>setSheet(null)} onSave={async item=>{const existing=stateRef.current.wishes.some(w=>w.id===item.id);if(sheet.item&&!existing){notify('이미 정리된 부탁이에요. 새로고침 후 확인해 주세요.');return false}const ok=await commit({...stateRef.current,wishes:existing?stateRef.current.wishes.map(w=>w.id===item.id?item:w):[...stateRef.current.wishes,item]},false,renderVersion);if(ok)notify(existing?'부탁을 저장했어요.':'부탁을 보냈어요. 보낸 부탁에서 확인할 수 있어요.');return ok}} onDelete={sheet.item?async item=>{const ok=await commit({...stateRef.current,wishes:stateRef.current.wishes.filter(w=>w.id!==item.id)},false,renderVersion);if(ok)notify('부탁과 연결된 약속·일정을 정리했어요.');return ok}:undefined}/>}
 {sheet?.type==='goal'&&<GoalModal item={sheet.item} state={state} active={active} saving={saving} onClose={()=>setSheet(null)} onSave={async item=>{if(await commit({...stateRef.current,goals:stateRef.current.goals.some(g=>g.id===item.id)?stateRef.current.goals.map(g=>g.id===item.id?item:g):[...stateRef.current.goals,item]})){setSheet(null);notify('목표를 저장했어요.')}}} onDelete={sheet.item?()=>{setSheet(null);setConf({title:'이 목표를 지울까요?',body:'목표와 진행 기록이 삭제돼요.',action:async()=>{if(await commit({...stateRef.current,goals:stateRef.current.goals.filter(g=>g.id!==sheet.item?.id)})){setConf(null);setSheet(null);notify('목표를 삭제했어요.')}}});}:undefined}/>}
 {sheet?.type==='progress'&&<ProgressModal goal={sheet.item} saving={saving} onClose={()=>setSheet(null)} onSave={async value=>{if(await commit({...stateRef.current,goals:stateRef.current.goals.map(g=>g.id===sheet.item.id?{...g,current:value}:g)})){setSheet(null);notify(value>=sheet.item.target?'우리의 목표를 이뤘어요! 🎉':'목표에 한 걸음 더 가까워졌어요.')}}}/>}
 {sheet?.type==='event'&&<EventModal item={sheet.item} date={sheet.date||today} state={state} active={active} saving={saving} onClose={()=>setSheet(null)} onSave={async item=>{if(await commit({...stateRef.current,events:stateRef.current.events.some(e=>e.id===item.id)?stateRef.current.events.map(e=>e.id===item.id?item:e):[...stateRef.current.events,item]})){setSheet(null);notify('일정을 저장했어요.')}}} onDelete={sheet.item?()=>{setSheet(null);setConf({title:'이 일정을 지울까요?',body:'가족 달력에서 이 일정이 삭제돼요.',action:async()=>{if(await commit({...stateRef.current,events:stateRef.current.events.filter(e=>e.id!==sheet.item?.id)})){setConf(null);setSheet(null);notify('일정을 삭제했어요.')}}});}:undefined}/>}
 {guide}
 {conf&&<Modal title={conf.title} subtitle={conf.body} onClose={()=>setConf(null)}><div className="form-actions"><button className="button secondary" onClick={()=>setConf(null)}>취소</button><button className="button danger" disabled={saving} onClick={conf.action}>삭제하기</button></div></Modal>}
 </div>
}
function PageTitle({eyebrow,title,description,action,onClick}:{eyebrow:string,title:string,description:string,action?:string,onClick?:()=>void}){return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action&&<button className="button primary" onClick={onClick}><Plus size={18}/>{action}</button>}</div>}
function TaskRow({task:t,state,today,onToggle,onEdit,disabled}:{task:ActivityTask,state:FamilyState,today:string,onToggle:()=>void,onEdit:()=>void,disabled?:boolean}){const done=isDone(t,today),member=state.members.find(m=>m.id===t.memberId),wish=state.wishes.find(w=>w.id===t.sourceWishId);return <div className={'task-row '+(done?'done ':'')+(t.sourceWishId?'from-wish':'')}><button className="task-check" onClick={onToggle} disabled={disabled} aria-label={`${t.title} ${done?'완료 취소':'완료'}`} aria-pressed={done}>{done&&<Check size={17} strokeWidth={2.5}/>}</button><button className="task-copy" onClick={onEdit}><strong>{t.title}</strong><span><Avatar member={member} size={19}/>{member?.name||'가족 모두'}<i>·</i>{REPEATS[t.repeat]}{t.repeat==='once'&&<><i>·</i><span className={t.date<today&&!done?'overdue':''}>{t.date===today?'오늘':shortDate(t.date)}</span></>}{wish?.time&&<><i>·</i>{wish.time}</>}</span>{t.sourceWishId&&<span className="wish-linked-label">{wishSourceLabel(state,t.sourceWishId)}</span>}</button>{t.points>0&&<span className="acorn" aria-label={`도토리 ${t.points}개`}>🌰 {done?'':'+'}{t.points}</span>}<button className="task-edit icon-button" onClick={onEdit} aria-label={`${t.title} 수정`}><Pencil size={15}/></button></div>}
function GoalCard({goal:g,state,onEdit,onProgress,compact=false}:{goal:Goal,state:FamilyState,onEdit:()=>void,onProgress:()=>void,compact?:boolean}){const percent=g.target?Math.min(100,Math.round(g.current/g.target*100)):0;return <div className={'goal-tile '+(compact?'compact':'')}><div className="goal-tile-top"><span className="goal-emoji">{g.emoji||'🌱'}</span><span className="soft-label">{g.memberId==='all'?'가족 목표':state.members.find(m=>m.id===g.memberId)?.name+'의 목표'}</span><button className="icon-button" onClick={onEdit} aria-label={`${g.title} 수정`}><MoreHorizontal size={19}/></button></div><h3>{g.title}</h3><div className="goal-values"><span><strong>{g.current.toLocaleString()}</strong> / {g.target.toLocaleString()} {g.unit}</span><strong>{percent}%</strong></div><Progress value={percent}/><div className="goal-tile-footer"><span>{g.dueDate?shortDate(g.dueDate)+'까지':'우리의 속도대로'}</span><button onClick={onProgress}>{percent===100?'기록 보기':'기록하기'}<ChevronRight size={14}/></button></div></div>}
function MemberSelect({state,value,onChange,label='누구의 약속인가요?',family=true,disabled=false}:{state:FamilyState,value:string,onChange:(v:string)=>void,label?:string,family?:boolean,disabled?:boolean}){return <label className="field">{label}<select name="memberId" disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}>{family&&<option value="all">가족 모두</option>}{state.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
function TaskModal({item,kind,state,active,today,saving,onClose,onSave}:{item?:Task,kind?:Task['kind'],state:FamilyState,active:string,today:string,saving:boolean,onClose:()=>void,onSave:(v:Task,pair?:Task)=>Promise<void>}){const [other,setOther]=useState('');const [otherText,setOtherText]=useState('');const [form,setForm]=useState<Task>(item||{id:uid(),title:'',memberId:active,kind:kind||'task',date:today,repeat:'once',points:10,completions:[]});const patch=(k:keyof Task,v:Task[keyof Task])=>setForm(s=>({...s,[k]:v}));return <Modal title={item?'약속 수정하기':kind==='rule'?'규칙 만들기':'약속하기'} onClose={onClose}><form className="mj-task-editor" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);const memberId=String(data.get('memberId')||form.memberId);const withPartner=!item&&memberId!=='all'&&other&&other!==memberId;
 const pairId=withPartner?uid():form.pairId;
 const pair=withPartner?{...form,memberId:other,id:uid(),title:otherText.trim()||form.title.trim(),points:0,pairId}:undefined;
 onSave({...form,pairId,title:String(data.get('title')||form.title).trim(),date:String(data.get('date')||form.date),repeat:String(data.get('repeat')||form.repeat) as Task['repeat'],memberId,points:memberId==='all'?0:data.has('points')?Number(data.get('points')):form.points},pair)}}><label className="field">어떤 약속인가요?<input name="title" required autoFocus maxLength={100} value={form.title} onChange={e=>patch('title',e.target.value)} placeholder="예: 자기 전 책 10분 읽기"/></label><div className="form-columns"><label className="field">종류<select value={form.kind} onChange={e=>patch('kind',e.target.value)}>{Object.entries(KINDS).map(([v,t])=><option value={v} key={v}>{t}</option>)}</select></label><MemberSelect state={state} value={form.memberId} onChange={v=>{patch('memberId',v);if(other===v)setOther('')}} label="누가 지킬까요?" disabled={!!item?.completions.length}/></div><div className="form-columns"><label className="field">{form.repeat==='once'?'언제 할까요?':'언제부터 할까요?'}<input name="date" type="date" required value={form.date} onChange={e=>patch('date',e.target.value)} disabled={!!item?.completions.length}/></label><label className="field">반복<select name="repeat" value={form.repeat} onChange={e=>patch('repeat',e.target.value)} disabled={!!item?.completions.length}>{Object.entries(REPEATS).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label></div>{!item&&form.memberId!=='all'&&state.members.length>1&&<div className="mj-link-task"><label className="field">누구와 함께할까요?<select value={other} onChange={e=>setOther(e.target.value)}><option value="">혼자 할게요</option>{state.members.filter(m=>m.id!==form.memberId).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>{other&&other!==form.memberId&&<label className="field">함께하는 가족의 약속<input value={otherText} onChange={e=>setOtherText(e.target.value)} maxLength={100} placeholder={form.title||'예) 자기 전 책 읽어주기'}/><small>각자 완료할 수 있어요. 도토리는 아래에서 정한 사람에게만 쌓여요.</small></label>}</div>}<label className="field">완료하면 모을 도토리 🌰<input name="points" type="number" min="0" max="10000" step="1" required disabled={form.memberId==='all'||!!item?.completions.length} value={form.memberId==='all'?0:form.points} onChange={e=>patch('points',Number(e.target.value))}/><small>{form.memberId==='all'?'가족 전체의 약속은 함께 체크해요. 도토리는 개인 약속에서 모을 수 있어요.':'모은 도토리는 가족이 정한 보상으로 바꿀 수 있어요.'}</small></label>{!!item?.completions.length&&<p className="form-note">완료 기록을 지키기 위해 담당 가족·도토리·시작일·반복은 유지돼요.</p>}<div className="form-actions"><button type="button" className="button secondary" onClick={onClose}>취소</button><button className="button primary" disabled={saving||!form.title.trim()}>{saving?'저장 중…':'약속 저장하기'}</button></div></form></Modal>}
function GoalModal({item,state,active,saving,onClose,onSave,onDelete}:{item?:Goal,state:FamilyState,active:string,saving:boolean,onClose:()=>void,onSave:(v:Goal)=>Promise<void>,onDelete?:()=>void}){const [form,setForm]=useState<Goal>(item||{id:uid(),title:'',memberId:active,target:10,current:0,unit:'번',emoji:'🌱',dueDate:''});const patch=(k:keyof Goal,v:Goal[keyof Goal])=>setForm(s=>({...s,[k]:v}));return <Modal title={item?'우리 목표 다듬기':'함께 키울 목표'} subtitle="숫자로 정해두면, 함께 해낸 만큼 눈에 보여요." onClose={onClose}><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);onSave({...form,title:String(data.get('title')||form.title).trim(),unit:String(data.get('unit')||form.unit).trim(),target:Number(data.get('target')||form.target),dueDate:String(data.get('dueDate')||''),memberId:String(data.get('memberId')||form.memberId)})}}><label className="field">이루고 싶은 목표<input name="title" required maxLength={100} value={form.title} onChange={e=>patch('title',e.target.value)} placeholder="예: 이번 달 가족 산책"/></label><div className="emoji-choices">{['🌱','📚','🚶','💰','✈️','🏕️','💪','🎨'].map(x=><button key={x} type="button" className={form.emoji===x?'selected':''} onClick={()=>patch('emoji',x)} aria-label={x}>{x}</button>)}</div><MemberSelect state={state} value={form.memberId} onChange={v=>patch('memberId',v)} label="누구의 목표인가요?"/><div className="form-columns"><label className="field">목표 숫자<input name="target" type="number" min="1" max="1000000000" required value={form.target} onChange={e=>patch('target',Number(e.target.value))}/></label><label className="field">단위<input name="unit" maxLength={12} required value={form.unit} onChange={e=>patch('unit',e.target.value)} placeholder="번, 권, 원"/></label></div><label className="field">목표 날짜 · 선택<input name="dueDate" type="date" value={form.dueDate} onChange={e=>patch('dueDate',e.target.value)}/></label><div className="form-actions">{onDelete&&<button type="button" className="button text-danger" onClick={onDelete}>삭제</button>}<button className="button primary" disabled={saving||!form.title.trim()}>목표 저장하기</button></div></form></Modal>}
function ProgressModal({goal,saving,onClose,onSave}:{goal:Goal,saving:boolean,onClose:()=>void,onSave:(n:number)=>Promise<void>}){const [value,setValue]=useState(goal.current);return <Modal title={goal.title} subtitle={`목표 ${goal.target.toLocaleString()}${goal.unit} · 지금까지 해낸 총 횟수나 금액을 적어요.`} onClose={onClose}><form onSubmit={e=>{e.preventDefault();onSave(Number(new FormData(e.currentTarget).get('current')))}}><div className="progress-input"><button type="button" className="icon-button" onClick={()=>setValue(Math.max(0,value-1))} aria-label="1 줄이기">−</button><input name="current" aria-label="현재 달성량" type="number" min="0" max="1000000000" required value={value} onChange={e=>setValue(Number(e.target.value))}/><button type="button" className="icon-button" onClick={()=>setValue(value+1)} aria-label="1 더하기"><Plus size={22}/></button></div><Progress value={value/goal.target*100}/><button className="button primary full" style={{marginTop:25}} disabled={saving}>지금까지의 기록 저장</button></form></Modal>}
function EventModal({item,date,state,active,saving,onClose,onSave,onDelete}:{item?:FamilyEvent,date:string,state:FamilyState,active:string,saving:boolean,onClose:()=>void,onSave:(v:FamilyEvent)=>Promise<void>,onDelete?:()=>void}){const [form,setForm]=useState<FamilyEvent>(item||{id:uid(),title:'',date,time:'',endTime:'',memberId:active,note:''});const patch=(k:keyof FamilyEvent,v:string)=>setForm(s=>({...s,[k]:v}));return <Modal title={item?'가족 일정 수정':'함께할 시간을 만들어요'} subtitle="가족의 중요한 순간, 놓치지 않도록." onClose={onClose}><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);const next={...form,title:String(data.get('title')||'').trim(),date:String(data.get('date')||form.date),time:String(data.get('time')||''),endTime:String(data.get('endTime')||''),memberId:String(data.get('memberId')||form.memberId),note:String(data.get('note')||'')};if(next.endTime&&(!next.time||next.endTime<next.time))return;onSave(next)}}><label className="field">어떤 일정인가요?<input name="title" required maxLength={100} value={form.title} onChange={e=>patch('title',e.target.value)} placeholder="예: 토요일 저녁, 함께 영화 보기"/></label><label className="field">날짜<input name="date" type="date" required value={form.date} onChange={e=>patch('date',e.target.value)}/></label><div className="form-columns"><label className="field">시작 시간 · 선택<input name="time" type="time" required={!!form.endTime} value={form.time} onChange={e=>patch('time',e.target.value)}/></label><label className="field">끝나는 시간 · 선택<input name="endTime" type="time" min={form.time||undefined} value={form.endTime} onChange={e=>patch('endTime',e.target.value)}/></label></div>{form.endTime&&form.time&&form.endTime<form.time&&<p className="error-text">끝나는 시간은 시작 시간 이후로 정해 주세요.</p>}<MemberSelect state={state} value={form.memberId} onChange={v=>patch('memberId',v)} label="누구와 함께하나요?"/><label className="field">메모 · 선택<textarea name="note" maxLength={1000} rows={3} value={form.note} onChange={e=>patch('note',e.target.value)} placeholder="장소나 준비물을 적어두세요."/></label><div className="form-actions">{onDelete&&<button type="button" className="button text-danger" onClick={onDelete}>일정 삭제</button>}<button className="button primary" disabled={saving||!form.title.trim()}>일정 저장하기</button></div></form></Modal>}
function StartModal({authorized,saving,onClose,onStart}:{authorized:boolean,saving:boolean,onClose:()=>void,onStart:(s:FamilyState)=>Promise<void>}){const [name,setName]=useState('우리 가족');const [members,setMembers]=useState(makeEmptyState().members);const [starter,setStarter]=useState(true);
 if(!authorized)return <Modal title="우리 가족의 모아집" subtitle="로그인하면 가족 이름을 정하고 기록을 저장할 수 있어요. 체험 기록은 따로 남지 않아요." onClose={onClose}>
   <a className="mj-do" href="/signin-with-chatgpt?return_to=%2F%3Fstart%3D1" target="_top">로그인하고 우리집 만들기<ArrowRight size={17}/></a>
   <a className="mj-join-instead" href="/signin-with-chatgpt?return_to=%2F%3Fview%3Dfamily%26section%3Dsettings" target="_top">초대 링크가 있어요<ChevronRight size={16}/></a>
 </Modal>;
 return <Modal title="우리 가족의 모아집" subtitle="가족 이름을 정하고, 각자의 자리를 만들어 주세요." onClose={onClose}><form onSubmit={e=>{e.preventDefault();const next=makeEmptyState(name.trim());next.members=members.map(m=>({...m,name:m.name.trim()}));if(starter){
 const adults=members.filter(m=>m.role==='adult');
 const children=members.filter(m=>m.role==='child');
 children.forEach((child,i)=>{
  const adult=adults[i%Math.max(1,adults.length)],pairId=uid();
  const base={kind:'promise' as const,date:koreaDate(),repeat:'daily' as const,completions:[]};
  next.tasks.push({...base,id:uid(),memberId:child.id,title:'책 10분 읽기',points:10,...(adult?{pairId}:{})});
  if(adult)next.tasks.push({...base,id:uid(),memberId:adult.id,title:child.name.trim()+'에게 책 읽어주기',points:0,pairId});
 });
 next.tasks.push({id:uid(),title:'하루 10분, 서로의 이야기 듣기',memberId:'all',kind:'promise',date:koreaDate(),repeat:'daily',points:0,completions:[]},{id:uid(),title:'고마운 마음은 말로 표현하기',memberId:'all',kind:'rule',date:koreaDate(),repeat:'daily',points:0,completions:[]});}onStart(next)}}><label className="field">우리 가족 이름<input maxLength={40} required value={name} onChange={e=>setName(e.target.value)} placeholder="예: 웃음꽃 피는 우리집"/></label><div className="member-start-list">{members.map((m,i)=><div key={m.id}><Avatar member={m} size={42}/><label className="sr-only" htmlFor={'member-'+i}>가족 {i+1} 이름</label><input id={'member-'+i} maxLength={30} required value={m.name} onChange={e=>setMembers(ms=>ms.map(x=>x.id===m.id?{...x,name:e.target.value}:x))}/><select aria-label={`${m.name} 역할`} value={m.role} onChange={e=>setMembers(ms=>ms.map(x=>x.id===m.id?{...x,role:e.target.value as 'adult'|'child'}:x))}><option value="adult">어른</option><option value="child">아이</option></select><button className="icon-button" type="button" disabled={members.length<=1} onClick={()=>setMembers(ms=>ms.filter(x=>x.id!==m.id))} aria-label={`${m.name} 빼기`}><X size={17}/></button></div>)}</div>{members.length<16&&<button className="outline-add" type="button" onClick={()=>setMembers(ms=>[...ms,{id:uid(),name:'가족'+(ms.length+1),role:'child',avatar:['rabbit','bear','squirrel','chick','dog','panda','fox','cat','koala'][ms.length%9],birthday:'',mood:'😊'}])}><Plus size={16}/>가족 추가</button>}<label className="checkbox-field"><input type="checkbox" checked={starter} onChange={e=>setStarter(e.target.checked)}/>{members.some(m=>m.role==='child')?'책 읽기와 가족 약속으로 시작할게요.':'추천 가족 약속으로 시작할게요.'}</label><p className="form-note">예시 데이터는 가져오지 않아요. 우리집 설정에서 가족을 초대할 수 있어요.</p><button className="button primary full" disabled={saving||!name.trim()||members.some(m=>!m.name.trim())}>{saving?'우리집 만드는 중…':'우리 가족 시작하기'}</button></form></Modal>}
function Schedule({state,active,today,onAdd,onEdit,initialDate}:{initialDate:string,state:Omit<FamilyState,'events'> & {events:ActivityEvent[]},active:string,today:string,onAdd:(d:string)=>void,onEdit:(e:ActivityEvent)=>void}){const [month,setMonth]=useState(initialDate.slice(0,7));const [selected,setSelected]=useState(initialDate);const [year,mo]=month.split('-').map(Number);const firstWeekday=new Date(year,mo-1,1).getDay();const days=new Date(year,mo,0).getDate();const birthdays=state.members.filter(m=>m.birthday&&m.birthday.slice(5,7)===month.slice(5,7)&&matchesMember(m.id,active));const events=state.events.filter(e=>matchesMember(e.memberId,active)||state.wishes.some(w=>w.id===e.sourceWishId&&w.fromId===active)||state.redemptions.some(r=>r.eventId===e.id&&r.giverId===active));const selectedEvents=events.filter(e=>e.date===selected).sort((a,b)=>a.time.localeCompare(b.time));const selectedBirthdays=birthdays.filter(m=>m.birthday.slice(5)===selected.slice(5));const changeMonth=(n:number)=>{const d=new Date(year,mo-1+n,1);const newMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;setMonth(newMonth);setSelected(newMonth+'-01')};return <><PageTitle eyebrow="OUR DAYS, TOGETHER" title="함께하는 시간" description="사소한 저녁 약속도, 특별한 생일도 한곳에서 만나요." action="일정 추가" onClick={()=>onAdd(selected)}/><div className="calendar-layout"><section className="card calendar-card"><div className="calendar-heading"><h2>{year}년 {mo}월</h2><div><button className="calendar-today" onClick={()=>{setMonth(today.slice(0,7));setSelected(today)}}>오늘</button><button className="icon-button" onClick={()=>changeMonth(-1)} aria-label="이전 달"><ChevronLeft size={20}/></button><button className="icon-button" onClick={()=>changeMonth(1)} aria-label="다음 달"><ChevronRight size={20}/></button></div></div><div className="calendar-grid">{['일','월','화','수','목','금','토'].map(x=><div className="calendar-day-label" key={x}>{x}</div>)}{Array.from({length:firstWeekday},(_,i)=><div className="calendar-cell blank" key={'blank'+i}/>)}{Array.from({length:days},(_,i)=>{const day=i+1,date=`${month}-${String(day).padStart(2,'0')}`,es=events.filter(e=>e.date===date),bs=birthdays.filter(b=>Number(b.birthday.slice(8))===day);return <button key={day} className={'calendar-cell '+(date===today?'is-today ':'')+(date===selected?'is-selected':'')} onClick={()=>setSelected(date)} aria-label={`${shortDate(date)}, 일정 ${es.length}개, 생일 ${bs.length}명`} aria-pressed={date===selected}><strong>{day}</strong><div className="calendar-event-lines">{bs.slice(0,1).map(b=><span className="birthday" key={b.id}>🎂 {b.name}</span>)}{es.slice(0,2-(bs.length?1:0)).map(e=><span key={e.id} className={e.wishCompleted?'wish-completed':e.sourceWishId?'wish-calendar-entry':undefined}>{e.wishCompleted?'✓ ':''}{e.title}</span>)}{es.length+bs.length>2&&<small>+{es.length+bs.length-2}</small>}</div>{!!(es.length+bs.length)&&<span className="calendar-mobile-dot"/>}</button>})}</div></section><section className="card day-agenda"><div className="section-heading"><div><span className="section-kicker">OUR DAILY PLAN</span><h2>{shortDate(selected)}</h2></div><button className="add-circle" aria-label="선택한 날 일정 추가" onClick={()=>onAdd(selected)}><Plus size={19}/></button></div>{selectedBirthdays.map(m=><div className="birthday-card" key={m.id}><span>🎂</span><div><strong>{m.name}의 생일</strong><p>사랑 가득한 하루를 만들어 주세요.</p></div></div>)}{selectedEvents.map(e=><button className={'day-event '+(e.sourceWishId?'from-wish ':'')+(e.wishCompleted?'wish-completed':'')} key={e.id} onClick={()=>onEdit(e)}><span>{e.time||'하루 종일'}{e.endTime&&' – '+e.endTime}</span><strong>{e.title}</strong>{e.sourceWishId&&<span className="wish-linked-label">{wishSourceLabel(state,e.sourceWishId)}{e.wishCompleted?' · 완료':''}</span>}<p>{e.note}</p><small><Avatar member={state.members.find(m=>m.id===e.memberId)} size={22}/>{e.memberId==='all'?'가족 모두':state.members.find(m=>m.id===e.memberId)?.name}</small></button>)}{!selectedEvents.length&&!selectedBirthdays.length&&<Empty icon="☁️" title="아직 비어 있는 하루" description="가족과 함께할 시간을 하나 더해요." action="일정 만들기" onClick={()=>onAdd(selected)}/>}<div className="calendar-note"><Heart size={16}/>생일은 ‘우리집 → 가족 관리’에서 바꿀 수 있어요.</div></section></div></>}
