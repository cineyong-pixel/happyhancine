'use client';

import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCheck, Clock3, Heart, House, LampCeiling, Lightbulb, LockKeyhole, Mail, MailOpen, RefreshCw, Sparkles, Users, X } from 'lucide-react';
import { readChoice, rememberChoice, restoreViewer } from '@/lib/viewer';
import type { FamilyState } from '@/lib/types';
import { PRESET_POSTCARDS, type PorchLight, type Postcard, type PrivatePorchResponse, type PublicPorchResponse } from '@/lib/porch';

type Props = { preferenceKey: string; familyScope?: string; previewOnly: boolean; state: FamilyState; activeMemberId: string; isDemo: boolean; authorized: boolean; onStartFamily: () => void; notify: (text: string) => void };
type Tab = 'mine' | 'neighbors' | 'mail';
type Sheet = { kind: 'on' } | { kind: 'off'; light: PorchLight } | { kind: 'send'; lightId: string } | { kind: 'read'; card: Postcard } | null;
const SIGN_IN = '/signin-with-chatgpt?return_to=%2F%3Fview%3Dporch';
const OUTSIDE_TEXT = '오늘, 누군가의 응원이 필요한 가족이 있어요.';
const EMPTY_PUBLIC: PublicPorchResponse = { lights: [], sentLightIds: [], remainingToday: 10 };

class PorchError extends Error {
  constructor(message: string, public code = '', public status = 0) { super(message); }
}

async function porchRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
  } catch { throw new PorchError('연결이 잠시 끊겼어요. 다시 연결한 뒤 한 번 더 눌러 주세요.', 'network'); }
  const result = await response.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!response.ok) throw new PorchError(result?.error || '잠시 현관을 열지 못했어요. 조금 뒤 다시 시도해 주세요.', result?.code, response.status);
  if (!result) throw new PorchError('결과를 확인하지 못했어요. 새로고침해 주세요.', 'invalid_response');
  return result;
}

function Dialog({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy: boolean }) {
  const node = useRef<HTMLDivElement>(null), titleId = useId();
  const current = useRef({ onClose, busy });
  useLayoutEffect(() => { current.current = { onClose, busy }; }, [onClose,busy]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => (node.current?.querySelector<HTMLElement>('input:checked:not(:disabled),input:not(:disabled),select:not(:disabled),[data-initial-focus]:not(:disabled)') ?? node.current?.querySelector<HTMLElement>('button:not(:disabled)') ?? node.current)?.focus(), 25);
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !current.current.busy) { event.preventDefault(); current.current.onClose(); }
      if (event.key === 'Tab') {
        const items = Array.from(node.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]') ?? []);
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
        if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', listener);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', listener); document.body.style.overflow = overflow; before?.focus(); };
  }, []);
  return createPortal(<div className="pd-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><div ref={node} className="pd-dialog" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}><div className="pd-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="pd-icon-button" disabled={busy} aria-label="닫기" onClick={onClose}><X size={22}/></button></div>{children}</div></div>, document.body);
}

function displayDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' }).format(date) : '';
}
function timeLeft(light: PorchLight, now: number) {
  const minutes = Math.max(0, Math.min(24 * 60, Math.ceil((new Date(light.expiresAt).getTime() - now) / 60000)));
  if (!minutes) return '24시간이 지나 꺼졌어요';
  if (minutes < 60) return `약 ${minutes}분 뒤 꺼져요`;
  return `약 ${Math.ceil(minutes / 60)}시간 뒤 꺼져요`;
}
function isLightOn(light: PorchLight, now: number) { return light.status === 'on' && !light.closedAt && new Date(light.expiresAt).getTime() > now; }
function presetOf(id: string) { return PRESET_POSTCARDS.find(preset => preset.id === id); }
function samplePrivate(targetId: string): PrivatePorchResponse {
  const now = Date.now(), createdAt = new Date(now - 1000 * 60 * 35).toISOString();
  return { lights: [{ id: 'sample-house-light', targetId, createdAt, expiresAt: new Date(now + 1000 * 60 * 60 * 23).toISOString(), closedAt: null, status: 'on' }], cards: ['held-on', 'good-news', 'take-a-breath'].map((messageId, index) => ({ id: `sample-card-${index}`, lightId: 'sample-house-light', targetId, messageId, createdAt: new Date(now - 1000 * 60 * (20 - index * 5)).toISOString(), seenAt: index === 2 ? createdAt : null })), unreadCount: 2, serverTime: new Date(now).toISOString() };
}

