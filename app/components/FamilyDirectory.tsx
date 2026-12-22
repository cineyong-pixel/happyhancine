'use client';

import { ChevronRight, PiggyBank, Wallet, Download, Users, BookHeart, Settings, Plus, Sprout } from 'lucide-react';
import type { FamilyState } from '@/lib/types';
import { Avatar } from './Common';
import {wishTurn} from '@/lib/wishes';

export type AppView = 'today' | 'promises' | 'schedule' | 'wallet' | 'family' | 'porch';
export type AppSection = 'history' | 'goals' | 'rules' | 'calendar' | 'train' | 'wishes' | 'album' | 'settings' | 'money' | 'investments' | 'heart';
export type Go = (view: AppView, section?: AppSection) => void;
type Props = { state: FamilyState; active:string; onSelect:(id:string)=>void; onNavigate: Go; onInstall?: () => void; onQuick:()=>void };
export function Faces({state,active,select}:{state:FamilyState;active:string;select:(id:string)=>void}) {
 const n=state.members.length;
 return <div className="mj-faces" style={{gridTemplateColumns:'repeat('+(n<5?n:n===6?3:n<=8?4:Math.min(4,Math.ceil(n/3)))+', minmax(0,1fr))'}}>
 {state.members.map(m=><button key={m.id} title={m.name+' 홈 보기'} onClick={()=>select(m.id)} aria-label={m.name+' 홈 보기'} aria-pressed={active===m.id}><Avatar member={m} size={70}/><span>{m.name}</span></button>)}
 </div>
}
export default function FamilyDirectory({state,active,onSelect,onNavigate:go,onInstall,onQuick}:Props){
 const pending=state.wishes.filter(w=>active==='all'?w.status==='open':wishTurn(w,active)).length;
 const links=[
 {img:'calendar',title:'가족 일정',fn:()=>go('schedule')},
 {img:'message',title:'가족톡',fn:()=>go('family','heart')},
 {img:'wish',title:'부탁함',fn:()=>go('promises','wishes')},
 {img:'album',title:'우리 가족 이야기',fn:()=>go('family','album')}];
 return <div className="mj-directory">
  <div className="mj-hub-main">
    <section>
     <div className="mj-hub-banner"><img src="/art/family.webp" alt="창가에서 인사하는 모아집 친구들"/></div>
     <div className="mj-title"><h2>{state.family.name}</h2><button onClick={()=>go('family','settings')} aria-label="가족 관리"><Settings size={20} aria-hidden="true"/>가족 관리</button></div>
     <Faces state={state} active={active} select={onSelect}/>
    </section>
    <section>
     <div className="mj-tiles">{links.map(({img,title,fn})=><button key={img} onClick={fn}><img src={'/art/'+img+'.webp'} alt=""/><b>{title}</b>{img==='wish'&&pending>0&&<sup>{pending}</sup>}</button>)}</div>
     <button className="mj-foyer" onClick={()=>go('porch')}><img src="/art/light.webp" alt=""/>우리집 현관<ChevronRight/></button>
    </section>
  </div>
  <div className="mj-more">
   <button onClick={()=>go('wallet','money')}><Wallet/>용돈과 저금통<ChevronRight/></button>
   <button onClick={()=>go('wallet','investments')}><PiggyBank/>함께 모으기 · 투자 기록<ChevronRight/></button>
   <button onClick={onQuick}><Plus/>새 기록 추가<ChevronRight/></button>
   {onInstall&&<button onClick={onInstall}><Download/>홈 화면에 추가<ChevronRight/></button>}
   <a href="/brand/brand-guide.html" target="_blank" rel="noreferrer"><Sprout/>모아집 소개<ChevronRight/></a>
  </div>
 </div>
}
