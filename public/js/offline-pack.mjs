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
    node('footer','This file works without a connection. Practice stays on this page and clears when you close it.'));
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
  function play(cards){
    let i=0;
    const retry=[];
    function next(){
      const c=cards[i];
      if(!c){
        stage.replaceChildren(node('h2','Round complete'),node('p',(i-retry.length)+' of '+i+' remembered'));
        if(retry.length)stage.append(action('Retry missed cards',()=>play(retry)));
        stage.append(action('Review all',()=>play(data.cards)));
      }else{
        const input=node('textarea');input.placeholder='Type an answer or recall it silently';input.setAttribute('aria-label','Your answer');
        const card=node('article');
        card.append(node('small','CARD '+(i+1)+' / '+cards.length),node('h2',c.front),input);
        const show=action('Reveal answer',()=>{
          show.remove();input.readOnly=true;
          const again=action('Try again later',()=>{retry.push(c);i++;next();});
          card.append(node('p',c.back),again,action('Remembered',()=>{i++;next();}));
          again.focus();
        });
        card.append(show);stage.replaceChildren(card);
      }
      stage.focus();
    }
    next();
  }
  stage.tabIndex=-1;
  if(data.cards.length)bar.append(action('Practise cards',()=>play(data.cards)));
  bar.append(action('Browse material',read),action('Print',()=>window.print()));
  if(data.cards.length)play(data.cards);else read();
}
const css=`
*{box-sizing:border-box}body{background:#f5f3fc;color:#27243f;font:17px/1.6 system-ui;margin:0}
main{max-width:760px;margin:auto;padding:5vh 5%;overflow-wrap:anywhere}
h1,h2{line-height:1.16}h1{font:2.6rem Georgia;margin:.4em 0}
small{font-weight:700;letter-spacing:.12em;color:#524391}
article{background:white;border:1px solid #ded9ec;border-radius:24px;padding:clamp(16px,4vw,32px);margin:1rem 0}
article p{white-space:pre-wrap}textarea,input{font:inherit;width:100%;padding:12px;display:block;border:1px solid #81799e;border-radius:12px;margin:1em 0}
button{cursor:pointer;background:#5443b2;color:white;font:inherit;padding:10px 16px;border-radius:12px;margin:4px 6px 4px 0;border:0}
nav button{background:#e3dffd;color:#332b62}footer{margin-top:2rem;font-size:.9rem}
@media print{body{background:white}article{break-inside:avoid}nav,button,input,footer{display:none}}
`;
export function packHTML(data){
  const payload=JSON.stringify(data).replace(/</g,'\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Lumen offline</title><style>${css}</style></head><body><main></main><script type="application/json" id="pack">${payload}</script><script>(${reader.toString()})()</script></body></html>`;
}