export default function FrontDoor({ preferenceKey, familyScope, previewOnly, state, activeMemberId, isDemo, authorized, onStartFamily, notify }: Props) {
  const [tab, setTab] = useState<Tab>('mine');
  const [publicData, setPublicData] = useState<PublicPorchResponse | null>(null);
  const [privateData, setPrivateData] = useState<PrivatePorchResponse | null>(null);
  const [publicLoading, setPublicLoading] = useState(false), [privateLoading, setPrivateLoading] = useState(false);
  const [publicError, setPublicError] = useState(''), [privateError, setPrivateError] = useState('');
  const [authLost, setAuthLost] = useState(false);
  const [sample, setSample] = useState(isDemo);
  const [sampleHouse, setSampleHouse] = useState<PrivatePorchResponse | null>(()=>isDemo?samplePrivate('all'):null);
  const [sampleOutside, setSampleOutside] = useState<PublicPorchResponse>({ lights: [{ id: 'sample-neighbor-one' }, { id: 'sample-neighbor-two' }], sentLightIds: [], remainingToday: 10 });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [targetId, setTargetId] = useState(activeMemberId);
  // Remount only when the viewer or household changes. A background refresh
  // returns new member objects, not a new preference.
  const [selectedTarget, setSelectedTarget] = useState(() =>
    restoreViewer(state.members, readChoice(preferenceKey), activeMemberId));
  const mailFilter = restoreViewer(state.members, selectedTarget, activeMemberId);
  function selectTarget(id: string) {
    setSelectedTarget(id);
    rememberChoice(preferenceKey, id);
  }
  const [selectedMessageId, setSelectedMessageId] = useState<string>(PRESET_POSTCARDS[0].id);
  const [busy, setBusy] = useState(false), [actionError, setActionError] = useState('');
  const [now, setNow] = useState(()=>Date.now()), [serverOffset, setServerOffset] = useState(0);
  const privateSeq = useRef(0), publicSeq = useRef(0), busyRef = useRef(false), mounted = useRef(true);
  const scopeHeaders: Record<string, string> = familyScope ? { 'x-moa-family': familyScope } : {};
  const canUsePrivate = authorized && !isDemo;
  const currentPrivate = sample ? sampleHouse : canUsePrivate && !authLost ? privateData : null;
  const currentPublic = sample ? sampleOutside : publicData;
  const adjustedNow = now + (sample ? 0 : serverOffset);
  const activeLights = (currentPrivate?.lights ?? []).filter(light => isLightOn(light, adjustedNow));
  const previousLights = (currentPrivate?.lights ?? []).filter(light => !isLightOn(light, adjustedNow));
  const cards = (currentPrivate?.cards ?? []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const filteredCards = cards.filter(card => mailFilter === 'all' || card.targetId === 'all' || card.targetId === mailFilter);
  const selectedLight = activeLights.find(light => light.targetId === mailFilter);
  const unread = filteredCards.filter(card => !card.seenAt).length;
  const targetName = (id: string) => id === 'all' ? '우리 가족 모두' : state.members.find(member => member.id === id)?.name ?? '우리 가족';

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; privateSeq.current++; publicSeq.current++; }; }, []);
  const clearPrivate = useCallback(() => {
    privateSeq.current++;
    setAuthLost(true);
    setPrivateData(null); setPrivateLoading(false);
    setSheet(current => current?.kind === 'send' ? current : null);
  }, []);

  const loadPublic = useCallback(async (force = false) => {
    if (busyRef.current && !force) return;
    const sequence = ++publicSeq.current; setPublicLoading(true);
    try {
      const result = await porchRequest<PublicPorchResponse>('/api/porch/public');
      if (!mounted.current || sequence !== publicSeq.current) return;
      if (!Array.isArray(result.lights) || !Array.isArray(result.sentLightIds) || typeof result.remainingToday !== 'number') throw new PorchError('현관 소식을 확인하지 못했어요. 다시 불러와 주세요.');
      setPublicData(result); setPublicError('');
    } catch (error) { if (mounted.current && sequence === publicSeq.current) setPublicError(error instanceof Error ? error.message : '이웃의 응원등을 불러오지 못했어요.'); }
    finally { if (mounted.current && sequence === publicSeq.current) setPublicLoading(false); }
  }, []);
  const loadPrivate = useCallback(async (force = false) => {
    if (!canUsePrivate || (busyRef.current && !force)) return;
    const sequence = ++privateSeq.current; setPrivateLoading(true);
    try {
      const result = await porchRequest<PrivatePorchResponse>('/api/porch/private');
      if (!mounted.current || sequence !== privateSeq.current) return;
      if (!Array.isArray(result.lights) || !Array.isArray(result.cards)) throw new PorchError('우리집 소식을 확인하지 못했어요. 다시 불러와 주세요.');
      setPrivateData(result); setPrivateError(''); setAuthLost(false);
      const serverNow = new Date(result.serverTime).getTime(); if (Number.isFinite(serverNow)) setServerOffset(serverNow - Date.now());
      setNow(Date.now());
    } catch (error) {
      if (!mounted.current || sequence !== privateSeq.current) return;
      if (error instanceof PorchError && [401, 403].includes(error.status)) clearPrivate();
      setPrivateError(error instanceof Error ? error.message : '우리집 현관을 불러오지 못했어요.');
    } finally { if (mounted.current && sequence === privateSeq.current) setPrivateLoading(false); }
  }, [canUsePrivate,clearPrivate]);

  useEffect(() => {
    if (sample) return;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      setNow(Date.now());
      if (tab === 'neighbors') void loadPublic();
      else if (canUsePrivate) void loadPrivate();
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('online', refresh); privateSeq.current++; publicSeq.current++; };
  }, [tab, sample, canUsePrivate, loadPublic, loadPrivate]);

  function chooseTab(next: Tab) { if (busyRef.current) return; setTab(next); setActionError(''); }
  function openLight() {
    if (!sample && (!canUsePrivate || authLost)) { if (authorized && !authLost) onStartFamily(); return; }
    // Never silently substitute a different recipient when this light is on.
    setTargetId(selectedLight ? '' : mailFilter); setActionError(''); setSheet({ kind: 'on' });
  }
  function closeSheet() { if (!busyRef.current) { setSheet(null); setActionError(''); } }
  function startSample() {
    if (busyRef.current) return;
    privateSeq.current++; publicSeq.current++;
    setSampleHouse(samplePrivate('all')); setSampleOutside({ lights: [{ id: 'sample-neighbor-one' }, { id: 'sample-neighbor-two' }], sentLightIds: [], remainingToday: 10 });
    setSample(true); setActionError(''); setSheet(null); setTab('mine');
  }
  function stopSample() { if (busyRef.current) return; setSample(false); setSheet(null); setActionError(''); }
  async function changeLight(action: 'on' | 'off', light?: PorchLight) {
    if (busyRef.current) return;
    if (action === 'on' && targetId !== 'all' && !state.members.some(m=>m.id===targetId)) {
      setActionError('응원받을 가족을 골라 주세요.'); return;
    }
    if (action === 'on' && activeLights.some(item => item.targetId === targetId)) { setActionError('이미 응원등이 켜져 있는 가족이에요. 다른 가족을 골라 주세요.'); return; }
    if (sample) {
      const stamp = new Date().toISOString();
      setSampleHouse(previous => {
        const base = previous ?? samplePrivate('all');
        if (action === 'off') return { ...base, lights: base.lights.map(item => item.id === light?.id ? { ...item, status: 'off', closedAt: stamp } : item) };
        const item: PorchLight = { id: `sample-light-${Date.now()}`, targetId, createdAt: stamp, expiresAt: new Date(Date.now() + 86400000).toISOString(), closedAt: null, status: 'on' };
        return { ...base, lights: [...base.lights.filter(existing => !(existing.targetId === targetId && isLightOn(existing, Date.now()))), item] };
      });
      if (action === 'on') selectTarget(targetId);
      setSheet(null); notify('화면 예시에서만 바꿨어요. 실제 응원등은 바뀌지 않았어요.'); return;
    }
    busyRef.current = true; setBusy(true); setActionError(''); privateSeq.current++;
    try {
      const result = await porchRequest<{ ok: true; light?: PorchLight }>('/api/porch/light', { method: 'POST', headers: scopeHeaders, body: JSON.stringify(action === 'on' ? { action, targetId } : { action, lightId: light?.id }) });
      if (!mounted.current) return;
      if (action === 'on') selectTarget(targetId);
      const changed = result.light;
      setPrivateData(previous => {
        if (!previous) return previous;
        if (action === 'on' && changed) return {
          ...previous, lights: [changed, ...previous.lights.filter(l => l.id !== changed.id)]
        };
        if (action === 'off') return { ...previous, lights: previous.lights.map(l =>
          l.id === light?.id ? { ...l, status: 'off', closedAt: new Date().toISOString() } : l) };
        return previous;
      });
      void loadPrivate(true);
      setSheet(null); notify(action === 'on' ? '응원등을 켰어요. 24시간 동안 따뜻한 엽서를 받을 수 있어요.' : '응원등을 껐어요. 도착한 엽서는 우리집에 남아 있어요.');
    } catch (error) { if (mounted.current) setActionError(error instanceof Error ? error.message : '응원등을 바꾸지 못했어요.'); if (error instanceof PorchError && [401, 403].includes(error.status) && mounted.current) clearPrivate(); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  async function sendCard(lightId: string) {
    if (busyRef.current) return;
    if (sample) {
      setSampleOutside(previous => ({ ...previous, sentLightIds: [...new Set([...previous.sentLightIds, lightId])], remainingToday: Math.max(0, previous.remainingToday - 1) }));
      setSheet(null); notify('예시로 엽서를 놓아봤어요. 실제 이웃에게 보내지 않았어요.'); return;
    }
    busyRef.current = true; setBusy(true); setActionError(''); publicSeq.current++;
    try {
      const result = await porchRequest<{ ok: true; remainingToday: number }>('/api/porch/send', { method: 'POST', headers: { ...scopeHeaders, 'X-Moajip-Intent': 'postcard' }, body: JSON.stringify({ lightId, messageId: selectedMessageId }) });
      if (!mounted.current) return;
      setPublicData(previous => ({ ...(previous ?? EMPTY_PUBLIC), sentLightIds: [...new Set([...(previous?.sentLightIds ?? []), lightId])], remainingToday: result.remainingToday }));
      setSheet(null); notify('현관에 응원 엽서를 놓았어요. 따뜻한 마음을 나눠 주셔서 고마워요.');
      void loadPublic(true);
    } catch (error) {
      if (!mounted.current) return;
      setActionError(error instanceof Error ? error.message : '엽서를 놓지 못했어요.');
      if (error instanceof PorchError && [409, 410, 429].includes(error.status)) await loadPublic(true);
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  async function markRead(card: Postcard) {
    if (card.seenAt || busyRef.current) return;
    if (sample) { setSampleHouse(previous => previous ? { ...previous, cards: previous.cards.map(item => item.id === card.id ? { ...item, seenAt: new Date().toISOString() } : item), unreadCount: Math.max(0, previous.unreadCount - 1) } : previous); return; }
    busyRef.current = true; setBusy(true); setActionError(''); privateSeq.current++;
    try {
      await porchRequest<{ ok: true }>('/api/porch/private', { method: 'PATCH', headers: scopeHeaders, body: JSON.stringify({ ids: [card.id] }) });
      if (!mounted.current) return;
      setPrivateData(previous => previous ? { ...previous, cards: previous.cards.map(item => item.id === card.id ? { ...item, seenAt: new Date().toISOString() } : item), unreadCount: Math.max(0, previous.unreadCount - 1) } : previous);
    } catch (error) { if (mounted.current) setActionError(error instanceof Error ? error.message : '읽음 표시를 저장하지 못했어요.'); if (error instanceof PorchError && [401, 403].includes(error.status) && mounted.current) clearPrivate(); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  function readCard(card: Postcard) { setActionError(''); setSheet({ kind: 'read', card }); void markRead(card); }

  const recipient = <label className="mj-porch-recipient">받는 가족
    <select value={mailFilter} disabled={busy} onChange={event => selectTarget(event.target.value)}>
      <option value="all">가족 전체</option>
      {state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
    </select>
  </label>;
  const hasPrivateAccess = sample || (canUsePrivate && !authLost);
  const greetingAction = (label = '응원등 켜기') => sample || hasPrivateAccess ? <button type="button" className="pd-button pd-primary" onClick={openLight} disabled={busy}><Lightbulb size={20}/>{label}</button> : authorized && !authLost ? <button type="button" className="pd-button pd-primary" onClick={onStartFamily}><House size={20}/>우리 가족 시작하기</button> : <a className="pd-button pd-primary" href={familyScope ? '/' : SIGN_IN} target="_top"><Lightbulb size={20}/>로그인하고 응원등 켜기</a>;
  const gate = <div className="pd-private-gate"><span className="pd-gate-icon"><LockKeyhole size={27}/></span><div><h3>{authorized && !authLost ? '우리 가족의 현관을 만들어 주세요.' : '우리집 엽서는 로그인 후 볼 수 있어요.'}</h3><p>{authorized && !authLost ? '예시 가족을 실제 우리 가족으로 시작하면 응원등과 엽서가 저장돼요.' : '받는 가족과 도착한 엽서는 집 안에 보관해요.'}</p></div>{greetingAction()}</div>;

  return <section className="pd-page">
    {sample && <div className="mj-sample"><span>체험 중 · 실제 이웃에게 전송되지 않아요</span>{!previewOnly&&<button onClick={stopSample}>실제 현관</button>}</div>}
    {tab!=='mine'&&<button className="mj-porch-back" onClick={()=>chooseTab('mine')}>‹ 우리집 응원등으로</button>}
    {tab==='mine' && <section>
      <div className="mj-entrance">
        <img src="/art/porch.webp" alt=""/>
        <div><h2>{selectedLight?<>응원등이<br/>켜졌어요</>:<>따뜻한 빛을<br/>켜 볼까요?</>}</h2>
        <p>{selectedLight?timeLeft(selectedLight,adjustedNow):'24시간 동안 켜져요'}</p></div>
      </div>
      {!sample && privateError && <ErrorNotice message={privateError} loading={privateLoading} onRetry={() => void loadPrivate()}/>}
      {!hasPrivateAccess ? gate : !sample && privateLoading && !privateData ? <LoadingNotice text="우리집 응원등을 확인하고 있어요."/> : currentPrivate && <>
       {recipient}
       <button type="button" className="mj-lamp" role="switch" aria-checked={!!selectedLight} disabled={busy} onClick={()=>selectedLight?setSheet({kind:'off',light:selectedLight}):openLight()}>
        <Lightbulb/><b>{targetName(mailFilter)} 응원등</b><i/>
       </button>
       <details className="mj-light-manage"><summary>가족별 응원등 관리 · {activeLights.length}개 켜짐</summary>
        {activeLights.map(light=><div className="mj-linked" key={light.id}><b>{targetName(light.targetId)}</b><span>{timeLeft(light,adjustedNow)}</span><button disabled={busy} onClick={()=>setSheet({kind:'off',light})}>끄기</button></div>)}
        {activeLights.length<state.members.length+1&&greetingAction('가족 선택해서 켜기')}
        {previousLights.slice(0,8).map(light=><p key={light.id}>{targetName(light.targetId)} · {displayDate(light.createdAt)} · {light.status==='off'?'직접 끄기':'시간 종료'}</p>)}
       </details>
       <button className="mj-post-title" onClick={()=>chooseTab('mail')}><b>도착한 엽서</b> {filteredCards.length}<span>모두 보기 ›</span></button>
       {filteredCards.length===0&&<p className="mj-note">이웃의 따뜻한 엽서를 기다리고 있어요.</p>}
       {filteredCards.slice(0,2).map((card,i)=><button type="button" key={card.id} className="mj-card" onClick={()=>readCard(card)}>
        <img src={'/art/letter'+(i+1)+'.webp'} alt=""/><span><b>{presetOf(card.messageId)?.text||'엽서가 왔어요'}</b><small>이웃이 보낸 응원{!card.seenAt?' · 새 엽서':''}</small></span><span aria-hidden="true">›</span>
       </button>)}
      </>}
      <button className="mj-do" onClick={()=>chooseTab('neighbors')}><Heart/>이웃에게 응원 보내기</button>
      <details className="mj-light-manage"><summary>이웃에게 보이는 정보</summary>이웃은 “{OUTSIDE_TEXT}”라는 문장과 응원등만 볼 수 있어요. 이름과 사진, 일정은 공개하지 않아요.</details>
    </section>}
    {tab === 'neighbors' && <div id="porch-panel-neighbors" aria-label="이웃에게 응원">
      <div className="pd-neighbor-heading"><div><span className="pd-boundary-label"><Heart size={17}/>현관 밖 · 이름 없는 응원</span><h2>누군가의 오늘에,<br/>따뜻한 한 장을 놓아요.</h2><p>여섯 가지 응원 중 마음에 드는 한마디를 골라 주세요.<br/>보내는 사람도 ‘현관을 지나던 이웃’으로 전해져요.</p></div><img src="/porch/envelope.svg" alt=""/></div>
      {!sample && publicError && <ErrorNotice message={publicError} loading={publicLoading} onRetry={() => void loadPublic()}/>}
      {!sample && publicLoading && !publicData ? <LoadingNotice text="이웃의 응원등을 살펴보고 있어요."/> : currentPublic && <>
        {currentPublic.lights.length === 0 ? <div className="pd-neighbor-empty"><span className="pd-empty-lamp"><LampCeiling size={40} strokeWidth={1.4}/></span><h3>지금은 켜진 응원등이 없어요.</h3><p>마음이 필요한 이웃이 등을 켜면<br/>이곳에서 따뜻한 엽서를 놓을 수 있어요.</p><button type="button" className="pd-button pd-quiet" disabled={publicLoading} onClick={() => sample ? undefined : void loadPublic()}><RefreshCw size={18}/>응원등 다시 살펴보기</button></div> : <div className="pd-neighbor-grid">{currentPublic.lights.map(light => { const sent = currentPublic.sentLightIds.includes(light.id); return <article className={`pd-neighbor-card ${sent ? 'pd-already-sent' : ''}`} key={light.id}><div className="pd-neighbor-top"><span className="pd-bulb-icon"><Lightbulb size={27} strokeWidth={1.6}/></span><span className="pd-lit-badge"><i/>{sent ? '마음을 놓았어요' : '응원등이 켜져 있어요'}</span></div><h3>{OUTSIDE_TEXT}</h3><p>따뜻한 말 한 장이면 충분해요.</p><button type="button" className={`pd-button ${sent ? 'pd-soft' : 'pd-forest'}`} disabled={busy || sent || currentPublic.remainingToday <= 0} onClick={() => { setSelectedMessageId(PRESET_POSTCARDS[0].id); setActionError(''); setSheet({ kind: 'send', lightId: light.id }); }}>{sent ? <><CheckCheck size={19}/>엽서를 놓았어요</> : <><Mail size={19}/>{currentPublic.remainingToday > 0 ? '응원 엽서 놓기' : '오늘의 응원을 모두 전했어요'}</>}</button></article>; })}</div>}
        <div className="pd-neighbor-note"><Heart size={18}/><p>한 응원등에 한 장, 하루에 최대 10장까지 놓을 수 있어요.<br/>{currentPublic.remainingToday > 0 ? `오늘은 ${currentPublic.remainingToday}장의 마음을 더 나눌 수 있어요.` : '오늘 나눈 마음이 가득해요. 내일 다시 만나요.'}</p></div>
      </>}
      <div className="pd-simple-rule"><Mail size={19}/><p>정해진 응원 문구만 전해요. 댓글·답장·개인 대화는 열리지 않아요.</p></div>
    </div>}

    {tab === 'mail' && <div id="porch-panel-mail" aria-label="도착한 엽서">
      <div className="pd-mail-heading"><div><span className="pd-boundary-label"><LockKeyhole size={17}/>집 안 · 우리 가족에게 온 마음</span><h2>오늘의 응원이<br/>여기에 모였어요.</h2><p>부담 없이 펼쳐보고, 필요한 날 다시 꺼내 보세요.</p></div><img src="/porch/envelope.svg" alt=""/></div>
      {!sample && privateError && <ErrorNotice message={privateError} loading={privateLoading} onRetry={() => void loadPrivate()}/>}
      {!hasPrivateAccess ? gate : !sample && privateLoading && !privateData ? <LoadingNotice text="우리 가족에게 온 엽서를 꺼내고 있어요."/> : currentPrivate && <>
        <div className="pd-mail-toolbar">{recipient}<span>{unread > 0 ? `아직 펼치지 않은 엽서 ${unread}장` : filteredCards.length > 0 ? '도착한 마음을 모두 펼쳐봤어요' : '응원이 도착하면 이곳에 모여요'}</span></div>
        {filteredCards.length === 0 ? <div className="pd-mail-empty"><img src="/porch/envelope.svg" alt=""/><h3>{cards.length ? '이 가족에게 온 엽서는 아직 없어요.' : '우리집 첫 엽서를 기다리고 있어요.'}</h3><p>{activeLights.length ? '켜둔 응원등 아래에 마음이 놓이면 여기에 담아둘게요.' : '응원이 필요한 날, 우리집 응원등을 켜 보세요.'}</p>{!activeLights.length && greetingAction()}</div> : <div className="pd-postcard-grid">{filteredCards.map(card => <PostcardTile key={card.id} card={card} target={targetName(card.targetId)} onClick={() => readCard(card)}/>)}</div>}
        <p className="pd-account-note"><Users size={18}/>우리집에 연결된 가족은 모든 엽서를 함께 볼 수 있어요.</p>
      </>}
    </div>}

    {!sample && <div className="pd-preview-invitation"><span>응원등과 엽서가 어떤 모습인지 궁금한가요?</span><button type="button" onClick={startSample} disabled={busy}>화면 예시 보기</button></div>}

    {sheet?.kind === 'on' && hasPrivateAccess && <Dialog title="누구에게 응원을 모아둘까요?" onClose={closeSheet} busy={busy}><div className="pd-dialog-body"><p className="pd-dialog-intro">여기서 고른 가족은 우리집 화면에서만 보여요.</p><div className="pd-target-options"><label className={targetId === 'all' ? 'selected' : ''}><input type="radio" name="porch-target" value="all" checked={targetId === 'all'} disabled={activeLights.some(light => light.targetId === 'all')} onChange={() => setTargetId('all')}/><span className="pd-family-avatar"><Users size={25}/></span><span>우리 가족 모두{activeLights.some(light => light.targetId === 'all') && <small>응원등이 켜져 있어요</small>}</span><Check size={20}/></label>{state.members.map(member => <label key={member.id} className={targetId === member.id ? 'selected' : ''}><input type="radio" name="porch-target" value={member.id} checked={targetId === member.id} disabled={activeLights.some(light => light.targetId === member.id)} onChange={() => setTargetId(member.id)}/><img src={`/avatars/${member.avatar}.svg`} alt=""/><span>{member.name}{activeLights.some(light => light.targetId === member.id) && <small>응원등이 켜져 있어요</small>}</span><Check size={20}/></label>)}</div><div className="pd-dialog-note"><Clock3 size={18}/><p>응원등은 24시간 뒤 자동으로 꺼져요.<br/>그 전에 직접 끌 수도 있어요.</p></div><p className="pd-dialog-account-note">현재 계정으로 들어온 가족은 누구에게 켠 등인지 볼 수 있어요.</p>{actionError && <p className="pd-error" role="alert">{actionError}</p>}<button type="button" className="pd-button pd-primary pd-full" disabled={busy || !targetId || activeLights.some(light => light.targetId === targetId)} onClick={() => void changeLight('on')}><Lightbulb size={20}/>{busy ? '응원등을 켜고 있어요' : sample ? '예시 응원등 켜기' : '응원등 켜기'}</button></div></Dialog>}
    {sheet?.kind === 'off' && hasPrivateAccess && <Dialog title={targetName(sheet.light.targetId)+' 응원등을 끌까요?'} onClose={closeSheet} busy={busy}><div className="pd-dialog-body"><p className="pd-dialog-intro">등을 끄면 새로운 엽서는 받지 않아요.<br/>이미 도착한 마음은 엽서함에 그대로 남아요.</p>{actionError && <p className="pd-error" role="alert">{actionError}</p>}<div className="pd-dialog-actions"><button type="button" className="pd-button pd-quiet" onClick={closeSheet} disabled={busy}>계속 켜둘게요</button><button type="button" className="pd-button pd-forest" disabled={busy} onClick={() => void changeLight('off', sheet.light)}>{busy ? '끄고 있어요' : '응원등 끄기'}</button></div></div></Dialog>}
    {sheet?.kind === 'send' && <Dialog title="따뜻한 말 한 장을 골라 주세요." onClose={closeSheet} busy={busy}><div className="pd-dialog-body"><p className="pd-dialog-intro">이웃의 현관에 조용히 놓고 갈 응원이에요.</p><fieldset className="pd-postcard-choices"><legend className="pd-sr-only">보낼 응원 엽서</legend>{PRESET_POSTCARDS.map(preset => <label key={preset.id} className={`pd-choice pd-tone-${preset.tone} ${selectedMessageId === preset.id ? 'selected' : ''}`}><input type="radio" name="postcard" value={preset.id} checked={selectedMessageId === preset.id} onChange={() => setSelectedMessageId(preset.id)}/><span className="pd-choice-emoji" aria-hidden="true">{preset.emoji}</span><span>{preset.text}</span><Check size={18}/></label>)}</fieldset><p className="pd-dialog-account-note">이름이나 가족 정보는 전하지 않아요. 정해진 문구 한 장만 도착해요.</p>{actionError && <p className="pd-error" role="alert">{actionError}</p>}<button type="button" className="pd-button pd-forest pd-full" disabled={busy || !!currentPublic?.sentLightIds.includes(sheet.lightId) || (currentPublic?.remainingToday ?? 0) <= 0 || !currentPublic?.lights.some(light => light.id === sheet.lightId)} onClick={() => void sendCard(sheet.lightId)}><Mail size={20}/>{busy ? '엽서를 놓고 있어요' : currentPublic?.sentLightIds.includes(sheet.lightId) ? '이미 마음을 놓았어요' : !currentPublic?.lights.some(light => light.id === sheet.lightId) ? '응원등이 꺼졌어요' : sample ? '예시 엽서 놓아보기' : '응원 엽서 놓기'}</button></div></Dialog>}
    {sheet?.kind === 'read' && hasPrivateAccess && <Dialog title="우리집에 도착한 한 장" onClose={closeSheet} busy={busy}><div className="pd-dialog-body"><div className={`pd-open-postcard pd-tone-${presetOf(sheet.card.messageId)?.tone ?? 'peach'}`}><span className="pd-postcard-stamp"><Heart size={23} strokeWidth={1.4}/></span><span className="pd-open-emoji" aria-hidden="true">{presetOf(sheet.card.messageId)?.emoji ?? '💛'}</span><p>{presetOf(sheet.card.messageId)?.text ?? '엽서 내용을 불러오지 못했어요.'}</p><span className="pd-postcard-rule"/><span className="pd-postcard-sender">현관을 지나던 이웃으로부터</span></div><div className="pd-open-meta"><span>{targetName(sheet.card.targetId)}에게</span><span>{displayDate(sheet.card.createdAt)}</span></div>{actionError && <><p className="pd-error" role="alert">{actionError}</p><button type="button" className="pd-button pd-quiet pd-full" disabled={busy} onClick={() => void markRead(sheet.card)}>읽음 표시 다시 시도</button></>}<button type="button" className="pd-button pd-forest pd-full" data-initial-focus disabled={busy} onClick={closeSheet}>{busy ? '읽음 표시를 저장하고 있어요' : '마음에 담아둘게요'}</button><p className="pd-dialog-account-note pd-centered">답장 없이도 괜찮아요. 따뜻한 한마디만 받아 주세요.</p></div></Dialog>}
  </section>;
}

function ErrorNotice({ message, loading, onRetry }: { message: string; loading: boolean; onRetry: () => void }) {
  return <div className="pd-error-notice" role="alert"><p>{message}</p><button type="button" className="pd-button pd-quiet" disabled={loading} onClick={onRetry}><RefreshCw size={18}/>{loading ? '불러오는 중' : '다시 불러오기'}</button></div>;
}
function LoadingNotice({ text }: { text: string }) { return <div className="pd-loading" role="status"><RefreshCw size={22}/><p>{text}</p></div>; }
function PostcardTile({ card, target, onClick, compact = false }: { card: Postcard; target: string; onClick: () => void; compact?: boolean }) {
  const preset = presetOf(card.messageId);
  return <button type="button" className={`pd-postcard pd-tone-${preset?.tone ?? 'peach'} ${compact ? 'pd-postcard-compact' : ''}`} onClick={onClick} aria-label={`${target}에게 온 엽서: ${preset?.text ?? '엽서 펼쳐보기'}${card.seenAt ? '' : ', 새 엽서'}`}><span className="pd-postcard-clip" aria-hidden="true"/><span className="pd-postcard-top"><span>{card.seenAt ? <><MailOpen size={16}/>펼쳐본 마음</> : <><span className="pd-new-dot"/>새로 온 마음</>}</span><span className="pd-postcard-stamp"><Heart size={21} strokeWidth={1.3}/></span></span><span className="pd-postcard-emoji" aria-hidden="true">{preset?.emoji ?? '💛'}</span><strong>{preset?.text ?? '엽서를 펼쳐 주세요.'}</strong><span className="pd-postcard-rule"/><span className="pd-postcard-sender">현관을 지나던 이웃으로부터</span>{!compact && <span className="pd-postcard-bottom"><span>{target}에게</span><span>{displayDate(card.createdAt)}</span></span>}</button>;
}
