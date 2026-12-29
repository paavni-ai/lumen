import { blankContent, palette } from './workbench.mjs';

// Templates are ordinary v1 sheets. No extra fields or permanently locked artwork.
export const templates = [
  {
    id:'compare', name:'Compare and contrast',
    purpose:'Separate differences from shared features, then decide which distinction matters.',
    layout:'venn', labels:['First idea','Second idea','Both','Most important difference'],
    branches:['First idea only','Shared features','Second idea only','Why it matters'],
    cues:[
      'Which two ideas are you comparing? What is your basis for comparison?',
      'What is unique to the first idea? Give an example.',
      'What do the ideas have in common?',
      'What is unique to the second idea? Give an example.',
      'Which difference matters most, and why?'
    ]
  },
  {
    id:'essay', name:'Essay plan',
    purpose:'Develop a position, test it against a counterargument and link evidence to the question.',
    layout:'grid', labels:['Thesis','Evidence','Counterargument','Judgement'],
    branches:['Thesis','Evidence','Counterargument','Judgement'],
    cues:[
      'What does the question ask you to do?',
      'What is your answer in one sentence?',
      'Which example supports your first point? How does it support your answer?',
      'What is a second, independent piece of evidence?',
      'What is the strongest objection? How would you respond?',
      'How does the conclusion answer the original question?'
    ]
  },
  {
    id:'worked', name:'Worked solution',
    purpose:'Turn a maths or science problem into a reusable method with an independent check.',
    layout:'solution', labels:['Given','Find','Working','Check'],
    branches:['Known values','Unknowns','Method','Checks'],
    cues:[
      'What is known? Include units and constraints.',
      'What quantity or expression do you need to find?',
      'Which rule applies? What conditions justify using it?',
      'Show each transformation or calculation.',
      'What is the final answer, including units and precision?',
      'How could you check the answer by another method?'
    ]
  },
  {
    id:'process', name:'Process and sequence',
    purpose:'Trace a sequence from inputs to outcomes and explain what happens at each transition.',
    layout:'steps', labels:['Input','Change','Output','Feedback or exceptions'],
    branches:['Inputs','Changes','Outputs','Feedback'],
    cues:[
      'What starts the process? Which conditions must hold?',
      'What changes in the first stage?',
      'How does that change lead to the next stage?',
      'What is the observable outcome?',
      'What would change if a stage were interrupted?'
    ]
  },
  {
    id:'evidence', name:'Evidence review',
    purpose:'Check a claim against the data, consider other explanations and identify limits.',
    layout:'axes', labels:['Observations','Claim','Limitations','Conclusion'],
    branches:['Claim','Evidence','Alternatives','Limitations'],
    cues:[
      'What claim is under review?',
      'Where did the evidence come from? Record the source.',
      'What trend or pattern do you see? Give specific values.',
      'Which observation is hardest to explain?',
      'What else might account for this pattern?',
      'What conclusion does the evidence support? What remains uncertain?'
    ]
  },
  {
    id:'revision', name:'Exam corrections',
    purpose:'Compare your first attempt with the corrected method and design a fresh test.',
    layout:'grid', labels:['First attempt','Correction','Why it happened','Next attempt'],
    branches:['Question','Error','Correction','Retest'],
    cues:[
      'What was the question testing?',
      'Where did your original answer go wrong?',
      'Which clue would have helped you choose the right approach?',
      'What is the corrected answer? Explain it in your own words.',
      'How will you recognise this kind of question next time?',
      'Write a similar question and solve it without your notes.'
    ]
  }
];

function drawing({layout,labels}) {
  const strokes = [];
  function add(tool,color,points,label='') {
    strokes.push({tool,color:palette[color],size:3,points,label});
  }
  const caption = (i,x,y)=>add('Text',i+1,[x,y],labels[i]);
  function frame(i,x,y,width,height) {
    add('Box',i+1,[x,y,x+width,y+height]);
    caption(i,x+18,y+39);
  }
  switch (layout) {
    case 'venn':
      add('Ellipse',1,[55,32,730,490]);
      add('Ellipse',2,[470,32,1145,490]);
      caption(0,210,132); caption(1,836,132); caption(2,565,205);
      frame(3,55,523,1090,165);
      break;
    case 'solution':
      frame(0,30,30,550,150); frame(1,610,30,560,150);
      frame(2,30,205,1140,327); frame(3,30,557,1140,133);
      break;
    case 'steps':
      for(let i=0;i<3;i++) frame(i,30+i*400,30,340,375);
      add('Arrow',0,[375,218,425,218]); add('Arrow',0,[775,218,825,218]);
      frame(3,30,452,1140,238);
      break;
    case 'axes':
      caption(0,70,65);
      add('Arrow',1,[90,613,90,100]); add('Arrow',1,[90,613,680,613]);
      for (let i=1;i<6;i++) add('Line',1,[90+i*90,604,90+i*90,622]);
      for (let i=1;i<5;i++) add('Line',1,[81,613-i*100,99,613-i*100]);
      for(let i=1;i<4;i++) frame(i,735,30+(i-1)*230,435,200);
      break;
    default:
      for(let i=0;i<4;i++) frame(i,30+(i%2)*585,30+Math.floor(i/2)*345,555,315);
  }
  return strokes;
}

export function fromTemplate(id, topic='') {
  const spec = templates.find(t=>t.id===id);
  if (!spec) throw Error('Choose a sheet template.');
  const content = blankContent();
  content.nodes[0].label = topic.trim().slice(0,60) || spec.name;
  spec.branches.forEach((label,i)=>content.nodes.push({id:i+2,parent:1,label}));
  content.rows = spec.cues.map(cue=>({cue,note:''}));
  content.strokes = drawing(spec);
  return content;
}

export function duplicateContent(content, includeRound=true) {
  const copy = structuredClone(content);
  if (!includeRound) copy.practice=null;
  return copy;
}

export function nextCopyTitle(name, existing) {
  const taken = new Set(existing.map(sheet=>sheet.title.toLowerCase()));
  let number = 1;
  while (true) {
    const suffix = number===1?'':' ('+number+')';
    const candidate = ('Copy of '+name).slice(0,120-suffix.length).trimEnd()+suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
    number++;
  }
}
