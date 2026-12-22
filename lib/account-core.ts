import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { databaseConfigured, query } from './account-db';
import { smsConfigured, phoneDigest, sendCode, checkCode } from './account-sms';
import { boundedBody, checkOrigin, json } from './api-utils';

const secure = process.env.NODE_ENV === 'production';
const prefix = secure ? '__Host-moa-' : 'moa-';
const lifetime = 7 * 86400;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const fail = (error:string, status = 400) => json({error},status);
const denied = () => fail('아이디 또는 비밀번호를 확인해 주세요.',401);
const expired = () => fail('인증번호를 확인하거나 새로 받아 주세요.',400);
type User = { id:string; username:string; auth_version:number; phoneLinked:boolean };
type Credentials = User & { password_hash:string };
type Kind = 'session' | 'challenge' | 'reset';
export function cookieToken(header:string | null, kind:Kind) {
  const name = prefix + kind + '=';
  const value = header?.split(';').map(v => v.trim()).find(v=>v.startsWith(name))?.slice(name.length);
  return value && /^[\w-]{43}$/.test(value) ? value : '';
}
function setToken(res:Response, kind:Kind, value='', seconds=0) {
  res.headers.append('Set-Cookie', prefix + kind + '=' + value +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds + (secure ? '; Secure' : ''));
}
function signedOut() {
  const res = json({ok:true});
  for(const kind of ['session','challenge','reset'] as const) setToken(res,kind);
  return res;
}

// A guest has at most one invitation. Resolve it with the session in one
// round trip. Every privileged operation still rechecks membership.
type SessionUser = User & { familyOwner:string; familyScope:string };
export async function currentSession(raw:string): Promise<SessionUser|null> {
  if (!raw || !databaseConfigured()) return null;
  const [user] = await query<SessionUser>(
    `SELECT u.id,u.username,u.auth_version,u.phone_digest IS NOT NULL AS "phoneLinked",
            COALESCE(i.owner,u.id) AS "familyOwner",
            CASE WHEN i.id IS NULL THEN u.id::text ELSE u.id::text || ':' || i.id::text END AS "familyScope"
     FROM moajip.sessions s JOIN moajip.users u ON u.id=s.user_id
     LEFT JOIN moajip.family_invitations i ON i.guest=u.id
     WHERE s.digest=$1 AND s.expires_at>now() AND s.auth_version=u.auth_version`, [digest(raw)]);
  return user ?? null;
}

// Versioned encoding allows a future cost upgrade without changing existing logins.
function derive(password:string, salt:string) {
  return new Promise<Buffer>((resolve,reject) =>
    scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},
      (err,bytes) => err ? reject(err) : resolve(bytes)));
}
async function encode(password:string) {
  const salt = randomBytes(16).toString('hex');
  return 'scrypt-v1:' + salt + ':' + (await derive(password,salt)).toString('hex');
}
async function matches(password:string, encoded?:string) {
  const [version,salt,hash] = (encoded ?? '').split(':');
  const bytes = await derive(password,salt || '0'.repeat(32));
  const stored = Buffer.from(hash || '00'.repeat(64),'hex');
  return stored.length===bytes.length && timingSafeEqual(stored,bytes) && version==='scrypt-v1';
}
function validPassword(value:unknown): value is string {
  return typeof value === 'string' && value.length >= 10 && value.length <= 128 && !!value.trim();
}

class Throttled extends Error {}
async function limit(key:string, maximum:number, seconds:number) {
  const rows = await query(
    `INSERT INTO moajip.limits AS l(key,hits,expires_at) VALUES($1,1,now()+$2::integer*interval '1 second')
     ON CONFLICT (key) DO UPDATE SET
      hits=CASE WHEN l.expires_at<=now() THEN 1 ELSE l.hits+1 END,
      expires_at=CASE WHEN l.expires_at<=now() THEN excluded.expires_at ELSE l.expires_at END
     WHERE l.expires_at<=now() OR l.hits<$3 RETURNING hits`,[digest(key),seconds,maximum]);
  if (!rows.length) throw new Throttled();
}
async function prune() {
  await query(`WITH a AS (DELETE FROM moajip.limits WHERE expires_at<now()),
    b AS (DELETE FROM moajip.challenges WHERE expires_at<now())
    DELETE FROM moajip.sessions WHERE expires_at<now()`);
}

