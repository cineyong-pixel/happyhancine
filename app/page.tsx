import { env } from 'cloudflare:workers';
import FamilyApp from './components/FamilyApp';
export const dynamic = 'force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<{view?:string;section?:string}>}){
  const params=await searchParams;
  return <FamilyApp previewOnly={!env.DB} initialView={params?.view} initialSection={params?.section}/>;
}
