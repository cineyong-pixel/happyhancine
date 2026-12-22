// Next.js has no Sites identity gateway, D1 database or R2 bucket.
// Keep these bindings absent so the server cannot accept or persist family data.
export const env: Cloudflare.Env = {};