type Input = Record<string,unknown>;
async function authenticate(input:Input, ip:string, previous:string) {
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_]{4,24}$/.test(username) || !validPassword(input.password))
    return fail('아이디는 영문·숫자·밑줄 4~24자, 비밀번호는 10~128자로 입력해 주세요.');
  const signup = input.action==='signup';
  await limit('auth:'+ip,30,900);
  if(signup) await limit('new:'+ip,8,3600);
  else await limit('login:'+username,10,900);

  const raw = token();
  if(signup) {
    // The user and the first session are created together or not at all.
    const created = await query(`WITH created AS (
      INSERT INTO moajip.users(username,password_hash) VALUES ($1,$2)
      ON CONFLICT(username) DO NOTHING RETURNING id,auth_version)
      INSERT INTO moajip.sessions(digest,user_id,auth_version,expires_at)
      SELECT $3,id,auth_version,now()+interval '7 days' FROM created RETURNING user_id`,
      [username,await encode(input.password),digest(raw)]);
    if (!created.length) return fail('이미 사용 중인 아이디예요. 다른 아이디를 골라 주세요.',409);
  } else {
    const [user] = await query<Credentials>(
      'SELECT id,auth_version,password_hash FROM moajip.users WHERE username=$1',[username]);
    if (!(await matches(input.password,user?.password_hash)) || !user) return denied();
    const added = await query(`INSERT INTO moajip.sessions(digest,user_id,auth_version,expires_at)
      SELECT $1,id,auth_version,now()+interval '7 days' FROM moajip.users
      WHERE id=$2 AND auth_version=$3 RETURNING user_id`,[digest(raw),user.id,user.auth_version]);
    if(!added.length) return denied();
    await query('DELETE FROM moajip.limits WHERE key=$1',[digest('login:'+username)]);
  }
  if(previous) await query('DELETE FROM moajip.sessions WHERE digest=$1',[digest(previous)]);
  const res = json({ok:true});
  setToken(res,'session',raw,lifetime);
  setToken(res,'challenge');
  setToken(res,'reset');
  return res;
}

async function send(input:Input, ip:string, session:string, phone:string) {
  const link = input.purpose==='link';
  const fingerprint = phoneDigest(phone);
  await limit('sms:'+ip,10,3600);
  let user:User|undefined;
  if (link) {
    const current = await currentSession(session);
    if (!current || !validPassword(input.password)) return denied();
    await limit('confirm:'+current.id,6,900);
    const [account] = await query<Credentials>(
      'SELECT id,auth_version,password_hash FROM moajip.users WHERE id=$1 AND auth_version=$2',
      [current.id,current.auth_version]);
    if (!(await matches(input.password,account?.password_hash)) || !account) return denied();
    user=account;
  } else {
    [user] = await query<User>('SELECT id,auth_version FROM moajip.users WHERE phone_digest=$1',[fingerprint]);
  }
  await limit('sms-wait:'+fingerprint,1,60);
  await limit('sms-day:'+fingerprint,5,86400);
  const challenge = token();
  const res = json({ok:true});
  setToken(res,'challenge',challenge,300);
  setToken(res,'reset');
  // Use the same response and an opaque cookie for an unregistered phone.
  if (!user) return res;
  const sid = await sendCode(phone);
  await query(`INSERT INTO moajip.challenges
    (digest,purpose,user_id,auth_version,phone_digest,session_digest,verification_sid,expires_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,now()+interval '5 minutes')`,
    [digest(challenge),link?'link':'recover',user.id,user.auth_version,fingerprint,link?digest(session):null,sid]);
  return res;
}

async function verify(input:Input, ip:string, session:string, phone:string, challenge:string) {
  if (!challenge || typeof input.code!=='string' || !/^\d{6}$/.test(input.code)) return expired();
  await limit('checks:'+ip,30,900);
  const link = input.purpose==='link';
  const fingerprint = phoneDigest(phone);
  const [row] = await query<{verification_sid:string}>(
    `UPDATE moajip.challenges c SET attempts=attempts+1
     WHERE digest=$1 AND purpose=$2 AND phone_digest=$3 AND expires_at>now() AND attempts<5
       AND (session_digest IS NULL OR EXISTS (
          SELECT 1 FROM moajip.sessions s WHERE s.digest=$4 AND s.digest=c.session_digest
            AND s.user_id=c.user_id AND s.expires_at>now() AND s.auth_version=c.auth_version))
     RETURNING verification_sid`,[digest(challenge),link?'link':'recover',fingerprint,digest(session)]);
  if (!row || !(await checkCode(row.verification_sid,input.code))) return expired();
  const consume = `DELETE FROM moajip.challenges WHERE digest=$1 AND expires_at>now() RETURNING *`;
  if (link) {
    try {
      const updated = await query(`WITH verified AS (${consume})
        UPDATE moajip.users u SET phone_digest=v.phone_digest,phone_verified_at=now(),auth_version=u.auth_version+1
        FROM verified v WHERE u.id=v.user_id AND u.auth_version=v.auth_version AND v.session_digest=$2
        RETURNING u.id,u.auth_version`,[digest(challenge),digest(session)]);
      if (!updated.length) return expired();
      // A changed phone invalidates older recovery tickets and other sessions.
      const renewed = await query(`UPDATE moajip.sessions SET auth_version=$1
        WHERE digest=$2 AND expires_at>now() RETURNING user_id`,
        [Number(updated[0].auth_version),digest(session)]);
      return renewed.length ? json({ok:true}) : fail('다시 로그인해 주세요.',401);
    } catch (err) {
      if ((err as {code?:string}).code==='23505') return fail('이미 다른 계정에 연결한 번호예요.',409);
      throw err;
    }
  }
  const ticket = token();
  const [result] = await query<{username:string}>(`WITH verified AS (${consume}), saved AS (
    INSERT INTO moajip.challenges(digest,purpose,user_id,auth_version,phone_digest,expires_at)
    SELECT $2,'reset',u.id,u.auth_version,u.phone_digest,now()+interval '5 minutes'
    FROM verified v JOIN moajip.users u ON u.id=v.user_id
    WHERE v.auth_version=u.auth_version AND v.phone_digest=u.phone_digest RETURNING user_id)
    SELECT username FROM moajip.users JOIN saved ON id=user_id`,[digest(challenge),digest(ticket)]);
  if(!result) return expired();
  const res=json({ok:true,username:result.username});
  setToken(res,'challenge');
  setToken(res,'reset',ticket,300);
  return res;
}

