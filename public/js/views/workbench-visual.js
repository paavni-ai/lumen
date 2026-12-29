import { h, toast, confirmDialog, field, modal } from '../kit.js';
import { palette, tools, descendants, outline } from '../workbench.mjs';
import { bar, button, options, hint, download } from './workbench-ui.js';

function paint(ctx, {tool,color,size,points,label}) {
  const [x,y,a,b] = points;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = size;
  ctx.beginPath();
  if (tool==='Text') {
    ctx.font = '600 '+(16+size*3)+'px sans-serif';
    const width = Math.min(1180,ctx.measureText(label).width);
    ctx.fillText(label, Math.min(x,1190-width), Math.max(y,ctx.lineWidth*3+18),1180);
  } else if (tool==='Box') ctx.rect(x,y,a-x,b-y);
  else if (tool==='Ellipse') ctx.ellipse((a+x)/2,(b+y)/2,Math.abs(a-x)/2,Math.abs(b-y)/2,0,0,Math.PI*2);
  else {
    if (tool==='Marker') { ctx.lineWidth *= 5; ctx.globalAlpha = 0.32; }
    if (tool==='Eraser') { ctx.lineWidth *= 6; ctx.globalCompositeOperation = 'destination-out'; }
    ctx.moveTo(x,y);
    if (points.length===2) ctx.lineTo(x,y);
    for (let i=2; i<points.length; i+=2) ctx.lineTo(points[i],points[i+1]);
    if (tool==='Arrow') {
      const angle = Math.atan2(b-y,a-x);
      for (const side of [-0.55,0.55]) {
        ctx.moveTo(a,b);
        ctx.lineTo(a-(15+size)*Math.cos(angle+side),b-(15+size)*Math.sin(angle+side));
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

const canvas = label=>h('canvas',{width:1200,height:720,'aria-label':label});
export function preview(content) {
  const sheet = canvas('Whiteboard reference');
  const ctx = sheet.getContext('2d');
  for (const s of content.strokes) paint(ctx,s);
  return sheet;
}
function composite(base, grid) {
  const result = canvas('Whiteboard image'), ctx = result.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0,0,1200,720);
  if (grid) {
    ctx.fillStyle = '#ccd4e1';
    for (let x=15;x<1200;x+=30) for (let y=15;y<720;y+=30) ctx.fillRect(x-1,y-1,2,2);
  }
  ctx.drawImage(base,0,0);
  return result;
}

export function boardImage(content) {
  return composite(preview(content),content.grid);
}

export function boardView({content:c,name,changed}) {
  const board = canvas('Whiteboard. Drag to draw, or select Text and use Place at centre.');
  const ctx = board.getContext('2d');
  let tool = 'Pen', color = palette[0], size = 3, active, pointer;
  const undo = [], redo = [];
  const committed = preview(c);
  const pad = h('div',{class:'wb-paper'},board);
  const label = h('input',{type:'text',placeholder:'Label to place',maxlength:80,'aria-label':'Label to place'});
  const labels = bar(label,button('Place at centre',()=>{
    if (label.value.trim()) push({tool:'Text',size,color,label:label.value.trim(),points:[600,360]});
    else label.focus();
  }));
  labels.hidden = true;
  const buttons = tools.map(t=>button(t,()=>{
    tool = t;
    labels.hidden = t!=='Text';
    if (t==='Text') label.focus();
    update();
  }));
  const colors = palette.map((v,i)=>button('',()=>{color=v;update();},'wb-swatch',{
    'aria-label':['Ink','Blue','Green','Rose','Amber','Violet'][i],style:{'--swatch':v}
  }));
  function restore(from,to) {
    if (!from.length) return;
    to.push(c.strokes);
    c.strokes = from.pop();
    changed();
    update();
  }
  const back = button('Undo',()=>restore(undo,redo));
  const forward = button('Redo',()=>restore(redo,undo));
  const clear = button('Clear',async()=>{
    if (await confirmDialog('Clear whiteboard?', 'Remove all marks on this sheet. You can undo while the board stays open.', 'Clear')) push(null);
  });
  const rename = button('Edit labels',()=>{
    const marks = c.strokes.filter(s=>s.tool==='Text');
    const fields = marks.map((mark,i)=>field('Label '+(i+1),
      h('input',{type:'text',maxlength:80,value:mark.label})));
    const close = modal('Edit whiteboard labels',h('div',{class:'wb-stack'},
      hint('Clear a field to remove its label. Labels stay in their original positions.'),
      fields,
      button('Apply labels',()=>{
        if (!board.isConnected) return close();
        const replacements = new Map(marks.map((m,i)=>[m,fields[i].querySelector('input').value.trim()]));
        commit(c.strokes.flatMap(mark=>{
          if (!replacements.has(mark)) return [mark];
          const label = replacements.get(mark);
          return label?[{...mark,label}]:[];
        }));
        close();
      },'')));
  });
  const grid = button('Dots',()=>{ c.grid=!c.grid; changed();update(); });
  function render() {
    ctx.clearRect(0,0,1200,720);
    ctx.drawImage(committed,0,0);
    if (active) paint(ctx,active);
  }
  function update() {
    pad.classList.toggle('wb-dots',c.grid);
    grid.setAttribute('aria-pressed',String(c.grid));
    buttons.forEach((el,i)=>el.setAttribute('aria-pressed',String(tool===tools[i])));
    colors.forEach((el,i)=>el.setAttribute('aria-pressed',String(color===palette[i])));
    back.disabled = !undo.length;
    forward.disabled = !redo.length;
    clear.disabled = !c.strokes.length;
    rename.disabled = !c.strokes.some(s=>s.tool==='Text');
    const base = committed.getContext('2d');
    base.clearRect(0,0,1200,720);
    c.strokes.forEach(s=>paint(base,s));
    render();
  }
  function push(mark) {
    if (mark && c.strokes.length>=1500) { toast('Start a new sheet or undo a mark. This board holds 1,500 marks.',true); render(); return; }
    commit(mark ? [...c.strokes,mark] : []);
  }
  function commit(strokes) {
    undo.push(c.strokes);
    if (undo.length>60) undo.shift();
    redo.length = 0;
    c.strokes = strokes;
    update();
    changed();
  }
  function position(e) {
    const r = board.getBoundingClientRect();
    return [Math.min(1200,Math.max(0,Math.round((e.clientX-r.left)*1200/r.width))),
      Math.min(720,Math.max(0,Math.round((e.clientY-r.top)*720/r.height)))];
  }
  board.onpointerdown = e=>{
    if (active || e.button!==0) return;
    if (tool==='Text' && !label.value.trim()) { label.focus(); toast('Type a label first.'); return; }
    const points = position(e);
    if (['Box','Ellipse','Arrow','Line'].includes(tool)) points.push(...points);
    pointer = e.pointerId;
    board.setPointerCapture(pointer);
    active = {tool,size,color,points,label:tool==='Text'?label.value.trim():''};
    render();
  };
  board.onpointermove = e=>{
    if (!active || pointer!==e.pointerId) return;
    const p = active.points, [x,y] = position(e);
    if (active.tool==='Text') active.points = [x,y];
    else if (['Pen','Marker','Eraser'].includes(active.tool)) {
      if (p.length<12000 && Math.hypot(p.at(-2)-x,p.at(-1)-y)>=2) p.push(x,y);
    } else { p[2]=x; p[3]=y; }
    render();
  };
  board.onpointerup = e=>{
    if (!active || pointer!==e.pointerId) return;
    board.onpointermove(e);
    const finished = active;
    active = null;
    push(finished);
  };
  board.onlostpointercapture = e=>{ if (pointer===e.pointerId) {active=null;render();} };
  update();
  return h('div',{class:'wb-stack'},bar(buttons),
    bar(colors,options('Stroke size',[[3,'Fine'],[6,'Medium'],[10,'Broad']],size,v=>size=Number(v)),
      grid,back,forward,rename,clear,button('Download PNG',()=>{
        composite(committed,c.grid).toBlob(blob=>{ if (blob) download(name(),'.png',blob,'image/png'); });
      },'soft')),labels,pad,hint('Drag with a finger, stylus or mouse. The eraser removes ink and keeps the dots.'));
}

// Each leaf gets one row. Internal nodes are centred over their children.
function diagram(nodes, selected, select) {
  const svg = (tag,attrs)=>{
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,value));
    return el;
  };
  const graph = svg('svg',{role:'group','aria-label':'Mind map'});
  const items = [], links = [];
  let leaves = 0, levels = 0;
  function place(n, depth, ink) {
    levels = Math.max(levels,depth);
    const children = nodes.filter(k=>k.parent===n.id).map((child,i)=>place(child,depth+1,depth?ink:palette[1+i%5]));
    const x = 16 + depth*242;
    const y = children.length ? (children[0].y + children.at(-1).y)/2 : 62 + 124*leaves++;
    for (const child of children) links.push(svg('path',{
      d:'M '+(x+194)+' '+y+' C '+(x+221)+' '+y+' '+(x+211)+' '+child.y+' '+child.x+' '+child.y,
      fill:'none',stroke:child.ink,'stroke-width':2
    }));
    const group = svg('g',{transform:'translate('+x+' '+y+')',role:'button',tabindex:0,'aria-label':n.label,'aria-pressed':selected===n.id});
    group.append(svg('rect',{x:0,y:-49,width:194,height:98,rx:16,fill:selected===n.id?ink:'#fff',stroke:ink,'stroke-width':2}));
    const chars = Array.from(n.label), lines = [];
    while (chars.length) lines.push(chars.splice(0,15).join(''));
    lines.forEach((line,i)=>{
      const text = svg('text',{x:97,y:5+(i-(lines.length-1)/2)*19,'text-anchor':'middle',fill:selected===n.id?'white':ink,'font-family':'sans-serif','font-weight':600,'font-size':14});
      text.textContent = line;
      if (line.length>12) { text.setAttribute('textLength',160);text.setAttribute('lengthAdjust','spacingAndGlyphs'); }
      group.append(text);
    });
    if (select) {
      group.onclick = ()=>select(n.id);
      group.onkeydown = e=>{ if (['Enter',' '].includes(e.key)) {e.preventDefault(); select(n.id);} };
    } else {
      for (const attr of ['role','tabindex','aria-label','aria-pressed']) group.removeAttribute(attr);
    }
    items.push(group);
    return { x,y,ink };
  }
  place(nodes[0],0,palette[0]);
  graph.setAttribute('width',226+levels*242);
  graph.setAttribute('height',leaves*124);
  graph.append(...links,...items);
  return graph;
}

// Use a wrapping outline when scaling one diagram onto paper would
// make the labels illegible or clip a large tree across page breaks.
export function mapImage(nodes) {
  const graph = diagram(nodes,null,null);
  const width = Number(graph.getAttribute('width')), height = Number(graph.getAttribute('height'));
  if (width>900 || height>920) {
    return h('div',{class:'wb-outline'},outline(nodes).map(n=>{
      const parent = nodes.find(item=>item.id===n.parent);
      return h('div',{style:{paddingInlineStart:Math.min(6,n.depth)*12+'px'}},
        parent?h('span',{},parent.label+' → '):null,h('strong',{},n.label));
    }));
  }
  graph.setAttribute('viewBox','0 0 '+width+' '+height);
  graph.setAttribute('role','img');
  graph.setAttribute('aria-label',outline(nodes).map(n=>n.label).join(', '));
  return graph;
}

export function mapView({content:c,name,changed}) {
  let selected = c.nodes[0].id;
  const view = h('div',{class:'wb-stack'});
  const viewport = h('div',{class:'wb-graph',tabindex:0,'aria-label':'Scrollable idea tree'});
  const history = [], future = [];
  function apply(nodes,id) {
    if (nodes.length>100) return toast('A map can have up to 100 ideas.',true);
    history.push({nodes:c.nodes,id:selected});
    future.length = 0;
    c.nodes = nodes; selected = id;
    changed(); draw(true);
  }
  function rewind(from,to) {
    to.push({nodes:c.nodes,id:selected});
    const item = from.pop();
    c.nodes = item.nodes; selected = item.id;
    changed(); draw(true);
  }
  function draw(focus=false) {
    const node = c.nodes.find(n=>n.id===selected);
    const blocked = descendants(c.nodes,selected);
    const select = id=>{ selected = id;draw(true); };
    const graph = diagram(c.nodes,selected,select);
    const label = h('input',{type:'text','aria-label':'New idea',placeholder:'New idea',maxlength:60,onkeydown:e=>{
      if (e.key==='Enter') add(selected);
    }});
    const edit = h('input',{type:'text','aria-label':'Selected idea',maxlength:60,value:node.label,onkeydown:e=>{
      if (e.key==='Enter') rename();
    }});
    function rename() {
      if (!edit.value.trim()) return toast('Enter an idea.',true);
      apply(c.nodes.map(n=>n===node?{...n,label:edit.value.trim()}:n),selected);
    }
    function add(parent) {
      if (!label.value.trim()) {label.focus();return toast('Type a new idea first.');}
      let id = 1;
      while (c.nodes.some(n=>n.id===id)) id++;
      apply([...c.nodes,{id,parent,label:label.value.trim()}],id);
    }
    const move = node.parent && options('Move under',c.nodes.filter(n=>!blocked.has(n.id)).map(n=>[n.id,n.label]),node.parent,
      v=>apply(c.nodes.map(n=>n===node?{...n,parent:Number(v)}:n),selected));
    const oldScroll = [viewport.scrollLeft,viewport.scrollTop];
    viewport.replaceChildren(graph);
    view.replaceChildren(
      bar(edit,button('Rename',rename,'soft'),move?'Move under':null,move,
        button('Remove branch',async()=>{
          if(await confirmDialog('Remove branch?', 'Remove '+blocked.size+' connected idea(s), including “'+node.label+'”?','Remove'))
            apply(c.nodes.filter(n=>!blocked.has(n.id)),node.parent);
        },'ghost',{disabled:!node.parent})),
      bar(label,button('Add child',()=>add(selected),''),button('Add sibling',()=>add(node.parent),'soft',{disabled:!node.parent}),
        button('Undo',()=>rewind(history,future),'ghost',{disabled:!history.length}),
        button('Redo',()=>rewind(future,history),'ghost',{disabled:!future.length}),
        button('Download SVG',()=>download(name(),'.svg',new XMLSerializer().serializeToString(graph),'image/svg+xml')),
        button('Outline',()=>download(name(),'.txt',outline(c.nodes).map(n=>'  '.repeat(n.depth)+'• '+n.label).join('\n'),'text/plain'))),
      viewport,hint('Select a branch to edit or move it. In Split practice, recall the children of each idea.'));
    viewport.scrollTo(...oldScroll);
    if (focus) graph.querySelector('[aria-pressed=true]').focus();
  }
  draw();
  return view;
}
