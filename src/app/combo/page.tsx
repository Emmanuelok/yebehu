import type { Metadata } from 'next';
import { Combo } from './Combo';
export const metadata: Metadata = { title: 'Combos', description: 'Put several predictions in one combo. It pays if all of them are right.' };
export default function Page() { return <Combo />; }
