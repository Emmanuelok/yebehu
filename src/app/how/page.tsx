import type { Metadata } from 'next';
import { How } from './How';
export const metadata: Metadata = { title: 'How it works', description: 'Learn how Yebehu works with a practice question.' };
export default function Page() { return <How />; }
