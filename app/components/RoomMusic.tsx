'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Disc3, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { playScore, scores, tracks, type Track } from '@/lib/room-music';
import { PanelModal } from './Wallet';

const volumeKey = 'moajip.roomVolume';

function deviceVolume(){
  try {
    const value = Number(localStorage.getItem(volumeKey) ?? 55);
    if (Number.isInteger(value) && value >= 0 && value <= 100) return value;
  } catch { /* Private browsing can disable local storage. */ }
  return 55;
}

export function useRoomMusic(track:Track, notify:(msg:string)=>void, initialVolume?:number) {
  const [volume,setVolume]=useState(initialVolume ?? deviceVolume);
  const [current,setCurrent]=useState<Track | null>(null);
  const audio=useRef<{context:AudioContext; score:ReturnType<typeof playScore>} | null>(null);

  function stop(){
    const session=audio.current;
    audio.current=null;
    session?.score.stop();
    if(session && session.context.state!=='closed') void session.context.close().catch(()=>{});
    setCurrent(null);
  }
  useEffect(()=>{
    const hide=()=>{ if(document.hidden) stop(); };
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);stop()};
  },[]);

  function start(key=track){
    stop();
    let ctx:AudioContext|undefined;
    try {
      ctx=new AudioContext();
      const score=playScore(ctx,ctx.destination,key,volume);
      audio.current={context:ctx,score};
      setCurrent(key);
      void ctx.resume().catch(()=>{
        if(ctx===audio.current?.context){
          stop();
          notify('소리를 켤 수 없어요. 브라우저의 소리 설정을 확인해 주세요.');
        }
      });
    } catch {
      stop();
      if(ctx && ctx.state!=='closed')void ctx.close().catch(()=>{});
      notify('이 브라우저에서 음악을 재생할 수 없어요.');
    }
  }
  function adjust(value:number){
    audio.current?.score.volume(value);
    setVolume(value);
    try {localStorage.setItem(volumeKey,String(value))} catch { /* In-memory volume still works. */ }
  }
  return {playing:!!current,current,volume,adjust,stop,start,toggle:()=>current?stop():start()};
}

export function MusicStudio({track,music,save,busy,close}:{
  track:Track; music:ReturnType<typeof useRoomMusic>; save:(track:Track)=>Promise<boolean>; busy:boolean; close:()=>void
}) {
  const [before]=useState(music.current);
  const [selected,select]=useState(music.current ?? track);
  const [error,setError]=useState(false);
  function cancel(){
    if(before!==music.current){
      if(before)music.start(before);
      else music.stop();
    }
    close();
  }
  return <PanelModal title="우리집 음악" busy={busy} onClose={cancel}>
    <div className="room-music">
      <div className="room-now">
        <Disc3 size={44} className={music.playing?'room-spinning':''} aria-hidden="true"/>
        <div><strong>{scores[selected].title}</strong><small>{music.playing?'미리 듣는 중':'곡을 눌러 들어 보세요'}</small></div>
        <button type="button" aria-label={music.playing?'미리 듣기 중지':'선택한 곡 미리 듣기'} onClick={()=>music.playing?music.stop():music.start(selected)}>
          {music.playing?<Pause size={20}/>:<Play size={20}/>}
        </button>
      </div>
      <label>{music.volume?<Volume2 size={20}/>:<VolumeX size={20}/>}<span>음량</span>
        <input type="range" min={0} max={100} aria-label="이 기기의 음악 음량" value={music.volume} onChange={e=>music.adjust(Number(e.target.value))}/>
        <span>{music.volume}%</span>
      </label>
      <div className="room-tracklist">
        {tracks.map((key,i)=><button type="button" key={key} aria-pressed={selected===key} disabled={busy}
          onClick={()=>{select(key);setError(false);if(music.current===key)music.stop();else music.start(key)}}>
          {music.current===key?<AudioLines size={21} aria-label="재생 중"/>:<span>{String(i+1).padStart(2,'0')}</span>}
          <div><strong>{scores[key].title}</strong><small>{scores[key].mood}</small></div>
          {track===key&&<Check size={20} aria-label="저장한 곡"/>}
        </button>)}
      </div>
      <p>곡은 가족과 함께 쓰고, 음량은 이 기기에만 저장해요.</p>
      {error&&<p className="st-error" role="alert">곡을 저장하지 못했어요. 다시 눌러 주세요.</p>}
      <button className="st-primary" type="button" disabled={busy} onClick={async()=>{
        if(selected===track || await save(selected))close();
        else setError(true);
      }}>{busy?'저장하고 있어요…':selected===track?'완료':'우리집 음악으로 저장'}</button>
    </div>
  </PanelModal>;
}
