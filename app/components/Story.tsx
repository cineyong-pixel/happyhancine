"use client";

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, Brush, Camera, Check, ChevronLeft, ChevronRight, Disc3, Download, Ellipsis, ImagePlus, LockKeyhole, MessageCircleHeart, Music2, Pause, Pencil, Play, Printer, SmilePlus, Trash2, X } from 'lucide-react';
import type { Member, Photo } from '../../lib/types';
import type { PhotoStory, StoryData, StoryNote, StoryReaction } from '../../lib/story-schema';
import { koreaDate, uid } from '../../lib/data';
import { deleteUpload, hasVoice, preparePhoto, saveUpload, type StoryConnection, type Upload } from '../../lib/story-upload';
import { Avatar } from './Common';
import { PanelModal, type SecondaryProps } from './Wallet';
import { Voice, Pen, Handwriting, removeVoice, soundUrl } from './StoryExtras';
import { StoryPlayer, titles, useRoomMusic, type Track } from './StoryPlayer';

type Page = 'home'|'collection'|'write'|'photo'|'guest';
type Skin = NonNullable<StoryData['theme']>;
type Sticker = NonNullable<PhotoStory['sticker']>;
const themes: Record<Skin,string> = {sunny:'햇살 거실',forest:'초록 정원',evening:'별빛 거실',party:'생일 파티'};
const reactions:StoryReaction[]=['❤️','👏','😂','🥹','🎉','🤗'];
const stickers:Sticker[]=['🌷','🎬','🐿️','🚲','⭐','🍿','🎂','🌱','🧡',''];
const sampleLabels=['노을을 보러 간 날','생일 축하해!','우리 가족 첫 캠핑','산책 가자!','소풍 가는 날','눈사람이랑 찰칵','나 오늘 혼자 탔어!'];
const pretty=(date:string)=>date.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/,'$1년 $2월 $3일');
const shortDate=(date:string)=>pretty(date).slice(6);
const demoPhotos=(today:string,members:Member[])=>sampleLabels.map((caption,index)=>{
  const date=new Date(today+'T03:00:00Z');
  date.setUTCDate(date.getUTCDate()-[0,1,2,5,9,15,365][index]);
  return {caption,date:koreaDate(date),id:'example-'+index,memberId:index===6?(members.find(m=>m.role==='child')?.id||'all'):'all',url:index===6?'/art/bike.webp':'/art/sample-'+(index+1)+'.webp'};
});

function Notes({members,notes,selected,onChange,busy,isDemo,guest=false,connection}:{
  isDemo:boolean;members:Member[];notes:StoryNote[];selected:string;connection:StoryConnection;
  onChange:(notes:StoryNote[],removed?:StoryNote)=>Promise<boolean>;busy:boolean;guest?:boolean;
}){
  const [from,setFrom]=useState(selected);
  const [text,setText]=useState('');
  const [remove,setRemove]=useState('');
  const current=members.find(m=>m.id===from)??members[0];
  return <section className="st-notes">
    <h3>{guest?'우리집 방명록':'가족 한마디'}</h3>
    {!notes.length && <p className="st-hint">{guest?'우리 가족에게 다정한 쪽지를 남겨 보세요.':'첫 한마디를 남겨 보세요.'}</p>}
    {notes.map(n=>{
      const member=members.find(m=>m.id===n.memberId);
      const audio=n.voiceId?soundUrl(n.voiceId,isDemo):undefined;
      return <div className="st-comment" key={n.id}>
        <Avatar member={member} size={39}/><strong>{member?.name??'가족'}</strong>
        <div>{audio?<audio aria-label={(member?.name||'가족')+'의 목소리'} controls preload="none" src={audio}/>:n.text}</div>
        {audio&&<a className="st-subtle" aria-label={(member?.name||'가족')+'의 음성 내려받기'} href={audio} download><Download size={17}/></a>}
        {current?.id===n.memberId && (remove===n.id?<button disabled={busy} className="st-delete" onClick={()=>void onChange(notes.filter(v=>v.id!==n.id),n)}>삭제 확인</button>:<button aria-label="내 글 삭제" className="st-subtle" onClick={()=>setRemove(n.id)}><X size={15}/></button>)}
      </div>
    })}
    <form className="st-reply" onSubmit={async e=>{
      e.preventDefault(); if(!text.trim()||busy)return;
      if(await onChange([...notes,{id:uid(),memberId:current.id,text:text.trim()}])){setText('');setRemove('');}
    }}>
      <label title="보내는 가족 바꾸기"><Avatar member={current} size={34}/><select value={current.id} aria-label="한마디 남길 가족" onChange={e=>{setFrom(e.target.value);setRemove('')}}>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <input aria-label="한마디 남기기" maxLength={400} placeholder={current.name+'의 한마디 남기기'} value={text} onChange={e=>setText(e.target.value)}/>
      <Voice connection={connection} disabled={busy||notes.length>=400} demo={isDemo} onSend={voiceId=>onChange([...notes,{id:uid(),memberId:current.id,text:'목소리로 한마디',voiceId}])}/>
      <button aria-label="한마디 보내기"  disabled={!text.trim()||busy||notes.length>=400}><ArrowUp/></button>
    </form>
    {notes.length>=400 && <p className="st-hint">한마디가 400개 모였어요. 이전 글을 정리하고 남겨 주세요.</p>}
  </section>;
}

