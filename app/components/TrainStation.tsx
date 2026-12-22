'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCheck, ChevronDown, Gift, Heart, PackageCheck, Pencil, Plus, TrainFront, Users, X } from 'lucide-react';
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
  const [loadingAcorns, setLoadingAcorns] = useState(false);
  const [view, setView] = useState<'gifts' | 'trains'>(() => {
    const isAdult = state.members.find(item => item.id === memberId)?.role === 'adult';
    return state.redemptions.some(item => (isAdult || item.memberId === memberId) && (item.status === 'requested' || item.status === 'preparing')) ? 'trains' : 'gifts';
  });
  const [scope, setScope] = useState<'mine' | 'family'>(state.members.find(member => member.id === memberId)?.role === 'adult' ? 'family' : 'mine');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [giverId, setGiverId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [departing, setDeparting] = useState(false);
  const [departureTitle, setDepartureTitle] = useState('');
  const stateRef = useRef(state), changeRef = useRef(onChange), busyRef = useRef(false), departingRef = useRef(false), mounted = useRef(true);
  const sceneRef = useRef<HTMLDivElement>(null), dockRef = useRef<HTMLElement>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null), departureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  stateRef.current = state; changeRef.current = onChange;
  const member = state.members.find(item => item.id === memberId);
  const points = pointsFor(state, memberId);
  const selected = state.rewards.find(reward => reward.id === selectedId);
  const adults = state.members.filter(item => item.role === 'adult');
  const actualLoaded = selected ? Math.min(selected.cost, Math.max(0, points)) : 0;
  const ready = !!selected && actualLoaded >= selected.cost;
  const remaining = selected ? Math.max(0, selected.cost - points) : 0;
  const allTrains = state.redemptions.slice().reverse();
  const ownTrains = allTrains.filter(item => item.memberId === memberId);
  const visibleTrains = scope === 'family' ? allTrains : ownTrains;
  const pendingTrains = visibleTrains.filter(item => item.status === 'requested' || item.status === 'preparing');
  const finishedTrains = visibleTrains.filter(item => item.status === 'given' || item.status === 'cancelled');
  const stationTrains = member?.role === 'adult' ? allTrains.filter(item => item.giverId === memberId || !item.giverId) : ownTrains;
  const featured = stationTrains.find(item => item.status === 'requested' || item.status === 'preparing') ?? stationTrains.find(item => item.status === 'given');
  const usedPoints = ownTrains.filter(item => item.status !== 'cancelled').reduce((total, item) => total + item.cost, 0);
  const earnedPoints = points + usedPoints;
  const confirmTrain = sheet && sheet.kind !== 'send' ? state.redemptions.find(item => item.id === sheet.id) : null;
  const currentName = (id?: string) => state.members.find(item => item.id === id)?.name ?? '우리 가족';
  const waitingAtStation = (!selected || view === 'trains') && !departing && featured && (featured.status === 'requested' || featured.status === 'preparing');
  const trainImage = departing || (selected && view === 'gifts' && actualLoaded > 0) ? 'acorn-train' : selected && view === 'gifts' ? 'empty-train' : featured?.status === 'preparing' || featured?.status === 'given' ? 'gift-train' : featured?.status === 'requested' ? 'acorn-train' : 'empty-train';

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (loadTimer.current) clearTimeout(loadTimer.current); if (departureTimer.current) clearTimeout(departureTimer.current); }; }, []);
  useEffect(() => {
    setSelectedId(null); setLoadingAcorns(false); setSheet(null); setError('');
    const isAdult = stateRef.current.members.find(item => item.id === memberId)?.role === 'adult';
    setScope(isAdult ? 'family' : 'mine');
    setView(stateRef.current.redemptions.some(item => (isAdult || item.memberId === memberId) && (item.status === 'requested' || item.status === 'preparing')) ? 'trains' : 'gifts');
    if (loadTimer.current) clearTimeout(loadTimer.current);
  }, [memberId]);
  useEffect(() => {
    if (selectedId && !state.rewards.some(reward => reward.id === selectedId)) { setSelectedId(null); if (sheet?.kind === 'send') setSheet(null); }
  }, [state.rewards, selectedId, sheet]);

  function chooseReward(reward: Reward) {
    if (busyRef.current || departingRef.current) return;
    if (loadTimer.current) clearTimeout(loadTimer.current);
    setSelectedId(reward.id); setError('');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setLoadingAcorns(!reduce);
    loadTimer.current = setTimeout(() => { if (mounted.current) setLoadingAcorns(false); }, reduce ? 0 : 650);
    requestAnimationFrame(() => {
      if (mounted.current) dockRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    });
  }
  function confirmSend() {
    if (busyRef.current || departingRef.current || !selected || !ready) return;
    const latest = stateRef.current;
    const adult = latest.members.find(item => item.role === 'adult' && /아빠|아버지|dad|father/i.test(item.name)) ?? latest.members.find(item => item.role === 'adult');
    if (!adult) { setError('선물을 준비해 줄 어른 가족이 필요해요. 우리집의 가족 설정에서 어른 프로필을 만들어 주세요.'); return; }
    const reward = latest.rewards.find(item => item.id === selected.id);
    if (!reward || pointsFor(latest, memberId) < reward.cost) { setError('도토리와 선물 목록이 바뀌었어요. 필요한 도토리를 다시 확인해 주세요.'); return; }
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
      setSheet(null); setSelectedId(null); setLoadingAcorns(false); setView('trains'); setScope('mine');
      setDepartureTitle(`${destination}역으로 보상기차가 출발했어요!`);
      requestAnimationFrame(() => { if (mounted.current) sceneRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' }); });
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce) {
        departingRef.current = true; setDeparting(true);
        if (departureTimer.current) clearTimeout(departureTimer.current);
        departureTimer.current = setTimeout(() => { departingRef.current = false; if (mounted.current) { setDeparting(false); setDepartureTitle(''); } }, 1600);
      } else setDepartureTitle('');
      notify(isDemo ? '예시 보상기차가 출발했어요. 실제 우리집 기록에는 저장되지 않아요.' : `${destination}역으로 보상기차가 출발했어요. 준비 소식을 이 화면에서 기다려 주세요.`);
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
    const recipient = state.members.find(item => item.id === train.memberId);
    const giver = state.members.find(item => item.id === train.giverId);
    const position = train.status === 'requested' ? 0 : train.status === 'preparing' ? 1 : 2;
    return <article className={`tn-request tn-request-${train.status}`} key={train.id}>
      <div className="tn-request-top">
        <span className="tn-request-gift" aria-hidden="true">{reward?.emoji ?? '🎁'}</span>
        <div><span className="tn-request-owner">{currentName(train.memberId)}의 보상기차</span><h4>{train.title}</h4></div>
        <span className={`tn-status tn-status-${train.status}`}>
          {train.status === 'given' ? <CheckCheck size={16}/> : train.status === 'preparing' ? <Gift size={16}/> : train.status === 'cancelled' ? <Heart size={16}/> : <TrainFront size={16}/>}{label.label}
        </span>
      </div>
      <div className="tn-request-details">
        <span><img src="/train/acorn.svg" alt=""/>{number(train.cost)}개 사용</span>
        <span>{Number(train.date.slice(5,7))}월 {Number(train.date.slice(8,10))}일 출발</span>
      </div>
      {train.status !== 'cancelled' ? <>
        <div className="tn-giver-story">
          <span className="tn-giver-avatars">{recipient && <img src={`/avatars/${recipient.avatar}.svg`} alt=""/>}{giver && <img src={`/avatars/${giver.avatar}.svg`} alt=""/>}</span>
          <p>{train.status === 'requested' ? <><strong>{giver?.name ?? '가족'}</strong>에게 선물 준비를 부탁했어요.</> : train.status === 'preparing' ? <>선물을 준비하는 가족: <strong>{giver?.name ?? '우리 가족'}</strong></> : <><strong>{recipient?.name ?? '가족'}</strong>에게 선물이 도착했어요.</>}</p>
        </div>
        <ol className="tn-journey" aria-label={`기차 상태: ${label.label}`}>
          {['출발', '가족이 준비', '선물 도착'].map((step, index) => <li key={step} className={index <= position ? 'reached' : ''} aria-current={index === position ? 'step' : undefined}><span>{index < position || train.status === 'given' ? <Check size={15}/> : index + 1}</span><strong>{step}</strong></li>)}
        </ol>
      </> : <p className="tn-return-note"><img src="/train/acorn.svg" alt=""/>도토리 {number(train.cost)}개를 돌려받았어요.</p>}
      {(train.status === 'requested' || train.status === 'preparing') && <div className="tn-request-actions">
        <p>{train.status === 'requested' ? `${giver?.name ?? '어른 가족'}의 선물 준비를 기다려요.` : '실제로 선물을 받았다면 함께 확인해요.'}</p>
        <div>{train.status === 'requested' ? <button type="button" className="tn-button tn-primary" disabled={busy || departing} onClick={() => void setTrainStatus(train.id, 'preparing')}><Gift size={18}/>선물 준비할게요</button> : <button type="button" className="tn-button tn-primary" disabled={busy || departing} onClick={() => { setError(''); setSheet({ kind: 'receive', id: train.id }); }}><PackageCheck size={18}/>선물 받았어요</button>}
          <button type="button" className="tn-cancel-link" disabled={busy || departing} onClick={() => { setError(''); setSheet({ kind: 'cancel', id: train.id }); }}>기차 취소</button>
        </div>
      </div>}
      {train.status === 'given' && <p className="tn-received-note"><Heart size={17}/>함께 지킨 약속을 오래 기억해요.</p>}
    </article>;
  }

  const stationMessage = departureTitle || (selected && view === 'gifts'
    ? remaining > 0 ? `${number(remaining)}개 더 모으면 출발할 수 있어요.` : '도토리를 싣고 출발할 준비가 됐어요!'
    : featured?.status === 'requested' ? `${featured.giverId ? currentName(featured.giverId) : '가족'}의 준비 소식을 기다려요.`
    : featured?.status === 'preparing' ? `${featured.giverId ? currentName(featured.giverId) : '가족'}의 선물 준비가 한창이에요.`
    : featured?.status === 'given' ? '선물이 도착했어요. 함께 축하해요!'
    : '작은 약속이 모이면, 소원이 가까워져요.');

  return <div className="tn-page">
    <header className="tn-heading">
      <div><span className="tn-eyebrow">약속을 지킨 만큼, 즐거움도 차곡차곡</span><h2>우리집 보상기차</h2><p>도토리를 모으고, 가족과 정한 선물을 받아요.</p></div>
      <div className="tn-acorn-wallet" aria-label={`${member?.name ?? '선택한 가족'}의 사용 가능한 도토리 ${number(points)}개`}><img src="/train/acorn.svg" alt=""/><span>{member?.name}의 도토리<strong>{number(points)}<small>개</small></strong></span></div>
    </header>
    {isDemo && <div className="tn-demo-note"><span>체험 중</span><p>예시 도토리로 기차를 보내볼 수 있어요.</p>{onStartFamily && <button type="button" onClick={onStartFamily}>우리 가족 시작</button>}</div>}

    <div ref={sceneRef} className={`tn-landscape ${departing ? 'tn-departing' : ''} ${loadingAcorns ? 'tn-acorns-loading' : ''}`}>
      <img className="tn-village" src="/train/village-track.svg" alt=""/>
      <div className="tn-station-caption"><span><TrainFront size={17}/>{member?.name}의 소원역</span><strong>{selected && view === 'gifts' ? selected.title : featured?.title ?? '다음 선물은 무엇일까요?'}</strong><p aria-live="polite">{stationMessage}</p></div>
      <div className={`tn-train ${waitingAtStation ? 'tn-train-waiting' : ''}`}><img src={`/train/${trainImage}.svg`} alt={departing ? '도토리를 싣고 달리는 보상기차' : featured?.status === 'preparing' || featured?.status === 'given' ? '선물을 싣고 오는 보상기차' : '도토리를 기다리는 보상기차'}/>{loadingAcorns && <span className="tn-flying-acorns" aria-hidden="true"><img src="/train/acorn.svg" alt=""/><img src="/train/acorn.svg" alt=""/><img src="/train/acorn.svg" alt=""/></span>}</div>
      <span className="tn-station-stamp"><Heart size={14}/>함께해서 더 좋은 선물</span>
      {departing && <div className="tn-departure-status" role="status"><CheckCheck size={18}/>기차가 출발했어요!</div>}
    </div>

    <div className="tn-main-tabs" aria-label="보상기차 메뉴">
      <button type="button" className={view === 'gifts' ? 'active' : ''} aria-pressed={view === 'gifts'} onClick={() => { setView('gifts'); setError(''); }}><Gift size={19}/>선물 고르기</button>
      <button type="button" className={view === 'trains' ? 'active' : ''} aria-pressed={view === 'trains'} onClick={() => { setView('trains'); setError(''); }}><TrainFront size={19}/>기차 소식{pendingTrains.length > 0 && <span>{pendingTrains.length}</span>}</button>
    </div>

    {view === 'gifts' && <>
      {selected && <section ref={dockRef} className={`tn-loading-dock ${ready ? 'tn-dock-ready' : ''}`} aria-label="선택한 선물">
        <div className="tn-dock-top"><span className="tn-dock-gift" aria-hidden="true">{selected.emoji}</span><div><span className="tn-eyebrow">이번에 받고 싶은 선물</span><h3>{selected.title}</h3></div><button type="button" className="tn-icon-button" aria-label="선물 선택 취소" disabled={busy || departing} onClick={() => { setSelectedId(null); setError(''); }}><X size={20}/></button></div>
        <div className="tn-cargo-counter"><span>{ready ? '필요한 도토리를 다 모았어요' : `${number(remaining)}개만 더 모아요`}</span><strong>{number(actualLoaded)}<small> / {number(selected.cost)}개</small></strong></div>
        <div className="tn-cargo-progress" role="progressbar" aria-label="선물에 필요한 도토리" aria-valuemin={0} aria-valuemax={selected.cost} aria-valuenow={actualLoaded}><div style={{ width: `${Math.min(100, actualLoaded / selected.cost * 100)}%` }}/></div>
        {ready ? <><button type="button" className="tn-button tn-primary tn-full" disabled={busy || departing || loadingAcorns} onClick={confirmSend}><TrainFront size={20}/>{loadingAcorns ? '도토리를 싣고 있어요' : '도토리를 싣고 출발'}</button><p className="tn-cargo-note">다음 화면에서 선물을 준비할 가족과 도토리를 확인해요.</p></> : <div className="tn-shortfall"><p>약속이야기에서 도토리가 있는 약속을 지키면 한 걸음 더 가까워져요.</p>{onEarnAcorns && <button type="button" className="tn-button tn-outline" onClick={onEarnAcorns}>약속 지키러 가기</button>}</div>}
      </section>}
      <div className="tn-section-heading"><div><h3>우리집 선물함</h3><p>가족과 함께 정한 선물을 골라요.</p></div><button type="button" className="tn-button tn-outline" onClick={onAddReward} disabled={busy || departing}><Plus size={18}/>선물 추가</button></div>
      {state.rewards.length === 0 ? <div className="tn-empty"><Gift size={38}/><h3>첫 선물을 함께 정해요.</h3><p>갖고 싶은 선물이나 특별한 선택권을<br/>우리 가족의 보상으로 약속해요.</p><button type="button" className="tn-button tn-primary" onClick={onAddReward}><Plus size={18}/>선물 만들기</button></div> : <div className="tn-gift-grid">{state.rewards.map(reward => {
        const picked = selectedId === reward.id, enough = points >= reward.cost;
        return <article className={`tn-gift ${picked ? 'selected' : ''}`} key={reward.id}>
          <div className="tn-gift-top"><span className="tn-gift-emoji" aria-hidden="true">{reward.emoji}</span><button type="button" className="tn-icon-button" aria-label={`${reward.title} 선물 수정`} disabled={busy || departing} onClick={() => onEditReward(reward)}><Pencil size={17}/></button></div>
          <h4>{reward.title}</h4><span className="tn-gift-cost"><img src="/train/acorn.svg" alt=""/><strong>{number(reward.cost)}</strong>개</span>
          <p className={`tn-gift-availability ${enough ? 'enough' : ''}`}>{enough ? '지금 출발할 수 있어요' : `${number(reward.cost - points)}개 더 모아요`}</p>
          <button type="button" className={`tn-button ${picked ? 'tn-soft' : 'tn-outline'}`} disabled={busy || departing} aria-pressed={picked} onClick={() => chooseReward(reward)}>{picked ? <><Check size={17}/>골랐어요</> : '이 선물 고르기'}</button>
        </article>;
      })}</div>}
      <p className="tn-relationship-note"><Heart size={17}/>함께 놀자고 부탁하는 데는 도토리가 필요 없어요.</p>
    </>}

    {view === 'trains' && <section className="tn-request-station">
      <div className="tn-section-heading"><div><h3>선물은 어디쯤 왔을까요?</h3><p>가족이 준비하고, 실제로 받은 뒤 함께 확인해요.</p></div></div>
      <div className="tn-scope-tabs" aria-label="확인할 기차 선택"><button type="button" className={scope === 'mine' ? 'active' : ''} aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>{member?.name}의 기차</button><button type="button" className={scope === 'family' ? 'active' : ''} aria-pressed={scope === 'family'} onClick={() => setScope('family')}><Users size={17}/>가족 기차</button></div>
      {pendingTrains.length > 0 ? <div className="tn-request-list">{pendingTrains.map(trainRow)}</div> : <div className="tn-waiting-empty"><img src="/train/empty-train.svg" alt=""/><h4>지금 달리는 기차가 없어요.</h4><p>도토리를 모아 다음 선물을 함께 골라볼까요?</p><button type="button" className="tn-button tn-outline" onClick={() => setView('gifts')}>선물 고르기</button></div>}
      {finishedTrains.length > 0 && <details className="tn-finished-trains"><summary>지난 기차 이야기 <span>{finishedTrains.length}</span><ChevronDown size={18}/></summary><div className="tn-request-list">{finishedTrains.map(trainRow)}</div></details>}
    </section>}
    {error && !sheet && <p className="tn-error" role="alert">{error}</p>}

    <details className="tn-help"><summary>도토리와 보상기차, 이렇게 이용해요<ChevronDown size={18}/></summary>
      <dl className="tn-balance-details"><div><dt>지금까지 모은 도토리</dt><dd>{number(earnedPoints)}개</dd></div><div><dt>기차에 사용한 도토리</dt><dd>{number(usedPoints)}개</dd></div><div><dt>지금 쓸 수 있는 도토리</dt><dd>{number(points)}개</dd></div></dl>
      <p>선물 선택만으로는 도토리를 쓰지 않아요. 출발을 확인하고 기록이 저장되면 도토리가 한 번 차감돼요. 선물을 받기 전에 기차를 취소하면 사용한 도토리를 돌려받아요.</p>
      <p>선물은 지정한 어른 가족이 직접 준비해요. 준비와 수령 상태도 가족이 함께 기록하며, 실제 배송이나 앱 밖 알림은 연결되지 않아요. 가족 프로필은 같은 계정에서 함께 쓰는 이름표예요.</p>
    </details>

    {sheet?.kind === 'send' && <TrainDialog title="우리 가족에게 선물을 부탁해요" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><div className="tn-ticket"><span>보상기차 탑승권</span><h3>{sheet.title}</h3><div><span>{currentName(sheet.memberId)}의 선물</span><strong><img src="/train/acorn.svg" alt=""/>{number(sheet.cost)}개</strong></div></div><label className="tn-field">누가 선물을 준비해 줄까요?<select value={giverId} onChange={event => setGiverId(event.target.value)} disabled={busy}>{adults.map(adult => <option key={adult.id} value={adult.id}>{adult.name}</option>)}</select></label><div className="tn-confirm-cost"><span>현재 도토리<strong>{number(pointsFor(state, sheet.memberId))}개</strong></span><span>출발하면 남는 도토리<strong>{number(Math.max(0, pointsFor(state, sheet.memberId) - sheet.cost))}개</strong></span></div><p className="tn-dialog-note">도토리 {number(sheet.cost)}개를 사용해요. 선물을 받은 뒤에는 취소할 수 없어요.</p>{isDemo && <p className="tn-dialog-note tn-demo-highlight">예시 체험이에요. 실제 가족에게 알림이 가지 않아요.</p>}{error && <p className="tn-error" role="alert">{error}</p>}<button type="button" className="tn-button tn-primary tn-full" disabled={busy || !giverId || !adults.some(adult => adult.id === giverId) || pointsFor(state, sheet.memberId) < sheet.cost} onClick={() => void sendTrain()}><TrainFront size={21}/>{busy ? '출발 기록을 저장하고 있어요' : isDemo ? '예시 기차 출발' : '보상기차 출발'}</button></div></TrainDialog>}
    {sheet?.kind === 'receive' && <TrainDialog title="선물이 정말 도착했나요?" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><div className="tn-receive-gift"><Gift size={45}/><h3>{confirmTrain?.title ?? '우리 가족의 선물'}</h3><p>{confirmTrain ? currentName(confirmTrain.memberId) : '가족'}에게 선물이 실제로 전달되었는지 함께 확인해요.</p></div><p className="tn-dialog-note">받았다고 기록하면 기차가 완료돼요. 완료 뒤에는 취소하거나 도토리를 돌려받을 수 없어요.</p>{error && <p className="tn-error" role="alert">{error}</p>}<div className="tn-dialog-actions"><button type="button" className="tn-button tn-outline" disabled={busy} onClick={closeSheet}>아직 기다릴게요</button><button type="button" className="tn-button tn-primary" disabled={busy || !confirmTrain || confirmTrain.status !== 'preparing'} onClick={() => void setTrainStatus(sheet.id, 'given')}><CheckCheck size={19}/>{busy ? '기록하는 중' : '선물을 받았어요'}</button></div></div></TrainDialog>}
    {sheet?.kind === 'cancel' && <TrainDialog title="기차를 돌아오게 할까요?" onClose={closeSheet} busy={busy}><div className="tn-dialog-body"><h3 className="tn-cancel-title">{confirmTrain?.title ?? '기다리는 선물'}</h3><p className="tn-dialog-intro">기다리던 기차를 취소하면 도토리 <strong>{number(confirmTrain?.cost ?? 0)}개</strong>를 다시 사용할 수 있어요.</p><p className="tn-dialog-note">취소한 기차는 기록에 남아요. 같은 선물을 원하면 새 기차를 보낼 수 있어요.</p>{error && <p className="tn-error" role="alert">{error}</p>}<div className="tn-dialog-actions"><button type="button" className="tn-button tn-outline" disabled={busy} onClick={closeSheet}>계속 기다릴게요</button><button type="button" className="tn-button tn-primary" disabled={busy || !confirmTrain || !['requested', 'preparing'].includes(confirmTrain.status)} onClick={() => void setTrainStatus(sheet.id, 'cancelled')}>{busy ? '기록하는 중' : '취소하고 도토리 돌려받기'}</button></div></div></TrainDialog>}
  </div>;
}
