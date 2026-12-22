'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Clock3, Heart, Trash2, X } from 'lucide-react';
import type { FamilyState, Wish } from '@/lib/types';
import { koreaDate, uid } from '@/lib/data';
import { wishDate, clearProposal } from '@/lib/wishes';
import { PanelModal } from './Wallet';

export type WishEditorProps = {
  state: FamilyState;
  wish?: Wish;
  currentId: string;
  saving?: boolean;
  onClose: () => void;
  onSave: (wish: Wish) => Promise<boolean>;
  onDelete?: (wish: Wish) => Promise<boolean>;
};

const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const wishSnapshot = (value: Wish) => JSON.stringify([
  value.id, value.title, value.fromId, value.assigneeId, value.status,
  value.createdAt, value.dueDate, value.time, value.pendingReply, value.proposedBy, value.proposalDate, value.proposalTime,
]);

export default function WishEditor({ state, wish, currentId, saving = false, onClose, onSave, onDelete }: WishEditorProps) {
  const original = useRef(wish);
  const openedSnapshot = useRef(wish ? wishSnapshot(wish) : null);
  const stateRef = useRef(state); stateRef.current = state;
  const identity = useRef({ id: wish?.id ?? uid(), createdAt: wish?.createdAt ?? new Date().toISOString() });
  const initialDate = useRef(wish ? wish.proposalDate || wishDate(wish) : '');
  const [dateValue, setDateValue] = useState(initialDate.current);
  const [showDate, setShowDate] = useState(!!initialDate.current);
  const [localBusy, setLocalBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busyRef = useRef(false), mounted = useRef(true);
  const dateInput = useRef<HTMLInputElement>(null), timeInput = useRef<HTMLInputElement>(null);
  const callbacks = useRef({ onSave, onDelete, onClose, saving }); callbacks.current = { onSave, onDelete, onClose, saving };
  const locked = localBusy || saving;
  const defaultFromId = state.members.some(member => member.id === currentId) ? currentId : state.members[0]?.id ?? '';
  const legacyDate = !!original.current && original.current.dueDate === undefined;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function close() { if (!busyRef.current && !callbacks.current.saving) callbacks.current.onClose(); }
  function originalIsCurrent() {
    if (!original.current) return true;
    const latest = stateRef.current.wishes.find(item => item.id === original.current?.id);
    if (!latest || wishSnapshot(latest) !== openedSnapshot.current) {
      setError('다른 곳에서 이 부탁이 바뀌었어요. 창을 닫고 다시 열어 주세요.');
      return false;
    }
    return true;
  }
  function setDate(value: string) {
    if (dateInput.current) dateInput.current.value = value;
    if (!value && timeInput.current) timeInput.current.value = '';
    setDateValue(value); setConfirmDelete(false); setError('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current || callbacks.current.saving) return;
    if (!originalIsCurrent()) return;
    // Read the browser's actual values, including date-picker edits and cleared fields.
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const fromId = String(form.get('fromId') ?? '');
    const assigneeId = String(form.get('assigneeId') ?? 'all');
    const dueDate = String(form.get('dueDate') ?? '').trim();
    const time = dueDate ? String(form.get('time') ?? '').trim() : '';
    const status = String(form.get('status') ?? 'open') as Wish['status'];
    if (!title || title.length > 160) { setError('부탁 내용을 160자 안으로 적어 주세요.'); return; }
    if (!state.members.some(member => member.id === fromId) || (assigneeId !== 'all' && !state.members.some(member => member.id === assigneeId))) { setError('부탁하는 가족과 함께할 가족을 다시 골라 주세요.'); return; }
    if (dueDate && !isDate(dueDate)) { setError('예정 날짜를 다시 확인해 주세요.'); return; }
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { setError('예정 시간을 다시 확인해 주세요.'); return; }
    if (!['open', 'accepted', 'done'].includes(status)) { setError('부탁의 진행 상태를 골라 주세요.'); return; }
    let record: Wish = { ...original.current, id: identity.current.id, createdAt: identity.current.createdAt, title, fromId, assigneeId, dueDate, time, status };
    const originalWish = original.current;
    const changedPlan = !originalWish || title !== originalWish.title || fromId !== originalWish.fromId ||
      assigneeId !== originalWish.assigneeId || dueDate !== initialDate.current ||
      time !== (originalWish.proposalTime || originalWish.time || '');
    if(status !== 'open') record = clearProposal(record);
    else if(changedPlan && fromId !== assigneeId){
      record = {...clearProposal(record), pendingReply:true, proposedBy:fromId,
        ...(dueDate ? {proposalDate:dueDate,proposalTime:time} : {})};
    }else if(fromId === assigneeId) record=clearProposal(record);
    busyRef.current = true; setLocalBusy(true); setError('');
    try {
      const saved = await callbacks.current.onSave(record);
      if (!mounted.current) return;
      if (saved) callbacks.current.onClose();
      else setError('부탁을 저장하지 못했어요. 입력한 내용은 그대로 있어요. 최신 기록을 확인하고 다시 저장해 주세요.');
    } catch { if (mounted.current) setError('저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.'); }
    finally { busyRef.current = false; if (mounted.current) setLocalBusy(false); }
  }
  async function remove() {
    if (busyRef.current || callbacks.current.saving || !original.current || !callbacks.current.onDelete) return;
    if (!originalIsCurrent()) return;
    if (!confirmDelete) { setConfirmDelete(true); setError(''); return; }
    busyRef.current = true; setLocalBusy(true); setError('');
    try {
      const removed = await callbacks.current.onDelete(original.current);
      if (!mounted.current) return;
      if (removed) callbacks.current.onClose();
      else setError('삭제되지 않았어요. 부탁과 연결된 기록은 그대로 남아 있어요. 다시 확인해 주세요.');
    } catch { if (mounted.current) setError('삭제하지 못했어요. 연결을 확인하고 다시 눌러 주세요.'); }
    finally { busyRef.current = false; if (mounted.current) setLocalBusy(false); }
  }

  return <PanelModal title={original.current ? '부탁과 날짜 수정하기' : '부탁하기'} onClose={close} busy={locked}>
    <form className="ws-editor" onSubmit={save}>
      <p className="ws-editor-intro">도토리 없이 가족에게 부탁할 수 있어요.</p>
      <fieldset className="ws-editor-fields" disabled={locked}>
        <label className="ws-field">무엇을 부탁할까요?<input name="title" required maxLength={160} defaultValue={original.current?.title} placeholder="예: 같이 자전거 타요"/></label>
        <div className="ws-field-pair"><label className="ws-field">부탁하는 가족<select name="fromId" defaultValue={original.current?.fromId ?? defaultFromId}>{state.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label className="ws-field">함께해 줄 가족<select name="assigneeId" defaultValue={original.current?.assigneeId ?? 'all'}><option value="all">누구든 괜찮아요</option>{state.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label></div>
        {showDate?<div className="ws-date-box">
          <div className="ws-date-box-heading"><span><CalendarDays size={19}/>언제 할까요?</span><button type="button" className="ws-small-button" onClick={() => setDate(koreaDate())}>오늘</button></div>
          <div className="ws-field-pair">
            <label className="ws-field">날짜<input ref={dateInput} name="dueDate" type="date" defaultValue={dateValue} onChange={event => setDate(event.currentTarget.value)}/></label>
            <label className="ws-field">시간 · 선택<input ref={timeInput} name="time" type="time" step="60" defaultValue={initialDate.current ? original.current?.proposalTime || original.current?.time || '' : ''} disabled={!dateValue || locked}/></label>
          </div>
          <div className="ws-date-footer"><button type="button" className="ws-clear-date" onClick={() => {setDate('');setShowDate(false)}}><X size={16}/>날짜 없이 부탁하기</button></div>
        </div>:<button className="mj-pick-date" type="button" onClick={()=>setShowDate(true)}><CalendarDays size={21}/>날짜 정하기 <span>선택</span></button>}
        {legacyDate && <p className="ws-legacy-note">이 부탁은 날짜를 따로 정하지 않아 등록일을 기준으로 보여드려요. 저장하면 위 날짜가 예정일로 지정돼요. 날짜를 비우면 일정에 연결되지 않아요.</p>}
        {original.current && !original.current.pendingReply && <label className="ws-field">지금은 어떤 상태인가요?<select name="status" defaultValue={original.current?.status ?? 'open'}><option value="open">부탁했어요 · 함께할 가족을 기다려요</option><option value="accepted">함께하는 중 · 내가 해줄게요</option><option value="done">다 했어요 · 함께 해결했어요</option></select></label>}
      </fieldset>
      <div className={`ws-link-preview ${dateValue ? '' : 'ws-no-date'}`}><span>{dateValue ? <CalendarDays size={20}/> : <Heart size={20}/>}</span><p>{dateValue ? <>가족이 수락하면 약속과 일정에 함께 담겨요.</> : <>보낸 부탁에서 답장을 확인할 수 있어요.</>}</p></div>
      {confirmDelete && <div className="ws-delete-warning" role="alert"><strong>이 부탁을 삭제할까요?</strong><p>부탁함과 함께 연결된 작은 약속·일정에서도 사라져요.</p></div>}
      {error && <p className="ws-editor-error" role="alert">{error}</p>}
      <div className="ws-editor-actions">{original.current && onDelete && <button type="button" className="ws-delete-button" disabled={locked} onClick={() => void remove()}><Trash2 size={17}/>{confirmDelete ? '한 번 더 눌러 삭제' : '부탁 삭제'}</button>}<button type="submit" className="ws-button ws-primary" disabled={locked}><Check size={18}/>{locked ? '기록하는 중…' : original.current ? '부탁 수정 저장' : '부탁 보내기'}</button></div>
    </form>
  </PanelModal>;
}
