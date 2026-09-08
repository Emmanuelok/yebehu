/** Runtime bindings supplied by Sites in Cloudflare Workers. */
declare module 'cloudflare:workers' {
  export const env: {
    DB: import('./lib/server').Database;
    ADMIN_EMAILS?: string;
    [key:string]: unknown;
  };
}
interface Fetcher {fetch(request:Request|string):Promise<Response>}
type D1Database=import('./lib/server').Database;
