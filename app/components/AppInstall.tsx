'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Copy, Download, Plus, Smartphone } from 'lucide-react';
import { Modal } from './Common';
import '../app-install.css';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Browser = 'chrome' | 'samsung' | 'embedded' | 'other';

function androidBrowser(): Browser {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const ua = nav.userAgent;
  if (nav.userAgentData?.platform !== 'Android' && !/Android/i.test(ua)) return 'other';
  if (/; wv\)|KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\//i.test(ua)) return 'embedded';
  return /SamsungBrowser/i.test(ua) ? 'samsung' : 'chrome';
}

// The browser issues a single-use prompt. Keep it across login and tab changes.
export function useAppInstall() {
  const [browser, setBrowser] = useState<Browser>('other');
  const [installed, setInstalled] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const prompting = useRef(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    function finish() {
      setInstalled(true);
      setPrompt(null);
      setShowHelp(false);
    }
    function detect() {
      setBrowser(androidBrowser());
      if (standalone.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone) finish();
    }
    function capture(event: Event) {
      if (standalone.matches || !('prompt' in event)) return;
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    detect();
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', finish);
    standalone.addEventListener('change', detect);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', finish);
      standalone.removeEventListener('change', detect);
    };
  }, []);

  async function requestInstall() {
    if (installed || prompting.current) return;
    if (!prompt) return setShowHelp(true);
    prompting.current = true;
    setPrompt(null);
    setShowHelp(false);
    try {
      // Keep prompt() inside the tap gesture, before any asynchronous work.
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
    } catch {
      setShowHelp(true);
    } finally {
      prompting.current = false;
    }
  }

  const android = browser !== 'other';
  const shortcut = android && !installed ? (
    <button type="button" className="mj-shortcut" aria-label="바로가기 만들기" onClick={requestInstall}>
      <span className="mj-phone" aria-hidden="true"><Smartphone size={20}/><Plus size={13}/></span>
      <span>바로가기<span className="mj-shortcut-verb"> 만들기</span></span>
    </button>
  ) : null;
  const guide = showHelp && !installed ? (
    <Modal title="홈 화면에 모아집 추가" onClose={() => setShowHelp(false)}>
      <div className="mj-install-help">
        <div className="mj-install-icon">
          <Image unoptimized src="/icon-192.png" width={56} height={56} alt=""/>
          <div><strong>모아집</strong><p>홈 화면에서 한 번에 열어요.</p></div>
        </div>
        {prompt ? <button type="button" className="ma-main" onClick={requestInstall}>
          <Download size={20} aria-hidden="true"/>모아집 설치하기
        </button> : <InstallSteps browser={browser}/>}
      </div>
    </Modal>
  ) : null;
  return { shortcut, guide, menuAction: android || installed ? undefined : () => setShowHelp(true) };
}

function InstallSteps({ browser }: { browser: Browser }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  // Never copy an invitation fragment or deep link to a private screen.
  const home = window.location.origin + '/';
  async function copyHome() {
    try {
      await navigator.clipboard.writeText(home);
      setCopied(true);
    } catch {
      setManual(true);
    }
  }

  if (browser === 'other') return <>
    <p><strong>아이폰</strong> · Safari에서 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택하세요.</p>
    <p><strong>컴퓨터</strong> · 브라우저 메뉴에서 앱을 설치하거나 즐겨찾기에 추가하세요.</p>
  </>;

  return <>
    {browser === 'embedded' && <p>지금 보고 있는 앱에서 주소를 복사한 뒤 <strong>Chrome</strong>에 붙여 넣어 주세요.</p>}
    <ol>
      {browser === 'samsung' ? <>
        <li>삼성 인터넷의 <strong>☰ 메뉴</strong>를 열어요.</li>
        <li><strong>현재 페이지 추가</strong>를 눌러요.</li>
        <li><strong>홈 화면</strong>을 고르고 <strong>추가</strong>를 눌러요.</li>
      </> : <>
        <li>Chrome 오른쪽 위 <strong>⋮ 메뉴</strong>를 열어요.</li>
        <li><strong>홈 화면에 추가</strong> 또는 <strong>설치 및 바로가기 만들기</strong>를 눌러요.</li>
        <li><strong>설치</strong> 또는 <strong>바로가기 만들기</strong>를 선택해요.</li>
      </>}
    </ol>
    {browser === 'embedded' && (manual ?
      <input readOnly aria-label="모아집 주소" value={home} onFocus={e => e.target.select()}/> :
      <button type="button" className="ma-main" onClick={copyHome} aria-live="polite">
        <Copy size={18} aria-hidden="true"/>{copied ? '주소를 복사했어요' : '모아집 주소 복사'}
      </button>)}
  </>;
}
