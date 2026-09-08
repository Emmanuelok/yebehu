import {state,identity} from './server';
import {seedMarkets} from './markets';
import type {AppState} from './types';
export async function initialState():Promise<AppState>{try{return await state();}catch(e){console.error('Initial forecast service',e);return {asOf:new Date().toISOString(),markets:seedMarkets.map(m=>({...m,status:'unavailable',participants:0,probability:m.initial})),viewer:await identity(),profile:null,forecasts:[],bookmarks:[],memberships:[],comments:[],suggestions:[],leaderboard:[],leagueCounts:{},totalForecasters:0,totalForecasts:0,audits:[],unavailable:true};}}
