import type { Metadata } from 'next';
import './globals.css';
import './upgrade.css';
import './exchange.css';
import './refinement.css';
import './workspace.css';
import './intelligence.css';
import './signin.css';
import {Platform} from './platform';
import {initialState} from '@/lib/initial';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:{default:'Yɛbɛhu — Ghana. What happens next?',template:'%s · Yɛbɛhu'},description:'A Ghanaian perspective on what happens next. Explore 17 topics, compare Ghana-focused markets, and build your record with free forecasts and virtual-credit practice trading.',icons:{icon:'/favicon.svg',shortcut:'/favicon.svg'}};
export default async function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body><Platform initial={await initialState()}>{children}</Platform></body></html>}
