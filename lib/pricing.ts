// A bounded-loss LMSR simulator; values are virtual credits, never money.
export const LIQUIDITY=400;
export const START_BALANCE=1_000_000; // hundredths of one virtual credit
export function openingPool(probability:number){return {q_yes:LIQUIDITY*Math.log(Math.min(.99,Math.max(.01,probability/100))/(1-Math.min(.99,Math.max(.01,probability/100)))),q_no:0};}
export function poolPrice(y:number,n:number){return 1/(1+Math.exp((n-y)/LIQUIDITY));}
function cost(y:number,n:number){const max=Math.max(y,n)/LIQUIDITY;return LIQUIDITY*(max+Math.log(Math.exp(y/LIQUIDITY-max)+Math.exp(n/LIQUIDITY-max)));}
export function priceTrade(y:number,n:number,side:'yes'|'no',action:'buy'|'sell',quantity:number){const delta=action==='buy'?quantity:-quantity;const ny=y+(side==='yes'?delta:0),nn=n+(side==='no'?delta:0);const raw=Math.abs(cost(ny,nn)-cost(y,n))*100;return {amount:action==='buy'?Math.max(1,Math.ceil(raw-1e-8)):Math.max(0,Math.floor(raw+1e-8)),q_yes:ny,q_no:nn,price:poolPrice(ny,nn)};}
