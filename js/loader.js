/* ============================================================
   Peds Study Lab - LOADER
   Reads data/config.json + data/manifest.json + every lesson file
   listed in the manifest, then starts the app (js/app.js).
   You normally never need to edit this file.
   ============================================================ */

const VERSION="8.5";
/* Containers the app expects. The loader fills them. */
const SUBJ={},DOCS={},NB={},NB_BY_SUBJ={};
const L=[],Q=[],W=[],NOTES={},IMGMAP={};
const WIMG=f=>`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=640`;
/* Fills in anything a hand-made or AI-made lesson forgot, so one missing field can't break the page. */
function normLesson(l,note){
  ["kn","one","tr","cf","ck","at","mc","lk","cd","rp"].forEach(k=>{ if(!Array.isArray(l[k])) l[k]=[]; });
  if(!l.sn) l.sn=l.n;
  if(!l.c) l.c="#6366f1";
  if(typeof l.dn!=="number") l.dn=99;
  if(!l.s) l.s="other";
  if(!l.dr) l.dr="other";
  if(!SUBJ[l.s]) SUBJ[l.s]=l.s==="other"?"Other":l.s;
  if(!DOCS[l.dr]) DOCS[l.dr]=l.dr==="other"?"Other":l.dr;
  if(typeof l.o!=="string") l.o=""; if(typeof l.a!=="string") l.a="";
  if(typeof note==="string") return {t:note,exact:false};
  if(note&&typeof note==="object"){ if(typeof note.t!=="string") note.t=""; if(typeof note.exact!=="boolean") note.exact=!!note.exact; }
  return note;
}
const getNb=l=>l.nb||NB_BY_SUBJ[l.s]||NB.gastro;

(function(){
  const problems=[];
  const box=()=>document.getElementById("m");

  function fatal(title,detail){
    box().innerHTML=
      '<div class="cd" style="border-color:var(--no-bd);background:var(--no)">'+
      '<b>⚠️ '+title+'</b><br><br>'+detail+'</div>';
  }

  async function getJSON(path){
    let res;
    try{ res=await fetch(path,{cache:"no-cache"}); }
    catch(e){ throw new Error("Could not load "+path+" (network/file access problem)."); }
    if(!res.ok) throw new Error("Could not find "+path+" (error "+res.status+"). Check the file name and that it was uploaded.");
    try{ return await res.json(); }
    catch(e){ throw new Error(path+" has a typo (invalid JSON): "+e.message); }
  }

  /* AUTO-DISCOVERY: on GitHub Pages, ask GitHub which files are in the data
     folder, so a lesson file you drop in works without editing manifest.json.
     If anything goes wrong this quietly does nothing and the manifest is used. */
  async function discoverExtras(manifest){
    try{
      if(!/\.github\.io$/i.test(location.hostname)) return [];
      const user=location.hostname.split(".")[0];
      const repo=location.pathname.split("/")[1];
      if(!repo||/\.html?$/i.test(repo)) return [];
      const res=await fetch("https://api.github.com/repos/"+user+"/"+repo+"/contents/data");
      if(!res.ok) return [];
      const known=new Set(manifest.map(m=>m.file));
      return (await res.json())
        .filter(f=>f.type==="file"&&/\.json$/i.test(f.name)&&!/^(config|manifest|images)\.json$/i.test(f.name)&&!f.name.startsWith("_")&&!known.has("data/"+f.name))
        .sort((a,b)=>a.name.localeCompare(b.name))
        .map(f=>({id:f.name.replace(/\.json$/i,""),file:"data/"+f.name,auto:true}));
    }catch(e){return [];}
  }

  function addPack(entry,pack){
    if(!pack||!pack.lesson||!pack.lesson.id||!pack.lesson.n)
      throw new Error(entry.file+" is missing the lesson id or title.");
    if(!entry.auto&&pack.lesson.id!==entry.id)
      problems.push(entry.file+": lesson id is \""+pack.lesson.id+"\" but manifest says \""+entry.id+"\".");
    if(L.some(x=>x.id===pack.lesson.id))
      throw new Error("Duplicate lesson id \""+pack.lesson.id+"\" in "+entry.file+".");
    if(pack.doctor&&pack.doctor.id&&pack.doctor.name) DOCS[pack.doctor.id]=pack.doctor.name;
    if(pack.subject&&pack.subject.id&&pack.subject.name) SUBJ[pack.subject.id]=pack.subject.name;
    const nt=normLesson(pack.lesson,pack.note);
    L.push(pack.lesson);
    if(nt) NOTES[pack.lesson.id]=nt;
    (pack.questions||[]).forEach(q=>{ if(q&&q.id) Q.push(q); });
    (pack.written||[]).forEach(w=>{ if(w&&w.id) W.push(w); });
  }

  async function boot(){
    if(location.protocol==="file:"){
      fatal("Open this through the website, not by double-clicking the file",
        "Browsers block a page from reading its data files when it is opened straight from your computer. "+
        "It works normally once it is on GitHub Pages (or any web server).");
      return;
    }
    let cfg,manifest;
    try{
      cfg=await getJSON("data/config.json");
      manifest=await getJSON("data/manifest.json");
    }catch(e){ fatal("Could not start the app",e.message); return; }

    Object.assign(SUBJ,cfg.subjects||{});
    Object.assign(DOCS,cfg.doctors||{});
    Object.assign(NB,cfg.notebooks||{});
    Object.entries(cfg.notebookBySubject||{}).forEach(([s,k])=>{ NB_BY_SUBJ[s]=NB[k]||k; });

    /* optional shared photo list (data/images.json) */
    try{ const ir=await fetch("data/images.json",{cache:"no-cache"}); if(ir.ok) Object.assign(IMGMAP,(await ir.json()).images||{}); }catch(e){}

    /* load every lesson file at the same time, keep manifest order */
    const extras=await discoverExtras(manifest);
    const results=await Promise.all(manifest.concat(extras).map(entry=>
      getJSON(entry.file).then(pack=>({entry,pack}),err=>({entry,err}))));
    results.forEach(r=>{
      if(r.err){ if(!r.entry.auto) problems.push(r.err.message); return; }
      try{ addPack(r.entry,r.pack); }catch(e){ problems.push(e.message); }
    });

    if(!L.length){ fatal("No lessons could be loaded",problems.join("<br>")); return; }

    /* start the app */
    const s=document.createElement("script");
    s.src="js/app.js?v="+VERSION;
    s.onload=()=>{
      const v=document.getElementById("ver");
      if(v) v.textContent="Peds Study Lab · version "+VERSION+" · "+L.length+" lessons · photo finder "+(typeof atlasFind==="function"?"✓ installed":"✗ MISSING (old app.js is being served)");
      if(problems.length){
        const d=document.createElement("div");
        d.className="cd";
        d.style.cssText="border-color:var(--no-bd);background:var(--wn);margin:10px 14px";
        d.innerHTML="<b>⚠️ Some lessons were skipped:</b><br>"+problems.join("<br>");
        document.querySelector(".w").prepend(d);
      }
    };
    s.onerror=()=>fatal("Could not load js/app.js","Check that the js folder was uploaded.");
    document.body.appendChild(s);
  }
  boot();
})();
