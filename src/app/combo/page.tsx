import type { Metadata } from 'next';
import { Combo } from './Combo';
export const metadata: Metadata = { title: 'Combos', description: 'Several calls in one. All have to come in.' };
export default function Page() { return <Combo />; }
