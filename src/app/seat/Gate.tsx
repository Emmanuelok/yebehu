'use client';
import Link from 'next/link';
import { SeatView } from '@/ui/SeatView';
import { useMe } from '@/ui/me';
export function Gate() { const { enter } = useMe(); return <SeatView words="AKWAABA" row={12} className="tallview"><div className="seatcopy"><h1 className="d h2">Open an account to get a seat</h1><div className="wraprow"><Link className="btn yes big" href="/in?new=1">Open an account with 10,000 cowries</Link><button className="btn white big" onClick={() => enter()}>Look around as a guest with 2,000</button></div></div></SeatView>; }
