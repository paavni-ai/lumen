// Each preset has three phases. Allocate exact whole minutes by largest remainder.
export const patterns=[
  {title:'Learn a topic',steps:[['reader','Read and highlight',4],['workbench','Explain it in your own words',4],['session','Recall without notes',2]]},
  {title:'Prepare for an exam',steps:[['pathways','Choose the weakest topic',2],['session','Answer practice questions',6],['workbench','Correct mistakes',2]]},
  {title:'Refresh memory',steps:[['review','Review cards',5],['workbench','Sketch connections',3],['session','Test recall',2]]}
];
export function planSteps(pattern,minutes){
  if(!Number.isInteger(pattern)||!patterns[pattern]||!Number.isInteger(minutes)||minutes<10||minutes>240)return [];
  const steps=patterns[pattern].steps.map(([tool,label,weight])=>({tool,label,minutes:Math.floor(minutes*weight/10)}));
  const order=steps.map((_,i)=>i).sort((a,b)=>minutes*patterns[pattern].steps[b][2]%10-minutes*patterns[pattern].steps[a][2]%10);
  const extra=minutes-steps.reduce((n,x)=>n+x.minutes,0);
  for(const i of order.slice(0,extra))steps[i].minutes++;
  return steps;
}
