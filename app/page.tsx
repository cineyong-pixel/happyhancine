import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { cookieToken, currentSession } from '@/lib/account-core';
import { databaseConfigured } from '@/lib/account-db';
import { smsConfigured } from '@/lib/account-sms';
import FamilyApp from './components/FamilyApp';

export const dynamic = 'force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<{view?:string;section?:string}>}){
  const params = await searchParams;
  const initial = { initialView:params.view, initialSection:params.section };
  if (env.DB) return <FamilyApp {...initial} previewOnly={false}/>;
  const raw = cookieToken((await headers()).get('cookie'),'session');
  let ready = databaseConfigured();
  const user = await currentSession(raw).catch(() => { ready=false; return null; });
  const account = {
    ready, smsReady:smsConfigured(), username:user?.username,
    phoneLinked:user?.phoneLinked, id:user?.id,
  };
  return <FamilyApp {...initial} previewOnly={!user} account={account}/>;
}
