import type { Metadata } from 'next';
import Link from 'next/link';
import { Text } from '@/ui/Text';
import { aiReady } from '@/server/ai';
import { mailReady } from '@/server/mail';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Privacy' };
export default function Page() { const who = process.env.OPERATOR_NAME, mail = process.env.CONTACT_EMAIL; return <Text title="Privacy" colour="sky" lead="What we keep about you, why we keep it, and how to remove it." items={[
  ['What we keep', <ul key="u" className="gap" style={{ gap: 6 }}><li><b>Your account:</b> name, e-mail and a scrambled form of your password. If you use a fingerprint or face, that stays on your phone; we get only a key.</li><li><b>What you add:</b> town, school, a line about you, a picture. All optional. We strip out where and when a photo was taken.</li><li><b>What you do:</b> trades, numbers, messages, duels and the stands you join.</li><li><b>Each sign-in:</b> the time, the kind of browser and the internet address, to spot someone else getting in.</li></ul>],
  ['What others see', <><p key="a">Your username, seat, shirt, picture, town, school and how your predictions turned out. Not your e-mail, and not what you hold. People in your own stands can see how many members hold each side.</p><p key="b"><Link className="link" href="/settings">Hide your page</Link> any time.</p></>],
  ['Who else handles it', `The site and its files sit on Railway’s computers, outside Ghana.${mailReady() ? ' E-mail is sent through Resend.' : ''}${aiReady() ? ' If you ask the helper something, your words and the question go to Anthropic to be answered.' : ''} We don’t sell anything about you, and there are no adverts or trackers.`],
  ['Cookies', 'We use one cookie, to keep you signed in.'],
  ['How long', 'As long as you have an account. Notices go after four months. When you close your account, your details go. Trades stay in the books without your name, because someone else was on the other side.'],
  ['Your rights', <><p key="a">Ghana’s Data Protection Act lets you see, correct and remove what’s kept about you. You can <a className="link" href="/export/cowries.csv">download your cowries</a>, <Link className="link" href="/settings">change your details</Link> and <Link className="link" href="/settings?tab=leave">close your account</Link> yourself.</p></>],
  ['Who to ask', who ? `${who}.${mail ? ` Write to ${mail}.` : ''}` : 'The owner’s name and an address to write to are being added here.']]} />; }
