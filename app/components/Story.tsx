"use client";

import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { allPhotos, filePhotos, photoMembers, selectPhotos } from '../../lib/album';
import { AlbumPicker, AlbumTools, SelectionBar } from './AlbumTools';
import { FolderHeart, Star, ArrowUp, Brush, Camera, Check, ChevronLeft, ChevronRight, Disc3, Download, Ellipsis, ImagePlus, LockKeyhole, MessageCircleHeart, Pause, Pencil, Play, Printer, SmilePlus, Trash2, X } from 'lucide-react';
import type { Member, Photo } from '../../lib/types';
import type { PhotoStory, StoryData, StoryNote, StoryReaction } from '../../lib/story-schema';
import { koreaDate, uid } from '../../lib/data';
import { deleteUpload, discardPhotos, hasVoice, maxPhotoBatch, preparePhoto, savePhotos, type PhotoBatch, type StoryConnection, type Upload } from '../../lib/story-upload';
import '../photo-picker.css';
import { Avatar } from './Common';
import { PanelModal, type SecondaryProps } from './Wallet';
import { Voice, Pen, Handwriting, removeVoice, soundUrl } from './StoryExtras';
import { StoryPlayer } from './StoryPlayer';
import { MiniRoom, RoomStudio, roomDesign } from './RoomDecor';
import { MusicStudio, useRoomMusic } from './RoomMusic';
import { scores } from '@/lib/room-music';

