// Keep the bearer secret in the fragment. Previews, referrers and server
// access logs only see the generic landing page. Preserve all 128 bits.
export function invitationHref(origin: string, token: string) {
  if (!/^[a-f0-9]{32}$/i.test(token)) throw Error('초대 링크를 만들지 못했어요.');
  const bytes = token.match(/../g)!.map(pair => parseInt(pair, 16));
  const encoded = btoa(String.fromCharCode(...bytes)).slice(0, 22)
    .replaceAll('+', '-').replaceAll('/', '_');
  return new URL('/?join=1#' + encoded, origin).href;
}

export function readInvitation(text: string, origin: string) {
  // Old invitations keep working for their original fifteen minutes.
  const raw = text.trim();
  const legacy = raw.replaceAll('-', '');
  if (/^[a-f0-9]{32}$/i.test(legacy)) return legacy.toLowerCase();
  try {
    const url = new URL(raw);
    if (url.origin !== origin || url.username || url.password || url.pathname !== '/' ||
        url.searchParams.get('join') !== '1' || !/^#[\w-]{22}$/.test(url.hash)) return '';
    const binary = atob(url.hash.slice(1).replaceAll('-', '+').replaceAll('_', '/') + '==');
    const token = Array.from(binary, b => b.charCodeAt(0).toString(16).padStart(2,'0')).join('');
    return new URL(invitationHref(origin, token)).hash === url.hash ? token : '';
  } catch { return ''; }
}

export type FamilyInvitation = { id:string; label:string; connected:number; expires:number };
export type InviteResult = {
  token?:string; invitationId?:string; expires?:number; familyName?:string;
  joined?:boolean; links?:FamilyInvitation[]; error?:string; code?:string; ok?:boolean;
};
export async function invitationRequest(
  action:'preview'|'invite'|'list'|'remove'|'join'|'leave',
  values:{ code?:string; label?:string; id?:string; expectedUserId?:string },
  signal?:AbortSignal,
) {
  const response = await fetch('/api/family-link', {
    method:'POST', body:JSON.stringify({action,...values}),
    headers:{'Content-Type':'application/json'}, signal, credentials:'same-origin', cache:'no-store',
  });
  const data:InviteResult = await response.json();
  if (!response.ok && !data.error) throw Error('초대 정보를 불러올 수 없어요.');
  return data;
}
