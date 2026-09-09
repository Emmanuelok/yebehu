const vercel = process.env.NEXT_PUBLIC_DEPLOYMENT_TARGET === 'vercel';
export const signInLabel = vercel ? 'Continue securely' : 'Continue with ChatGPT';
function relative(value: string) {
  try { const url = new URL(value, 'https://app.local'); return value.startsWith('/') && url.origin === 'https://app.local' && !/^\/(?:api\/auth|signin)(?:\/|$)/.test(url.pathname) ? url.pathname + url.search + url.hash : '/'; }
  catch { return '/'; }
}
export function signInPath(returnTo = '/') { return vercel ? '/signin?callbackUrl=' + encodeURIComponent(relative(returnTo)) : '/signin-with-chatgpt?return_to=' + encodeURIComponent(relative(returnTo)); }
export function signOutPath(returnTo = '/') { return vercel ? '/api/auth/signout?callbackUrl=' + encodeURIComponent(relative(returnTo)) : '/signout-with-chatgpt?return_to=' + encodeURIComponent(relative(returnTo)); }
