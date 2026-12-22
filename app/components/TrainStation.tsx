'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCheck, Clock3, Gift, Heart, PackageCheck, Pencil, Plus, TrainFront, Users, X } from 'lucide-react';
import type { FamilyState, Redemption, Reward } from '@/lib/types';
import { koreaDate, pointsFor, uid } from '@/lib/data';
import { createTrainRequest, transitionTrain, type TrainStatus } from '@/lib/train';

type Props = {
  state: FamilyState;
  memberId: string;
  onChange: (next: FamilyState) => Promise<boolean>;
  notify: (text: string) => void;
  isDemo: boolean;
  onAddReward: () => void;
  onEditReward: (reward: Reward) => void;
  onEarnAcorns?: () => void;
  onStartFamily?: () => void;
};
type Sheet = { kind: 'send'; id: string; rewardId: string; memberId: string; cost: number; title: string } | { kind: 'receive' | 'cancel'; id: string } | null;
const number = (value: number) => value.toLocaleString('ko-KR');
const STATUS: Record<TrainStatus, { label: string; caption: string }> = {
  requested: { label: '출발했어요', caption: '선물을 준비해 줄 가족을 기다려요' },
  preparing: { label: '선물 준비 중', caption: '우리 가족이 준비하는 소중한 선물' },
  given: { label: '선물을 받았어요', caption: '작은 약속이 선물이 되었어요' },
  cancelled: { label: '기차가 돌아왔어요', caption: '실었던 도토리를 돌려받았어요' },
};

function TrainDialog({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy: boolean }) {
  const node = useRef<HTMLDivElement>(null), titleId = useId(), current = useRef({ onClose, busy });
  current.current = { onClose, busy };
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => (node.current?.querySelector<HTMLElement>('select:not(:disabled),input:not(:disabled),[data-initial-focus]:not(:disabled),button:not(:disabled)') ?? node.current)?.focus(), 25);
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !current.current.busy) { event.preventDefault(); current.current.onClose(); }
      if (event.key !== 'Tab') return;
      const fields = Array.from(node.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]') ?? []);
      if (!fields.length) { event.preventDefault(); node.current?.focus(); return; }
      if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields[fields.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === fields[fields.length - 1]) { event.preventDefault(); fields[0].focus(); }
    };
    document.addEventListener('keydown', handle);
    return () => { window.clearTimeout(timer); document.body.style.overflow = overflow; document.removeEventListener('keydown', handle); before?.focus(); };
  }, []);
  return createPortal(<div className="tn-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><div className="tn-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={node} tabIndex={-1}><div className="tn-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="tn-icon-button" onClick={onClose} disabled={busy} aria-label="닫기"><X size={22}/></button></div>{children}</div></div>, document.body);
}

