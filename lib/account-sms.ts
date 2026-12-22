import { createHmac } from 'node:crypto';

export function smsConfigured() {
  return /^AC[\da-f]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID ?? '') &&
    /^VA[\da-f]{32}$/i.test(process.env.TWILIO_VERIFY_SERVICE_SID ?? '') &&
    Boolean(process.env.TWILIO_AUTH_TOKEN) && (process.env.MOAJIP_PHONE_KEY?.length ?? 0) >= 32;
}

// Only the keyed digest is retained. The submitted number goes directly to Verify.
export function phoneDigest(phone: string) {
  const key = process.env.MOAJIP_PHONE_KEY;
  if (!key || key.length < 32) throw new Error('Missing recovery key');
  return createHmac('sha256', key).update(phone).digest('hex');
}

async function verifyApi(path: 'Verifications' | 'VerificationCheck', fields: Record<string,string>) {
  if (!smsConfigured()) throw new Error('SMS unavailable');
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  const auth = Buffer.from(TWILIO_ACCOUNT_SID + ':' + TWILIO_AUTH_TOKEN).toString('base64');
  const res = await fetch('https://verify.twilio.com/v2/Services/' + TWILIO_VERIFY_SERVICE_SID + '/' + path, {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });
  if (!res.ok) {
    if (path === 'VerificationCheck' && [400,404].includes(res.status)) return null;
    throw new Error('SMS unavailable');
  }
  return await res.json() as { sid: string; status: string };
}

export async function sendCode(phone: string): Promise<string> {
  const result = await verifyApi('Verifications', { To: phone, Channel: 'sms', Locale: 'ko' });
  if (result?.status !== 'pending' || !/^VE[\da-f]{32}$/i.test(result.sid)) throw new Error('SMS unavailable');
  return result.sid;
}

export async function checkCode(sid: string, code: string): Promise<boolean> {
  const result = await verifyApi('VerificationCheck', { VerificationSid: sid, Code: code });
  return result?.status === 'approved' && result.sid === sid;
}
