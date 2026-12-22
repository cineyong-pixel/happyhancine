import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { cookieToken, currentSession } from '@/lib/account-core';
import { databaseConfigured } from '@/lib/account-db';
import { smsConfigured } from '@/lib/account-sms';
import InviteEntry from './components/InviteEntry';
import { getChatGPTUser } from './chatgpt-auth';
import FamilyApp from './components/FamilyApp';

export const dynamic = 'force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<{view?:string;section?:string;join?:string}>}){
  const params = await searchParams;
  const initial = { initialView:params.view, initialSection:params.section };
  const invitation = params.join === '1';
  if (env.DB && invitation) return <InviteEntry sitesUser={!!await getChatGPTUser()}/>;
  if (env.DB) return <FamilyApp {...initial} previewOnly={false}/>;
  const raw = cookieToken((await headers()).get('cookie'),'session');
  const ready = databaseConfigured();
  const user = await currentSession(raw).catch(() => undefined);
  if (user === undefined || (raw && !ready)) {
    return <main className="ma-entry">
      <section className="ma-card ma-first" role="alert">
        <h1>계정을 확인하지 못했어요</h1>
        <p>잠시 후 다시 연결해 주세요. 로그인한 우리집이 확인되면 기록을 불러올게요.</p>
        <a className="ma-main" href={invitation?'?join=1&retry=1':'?retry=1'}>다시 연결하기</a>
      </section>
    </main>;
  }
  const account = {
    ready, smsReady:smsConfigured(), username:user?.username,
    phoneLinked:user?.phoneLinked, id:user?.id,
  };
  if (invitation) return <InviteEntry account={account}/>;
  return <FamilyApp {...initial} previewOnly={!user} account={account}/>;
}