type Page = 'home'|'collection'|'write'|'photo'|'guest';
type Sticker = NonNullable<PhotoStory['sticker']>;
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
  const [panel,setPanel]=useState<'room'|'music'|'actions'|'pen'|'reactions'|'people'|'link'|'album'|'privacy'|null>(null);
  const [filter,setFilter]=useState(allPhotos);
  const [selection,setSelection]=useState<string[]|null>(null);
  const [printing,setPrinting]=useState(false);
  const book=useRef<HTMLElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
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
  const pending=useRef<PhotoBatch>({uploaded:new Map()});
  const [files,setFiles]=useState<Blob[]>([]);
  const [featured,setFeatured]=useState(0);
  const [preparing,setPreparing]=useState(false);
  const [photoHint,setPhotoHint]=useState('');
  const [photoError,setPhotoError]=useState('');
  const [draft,setDraft]=useState('');
  const [previews,setPreviews]=useState<string[]>([]);
  const [freshId,setFreshId]=useState('');
  const [sent,setSent]=useState(0);
  const preview=previews[featured];
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [error,setError]=useState('');
  const design=roomDesign(story);
  const track=story.music??'walk';
  const music=useRoomMusic(track,notify);
  const notes=new Map(details.map(item=>[item.id,item]));
  const annotation=(p:Photo)=>notes.get(p.id);
  const participantIds=(p:Photo)=>photoMembers(p,annotation(p));
  const availableLinks=[
    ...state.wishes.map(w=>({value:'wish:'+w.id,title:w.title,ids:[w.fromId,w.assigneeId],kind:'부탁'})),
    ...state.redemptions.filter(r=>r.status!=='cancelled').map(r=>({value:'reward:'+r.id,title:r.title,ids:[r.memberId,r.giverId],kind:'보상'})),
    ...state.tasks.map(t=>({value:'task:'+t.id,title:t.title,ids:[t.memberId],kind:'약속'})),
  ];
  const openLink=(v:string)=>{
    setLink(v);const item=availableLinks.find(l=>l.value===v);
    if(item)setPeople([...new Set(item.ids.filter((a):a is string=>!!a&&members.some(m=>m.id===a)))]);
  };
  const {filtered,albums,favorites,months}=selectPhotos(photos,notes,members,availableLinks,filter);
  const sequence=origin==='collection'?filtered:photos;
  const position=sequence.findIndex(item=>item.id===id);
  const chosen=new Set(selection);
  const targets=page==='photo'?(photo?[photo.id]:[]):filtered.filter(p=>chosen.has(p.id)).map(p=>p.id);
  const {month}=filter;
  const cover=photos.find(p=>p.id===story.cover)??(isSample?photos.find(p=>p.id==='example-0'):undefined);
  const framedIds=new Set(details.filter(item=>item.favorite).map(item=>item.id));
  const wall=photos.filter(p=>framedIds.has(p.id));
  if(isDemo)wall.push(...photos.filter(p=>p.id.startsWith('example-') && !framedIds.has(p.id)));
  const scene={members,cover,wall,playing:music.playing};
  const throwback=photos.find(p=>p.date.slice(0,4)===String(Number(today.slice(0,4))-1)&&p.date.slice(5)===today.slice(5));
  const title=filter.album||(filter.favorites?'즐겨찾기':month?month.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')+'의 추억':'우리 가족 이야기');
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
  function resetSelection(){
    void discardPhotos(pending.current,familyScope);
    pending.current={uploaded:new Map()};
    setFiles([]);setPreviews([]);setFreshId('');setFeatured(0);setDraft('');setPhotoHint('');setSent(0);
  }
  function compose(existing?:Photo,fromLink=''){
    resetSelection();setEdit(!!existing);setPhotoError('');setDate(existing?.date||today);
    setPin(existing?existing.id===cover?.id:true);setCaption(existing?.caption??'');
    setSticker((existing?annotation(existing)?.sticker:undefined)??'🧡');
    setLink(existing?annotation(existing)?.link??'':'');setActivityFilter('');
    setPeople(existing?participantIds(existing):[current.id]);
    if(fromLink)openLink(fromLink);
    go('write');
  }
  useEffect(()=>{
    let active=true;
    queueMicrotask(()=>{
      if(!active)return;
      try{
        const linked=sessionStorage.getItem('moaStoryLink');
        if(linked){sessionStorage.removeItem('moaStoryLink');compose(undefined,linked)}
      }catch{}
    });
    return ()=>{active=false};
  },[]);
  useEffect(()=>()=>previews.forEach(url=>URL.revokeObjectURL(url)),[previews]);
  useEffect(()=>()=>{pending.current={uploaded:new Map()}},[]);
  if(movie&&filtered.length===0)setMovie(false);
  function back(){
    if(busy||preparing)return;
    if(page==='collection' && selection){setSelection(null);return;}
    if(page==='home')onBack();
    else if(page==='write'){resetSelection();go(edit&&photo?'photo':origin);}
    else if(page==='photo'){resetSelection();go(origin);}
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
    const chosen=Array.from(e.currentTarget.files??[]);
    if(!chosen.length||busy||preparing)return;
    e.currentTarget.value='';
    resetSelection();setPhotoError('');setError('');
    if(chosen.length>maxPhotoBatch){setPhotoError('한 번에 4장까지 골라 주세요.');return}
    setPreparing(true);
    const selection=pending.current;
    try{
      const prepared:Blob[]=[];
      // One camera image at a time bounds memory even on older phones.
      for(const input of chosen){
        setPhotoHint(chosen.length>1?`사진 준비 중 · ${prepared.length+1}/${chosen.length}장`:'사진을 준비하고 있어요…');
        const ready=await preparePhoto(input,!!supabase&&!isDemo,{onPreview:setDraft});
        // Some Android pickers revoke file handles on return to the app.
        prepared.push(new Blob([await ready.arrayBuffer()],{type:ready.type}));
        if(selection!==pending.current)return;
        setDraft('');
      }
      setFiles(prepared);setPreviews(prepared.map(f=>URL.createObjectURL(f)));
      const changed=prepared.some((f,i)=>f.size!==chosen[i].size||f.type!==chosen[i].type);
      setPhotoHint(changed?'올리기 좋게 줄였어요. 휴대폰 원본은 그대로예요.':'');
    }catch(err){
      if(selection!==pending.current)return;
      setDraft('');setPhotoHint('');
      setPhotoError(err instanceof Error&&err.name==='Error'&&err.message||'사진을 열지 못했어요. 갤러리에서 다시 골라 주세요.');
    }finally{
      if(selection===pending.current)setPreparing(false);
    }
  }
  function unreadable(){
    if(busy||preparing||edit)return;
    resetSelection();setPhotoError('열리지 않는 사진이 있어요. 다른 사진을 골라 주세요.');
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy||preparing||saving.current||uploading.current)return;
    if(!edit&&!files.length){setError('사진을 먼저 골라 주세요.');return;}
    if(!edit&&photos.length+files.length>1000){setError('사진은 총 1,000장까지 담을 수 있어요. 앨범을 먼저 정리해 주세요.');return;}
    if(edit&&!photo){setError('사진이 삭제되었어요. 앨범으로 돌아가 주세요.');return;}
    if(!date){setError('날짜를 선택해 주세요.');return;}
    setError('');setBusy(true);uploading.current=true;
    try{
      const attach=async(uploads:Upload[])=>{
        const additions:Photo[]=uploads.map(({id,url})=>({id,url,date,caption:caption.trim(),memberId:edit&&photo?photo.memberId:current.id}));
        const items:PhotoStory[]=uploads.map(({id})=>({...(edit?meta:origin==='collection'&&filter.album?{album:filter.album}:{}),id,members:people,link:link||undefined,sticker}));
        const first=uploads[0].id;
        const changes={photos:edit?patch(items[0]):[...details,...items],cover:pin?first:cover?.id===first?undefined:cover?.id};
        return save(changes,edit?photos.map(pp=>pp.id===first?additions[0]:pp):[...additions,...photos]);
      };
      const ordered=files.length?[files[featured],...files.filter((_,i)=>i!==featured)]:[];
      let saved:Upload[]|null=null;
      if(edit&&photo){
        if(await attach([photo]))saved=[photo];
      }else if(isDemo){
        const samples=await Promise.all(ordered.map(file=>new Promise<Upload>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve({id:uid(),url:String(reader.result)});reader.onerror=reject;reader.readAsDataURL(file);
        })));
        if(await attach(samples))saved=samples;
      }else{
        saved=await savePhotos(ordered,pending.current,connection,attach,setSent);
      }
      if(saved?.length){
        // Reuse this selection's preview for the very first view. Only the
        // authenticated server URL is saved or used on any later visit.
        if(!edit&&!isDemo&&saved.length===files.length)setFreshId(saved[0].id);
        else resetSelection();
        show(saved[0].id,origin);
        notify(isDemo?'예시 앨범에 담았어요. 새로고침하면 사라져요.':edit?'이야기를 수정했어요.':saved.length>1?`사진 ${saved.length}장을 앨범에 담았어요.`:pin?'우리집 거실에 새 액자를 걸었어요.':'이야기를 앨범에 담았어요.');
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
    resetSelection();go(origin);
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
  function movePhoto(delta:number){
    const next=sequence[position+delta];
    if(!busy&&position>=0&&next)show(next.id,origin);
  }
  function swipe(e: React.TouchEvent){
    const start=touch.current;
    touch.current=null;
    if(!start||e.touches.length)return;
    const dx=e.changedTouches[0].clientX-start.x, dy=e.changedTouches[0].clientY-start.y;
    if(Math.abs(dx)>55 && Math.abs(dx)>1.5*Math.abs(dy))movePhoto(dx<0?1:-1);
  }
  async function storeAlbum(name:string){
    if(!targets.length||!await save({photos:filePhotos(details,targets,name)}))return false;
    if(page==='collection'||filter.album)setFilter({...allPhotos,album:name});
    setSelection(null);setPanel(null);
    notify(name?name+' 앨범에 '+targets.length+'장을 담았어요.':'전체 사진에서 다시 볼 수 있어요.');
    return true;
  }
  async function printBook(){
    // Mount private full-size images only when a book is requested.
    flushSync(()=>setPrinting(true));
    const article=book.current;
    try{
      if(!article)return;
      await Promise.all(Array.from(article.querySelectorAll('img'),image=>image.decode()));
      if(article.isConnected)window.print();
    }catch{notify('사진을 다 불러오지 못했어요. 다시 시도해 주세요.')}
    finally{setPrinting(false)}
  }
  const photoButtons=(items:Photo[])=>items.map(p=>{
    const selected=chosen.has(p.id);
    const note=annotation(p);
    return <button key={p.id} type="button" aria-pressed={selection?selected:undefined}
      onClick={()=>selection?setSelection(selected?selection.filter(v=>v!==p.id):[...selection,p.id]):show(p.id,page==='collection'?'collection':'home')}
      aria-label={pretty(p.date)+' '+(p.caption||'사진')+(selection?' 선택':' 열기')}>
      <img src={p.url} alt={p.caption||'우리 가족'} loading="lazy" decoding="async"/>
      {selection?<i className="ab-check">{selected&&<Check size={17}/>}</i>:note?.favorite&&<i className="ab-star"><Star size={16} fill="#ffcb48"/></i>}
      {page==='collection'&&<span>{p.caption||shortDate(p.date)}</span>}
    </button>;
  });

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
          <MiniRoom {...scene} design={design} onOpen={show}/>
          <div className="st-toolbar">
            <button className="st-choice" aria-label="우리집 음악 선택" onClick={()=>setPanel('music')}><Disc3 className={music.playing?'room-spinning':''} size={24}/><span><small>우리집 음악</small>{scores[music.current??track].title}</span></button>
            <button className="st-toggle" aria-label={music.playing?'음악 끄기':'음악 틀기'} onClick={music.toggle}>{music.playing?<Pause size={16} fill="white"/>:<Play size={15} fill="white"/>}</button>
            <span/><button onClick={()=>setPanel('room')}><Brush size={20}/>방 꾸미기</button>
          </div>
        </div>
        <div className="st-album-page">
          <div className="st-section"><h3>추억 앨범</h3>{photos.length>0&&<button onClick={()=>{setFilter(allPhotos);go('collection')}}>전체 보기<ChevronRight size={18}/></button>}</div>
          {photos.length?<div className="st-grid">{photoButtons(photos.slice(0,6))}</div>:<div className="st-empty"><ImagePlus size={36}/><b>첫 사진이 거실 액자에 걸려요.</b><p>서로 웃었던 순간을 한 장 남겨 보세요.</p></div>}
          <button className="st-primary" disabled={busy} onClick={()=>{setOrigin('home');compose()}}><Camera size={23}/>사진 담기</button>
        </div>
      </div>
      {throwback && <button className="st-throw" onClick={()=>show(throwback.id)}><img src={throwback.url} alt=""/><span><b>작년 오늘</b>{throwback.caption||'우리 가족의 하루'}</span><ChevronRight size={18}/></button>}
      <button className="st-line" onClick={()=>go('guest')}><MessageCircleHeart size={22}/>우리집 방명록<ChevronRight size={19}/></button>
    </>}
    {page==='guest'&&<Notes connection={connection} isDemo={isDemo} key="guest" guest notes={story.guestbook??[]} members={members} selected={current.id} busy={busy} onChange={(guestbook,removed)=>saveNotes({guestbook},removed)}/>}
    {page==='collection'&&<>
      {!selection&&<AlbumTools photos={photos} members={members} albums={albums} favorites={favorites} filter={filter} onChange={setFilter}/>}
      {selection?<SelectionBar count={targets.length} onCancel={()=>setSelection(null)} onFile={()=>setPanel('album')}/>:
        <div className="ab-count"><b>{filter.album||filter.favorites||filter.query||filter.month||filter.member?'찾은 사진':'모든 사진'} {filtered.length}장</b>
          <button disabled={!filtered.length} onClick={()=>setSelection([])}><FolderHeart size={19}/>사진 묶기</button>
        </div>}
      {!filtered.length&&<div className="st-empty">
        {filter.favorites&&!favorites?'사진을 열고 별을 눌러 보세요.':'이 조건에 맞는 사진이 없어요.'}
        {photos.length>0&&<button onClick={()=>{setFilter(allPhotos);setSelection(null)}}>전체 사진 보기</button>}
      </div>}
      {Array.from(months, ([key,items])=><section className="st-dates" key={key}>
        <h3>{key.replace(/^(\d+)-0?(\d+)$/,'$1년 $2월')}</h3>
        <div className="st-grid">{photoButtons(items)}</div>
      </section>)}
      {!selection&&<>
        <button className="st-primary" onClick={()=>{setOrigin('collection');compose()}}><Camera/>{filter.album?'이 앨범에 사진 담기':'사진 담기'}</button>
        <div className="st-tools ab-output">
          <button disabled={!filtered.length} onClick={()=>{music.stop();setMovie(true)}}><Play size={17}/>추억 영상</button>
          <button disabled={!filtered.length||printing} onClick={()=>void printBook()}><Printer size={17}/>{printing?'준비 중…':'포토북 인쇄'}</button>
        </div>
      </>}
      {movie&&filtered.length>0&&<StoryPlayer onPrint={printBook} printing={printing} key={filtered.map(p=>p.id).join('|')} notify={notify} photos={filtered} title={title} track={track} volume={music.volume} onClose={()=>setMovie(false)}/>}
      {printing&&<article ref={book} className="st-print">
        <h2>{state.family.name} · {title}</h2>
        <div>{filtered.map(p=><figure key={p.id}><img src={p.url} alt={p.caption}/><figcaption>{p.caption}{annotation(p)?.ink?.length?<Handwriting ink={annotation(p)?.ink}/>:null}<small>{pretty(p.date)}</small></figcaption></figure>)}</div>
      </article>}
    </>}
    {page==='write' && <form onSubmit={submit} className="st-spread st-write">
      <div className="st-left">
        <label className="st-image-field">
          {preparing?<>{draft&&<img src={draft} alt=""/>}<span role="status"><Camera size={17}/>{photoHint}</span></>:preview || (edit&&photo) ? <>
            <img src={preview||photo?.url} alt="올릴 사진" onError={unreadable}/>
            {!edit&&<span><ImagePlus size={17}/>사진 변경</span>}
          </>:<div><div className="st-camera"><Camera size={35}/></div><b>사진 고르기</b><small>한 번에 4장 · 한 장에 30MB까지</small></div>}
          {!edit&&<input multiple disabled={busy||preparing} type="file" name="photo" aria-label="사진 고르기" accept="image/*" onChange={selectFile}/>}
        </label>
        {previews.length>1&&<div className="st-picks">
          <p>대표 사진을 골라 주세요.<small>설명과 날짜는 모두 같게 저장돼요.</small></p>
          <div>{previews.map((url,i)=><button key={url} type="button" disabled={busy} aria-pressed={featured===i} aria-label={`${i+1}번째 사진을 대표로`} onClick={()=>setFeatured(i)}>
            <img src={url} alt="" onError={unreadable}/>{featured===i&&<Check size={20} aria-hidden="true"/>}
          </button>)}</div>
        </div>}
        {photoError&&<p role="alert" className="st-error">{photoError}</p>}
        {!preparing&&photoHint&&<p role="status" className="st-hint">{photoHint}</p>}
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
        <button className="st-primary" disabled={busy||preparing||(!edit&&!files.length)} type="submit" aria-live="polite">
          {busy||preparing?<span className="st-preparing" aria-hidden="true"/>:<Check/>}
          {preparing?'사진 준비 중…':busy&&!edit&&!isDemo&&sent<files.length?
            (files.length>1?`사진 올리는 중 · ${sent}/${files.length}장`:'사진 올리는 중…'):
            busy?'앨범에 저장 중…':edit?'수정한 이야기 저장':files.length>1?`사진 ${files.length}장 올리기`:'이야기 올리기'}
        </button>
      </div>
    </form>}
    {page==='photo' && photo && <div className="st-spread st-detail">
      <div>
        <article className="st-instant">
          <figure>
            <a className="ab-swipe" onTouchStart={e=>{touch.current=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null}}
              onTouchEnd={swipe} onTouchCancel={()=>{touch.current=null}} href={photo.url} rel="noreferrer" target="_blank" aria-label="사진 원본 보기"><img src={freshId===photo.id&&preview?preview:photo.url} alt={photoTitle}/></a>
            <figcaption>{photoTitle}</figcaption>
            {meta.ink?.length?<button className="st-handwriting" aria-label="손글씨 수정" onClick={()=>setPanel('pen')}><Handwriting ink={meta.ink}/></button>:null}
            <button className="st-sticker" aria-label="사진 스티커 바꾸기" onClick={()=>setEmojis(!emojis)}>{(meta.sticker??'🧡')||<SmilePlus size={20}/>}</button>
          </figure>
        </article>
        <div className="ab-photo">
          <button disabled={busy} aria-pressed={!!meta.favorite} onClick={async()=>{
            if(await save({photos:patch({...meta,favorite:!meta.favorite})}))notify(meta.favorite?'즐겨찾기에서 뺐어요.':'즐겨찾기에 담았어요.');
          }}><Star size={19} fill={meta.favorite?'#ffcb48':'none'}/>즐겨찾기</button>
          <button disabled={busy} onClick={()=>setPanel('album')}><FolderHeart size={19}/><span>{meta.album||'앨범에 담기'}</span></button>
        </div>
        {position>=0&&sequence.length>1&&<div className="ab-pager">
          <button aria-label="이전 사진" disabled={busy||position===0} onClick={()=>movePhoto(-1)}><ChevronLeft size={21}/></button>
          <span aria-live="polite">{position+1} / {sequence.length}</span>
          <button aria-label="다음 사진" disabled={busy||position===sequence.length-1} onClick={()=>movePhoto(1)}><ChevronRight size={21}/></button>
        </div>}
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
    {panel==='album'&&<AlbumPicker albums={albums} count={targets.length} current={targets.length===1?notes.get(targets[0])?.album:undefined}
      removable={targets.some(key=>!!notes.get(key)?.album)} busy={busy} close={()=>setPanel(null)} save={storeAlbum}/>}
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
    {panel==='room'&&<RoomStudio scene={scene} initial={design} busy={busy} save={save} close={()=>setPanel(null)}/>}
    {panel==='music'&&<MusicStudio track={track} music={music} busy={busy} save={key=>save({music:key})} close={()=>setPanel(null)}/>}
    {panel==='privacy'&&<PanelModal title="가족만 보는 앨범" onClose={()=>setPanel(null)}>
      <div className="st-stack">
        <p>{isDemo?'예시 앨범이에요. 여기에서 올린 사진은 다른 가족에게 전송되지 않으며 새로고침하면 사라져요.':'이 앨범의 사진과 한마디는 우리집 기록에 접근할 수 있는 가족만 볼 수 있어요. 이웃에게 공개되지 않아요.'}</p>
        <p>한 번에 4장, 한 장에 30MB까지 고를 수 있어요. 큰 사진은 용량을 줄여 저장해요. 사진 오른쪽 위 메뉴에서 수정하거나 지울 수 있어요.</p>
      </div>
    </PanelModal>}
  </div>;
}

function HeartIcon(){return <span aria-hidden="true">♡</span>}
