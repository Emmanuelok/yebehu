import type { Metadata } from 'next';
import { Ideas } from './Ideas';
export const metadata: Metadata = { title: 'Ask a question', description: 'What should Ghana call next?' };
export default function Page() { return <Ideas />; }
