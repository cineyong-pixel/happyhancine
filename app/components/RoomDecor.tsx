'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { Check, ChevronDown, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { koreaDate } from '@/lib/data';
import type { Member, Photo } from '@/lib/types';
import type { Ornament, StoryData } from '@/lib/story-schema';
import { Avatar } from './Common';
import { PanelModal } from './Wallet';
import '../room.css';

type Kind = Ornament['kind'];
type Design = Required<Pick<StoryData,'theme'|'frame'|'ornaments'>>;
type Scene = { members: Member[]; cover?: Photo; wall: Photo[]; playing: boolean };
type Editor = {
  active?: Kind;
  select: (kind: Kind) => void;
  move: (kind: Kind, x: number, y: number, preview?: boolean) => void;
};

const themes = {
  sunny: ['햇살 거실','☀️'], forest: ['초록 정원','🌿'], evening: ['별빛 거실','🌙'],
  party: ['생일 파티','🎉'], snow: ['눈꽃 마을','❄️'], blossom: ['꽃비 내리는 날','🌸'],
} satisfies Record<Design['theme'], string[]>;
const frames = { oak:'나무', mint:'민트', peach:'복숭아', cream:'크림' };
const pieces = {
  kitty: ['고양이',64,80], plant: ['선인장',89,60], balloons: ['풍선',10,26],
  lamp: ['별 조명',48,15], gift: ['선물',39,83], cloud: ['구름',27,18],
  berry: ['케이크',21,80], train: ['꼬마 기차',73,66],
} satisfies Record<Kind, [string,number,number]>;
const options = <T extends object>(object:T) => Object.keys(object) as (keyof T)[];
const blank: Design = {theme:'sunny',frame:'oak',ornaments:[]};

export function roomDesign(story: StoryData): Design {
  return {theme:story.theme ?? 'sunny',frame:story.frame ?? 'oak',ornaments:story.ornaments ?? []};
}

// Small original illustrations are shared between the drawer and the room.
const face = <g fill="#58352b"><circle cx="24" cy="34" r="2.1"/><circle cx="40" cy="34" r="2.1"/>
  <path d="M29 38q3 4 6 0" fill="none" stroke="#58352b" strokeWidth="2" strokeLinecap="round"/></g>;
const art = {
  kitty: <><path d="M10 31L9 10Q10 5 24 17H39Q53 5 54 10L54 30C72 64 -7 64 10 31" fill="#ffbd73"/>
    <path d="M13 22L13 14L20 20M43 20L50 14V22" fill="#e37e57"/>
    <ellipse cx="32" cy="42" rx="16" ry="11" fill="#ffeed5"/>{face}
    <path d="M29 17V22M35 17V22" stroke="#ca6635" strokeWidth="3" strokeLinecap="round"/></>,
  plant: <><path d="M32 43V14M32 36Q13 36 13 22M32 29Q51 29 51 16" stroke="#7ea44f" strokeWidth="11" fill="none" strokeLinecap="round"/>
    <circle cx="30" cy="9" r="6" fill="#eb7849"/><path d="M14 35H50L45 57H19Z" fill="#dc7447"/>
    <rect x="12" y="32" width="40" height="9" rx="4" fill="#ffb783"/></>,
  balloons: <><path d="M13 27L32 54L51 25M32 22V58" fill="none" stroke="#a25536" strokeWidth="2"/>
    <ellipse cx="16" cy="24" rx="13" ry="16" fill="#ff8072"/><ellipse cx="48" cy="24" rx="13" ry="16" fill="#65c1c8"/>
    <ellipse cx="32" cy="19" rx="14" ry="17" fill="#ffcd54"/><path d="M25 14Q25 11 29 9" stroke="white" strokeWidth="4" strokeLinecap="round" fill="none"/></>,
  lamp: <><path d="M32 5L41 21L60 25L47 39L49 57L32 49L15 57L17 39L4 25L23 21Z" fill="#ffda54" stroke="#fff5ba" strokeWidth="4" strokeLinejoin="round"/>{face}</>,
  gift: <><rect x="10" y="24" width="44" height="33" rx="6" fill="#ef6854"/>
    <rect x="6" y="18" width="52" height="13" rx="4" fill="#ff8d71"/>
    <path d="M32 57V20C0 22 19 -7 32 20C44 -7 64 22 32 20" stroke="#ffe09b" strokeWidth="7" fill="none"/></>,
  cloud: <><path d="M16 48A13 13 0 0 1 16 22A17 17 0 0 1 48 22A13 13 0 0 1 48 48Z" fill="#fffdf8"/>{face}
    <path d="M12 39h4M48 39h4" stroke="#ffa59a" strokeWidth="4" strokeLinecap="round"/></>,
  berry: <><ellipse cx="32" cy="51" rx="29" ry="8" fill="#ffda90"/><rect x="9" y="22" width="46" height="30" rx="6" fill="#f7a165"/>
    <path d="M9 42H55" stroke="#ffecca" strokeWidth="6"/><rect x="8" y="17" width="48" height="15" rx="7" fill="#fff6ee"/>
    {[19,32,45].map(x=><circle key={x} cx={x} cy="17" r="7" fill="#ec5443"/>)}</>,
  train: <><rect x="6" y="15" width="26" height="32" rx="3" fill="#f66c4c"/>
    <rect x="12" y="20" width="14" height="12" rx="3" fill="#fff6d6"/><path d="M4 15H34M46 34V19" stroke="#4c8483" strokeWidth="7" strokeLinecap="round"/>
    <rect x="28" y="28" width="29" height="19" rx="6" fill="#ffbc4c"/>
    {[17,44].map(x=><circle key={x} cx={x} cy="48" r="8" fill="#ffdb9f" stroke="#995b37" strokeWidth="5"/>)}</>,
};
function Illustration({kind}:{kind:Kind}) {
  return <svg viewBox="0 0 64 64" width={42} height={42} aria-hidden="true">{art[kind]}</svg>;
}

