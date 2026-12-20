// Note templates: plain structure using only the tags the note sanitiser keeps (h2, h3, p, ul, li, hr, b, blockquote).
export const TEMPLATES = [
  { key: 'blank', name: 'Blank', desc: 'An empty note.', title: 'Untitled note', body: '' },
  { key: 'cornell', name: 'Cornell notes', desc: 'Cues and questions, main notes, then a summary.', title: 'Cornell notes',
    body: '<h2>Cues and questions</h2><ul><li>Key question 1?</li><li>Key term</li></ul><hr><h2>Notes</h2><p>Write your main notes here, in your own words.</p><hr><h2>Summary</h2><p>Sum up the page in 2 or 3 sentences.</p>' },
  { key: 'lecture', name: 'Lecture notes', desc: 'Date, topic, key points, questions, follow-ups.', title: 'Lecture: ',
    body: '<p><b>Date:</b> </p><p><b>Lecturer / source:</b> </p><h2>Key points</h2><ul><li></li></ul><h2>Examples</h2><ul><li></li></ul><h2>Questions I still have</h2><ul><li></li></ul><h2>To do after</h2><ul><li>Make flashcards for new terms</li><li>Do the practice questions</li></ul>' },
  { key: 'essay', name: 'Essay plan', desc: 'Question, thesis, paragraphs with evidence, conclusion.', title: 'Essay plan: ',
    body: '<h2>The question</h2><blockquote>Paste the essay question here.</blockquote><h2>My argument (thesis)</h2><p></p><h2>Paragraph 1</h2><ul><li><b>Point:</b> </li><li><b>Evidence:</b> </li><li><b>Explain:</b> </li></ul><h2>Paragraph 2</h2><ul><li><b>Point:</b> </li><li><b>Evidence:</b> </li><li><b>Explain:</b> </li></ul><h2>Paragraph 3</h2><ul><li><b>Point:</b> </li><li><b>Evidence:</b> </li><li><b>Explain:</b> </li></ul><h2>Counter-argument</h2><p></p><h2>Conclusion</h2><p></p>' },
  { key: 'lab', name: 'Lab report', desc: 'Aim, hypothesis, method, results, discussion.', title: 'Lab report: ',
    body: '<h2>Aim</h2><p></p><h2>Hypothesis</h2><p></p><h2>Method</h2><ol><li></li></ol><h2>Results</h2><p></p><h2>Discussion</h2><p></p><h2>Conclusion</h2><p></p>' },
  { key: 'revision', name: 'Topic revision', desc: 'What I know, what I keep forgetting, worked example.', title: 'Revision: ',
    body: '<h2>What I already know</h2><ul><li></li></ul><h2>What I keep forgetting</h2><ul><li></li></ul><h2>Key formulas or definitions</h2><ul><li></li></ul><h2>A worked example</h2><p></p><h2>Test myself</h2><ul><li>Question?</li></ul>' },
];
