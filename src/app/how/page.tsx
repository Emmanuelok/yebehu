import type { Metadata } from 'next';
import { How } from './How';
export const metadata: Metadata = { title: 'How it works', description: 'One minute, one practice question.' };
export default function Page() { return <How />; }
