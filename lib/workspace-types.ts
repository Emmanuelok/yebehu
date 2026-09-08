import type {AppState,Market} from './types';

export const agentIds=['market','scout','risk','calibration','resolution'] as const;
export type AgentId=typeof agentIds[number];
export const agents:{id:AgentId;name:string;role:string;scope:string;admin?:boolean}[]=[
 {id:'market',name:'Evidence analyst',role:'Turn a question and your evidence into a decision brief.',scope:'Selected market'},
 {id:'scout',name:'Signal scout',role:'Find closing questions and differences worth investigating.',scope:'Market catalogue'},
 {id:'risk',name:'Portfolio analyst',role:'Check concentration, settlement exposure and outcome bounds.',scope:'Your holdings'},
 {id:'calibration',name:'Calibration coach',role:'Measure your forecasting record and identify habits to review.',scope:'Your forecasts'},
 {id:'resolution',name:'Resolution monitor',role:'Prioritize overdue outcomes and editorial checks.',scope:'Editorial catalogue',admin:true},
];
export type EvidenceNote={id:string;market_id:string;title:string;body:string;source:string;stance:'supports'|'challenges'|'context';observed_at:string;version:number;created_at:string;updated_at:string};
export const alertKinds=['price_above','price_below','community_above','community_below','closing','resolved'] as const;
export type AlertKind=typeof alertKinds[number];
export const alertLabels:Record<AlertKind,string>={price_above:'Practice Yes price at or above',price_below:'Practice Yes price at or below',community_above:'Community forecast at or above',community_below:'Community forecast at or below',closing:'Participation closes within',resolved:'Final outcome recorded'};
export type MarketAlert={id:string;market_id:string;kind:AlertKind;threshold:number;status:'active'|'paused'|'triggered';version:number;checked_at:string|null;triggered_at:string|null;created_at:string};
export type WorkspaceNotice={id:string;alert_id:string;market_id:string;message:string;read_at:string|null;created_at:string};
export type Scenario={id:string;name:string;assumptions:Record<string,number>;version:number;created_at:string;updated_at:string};
export type Finding={level:'info'|'watch'|'action';title:string;detail:string;marketId?:string;source?:string};
export type AgentReport={engineVersion:string;agent:AgentId;title:string;summary:string;asOf:string;marketId?:string;metrics:{label:string;value:string;note?:string}[];findings:Finding[];method:string[];sources:{name:string;url:string}[];inputs:{markets:number;forecasts:number;positions:number;notes:number};};
export type AgentRun={id:string;agent:AgentId;market_id:string|null;title:string;created_at:string;report?:AgentReport};
export type WorkspaceData={ownerId:string;unreadCount:number;nextNoticeCursor:number|null;notes:EvidenceNote[];alerts:MarketAlert[];notifications:WorkspaceNotice[];scenarios:Scenario[];runs:AgentRun[];nextRunCursor:number|null;asOf:string};
export type AgentContext={data:AppState;notes:EvidenceNote[];now:number};
export function marketPrice(m:Market,data:AppState){return data.exchange?.prices[m.id]??m.initial/100;}