async function reset(password:unknown, raw:string, ip:string) {
  if (!raw || !validPassword(password)) return expired();
  await limit('reset:'+ip,10,900);
  const [updated] = await query(`WITH verified AS (
    DELETE FROM moajip.challenges WHERE digest=$1 AND purpose='reset' AND expires_at>now() RETURNING *
    ), changed AS (
      UPDATE moajip.users u SET password_hash=$2,auth_version=u.auth_version+1
      FROM verified v WHERE u.id=v.user_id AND u.auth_version=v.auth_version
        AND u.phone_digest=v.phone_digest RETURNING u.id
    ), revoked AS (DELETE FROM moajip.sessions WHERE user_id IN (SELECT id FROM changed))
    SELECT id FROM changed`,[digest(raw),await encode(password)]);
  return updated ? signedOut() : expired();
}

// Limit production diagnostics to stable support codes. Never log the error
// object, SQL, phone, password, request payload or connection URL.
function serviceFailure(error:unknown) {
  const {code, message}=error instanceof Error ? error as Error & {code?:string} : {code:'',message:''};
  const kinds = [
    ['01', /SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|self.signed|unable to verify/i],
    ['02', /CERT_|TLS_|SSL_/],
    ['03', /CONNECT_TIMEOUT|ETIMEDOUT|timeout/i],
    ['04', /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ECONNRESET|ENETUNREACH/],
    ['05', /28P01|password authentication failed|invalid password|authentication failed/i],
    ['06', /tenant or user not found|user not found|tenant not found/i],
    ['07', /42501|permission denied/i],
    ['08', /ERR_INVALID_URL|Invalid database configuration/],
    ['09', /42P01|42703|does not exist/i],
    ['10', /SMS unavailable/],
    ['11', /CONNECTION_CLOSED|connection terminated|connection closed/i],
    ['12', /XX000|XXS00|28[0-9]{3}/],
  ] as const;
  const ref = kinds.find(([,pattern])=>pattern.test((code??'')+' '+message))?.[0]??'00';
  console.error('Moajip account service',ref,code && /^[A-Z0-9_]{3,52}$/.test(code)?code:'UNKNOWN');
  return fail('지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요. (M'+ref+')',503);
}

export async function handleAccount(request:Request): Promise<Response> {
  if (!checkOrigin(request) || !request.headers.get('origin') ||
      request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')
    return fail('모아집에서 다시 시도해 주세요.',403);
  let input:Input;
  try {
    input=JSON.parse(new TextDecoder().decode(await boundedBody(request,2048)));
    if (!input || typeof input!=='object' || Array.isArray(input)) throw new Error();
  } catch { return fail('입력 내용을 확인해 주세요.'); }
  const cookies = request.headers.get('cookie');
  const session=cookieToken(cookies,'session');
  const ip = process.env.VERCEL==='1'
    ? (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'anonymous').split(',')[0].trim()
    : 'local';
  try {
    if(input.action==='logout') {
      if(session && databaseConfigured()) await query('DELETE FROM moajip.sessions WHERE digest=$1',[digest(session)]);
      return signedOut();
    }
    if (!databaseConfigured()) return fail('계정 저장소를 연결하고 있어요. 잠시 후 다시 시도해 주세요.',503);
    if (Math.random()<0.02) await prune();
    if (input.action==='signup'||input.action==='login') return await authenticate(input,ip,session);
    if (input.action==='reset') return await reset(input.password,cookieToken(cookies,'reset'),ip);
    if ((input.action==='send'||input.action==='verify') && (input.purpose==='link'||input.purpose==='recover')) {
      if (!smsConfigured()) return fail('문자 인증을 준비하고 있어요. 지금은 이용할 수 없어요.',503);
      const number=typeof input.phone==='string'?input.phone.replace(/[ -]/g,''):'';
      if(!/^010\d{8}$/.test(number)) return fail('휴대폰 번호를 확인해 주세요.');
      const phone='+82'+number.slice(1);
      return input.action==='send' ? await send(input,ip,session,phone)
        : await verify(input,ip,session,phone,cookieToken(cookies,'challenge'));
    }
    return fail('요청을 확인해 주세요.');
  } catch(err) {
    if (err instanceof Throttled) return fail('시도 횟수가 많아요. 잠시 후 다시 시도해 주세요.',429);
    return serviceFailure(err);
  }
}
