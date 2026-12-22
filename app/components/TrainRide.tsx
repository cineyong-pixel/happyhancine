'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';

export type RideProps = {
  title: string; member: string; partner: string;
  memberAvatar?: string; partnerAvatar?: string;
  stage?: 'goal' | 'departure' | 'arrival' | 'preview';
  cost?: number; before?: number; earned?: number; task?: string;
  onClose: () => void;
};
type Renderer = (seconds: number) => void;
type Player = { toggle: () => void; sound: () => void };
const duration = 12;

export function TrainRide(props: RideProps) {
  const { title, member, partner, onClose, stage = 'goal' } = props;
  const artwork = useRef<HTMLCanvasElement>(null), music = useRef<HTMLAudioElement>(null);
  const dialog = useRef<HTMLDialogElement>(null), line = useRef<HTMLSpanElement>(null);
  const story = useRef(props), player = useRef<Player | null>(null);
  const [status, change] = useState<'loading' | 'playing' | 'paused' | 'end' | 'error'>('loading');
  const [audible, setAudible] = useState(false);

  useEffect(() => {
    const screen = dialog.current!, canvas = artwork.current!, audio = music.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    screen.showModal();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const width = Math.round(Math.min(1200, Math.max(640, (canvas.clientWidth || 420) * window.devicePixelRatio)));
    canvas.width = width; canvas.height = Math.round(width * .8);
    // The full story plays on reaching the goal. Later interactions jump to
    // the appropriate scene, with the music and playhead at the same cue.
    const cue = story.current.stage === 'arrival' ? 7.34 : story.current.stage === 'departure' ? 2.58 : 0;
    let stopped = false, last = -100, position = cue, offset = 0, raf = 0, playing = false, sound = false;
    let paint: Renderer | undefined;
    const pause = () => {
      playing = false;
      cancelAnimationFrame(raf);
      audio.pause();
      if (!stopped) change(position >= duration ? 'end' : 'paused');
    };
    const redraw = () => {
      try {
        paint?.(position);
        if (line.current) line.current.style.transform = 'scaleX(' + ((position - cue) / (duration - cue)) + ')';
      } catch { pause(); change('error'); }
    };
    const startSound = () => {
      try { audio.currentTime = position; } catch { /* Metadata may not be available yet. */ }
      void audio.play().catch(() => {
        if (!stopped && playing && sound) { sound = false; setAudible(false); }
      });
    };
    const loop = (now: number) => {
      if (stopped || !playing) return;
      position = Math.min(duration, Math.max(0, (now - offset) / 1000));
      if (position >= duration) { pause(); redraw(); return; }
      if (now - last > 31) {
        last = now;
        redraw();
        if (!audio.paused && sound && audio.readyState >= 2 && Math.abs(audio.currentTime - position) > .22) audio.currentTime = position;
      }
      if (playing) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (position >= duration) position = cue;
      offset = performance.now() - position * 1000;
      playing = true;
      change('playing');
      if (sound) startSound();
      raf = requestAnimationFrame(loop);
    };
    player.current = {
      toggle: () => playing ? pause() : start(),
      sound: () => {
        sound = !sound; setAudible(sound);
        try { localStorage.setItem('moa.train.chime', sound ? 'on' : 'off'); } catch {}
        if (!sound) audio.pause(); else if (playing) startSound();
      }
    };
    const onHidden = () => { if (document.hidden && playing) pause(); };
    const onReduced = () => { if (motion.matches && paint) { position = duration; pause(); redraw(); } };
    motion.addEventListener('change', onReduced);
    document.addEventListener('visibilitychange', onHidden);
    void import('@/lib/ride.js').then(module => {
      if (stopped) return;
      paint = module.composeScene(canvas, story.current);
      try { sound = localStorage.getItem('moa.train.chime') !== 'off'; } catch {}
      setAudible(sound);
      if (motion.matches) onReduced();
      else if (document.hidden) { pause(); redraw(); }
      else start();
    }).catch(() => { if (!stopped) change('error'); });
    return () => {
      stopped = true; pause(); player.current = null;
      motion.removeEventListener('change', onReduced);
      document.removeEventListener('visibilitychange', onHidden);
      screen.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);

  const control = status === 'playing' ? '일시 정지' : status === 'end' ? '다시 보기' : '재생';
  return <dialog ref={dialog} className="moa-ride" aria-label="보상기차 이야기" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="moa-ride-head">
      <strong>{member}의 보상기차</strong>
      <button type="button" onClick={onClose} aria-label="닫기"><X/></button>
    </div>
    <div className="moa-ride-screen">
      {status === 'error' ? <img src="/art/ride.webp" alt={title}/> :
        <canvas ref={artwork} aria-label={member+' · '+partner+' · '+title} role="img"/>}
      {status === 'loading' && <span>기차를 준비하고 있어요</span>}
      <div><span ref={line}/></div>
    </div>
    <audio ref={music} preload="auto" src="/motion/chime.mp3"/>
    <div className="moa-ride-legend">
      <strong>{title}</strong>
      <span>{stage === 'preview' ? '미리 보기 · 도토리를 사용하지 않아요' : stage === 'departure' ? partner+'에게 부탁을 보냈어요' : stage === 'arrival' ? '함께한 순간을 사진으로 남겨 보세요' : '목표 달성! 선물함에서 출발을 확인해요'}</span>
    </div>
    <div className="moa-ride-keys">
      {status !== 'error' && <>
        <button type="button" disabled={status === 'loading'} onClick={() => player.current?.sound()} aria-label={audible ? '소리 끄기' : '소리 켜기'}>{audible ? <Volume2/> : <VolumeX/>}</button>
        <button type="button" disabled={status === 'loading'} aria-label={control} onClick={() => player.current?.toggle()}>{status === 'playing' ? <Pause/> : status === 'end' ? <RotateCcw/> : <Play/>}{status === 'end' && '다시 보기'}</button>
      </>}
      <button type="button" className="rail-primary" onClick={onClose}>{status === 'playing' ? '건너뛰기' : '확인'}</button>
    </div>
  </dialog>;
}
export default TrainRide;
