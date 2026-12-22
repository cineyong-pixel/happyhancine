"use client";

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pause, Play, Printer, Volume2, VolumeX, X } from 'lucide-react';
import type { StoryData } from '../../lib/story-schema';
import type { Photo } from '../../lib/types';

export type Track = NonNullable<StoryData['music']>;
export const titles = {walk:'산책 가는 길', dream:'달빛 오르골', waltz:'일요일의 왈츠'};

const melodies = {
  walk:  { beat:.32, notes:[72,76,79,81,79,76,74,0,72,74,76,79,76,74,72,0,69,72,76,79,81,79,76,72,74,76,74,71,72,0,0,0] },
  dream: { beat:.52, notes:[67,72,76,0,74,71,67,0,69,72,77,76,74,0,0,0,67,72,76,79,81,79,76,0,74,71,67,71,72,0,0,0] },
  waltz: { beat:.35, notes:[72,76,79,84,83,81,79,76,72,74,76,77,79,77,76,74,72,69,67,71,74,72,0,0] },
};

// A music box, only played after a tap. No streams or third-party media requests.
export function useRoomMusic(track:Track, notify:(msg:string)=>void) {
  const [playing,setPlaying]=useState(false);
  const audio=useRef<AudioContext|null>(null);
  const timer=useRef<number|null>(null);
  function stop(){
    if(timer.current!==null) window.clearTimeout(timer.current);
    timer.current=null;
    const ctx=audio.current;
    audio.current=null;
    if(ctx && ctx.state!=='closed') void ctx.close().catch(()=>{});
    setPlaying(false);
  }
  useEffect(()=>{
    const hide=()=>{ if(document.hidden) stop(); };
    document.addEventListener('visibilitychange',hide);
    return ()=>{ document.removeEventListener('visibilitychange',hide);stop(); };
  },[]);
  function start(key=track) {
    stop();
    try {
      const ctx = new AudioContext();
      audio.current=ctx;
      const {notes,beat}=melodies[key];
      void ctx.resume().catch(()=>{if(ctx===audio.current){stop();notify('소리를 켤 수 없어요. 브라우저의 소리 설정을 확인해 주세요.');}});
      const play=(pitch:number,when:number,level:number)=>{
        const osc=ctx.createOscillator(), envelope=ctx.createGain();
        osc.type='sine';
        osc.frequency.setValueAtTime(440*2**((pitch-69)/12),when);
        envelope.gain.setValueAtTime(0,when);
        envelope.gain.linearRampToValueAtTime(level,when+.014);
        envelope.gain.exponentialRampToValueAtTime(.0001,when+1.6);
        osc.connect(envelope).connect(ctx.destination);
        osc.start(when);
        osc.stop(when+1.62);
      };
      const schedule=()=>{
        const start=ctx.currentTime+.035;
        notes.forEach((n,i)=>{
          const time=start+i*beat;
          if(n){play(n,time,.092); play(n+12,time,.013);}
          if(i%(key==='waltz'?3:4)===0)play((i<8?48:i<16?43:i<24?45:48),time,.09);
        });
        timer.current=window.setTimeout(schedule,notes.length*beat*1000-30);
      };
      schedule(); setPlaying(true);
    } catch { stop();notify('이 브라우저에서 음악을 재생할 수 없어요.'); }
  }
  return {playing,stop,start,toggle:()=>playing?stop():start()};
}

