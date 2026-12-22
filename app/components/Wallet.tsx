"use client";

import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, ChevronRight, Coins, Gift, Heart, Pencil, PiggyBank, Plus, Sparkles, Trash2, TrendingUp, Wallet as WalletIcon, X } from 'lucide-react';
import type { FamilyState, Investment, Reward, Transaction } from '../../lib/types';
import { koreaDate, moneyFor, pointsFor, uid } from '../../lib/data';

export type SecondaryProps = { state: FamilyState; activeMemberId: string; onChange: (next: FamilyState) => Promise<boolean>; notify: (text: string) => void; isDemo: boolean };

export function PanelModal({ title, children, onClose, busy = false }: { title: string; children: React.ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const busyRef = useRef(busy); busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => (ref.current?.querySelector<HTMLElement>('input, select, textarea')||ref.current?.querySelector<HTMLElement>('button'))?.focus(), 30);
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) { event.preventDefault(); closeRef.current(); }
      if (event.key === 'Tab') {
        const fields = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]') ?? []);
        if (!fields.length) return;
        if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === fields.at(-1)) { event.preventDefault(); fields[0]?.focus(); }
      }
    };
    document.addEventListener('keydown', handle);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', handle); document.body.style.overflow = before; previous?.focus(); };
  }, []);
  return <div className="sx-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}><div className="sx-modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}><div className="sx-modal-head"><h2>{title}</h2><button type="button" className="sx-icon-button" aria-label="닫기" disabled={busy} onClick={onClose}><X size={20}/></button></div>{children}</div></div>;
}

const won = (value: number) => new Intl.NumberFormat('ko-KR').format(value);
const labels = { income: '받았어요', expense: '썼어요', saving: '저금했어요', withdraw: '저금에서 꺼냈어요' };
const transactionIcons = { income: ArrowDownLeft, expense: ArrowUpRight, saving: PiggyBank, withdraw: WalletIcon };

