import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../../chatgpt-auth';
import {checkOrigin, json, boundedBody,ownerPrefix} from '@/lib/api-utils';
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const user=await getChatGPTUser();
 if(!user)return json({error:'로그인 후 이용해 주세요.'},401);
 if(!checkOrigin(request)||!request.headers.get('content-type')?.includes('application/json'))return json({error:'올바른 요청이 아니에요.'},403);
 const db=env.DB,me=user.userId;
 try{
 const {action,id,code,label}=JSON.parse(new TextDecoder().decode(await boundedBody(request,2048)));
 if(!db){
  try{return await (await import('@/lib/account-family')).familyAction(me,{action,id,code,label})}
  catch{return json({error:'잠시 후 다시 시도해 주세요.'},503)}
 }
 const linked=await db.prepare('SELECT id FROM family_invitations WHERE guest=?').bind(me).first();
 if(action==='leave'){
  await db.prepare('DELETE FROM family_invitations WHERE guest=?').bind(me).run();
  return json({ok:true});
 }
 if(linked)return action==='list'?json({joined:true,links:[]}):json({error:'현재 공유 중인 집에서 나간 뒤 다시 시도해 주세요.'},409);
 const now=Date.now();let token='';
 if(action==='invite'){
  if(typeof label!=='string'||!label.trim()||label.length>32)return json({error:'가족 이름을 적어 주세요.'},400);
  token=crypto.randomUUID().replaceAll('-','');
  await db.prepare('DELETE FROM family_invitations WHERE owner=? AND guest IS NULL AND expires<=?').bind(me,now).run();
  const added=await db.prepare('INSERT INTO family_invitations(id,owner,digest,expires,label) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM family_states WHERE user_id=?) AND (SELECT count(*) FROM family_invitations WHERE owner=?)<16').bind(crypto.randomUUID(),me,await ownerPrefix(token),now+900000,label.trim(),me,me).run();
  if(!added.meta.changes)return json({error:'우리집을 먼저 만들고 초대는 16명까지 해주세요.'},409);
 }else if(action==='join'){
  if(typeof code!=='string'||!/^[0-9a-f]{32}$/i.test(code))return json({error:'코드를 다시 확인해 주세요.'},400);
  const result=await db.prepare('UPDATE family_invitations SET guest=? WHERE digest=? AND guest IS NULL AND owner<>? AND expires>? AND NOT EXISTS(SELECT 1 FROM family_invitations WHERE guest=?)').bind(me,await ownerPrefix(code.toLowerCase()),me,now,me).run();
  return result.meta.changes===1?json({ok:true}):json({error:'초대가 만료되었거나 사용할 수 없는 코드예요.'},409);
 }else if(action==='remove'&&typeof id==='string'){
  await db.prepare('DELETE FROM family_invitations WHERE id=? AND owner=?').bind(id,me).run()
 }else if(action!=='list')return json({error:'요청을 확인해 주세요.'},400);
 const links=await db.prepare('SELECT id,label,expires,guest IS NOT NULL AS connected FROM family_invitations WHERE owner=? AND (guest IS NOT NULL OR expires>?) ORDER BY expires DESC').bind(me,now).all();
 return json({links:links.results,joined:false,token});
 }catch{return json({error:'연결을 확인하고 다시 시도해 주세요.'},400)}
}
