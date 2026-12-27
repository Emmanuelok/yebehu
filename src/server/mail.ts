// Built and switched off: it needs a sender the owner adds (MAIL_FROM and RESEND_API_KEY).
export const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
export async function mail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailReady() || to.endsWith('.invalid')) return false;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to, subject, text }) });
  return r.ok;
}
