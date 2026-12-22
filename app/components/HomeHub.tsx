'use client';
import {CalendarDays, ChevronRight, DoorOpen, Heart, House, Sprout, Users, Wallet} from 'lucide-react';

export type HomeView = 'today'|'promises'|'schedule'|'wallet'|'family'|'porch';

const ROOMS = [
  {id:'today', title:'오늘', description:'지금 할 일을 한눈에', icon:House, tone:'cream', step:'하루 살피기'},
  {id:'promises', title:'약속', description:'할 일·규칙·목표 정하기', icon:Heart, tone:'peach', step:'함께 실천하기'},
  {id:'schedule', title:'일정', description:'우리 가족의 시간 맞추기', icon:CalendarDays, tone:'sky', step:'함께 실천하기'},
  {id:'wallet', title:'지갑', description:'용돈·도토리·소원 기차', icon:Wallet, tone:'mint', step:'기록과 마음 모으기'},
  {id:'family', title:'우리집', description:'마음·사진·부탁 나누기', icon:Users, tone:'lilac', step:'기록과 마음 모으기'},
  {id:'porch', title:'현관', description:'응원등을 켜고 엽서 받기', icon:DoorOpen, tone:'butter', step:'기록과 마음 모으기'},
] as const;

export default function HomeHub({onNavigate, remaining}:{onNavigate:(view:HomeView)=>void;remaining:number}) {
  function open(view:HomeView) {
    if(view==='today') {
      document.getElementById('today-promises')?.scrollIntoView({behavior:'smooth',block:'start'});
      return;
    }
    onNavigate(view);
  }
  return <section className="home-hub" aria-labelledby="home-hub-title">
    <div className="home-hub-heading">
      <div>
        <span className="home-hub-kicker"><Sprout size={15}/> 모아집 한눈에 보기</span>
        <h2 id="home-hub-title"><span className="home-hub-desktop-title">우리 가족의 하루, 여기서 이어져요.</span><span className="home-hub-mobile-title">다정한 우리집 한눈에.</span></h2>
        <p>가고 싶은 곳을 눌러주세요.</p>
      </div>
      <img src="/brand/symbol.svg" width="82" height="82" alt=""/>
    </div>
    <ol className="home-hub-flow" aria-label="모아집을 사용하는 흐름">
      <li><span>1</span>하루 살피기</li>
      <li aria-hidden="true" className="home-hub-flow-divider"><ChevronRight size={16}/></li>
      <li><span>2</span>함께 실천하기</li>
      <li aria-hidden="true" className="home-hub-flow-divider"><ChevronRight size={16}/></li>
      <li><span>3</span>기록과 마음 모으기</li>
    </ol>
    <div className="home-hub-rooms">
      {ROOMS.map(room=><button key={room.id} type="button" className={`home-hub-room home-hub-${room.tone}`} onClick={()=>open(room.id)} aria-label={`${room.title}: ${room.description}`}>
        <span className="home-hub-room-icon"><room.icon size={23} strokeWidth={1.65}/></span>
        <span className="home-hub-room-copy"><span className="home-hub-room-title">{room.title}{room.id==='porch'&&<span className="home-hub-new">NEW</span>}</span><span className="home-hub-room-description">{room.description}</span></span>
        {room.id==='today'&&remaining>0&&<span className="home-hub-today-count" aria-label={`남은 약속 ${remaining}개`}>{remaining}</span>}
      </button>)}
    </div>
    <p className="home-hub-footnote"><House size={14}/>우리집의 이야기는 안에, 밖에서 온 응원은 현관에.</p>
  </section>;
}