export function StoryPlayer({photos,title,track,onClose,notify}:{photos:Photo[];title:string;track:Track;onClose:()=>void;notify:(msg:string)=>void}){
  const [index,setIndex]=useState(0);
  const [running,setRunning]=useState(true);
  const [progress,setProgress]=useState(0);
  const [working,setWorking]=useState(false);
  const [file,setFile]=useState<{url:string;ext:string}|null>(null);
  const controls=useRef<HTMLDivElement>(null);
  const save=useRef<MediaRecorder|null>(null);
  const sound=useRoomMusic(track,notify);
  const active=photos[index];
  const supportsVideo=typeof window!=='undefined' && !!window.MediaRecorder && !!window.HTMLCanvasElement.prototype.captureStream;
  useEffect(()=>{
    if(!running || photos.length<2)return;
    const timeout=window.setTimeout(()=>setIndex(i=>(i+1)%photos.length),3300);
    return ()=>window.clearTimeout(timeout);
  },[index,running,photos.length]);
  useEffect(()=>{
    const root=controls.current, last=document.activeElement as HTMLElement;
    const back=document.body.style.overflow;
    document.body.style.overflow='hidden';
    root?.focus();
    const handle=(e:KeyboardEvent)=>{
      if(e.key==='Escape') onClose();
      if(e.key==='Tab'){
        const focusable=Array.from(root?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]')??[]);
        if(!focusable.length)return;
        if(e.shiftKey && (document.activeElement===focusable[0] || document.activeElement===root)){e.preventDefault();focusable.at(-1)?.focus()}
        if(!e.shiftKey && document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0]?.focus()}
      }
    };
    document.addEventListener('keydown',handle);
    return ()=>{
      if(save.current?.state==='recording'){save.current.onstop=null;save.current.stop();}
      document.body.style.overflow=back;
      document.removeEventListener('keydown',handle);last?.focus();
    };
  },[]);
  useEffect(()=>()=>{if(file)URL.revokeObjectURL(file.url)},[file]);

  async function exportVideo(){
    if(working)return;
    setWorking(true);setProgress(0);
    let stream:MediaStream|undefined;
    try {
      const mime=['video/mp4','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!mime)throw Error('이 브라우저에서는 사진 영상을 저장할 수 없어요.');
      const canvas=document.createElement('canvas');
      canvas.width=864;canvas.height=1080;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error('영상 그리기를 시작할 수 없어요.');
      stream=canvas.captureStream(20);
      const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2200000});
      const parts:BlobPart[]=[];
      save.current=recorder;
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      recorder.onerror=()=>{setWorking(false);notify('영상 저장에 실패했어요.');};
      recorder.onstop=()=>{
        setWorking(false);
        if(!parts.length){notify('영상을 저장하지 못했어요.');return;}
        setFile({url:URL.createObjectURL(new Blob(parts,{type:mime})),ext:mime.includes('mp4')?'mp4':'webm'});
      };
      for(let i=0;i<photos.length;i++){
        const p=photos[i], image=new Image();
        image.src=p.url;await image.decode();
        if(!controls.current)return;
        const ratio=Math.min(792/image.width,795/image.height);
        const w=image.width*ratio,h=image.height*ratio;
        if(!i)recorder.start();
        for(let frame=0;frame<50;frame++){
          if(!controls.current||recorder.state!=='recording')return;
          const scale=1+frame*.0006;
          ctx.fillStyle='#fff6e7';ctx.fillRect(0,0,864,1080);
          ctx.fillStyle='#fff';ctx.fillRect(21,96,822,836);
          ctx.fillStyle='#734a37';ctx.textAlign='center';ctx.font='bold 34px sans-serif';ctx.fillText(title,432,65,800);
          ctx.drawImage(image,432-w*scale/2,514-h*scale/2,w*scale,h*scale);
          ctx.fillStyle='#413020';ctx.font='bold 41px sans-serif';ctx.fillText(p.caption||'우리 가족 이야기',432,999,775);
          ctx.font='27px sans-serif';ctx.fillText(p.date.replaceAll('-','.'),432,1046);
          setProgress(Math.round(100*(i+frame/50)/photos.length));
          await new Promise(resolve=>setTimeout(resolve,50));
        }
      }
      if(recorder.state==='recording')recorder.stop();
    }catch(e){
      if(save.current?.state==='recording'){save.current.onstop=null;save.current.stop();}
      notify(e instanceof Error && /브라우저|그리기/.test(e.message)?e.message:'사진 영상을 저장할 수 없어요. 사진을 다시 확인해 주세요.');
      setWorking(false);
    }finally{stream?.getTracks().forEach(tr=>tr.stop())}
  }
  return <div role="dialog" aria-modal="true" aria-label={title} className="st-player" tabIndex={-1} ref={controls}>
    <div className="st-player-head"><strong>{title}</strong><button onClick={onClose} aria-label="닫기"><X/></button></div>
    <figure key={active.id}><img src={active.url} alt={active.caption || '가족 사진'}/><figcaption>{active.caption || '함께한 하루'}<small>{active.date.replaceAll('-','.')} · {index+1} / {photos.length}</small></figcaption></figure>
    <div className="st-playbtn">
      <button onClick={sound.toggle} aria-label={sound.playing?'음악 끄기':'음악 켜기'}>{sound.playing?<Volume2/>:<VolumeX/>}</button>
      <button disabled={photos.length<2} onClick={()=>setIndex((index+photos.length-1)%photos.length)} aria-label="이전 사진"><ChevronLeft/></button>
      <button disabled={photos.length<2} onClick={()=>setRunning(!running)} aria-label={running?'잠깐 멈추기':'사진 재생'}>{running?<Pause/>:<Play/>}</button>
      <button disabled={photos.length<2} onClick={()=>setIndex((index+1)%photos.length)} aria-label="다음 사진"><ChevronRight/></button>
      <button onClick={()=>window.print()} aria-label="포토북 인쇄"><Printer/></button>
    </div>
    {file?<a download={title+'.'+file.ext} href={file.url}><Download size={18}/> 영상 내려받기</a>:supportsVideo&&<button disabled={working} onClick={()=>void exportVideo()}><Download size={18}/>{working?'만드는 중 '+progress+'% · 닫으면 중단돼요':'사진 영상으로 만들기 · 무음'}</button>}
  </div>;
}
