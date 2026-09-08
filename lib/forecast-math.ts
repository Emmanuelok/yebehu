export function bayesianUpdate(priorPercent:number,evidenceIfYes:number,evidenceIfNo:number){
 if(!Number.isFinite(priorPercent)||priorPercent<0||priorPercent>100||!Number.isFinite(evidenceIfYes)||!Number.isFinite(evidenceIfNo)||evidenceIfYes<=0||evidenceIfNo<=0)throw Error('Use a valid probability and positive evidence likelihoods.');
 const yes=priorPercent*evidenceIfYes,no=(100-priorPercent)*evidenceIfNo;return 100*yes/(yes+no);
}
export function brierOutcomes(percent:number){const p=percent/100;if(!Number.isFinite(p)||p<0||p>1)throw Error('Use a probability from zero to 100.');const yesBrier=(p-1)**2,noBrier=p**2;return {yesBrier,noBrier,yesScore:100*(1-yesBrier),noScore:100*(1-noBrier)};}
