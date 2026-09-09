import {state,identity} from './server';
import {catalogueState} from './catalogue';
import type {AppState} from './types';
export async function initialState():Promise<AppState>{try{return await state();}catch(e){console.error('Initial forecast service',e);let viewer:AppState['viewer']=null;try{viewer=await identity();}catch{/* Public catalogue rendering must survive an identity-service outage too. */}return catalogueState(viewer);}}
