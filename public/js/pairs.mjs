const key=s=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/g,' ');
export function playable(cards){
  const plain=cards.filter(c=>!c.image_id&&[c.front,c.back].every(x=>x.trim()&&x.length<=140&&!/[{}]/.test(x))&&key(c.front)!==key(c.back));
  const unique=new Map();
  for(const c of plain){
    const k=JSON.stringify([key(c.front),key(c.back)]);
    if(!unique.has(k))unique.set(k,c);
  }
  const counts={front:new Map(),back:new Map()};
  for(const c of unique.values())for(const side of ['front','back']){
    const id=key(c[side]);
    counts[side].set(id,1+(counts[side].get(id)||0));
  }
  return [...unique.values()].filter(c=>['front','back'].every(side=>counts[side].get(key(c[side]))===1));
}
export function shuffle(list){
  const copy=list.slice();
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
export function newRound(cards){
  const matched=new Set(),missed=new Set();
  let attempts=0;
  return {
    tryPair(front,back){
      if(!cards.includes(front)||!cards.includes(back)||matched.has(front)||matched.has(back))return;
      attempts++;
      if(front===back)matched.add(front);
      else {missed.add(front);missed.add(back);}
      return front===back;
    },
    get attempts(){return attempts;},
    get count(){return matched.size;},
    get retry(){return [...missed];}
  };
}
