// Native Next.js uses the account session and PostgreSQL, never Sites headers.
// D1 and R2 are available only when built for Cloudflare Workers.
export const env: Cloudflare.Env = {};
