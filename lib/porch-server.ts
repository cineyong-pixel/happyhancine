import { env } from 'cloudflare:workers';
import { getFamilyUser } from '@/app/chatgpt-auth';
import { z } from 'zod';
import { boundedBody, checkOrigin, privateHeaders } from './api-utils';
import { koreaDate } from './data';
import { PRESET_POSTCARDS, type PorchLight, type Postcard } from './porch';

export const PORCH_COOKIE = '__Host-moajip-porch';
export const DAY_MS = 24 * 60 * 60 * 1000;
export const DAILY_SEND_LIMIT = 10;
export const LIGHT_CARD_LIMIT = 50;
export const opaqueIdSchema = z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);
export const presetIds = new Set<string>(PRESET_POSTCARDS.map(item => item.id));

export class PorchError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}
export function porchJson(data: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({ ...privateHeaders, Vary: 'Cookie, oai-authenticated-user-id' });
  if (cookie) headers.set('Set-Cookie', cookie);
  return Response.json(data, { status, headers });
}
export function porchFailure(error: unknown): Response {
  if (error instanceof PorchError) return porchJson({ error: error.message, ...(error.code ? { code: error.code } : {}) }, error.status);
  return porchJson({ error: '현관을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', code: 'PORCH_UNAVAILABLE' }, 503);
}
export function postgresPorch() { return !env.DB; }
export function porchDb(): D1Database {
  if (!env.DB) throw new PorchError('현관을 준비하고 있어요. 잠시 후 다시 만나요.', 503, 'PORCH_UNAVAILABLE');
  return env.DB;
}
export async function porchOwner() {
  const user = await getFamilyUser();
  if (!user) throw new PorchError('내 응원등과 도착한 카드는 로그인 후 볼 수 있어요.', 401, 'SIGN_IN_REQUIRED');
  return user;
}
export async function optionalPorchOwner() { return getFamilyUser(); }

/** Unsafe methods require a browser same-origin request, never a cross-site form. */
export function requirePorchOrigin(request: Request, postcard = false): void {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || !checkOrigin(request) || (site && site !== 'same-origin')) {
    throw new PorchError('모아집 현관에서 다시 시도해 주세요.', 403, 'SAME_ORIGIN_REQUIRED');
  }
  if (postcard && request.headers.get('x-moajip-intent') !== 'postcard') {
    throw new PorchError('모아집 현관에서 카드를 골라 주세요.', 403, 'INTENT_REQUIRED');
  }
}
export async function readPorchJson(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new PorchError('요청 형식을 확인해 주세요.', 400, 'INVALID_REQUEST');
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedBody(request, 32768)));
  } catch {
    throw new PorchError('요청 내용을 확인해 주세요.', 400, 'INVALID_REQUEST');
  }
}
export async function hashPorchSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
export function secretFromCookie(request: Request): string | null {
  const cookies = request.headers.get('cookie') ?? '';
  const entries = cookies.split(';').map(part => part.trim()).filter(part => part.startsWith(`${PORCH_COOKIE}=`));
  // Reject duplicate capability cookies instead of choosing an ambiguous value.
  if (entries.length !== 1) return null;
  const value = entries[0].slice(PORCH_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export async function visitorSession(db: D1Database, request: Request, issue = false, now = new Date()): Promise<{ hash: string; cookie?: string }> {
  const secret = secretFromCookie(request);
  const nowText = now.toISOString();
  if (secret) {
    const hash = await hashPorchSecret(secret);
    const exists = await db.prepare('SELECT token_hash FROM porch_visitors WHERE token_hash = ? AND expires_at > ?').bind(hash, nowText).first();
    if (exists) return { hash };
  }
  if (!issue) throw new PorchError('현관을 새로 열고 다시 카드를 보내 주세요.', 403, 'VISITOR_SESSION_REQUIRED');
  const { hash, cookie } = await newVisitor();
  await db.prepare('INSERT INTO porch_visitors (token_hash, created_at, expires_at) VALUES (?, ?, ?)').bind(hash, nowText, new Date(now.getTime() + DAY_MS).toISOString()).run();
  return { hash, cookie };
}
export async function newVisitor() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const nextSecret = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const hash = await hashPorchSecret(nextSecret);
  return { hash, cookie: `${PORCH_COOKIE}=${nextSecret}; Path=/; Max-Age=86400; HttpOnly; Secure; SameSite=Strict` };
}
export function koreaDayBounds(now = new Date()): { start: string; end: string } {
  const start = new Date(`${koreaDate(now)}T00:00:00+09:00`);
  return { start: start.toISOString(), end: new Date(start.getTime() + DAY_MS).toISOString() };
}
export async function remainingForVisitor(db: D1Database, hash: string, now = new Date()): Promise<number> {
  const { start, end } = koreaDayBounds(now);
  const row = await db.prepare('SELECT COUNT(*) AS total FROM porch_postcards WHERE visitor_hash = ? AND created_at >= ? AND created_at < ?').bind(hash, start, end).first<{ total: number }>();
  return Math.max(0, DAILY_SEND_LIMIT - Number(row?.total ?? 0));
}
export interface LightRow { id: string; owner_id: string; target_id: string; created_at: string; expires_at: string; closed_at: string | null; }
export function privateLight(row: LightRow, now = new Date().toISOString()): PorchLight {
  const status = row.closed_at && row.closed_at < row.expires_at ? 'off' : row.expires_at <= now ? 'expired' : row.closed_at ? 'off' : 'on';
  return { id: row.id, targetId: row.target_id, createdAt: row.created_at, expiresAt: row.expires_at, closedAt: row.closed_at, status };
}
export interface CardRow { id: string; light_id: string; target_id: string; message_id: string; created_at: string; seen_at: string | null; }
export function privateCard(row: CardRow): Postcard {
  return { id: row.id, lightId: row.light_id, targetId: row.target_id, messageId: row.message_id, createdAt: row.created_at, seenAt: row.seen_at };
}
