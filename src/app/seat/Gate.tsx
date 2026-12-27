'use client';
import Link from 'next/link';
import { SeatView } from '@/ui/SeatView';
import { useMe } from '@/ui/me';
export function Gate() { const { enter } = useMe(); return <SeatView words="AKWAABA" row={12} className="tallview"><div className="seatcopy"><h1 className="d h2">This seat could be yours</h1><div className="wraprow"><Link className="btn yes big" href="/in?new=1">Open an account, get 10,000</Link><button className="btn white big" onClick={() => enter()}>Just look around with 2,000</button></div></div></SeatView>; }
