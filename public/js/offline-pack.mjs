// This function is embedded in each standalone file. Keep it dependency free.
function reader(){
  const data=JSON.parse(document.getElementById('pack').textContent);
  function node(tag,text){
    const el=document.createElement(tag);
    if(text!=null)el.textContent=text;
    return el;
  }
  function action(text,fn){
    const b=node('button',text);b.onclick=fn;return b;
  }
  const main=document.querySelector('main'),stage=node('section'),bar=node('nav');
  document.title='Lumen · '+data.name;
  main.append(node('small','LUMEN    /    OFFLINE STUDY'),node('h1',data.name),
    node('p','Saved '+data.date+' · '+data.cards.length+' cards · '+data.notes.length+' notes'),bar,stage,
    node('footer',data.cards.length?'This file works without a connection. Save a progress file before closing to keep your place. Anyone with the file can read the material. Typed answers are not saved.':'Anyone with this file can read the material offline.'));
  function read(){
    const input=node('input');input.type='search';input.placeholder='Find a word';input.setAttribute('aria-label','Search offline material');
    const list=node('div');
    function draw(){
      const q=input.value.trim().toLowerCase();
      list.replaceChildren();
      for(const item of [...data.notes,...data.cards]){
        const heading=item.title??item.front,body=item.body??item.back;
        if(!(heading+' '+body).toLowerCase().includes(q))continue;
        const article=node('article');
        article.append(node('h2',heading),node('p',body));list.append(article);
      }
      if(!list.childElementCount)list.append(node('p','No matches.'));
    }
    input.oninput=draw;stage.replaceChildren(input,list);draw();
  }
  // The saved file includes the original material and card indices only.
  // Build from the empty page shell so form values never enter a download.
  const all=data.cards.map((_,index)=>index);
  let round=data.progress || {order:all,index:0,missed:[]};
  const message=node('p');
  message.setAttribute('role','status');
  bar.after(message);
  function download(){
    const copy=document.documentElement.cloneNode(true);
    copy.querySelector('main').replaceChildren();
    copy.querySelector('#pack').textContent=JSON.stringify({...data,progress:round}).replace(/</g,'\\u003c');
    const blob=new Blob(['<!doctype html>'+copy.outerHTML],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=node('a');
    link.href=url;
    link.download='Lumen-progress-'+data.date+'.html';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    message.textContent='Open the new progress file to resume. It includes your material and ratings, without typed answers.';
  }
  function play(order){
    if(order)round={order,index:0,missed:[]};
    message.textContent='';
    const {index,missed}=round;
    const id=round.order[index], c=data.cards[id];
    if(!c){
      stage.replaceChildren(node('h2','Round complete'),node('p',(index-missed.length)+' of '+index+' remembered'));
      if(missed.length)stage.append(action('Retry missed cards',()=>play(missed)));
      stage.append(action('Review all',()=>play(all)));
    }else{
      const input=node('textarea');
      input.placeholder='Type an answer or recall it silently';
      input.setAttribute('aria-label','Your answer');
      const card=node('article');
      const progress=node('progress');
      progress.max=round.order.length;
      progress.value=index;
      progress.setAttribute('aria-label','Cards reviewed');
      card.append(node('small','CARD '+(index+1)+' / '+round.order.length),progress,node('h2',c.front),input);
      function rate(again){
        if(again)missed.push(id);
        round.index++;
        play();
      }
      const show=action('Reveal answer',()=>{
        show.remove();input.readOnly=true;
        const again=action('Try again later',()=>rate(true));
        card.append(node('p',c.back),again,action('Remembered',()=>rate(false)));
        again.focus();
      });
      card.append(show);stage.replaceChildren(card);
    }
    stage.focus();
  }
  stage.tabIndex=-1;
  if(all.length)bar.append(action('Practise cards',()=>play()),action('Save progress file',download));
  bar.append(action('Browse material',read),action('Print',()=>window.print()));
  if(all.length)play();else read();
}
const css=`
*{box-sizing:border-box}body{background:#f5f3fc;color:#27243f;font:17px/1.6 system-ui;margin:0}
main{max-width:760px;margin:auto;padding:5vh 5%;overflow-wrap:anywhere}
h1,h2{line-height:1.16}h1{font:2.6rem Georgia;margin:.4em 0}
small{font-weight:700;letter-spacing:.12em;color:#524391}
article{background:white;border:1px solid #ded9ec;border-radius:24px;padding:clamp(16px,4vw,32px);margin:1rem 0}
article p{white-space:pre-wrap}textarea,input{font:inherit;width:100%;padding:12px;display:block;border:1px solid #81799e;border-radius:12px;margin:1em 0}
button{cursor:pointer;background:#5443b2;color:white;font:inherit;padding:10px 16px;border-radius:12px;margin:4px 6px 4px 0;border:0}
progress{display:block;width:100%;height:.55rem;margin:.65rem 0;accent-color:#5443b2}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #31217f;outline-offset:3px}
nav button{background:#e3dffd;color:#332b62}footer{margin-top:2rem;font-size:.9rem}
@media print{body{background:white}article{break-inside:avoid}nav,button,input,textarea,footer,[role=status]{display:none}}
`;
export function packHTML(data){
  const payload=JSON.stringify(data).replace(/</g,'\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Lumen offline</title><style>${css}</style></head><body><main></main><script type="application/json" id="pack">${payload}</script><script>(${reader.toString()})()</script></body></html>`;
}
