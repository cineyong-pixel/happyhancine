'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, CircleAlert, CircleCheck, Eye, EyeOff, LogOut, Smartphone } from 'lucide-react';
import Image from 'next/image';
import '../account.css';

type Props = {
  initial: 'login' | 'signup' | 'recover' | 'account';
  username?: string;
  phoneLinked?: boolean;
  smsReady: boolean;
  ready: boolean;
  onClose: () => void;
  reloadAfterLogin?: boolean;
  headerAction?: ReactNode;
};

type Step = Props['initial'] | 'link' | 'verifyLink' | 'verifyRecover' | 'found' | 'reset';
type Reply = { ok?: boolean; error?: string; username?: string };

const heading: Record<Step, string> = {
  login: '모아집 로그인',
  signup: '회원가입',
  recover: '계정 찾기',
  account: '내 계정',
  link: '휴대폰 연결',
  verifyLink: '인증번호 입력',
  verifyRecover: '인증번호 입력',
  found: '아이디를 찾았어요',
  reset: '비밀번호 재설정',
};

function PasswordField({ label, fresh = false }: { label: string; fresh?: boolean }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="ma-field">
      <label htmlFor={id}>{label}</label>
      <div className="ma-secret">
        <input id={id} name="password" type={visible ? 'text' : 'password'}
          required minLength={10} maxLength={128} autoCapitalize="none" spellCheck={false}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          placeholder={fresh ? '10자 이상 입력해 주세요' : '비밀번호를 입력해 주세요'} />
        <button type="button" aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'}
          onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={21} /> : <Eye size={21} />}
        </button>
      </div>
    </div>
  );
}

