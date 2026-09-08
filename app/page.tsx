import {Discover} from './discovery';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{category?:string;collection?:string;q?:string}>}){const q=await searchParams;return <Discover category={q.category} collection={q.collection} query={q.q}/>}
