'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, History, Undo2 } from 'lucide-react';
import type { AcornReturn, FamilyState } from '@/lib/types';
import { koreaDate, pointsFor, uid } from '@/lib/data';
import { changeAcorns, type ReturnChange } from '@/lib/acorn-returns';
import { Avatar } from './Common';
import '../acorn-returns.css';

const count = (amount: number) => amount.toLocaleString('ko-KR') + '개';

type HistoryProps = {
  state: FamilyState;
  memberId: string;
  onUndo?: (entry: AcornReturn) => void;
};

export function AcornHistory({ state, memberId, onUndo }: HistoryProps) {
  const entries = state.acornReturns?.filter(r => r.memberId === memberId).reverse() ?? [];
  const people = new Map(state.members.map(m => [m.id, m.name]));
  if (!entries.length) return null;
  return <section className="ac-history" aria-label="도토리 회수 내역">
    <h3><History size={18}/>회수 내역</h3>
    {entries.map(r => <article key={r.id}>
      <div>
        <strong>{r.undone ? '돌려준 도토리 ' : '회수한 도토리 '}{count(r.amount)}</strong>
        <p>{r.reason}</p>
        <small>{r.date} · {people.get(r.byId)} 회수</small>
        {r.undone && <small>{r.undone.date} · {people.get(r.undone.byId)} 돌려줌</small>}
      </div>
      {onUndo && !r.undone && <button type="button" onClick={() => onUndo(r)}><Undo2 size={16}/>돌려주기</button>}
    </article>)}
  </section>;
}

type Props = {
  state: FamilyState;
  viewerId: string;
  passengerId: string;
  busy: boolean;
  error: string;
  save: (next: FamilyState, done: () => void) => Promise<void>;
  clearError: () => void;
};

type Review = { change: ReturnChange; amount: number; reason: string; balance: number };

export function AcornReturns({ state, viewerId, passengerId, busy, error, save, clearError }: Props) {
  const { members } = state;
  const adults = members.filter(m => m.role === 'adult');
  const balances = useMemo(() => {
    const today = koreaDate();
    return new Map(state.members.map(m => [m.id, pointsFor(state, m.id, today)]));
  }, [state]);
  const [targetId, setTarget] = useState(() => {
    // A gift notification may open a specific child's train, including a zero balance to restore.
    if (passengerId !== viewerId && members.some(m => m.id === passengerId)) return passengerId;
    const child = members.find(m => m.role === 'child' && balances.get(m.id));
    return child?.id ?? members.find(m => balances.get(m.id))?.id ?? members[0].id;
  });
  const [byId, setById] = useState(viewerId === 'all' ? '' : viewerId);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');
  const actor = adults.find(m => m.id === byId);
  const target = members.find(m => m.id === targetId);
  const balance = balances.get(targetId) ?? 0;
  const maximum = Math.min(balance, 1_000_000);
  const value = Number(amount);
  const valid = value > 0 && value <= maximum;
  const canSubmit = valid && actor && target && reason.trim();
  const restoring = review?.change.type === 'restore';

  function reset() {
    setMessage('');
    setWarning('');
    clearError();
  }

  function approve() {
    if (!review || !target || !actor || busy) return;
    const result = changeAcorns(state, review.change);
    if (!result.ok) { setWarning(result.error); return; }
    if (review.balance !== balance || review.amount !== result.receipt.amount ||
        result.receipt.memberId !== target.id || result.receipt.reason !== review.reason) {
      setWarning('도토리 내역이 달라졌어요. 다시 확인해 주세요.');
      return;
    }
    void save(result.state, () => {
      setMessage(count(review.amount) + (restoring ? '를 돌려줬어요.' : '를 회수했어요.'));
      setAmount('');
      setReason('');
      setReview(null);
    });
  }

  if (review) return <div className="ac-form">
    <h3>{target?.name ?? '가족'}의 도토리 {count(review.amount)}를 {restoring ? '돌려줄까요?' : '회수할까요?'}</h3>
    <div className="ac-summary">
      <span>{actor?.name} · {review.reason}</span>
      <div>{count(review.balance)} <ArrowRight size={18} aria-label="변경 후"/>
        <strong>{count(review.balance + (restoring ? review.amount : -review.amount))}</strong>
      </div>
    </div>
    <p>약속을 지킨 기록은 그대로 남아요.</p>
    {(warning || error) && <p className="rail-error" role="alert">{warning || error}</p>}
    <div className="ac-confirm">
      <button type="button" disabled={busy} onClick={() => { reset(); setReview(null); }}>취소</button>
      <button type="button" disabled={busy || !actor || !target} className="rail-primary" onClick={approve}>
        {busy ? '저장 중…' : restoring ? '돌려주기' : '회수하기'}
      </button>
    </div>
  </div>;

  return <div className="ac-form">
    {viewerId === 'all' && <label>관리할 어른 가족
      <select value={byId} onChange={e => { reset(); setById(e.target.value); }}>
        <option value="">어른 프로필 선택</option>
        {adults.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>}
    <div className="ac-person">
      {target && <Avatar member={target} size={42}/>}
      <label>누구의 도토리인가요?
        <select value={targetId} onChange={e => { reset(); setTarget(e.target.value); setAmount(''); setReason(''); }}>
          {!target && <option value={targetId}>가족을 다시 선택하세요</option>}
          {members.map(m => <option key={m.id} value={m.id}>{m.name} · {count(balances.get(m.id) ?? 0)}</option>)}
        </select>
      </label>
    </div>
    {message && <p className="ac-success" role="status">{message} 남은 도토리 {count(balance)}</p>}
    {balance > 0 ? <form onSubmit={e => {
      e.preventDefault();
      if (!canSubmit) return;
      reset();
      const change: ReturnChange = { type: 'take', id: uid(), memberId: targetId, byId, amount: value, reason: reason.trim() };
      setReview({ change, amount: value, balance, reason: change.reason });
    }}>
      <label>회수할 개수
        <input type="text" inputMode="numeric" value={amount} placeholder={'최대 ' + count(maximum)}
          onChange={e => { if (/^[0-9]*$/.test(e.target.value)) { reset(); setAmount(e.target.value); } }} />
      </label>
      <div className="ac-amounts">
        {[1, 5, 10].map(n => <button type="button" key={n} disabled={n > maximum} aria-pressed={n === value}
          onClick={() => { reset(); setAmount(String(n)); }}>{count(n)}</button>)}
        <button type="button" onClick={() => { reset(); setAmount(String(maximum)); }}>{maximum === balance ? '전체' : '최대'}</button>
      </div>
      {amount && !valid && <p role="alert" className="rail-error">1개부터 {count(maximum)}까지 입력해 주세요.</p>}
      <label>회수하는 이유
        <input maxLength={100} value={reason} placeholder="예) 도토리 개수를 잘못 정했어요"
          onChange={e => { reset(); setReason(e.target.value); }}/>
      </label>
      <button className="rail-primary" disabled={!canSubmit} type="submit">
        {valid ? count(value) + ' 회수 전 확인' : '회수 전 확인'}
      </button>
    </form> : <p>지금은 회수할 도토리가 없어요.</p>}
    <AcornHistory state={state} memberId={targetId} onUndo={actor ? entry => {
      reset();
      setReview({ change: { type: 'restore', id: entry.id, byId }, amount: entry.amount, reason: entry.reason, balance });
    } : undefined}/>
  </div>;
}
