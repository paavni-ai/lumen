// Shared between the release guide and workspace search.
export const features = [
  ['pen','Workbench','Sketch your thinking','Start with a template, sketch on a whiteboard, duplicate a sheet or print a worksheet.','workbench','Open Workbench'],
  ['target','Pathways','Choose a revision route','Try guided revision, replay missed prompts or print a personalised revision booklet.','pathways','Explore pathways'],
  ['chart','Academic Lab','Plan for a target grade','Allocate revision time before exams, export your schedule and model grades.','academic-lab','Model my grades'],
  ['file','Reading desk','Annotate your library','Draw highlights on PDF pages or select passages in extracted text. Search or print your notes.','reader','Start reading'],
  ['cards','Deck manager','Organise cards in batches','Filter repeated questions and confident misses, study selected cards or download a CSV.','decks','Manage decks'],
  ['cal','Study queue','Build your next study session','Build from a time budget, save a routine, start a countdown and schedule follow-up reviews.','queue','Plan a session'],
  ['file','Reading notebook','Revisit your highlights','Search notes from multiple documents, filter by colour, download passages and create flashcards.','notebook','Browse notes'],
  ['cards','Match pairs','Match questions and answers','Play with your own flashcards and retry missed matches without changing your review schedule.','pairs','Play a round'],
  ['cal','Smart plan','Build a seven-day plan','See upcoming exams, choose today’s study missions and fit revision around existing work. Review suggested date changes before saving them.','planner/smart','Plan my week'],
  ['target','Exam intelligence','Choose what to practise','Compare marked answers, see which topics need more evidence and start a paper based on your weaker areas. Readiness is a practice estimate.','exams/intelligence','Explore exam results'],
  ['cards','Card review','Review the cards that need you','Choose 5, 10 or 20 cards. Overdue reviews come first. Switch to tricky cards for repeated misses or questions you felt sure about.','review','Build a round'],
  ['chart','Weekly report','See what changed','Compare your study activity, explore the charts and check your milestones on Home.','?report=weekly','Read weekly report'],
  ['pen','Recall Lab','Turn a note into a quiz','Paste question and answer pairs or hide words in your notes. Print a worksheet, retry mistakes or download your cards.','studio/recall','Try Recall Lab'],
  ['cal','Assignment Studio','Map out your submission','Turn your brief into milestones, score a rubric and check your submission.','assignments','Plan an assignment'],
  ['layers','Research Centre','Collect sources and quotes','Group sources, record quotations and copy citations for your draft.','research','Collect sources'],
  ['pen','Writing desk','Write and revise','Draft with a word target, insert references and restore a saved version.','write','Start writing'],
  ['file','Offline study','Take notes and cards offline','Download a self-contained practice pack to study without a connection.','offline','Build a pack'],
  ['cal','Study scheduler','Fit study around your week','Plan blocks around assignments, tasks and existing calendar events.','schedule','Schedule study'],
  ['layers','Study hub','Find your next activity','Browse all study tools and reopen recent work.','hub','Open study hub'],
  ['spark','Challenges','See your milestones','Track achievements and earn new rewards as you study.','challenges','See challenges'],
  ['chart','Study trends','Compare study habits','Explore changes over time and compare your subjects.','trends','See trends'],
  ['play','Study arcade','Play three study games','Use your own material in three original games.','arcade','Open arcade'],
  ['target','Exam command centre','Prepare for exam day','Follow a preparation timeline and choose practice from your results.','exam-hub','View exam timeline'],
  ['layers','Knowledge graph','Connect your materials','Explore how topics connect across your notes, flashcards and assignments.','connections','Explore connections']
];

export function toolLink(path,subject) {
  const filter=subject?(path.includes('?')?'&':'?')+'subject='+encodeURIComponent(subject):'';
  return '#/'+path+filter;
}

export function findTools(query) {
  const normalize = s=>s.toLowerCase().replace(/['’]/g,'');
  const words=normalize(query).trim().split(/\s+/);
  const tools = features.map(([,title,,snippet,path])=>({title,snippet,link:toolLink(path)}));
  tools.push({title:'Guided revision',snippet:'Practise recall and retry missed prompts.',link:'#/pathways?session=1'},
    {title:'Revision booklet',snippet:'Print questions and an optional answer key.',link:'#/pathways?booklet=1'});
  tools.push({title:'What’s new',snippet:'Discover the Lumen 7.0.1 study tools.',link:'#/whats-new'});
  return tools.filter(x=>words.every(w=>normalize(x.title+' '+x.snippet).includes(w)))
    .map(x=>({...x,type:'tool'}));
}
