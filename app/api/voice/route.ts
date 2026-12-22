import {env} from 'cloudflare:workers';
import {getFamilyUser} from '../../chatgpt-auth';
import {boundedBody,checkOrigin,ownerPrefix,json} from '@/lib/api-utils';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const user=await getFamilyUser();
 if(!user)return json({error:'로그인해 주세요.'},401);
 if(!checkOrigin(request))return json({error:'다시 시도해 주세요.'},403);
 try{
 const type=request.headers.get('content-type')||'';
 const data=await boundedBody(request,1048576+65536);
 const form=await new Response(data,{headers:{'content-type':type}}).formData();
 const file=form.get('file');
 if(!(file instanceof File)||file.size>1048576||file.size<12)throw Error();
 const buf=new Uint8Array(await file.arrayBuffer());
 const mime=buf[0]===0x1a&&buf[1]===0x45&&buf[2]===0xdf&&buf[3]===0xa3?'audio/webm':new TextDecoder().decode(buf.slice(4,8))==='ftyp'?'audio/mp4':'';
 if(!mime||!file.type.startsWith('audio/'))throw Error();
 if(!env.DB)return (await import('@/lib/family-media')).uploadMedia(request,user,'voice',mime,buf);
 const id=crypto.randomUUID();
 await env.BUCKET!.put('voice/'+await ownerPrefix(user.userId)+'/'+id,buf,{httpMetadata:{contentType:mime}});
 return json({id,url:'/api/voice/'+id},201)
 }catch{return json({error:'1MB 이하의 짧은 목소리를 다시 녹음해 주세요.'},400)}
}
