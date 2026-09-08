'use client';
import Link from 'next/link';
import {RefreshCw,ArrowLeft,TriangleAlert} from 'lucide-react';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){
 return <main className="page"><section className="recoverable-page panel" role="alert"><TriangleAlert size={30}/><h1>This page couldn’t load.</h1><p>Your saved forecasts and confirmed transactions remain in your account. Retry the page, or return to the markets.</p><div><button className="btn btn-green" onClick={reset}><RefreshCw size={17}/>Try again</button><Link href="/" className="btn btn-outline"><ArrowLeft size={17}/>Markets</Link></div></section></main>;
}
