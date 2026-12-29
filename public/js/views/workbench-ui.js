import { h, toast } from '../kit.js';

export const bar = (...kids) => h('div', {class:'wb-bar'}, kids);
export const hint = msg => h('p', {class:'wb-hint'}, msg);
export function button(label, action, kind = 'ghost', attrs = {}) {
  return h('button', {type:'button',class:'btn sm '+kind,...attrs,onclick:async e => {
    try { await action(e); } catch (err) { toast(err.message,true); }
  }},label);
}
export function options(label, values, value, change) {
  return h('select', {'aria-label':label,onchange:e=>change(e.target.value)},
    values.map(([v,l]) => h('option',{value:v,selected:String(v)===String(value)},l)));
}
export function download(title, suffix, data, type) {
  const url = URL.createObjectURL(new Blob([data], {type}));
  h('a',{href:url,download:(title.replace(/[^\p{L}\p{N}_ -]/gu,'').trim() || 'Workbench')+suffix}).click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
