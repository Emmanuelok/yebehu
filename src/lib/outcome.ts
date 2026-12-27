// a result is { answer id: 'yes' | 'no' } for every answer, or { void: true }
type E = { kind: string; answers: { id: number; label: string }[] };
export const outcomeName = (e: E, o: any): string => (!o ? '' : o.void ? 'Cancelled' : e.kind === 'binary' ? (o[e.answers[0].id] === 'yes' ? 'Yes' : 'No') : e.answers.filter((a) => o[a.id] === 'yes').map((a) => a.label).join(', '));
export const outcomeFor = (e: E, pick: string): any => (pick === 'void' ? { void: true } : e.kind === 'binary' ? { [e.answers[0].id]: pick } : Object.fromEntries(e.answers.map((a) => [a.id, String(a.id) === pick ? 'yes' : 'no'])));
export const outcomePicks = (e: E): [string, string][] => [...(e.kind === 'binary' ? ([['yes', 'Yes'], ['no', 'No']] as [string, string][]) : e.answers.map((a) => [String(a.id), a.label] as [string, string])), ['void', 'Cancel it']];
