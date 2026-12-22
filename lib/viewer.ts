import type { Member } from './types';

// "all" is a real choice, not a missing member. Preferences are per device and
// per household membership. They never confer access to a family or its files.
export function restoreViewer(members: Member[], saved: string | null, fallback?: string) {
  if (saved === 'all' || members.some(m => m.id === saved)) return saved!;
  if (saved) return 'all';
  return fallback ?? members.find(m => m.role === 'child')?.id ?? 'all';
}

export function readChoice(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function rememberChoice(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The in-memory choice still works. */ }
}
