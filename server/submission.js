const {get}=require('./db');
const {wordFile}=require('./writing-docx');
const Zip=require('jszip');

exports.mount=(api,{wrap,bad})=>{
  api.post('/assignments/:id/package',wrap(async(req,res)=>{
    const uid=req.user.id;
    const {revision,sources=[],style='author-date'}=req.body||{};
    if(!Array.isArray(sources)||sources.length>100||sources.some(x=>!Number.isSafeInteger(x?.id)||typeof x.revision!=='string')||
      new Set(sources.map(x=>x.id)).size!==sources.length||!['author-date','mla'].includes(style))
      return bad(res,'Select up to 100 distinct references.');
    const draft=get(`SELECT d.* FROM writing_drafts d JOIN assignments a ON a.id=d.assignment_id AND a.subject_id=d.subject_id
      WHERE a.id=? AND d.user_id=? AND a.user_id=?`,Number(req.params.id),uid,uid);
    if(!draft)return bad(res,'Save a linked writing draft first.',404);
    if(draft.revision!==revision)return bad(res,'Draft changed. Reopen the package to review it.',409);
    const selected=[];
    for(const ref of sources){
      const row=get('SELECT title,details,revision FROM research_sources WHERE user_id=? AND subject_id=? AND id=?',uid,draft.subject_id,ref.id);
      if(!row||row.revision!==ref.revision)return bad(res,'Source unavailable or changed. Reopen the package.',409);
      selected.push({title:row.title,details:JSON.parse(row.details)});
    }
    const {plain}=await import('../public/js/writing.mjs');
    const {bibliography}=await import('../public/js/research.mjs');
    const content=JSON.parse(draft.content);
    if(!plain(content).trim())return bad(res,'Write something in your draft first.');
    const zip=new Zip();
    zip.file('Assignment.docx',await wordFile({title:draft.title,content}));
    if(selected.length)zip.file('References.txt',bibliography(selected,style));
    const data=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
    res.set({'Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="Assignment-package.zip"','Content-Type':'application/zip'}).send(data);
  }));
};
