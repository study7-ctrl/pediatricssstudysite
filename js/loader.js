/* ============================================================
   Peds Study Lab - LOADER
   Reads data/config.json + data/manifest.json + every lesson file
   listed in the manifest, then starts the app (js/app.js).
   You normally never need to edit this file.
   ============================================================ */

/* Containers the app expects. The loader fills them. */
const SUBJ={},DOCS={},NB={},NB_BY_SUBJ={};
const L=[],Q=[],W=[],NOTES={};
const WIMG=f=>`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=640`;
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

  function addPack(entry,pack){
    if(!pack||!pack.lesson||!pack.lesson.id||!pack.lesson.n)
      throw new Error(entry.file+" is missing the lesson id or title.");
    if(pack.lesson.id!==entry.id)
      problems.push(entry.file+": lesson id is \""+pack.lesson.id+"\" but manifest says \""+entry.id+"\".");
    if(L.some(x=>x.id===pack.lesson.id))
      throw new Error("Duplicate lesson id \""+pack.lesson.id+"\" in "+entry.file+".");
    if(pack.doctor&&pack.doctor.id&&pack.doctor.name) DOCS[pack.doctor.id]=pack.doctor.name;
    if(pack.subject&&pack.subject.id&&pack.subject.name) SUBJ[pack.subject.id]=pack.subject.name;
    L.push(pack.lesson);
    if(pack.note) NOTES[pack.lesson.id]=pack.note;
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

    /* load every lesson file at the same time, keep manifest order */
    const results=await Promise.all(manifest.map(entry=>
      getJSON(entry.file).then(pack=>({entry,pack}),err=>({entry,err}))));
    results.forEach(r=>{
      if(r.err){ problems.push(r.err.message); return; }
      try{ addPack(r.entry,r.pack); }catch(e){ problems.push(e.message); }
    });

    if(!L.length){ fatal("No lessons could be loaded",problems.join("<br>")); return; }

    /* start the app */
    const s=document.createElement("script");
    s.src="js/app.js";
    s.onload=()=>{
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