function MiniRoom({state,cover,wall,theme,onOpen,playing}:{state:SecondaryProps['state'];cover?:Photo;wall:Photo[];theme:Skin;onOpen:(id:string)=>void;playing:boolean}){
  const date=koreaDate().slice(5);
  const birthday=state.members.find(m=>m.birthday?.slice(5)===date);
  const season=Number(date.slice(0,2));
  const floating=birthday||theme==='party'?['🎈','🎂','🎊']:theme==='evening'?['🌙','⭐','✨']:theme==='forest'?['🌿','🪴','🦋']:season===12||season<=2?['❄️','❄️','❄️']:season>=9?['🍂','🍁','🍂']:season>=6?['🌼','🍃','🦋']:['🌸','🌸','🌸'];
  return <div className={'st-room st-'+theme+(playing?' st-music':'')}>
    <img className="st-room-bg" src="/art/room.webp" alt="모아집 친구들의 작은 거실"/>
    <span className="st-season" aria-hidden="true">{floating.map((icon,i)=><b key={i}>{icon}</b>)}</span>
    <span className="st-lamp" aria-hidden="true"/>
    {[cover,...wall.filter(p=>p.id!==cover?.id),undefined,undefined].slice(0,3).map((photo,i)=>photo?<button type="button" className={'st-wall st-wall'+i} key={photo.id} aria-label={'액자 열기 · '+(photo.caption||shortDate(photo.date))} onClick={()=>onOpen(photo.id)}><img src={photo.url} alt=""/></button>:<span key={i} className={'st-wall st-wall'+i} aria-hidden="true">{i===0?'🏡':<Avatar member={state.members[(i-1)%state.members.length]} size={36}/>}</span>)}
    {playing && <span className="st-notes-up" aria-hidden="true">♫ ♪</span>}
    {birthday && <span className="st-birthday">{birthday.name}, 생일 축하해!</span>}
    <details className={'st-residents'+(state.members.length>9?' st-big-family':'')}>
      <summary aria-label="우리 가족 아바타 보기">{state.members.map(m=><Avatar key={m.id} member={m} size={22}/>)}<b>{state.members.length}명</b></summary>
      <div>{state.members.map(m=><span key={m.id}><Avatar member={m} size={38}/>{m.name}</span>)}</div>
    </details>
  </div>;
}

