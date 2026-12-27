import type { Metadata } from 'next';
import { Notes } from './Notes';
export const metadata: Metadata = { title: 'Notices' };
export default function Page() { return <Notes />; }
