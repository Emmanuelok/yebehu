import { handle } from '@/server/api';
type P = { params: Promise<{ path: string[] }> };
const go = async (req: Request, { params }: P) => handle(req, '/' + (await params).path.map(encodeURIComponent).join('/'));
export { go as GET, go as POST, go as DELETE };
export const dynamic = 'force-dynamic';
