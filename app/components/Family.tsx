"use client";

import React, { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Clock3, ArrowUpRight, Cake, Check, CheckCheck, ChevronRight, Download, Heart, House, MessageCircle, Palette, Pencil, Plus, Send, ShieldCheck, Smartphone, Sparkles, Trash2, Users } from 'lucide-react';
import type { FamilyState, Member, Message, Wish } from '../../lib/types';
import { koreaDate, uid } from '../../lib/data';
import { PanelModal, type SecondaryProps } from './Wallet';
import Story from './Story';
import type { StoryConnection } from '../../lib/story-upload';
import { Avatar } from './Common';
import WishEditor from './WishEditor';
import { wishDate } from '../../lib/wishes';

const avatarKeys = ['bear', 'rabbit', 'cat', 'chick', 'fox', 'dog', 'koala', 'panda', 'squirrel'];
const moods = ['좋아요', '신나요', '평온해요', '조금 지쳐요', '응원이 필요해요'];
const stamp = (value: string) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' }).format(d); };

export type FamilyProps = SecondaryProps & StoryConnection & { supabase?: boolean; embedded?: boolean; onBack?: () => void; initialTab?: 'heart' | 'wishes' | 'album' | 'settings' };
export default function Family({ state, activeMemberId, onChange, notify, isDemo, onBack, familyScope, onSync, supabase, embedded = false, initialTab = 'heart' }: FamilyProps) {
  const [tab, setTab] = useState<'heart' | 'wishes' | 'album' | 'settings'>(initialTab);
  const stateRef = useRef(state), busyRef = useRef(false);
  useLayoutEffect(() => { stateRef.current = state; }, [state]);
  const [modal, setModal] = useState<'message' | 'wish' | 'member' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [messageKind, setMessageKind] = useState<Message['kind']>('love');
  const [selectedAvatar, setSelectedAvatar] = useState('bear');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [familyDraft, setFamilyDraft] = useState<Partial<FamilyState['family']>>({});
  const { name:familyName, motto } = { ...state.family, ...familyDraft };
  const currentId = state.members.some(m => m.id === activeMemberId) ? activeMemberId : state.members[0]?.id ?? '';
  const editingMember = state.members.find(m => m.id === editId);
  const editingMessage = state.messages.find(m => m.id === editId);
  const editingWish = state.wishes.find(w => w.id === editId);
  const nameOf = (id: string) => id === 'all' ? '우리 가족 모두' : state.members.find(m => m.id === id)?.name ?? '가족';

  async function commit(next: FamilyState, success: string) {
    if (busyRef.current) return false; busyRef.current = true; setBusy(true); setError('');
    try { const ok = await onChange(next); if (ok) { notify(success); setModal(null); setDeleteId(null); } return ok; }
    catch { setError('저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); return false; }
    finally { busyRef.current = false; setBusy(false); }
  }
  function open(kind: typeof modal, id: string | null = null) {
    setEditId(id); setError(''); setDeleteId(null); setModal(kind);
    if (kind === 'member') setSelectedAvatar(state.members.find(m => m.id === id)?.avatar ?? avatarKeys[state.members.length % avatarKeys.length]);
    if (kind === 'message') setMessageKind(state.messages.find(m => m.id === id)?.kind ?? 'love');
  }
  async function saveMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const text = String(form.get('text')).trim(); if (!text) return;
    const record: Message = { id: editId ?? uid(), fromId: String(form.get('fromId')), toId: String(form.get('toId')), text, kind: messageKind, createdAt: editingMessage?.createdAt ?? new Date().toISOString() };
    await commit({ ...state, messages: editId ? state.messages.map(m => m.id === editId ? record : m) : [...state.messages, record] }, messageKind === 'love' ? '따뜻한 마음을 남겼어요. 💛' : '가족에게 이야기를 남겼어요.');
  }
  async function saveWish(record: Wish) {
    const latest = stateRef.current;
    if (editId && !latest.wishes.some(item => item.id === editId)) { notify('이 부탁이 다른 곳에서 삭제되었어요. 목록을 다시 확인해 주세요.'); return false; }
    return commit({ ...latest, wishes: editId ? latest.wishes.map(item => item.id === record.id ? record : item) : [...latest.wishes, record] }, editId ? '부탁과 연결된 날짜를 수정했어요.' : '가족에게 부탁을 남겼어요.');
  }
  async function deleteWish(record: Wish) {
    const latest = stateRef.current;
    return commit({ ...latest, wishes: latest.wishes.filter(item => item.id !== record.id) }, '부탁과 연결된 작은 약속·일정을 지웠어요.');
  }
  async function updateWishStatus(record: Wish, status: Wish['status']) {
    const latest = stateRef.current;
    return commit({ ...latest, wishes: latest.wishes.map(item => item.id === record.id ? { ...item, status, assigneeId: status === 'accepted' && item.assigneeId === 'all' ? currentId : item.assigneeId } : item) }, status === 'accepted' ? '함께해 주기로 했어요. 고마워요!' : status === 'done' ? '부탁을 함께 해결했어요!' : '부탁을 다시 열었어요.');
  }
  async function saveMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get('name')).trim(); if (!name) return;
    if (!editId && state.members.length >= 16) { setError('가족 프로필은 16명까지 만들 수 있어요.'); return; }
    const member: Member = { ...editingMember, id: editId ?? uid(), name, role: String(form.get('role')) as Member['role'], avatar: selectedAvatar, birthday: String(form.get('birthday')), mood: String(form.get('mood')) };
    await commit({ ...state, members: editId ? state.members.map(m => m.id === editId ? member : m) : [...state.members, member] }, `${name}의 프로필을 저장했어요.`);
  }
  function memberReferenced(id: string) {
    return state.acornReturns?.some(r => r.memberId === id || r.byId === id || r.undone?.byId === id) || state.tasks.some(t => t.memberId === id) || state.goals.some(t => t.memberId === id) || state.events.some(t => t.memberId === id) || state.transactions.some(t => t.memberId === id) || state.redemptions.some(t => t.memberId === id || t.giverId === id) || state.messages.some(t => t.fromId === id || t.toId === id) || state.wishes.some(t => t.fromId === id || t.assigneeId === id) || state.photos.some(t => t.memberId === id) || state.story?.photos?.some(p => p.members?.includes(id) || p.reactions?.some(r => r.memberId === id) || p.comments?.some(comment => comment.memberId === id)) || state.story?.guestbook?.some(n => n.memberId === id);
  }
  function exportData() {
    const contents = JSON.stringify({ app: '모아집', exportedAt: new Date().toISOString(), data: state }, null, 2);
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `모아집_기록_${koreaDate()}.json`; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); notify('가족 기록을 파일로 내려받았어요. 사진은 연결 주소가 포함돼요.');
  }
  async function copyMessage(message: Message) {
    const text = `${nameOf(message.fromId)} → ${nameOf(message.toId)}\n${message.text}\n— 모아집`;
    try { await navigator.clipboard.writeText(text); notify('마음 카드를 복사했어요. 원하는 곳에 붙여 넣으세요.'); }
    catch { notify('이 브라우저에서는 복사를 지원하지 않아요. 내용을 선택해 복사해 주세요.'); }
  }

  return <section className="sx-page">
    {!embedded && <>
    <div className="sx-page-heading"><div><span className="sx-eyebrow">서로의 마음이 모이는 곳</span><h1>다정한 우리집<span className="sx-heading-dot">.</span></h1><p>가까운 사이일수록, 마음을 자주 전해요.</p></div><span className="sx-page-emblem sx-pink"><Heart size={34} strokeWidth={1.6}/></span></div>
    <div className="sx-tabs" role="tablist" aria-label="우리집 메뉴">{([['heart', '마음 나눔'], ['wishes', '부탁함'], ['album', '앨범'], ['settings', '가족 설정']] as const).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}{key === 'wishes' && state.wishes.some(w => w.status === 'open') && <span className="sx-tab-dot"/>}</button>)}</div>
    </>}
    {tab === 'heart' && <>
      <div className="sx-heart-banner"><div><span className="sx-eyebrow">오늘의 다정함을 한 스푼</span><h2>고맙다는 말,<br/>오늘은 꼭 전해볼까요?</h2><button className="sx-button" onClick={() => open('message')}><Heart size={17}/>마음 남기기</button></div><div className="sx-heart-art" aria-hidden="true"><span>♥</span><span>♥</span><i>고마워</i></div></div>
      <div className="sx-section-heading"><h2>우리 가족톡 <span>{state.messages.length}</span></h2><span className="sx-muted">칭찬, 고마움, 소소한 이야기</span></div>
      {state.messages.length === 0 ? <div className="sx-card sx-empty"><MessageCircle size={35}/><h3>가족에게 첫 마음을 남겨 주세요.</h3><p>“오늘도 함께여서 좋아.” 짧은 한마디면 충분해요.</p></div> : <div className="sx-message-grid">{state.messages.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(message => <article key={message.id} className={`sx-message-card ${message.kind === 'love' ? 'sx-love-card' : ''}`}><div className="sx-message-top"><Avatar member={state.members.find(m => m.id === message.fromId)} size={42}/><div><strong>{nameOf(message.fromId)}</strong><span>→ {nameOf(message.toId)}</span></div><span className={`sx-badge ${message.kind === 'love' ? 'sx-peach' : 'sx-green'}`}>{message.kind === 'love' ? <Heart size={12}/> : <MessageCircle size={12}/>} {message.kind === 'love' ? '마음 카드' : '가족톡'}</span></div><p className="sx-message-text">{message.text}</p><div className="sx-message-bottom"><span>{stamp(message.createdAt)}</span><div><button type="button" className="sx-icon-button" aria-label="이야기 복사" onClick={() => copyMessage(message)}><ArrowUpRight size={16}/></button><button type="button" className="sx-icon-button" aria-label="이야기 수정" onClick={() => open('message', message.id)}><Pencil size={15}/></button></div></div></article>)}</div>}
    </>}
    {tab === 'wishes' && <section className="ws-wishes">
      <div className="ws-heading"><div><h2>부탁해도 괜찮아<span>.</span></h2><p>작은 부탁도, 함께 나누면 가벼워져요.</p></div><button type="button" className="ws-button ws-primary" onClick={() => open('wish')}><Plus size={18}/>부탁 남기기</button></div>
      <div className="ws-connection-note"><CalendarDays size={21}/><p>날짜를 정하면 <strong>오늘의 작은 약속</strong>과 <strong>가족 일정</strong>으로 이어져요. 어느 화면에서 바꿔도 같은 부탁이 함께 바뀌어요.</p></div>
      {state.wishes.length === 0 ? <div className="ws-empty"><Heart size={39} strokeWidth={1.5}/><h3>가족에게 바라는 일이 있나요?</h3><p>우유 사다 주기부터 주말 산책까지,<br/>언제 함께하면 좋을지도 남겨 주세요.</p><button type="button" className="ws-button ws-outline" onClick={() => open('wish')}><Plus size={18}/>첫 부탁 남기기</button></div> : <div className="ws-list">{state.wishes.slice().sort((a,b) => Number(a.status === 'done') - Number(b.status === 'done') || b.createdAt.localeCompare(a.createdAt)).map(wish => {
        const date = wishDate(wish), legacy = wish.dueDate === undefined, today = koreaDate();
        const scheduled = date ? new Intl.DateTimeFormat('ko-KR', { year: date.slice(0,4) !== today.slice(0,4) ? 'numeric' : undefined, month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' }).format(new Date(date + 'T12:00:00+09:00')) : '';
        return <article className={`ws-card ws-card-${wish.status}`} key={wish.id}>
          <div className="ws-card-top"><span className={`ws-heart-icon ${wish.status}`}>{wish.status === 'done' ? <CheckCheck size={25}/> : wish.status === 'accepted' ? <Sparkles size={25}/> : <Heart size={25}/>}</span><div><span className="ws-from">{nameOf(wish.fromId)}의 부탁</span><h3>{wish.title}</h3></div><button type="button" className="ws-icon-button" aria-label={`${wish.title} 수정`} onClick={() => open('wish', wish.id)}><Pencil size={19}/></button></div>
          <div className={`ws-due ${date ? '' : 'ws-undated'}`}><CalendarDays size={21}/><div><span>{date ? legacy ? '등록일 기준' : '예정 날짜' : '날짜 없음'}</span><strong>{date ? `${date === today ? '오늘 · ' : ''}${scheduled}` : '부탁함에만 남겨두었어요'}</strong></div>{date && wish.time && <span className="ws-time"><Clock3 size={18}/>{wish.time}</span>}</div>
          <div className="ws-wish-meta"><p>{wish.assigneeId === 'all' ? '누구든 함께해 주세요' : `${nameOf(wish.assigneeId)}에게 부탁했어요`}</p>{date && <div className="ws-link-badges">{date === today && <span className="ws-today-badge"><Check size={14}/>오늘의 약속 연결</span>}<span><CalendarDays size={14}/>가족 일정 연결</span></div>}</div>
          <div className="ws-card-footer"><span className="ws-created">등록 {stamp(wish.createdAt)}</span><div className="ws-card-actions">{wish.status === 'open' && <button type="button" className="ws-button ws-outline" disabled={busy} onClick={() => void updateWishStatus(wish, 'accepted')}>내가 해줄게</button>}{wish.status === 'accepted' && <button type="button" className="ws-button ws-primary" disabled={busy} onClick={() => void updateWishStatus(wish, 'done')}><Check size={18}/>다 했어요</button>}{wish.status === 'done' && <button type="button" className="ws-button ws-complete" disabled={busy} onClick={() => void updateWishStatus(wish, 'open')}><CheckCheck size={18}/>완료 · 다시 열기</button>}</div></div>
        </article>;
      })}</div>}
      {error && <p className="ws-editor-error" role="alert">{error}</p>}
    </section>}
    {tab === 'album' && <Story key={familyScope} familyScope={familyScope} onSync={onSync} supabase={supabase} state={state} activeMemberId={currentId} onChange={onChange} isDemo={isDemo} notify={notify} onBack={onBack ?? (() => setTab('heart'))}/> }
    {tab === 'settings' && <>
      <div className="sx-family-card"><img className="sx-family-logo" src="/brand/symbol.svg" alt="모아집 로고"/><span className="sx-eyebrow">우리 가족이 모이는 곳</span><h2>{state.family.name}</h2><p>{state.family.motto || '작은 약속이 모여, 다정한 우리집.'}</p><div className="sx-family-faces">{state.members.map(m => <span key={m.id}><Avatar member={m} size={45}/><strong>{m.name}</strong></span>)}</div><span className="sx-family-card-footer">서로를 아끼는 마음이 우리 가족의 이름이에요.</span></div>
      <div className="sx-card"><div className="sx-section-heading"><h2>우리집 이름과 한마디</h2><House size={20}/></div><form className="sx-form" onSubmit={async e => { e.preventDefault(); if (!familyName.trim()) return; if(await commit({ ...state, family: { name: familyName.trim(), motto: motto.trim() } }, '우리집 소개를 저장했어요.'))setFamilyDraft({}); }}><div className="sx-form-pair"><label>우리집 이름<input required value={familyName} disabled={busy} maxLength={40} onChange={e => setFamilyDraft({...familyDraft,name:e.target.value})} placeholder="예: 다정한 우리집"/></label><label>우리 가족 한마디<input value={motto} disabled={busy} maxLength={120} onChange={e => setFamilyDraft({...familyDraft,motto:e.target.value})} placeholder="예: 오늘도 서로에게 다정하게"/></label></div><div className="sx-form-footer"><button type="submit" className="sx-button sx-secondary" disabled={busy}>{busy ? '저장 중…' : '우리집 소개 저장'}</button></div></form></div>
      <div className="sx-section-heading"><h2>우리 가족 프로필 <span>{state.members.length}</span></h2><button type="button" className="sx-button sx-secondary" onClick={() => open('member')} disabled={state.members.length >= 16}><Plus size={16}/>가족 추가</button></div><div className="sx-profile-grid">{state.members.map(member => <article className="sx-profile-card" key={member.id}><button className="sx-icon-button sx-profile-edit" aria-label={`${member.name} 프로필 수정`} onClick={() => open('member', member.id)}><Pencil size={16}/></button><Avatar member={member} size={58}/><h3>{member.name}</h3><span className="sx-badge">{member.role === 'adult' ? '어른 가족' : '어린 가족'}</span><p>{member.mood || '오늘의 기분을 알려 주세요'}</p><span className="sx-profile-birthday"><Cake size={15}/>{member.birthday ? `${Number(member.birthday.slice(5,7))}월 ${Number(member.birthday.slice(8,10))}일 생일` : '생일을 등록해 주세요'}</span></article>)}</div>
      <div className="sx-settings-grid"><div className="sx-card"><span className="sx-stamp"><ShieldCheck size={25}/></span><h3>기록과 가족 프로필</h3><p>가족이 각자의 이름과 아바타로 기록을 남길 수 있어요. 프로필을 바꿔도 로그인 계정이나 접근 권한은 바뀌지 않아요.</p><button type="button" className="sx-button sx-secondary" onClick={exportData}><Download size={17}/>가족 기록 내려받기</button><small className="sx-muted">JSON 기록 파일 · 사진은 주소로 포함돼요</small></div><div className="sx-card"><span className="sx-stamp sx-lilac"><Smartphone size={25}/></span><h3>휴대폰에서 앱처럼 열어요</h3><p><strong>아이폰 Safari</strong><br/>하단 공유 버튼 → ‘홈 화면에 추가’</p><p><strong>안드로이드 Chrome</strong><br/>오른쪽 위 메뉴 → ‘홈 화면에 추가’</p><p className="sx-hint">브라우저와 로그인 상태에 따라 표시 방식이 다를 수 있어요. 앱을 닫은 뒤의 푸시 알림은 지원하지 않아요.</p></div></div>
      <a className="sx-brand-link" href="/brand/brand-guide.html" target="_blank" rel="noreferrer"><span className="sx-stamp sx-small"><Palette size={20}/></span><div><strong>모아집 브랜드 보기</strong><span>우리 가족을 닮은 로고, 색상, 아바타</span></div><ArrowUpRight size={21}/></a>
      {error && <p className="sx-error" role="alert">{error}</p>}
    </>}
    {modal === 'message' && <PanelModal title={editId ? '이야기 수정하기' : '가족에게 마음 남기기'} onClose={() => setModal(null)} busy={busy}><form className="sx-form" onSubmit={saveMessage}><div className="sx-choice-row"><button type="button" className={messageKind === 'love' ? 'active' : ''} onClick={() => setMessageKind('love')}><Heart size={17}/>칭찬 · 고마움</button><button type="button" className={messageKind === 'message' ? 'active' : ''} onClick={() => setMessageKind('message')}><MessageCircle size={17}/>가족톡</button></div><div className="sx-form-pair"><label>보내는 가족<select name="fromId" defaultValue={editingMessage?.fromId ?? currentId}>{state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label>받는 가족<select name="toId" defaultValue={editingMessage?.toId ?? 'all'}><option value="all">우리 가족 모두</option>{state.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label></div><label>어떤 마음을 전할까요?<textarea name="text" required maxLength={2000} rows={4} defaultValue={editingMessage?.text} placeholder={messageKind === 'love' ? '오늘 도와줘서 정말 고마워. 덕분에 힘이 났어!' : '오늘 저녁은 함께 먹을까요?'}/></label><p className="sx-hint">이 앱 안에 남기는 가족 이야기예요. 카카오톡으로 자동 발송하지 않아요.</p>{error && <p className="sx-error" role="alert">{error}</p>}<div className="sx-form-footer">{editId && <button type="button" className="sx-text-button sx-danger" disabled={busy} onClick={() => { if (deleteId !== editId) { setDeleteId(editId); return; } void commit({ ...state, messages: state.messages.filter(m => m.id !== editId) }, '이야기를 삭제했어요.'); }}><Trash2 size={16}/>{deleteId === editId ? '한 번 더 눌러 삭제' : '이야기 삭제'}</button>}<button type="submit" className="sx-button" disabled={busy}><Send size={16}/>{busy ? '저장 중…' : '마음 남기기'}</button></div></form></PanelModal>}
    {modal === 'wish' && <WishEditor key={editId ?? 'new-wish'} state={state} wish={editingWish} currentId={currentId} saving={busy} onClose={() => setModal(null)} onSave={saveWish} onDelete={editId ? deleteWish : undefined}/> }
    {modal === 'member' && <PanelModal title={editId ? '가족 프로필 수정' : '우리 가족 추가하기'} onClose={() => setModal(null)} busy={busy}><form className="sx-form" onSubmit={saveMember}><span className="sx-field-label">어떤 모습으로 만날까요?</span><div className="sx-avatar-picker">{avatarKeys.map(key => <button type="button" key={key} aria-label={`${['곰','토끼','고양이','병아리','여우','강아지','코알라','판다','다람쥐'][avatarKeys.indexOf(key)]} 아바타 선택`} aria-pressed={selectedAvatar === key} className={selectedAvatar === key ? 'active' : ''} onClick={() => setSelectedAvatar(key)}><Avatar member={{...state.members[0], name: "", avatar: key}} size={42}/>{selectedAvatar === key && <span><Check size={12}/></span>}</button>)}</div><div className="sx-form-pair"><label>부를 이름<input name="name" required maxLength={30} defaultValue={editingMember?.name} placeholder="예: 아빠"/></label><label>가족 구분<select name="role" defaultValue={editingMember?.role ?? 'child'}><option value="adult">어른 가족</option><option value="child">어린 가족</option></select></label></div><label>생일 (선택)<input type="date" name="birthday" defaultValue={editingMember?.birthday} max={koreaDate()}/></label><label>오늘 기분<select name="mood" defaultValue={editingMember?.mood || '좋아요'}>{moods.map(mood => <option key={mood}>{mood}</option>)}{editingMember?.mood && !moods.includes(editingMember.mood) && <option>{editingMember.mood}</option>}</select></label>{error && <p className="sx-error" role="alert">{error}</p>}<div className="sx-form-footer">{editId && <button type="button" className="sx-text-button sx-danger" disabled={busy} onClick={() => { if (state.members.length <= 1) { setError('가족 프로필은 한 명 이상 있어야 해요.'); return; } if (memberReferenced(editId)) { setError('이 가족의 약속이나 기록이 남아 있어 삭제할 수 없어요. 관련 기록을 먼저 정리해 주세요.'); return; } if (deleteId !== editId) { setDeleteId(editId); return; } void commit({ ...state, members: state.members.filter(m => m.id !== editId) }, '가족 프로필을 삭제했어요.'); }}><Trash2 size={16}/>{deleteId === editId ? '한 번 더 눌러 삭제' : '프로필 삭제'}</button>}<button type="submit" className="sx-button" disabled={busy}>{busy ? '저장 중…' : '프로필 저장'}</button></div></form></PanelModal>}
  </section>;
}
