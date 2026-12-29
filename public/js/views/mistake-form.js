import { api, formModal, S, subjectOptions, toast } from '../kit.js';

export const ERR = { concept: 'Concept gap', recall: 'Forgotten information', formula: 'Wrong formula', terminology: 'Terminology', calculation: 'Calculation', misread: 'Misread question', careless: 'Careless slip', application: 'Application', structure: 'Answer structure', other: 'Other', unclassified: 'Unclassified' };

// Reuse the log editor when a learner explicitly saves a missed practice prompt.
export function mistakeForm(sid, reload, existing=null, draft={}) {
  const values=existing||draft;
  const subjects=existing?[]:[{
    key:'subject_id', label:'Subject', type:'select', required:true,
    value:sid||S.subjects[0]?.id, options:subjectOptions(S.subjects)
  }];
  const longText=(key,label,rows=2)=>({
    key,label,type:'textarea',rows,value:values[key]||'',required:key==='question',max:2000
  });
  return formModal(existing?'Edit mistake':'Log a mistake',[
    ...subjects,
    longText('question','Question',3),
    longText('student_answer','What you answered'),
    longText('correct_answer','Correct answer'),
    longText('explanation','Why it was wrong'),
    {key:'topic',label:'Topic',type:'text',value:values.topic||'',max:120},
    {key:'error_type',label:'Type of mistake',type:'select',value:values.error_type||'other',
      options:Object.entries(ERR).filter(([key])=>existing||key!=='unclassified')},
    {key:'severity',label:'How much it matters',type:'select',value:String(values.severity||2),
      options:[['1','Minor'],['2','Moderate'],['3','Serious']]}
  ],async ({subject_id,...fields})=>{
    const body={...fields,severity:Number(fields.severity)};
    if(existing)await api.put('/api/mistakes/'+existing.id,body);
    else await api.post('/api/subjects/'+subject_id+'/mistakes',body);
    toast('Saved.');
    reload();
  });
}
