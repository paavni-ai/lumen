// Versioned, portable sheet data. Used in the browser and at the API boundary.
export const palette = ['#202744', '#1763be', '#098262', '#bd335f', '#b35306', '#714aba'];
export const tools = ['Pen', 'Marker', 'Line', 'Arrow', 'Box', 'Ellipse', 'Text', 'Eraser'];
export const blankRow = () => ({ cue: '', note: '' });
export const blankContent = () => ({
  version: 1, grid: true, strokes: [],
  nodes: [{ id: 1, parent: null, label: 'Main idea' }],
  rows: [blankRow()], summary: '', practice: null
});

const shape = (obj, keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
const text = (s, max) => typeof s === 'string' && s.length <= max && !s.includes('\0');
const list = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max;
const id = n => Number.isSafeInteger(n) && n > 0 && n <= 1e9;

function stroke(s) {
  if (!shape(s, ['tool', 'color', 'size', 'points', 'label']) || !tools.includes(s.tool)
    || !palette.includes(s.color) || ![3, 6, 10].includes(s.size) || !text(s.label, 80)) return false;
  const free = ['Pen', 'Marker', 'Eraser'].includes(s.tool);
  const n = s.tool === 'Text' ? 2 : 4;
  return list(s.points, free ? 2 : n, free ? 12000 : n) && s.points.length % 2 === 0
    && s.points.every((v,i) => Number.isInteger(v) && v >= 0 && v <= (i % 2 ? 720 : 1200));
}

// Parents may occur after their children when a branch is moved.
export function descendants(nodes, root) {
  const found = new Set([root]);
  for (const parent of found) for (const node of nodes) if (node.parent === parent) found.add(node.id);
  return found;
}

function tree(nodes) {
  return list(nodes, 1, 100) && nodes.every((n,i) => shape(n, ['id','parent','label'])
    && id(n.id) && (i ? id(n.parent) : n.parent === null) && text(n.label, 60) && n.label.trim())
    && new Set(nodes.map(n => n.id)).size === nodes.length
    && descendants(nodes, nodes[0].id).size === nodes.length;
}

function round(p) {
  return p === null || (shape(p, ['source','items','index']) && ['Cornell', 'Flashcards', 'Mind map'].includes(p.source)
    && list(p.items, 1, 30) && Number.isInteger(p.index) && p.index >= 0 && p.index <= p.items.length
    && p.items.every((q,i) => shape(q, ['front','back','answer','correct']) && text(q.front, 2000)
      && text(q.back, 8000) && q.front.trim() && q.back.trim() && text(q.answer, 4000)
      && (typeof q.correct === 'boolean' || (q.correct === null && i >= p.index))));
}

export const sheetLimit = 900000;
export const byteSize = value => new TextEncoder().encode(JSON.stringify(value)).length;

export function invalidContent(c, { allowOversize = false } = {}) {
  if (!shape(c,['version','grid','strokes','nodes','rows','summary','practice']) || c.version !== 1)
    return 'Choose a Lumen Workbench v1 sheet.';
  if (typeof c.grid !== 'boolean' || !list(c.strokes, 0, 1500) || !c.strokes.every(stroke))
    return 'Use up to 1,500 valid whiteboard marks.';
  if (!tree(c.nodes)) return 'The map needs one connected tree of up to 100 ideas.';
  if (!list(c.rows,1,80) || !c.rows.every(r => shape(r, ['cue','note']) && text(r.cue, 500) && text(r.note,8000))
      || !text(c.summary,8000)) return 'Use up to 80 Cornell rows with short cues and notes.';
  if (!round(c.practice)) return 'The practice round has invalid questions or progress.';
  if (!allowOversize && byteSize(c) > sheetLimit)
    return 'This sheet is full. Shorten notes, undo marks or clear practice before saving.';
  return '';
}

export function outline(nodes, root = nodes[0], depth = 0) {
  return [{ ...root, depth }, ...nodes.filter(n => n.parent === root.id).flatMap(n => outline(nodes,n,depth+1))];
}

export function pairs(c, source) {
  if (source === 'Mind map') return c.nodes.flatMap(n => {
    const kids = c.nodes.filter(child => child.parent === n.id);
    return kids.length ? [{front:'Which ideas branch from “' + n.label + '”?', back:kids.map(child => child.label).join(', ')}] : [];
  });
  return c.rows.filter(r => r.cue.trim() && r.note.trim()).map(r => ({ front:r.cue, back:r.note }));
}

export function newRound(source, questions) {
  return { source, index: 0, items: questions.slice(0,30).map(({ front,back }) => ({ front,back,answer:'',correct:null })) };
}
