// Pure helpers shared by the local practice screen and its tests.
export const limit = 40;
export function parseLines(text) {
  const cards = [], rejected = [], duplicates = [];
  const seen = new Set();
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim().replace(/^[-*•]\s+/, '');
    if (!line) continue;
    let front, back;
    const gap = line.match(/\{\{([^{}]+)\}\}/g);
    if (gap) {
      if (gap.length !== 1 || /[{}]/.test(line.replace(gap[0],'')) || gap[0].length>204) {
        rejected.push(i+1); continue;
      }
      front = line.replace(gap[0], '_____');
      back = gap[0].slice(2,-2).trim();
    } else {
      if (line.includes('{{') || line.includes('}}')) { rejected.push(i+1); continue; }
      const split = /\t|::|→|=>|:(?=\s)|(?<=\s)[–—-](?=\s)/.exec(line);
      if (!split) { rejected.push(i+1); continue; }
      front = line.slice(0,split.index).trim();
      back = line.slice(split.index+split[0].length).trim();
    }
    if (!front || !back || front.length>1000 || back.length>2000 || front==='_____' || front.includes('{{')) {
      rejected.push(i+1); continue;
    }
    const key = front.toLowerCase();
    if (seen.has(key)) { duplicates.push(i+1); continue; }
    seen.add(key);
    cards.push({ front, back, line:i+1 });
  }
  return { cards, rejected, duplicates };
}

export function matches(a,b) {
  // Keep case, signs, decimal points and exponents significant for science.
  const normal = x => x.normalize('NFC').trim().replace(/\s+/g,' ');
  return normal(a)!=='' && normal(a)===normal(b);
}

export function csvText(cards, topic, deck) {
  const quote = x => {
    const text = x.trim();
    const safe = /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g,'""') + '"';
  };
  return ['front,back,topic,deck', ...cards.map(c=>[c.front,c.back,topic,deck].map(quote).join(','))].join('\r\n');
}

export function shuffle(cards) {
  const copy = cards.slice();
  for (let i=copy.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}

// Reuse only answers from the chosen set, including during a one-question retry.
export function choicesFor(answer, pool) {
  const others=[];
  for (const {back} of pool) {
    if (!matches(back, answer) && !others.some(x=>matches(x,back))) others.push(back);
  }
  return shuffle([answer,...shuffle(others).slice(0,3)]);
}
