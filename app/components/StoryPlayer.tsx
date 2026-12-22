"use client";

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pause, Play, Printer, Volume2, VolumeX, X } from 'lucide-react';
import type { Photo } from '../../lib/types';
import { playScore, type Track } from '@/lib/room-music';
import { useRoomMusic } from './RoomMusic';

export function StoryPlayer({photos,title,track,volume,onPrint,printing,onClose,notify}:{onPrint:()=>void;printing:boolean;photos:Photo[];title:string;track:Track;volume:number;onClose:()=>void;notify:(msg:string)=>void}){
  const [index,setIndex]=useState(0);
  const [running,setRunning]=useState(true);
  const [progress,setProgress]=useState(0);
  const [working,setWorking]=useState(false);
  const [file,setFile]=useState<{url:string;ext:string;withMusic:boolean}|null>(null);
  const controls=useRef<HTMLDivElement>(null);
  const save=useRef<MediaRecorder|null>(null);
  const sound=useRoomMusic(track,notify,volume);
  const includeMusic=sound.playing && sound.volume>0;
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
    let context:AudioContext|undefined;
    let score:ReturnType<typeof playScore>|undefined;
    let mix:MediaStreamAudioDestinationNode|undefined;
    try {
      const formats=includeMusic ?
        ['video/webm;codecs=vp8,opus','video/mp4','video/webm'] :
        ['video/mp4','video/webm;codecs=vp8','video/webm'];
      const mime=formats.find(m=>MediaRecorder.isTypeSupported(m));
      if(!mime)throw Error('이 브라우저에서는 사진 영상을 저장할 수 없어요.');
      const canvas=document.createElement('canvas');
      canvas.width=864;canvas.height=1080;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error('영상 그리기를 시작할 수 없어요.');
      stream=canvas.captureStream(20);
      if(includeMusic){
        context=new AudioContext();
        mix=context.createMediaStreamDestination();
        stream.addTrack(mix.stream.getAudioTracks()[0]);
        await context.resume();
      }
      const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2200000});
      const parts:BlobPart[]=[];
      save.current=recorder;
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      recorder.onerror=()=>{
        recorder.onstop=null;
        setWorking(false);
        notify('영상 저장에 실패했어요.');
      };
      recorder.onstop=()=>{
        if(!controls.current)return;
        setWorking(false);
        if(!parts.length){notify('영상을 저장하지 못했어요.');return;}
        setFile({url:URL.createObjectURL(new Blob(parts,{type:mime})),ext:mime.includes('mp4')?'mp4':'webm',withMusic:includeMusic});
      };
      for(let i=0;i<photos.length;i++){
        const p=photos[i], image=new Image();
        image.src=p.url;await image.decode();
        if(!controls.current)return;
        const ratio=Math.min(792/image.width,795/image.height);
        const w=image.width*ratio,h=image.height*ratio;
        if(!i){
          if(context && mix)score=playScore(context,mix,track,sound.volume);
          recorder.start();
        }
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
    }finally{
      score?.stop();
      stream?.getTracks().forEach(tr=>tr.stop());
      if(context && context.state!=='closed')void context.close().catch(()=>{});
    }
  }
  return <div role="dialog" aria-modal="true" aria-label={title} className="st-player" tabIndex={-1} ref={controls}>
    <div className="st-player-head"><strong>{title}</strong><button onClick={onClose} aria-label="닫기"><X/></button></div>
    <figure key={active.id}><img src={active.url} alt={active.caption || '가족 사진'}/><figcaption>{active.caption || '함께한 하루'}<small>{active.date.replaceAll('-','.')} · {index+1} / {photos.length}</small></figcaption></figure>
    {volume===0 && sound.playing && <small>방에서 음악 음량을 높여 주세요.</small>}
    <div className="st-playbtn">
      <button disabled={working} onClick={sound.toggle} aria-label={sound.playing?'음악 끄기':'음악 켜기'}>{sound.playing?<Volume2/>:<VolumeX/>}</button>
      <button disabled={photos.length<2} onClick={()=>setIndex((index+photos.length-1)%photos.length)} aria-label="이전 사진"><ChevronLeft/></button>
      <button disabled={photos.length<2} onClick={()=>setRunning(!running)} aria-label={running?'잠깐 멈추기':'사진 재생'}>{running?<Pause/>:<Play/>}</button>
      <button disabled={photos.length<2} onClick={()=>setIndex((index+1)%photos.length)} aria-label="다음 사진"><ChevronRight/></button>
      <button disabled={working||printing} onClick={onPrint} aria-label="포토북 인쇄"><Printer/></button>
    </div>
    {file && file.withMusic===includeMusic && !working ?
      <a download={title+'.'+file.ext} href={file.url}><Download size={18}/> 영상 내려받기</a>:
      supportsVideo && <button disabled={working} onClick={()=>void exportVideo()}><Download size={18}/>{working?'만드는 중 '+progress+'% · 닫으면 중단돼요':includeMusic?'사진 영상으로 만들기 · 음악 포함':'사진 영상으로 만들기 · 무음'}</button>}
  </div>;
}