export function MiniRoom({members, cover, wall, playing, design, onOpen, editor}: Scene & {
  design:Design; onOpen?:(id:string)=>void; editor?:Editor;
}) {
  const {theme,frame,ornaments} = design;
  const date=koreaDate().slice(5);
  const birthday=members.find(m=>m.birthday?.slice(5)===date);
  const season=Number(date.slice(0,2));
  const floating=birthday||theme==='party'?['🎈','🎂','🎊']:theme==='evening'?['🌙','⭐','✨']:theme==='forest'?['🌿','🪴','🦋']:theme==='snow'?['❄️','❄️','❄️']:theme==='blossom'?['🌸','🌸','🌸']:season===12||season<=2?['❄️','❄️','❄️']:season>=9?['🍂','🍁','🍂']:season>=6?['🌼','🍃','🦋']:['🌸','🌸','🌸'];
  const pictures = [cover, ...wall.filter(p=>p.id!==cover?.id),undefined,undefined].slice(0,3);
  const drag = useRef<{id:number;item:Ornament;x:number;y:number}|null>(null);
  function reposition(e:PointerEvent<HTMLButtonElement>, preview:boolean) {
    const start=drag.current;
    if (!start || start.id!==e.pointerId || !editor) return;
    const box=e.currentTarget.parentElement!.getBoundingClientRect();
    editor.move(start.item.kind,start.item.x + (e.clientX-start.x)*100/box.width,
      start.item.y + (e.clientY-start.y)*100/box.height,preview);
    if (!preview) drag.current=null;
  }
  return <>
  <div className={'st-room st-'+theme+(playing?' st-music':'')+' room-frame-'+frame+(editor?' room-edit':'')}
    onClick={e=>{
      if (!editor?.active || (e.target as Element).closest('button') || !e.detail) return;
      const box=e.currentTarget.getBoundingClientRect();
      editor.move(editor.active,(e.clientX-box.left)*100/box.width,(e.clientY-box.top)*100/box.height);
    }}>
    <img className="st-room-bg" src="/art/room.webp" alt="모아집 친구들의 작은 거실" draggable={false}/>
    <span className="room-glow" aria-hidden="true"/>
    <span className="st-season" aria-hidden="true">{floating.map((icon,i)=><b key={i}>{icon}</b>)}</span>
    <span className="st-lamp" aria-hidden="true"/>
    {pictures.map((photo,i)=>{
      const art=photo?<img src={photo.url} alt="" draggable={false}/>:i===0?'🏡':<Avatar member={members[(i-1)%members.length]} size={36}/>;
      const className='st-wall st-wall'+i;
      return photo && onOpen ?
        <button type="button" className={className} key={photo.id} aria-label={'액자 열기 · '+(photo.caption||photo.date)} onClick={()=>onOpen(photo.id)}>{art}</button>:
        <span key={i} className={className} aria-hidden="true">{art}</span>;
    })}
    {playing && <span className="st-notes-up" aria-hidden="true">♫ ♪</span>}
    {birthday && <span className="st-birthday">{birthday.name}, 생일 축하해!</span>}
    {ornaments.map(item=>{
      const {kind,x,y}=item;
      const style={left:x+'%',top:y+'%'};
      if (!editor) return <span key={kind} className="room-piece" style={style} role="img" aria-label={pieces[kind][0]}><Illustration kind={kind}/></span>;
      return <button type="button" key={kind} className="room-piece" style={style}
        aria-label={pieces[kind][0]+' 위치 옮기기'} aria-pressed={editor.active===kind}
        onClick={()=>editor.select(kind)}
        onPointerDown={e=>{
          if (drag.current || !e.isPrimary || e.button!==0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={id:e.pointerId,item,x:e.clientX,y:e.clientY};
          editor.select(kind);
        }}
        onPointerMove={e=>reposition(e,true)} onPointerUp={e=>reposition(e,false)}
        onPointerCancel={()=>{drag.current=null;editor.move(kind,x,y)}}
        onKeyDown={e=>{
          const dx = e.key==='ArrowLeft'?-3:e.key==='ArrowRight'?3:0;
          const dy = e.key==='ArrowUp'?-3:e.key==='ArrowDown'?3:0;
          if (dx || dy) {e.preventDefault();editor.select(kind);editor.move(kind,x+dx,y+dy);}
        }}><Illustration kind={kind}/></button>;
    })}
  </div>
  {!editor && <details className="st-residents room-family">
    <summary aria-label={'우리 가족 아바타 보기 · '+members.length+'명'}>
      {members.map(m=><Avatar key={m.id} member={m} size={22}/>)}
      <b>우리 가족 {members.length}명</b><ChevronDown size={16}/>
    </summary>
    <div>{members.map(m=><span key={m.id}><Avatar member={m} size={38}/>{m.name}</span>)}</div>
  </details>}
  </>;
}

export function RoomStudio({scene,initial,busy,save,close}:{
  scene:Scene; initial:Design; busy:boolean; save:(design:Design)=>Promise<boolean>; close:()=>void
}) {
  const [history,setHistory]=useState<Design[]>([initial]);
  const [selected,setSelected]=useState<Kind>();
  const [moving,setMoving]=useState<Ornament>();
  const [page,setPage]=useState<'piece'|'theme'|'frame'>('piece');
  const [error,setError]=useState(false);
  const design=history[history.length-1];
  const active=design.ornaments.find(o=>o.kind===selected);
  const replace=(item: Ornament)=>design.ornaments.map(o=>o.kind===item.kind?item:o);
  const preview=moving?{...design,ornaments:replace(moving)}:design;
  function edit(changes:Partial<Design>){
    setHistory(h=>[...h.slice(-24),{...h[h.length-1],...changes}]);
  }
  function select(kind:Kind){
    setPage('piece');
    setSelected(kind);
    if (!design.ornaments.some(o=>o.kind===kind)) {
      const [,x,y]=pieces[kind];
      edit({ornaments:[...design.ornaments,{kind,x,y}]});
    }
  }
  const move:Editor['move']=(kind,x,y,preview)=>{
    const item={kind,x:Math.max(8,Math.min(92,Math.round(x))),y:Math.max(12,Math.min(88,Math.round(y)))};
    if(preview)return setMoving(item);
    setMoving(undefined);
    if (design.ornaments.some(o=>o.kind===kind && (o.x!==item.x || o.y!==item.y))) edit({ornaments:replace(item)});
  };
  return <PanelModal title="방 꾸미기" busy={busy} onClose={close}>
    <fieldset disabled={busy} className="room-studio">
      <MiniRoom {...scene} design={preview} editor={{active:page==='piece'?active?.kind:undefined,select,move}}/>
      <div className="room-tabs">
        {([['piece','소품'],['theme','분위기'],['frame','액자']] as const).map(([id,label])=>
          <button key={id} type="button" aria-pressed={page===id} onClick={()=>setPage(id)}>{label}</button>)}
      </div>
      {page==='piece' ? <>
        <p>소품을 고른 뒤 원하는 곳으로 끌거나 방을 톡 눌러 보세요.</p>
        <div className="room-choices room-items">
          {options(pieces).map(kind=><button type="button" key={kind} aria-pressed={active?.kind===kind}
            onClick={()=>select(kind)}><Illustration kind={kind}/>{pieces[kind][0]}
            {design.ornaments.some(o=>o.kind===kind)&&<Check size={14} aria-label="놓은 소품"/>}
          </button>)}
        </div>
      </> : page==='theme' ? <div className="room-choices room-themes">
        {options(themes).map(theme=><button key={theme} type="button" aria-pressed={theme===design.theme}
          onClick={()=>{if(design.theme!==theme)edit({theme})}}><span aria-hidden="true">{themes[theme][1]}</span>{themes[theme][0]}</button>)}
      </div> : <>
        <p>거실에 건 사진은 큰 액자에, 즐겨찾기 사진은 작은 액자에 보여요.</p>
        <div className="room-choices">
          {options(frames).map(frame=><button key={frame} type="button" aria-pressed={frame===design.frame} className={'room-frame-'+frame}
            onClick={()=>{if(design.frame!==frame)edit({frame})}}><span className="room-swatch"/>{frames[frame]}</button>)}
        </div>
      </>}
      <div className="room-tools">
        <button type="button" disabled={history.length===1} onClick={()=>{setSelected(undefined);setHistory(h=>h.slice(0,-1))}}><Undo2 size={16}/>되돌리기</button>
        <button type="button" onClick={()=>{setSelected(undefined);edit(blank)}}><RotateCcw size={16}/>기본 방</button>
        {active && page==='piece' && <button type="button" onClick={()=>{edit({ornaments:design.ornaments.filter(o=>o.kind!==selected)});setSelected(undefined)}}><Trash2 size={16}/>소품 빼기</button>}
      </div>
      {error && <p className="st-error" role="alert">방을 저장하지 못했어요. 다시 눌러 주세요.</p>}
      <button className="st-primary" type="button" onClick={async()=>{if(await save(design))close();else setError(true)}}>{busy?'저장하고 있어요…':'우리집에 적용'}</button>
    </fieldset>
  </PanelModal>;
}