export default function AccountPanel({ initial, username, phoneLinked, smsReady, ready, onClose, reloadAfterLogin, headerAction }: Props) {
  const [step, setStep] = useState<Step>(initial);
  const [loginId, setLoginId] = useState('');
  const [phone, setPhone] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const isAuth = step === 'login' || step === 'signup';
  const isSending = step === 'link' || step === 'recover';
  const isVerifying = step === 'verifyLink' || step === 'verifyRecover';
  const purpose = step === 'link' || step === 'verifyLink' ? 'link' : 'recover';
  const blocked = !ready || ((isSending || isVerifying) && !smsReady);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    (panel.querySelector<HTMLInputElement>('input:enabled') ?? panel.querySelector('h3'))?.focus();
  }, [step]);

  function show(next: Step, message = '') {
    setError('');
    setNotice(message);
    setStep(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || (blocked && step !== 'account')) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const value = (name: string) => String(values.get(name) ?? '');
    const invalid = (name: string, message: string) => {
      setError(message);
      form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
    };

    setError('');
    setNotice('');
    const id = value('username').trim();
    const password = value('password');
    const number = value('phone').replace(/[\s()-]/g, '').replace(/^\+8210/, '010');
    const code = value('code').trim();
    if (isAuth && !/^[a-zA-Z0-9_]{4,24}$/.test(id)) {
      return invalid('username', '아이디는 영문, 숫자, 밑줄(_)로 4~24자까지 쓸 수 있어요.');
    }
    if (isSending && !/^010\d{8}$/.test(number)) {
      return invalid('phone', '010으로 시작하는 휴대폰 번호 11자리를 확인해 주세요.');
    }
    if ((isAuth || step === 'link' || step === 'reset') && (password.length < 10 || password.length > 128)) {
      return invalid('password', '비밀번호는 10자 이상 128자 이하로 입력해 주세요.');
    }
    if (isVerifying && !/^\d{6}$/.test(code)) {
      return invalid('code', '문자로 받은 숫자 6자리를 입력해 주세요.');
    }

    let payload: Record<string, string>;
    if (isAuth) payload = { action: step, username: id, password };
    else if (isSending) {
      payload = { action: 'send', purpose, phone: number };
      if (purpose === 'link') payload.password = password;
    } else if (isVerifying) payload = { action: 'verify', purpose, phone, code };
    else if (step === 'reset') payload = { action: 'reset', password };
    else if (step === 'account') payload = { action: 'logout' };
    else return;

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch('/api/account', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        body: JSON.stringify(payload),
      });
      const data: Reply = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !data.ok) {
        setError(data.error || '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (isAuth || step==='account' || step==='reset' || step==='verifyLink') {
        try { localStorage.setItem('moa.session.changed', String(Date.now())); } catch {}
      }
      if (isAuth && reloadAfterLogin) window.location.reload();
      else if (isAuth) window.location.replace('/');
      else if (step === 'account') window.location.replace('/');
      else if (isSending) {
        setPhone(number);
        show(purpose === 'link' ? 'verifyLink' : 'verifyRecover');
      } else if (step === 'verifyLink') window.location.reload();
      else if (step === 'verifyRecover') {
        if (!data.username) {
          setError('아이디를 확인하지 못했어요. 계정 찾기를 다시 시작해 주세요.');
          return;
        }
        setLoginId(data.username);
        setPhone('');
        show('found');
      } else if (step === 'reset') show('login', '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.');
    } catch {
      if (!controller.signal.aborted) setError('연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.');
    } finally {
      request.current = null;
      setPending(false);
    }
  }

  const phoneAction = phoneLinked ? '휴대폰 번호 변경' : '휴대폰 연결';
  const submitText = isSending ? '인증번호 받기' : isVerifying ? '인증번호 확인'
    : step === 'account' ? '로그아웃' : step === 'reset' ? '새 비밀번호로 변경'
    : step === 'signup' ? '가입하기' : '로그인';
  const back = step === 'verifyRecover' ? 'recover' : step === 'verifyLink' ? 'link'
    : step === 'link' ? 'account' : step === 'reset' ? 'found' : 'login';
  const art = step === 'signup' ? 'squirrel' : isSending || isVerifying ? 'letter1' : 'logo';

  return (
    <div ref={root} className="ma-panel">
      <div className="ma-heading">
        <Image unoptimized src={`/art/${art}.webp`} width={50} height={50} alt="" />
        <h3 tabIndex={-1} aria-live="polite">{step === 'link' ? phoneAction : heading[step]}</h3>
        {step === 'login' && headerAction}
      </div>
      {!ready && <p className="ma-note">
        계정 저장소 연결을 준비하고 있어요. 지금은 예시 가족으로 체험할 수 있고, 새로고침하면 체험 기록이 사라져요.
      </p>}
      {ready && !smsReady && (isSending || isVerifying || step === 'account') &&
        <p className="ma-note">문자 인증을 준비하고 있어요. 지금은 휴대폰 연결과 계정 찾기를 이용할 수 없어요.</p>}
      {step === 'signup' && ready && smsReady &&
        <p className="ma-help">가입 후 내 계정에서 휴대폰을 연결하면 아이디와 비밀번호를 잊어도 계정을 찾을 수 있어요.</p>}
      {step === 'signup' && ready && !smsReady && <p className="ma-help">문자 복구를 준비 중이에요. 아이디와 비밀번호를 꼭 기억해 주세요.</p>}
      {step === 'account' && <div className="ma-identity">
        <span>로그인한 아이디</span><strong>{username}</strong>
        <p><Smartphone size={17} aria-hidden />{phoneLinked ? '복구용 휴대폰 연결됨' : '연결된 휴대폰이 없어요'}</p>
      </div>}
      {ready && smsReady && step === 'account' && <>
        {!phoneLinked && <p className="ma-help">아이디나 비밀번호를 잊었을 때 문자로 계정을 찾을 수 있도록 휴대폰을 연결해 두세요.</p>}
        <button type="button" className="ma-main" disabled={pending} onClick={() => show('link')}>{phoneAction}</button>
      </>}
      {!blocked && step === 'link' && <p className="ma-help">
        {phoneLinked ? '새 번호를 인증하면 기존 번호로는 계정을 찾을 수 없어요.' : '계정 찾기에 사용할 휴대폰 번호를 인증해 주세요.'}
      </p>}
      {!blocked && step === 'recover' && <p className="ma-help">내 계정에 미리 연결한 휴대폰 번호를 입력해 주세요. 문자 인증 후 아이디를 확인하고 비밀번호를 바꿀 수 있어요.</p>}
      {isVerifying && <p className="ma-help">
        {purpose === 'recover' ? '계정에 연결된 번호라면 문자가 도착해요. ' : ''}
        끝자리가 <b>{phone.slice(-4)}</b>인 휴대폰으로 받은 인증번호를 입력해 주세요.
      </p>}
      {step === 'found' && <div className="ma-identity">
        <span>내 아이디</span><strong>{loginId}</strong>
        <button type="button" className="ma-main" onClick={() => show('login')}>이 아이디로 로그인</button>
        <button type="button" className="ma-link" onClick={() => show('reset')}>새 비밀번호 만들기</button>
      </div>}
      {step === 'reset' && <p className="ma-help">비밀번호를 바꾸면 모든 기기에서 로그아웃돼요.</p>}
      {notice && <p role="status" className="ma-success"><CircleCheck size={19} />{notice}</p>}
      {step !== 'found' && <form key={step} onSubmit={submit} noValidate aria-busy={pending}>
        <fieldset disabled={pending || (blocked && step !== 'account')}>
          {isAuth && <label className="ma-field">
            아이디
            <input name="username" defaultValue={loginId} type="text" required minLength={4} maxLength={24}
              autoComplete="username" autoCapitalize="none" spellCheck={false} autoCorrect="off"
              placeholder={step === 'signup' ? '영문, 숫자, 밑줄(_) 4~24자' : '아이디를 입력해 주세요'} />
          </label>}
          {isSending && <label className="ma-field">휴대폰 번호
            <input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20}
              defaultValue={phone} placeholder="010-1234-5678" required />
          </label>}
          {(isAuth || step === 'link' || step === 'reset') &&
            <PasswordField label={step === 'link' ? '현재 비밀번호' : step === 'reset' ? '새 비밀번호' : '비밀번호'}
              fresh={step === 'signup' || step === 'reset'} />}
          {isVerifying && <label className="ma-field">인증번호 6자리
            <input className="ma-code" name="code" type="text" autoComplete="one-time-code"
              inputMode="numeric" maxLength={6} placeholder="000000" required />
          </label>}
          {error && <p className="ma-error" role="alert"><CircleAlert size={19} aria-hidden />{error}</p>}
          <button type="submit" className={step === 'account' ? 'ma-link ma-logout' : 'ma-main'}>
            {step === 'account' && <LogOut size={19} aria-hidden />}{pending ? '잠시만 기다려 주세요' : submitText}
          </button>
        </fieldset>
      </form>}
      {step !== 'found' && step !== 'account' && <div className="ma-links">
        {step === 'login' ? <>
          <button className="ma-link" disabled={pending} onClick={() => show('signup')}>회원가입</button>
          <button className="ma-link" disabled={pending} onClick={() => show('recover')}>아이디·비밀번호 찾기</button>
        </> : <button className="ma-link" disabled={pending} onClick={() => show(back)}>
          <ArrowLeft size={17} aria-hidden />
          {isVerifying ? '번호 수정 또는 다시 받기' : step === 'link' ? '내 계정으로' : step === 'reset' ? '아이디 확인으로' : '로그인으로 돌아가기'}
        </button>}
      </div>}
      {!ready && step !== 'account' && <button type="button" className="ma-main" onClick={onClose}>체험 계속하기</button>}
    </div>
  );
}
