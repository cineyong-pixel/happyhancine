import { handleAccount } from '@/lib/account-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  return handleAccount(request);
}