export default function Story({state,activeMemberId,onChange,notify,isDemo,onBack,familyScope,onSync,supabase}:SecondaryProps & StoryConnection & {onBack:()=>void;supabase?:boolean}){
  const connection={familyScope,onSync};
  const today=koreaDate(), members=state.members, current=members.find(m=>m.id===activeMemberId)??members[0];
  const story:StoryData=state.story??{};
  const isSample=isDemo&&!story.demoSeeded;
  const photos:Photo[]=[...state.photos,...(isSample?demoPhotos(today,members):[])].sort((a,b)=>b.date.localeCompare(a.date));
  const kid=members.find(m=>m.role==='child')??current,dad=members.find(m=>m.id==='dad')??members.find(m=>m.role==='adult')??current,mom=members.find(m=>m.id==='mom')??dad;
  const sampleMeta:PhotoStory[]=[{id:'example-6',members:[kid.id,dad.id],sticker:'🚲',comments:[{id:'sample-note-1',memberId:dad.id,text:'아빠는 뒤에서 뛰기만 했어!'},{id:'sample-note-2',memberId:mom.id,text:'다음엔 엄마랑도 타자!'}]}];
  const details:PhotoStory[]=story.photos??(isSample?sampleMeta:[]);
  const [page,setPage]=useState<Page>('home');
  const [origin,setOrigin]=useState<'home'|'collection'>('home');
  const [id,setId]=useState('');
  const photo=photos.find(p=>p.id===id);
  const meta:PhotoStory=details.find(item=>item.id===id)??{id};
  const [panel,setPanel]=useState<'room'|'music'|'actions'|'pen'|'reactions'|'people'|'link'|'privacy'|null>(null);
  const [month,setMonth]=useState('');
  const [filter,setFilter]=useState('');
  const [movie,setMovie]=useState(false);
  const [emojis,setEmojis]=useState(false);
  const [edit,setEdit]=useState(false);
  const [caption,setCaption]=useState('');
  const [date,setDate]=useState(today);
  const [link,setLink]=useState('');
  const [people,setPeople]=useState<string[]>([]);
  const [pin,setPin]=useState(true);
  const [sticker,setSticker]=useState<Sticker>('🧡');
  const [confirm,setConfirm]=useState(false);
  const uploading=useRef(false);
  const pending=useRef<Upload|null>(null);
  const [file,setFile]=useState<Blob|null>(null);
  const [preparing,setPreparing]=useState(false);
  const [photoHint,setPhotoHint]=useState('');
  const [photoError,setPhotoError]=useState('');
  const [preview,setPreview]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [error,setError]=useState('');
  const [roomTheme,setRoomTheme]=useState<Skin>('sunny');
  const theme=story.theme??'sunny';
  const track=story.music??'walk';
  const music=useRoomMusic(track,notify);
  const annotation=(p:Photo)=>details.find(item=>item.id===p.id);
  const participantIds=(p:Photo)=>annotation(p)?.members?.length?annotation(p)!.members!:p.memberId==='all'?[]:[p.memberId];
  const availableLinks=[
    ...state.wishes.map(w=>({value:'wish:'+w.id,title:w.title,ids:[w.fromId,w.assigneeId],kind:'부탁'})),
    ...state.redemptions.filter(r=>r.status!=='cancelled').map(r=>({value:'reward:'+r.id,title:r.title,ids:[r.memberId,r.giverId],kind:'보상'})),
    ...state.tasks.map(t=>({value:'task:'+t.id,title:t.title,ids:[t.memberId],kind:'약속'})),
  ];
  const openLink=(v:string)=>{
    setLink(v);const item=availableLinks.find(l=>l.value===v);
    if(item)setPeople([...new Set(item.ids.filter((a):a is string=>!!a&&members.some(m=>m.id===a)))]);
  };
  const filtered=photos.filter(p=>(!filter||!participantIds(p).length||participantIds(p).includes(filter))&&(!month||p.date.startsWith(month)));
  const cover=photos.find(p=>p.id===story.cover)??(isSample?photos.find(p=>p.id==='example-0'):undefined);
  const throwback=photos.find(p=>p.date.slice(0,4)===String(Number(today.slice(0,4))-1)&&p.date.slice(5)===today.slice(5));
  const title=month?month.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')+'의 추억':'우리 가족 이야기';
  const [activityFilter,setActivityFilter]=useState('');
  const linkedItem=availableLinks.find(item=>item.value===link);
  const readerLink=availableLinks.find(item=>item.value===meta.link);
  const personNames=(ids:string[])=>members.filter(m=>ids.includes(m.id)).map(m=>m.name).join(', ');
  function go(view:Page){
    setPage(view); setPanel(null); setError('');setEmojis(false);setConfirm(false);
    if(typeof window!=='undefined')window.scrollTo({top:0,behavior:'instant'});
  }
  function show(id:string,from:'collection'|'home'='home'){
    setId(id);setOrigin(from);go('photo');
  }
  function compose(existing?:Photo,fromLink=''){
    pending.current=null;setEdit(!!existing); setFile(null);setPhotoError('');setPhotoHint('');setDate(existing?.date||today);
    setPin(existing?existing.id===cover?.id:true);setCaption(existing?.caption??'');
    setSticker((existing?annotation(existing)?.sticker:undefined)??'🧡');
    setLink(existing?annotation(existing)?.link??'':'');setActivityFilter('');
    setPeople(existing?participantIds(existing):[current.id]);
    if(fromLink)openLink(fromLink);
    go('write');
  }
  useEffect(()=>{
    try{
      const linked=sessionStorage.getItem('moaStoryLink');
      if(linked){sessionStorage.removeItem('moaStoryLink');compose(undefined,linked)}
    }catch{}
  },[]);
  useEffect(()=>{
    if(!file){setPreview('');return;}
    const temp=URL.createObjectURL(file);setPreview(temp);return()=>URL.revokeObjectURL(temp);
  },[file]);
  useEffect(()=>{
    if(movie&&filtered.length===0)setMovie(false);
  },[movie,filtered.length]);
  function back(){
    if(busy||preparing)return;
    if(page==='home')onBack();
    else if(page==='write'){setFile(null);go(edit&&photo?'photo':origin);}
    else if(page==='photo')go(origin);
    else go('home');
  }
  async function save(changes:StoryData,items=photos){
    if(saving.current)return false;
    saving.current=true;setBusy(true);setError('');
    try{
      return await onChange({...state,photos:items,story:{...story,...(isSample?{demoSeeded:true,photos:details,cover:cover?.id}:{}),...changes}});
    }catch{
      notify('저장하지 못했어요. 다시 시도해 주세요.');return false;
    }finally{if(!uploading.current)setBusy(false);saving.current=false;}
  }
  function patch(item:PhotoStory){
    return [...details.filter(v=>v.id!==item.id),item];
  }
  async function selectFile(e:React.ChangeEvent<HTMLInputElement>){
    const chosen=e.currentTarget.files?.[0];
    if(!chosen||busy||preparing)return;
    e.currentTarget.value='';
    pending.current=null;setFile(null);setPhotoError('');setError('');setPhotoHint('');
    setPreparing(true);
    try{
      const ready=await preparePhoto(chosen,!!supabase&&!isDemo);
      // Android document providers can revoke temporary file handles after selection.
      setFile(ready instanceof File ? new Blob([await ready.arrayBuffer()],{type:ready.type}) : ready);
      if(ready.size!==chosen.size)setPhotoHint('사진을 앨범에 맞게 바꿨어요. 기기의 원본은 그대로예요.');
    }catch(err){
      setPhotoError(err instanceof Error&&err.name==='Error'&&err.message||'사진을 열지 못했어요. 갤러리에서 다시 골라 주세요.');
    }finally{
      setPreparing(false);
    }
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy||preparing||saving.current||uploading.current)return;
    if(!edit&&!file){setError('사진을 먼저 골라 주세요.');return;}
    if(!edit&&photos.length>=1000){setError('사진이 1,000장 모였어요. 앨범을 먼저 정리해 주세요.');return;}
    if(edit&&!photo){setError('사진이 삭제되었어요. 앨범으로 돌아가 주세요.');return;}
    if(!date){setError('날짜를 선택해 주세요.');return;}
    setError('');setBusy(true);uploading.current=true;
    try{
      const attach=async({id:photoId,url}:Upload)=>{
        const p:Photo={id:photoId,url,date,caption:caption.trim(),memberId:edit&&photo?photo.memberId:current.id};
        const item:PhotoStory={...(edit?meta:{}),id:photoId,members:people,link:link||undefined,sticker};
        const changes={photos:patch(item),cover:pin?photoId:cover?.id===photoId?undefined:cover?.id};
        return save(changes,edit?photos.map(pp=>pp.id===photoId?p:pp):[p,...photos]);
      };
      let saved:Upload|null=null;
      if(edit&&photo){
        if(await attach(photo))saved=photo;
      }else if(file&&isDemo){
        const url=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file);
        });
        const sample={id:uid(),url};
        if(await attach(sample))saved=sample;
      }else if(file){
        saved=await saveUpload('photos',file,pending,connection,attach);
      }
      if(saved){
        setFile(null);show(saved.id,origin);
        notify(isDemo?'예시 앨범에 담았어요. 새로고침하면 사라져요.':edit?'이야기를 수정했어요.':pin?'우리집 거실에 새 액자를 걸었어요.':'이야기를 앨범에 담았어요.');
      }else setError('이야기를 저장하지 못했어요. 사진과 연결 상태를 확인하고 다시 눌러 주세요.');
    }catch(err){
      setError(err instanceof Error&&!(err instanceof TypeError)&&err.message||'연결 상태를 확인하고 다시 시도해 주세요.');
    }finally{uploading.current=false;setBusy(false)}
  }
  async function saveNotes(changes:StoryData,removed?:StoryNote){
    if(!await save(changes))return false;
    if((!supabase||isDemo)&&removed?.voiceId&&!hasVoice({...story,...changes},removed.voiceId)&&!await removeVoice(removed.voiceId,isDemo,familyScope)){
      notify('한마디를 지웠지만 녹음 파일 삭제는 확인하지 못했어요.');
    }
    return true;
  }
  async function remove(){
    if(!photo)return;
    if(!confirm){setConfirm(true);return;}
    const changes={photos:details.filter(a=>a.id!==id),cover:cover?.id===id?undefined:story.cover};
    if(!await save(changes,photos.filter(p=>p.id!==id)))return;
    go(origin);
    // PostgreSQL retires every last reference in the same transaction.
    if(supabase&&!isDemo){notify('사진과 한마디를 지웠어요.');return;}
    const remaining={...story,...changes};
    const voices=new Set((meta.comments??[]).flatMap(c=>c.voiceId?[c.voiceId]:[]));
    const results=[isDemo||await deleteUpload('photos',id,familyScope)];
    // A single photo can have 400 comments. Avoid flooding the connection.
    const orphaned=Array.from(voices).filter(voiceId=>!hasVoice(remaining,voiceId));
    for(let i=0;i<orphaned.length;i+=4){
      results.push(...await Promise.all(orphaned.slice(i,i+4).map(voiceId=>removeVoice(voiceId,isDemo,familyScope))));
    }
    notify(results.every(Boolean)?'사진과 한마디를 지웠어요.':'앨범에서 지웠지만 일부 파일 삭제는 확인하지 못했어요.');
  }
  async function react(icon:StoryReaction){
    const list=meta.reactions??[];
    const has=(r:typeof list[number])=>r.memberId===current.id&&r.icon===icon;
    const next=list.some(has)?list.filter(r=>!has(r)):[...list,{memberId:current.id,icon}];
    await save({photos:patch({...meta,reactions:next})});
  }
  const photoButtons=(items:Photo[])=>items.map(p=><button key={p.id} type="button" onClick={()=>show(p.id,page==='collection'?'collection':'home')} aria-label={pretty(p.date)+' '+(p.caption||'사진 열기')}><img src={p.url} alt={p.caption||'우리 가족'} loading="lazy"/>{page==='collection' && <span>{p.caption||shortDate(p.date)}</span>}</button>);
  const peopleCount=people.length;
  const photoTitle=photo?.caption||'다정한 하루';
  const h1=page==='write'?edit?'이야기 수정':'사진 담기':page==='collection'?'추억 앨범':page==='guest'?'우리 가족':'우리 가족 이야기';
  return <div className="st-book">
    <header className="st-header">
      <button aria-label="뒤로 가기" onClick={back} disabled={busy||preparing}><ChevronLeft size={28}/></button>
      <h2>{h1}</h2>
      {page==='photo'&&photo?<button aria-label="사진 관리" onClick={()=>setPanel('actions')}><Ellipsis/></button>:<button aria-label="앨범 공개 범위" onClick={()=>setPanel('privacy')}><LockKeyhole size={21}/></button>}
    </header>
    {page==='home' && <>
      <div className="st-spread">
        <div className="st-room-page">
          <MiniRoom state={state} cover={cover} wall={isDemo?photos.filter(p=>p.id.startsWith('example-')):[]} theme={theme} onOpen={show} playing={music.playing}/>
          <div className="st-toolbar">
            <button className="st-choice" aria-label="우리집 음악 선택" onClick={()=>setPanel('music')}><Disc3 size={23}/>우리집 음악{music.playing&&<AudioLines size={18}/>}</button>
            <button className="st-toggle" aria-label={music.playing?'음악 끄기':'음악 틀기'} onClick={music.toggle}>{music.playing?<Pause size={16} fill="white"/>:<Play size={15} fill="white"/>}</button>
            <span/><button onClick={()=>{setRoomTheme(theme);setPanel('room')}}><Brush size={20}/>방 꾸미기</button>
          </div>
        </div>
        <div className="st-album-page">
          <div className="st-section"><h3>추억 앨범</h3>{photos.length>0&&<button onClick={()=>go('collection')}>전체 보기<ChevronRight size={18}/></button>}</div>
          {photos.length?<div className="st-grid">{photoButtons(photos.slice(0,6))}</div>:<div className="st-empty"><ImagePlus size={36}/><b>첫 사진이 거실 액자에 걸려요.</b><p>서로 웃었던 순간을 한 장 남겨 보세요.</p></div>}
          <button className="st-primary" disabled={busy} onClick={()=>{setOrigin('home');compose()}}><Camera size={23}/>사진 담기</button>
        </div>
      </div>
      {throwback && <button className="st-throw" onClick={()=>show(throwback.id)}><img src={throwback.url} alt=""/><span><b>작년 오늘</b>{throwback.caption||'우리 가족의 하루'}</span><ChevronRight size={18}/></button>}
      <button className="st-line" onClick={()=>go('guest')}><MessageCircleHeart size={22}/>우리집 방명록<ChevronRight size={19}/></button>
    </>}
    {page==='guest'&&<Notes connection={connection} isDemo={isDemo} key="guest" guest notes={story.guestbook??[]} members={members} selected={current.id} busy={busy} onChange={(guestbook,removed)=>saveNotes({guestbook},removed)}/>}
    {page==='collection'&&<>
      <div className="st-filter">
        <select value={month} aria-label="앨범 월 선택" onChange={e=>setMonth(e.target.value)}><option value="">모든 날짜</option>{Array.from(new Set(photos.map(p=>p.date.slice(0,7)))).map(key=><option key={key} value={key}>{key.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')}</option>)}</select>
        <select value={filter} aria-label="가족별 사진 선택" onChange={e=>setFilter(e.target.value)}><option value="">모든 가족</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>
      </div>
      <div className="st-tools">
        <button disabled={!filtered.length} onClick={()=>{music.stop();setMovie(true)}}><Play size={17}/>추억 영상</button>
        <button disabled={!filtered.length} onClick={()=>window.print()}><Printer size={17}/>포토북 인쇄</button>
      </div>
      {!filtered.length&&<div className="st-empty">이 조건에 맞는 사진이 없어요.</div>}
      {Array.from(new Set(filtered.map(p=>p.date.slice(0,7)))).map(monthKey=><section className="st-dates" key={monthKey}><h3>{monthKey.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')}</h3><div className="st-grid">{photoButtons(filtered.filter(p=>p.date.startsWith(monthKey)))}</div></section>)}
      <button className="st-primary" onClick={()=>{setOrigin('collection');compose()}}><Camera/>사진 담기</button>
      {movie&&filtered.length>0&&<StoryPlayer key={filtered.map(p=>p.id).join('|')} notify={notify} photos={filtered} title={title} track={track} onClose={()=>setMovie(false)}/>}
      <article className="st-print">
        <h2>{state.family.name} · {title}</h2>
        <div>{filtered.map(p=><figure key={p.id}><img src={p.url} alt={p.caption}/><figcaption>{p.caption}{annotation(p)?.ink?.length?<Handwriting ink={annotation(p)?.ink}/>:null}<small>{pretty(p.date)}</small></figcaption></figure>)}</div>
      </article>
    </>}
    {page==='write' && <form onSubmit={submit} className="st-spread st-write">
      <div className="st-left">
        <label className="st-image-field">
          {preparing?<div role="status"><Camera size={32}/><b>사진을 준비하고 있어요…</b></div>:preview || (edit&&photo) ? <>
            <img src={preview||photo?.url} alt="올릴 사진" onError={()=>{if(!edit){setFile(null);setPhotoError('사진을 열지 못했어요. 다른 사진을 골라 주세요.')}}}/>
            {!edit&&<span><ImagePlus size={17}/>사진 변경</span>}
          </>:<div><div className="st-camera"><Camera size={35}/></div><b>사진 고르기</b><small>최대 30MB · 큰 사진은 자동으로 줄여요</small></div>}
          {!edit&&<input disabled={busy||preparing} type="file" name="photo" aria-label="사진 고르기" accept="image/*" onChange={selectFile}/>}
        </label>
        {photoError&&<p role="alert" className="st-error">{photoError}</p>}
        {photoHint&&<p role="status" className="st-hint">{photoHint}</p>}
        <label className="st-caption"><input disabled={busy} aria-label="사진 설명" value={caption} onChange={e=>setCaption(e.target.value)} placeholder="어떤 순간이었나요?" maxLength={500}/><Pencil size={19}/></label>
      </div>
      <div className="st-form">
        <button disabled={busy} type="button" className="st-line" onClick={()=>setPanel('people')}>
          <b>함께한 가족</b>
          <span className="st-people">{members.filter(m=>people.includes(m.id)).slice(0,2).map(m=><Avatar key={m.id} member={m} size={30}/>)}</span>
          <span>{peopleCount===0?'우리 가족 모두':peopleCount>2?peopleCount+'명':personNames(people)}</span>
          <ChevronRight size={19}/>
        </button>
        <button disabled={busy} type="button" className="st-line" onClick={()=>setPanel('link')}>
          <b>{linkedItem?.kind==='보상'?'연결한 보상':'연결한 약속'}</b>
          <span>{linkedItem?.title||'선택하기'}</span><ChevronRight size={19}/>
        </button>
        <label className="st-line st-date"><b>사진 날짜</b><input disabled={busy} type="date" aria-label="사진 날짜" value={date} onChange={e=>setDate(e.target.value)} required /></label>
        <button disabled={busy} type="button" className="st-line" role="switch" aria-checked={pin} onClick={()=>setPin(!pin)}>
          <b>거실 액자에 걸기</b><span className="st-switch"/>
        </button>
        <p className="st-hint"><LockKeyhole size={16}/>{isDemo?'예시 사진은 이 화면에서만 볼 수 있어요.':'우리 가족만 볼 수 있어요.'}</p>
        {error&&<p role="alert" className="st-error">{error}</p>}
        <button className="st-primary" disabled={busy||preparing||(!edit&&!file)} type="submit"><Check/>{preparing?'사진 준비 중…':busy?'저장하는 중…':edit?'수정한 이야기 저장':'이야기 올리기'}</button>
      </div>
    </form>}
    {page==='photo' && photo && <div className="st-spread st-detail">
      <div>
        <article className="st-instant">
          <figure>
            <a href={photo.url} rel="noreferrer" target="_blank" aria-label="사진 원본 보기"><img src={photo.url} alt={photoTitle}/></a>
            <figcaption>{photoTitle}</figcaption>
            {meta.ink?.length?<button className="st-handwriting" aria-label="손글씨 수정" onClick={()=>setPanel('pen')}><Handwriting ink={meta.ink}/></button>:null}
            <button className="st-sticker" aria-label="사진 스티커 바꾸기" onClick={()=>setEmojis(!emojis)}>{(meta.sticker??'🧡')||<SmilePlus size={20}/>}</button>
          </figure>
        </article>
        {emojis&&<div className="st-stickers">{stickers.map(icon=><button type="button" key={icon} disabled={busy} aria-pressed={icon===(meta.sticker??'🧡')} aria-label={icon?icon+' 스티커':'스티커 없애기'} onClick={async()=>{if(await save({photos:patch({...meta,sticker:icon})}))setEmojis(false)}}>{icon||<X size={20}/>}</button>)}</div>}
        {readerLink&&<p className="st-linked"><HeartIcon/> {readerLink.kind} · {readerLink.title}</p>}
      </div>
      <div>
        <div className="st-owner">
          <Avatar member={members.find(m=>m.id===photo.memberId)} size={43}/>
          <span><b>{members.find(m=>m.id===photo.memberId)?.name??'우리 가족'}</b><small>{today.slice(0,4)===photo.date.slice(0,4)?shortDate(photo.date):pretty(photo.date)}</small></span>
          <div className="st-reacts">
            {reactions.filter((icon,i)=>i<2 || meta.reactions?.some(r=>r.icon===icon)).map(icon=>{
              const list=(meta.reactions||[]).filter(r=>r.icon===icon);
              return <button key={icon} title={personNames(list.map(r=>r.memberId))} aria-label={icon+' 반응 '+list.length+'개'} aria-pressed={list.some(r=>r.memberId===current.id)} disabled={busy} onClick={()=>void react(icon)}>{icon}{list.length>0&&<small>{list.length}</small>}</button>;
            })}
            <button onClick={()=>setPanel('reactions')} aria-label="다른 표정 남기기"><SmilePlus size={22}/></button>
          </div>
        </div>
        {(meta.members?.length??0)>1&&<p className="st-together">함께한 가족 · {personNames(meta.members??[])}</p>}
        <Notes connection={connection} isDemo={isDemo} key={photo.id} members={members} selected={current.id} notes={meta.comments??[]} busy={busy} onChange={(comments,removed)=>saveNotes({photos:patch({...meta,comments})},removed)}/>
      </div>
    </div>}
    {page==='photo'&&!photo&&<p className="st-hint">이 사진이 앨범에서 삭제됐어요.</p>}
    {panel==='pen'&&photo&&<Pen ink={meta.ink} busy={busy} onClose={()=>setPanel(null)} onSave={ink=>save({photos:patch({...meta,ink})})}/>}
    {panel==='actions'&&photo&&<PanelModal title="이야기 관리" busy={busy} onClose={()=>{setPanel(null);setConfirm(false)}}>
      <div className="st-stack">
        <button type="button" onClick={()=>compose(photo)}><Pencil size={19}/>사진 설명 수정</button>
        <button type="button" disabled={busy} onClick={async()=>{if(await save({cover:cover?.id===id?undefined:id})){setPanel(null);notify(cover?.id===id?'액자에서 내렸어요.':'거실에 걸었어요.')}}}><ImagePlus size={19}/>{cover?.id===id?'거실 액자에서 내리기':'거실 액자에 걸기'}</button>
        <button type="button" onClick={()=>{setPanel(null);setEmojis(true)}}><SmilePlus size={19}/>스티커 붙이기</button>
        <button type="button" onClick={()=>setPanel('pen')}><Pencil size={19}/>손글씨 남기기</button>
        <a href={photo.url} target="_blank"  rel="noreferrer"><Camera size={19}/>원본 크게 보기</a>
        <a href={photo.url} download><Download size={19}/>사진 내려받기</a>
        <button type="button" className="st-delete" disabled={busy} onClick={()=>void remove()}><Trash2 size={19}/>{confirm?'사진과 한마디를 모두 삭제할까요?':'사진 삭제'}</button>
      </div>
    </PanelModal>}
    {panel==='reactions'&&<PanelModal title={current.name+'의 마음 보내기'} busy={busy} onClose={()=>setPanel(null)}>
      <div className="st-pick">{reactions.map(icon=><button key={icon} disabled={busy} aria-pressed={meta.reactions?.some(r=>r.icon===icon&&r.memberId===current.id)??false} onClick={async()=>{await react(icon);setPanel(null)}}>{icon}</button>)}</div>
    </PanelModal>}
    {panel==='people'&&<PanelModal title="함께한 가족" onClose={()=>setPanel(null)}>
      <div className="st-stack">
        <button aria-pressed={!peopleCount} onClick={()=>setPeople([])}>우리 가족 모두{!peopleCount&&<Check/>}</button>
        {members.map(m=><button key={m.id} aria-pressed={people.includes(m.id)} onClick={()=>setPeople(people.includes(m.id)?people.filter(v=>v!==m.id):[...people,m.id])}><Avatar member={m} size={35}/>{m.name}{people.includes(m.id)&&<Check/>}</button>)}
      </div>
      <button className="st-primary" onClick={()=>setPanel(null)}>선택 완료</button>
    </PanelModal>}
    {panel==='link'&&<PanelModal title="약속이나 보상 연결하기" onClose={()=>setPanel(null)}>
      <div className="st-stack">
        <input placeholder="이름으로 찾기" aria-label="약속과 보상 검색" value={activityFilter} onChange={e=>setActivityFilter(e.target.value)}/>
        <button aria-pressed={!link} onClick={()=>{setLink('');setPanel(null)}}>연결 안 함{!link&&<Check/>}</button>
        {!availableLinks.length&&<p className="st-hint">약속이나 보상이 생기면 여기에 보여요.</p>}
        {availableLinks.filter(l=>l.title.includes(activityFilter.trim())).map(l=><button key={l.value} aria-pressed={link===l.value} onClick={()=>{openLink(l.value);setPanel(null)}}><span>{l.kind}</span>{l.title}{l.value===link&&<Check/>}</button>)}
      </div>
    </PanelModal>}
    {panel==='room'&&<PanelModal title="방 꾸미기" busy={busy} onClose={()=>setPanel(null)}>
      <MiniRoom theme={roomTheme} cover={cover} wall={isDemo?photos.filter(p=>p.id.startsWith('example-')):[]} state={state} onOpen={show} playing={music.playing}/>
      <div className="st-options">{(Object.keys(themes) as Skin[]).map(k=><button key={k} aria-pressed={roomTheme===k} onClick={()=>setRoomTheme(k)}>{themes[k]}</button>)}</div>
      <p className="st-hint">사진에서 거실 액자에 걸기를 선택하면 방에 보여요.</p>
      <button className="st-primary" disabled={busy} onClick={async()=>{if(await save({theme:roomTheme}))setPanel(null)}}>우리집에 적용</button>
    </PanelModal>}
    {panel==='music'&&<PanelModal title="우리집 음악" busy={busy} onClose={()=>setPanel(null)}>
      <div className="st-stack">{(Object.keys(titles) as Track[]).map(k=><button key={k} disabled={busy} aria-pressed={track===k} onClick={async()=>{
        music.start(k);
        if(k===track||await save({music:k}))setPanel(null);else music.stop();
      }}><Music2 size={19}/>{titles[k]}{track===k&&<Check/>}</button>)}</div>
    </PanelModal>}
    {panel==='privacy'&&<PanelModal title="가족만 보는 앨범" onClose={()=>setPanel(null)}>
      <div className="st-stack">
        <p>{isDemo?'예시 앨범이에요. 여기에서 올린 사진은 다른 가족에게 전송되지 않으며 새로고침하면 사라져요.':'이 앨범의 사진과 한마디는 우리집 기록에 접근할 수 있는 가족만 볼 수 있어요. 이웃에게 공개되지 않아요.'}</p>
        <p>사진은 한 장당 5MB까지 올릴 수 있어요. 사진 오른쪽 위 메뉴에서 수정하거나 지울 수 있어요.</p>
      </div>
    </PanelModal>}
  </div>;
}

function HeartIcon(){return <span aria-hidden="true">♡</span>}
