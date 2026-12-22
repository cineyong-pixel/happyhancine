/** Client-safe contract for the anonymous encouragement porch. */
export const PRESET_POSTCARDS = [
  { id: 'held-on', text: '오늘도 잘 버텼어요.', emoji: '🌷', tone: 'peach' },
  { id: 'good-news', text: '좋은 소식이 오길 바라요.', emoji: '🍀', tone: 'mint' },
  { id: 'take-a-breath', text: '잠깐 쉬어가도 괜찮아요.', emoji: '☁️', tone: 'sky' },
  { id: 'little-step', text: '작은 한 걸음도 충분히 멋져요.', emoji: '🌱', tone: 'mint' },
  { id: 'cheering-you', text: '오늘의 당신을 응원해요.', emoji: '✨', tone: 'lilac' },
  { id: 'warm-moment', text: '따뜻한 순간이 찾아오길 바라요.', emoji: '☀️', tone: 'peach' },
] as const satisfies readonly { id: string; text: string; emoji: string; tone: 'peach' | 'mint' | 'lilac' | 'sky' }[];

export interface PorchLight {
  id: string;
  targetId: string;
  createdAt: string;
  expiresAt: string;
  closedAt: string | null;
  status: 'on' | 'off' | 'expired';
}
export interface Postcard {
  id: string;
  lightId: string;
  targetId: string;
  messageId: string;
  createdAt: string;
  seenAt: string | null;
}
export interface PublicPorchResponse {
  lights: { id: string }[];
  sentLightIds: string[];
  remainingToday: number;
}
export interface PrivatePorchResponse {
  lights: PorchLight[];
  cards: Postcard[];
  unreadCount: number;
  serverTime: string;
}
