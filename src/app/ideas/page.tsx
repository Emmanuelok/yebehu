import type { Metadata } from 'next';
import { Ideas } from './Ideas';
export const metadata: Metadata = { title: 'Suggest a question', description: 'Suggest a question for Yebehu.' };
export default function Page() { return <Ideas />; }