export default function Wallet({ state, activeMemberId, onChange, notify }: SecondaryProps) {
  const [tab, setTab] = useState<'money' | 'rewards' | 'investments'>('money');
  const [memberId, setMemberId] = useState(activeMemberId === 'all' ? state.members.find(m => m.role === 'child')?.id ?? state.members[0]?.id ?? '' : activeMemberId);
  const [modal, setModal] = useState<'transaction' | 'reward' | 'investment' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  useEffect(() => { if (activeMemberId !== 'all') setMemberId(activeMemberId); }, [activeMemberId]);
  useEffect(() => { if (!state.members.some(m => m.id === memberId)) setMemberId(state.members[0]?.id ?? ''); }, [state.members, memberId]);
  const member = state.members.find(m => m.id === memberId);
  const money = moneyFor(state, memberId);
  const points = pointsFor(state, memberId);
  const transactions = state.transactions.filter(t => t.memberId === memberId).slice().sort((a, b) => b.date.localeCompare(a.date));
  const totalInvested = state.investments.reduce((n, r) => n + r.invested, 0);
  const totalCurrent = state.investments.reduce((n, r) => n + r.current, 0);
  const currentTransaction = state.transactions.find(t => t.id === editId);
  const currentReward = state.rewards.find(t => t.id === editId);
  const currentInvestment = state.investments.find(t => t.id === editId);

  async function commit(next: FamilyState, success: string) {
    if (busy) return false;
    setBusy(true); setError('');
    try { const ok = await onChange(next); if (ok) { notify(success); setModal(null); setConfirmDelete(null); } return ok; }
    catch { setError('저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); return false; }
    finally { setBusy(false); }
  }
  function open(kind: typeof modal, id: string | null = null) { setEditId(id); setError(''); setConfirmDelete(null); setModal(kind); }
  function validateBalances(next: FamilyState) { return next.members.every(m => { const b = moneyFor(next, m.id); return b.balance >= 0 && b.saved >= 0; }); }

  async function saveTransaction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const amount = Number(form.get('amount'));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000) { setError('금액은 1원부터 10억 원까지 입력해 주세요.'); return; }
    const record: Transaction = { id: editId ?? uid(), memberId: String(form.get('memberId')), type: String(form.get('type')) as Transaction['type'], amount, note: String(form.get('note')).trim(), date: String(form.get('date')) };
    const next = { ...state, transactions: editId ? state.transactions.map(t => t.id === editId ? record : t) : [...state.transactions, record] };
    if (!validateBalances(next)) { setError('지갑이나 저금통의 잔액이 부족해요. 받은 용돈을 먼저 기록해 주세요.'); return; }
    await commit(next, '용돈 기록을 저장했어요.');
  }
  async function saveReward(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const cost = Number(form.get('cost'));
    if (!Number.isInteger(cost) || cost < 1 || cost > 100000) { setError('필요한 도토리는 1개부터 100,000개까지 입력할 수 있어요.'); return; }
    const record: Reward = { id: editId ?? uid(), title: String(form.get('title')).trim(), cost, emoji: String(form.get('emoji')) };
    if (!record.title) return;
    await commit({ ...state, rewards: editId ? state.rewards.map(r => r.id === editId ? record : r) : [...state.rewards, record] }, '우리집 보상을 저장했어요.');
  }
  async function redeem(reward: Reward) {
    if (!memberId) return;
    if (points < reward.cost) { notify(`도토리 ${won(reward.cost - points)}개를 더 모으면 신청할 수 있어요.`); return; }
    await commit({ ...state, redemptions: [...state.redemptions, { id: uid(), rewardId: reward.id, title: reward.title, cost: reward.cost, memberId, date: koreaDate(), status: 'requested' }] }, `${member?.name}의 보상 신청을 남겼어요!`);
  }
  async function saveInvestment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const invested = Number(form.get('invested')), current = Number(form.get('current'));
    if (![invested, current].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000)) { setError('금액은 0원부터 10억 원까지 입력해 주세요.'); return; }
    const record: Investment = { id: editId ?? uid(), title: String(form.get('title')).trim(), invested, current, date: String(form.get('date')), note: String(form.get('note')).trim() };
    if (!record.title) return;
    await commit({ ...state, investments: editId ? state.investments.map(i => i.id === editId ? record : i) : [...state.investments, record] }, '함께 모으는 기록을 저장했어요.');
  }

  return <section className="sx-page">
    <div className="sx-page-heading"><div><span className="sx-eyebrow">조금씩 모으는 기쁨</span><h1>우리 가족 지갑<span className="sx-heading-dot">.</span></h1><p>돈도, 성취도 차곡차곡. 함께 잘 쓰고 잘 모아요.</p></div><span className="sx-page-emblem"><PiggyBank size={35} strokeWidth={1.6}/></span></div>
    <div className="sx-tabs" role="tablist" aria-label="지갑 메뉴">{([['money','용돈'], ['rewards','보상상점'], ['investments','함께 모으기']] as const).map(([key,label]) => <button type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} key={key} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab !== 'investments' && <div className="sx-member-switch" aria-label="가족의 지갑 선택">{state.members.map(m => <button type="button" className={memberId === m.id ? 'active' : ''} key={m.id} onClick={() => setMemberId(m.id)}><img src={`/avatars/${m.avatar}.svg`} alt=""/><span>{m.name}</span></button>)}</div>}
    {tab === 'money' && <>
      <div className="sx-money-overview"><div className="sx-balance-card"><div className="sx-card-top"><span>{member?.name}의 지갑</span><WalletIcon size={24}/></div><strong>{won(money.balance)}<small>원</small></strong><p>지금 쓸 수 있는 용돈이에요.</p><button type="button" className="sx-button sx-white" onClick={() => open('transaction')}><Plus size={17}/>용돈 기록하기</button></div><div className="sx-savings-card"><span className="sx-stamp"><PiggyBank size={29}/></span><p>차곡차곡 저금통</p><strong>{won(money.saved)}<small>원</small></strong><span className="sx-muted">작은 저금이 큰 꿈이 돼요.</span></div></div>
      <div className="sx-card"><div className="sx-section-heading"><h2>용돈 이야기 <span>{transactions.length}</span></h2><span className="sx-muted">우리 가족이 직접 기록하는 지갑</span></div>{transactions.length === 0 ? <div className="sx-empty"><Coins size={34}/><h3>첫 용돈 이야기를 남겨볼까요?</h3><p>받은 돈, 쓴 돈, 저금한 돈을 쉽게 기록해요.</p><button className="sx-button" onClick={() => open('transaction')}><Plus size={16}/>첫 기록 남기기</button></div> : <div className="sx-transactions">{transactions.map(t => { const Icon = transactionIcons[t.type]; return <div className="sx-transaction" key={t.id}><span className={`sx-transaction-icon ${t.type}`}><Icon size={20}/></span><div className="sx-transaction-copy"><strong>{t.note || labels[t.type]}</strong><span>{t.date.slice(5).replace('-', '.')} · {labels[t.type]}</span></div><strong className={t.type === 'income' || t.type === 'withdraw' ? 'sx-money-plus' : 'sx-money-minus'}>{t.type === 'income' || t.type === 'withdraw' ? '+' : '−'}{won(t.amount)}<small>원</small></strong><button type="button" className="sx-icon-button" aria-label={`${t.note || labels[t.type]} 수정`} onClick={() => open('transaction', t.id)}><Pencil size={16}/></button></div>; })}</div>}</div>
    </>}
    {tab === 'rewards' && <>
      <div className="sx-points-banner"><div><span>약속을 지키며 모은 도토리</span><h2>{member?.name}에게 <strong>{won(points)}개</strong>가 있어요</h2><p>함께 정한 보상으로 작은 성취를 축하해 주세요.</p></div><div className="sx-big-star">🌰<span>✧</span></div></div>
      <div className="sx-section-heading"><h2>우리집 보상상점</h2><button type="button" className="sx-button sx-secondary" onClick={() => open('reward')}><Plus size={16}/>보상 추가</button></div>
      {state.rewards.length === 0 ? <div className="sx-card sx-empty"><Gift size={35}/><h3>함께 기대할 선물을 정해요.</h3><p>주말 메뉴 고르기, 영화의 밤도 좋은 보상이 돼요.</p></div> : <div className="sx-rewards-grid">{state.rewards.map(r => <article className="sx-reward" key={r.id}><div className="sx-reward-top"><span className="sx-reward-emoji">{r.emoji}</span><button type="button" className="sx-icon-button" aria-label={`${r.title} 수정`} onClick={() => open('reward', r.id)}><Pencil size={16}/></button></div><h3>{r.title}</h3><span className="sx-cost"><Sparkles size={15}/>도토리 {won(r.cost)}개</span><button type="button" className={`sx-button ${points >= r.cost ? '' : 'sx-secondary'}`} disabled={busy || points < r.cost} onClick={() => redeem(r)}>{points >= r.cost ? '보상 신청하기' : `도토리 ${won(r.cost - points)}개 더 모아요`}<ChevronRight size={16}/></button></article>)}</div>}
      <div className="sx-card"><div className="sx-section-heading"><h2>기다리는 선물</h2><Gift size={20}/></div>{state.redemptions.filter(r => r.memberId === memberId).length === 0 ? <p className="sx-muted sx-padding-note">보상을 신청하면 여기에 모여요.</p> : state.redemptions.filter(r => r.memberId === memberId).slice().reverse().map(r => <div className="sx-redemption" key={r.id}><span className="sx-stamp sx-small"><Gift size={19}/></span><div><strong>{r.title}</strong><p>{r.date.slice(5).replace('-', '.')} · 도토리 {won(r.cost)}개</p></div>{r.status === 'given' ? <span className="sx-badge sx-green"><Check size={13}/>받았어요</span> : <div className="sx-inline-actions"><button type="button" className="sx-button sx-secondary sx-compact" disabled={busy} onClick={() => commit({ ...state, redemptions: state.redemptions.map(x => x.id === r.id ? { ...x, status: 'given' } : x) }, '선물 받은 기쁨을 기록했어요!')}>건네줬어요</button><button type="button" className="sx-text-button" disabled={busy} onClick={() => commit({ ...state, redemptions: state.redemptions.filter(x => x.id !== r.id) }, '신청을 취소하고 도토리를 돌려뒀어요.')}>취소</button></div>}</div>)}</div>
    </>}
    {tab === 'investments' && <>
      <div className="sx-investment-overview"><div><span className="sx-eyebrow">우리 가족의 미래를 위해</span><h2>함께 모은 자산</h2><strong>{won(totalCurrent)}<small>원</small></strong><p>직접 입력하는 기록 · 실제 거래는 하지 않아요</p></div><span className="sx-investment-plant">🌱</span><div className="sx-investment-stats"><span>모은 원금<strong>{won(totalInvested)}원</strong></span><span>기록한 변화<strong className={totalCurrent >= totalInvested ? 'sx-money-plus' : 'sx-money-minus'}>{totalCurrent >= totalInvested ? '+' : '−'}{won(Math.abs(totalCurrent-totalInvested))}원{totalInvested > 0 && <small> ({((totalCurrent-totalInvested)/totalInvested*100).toFixed(1)}%)</small>}</strong></span></div></div>
      <div className="sx-section-heading"><h2>저축 · 투자 기록</h2><button type="button" className="sx-button" onClick={() => open('investment')}><Plus size={16}/>기록 추가</button></div>
      {state.investments.length === 0 ? <div className="sx-card sx-empty"><TrendingUp size={35}/><h3>우리 가족의 미래를 모아보세요.</h3><p>적금, 투자, 여행 자금의 원금과 현재 가치를 기록해요.</p></div> : <div className="sx-investments">{state.investments.map(i => <div className="sx-card sx-investment-row" key={i.id}><span className="sx-stamp"><TrendingUp size={24}/></span><div><h3>{i.title}</h3><p>{i.note || '함께 차곡차곡 모으는 중'} · {i.date.slice(5).replace('-', '.')} 기록</p><span>원금 {won(i.invested)}원</span></div><div className="sx-investment-number"><strong>{won(i.current)}원</strong><span className={i.current >= i.invested ? 'sx-money-plus' : 'sx-money-minus'}>{i.current >= i.invested ? '+' : '−'}{won(Math.abs(i.current-i.invested))}원</span></div><button type="button" className="sx-icon-button" aria-label={`${i.title} 수정`} onClick={() => open('investment', i.id)}><Pencil size={17}/></button></div>)}</div>}
    </>}
    {modal === 'transaction' && <PanelModal title={editId ? '용돈 기록 수정' : '용돈 기록하기'} onClose={() => setModal(null)} busy={busy}><form onSubmit={saveTransaction} className="sx-form"><div className="sx-form-pair"><label>누구의 지갑인가요?<select name="memberId" defaultValue={currentTransaction?.memberId ?? memberId} required>{state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label>어떤 기록인가요?<select name="type" defaultValue={currentTransaction?.type ?? 'income'}>{Object.entries(labels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label></div><label>금액 (원)<input name="amount" type="number" inputMode="numeric" min="1" max="1000000000" step="1" required defaultValue={currentTransaction?.amount} placeholder="예: 10000"/></label><label>어떤 용돈이었나요?<input name="note" maxLength={120} defaultValue={currentTransaction?.note} placeholder="예: 이번 주 용돈"/></label><label>날짜<input type="date" name="date" required defaultValue={currentTransaction?.date ?? koreaDate()}/></label>{error && <p className="sx-error" role="alert">{error}</p>}<div className="sx-form-footer">{editId && <button type="button" className="sx-text-button sx-danger" disabled={busy} onClick={async () => { if (confirmDelete !== editId) { setConfirmDelete(editId); return; } const next = { ...state, transactions: state.transactions.filter(t => t.id !== editId) }; if (!validateBalances(next)) { setError('이 기록을 삭제하면 잔액이 부족해져요. 관련 사용 기록을 먼저 확인해 주세요.'); return; } await commit(next, '용돈 기록을 삭제했어요.'); }}><Trash2 size={16}/>{confirmDelete === editId ? '정말 삭제할까요? 한 번 더 눌러요' : '기록 삭제'}</button>}<button type="submit" className="sx-button" disabled={busy}>{busy ? '저장 중…' : '기록 저장'}</button></div></form></PanelModal>}
    {modal === 'reward' && <PanelModal title={editId ? '우리집 보상 수정' : '새로운 보상 만들기'} onClose={() => setModal(null)} busy={busy}><form className="sx-form" onSubmit={saveReward}><label>어떤 보상인가요?<input name="title" required maxLength={80} defaultValue={currentReward?.title} placeholder="예: 주말 영화 고르기"/></label><div className="sx-form-pair"><label>필요한 도토리 (개)<input name="cost" type="number" min="1" max="100000" step="1" required defaultValue={currentReward?.cost ?? 30}/></label><label>보상 그림<select name="emoji" defaultValue={currentReward?.emoji ?? '🎁'}>{['🎁','🍦','🎬','🍕','🎮','📚','🏕️','🎨','🎡','💝'].map(emoji => <option key={emoji}>{emoji}</option>)}</select></label></div><p className="sx-hint">가족이 함께 정한 보상을 약속을 지켜 모은 도토리로 신청해요.</p>{error && <p className="sx-error" role="alert">{error}</p>}<div className="sx-form-footer">{editId && <button type="button" className="sx-text-button sx-danger" disabled={busy} onClick={() => { if (state.redemptions.some(r => r.rewardId === editId)) { setError('신청 내역이 있는 보상은 삭제할 수 없어요. 이름과 도토리 개수는 수정할 수 있어요.'); return; } if (confirmDelete !== editId) { setConfirmDelete(editId); return; } void commit({ ...state, rewards: state.rewards.filter(r => r.id !== editId) }, '보상을 삭제했어요.'); }}><Trash2 size={16}/>{confirmDelete === editId ? '한 번 더 눌러 삭제' : '보상 삭제'}</button>}<button type="submit" className="sx-button" disabled={busy}>{busy ? '저장 중…' : '보상 저장'}</button></div></form></PanelModal>}
    {modal === 'investment' && <PanelModal title={editId ? '모으는 기록 수정' : '함께 모으는 기록'} onClose={() => setModal(null)} busy={busy}><form className="sx-form" onSubmit={saveInvestment}><label>무엇을 모으나요?<input name="title" required maxLength={80} defaultValue={currentInvestment?.title} placeholder="예: 가족 여행 적금"/></label><div className="sx-form-pair"><label>넣은 원금 (원)<input name="invested" required type="number" min="0" max="1000000000" step="1" defaultValue={currentInvestment?.invested} placeholder="0"/></label><label>현재 가치 (원)<input name="current" required type="number" min="0" max="1000000000" step="1" defaultValue={currentInvestment?.current} placeholder="0"/></label></div><label>기록 날짜<input type="date" name="date" required defaultValue={currentInvestment?.date ?? koreaDate()}/></label><label>가족에게 남기는 메모<input name="note" maxLength={200} defaultValue={currentInvestment?.note} placeholder="예: 매달 10만 원씩 함께 모아요"/></label><p className="sx-hint">계좌 연결이나 거래 없이, 직접 입력한 금액만 기록해요.</p>{error && <p className="sx-error" role="alert">{error}</p>}<div className="sx-form-footer">{editId && <button type="button" className="sx-text-button sx-danger" disabled={busy} onClick={() => { if (confirmDelete !== editId) { setConfirmDelete(editId); return; } void commit({ ...state, investments: state.investments.filter(i => i.id !== editId) }, '모으는 기록을 삭제했어요.'); }}><Trash2 size={16}/>{confirmDelete === editId ? '한 번 더 눌러 삭제' : '기록 삭제'}</button>}<button type="submit" className="sx-button" disabled={busy}>{busy ? '저장 중…' : '기록 저장'}</button></div></form></PanelModal>}
  </section>;
}
