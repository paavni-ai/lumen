// Store only text and formatting structure. There are no arbitrary attributes or HTML strings.
const tags=new Set(['p','h2','h3','blockquote','strong','em','u','s','ul','ol','li','br','sub','sup']);
export const allowedTag=tag=>tags.has(tag);
export const blockTag=tag=>['p','h2','h3','blockquote','li','ul','ol'].includes(tag);

export function validNodes(nodes) {
  let remaining=12000;
  function check(items,depth) {
    return depth<=24 && Array.isArray(items) && items.every(n=>{
      if (--remaining<0) return false;
      if (typeof n==='string') return !n.includes('\0');
      return Array.isArray(n) && n.length===2 && tags.has(n[0]) && check(n[1],depth+1) &&
        (n[0]!=='br'||n[1].length===0);
    });
  }
  return check(nodes,0);
}

export function validateDraft(data) {
  if (typeof data?.title!=='string'||!data.title.trim()||data.title.includes('\0')||data.title.length>160)
    return 'Enter a title of up to 160 characters.';
  if (!Number.isInteger(data.goal)||data.goal<0||data.goal>100000)
    return 'Use a whole number from 0 to 100,000 for the word goal.';
  if (!validNodes(data.content)) return 'Check the document formatting or split the draft into smaller documents.';
  if (new TextEncoder().encode(JSON.stringify(data.content)).length>600000)
    return 'Keep the document under 600 KB. Download your text before trimming it.';
  return '';
}

export function plain(nodes) {
  const output=[];
  function newline() { if(output.length&&!output.at(-1).endsWith('\n'))output.push('\n'); }
  function add(list) {
    for(const n of list) {
      if(typeof n==='string'){output.push(n);continue;}
      if(n[0]==='br'){output.push('\n');continue;}
      if(blockTag(n[0]))newline();
      add(n[1]);
      if(blockTag(n[0]))newline();
    }
  }
  add(nodes);return output.join('').trim();
}

const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'word'}):null;
export function wordCount(text) {
  if(!segmenter)return (text.match(/[\p{L}\p{N}]+/gu)||[]).length;
  let count=0;
  for (const part of segmenter.segment(text)) if(part.isWordLike)count++;
  return count;
}

// Compare a contiguous edit in linear time even on very large drafts. Repeated
// text in the middle stays visible as context between the first and last change.
export function compareText(local, saved) {
  const a=Array.from(local), b=Array.from(saved);
  let start=0, end=0;
  const limit=Math.min(a.length,b.length);
  while(start<limit && a[start]===b[start])start++;
  while(end<limit-start && a[a.length-1-end]===b[b.length-1-end])end++;
  const parts=x=>[x.slice(0,start).join(''),x.slice(start,x.length-end).join(''),x.slice(x.length-end).join('')];
  return {local:parts(a),saved:parts(b),equal:local===saved};
}