export default function TrainStation({ state, memberId, onChange, notify, isDemo, onAddReward, onEditReward, onEarnAcorns, onStartFamily }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadedAcorns, setLoadedAcorns] = useState(0);
  const [loadingAcorns, setLoadingAcorns] = useState(false);
  const [scope, setScope] = useState<'mine' | 'family'>(state.members.find(member => member.id === memberId)?.role === 'adult' ? 'family' : 'mine');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [giverId, setGiverId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [departing, setDeparting] = useState(false);
  const [departureTitle, setDepartureTitle] = useState('');
  const stateRef = useRef(state), changeRef = useRef(onChange), busyRef = useRef(false), departingRef = useRef(false), mounted = useRef(true);
  const sceneRef = useRef<HTMLDivElement>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null), departureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  stateRef.current = state; changeRef.current = onChange;
  const member = state.members.find(item => item.id === memberId);
  const points = pointsFor(state, memberId);
  const selected = state.rewards.find(reward => reward.id === selectedId);
  const adults = state.members.filter(item => item.role === 'adult');
  const actualLoaded = selected ? Math.min(loadedAcorns, selected.cost, Math.max(0, points)) : 0;
  const ready = !!selected && actualLoaded >= selected.cost;
  const remaining = selected ? Math.max(0, selected.cost - points) : 0;
  const allTrains = state.redemptions.slice().reverse();
  const ownTrains = allTrains.filter(item => item.memberId === memberId);
  const visibleTrains = scope === 'family' ? allTrains : ownTrains;
  const pendingTrains = visibleTrains.filter(item => item.status === 'requested' || item.status === 'preparing');
  const finishedTrains = visibleTrains.filter(item => item.status === 'given' || item.status === 'cancelled');
  const stationTrains = member?.role === 'adult' ? allTrains.filter(item => item.giverId === memberId || !item.giverId) : ownTrains;
  const featured = stationTrains.find(item => item.status === 'requested' || item.status === 'preparing') ?? stationTrains.find(item => item.status === 'given');
  const confirmTrain = sheet && sheet.kind !== 'send' ? state.redemptions.find(item => item.id === sheet.id) : null;
  const currentName = (id?: string) => state.members.find(item => item.id === id)?.name ?? '우리 가족';
  const waitingAtStation = !selected && !departing && featured && (featured.status === 'requested' || featured.status === 'preparing');
  const trainImage = departing || (selected && actualLoaded > 0) ? 'acorn-train' : selected ? 'empty-train' : featured?.status === 'preparing' || featured?.status === 'given' ? 'gift-train' : featured?.status === 'requested' ? 'acorn-train' : 'empty-train';

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (loadTimer.current) clearTimeout(loadTimer.current); if (departureTimer.current) clearTimeout(departureTimer.current); }; }, []);
  useEffect(() => {
    setSelectedId(null); setLoadedAcorns(0); setLoadingAcorns(false); setSheet(null); setError('');
    setScope(stateRef.current.members.find(item => item.id === memberId)?.role === 'adult' ? 'family' : 'mine');
    if (loadTimer.current) clearTimeout(loadTimer.current);
  }, [memberId]);
  useEffect(() => {
    if (selectedId && !state.rewards.some(reward => reward.id === selectedId)) { setSelectedId(null); setLoadedAcorns(0); if (sheet?.kind === 'send') setSheet(null); }
  }, [state.rewards, selectedId, sheet]);

  function chooseReward(reward: Reward) {
    if (busyRef.current || departingRef.current) return;
    if (loadTimer.current) clearTimeout(loadTimer.current);
    if (selectedId !== reward.id) { setSelectedId(reward.id); setLoadedAcorns(0); setLoadingAcorns(false); }
    setError('');
    requestAnimationFrame(() => { if (mounted.current) sceneRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); });
  }
  function loadAcorns() {
    if (busyRef.current || departingRef.current || !selected) return;
    const latestReward = stateRef.current.rewards.find(reward => reward.id === selected.id);
    if (!latestReward) { setError('선물 목록이 바뀌었어요. 선물을 다시 골라 주세요.'); return; }
    const available = pointsFor(stateRef.current, memberId);
    if (available <= 0) { setError('작은 약속을 지켜 도토리를 모아 주세요. 모은 도토리를 기차에 실을 수 있어요.'); return; }
    setLoadedAcorns(Math.min(latestReward.cost, available)); setError('');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setLoadingAcorns(!reduce);
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = setTimeout(() => { if (mounted.current) setLoadingAcorns(false); }, reduce ? 0 : 750);
  }
  function confirmSend() {
    if (busyRef.current || departingRef.current || !selected || !ready) return;
    const latest = stateRef.current;
    const adult = latest.members.find(item => item.role === 'adult' && /아빠|아버지|dad|father/i.test(item.name)) ?? latest.members.find(item => item.role === 'adult');
    if (!adult) { setError('선물을 준비해 줄 어른 가족이 필요해요. 우리집의 가족 설정에서 어른 프로필을 만들어 주세요.'); return; }
    const reward = latest.rewards.find(item => item.id === selected.id);
    if (!reward || pointsFor(latest, memberId) < reward.cost || loadedAcorns < reward.cost) { setError('도토리와 선물 목록이 바뀌었어요. 필요한 도토리를 다시 확인해 주세요.'); return; }
    setGiverId(adult.id); setError(''); setSheet({ kind: 'send', id: uid(), rewardId: reward.id, memberId, cost: reward.cost, title: reward.title });
  }
  function closeSheet() { if (!busyRef.current) { setSheet(null); setError(''); } }
  async function sendTrain() {
    if (busyRef.current || departingRef.current || sheet?.kind !== 'send') return;
    const latest = stateRef.current, quote = sheet;
    const latestReward = latest.rewards.find(item => item.id === quote.rewardId);
    if (!latestReward || latestReward.cost !== quote.cost || latestReward.title !== quote.title) { setError('선물 내용이 바뀌었어요. 창을 닫고 다시 골라 주세요.'); return; }
    const result = createTrainRequest(latest, { id: quote.id, date: koreaDate(), rewardId: quote.rewardId, memberId: quote.memberId, giverId });
    if (!result.ok) { setError(result.error); return; }
    busyRef.current = true; setBusy(true); setError('');
    try {
      const saved = await changeRef.current(result.state);
      if (!mounted.current) return;
      if (!saved) { setError('저장되지 않아 기차를 출발시키지 않았어요. 최신 기록을 확인하고 다시 보내 주세요.'); return; }
      const destination = stateRef.current.members.find(item => item.id === giverId)?.name ?? '가족';
      setSheet(null); setSelectedId(null); setLoadedAcorns(0); setLoadingAcorns(false);
      setDepartureTitle(`${destination}역으로 소원 기차가 출발했어요!`);
      requestAnimationFrame(() => { if (mounted.current) sceneRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' }); });
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce) {
        departingRef.current = true; setDeparting(true);
        if (departureTimer.current) clearTimeout(departureTimer.current);
        departureTimer.current = setTimeout(() => { departingRef.current = false; if (mounted.current) { setDeparting(false); setDepartureTitle(''); } }, 1600);
      } else setDepartureTitle('');
      notify(isDemo ? '예시 소원 기차가 출발했어요. 실제 우리집 기록에는 저장되지 않아요.' : `${destination}역으로 소원 기차가 출발했어요. 준비 소식을 이 화면에서 기다려 주세요.`);
    } catch { if (mounted.current) setError('저장 결과를 확인하지 못해 기차를 출발시키지 않았어요. 기록을 확인하고 다시 시도해 주세요.'); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  async function setTrainStatus(id: string, status: TrainStatus) {
    if (busyRef.current || departingRef.current) return;
    const result = transitionTrain(stateRef.current, id, status);
    if (!result.ok) { setError(result.error); return; }
    busyRef.current = true; setBusy(true); setError('');
    try {
      const saved = await changeRef.current(result.state);
      if (!mounted.current) return;
      if (!saved) { setError('변경 내용을 저장하지 못했어요. 기차 기록은 바꾸지 않았어요. 다시 확인해 주세요.'); return; }
      setSheet(null);
      notify(status === 'preparing' ? '선물 준비를 시작했다고 기록했어요.' : status === 'given' ? '선물을 받은 기쁨을 기록했어요. 함께 축하해요! 🎁' : `기차가 돌아왔어요. 도토리 ${number(result.redemption.cost)}개를 돌려뒀어요.`);
    } catch { if (mounted.current) setError('기록을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }

  function trainRow(train: Redemption) {
    const label = STATUS[train.status];
    const reward = state.rewards.find(item => item.id === train.rewardId);
    const position = train.status === 'requested' ? 0 : train.status === 'preparing' ? 1 : 2;
    return <article className={`tn-request tn-request-${train.status}`} key={train.id}>
      <div className="tn-request-top"><span className="tn-request-gift" aria-hidden="true">{reward?.emoji ?? '🎁'}</span><div><span className="tn-request-owner">{currentName(train.memberId)}의 소원 기차</span><h4>{train.title}</h4></div><span className={`tn-status tn-status-${train.status}`}>{train.status === 'given' ? <CheckCheck size={17}/> : train.status === 'preparing' ? <Gift size={17}/> : train.status === 'cancelled' ? <Heart size={16}/> : <TrainFront size={17}/>} {label.label}</span></div>
      <div className="tn-request-details"><span><img src="/train/acorn.svg" alt=""/>도토리 {number(train.cost)}개</span><span><Users size={16}/>{train.giverId ? `${currentName(train.giverId)}에게 부탁했어요` : '가족이 함께 준비해요'}</span><span>{train.date.slice(5).replace('-', '월 ')}일</span></div>
      {train.status !== 'cancelled' ? <ol className="tn-journey" aria-label={`기차 상태: ${label.label}`}>{['기차 출발', '선물 준비', '받았어요'].map((step, index) => <li key={step} className={index <= position ? 'reached' : ''} aria-current={index === position ? 'step' : undefined}><span>{index < position || train.status === 'given' ? <Check size={14}/> : index + 1}</span><strong>{step}</strong></li>)}</ol> : <div className="tn-return-note"><img src="/train/acorn.svg" alt=""/>도토리 {number(train.cost)}개가 지갑으로 돌아왔어요.</div>}
      {(train.status === 'requested' || train.status === 'preparing') && <div className="tn-request-actions"><p>{train.status === 'requested' ? `${train.giverId ? currentName(train.giverId) : '가족'}의 준비 소식을 기다리고 있어요.` : '선물을 실제로 받으면 아래에서 함께 확인해 주세요.'}</p><div>{train.status === 'requested' ? <button type="button" className="tn-button tn-soft" disabled={busy || departing} onClick={() => void setTrainStatus(train.id, 'preparing')}><Gift size={18}/>준비 시작</button> : <button type="button" className="tn-button tn-primary" disabled={busy || departing} onClick={() => { setError(''); setSheet({ kind: 'receive', id: train.id }); }}><PackageCheck size={18}/>선물 받았어요</button>}<button type="button" className="tn-cancel-link" disabled={busy || departing} onClick={() => { setError(''); setSheet({ kind: 'cancel', id: train.id }); }}>기차 취소</button></div></div>}
      {train.status === 'given' && <p className="tn-received-note"><Heart size={17}/>함께 지킨 약속이 즐거운 선물이 되었어요.</p>}
    </article>;
  }

  return <div className="tn-page">
    {isDemo && <div className="tn-demo-note"><TrainFront size={18}/><p>예시 기차를 체험해 보세요. 실제 기록은 저장되지 않아요.</p>{onStartFamily && <button type="button" className="tn-demo-start" onClick={onStartFamily}>우리 가족 시작하기</button>}</div>}
    <div className="tn-heading"><div><span className="tn-eyebrow">한 알씩 모은 마음이 달려요</span><h2>우리집 소원 기차<span>.</span></h2><p>원하는 선물을 고르고, 도토리를 실어<br className="tn-mobile-break"/> 우리 가족에게 소원을 보내요.</p></div><div className="tn-acorn-wallet"><img src="/train/acorn.svg" alt="도토리"/><span>{member?.name}의 도토리<strong>{number(points)}<small>개</small></strong></span></div></div>
    <div ref={sceneRef} className={`tn-landscape ${departing ? 'tn-departing' : ''} ${loadingAcorns ? 'tn-acorns-loading' : ''}`}>
      <img className="tn-village" src="/train/village-track.svg" alt="모아집의 작은 집과 소원 기차역을 잇는 철길"/>
      <div className="tn-station-caption"><span><TrainFront size={18}/>모아집 소원역</span><strong>{departureTitle || (selected ? `${selected.title} · 출발 준비` : featured?.status === 'requested' ? `${featured.giverId ? currentName(featured.giverId) : '가족'}역에서 기다리는 중` : featured?.status === 'preparing' ? '우리 가족이 선물을 준비하고 있어요' : featured?.status === 'given' ? '소원이 선물이 되었어요' : '다음 소원을 기다리고 있어요')}</strong></div>
      <div className={`tn-train ${waitingAtStation ? 'tn-train-waiting' : ''}`}><img src={`/train/${trainImage}.svg`} alt={departing ? '도토리를 싣고 출발하는 소원 기차' : actualLoaded > 0 || featured?.status === 'requested' ? '도토리를 싣고 기다리는 소원 기차' : '우리 가족의 소원을 기다리는 기차'}/>{loadingAcorns && <span className="tn-flying-acorns" aria-hidden="true"><img src="/train/acorn.svg" alt=""/><img src="/train/acorn.svg" alt=""/><img src="/train/acorn.svg" alt=""/></span>}</div>
      <span className="tn-station-floor-note">작은 약속이 선물이 되는 길</span>
      {departing && <div className="tn-departure-status" role="status"><CheckCheck size={19}/>{isDemo ? '예시 기차가 출발했어요' : '기록을 저장하고 출발했어요'}</div>}
    </div>
    <ol className="tn-build-steps" aria-label="소원 기차 보내는 순서">{['선물 고르기', '도토리 싣기', '기차 보내기'].map((step, index) => <li key={step} className={(index === 0 && selected) || (index === 1 && ready) ? 'done' : ''}><span>{(index === 0 && selected) || (index === 1 && ready) ? <Check size={15}/> : index + 1}</span><strong>{step}</strong></li>)}</ol>

    {selected && <section className={`tn-loading-dock ${ready ? 'tn-dock-ready' : ''}`} aria-label="선택한 소원 기차"><div className="tn-dock-top"><span className="tn-dock-gift" aria-hidden="true">{selected.emoji}</span><div><span className="tn-eyebrow">기차에 실을 소원</span><h3>{selected.title}</h3></div><button type="button" className="tn-icon-button" aria-label="선물 선택 취소" disabled={busy || departing} onClick={() => { setSelectedId(null); setLoadedAcorns(0); setError(''); }}><X size={20}/></button></div><div className="tn-cargo-counter"><span><img src="/train/acorn.svg" alt=""/>실어둔 도토리</span><strong>{number(actualLoaded)}<small> / {number(selected.cost)}개</small></strong></div><div className="tn-cargo-progress" role="progressbar" aria-label="기차에 실은 도토리" aria-valuemin={0} aria-valuemax={selected.cost} aria-valuenow={actualLoaded}><div style={{ width: `${Math.min(100, actualLoaded / selected.cost * 100)}%` }}/></div><p className="tn-cargo-note">아직 도토리는 사용되지 않았어요. 기차를 보낼 때 차감돼요.</p>{remaining > 0 && <div className="tn-shortfall"><span>🌱</span><div><strong>도토리 {number(remaining)}개만 더 모아요.</strong><p>‘약속’에서 오늘의 작은 할 일을 마치면 도토리가 모여요.</p>{onEarnAcorns && <button type="button" onClick={onEarnAcorns}>약속에서 도토리 모으기</button>}</div></div>}<div className="tn-dock-actions"><button type="button" className="tn-button tn-outline" disabled={busy || departing || loadingAcorns || points <= 0 || ready} onClick={loadAcorns}><img src="/train/acorn.svg" alt=""/>{ready ? '도토리를 다 실었어요' : loadingAcorns ? '차곡차곡 싣는 중' : actualLoaded > 0 ? '도토리 더 싣기' : '도토리 싣기'}</button><button type="button" className="tn-button tn-primary" disabled={busy || departing || loadingAcorns || !ready} onClick={confirmSend}><TrainFront size={20}/>기차 보내기</button></div></section>}

    <div className="tn-section-heading"><div><h3>어떤 선물을 기다릴까요?</h3><p>가족이 함께 정한 선물 중 하나를 골라요.</p></div><button type="button" className="tn-button tn-outline" onClick={onAddReward} disabled={busy || departing}><Plus size={18}/>선물 추가</button></div>
    {state.rewards.length === 0 ? <div className="tn-empty"><Gift size={37} strokeWidth={1.5}/><h3>첫 소원을 함께 정해볼까요?</h3><p>갖고 싶은 물건도, 가족과 보내는 시간도<br/>우리집만의 선물이 될 수 있어요.</p><button type="button" className="tn-button tn-primary" onClick={onAddReward}><Plus size={18}/>첫 선물 만들기</button></div> : <div className="tn-gift-grid">{state.rewards.map(reward => { const picked = selectedId === reward.id; return <article className={`tn-gift ${picked ? 'selected' : ''}`} key={reward.id}><div className="tn-gift-top"><span className="tn-gift-emoji" aria-hidden="true">{reward.emoji}</span><button type="button" className="tn-icon-button" aria-label={`${reward.title} 선물 수정`} disabled={busy || departing} onClick={() => onEditReward(reward)}><Pencil size={17}/></button></div><h4>{reward.title}</h4><span className="tn-gift-cost"><img src="/train/acorn.svg" alt=""/>도토리 {number(reward.cost)}개</span><button type="button" className={`tn-button ${picked ? 'tn-soft' : 'tn-outline'}`} disabled={busy || departing} aria-pressed={picked} onClick={() => chooseReward(reward)}>{picked ? <><Check size={17}/>이 선물을 골랐어요</> : '이 선물 고르기'}</button>{points < reward.cost && <p className="tn-gift-shortfall">도토리 {number(reward.cost - points)}개 더 모으면 돼요</p>}</article>; })}</div>}



    {error && !sheet && <p className="tn-error" role="alert">{error}</p>}
    <section className="tn-request-station"><div className="tn-section-heading"><div><h3>기다리는 소원 기차</h3><p>선물 준비와 전달은 가족이 이 화면에서 함께 확인해요.</p></div></div><div className="tn-scope-tabs" aria-label="소원 기차 보기"><button type="button" className={scope === 'mine' ? 'active' : ''} aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>나의 기차</button><button type="button" className={scope === 'family' ? 'active' : ''} aria-pressed={scope === 'family'} onClick={() => setScope('family')}><Users size={17}/>가족 기차</button></div>
      {pendingTrains.length > 0 ? <div className="tn-request-list">{pendingTrains.map(trainRow)}</div> : <div className="tn-waiting-empty"><TrainFront size={33} strokeWidth={1.5}/><div><h4>기다리는 기차가 아직 없어요.</h4><p>선물을 고르고 도토리를 실으면<br/>우리 가족에게 소원 기차를 보낼 수 있어요.</p></div></div>}
      {finishedTrains.length > 0 && <details className="tn-finished-trains" open={pendingTrains.length === 0}><summary>추억이 된 기차와 돌아온 기차 <span>{finishedTrains.length}</span></summary><div className="tn-request-list">{finishedTrains.map(trainRow)}</div></details>}
    </section>
    <div className="tn-family-note"><Users size={20}/><p>가족 프로필은 현재 계정에서 함께 쓰는 이름표예요. 준비와 수령 상태는 가족이 직접 눌러 기록해요. 앱 밖 알림이나 실제 배송은 연결되지 않아요.</p></div>

    {sheet?.kind === 'send' && <TrainDialog title="소원 기차를 보낼까요?" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><div className="tn-ticket"><span>소원 기차 탑승권</span><h3>{sheet.title}</h3><div><span>{currentName(sheet.memberId)}의 소원</span><strong><img src="/train/acorn.svg" alt=""/>도토리 {number(sheet.cost)}개</strong></div></div><label className="tn-field">선물을 준비해 줄 어른 가족<select value={giverId} onChange={event => setGiverId(event.target.value)} disabled={busy}>{adults.map(adult => <option key={adult.id} value={adult.id}>{adult.name}</option>)}</select></label><div className="tn-confirm-cost"><span>보내기 전 도토리<strong>{number(pointsFor(state, sheet.memberId))}개</strong></span><span>보낸 뒤 남는 도토리<strong>{number(Math.max(0, pointsFor(state, sheet.memberId) - sheet.cost))}개</strong></span></div><p className="tn-dialog-note">도토리 {number(sheet.cost)}개를 사용해 기차를 보내요. 선물을 받은 뒤에는 취소할 수 없어요.</p>{isDemo && <p className="tn-dialog-note tn-demo-highlight">지금은 예시 체험이에요. 실제 가족에게 보내지 않아요.</p>}{error && <p className="tn-error" role="alert">{error}</p>}<button type="button" className="tn-button tn-primary tn-full" disabled={busy || !giverId || !adults.some(adult => adult.id === giverId) || pointsFor(state, sheet.memberId) < sheet.cost} onClick={() => void sendTrain()}><TrainFront size={21}/>{busy ? '출발 기록을 저장하고 있어요' : isDemo ? '예시 기차 출발' : '도토리를 싣고 출발'}</button><p className="tn-dialog-note">저장이 완료된 뒤에만 기차가 출발해요.</p></div></TrainDialog>}
    {sheet?.kind === 'receive' && <TrainDialog title="선물을 실제로 받았나요?" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><div className="tn-receive-gift"><Gift size={47} strokeWidth={1.3}/><h3>{confirmTrain?.title ?? '우리 가족의 선물'}</h3><p>{confirmTrain ? currentName(confirmTrain.memberId) : '가족'}에게 선물이 전달되었는지 함께 확인해 주세요.</p></div><p className="tn-dialog-note">받았다고 기록하면 이 기차는 완료돼요. 완료한 기차는 취소하거나 도토리를 돌려받을 수 없어요.</p>{error && <p className="tn-error" role="alert">{error}</p>}<div className="tn-dialog-actions"><button type="button" className="tn-button tn-outline" disabled={busy} onClick={closeSheet}>아직 기다릴게요</button><button type="button" className="tn-button tn-primary" disabled={busy || !confirmTrain || confirmTrain.status !== 'preparing'} onClick={() => void setTrainStatus(sheet.id, 'given')}><CheckCheck size={19}/>{busy ? '기록하는 중' : '선물을 받았어요'}</button></div></div></TrainDialog>}
    {sheet?.kind === 'cancel' && <TrainDialog title="기차를 돌아오게 할까요?" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><h3 className="tn-cancel-title">{confirmTrain?.title ?? '기다리는 선물'}</h3><p className="tn-dialog-intro">선물을 기다리는 기차를 취소해요. 실었던 도토리 <strong>{number(confirmTrain?.cost ?? 0)}개</strong>는 다시 사용할 수 있어요.</p><p className="tn-dialog-note">취소한 기차도 기록에 남아요. 같은 선물을 다시 원하면 새 기차를 보낼 수 있어요.</p>{error && <p className="tn-error" role="alert">{error}</p>}<div className="tn-dialog-actions"><button type="button" className="tn-button tn-outline" disabled={busy} onClick={closeSheet}>계속 기다릴게요</button><button type="button" className="tn-button tn-primary" disabled={busy || !confirmTrain || !['requested', 'preparing'].includes(confirmTrain.status)} onClick={() => void setTrainStatus(sheet.id, 'cancelled')}>{busy ? '기록하는 중' : '취소하고 도토리 돌려받기'}</button></div></div></TrainDialog>}
  </div>;
}
