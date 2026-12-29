// Original, text-free landscape banners. All shapes and colours are local.
// The same artwork goes on the gallery card, the Home banner and the PNG.
const NS='http://www.w3.org/2000/svg';
function element(name,props){
  const node=document.createElementNS(NS,name);
  for(const [key,value] of Object.entries(props))node.setAttribute(key,value);
  return node;
}
let nextId=0;
const sky={
  coast:['#f0b1c4','#ffc786','#ffe3ac'],forest:['#88d5c7','#cff5cc','#ffeda6'],
  peaks:['#7072aa','#f1b6bf','#ffdebb'],harbour:['#76497a','#de7891','#ffcc9c'],
  aurora:['#19193b','#2f527e','#5dd0c9'],dunes:['#f1c7a6','#ffb088','#ffdfad']
};
export function landscape(key){
  const svg=element('svg',{viewBox:'0 0 480 160',width:480,height:160,preserveAspectRatio:'xMidYMid slice','aria-hidden':'true',focusable:'false'});
  const gradient=(colours,angle=0)=>{
    const id='ch7-art-'+(++nextId);
    const grad=element('linearGradient',{id,x1:0,x2:angle,y1:0,y2:1});
    colours.forEach((c,i)=>grad.append(element('stop',{offset:i/(colours.length-1),'stop-color':c})));
    svg.append(grad);
    return 'url(#'+id+')';
  };
  const path=(fill,d,extra={})=>svg.append(element('path',{fill,d,...extra}));
  const circle=(fill,cx,cy,r,opacity=1)=>svg.append(element('circle',{fill,cx,cy,r,opacity}));
  const line=(stroke,d,width=1)=>path('none',d,{stroke,'stroke-width':width,'stroke-linecap':'round'});
  const sun=(x,y,r)=>{
    circle('#fff5c6',x,y,r+19,.15);
    circle('#fff5c6',x,y,r+8,.3);
    circle('#fff4cc',x,y,r);
  };
  const pine=(x,y,s,fill)=>path(fill,'M-2 0v-7h-14l8-14h-5l8-15h-4L0-58l9 22H5l8 15H8l8 14H2v7Z',{transform:'translate('+x+' '+y+') scale('+s+')'});
  function birds(x,y){
    for(const [dx,dy,s] of [[-12,7,.7],[8,-2,1],[35,6,.55]])
      path('none','M-8-3Q-2-3 0 2Q2-3 8-3',{stroke:'#422c44','stroke-width':1.7,transform:'translate('+(x+dx)+' '+(y+dy)+') scale('+s+')'});
  }
  path(gradient(sky[key]),'M0 0H480V160H0Z');
  if(key==='coast'){
    sun(304,76,36);
    path('#db848e','M0 60Q85 127 160 98T320 103Q406 96 480 49V160H0Z');
    path(gradient(['#5daab2','#346893']),'M0 103H480V160H0Z');
    for(const [x,y,w] of [[264,106,77],[275,110,55],[301,114,25],[283,120,33],[316,125,19],[295,132,23],[300,144,9]])line('#ffe4a6','M'+x+' '+y+'h'+w,2);
    path('#483d63','M0 46Q90 51 104 105L177 121L87 130L219 152L230 160H0Z');
    path('#232b52','M480 82L415 98L432 102L386 106L421 119L343 133L304 160H480Z');
    birds(175,62);
  }else if(key==='forest'){
    sun(205,72,37);
    path('#7eae8d','M0 103Q45 65 123 91T312 73Q394 51 480 81V160H0Z');
    for(let i=0;i<32;i++)pine(i*17,126,.45+(i*5%11)/23,'#407e71');
    path('#286466','M0 82Q132 102 215 123L480 84V160H0Z');
    path('#d0e9ad','M221 118Q127 125 210 135T165 160H289Q351 149 223 135Q148 129 221 118');
    for(const [x,y,s] of [[22,163,2.2],[80,156,1.7],[131,151,1.2],[369,158,1.4],[408,158,2.1],[471,155,2.6]])pine(x,y,s,'#16434a');
    path('#123944','M0 130L151 149L180 160H0ZM480 118L302 160H480Z');
  }else if(key==='peaks'){
    sun(192,65,27);
    path('#967da2','M0 130L79 48L134 90L202 72L278 110L399 37L480 101V160H0Z');
    path('#514976','M0 130L91 75L148 116L256 26L344 99L391 74L480 112V160H0Z');
    path('#fbe5cf','M185 85L256 26L317 77L273 57L284 79L250 53L219 79L227 66Z');
    path('#75628e','M256 26L241 45L211 93L194 99L155 148L310 139L261 112L250 53L219 79L227 66L185 85Z');
    path('#2e3059','M0 96L120 141L222 106L240 114L309 90L377 123L480 69V160H0Z');
    for(let i=0;i<27;i++)pine(i*19,168,.2+Math.abs(i-12)/15,'#202441');
  }else if(key==='harbour'){
    sun(354,79,32);
    path('#8e456b','M0 49Q86 58 170 101L286 105Q384 73 480 55V160H0Z');
    path(gradient(['#b66381','#584771']),'M0 98H480V160H0Z');
    path('#312549','M0 96L118 70L137 86L164 81L219 113H0ZM480 46Q437 70 410 97L382 109L480 123Z');
    path('#ffe4b2','M270 51V110H237ZM275 67L301 110H275Z');
    path('#2e2547','M232 113H305L291 120H243Z');
    for(let i=0;i<6;i++)line('#ffc6a0','M'+(337+i%3*5)+' '+(101+i*5)+'h'+(38-i*5),2);
    line('#d99196','M197 122H316M231 126H278M266 131H288M243 138H261',1.8);
    path('#292347','M0 133Q124 138 175 160H0ZM480 106Q407 124 364 160H480Z');
    birds(178,48);
  }else if(key==='aurora'){
    for(let i=0;i<52;i++)circle('#e6ffff',(41*i)%480,(13*i*i+17*i)%86,1-i%4*.16);
    path(gradient(['#92ffcc','#19cacd','#443884'],.6),'M-10 32Q112 126 219 31T499 49V69Q350-4 232 72T-10 32',{opacity:.83});
    path(gradient(['#574493','#9fceff','#69ffca'],.4),'M-1 26Q126 121 253 55T481 86Q372 10 245 70T-1 26',{opacity:.72});
    path('#274161','M0 84L101 60L135 98L174 86L216 108L338 80L414 102L480 74V160H0Z');
    path('#142549','M0 118Q80 81 208 132Q354 92 480 107V160H0Z');
    for(let i=0;i<31;i++)pine(i*16,165,.45+(i*13%5)*.11+Math.abs(16-i)/30,'#0d1935');
    path('#0d1935','M0 143Q260 153 480 146V160H0Z');
  }else{
    sun(263,67,36);
    path('#e99e61','M0 83C170 135 246 46 353 77L480 102V160H0Z');
    path('#d57555','M0 59C112 37 133 131 283 102L480 67V160H0Z');
    path('#ffc177','M0 59Q136 32 165 128L95 160H0Z');
    path('#a34149','M0 121Q157 161 321 91Q416 50 480 78V160H0Z');
    path('#f5975b','M333 160Q440 95 321 91Q416 50 480 78V160Z');
    path('#713145','M0 121Q82 97 145 117T294 152Q353 160 480 101V160H0Z');
    birds(133,42);
  }
  return svg;
}

export async function downloadBanner(key){
  const image=new Image();
  image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(landscape(key)));
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=1920;canvas.height=640;
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  const link=document.createElement('a');
  link.href=canvas.toDataURL('image/png');
  link.download='Lumen-'+key+'.png';
  link.click();
}
