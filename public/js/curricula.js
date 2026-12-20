// Starting suggestions only. Every field stays free-text so any system can be entered manually.
export const COUNTRIES = {
  'Australia': {
    regions: ['New South Wales', 'Victoria', 'Queensland', 'South Australia', 'Western Australia', 'Tasmania', 'ACT', 'Northern Territory'],
    boards: ['NESA (NSW)', 'VCAA (Victoria)', 'QCAA (Queensland)', 'SACE Board (SA)', 'SCSA (WA)', 'TASC (Tasmania)', 'BSSS (ACT)', 'NTCET (NT)'],
    curricula: ['HSC (NSW)', 'VCE (Victoria)', 'QCE / ATAR (Queensland)', 'SACE (South Australia)', 'WACE (Western Australia)', 'Tasmanian Certificate of Education', 'ACT Senior Secondary Certificate', 'Australian Curriculum (Years 7-10)', 'International Baccalaureate', 'University degree'],
    grading: 'e.g. HSC marks out of 100 and bands 1-6; ATAR rank out of 99.95; university grades HD/D/C/P (check your institution)' },
  'United Kingdom': {
    regions: ['England', 'Scotland', 'Wales', 'Northern Ireland'],
    boards: ['AQA', 'Edexcel (Pearson)', 'OCR', 'WJEC / Eduqas', 'CCEA', 'SQA'],
    curricula: ['GCSE', 'A-level', 'AS-level', 'BTEC', 'Scottish Nationals / Highers', 'International Baccalaureate', 'University degree'],
    grading: 'e.g. GCSE grades 9-1; A-level A*-E; university classifications First/2:1/2:2/Third' },
  'India': {
    regions: [], boards: ['CBSE', 'ICSE / ISC (CISCE)', 'State board', 'NIOS'],
    curricula: ['CBSE Class 9-10', 'CBSE Class 11-12', 'ICSE', 'ISC', 'State board', 'JEE / NEET preparation', 'University degree'],
    grading: 'e.g. percentage out of 100, CGPA out of 10, or letter grades' },
  'United States': {
    regions: [], boards: ['State board of education', 'College Board (AP / SAT)', 'ACT'],
    curricula: ['High school', 'AP (Advanced Placement)', 'IB Diploma', 'Honors', 'SAT / ACT preparation', 'University degree'],
    grading: 'e.g. letter grades A-F, GPA out of 4.0 (or 5.0 weighted), AP scores 1-5' },
  'Canada': { regions: ['Ontario', 'British Columbia', 'Alberta', 'Quebec', 'Other province'], boards: ['Provincial ministry of education'], curricula: ['Provincial high school', 'IB Diploma', 'AP', 'University degree'], grading: 'e.g. percentage, letter grade or GPA, depending on province / institution' },
  'New Zealand': { regions: [], boards: ['NZQA', 'Cambridge'], curricula: ['NCEA Level 1-3', 'Cambridge International', 'IB Diploma', 'University degree'], grading: 'e.g. NCEA Achieved / Merit / Excellence with credits' },
  'Singapore': { regions: [], boards: ['SEAB', 'Cambridge'], curricula: ['PSLE', 'GCE O-Level', 'GCE A-Level', 'IB Diploma', 'University degree'], grading: 'e.g. O/A-Level grades, AL scores, or GPA out of 5.0' },
  'International': { regions: [], boards: ['International Baccalaureate Organization', 'Cambridge Assessment International Education', 'Pearson Edexcel International'], curricula: ['IB Diploma', 'IB MYP', 'Cambridge IGCSE', 'Cambridge A-Level', 'University degree'], grading: 'e.g. IB 1-7 per subject (45 total); IGCSE 9-1 or A*-G' },
  'Other': { regions: [], boards: [], curricula: ['University degree', 'Other (enter below)'], grading: 'Describe your marking scale, e.g. percentage, letter grades, GPA' },
};
export const LEVELS = ['Year 7', 'Year 8', 'Year 9', 'Year 10', 'Year 11', 'Year 12', 'Year 13', 'University - 1st year', 'University - 2nd year', 'University - 3rd year', 'University - 4th year+', 'Postgraduate', 'Other'];
export const THEMES = [
  ['lavender', 'Lavender', '#b9aefc'], ['pink', 'Pastel pink', '#f4b3cd'], ['blue', 'Baby blue', '#a9cdf5'], ['mint', 'Mint', '#a6e0c6'],
  ['peach', 'Peach', '#f7bf9d'], ['butter', 'Butter yellow', '#f3e19a'], ['minimal', 'Neutral minimal', '#d8d6d2'], ['dark', 'Dark mode', '#2a2639'], ['auto', 'Match my device', 'linear-gradient(135deg,#b9aefc 50%,#2a2639 50%)'],
];
export const PERSONAS = [
  ['friendly', 'Friendly and encouraging'], ['patient', 'Calm and patient'], ['strict', 'Strict academic coach'], ['fun', 'Fun and conversational'],
  ['lecturer', 'Detailed university lecturer'], ['simple', 'Simple explanations'], ['socratic', 'Socratic (guides with questions)'],
];
export const LEARN_PREFS = ['Visual explanations', 'Examples first', 'Question-based learning', 'Short explanations', 'Detailed explanations', 'Step-by-step working', 'Real-world analogies'];
