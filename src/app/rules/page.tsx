import type { Metadata } from 'next';
import Link from 'next/link';
import { Text } from '@/ui/Text';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Rules' };
export default function Page() { const who = process.env.OPERATOR_NAME, mail = process.env.CONTACT_EMAIL; return <Text title="Rules" colour="orange" lead="The rules for using Yebehu." items={[
  ['Cowries are for play', 'Cowries have no money value. They can’t be bought, sold, given away for money, cashed in or swapped for prizes. There are no deposits and no payouts. If anyone offers you money for cowries, it isn’t us.'],
  ['Who can play', 'People of 18 and over, one account each. Keep your password to yourself.'],
  ['How a question ends', <><p key="a">By its written rules and its named source. If the wording and the headline differ, the wording wins. If something happens that the wording didn’t foresee, we go by the closest fair reading, or cancel the question and give everyone back what they paid.</p><p key="b">You can challenge a result until the time shown on it. After that it’s final. <Link className="link" href="/fair">How that works</Link></p></>],
  ['What you must not do', <ul key="u" className="gap" style={{ gap: 6 }}><li>Trade when you already know the answer or can decide it.</li><li>Run more than one account, or trade back and forth with a friend to move a price.</li><li>Post anyone’s private details, threats, hate or lies about a real person.</li><li>Try to break in, or hammer the site with a program. Use the <Link className="link" href="/developers">key we give you</Link>.</li></ul>],
  ['What we may do', 'Pause a question, cancel one that turns out to be broken, hide a message, or stop an account that breaks these rules. We say why, and it goes in the log.'],
  ['What a price is', 'What players think, no more. It isn’t advice, a poll or a promise. Don’t bet real money, vote or make a business decision on it.'],
  ['If the site fails', 'We look after the site with care, but it can be slow, wrong or offline, and play cowries lost that way have no money value.'],
  ['Who runs it', who ? `${who}.${mail ? ` Write to ${mail}.` : ''}` : 'The owner’s name and an address to write to are being added here.']]} />; }
