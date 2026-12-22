'use client';
import React,{useEffect,useRef,useState} from 'react';
import { FileAudio, Mic, Square, Undo2 } from 'lucide-react';
import { PanelModal } from './Wallet';
import { uid } from '../../lib/data';
import { deleteUpload, saveUpload, type StoryConnection, type Upload } from '../../lib/story-upload';

const demoAudio=new Map<string,string>();
export function soundUrl(id:string,isDemo:boolean){
  return isDemo?demoAudio.get(id):'/api/voice/'+encodeURIComponent(id);
}
export async function removeVoice(id:string,isDemo:boolean,familyScope?:string){
  if(isDemo){
    const url=demoAudio.get(id);
    if(url)URL.revokeObjectURL(url);
    demoAudio.delete(id);
    return true;
  }
  return deleteUpload('voice',id,familyScope);
}

export function Voice({demo,disabled,onSend,connection}:{connection:StoryConnection;demo:boolean;disabled:boolean;onSend:(id:string)=>Promise<boolean>}){
  const [open,setOpen]=useState(false);
  const [recording,setRecording]=useState(false);
  const [waiting,setWaiting]=useState(false);
  const [sending,setSending]=useState(false);
  const [time,setTime]=useState(0);
  const [error,setError]=useState('');
  const [url,setUrl]=useState('');
  const picker=useRef<HTMLInputElement>(null);
  const pending=useRef<Upload|null>(null);
  const sendingLock=useRef(false);
  const blob=useRef<Blob|null>(null);
  const recorder=useRef<MediaRecorder|null>(null);
  const clock=useRef(0);
  const nonce=useRef(0);
  function stop(){
    window.clearInterval(clock.current);
    if(recorder.current?.state==='recording')recorder.current.stop();
    recorder.current?.stream.getTracks().forEach(track=>track.stop());
    recorder.current=null;
    setRecording(false);
  }
  function clear(){
    nonce.current++;
    stop();
    pending.current=null;blob.current=null;setError('');setUrl('');setTime(0);setWaiting(false);
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden)stop()};
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);nonce.current++;stop()};
  },[]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
  async function start(){
    clear();setWaiting(true);
    const id=nonce.current;
    let stream:MediaStream|undefined;
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('지원');
      const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!mimeType)throw Error('지원');
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(id!==nonce.current||document.hidden){stream.getTracks().forEach(t=>t.stop());return;}
      const rec=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:56000});
      recorder.current=rec;const parts:BlobPart[]=[];
      rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      rec.onstop=()=>{
        if(id!==nonce.current)return;
        stop();
        const audio=new Blob(parts,{type:mimeType});
        if(audio.size<12||audio.size>1048576){setError('1MB 이하의 짧은 인사를 남겨 주세요.');return;}
        blob.current=audio;setUrl(URL.createObjectURL(audio));
      };
      rec.onerror=()=>{if(id===nonce.current){nonce.current++;stop();setError('녹음하지 못했어요. 다시 시도해 주세요.')}};
      rec.start();setRecording(true);
      const begin=Date.now();
      clock.current=window.setInterval(()=>{
        const sec=Math.floor((Date.now()-begin)/1000);setTime(Math.min(20,sec));
        if(sec>=20)stop();
      },200);
    }catch(err){
      stream?.getTracks().forEach(t=>t.stop());
      if(id===nonce.current)stop();
      if(id===nonce.current)setError(err instanceof Error&&err.message==='지원'?'이 브라우저에서는 녹음을 지원하지 않아요.':'마이크 권한을 확인한 뒤 다시 눌러 주세요.');
    }finally{if(id===nonce.current)setWaiting(false)}
  }
  async function selectVoice(e:React.ChangeEvent<HTMLInputElement>){
    const file=e.currentTarget.files?.[0];
    e.currentTarget.value='';
    if(!file||recording||sending||waiting)return;
    const mime=/\.webm$/i.test(file.name)||file.type==='audio/webm'?'audio/webm':
      /\.(m4a|mp4)$/i.test(file.name)||['audio/mp4','audio/x-m4a'].includes(file.type)?'audio/mp4':'';
    if(!mime||file.size<12||file.size>1048576){setError('1MB 이하의 M4A, MP4, WebM 음성 파일을 골라 주세요.');return;}
    const id=nonce.current;
    const source=URL.createObjectURL(file);
    setWaiting(true);setError('');
    try{
      // Some phones label audio-only WebM as video/webm. Check the actual
      // tracks before normalizing the MIME type for the voice endpoint.
      await new Promise<void>((resolve,reject)=>{
        const media=document.createElement('video');
        const timeout=window.setTimeout(()=>finish(false),10000);
        function finish(ok:boolean){
          window.clearTimeout(timeout);
          media.onloadedmetadata=media.onerror=null;
          media.removeAttribute('src');
          media.load();
          if(ok)resolve();else reject();
        }
        media.preload='metadata';
        media.onloadedmetadata=()=>finish(!media.videoWidth&&!media.videoHeight);
        media.onerror=()=>finish(false);
        media.src=source;
      });
      if(id!==nonce.current)return;
      pending.current=null;
      blob.current=file.slice(0,file.size,mime);
      setUrl(URL.createObjectURL(blob.current));
    }catch{
      if(id===nonce.current)setError('재생할 수 있는 음성 파일인지 확인해 주세요.');
    }finally{
      URL.revokeObjectURL(source);
      if(id===nonce.current)setWaiting(false);
    }
  }
  async function send(){
    if(!blob.current||sendingLock.current||disabled||waiting)return;
    sendingLock.current=true;setSending(true);setError('');
    try{
      let saved=false;
      if(demo){
        const id=uid();
        demoAudio.set(id,URL.createObjectURL(blob.current));
        try{saved=await onSend(id)}
        finally{if(!saved)await removeVoice(id,true)}
      }else{
        saved=!!await saveUpload('voice',blob.current,pending,connection,upload=>onSend(upload.id));
      }
      if(saved){clear();setOpen(false);}
      else setError('가족 한마디를 저장하지 못했어요. 다시 시도해 주세요.');
    }catch(err){
      setError(err instanceof Error&&!(err instanceof TypeError)&&err.message||'연결 상태를 확인하고 다시 시도해 주세요.');
    }finally{sendingLock.current=false;setSending(false)}
  }
  return <>
    <button type="button" className="st-mic" disabled={disabled} onClick={()=>setOpen(true)} aria-label="목소리로 한마디"><Mic size={21}/></button>
    {open&&<input hidden ref={picker} type="file" accept="audio/mp4,audio/x-m4a,audio/webm,.m4a,.mp4,.webm" aria-label="음성 파일 고르기" onChange={e=>void selectVoice(e)}/>}
    {open&&<PanelModal title="목소리로 한마디" busy={sending} onClose={()=>{clear();setOpen(false)}}>
      <div className="st-voice">
        <p>{recording?'녹음 중 · '+time+'초 / 20초':'20초까지 녹음하거나 1MB 이하의 M4A, MP4, WebM 음성 파일을 골라 주세요.'}</p>
        {url&&<audio src={url} controls/>}
        <button type="button" className="st-record" disabled={waiting||sending} onClick={()=>recording?stop():void start()}>{recording?<Square size={20}/>:<Mic size={22}/>}{recording?'녹음 마치기':url?'다시 녹음':waiting?'확인 중…':'녹음 시작'}</button>
        {!recording&&<button type="button" className="st-record" disabled={waiting||sending} onClick={()=>picker.current?.click()}><FileAudio size={20}/>음성 파일 고르기</button>}
        {error&&<p role="alert" className="st-error">{error}</p>}
        {url&&<button type="button" className="st-primary" disabled={waiting||sending||disabled} onClick={()=>void send()}>{sending?'보내는 중…':'목소리 보내기'}</button>}
      </div>
    </PanelModal>}
  </>;
}

