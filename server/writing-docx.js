// Minimal WordprocessingML export. All input text goes into escaped text nodes.
const Zip=require('jszip');
const escapeXML=s=>s.toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const marks={strong:'<w:b/>',em:'<w:i/>',s:'<w:strike/>',u:'<w:u w:val="single"/>',
  sub:'<w:vertAlign w:val="subscript"/>',sup:'<w:vertAlign w:val="superscript"/>'};
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function paragraphs({title,content}){
  const output=[];
  let runs=[],indent=0;
  function flush(){
    if(!runs.length)return;
    const props=indent?'<w:pPr><w:ind w:left="'+(indent*360)+'"/></w:pPr>':'';
    output.push('<w:p>'+props+runs.join('')+'</w:p>');
    runs=[];
  }
  function add(s,style){
    const value=escapeXML(s).replace(/\r?\n/g,'</w:t><w:br/><w:t xml:space="preserve">');
    runs.push('<w:r><w:rPr>'+style+'</w:rPr><w:t xml:space="preserve">'+value+'</w:t></w:r>');
  }
  function visit(nodes,style='',list=''){
    let count=0;
    for(const node of nodes){
      if(typeof node==='string'){add(node,style);continue;}
      const [tag,children]=node;
      if(tag==='br'){runs.push('<w:r><w:br/></w:r>');continue;}
      if(marks[tag]){visit(children,style+marks[tag],list);continue;}
      flush();
      if(tag==='li')add(list==='ol'?++count+'. ':'• ',style);
      const nested=['blockquote','ol','ul'].includes(tag);
      if(nested)indent++;
      const heading=tag==='h2'||tag==='h3'?'<w:b/><w:sz w:val="'+(tag==='h2'?32:26)+'"/>':'';
      visit(children,style+heading,tag);
      flush();
      if(nested)indent--;
    }
  }
  add(title,'<w:b/><w:sz w:val="38"/>');flush();
  visit(content);flush();
  return output.join('');
}
exports.wordFile=async data=>{
  const archive=new Zip();
  archive.file('[Content_Types].xml',xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  archive.file('_rels/.rels',xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  archive.file('word/document.xml',xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs(data)+'<w:sectPr/></w:body></w:document>');
  return archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
};
