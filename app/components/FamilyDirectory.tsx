'use client';

import { CalendarDays, ChevronRight, DoorOpen, Heart, Image, MessageCircle, Settings, Wallet, PiggyBank, Download, Users } from 'lucide-react';
import type { FamilyState } from '@/lib/types';
import { Avatar } from './Common';

export type AppView = 'today' | 'promises' | 'schedule' | 'wallet' | 'family' | 'porch';
export type AppSection = 'train' | 'wishes' | 'album' | 'settings' | 'money' | 'investments' | 'heart';
type Props = { state: FamilyState; onNavigate: (view: AppView, section?: AppSection) => void; onInstall: () => void };

export default function FamilyDirectory({ state, onNavigate, onInstall }: Props) {
  const groups = [
    { title: '마음과 추억', items: [
      { title: '마음 나눔 · 가족톡', description: '고마운 마음, 소소한 이야기', icon: Heart, view: 'family', section: 'heart', tone: 'rose' },
      { title: '우리집 앨범', description: '함께한 순간을 한 장씩', icon: Image, view: 'family', section: 'album', tone: 'lilac' },
      { title: '가족에게 부탁하기', description: '함께하고 싶은 일을 전해요', icon: MessageCircle, view: 'promises', section: 'wishes', tone: 'peach' },
      { title: '우리집 현관', description: '응원등과 다정한 엽서', icon: DoorOpen, view: 'porch', tone: 'butter' },
    ]},
    { title: '가족의 생활', items: [
      { title: '가족 일정', description: '약속과 생일을 한 달력에', icon: CalendarDays, view: 'schedule', tone: 'sky' },
      { title: '용돈과 저금통', description: '받고, 쓰고, 모으는 기록', icon: Wallet, view: 'wallet', section: 'money', tone: 'mint' },
      { title: '함께 모으기', description: '저축과 자산을 기록해요', icon: PiggyBank, view: 'wallet', section: 'investments', tone: 'lilac' },
      { title: '가족과 설정', description: '아바타 · 생일 · 기록 내려받기', icon: Settings, view: 'family', section: 'settings', tone: 'neutral' },
    ]},
  ] as const;

  return <div className="fd-directory">
    <header className="fd-header">
      <div><span className="fd-eyebrow">우리의 작은 집</span><h1>{state.family.name}</h1><p>{state.family.motto || '작은 약속이 모여, 다정한 우리집.'}</p></div>
      <img src="/brand/symbol.svg" width="88" height="88" alt="웃는 모아집"/>
    </header>
    <section className="fd-family" aria-label="우리 가족">
      <div className="fd-faces">{state.members.map(m => <button key={m.id} onClick={() => onNavigate('family', 'settings')} aria-label={`${m.name}의 가족 프로필`}><Avatar member={m} size={52}/><span>{m.name}</span></button>)}</div>
      <button className="fd-edit" onClick={() => onNavigate('family', 'settings')}><Users size={17}/>가족 관리</button>
    </section>
    {groups.map(group => <section className="fd-group" key={group.title}>
      <h2>{group.title}</h2>
      <div className="fd-rooms">{group.items.map(item => <button key={item.title} className={`fd-room fd-${item.tone}`} onClick={() => onNavigate(item.view, 'section' in item ? item.section : undefined)}>
        <span className="fd-room-icon"><item.icon size={23} strokeWidth={1.8}/></span>
        <span><strong>{item.title}</strong><small>{item.description}</small></span><ChevronRight size={18}/>
      </button>)}</div>
    </section>)}
    <button className="fd-install" onClick={onInstall}><img src="/brand/app-icon.svg" width="42" height="42" alt=""/><span><strong>홈 화면에 우리집을 놓아두세요</strong><small>휴대폰에서 더 빠르게 열 수 있어요.</small></span><Download size={19}/></button>
  </div>;
}