export function Handwriting({ink=[]}:{ink?:string[]}){
  return <svg role="img" aria-label="가족의 손글씨" viewBox="0 0 500 136"><g fill="none" stroke="#583522" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">{ink.map((points,i)=><polyline key={i} points={points}/>)}</g></svg>;
}
export function Pen({ink=[],onSave,busy,onClose}:{ink?:string[];onSave:(ink:string[])=>Promise<boolean>;busy:boolean;onClose:()=>void}){
  const [lines,setLines]=useState(ink);
  const down=useRef(false);
  const location=(e:React.PointerEvent<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    const x=Math.max(0,Math.min(500,Math.round((e.clientX-rect.x)/rect.width*500)));
    const y=Math.max(0,Math.min(136,Math.round((e.clientY-rect.y)/rect.height*136)));
    return x+','+y;
  };
  return <PanelModal title="손글씨 한 줄" busy={busy} onClose={onClose}>
    <p className="st-hint">아래 빈 종이에 손가락으로 써 보세요.</p>
    <div className="st-pad" onPointerDown={e=>{
      if(!e.isPrimary||lines.length>=40||busy)return;
      e.currentTarget.setPointerCapture(e.pointerId);down.current=true;
      const pt=location(e);setLines(previous=>[...previous,pt+' '+pt]);
    }} onPointerMove={e=>{
      if(!e.isPrimary||!down.current)return;
      const pt=location(e);
      setLines(previous=>{
        const last=previous.at(-1);
        if(!last||last.length>2991||last.endsWith(' '+pt))return previous;
        return [...previous.slice(0,-1),last+' '+pt];
      });
    }} onLostPointerCapture={()=>{down.current=false}}>
      <Handwriting ink={lines}/>
    </div>
    <div className="st-tools"><button disabled={busy||!lines.length} onClick={()=>setLines(lines.slice(0,-1))}><Undo2 size={18}/>한 획 지우기</button><button disabled={busy||!lines.length} onClick={()=>setLines([])}>모두 지우기</button></div>
    <button className="st-primary" disabled={busy} onClick={async()=>{if(await onSave(lines))onClose()}}>{lines.length?'사진에 붙이기':'손글씨 없이 저장'}</button>
  </PanelModal>;
}
