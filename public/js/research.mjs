// Plain-text citation drafts shared by the source library and writing editor.
export const kinds = [['web','Web page'],['book','Book'],['article','Journal article'],['other','Other']];
export const styles = [['author-date','Author–date'],['mla','MLA draft']];
export const maxQuotes = 30;
export const limits = {title:300, collection:80, author:200, year:4, publisher:200, url:2000, notes:3000, text:2000, page:80, note:2000};

const plain = x => x && typeof x === 'object' && !Array.isArray(x);
const invalid = (s,max) => typeof s !== 'string' || s.length>max || s.includes('\0');

export function sourceFields(data) {
  if (!plain(data) || !plain(data.details)) return {error:'Enter the source details.'};
  const title = data.title, collection = data.collection === undefined ? '' : data.collection;
  if (invalid(title,limits.title) || !title.trim()) return {error:'Enter a title of up to 300 characters.'};
  if (invalid(collection,limits.collection)) return {error:'Use up to 80 characters for the collection.'};
  const d = data.details;
  if (!kinds.some(([id])=>id===d.kind)) return {error:'Choose a source type.'};
  const details = {kind:d.kind};
  for (const k of ['author','year','publisher','url','notes']) {
    const value = d[k] === undefined ? '' : d[k];
    if (invalid(value,limits[k])) return {error:'Use up to '+limits[k]+' characters for '+k+'.'};
    details[k] = value.trim();
  }
  if (details.year && !/^\d{4}$/.test(details.year)) return {error:'Enter a four-digit year or leave it blank.'};
  if (details.url) {
    try {
      const url = new URL(details.url);
      if (!/^https?:\/\//i.test(details.url) || url.username || url.password || /\s/.test(details.url)) throw Error();
    } catch { return {error:'Use a complete http or https address without spaces or login details.'}; }
  }
  const quotes = d.quotes === undefined ? [] : d.quotes;
  if (!Array.isArray(quotes) || quotes.length>maxQuotes) return {error:'Each source can hold up to 30 quotations.'};
  details.quotes = [];
  for (const q of quotes) {
    if (!plain(q) || invalid(q.text,limits.text) || !q.text.trim() ||
        invalid(q.page??'',limits.page) || invalid(q.note??'',limits.note)) {
      return {error:'Enter quotation text. Limit the quote and note to 2,000 characters each and the location to 80.'};
    }
    details.quotes.push({text:q.text.trim(),page:(q.page??'').trim(),note:(q.note??'').trim()});
  }
  return {title:title.trim(),collection:collection.trim() || 'General',details};
}

const end = text => text && !/[.!?]$/.test(text) ? text+'.' : text;
const line = parts => parts.filter(Boolean).join(' ');
export function citation(source,style='author-date') {
  const {title,details:{kind,author,year,publisher,url}} = source;
  if (style==='mla') {
    const heading = ['article','web'].includes(kind) ? '“'+end(title)+'”' : end(title);
    return line([end(author),heading,end([publisher,year].filter(Boolean).join(', ')),url]);
  }
  const date = '('+(year||'n.d.')+').';
  return line([author ? end(author) : end(title),date,author ? end(title) : '',end(publisher),url]);
}

export function inText(source,style='author-date',page='') {
  const {title,details:{author,year}} = source;
  const who = author?.split(',')[0].trim() || '“'+title+'”';
  const loc = String(page||'').trim();
  if (style==='mla') return '('+line([who,loc])+')';
  const locator = /^\d+$/.test(loc) ? 'p. '+loc : /^\d+\s*[-–]\s*\d+$/.test(loc) ? 'pp. '+loc : loc;
  return '('+[who,year||'n.d.',locator].filter(Boolean).join(', ')+')';
}

export function quotation(source,quote,style='author-date') {
  return '“'+quote.text+'” '+inText(source,style,quote.page);
}

export function bibliography(sources,style='author-date') {
  return sources.map(source=>citation(source,style)).sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base',ignorePunctuation:true})).join('\n\n');
}

export function researchText(sources,style='author-date') {
  return sources.map(s=>[s.title+' · '+s.collection,citation(s,style),s.details.notes,
    ...s.details.quotes.map(q=>[quotation(s,q,style),q.note].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n')).join('\n\n———\n\n');
}
