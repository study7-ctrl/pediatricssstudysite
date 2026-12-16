/* STATE, PERSISTENCE & CROSS-DEVICE SYNC */
const $=s=>document.querySelector(s);
let S={};
try{S=JSON.parse(localStorage.getItem("pl2")||"{}");}catch(e){}
S.q=S.q||{};S.c=S.c||{};S.chk=S.chk||{};
S.custom=S.custom||[];
S.img=S.img||{};
S.mode=S.mode||"sub";
S.sub=S.sub||"neph";
S.doc=S.doc||"ipek";
S.les=S.les||"all";
S.tab=S.tab||"guide";
S.cm=S.cm||"all";
if(S.les==="thy") S.les="all";
if(S.sub==="res") S.sub="immu";
if(S.sub==="inf") S.sub="endo";

function applyCustomPacks(){
  (S.custom||[]).forEach(pack=>{
    if(!pack||!pack.lesson||!pack.lesson.id) return;
    const lid=pack.lesson.id;
    if(pack.doctor&&pack.doctor.id&&pack.doctor.name) DOCS[pack.doctor.id]=pack.doctor.name;
    if(pack.subject&&pack.subject.id&&pack.subject.name) SUBJ[pack.subject.id]=pack.subject.name;
    const idx=L.findIndex(x=>x.id===lid);
    const nt=normLesson(pack.lesson,pack.note);
    if(idx>=0) L[idx]=pack.lesson; else L.push(pack.lesson);
    if(nt) NOTES[lid]=nt;
    if(Array.isArray(pack.questions)){
      pack.questions.forEach(q=>{
        if(!q||!q.id) return;
        const qi=Q.findIndex(x=>x.id===q.id);
        if(qi>=0) Q[qi]=q; else Q.push(q);
      });
    }
    if(Array.isArray(pack.written)){
      pack.written.forEach(w=>{
        if(!w||!w.id) return;
        const wi=W.findIndex(x=>x.id===w.id);
        if(wi>=0) W[wi]=w; else W.push(w);
      });
    }
  });
}
applyCustomPacks();

function openImportModal(){
  $("#lectureJsonInput").value="";
  $("#importMsg").textContent="";
  $("#customCount").textContent=(S.custom||[]).length;
  $("#importModal").classList.add("open");
}
function closeImportModal(){$("#importModal").classList.remove("open");}
/* Adds one lecture pack (JSON text). Returns the pack, or throws a readable error. */
function importPackText(raw){
  const clean=raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");
  const pack=JSON.parse(clean);
  if(pack&&pack.images&&!pack.lesson){            /* a photo list exported from the Image atlas */
    S.img=Object.assign(S.img||{},pack.images);
    return {lesson:{n:Object.keys(pack.images).length+" photos",id:null},photos:true};
  }
  if(!pack.lesson||!pack.lesson.id||!pack.lesson.n) throw new Error("Missing lesson id or title");
  S.custom=S.custom||[];
  const existing=S.custom.findIndex(p=>p.lesson&&p.lesson.id===pack.lesson.id);
  if(existing>=0) S.custom[existing]=pack; else S.custom.push(pack);
  applyCustomPacks();
  return pack;
}
function showImported(pack){
  if(!pack.lesson.id){S.tab="atlas";save();render();return;}
  S.mode="doc";S.doc=pack.lesson.dr||S.doc;S.les=pack.lesson.id;S.tab="guide";
  save();render();
  $("#customCount").textContent=S.custom.length;
}
function importLecturePack(){
  const raw=$("#lectureJsonInput").value.trim();
  const msg=$("#importMsg");
  if(!raw){msg.textContent="Please paste a JSON Lecture Pack first, or drop a .json file above.";return;}
  try{
    const pack=importPackText(raw);
    showImported(pack);
    msg.textContent="✅ Added \""+pack.lesson.n+"\"!";
    setTimeout(closeImportModal,900);
  }catch(e){
    msg.textContent="❌ Invalid JSON Lecture Pack: "+e.message;
  }
}
/* Drag & drop / file picker: accepts one or many .json lecture files */
async function importFiles(fileList){
  const files=[...fileList].filter(f=>/\.json$/i.test(f.name));
  const msg=$("#importMsg");
  if(!$("#importModal").classList.contains("open")) openImportModal();
  if(!files.length){msg.textContent="❌ Please drop .json lecture files.";return;}
  const ok=[],bad=[];let last=null;
  for(const f of files){
    try{last=importPackText(await f.text());ok.push(last.lesson.n);}
    catch(e){bad.push(f.name+" ("+e.message+")");}
  }
  if(last) showImported(last);
  msg.textContent=(ok.length?"✅ Added "+ok.length+": "+ok.join(", ")+". ":"")+(bad.length?"❌ Skipped: "+bad.join("; "):"");
  if(ok.length&&!bad.length) setTimeout(closeImportModal,1500);
}
(function setupDrop(){
  const dz=()=>document.getElementById("dropZone");
  const hasFiles=e=>e.dataTransfer&&[...(e.dataTransfer.types||[])].includes("Files");
  window.addEventListener("dragover",e=>{if(!hasFiles(e))return;e.preventDefault();const z=dz();if(z)z.classList.add("over");});
  window.addEventListener("dragleave",e=>{if(e.target===document.documentElement||e.target===document.body){const z=dz();if(z)z.classList.remove("over");}});
  window.addEventListener("drop",e=>{
    if(!hasFiles(e))return;
    e.preventDefault();
    const z=dz();if(z)z.classList.remove("over");
    importFiles(e.dataTransfer.files);
  });
})();
function clearCustomLectures(){
  if(!S.custom||!S.custom.length) return;
  S.custom=[];
  save();
  location.reload();
}

let askReset=false,saveTimer=null,cloudTimer=null;
const hasGAS=()=>typeof window!=="undefined"&&window.google&&google.script&&google.script.run;
delete S.syncId;   /* the old "Sync Link" never worked and is gone */

/* ---------- CLOUD SYNC via a private GitHub Gist (your own GitHub account) ---------- */
var GH_MSG="";
var GH_FILE="peds-study-lab-progress.json";
function ghTok(){try{return localStorage.getItem("pl_gh_token")||"";}catch(e){return "";}}
function ghId(){try{return localStorage.getItem("pl_gh_gist")||"";}catch(e){return "";}}
function ghOn(){return !!(ghTok()&&ghId());}
function ghSet(k,v){try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k);}catch(e){}}
async function ghApi(path,opt){
  opt=opt||{};
  let r;
  try{
    r=await fetch("https://api.github.com"+path,{method:opt.method||"GET",body:opt.body,cache:"no-store",
      headers:Object.assign({Accept:"application/vnd.github+json",Authorization:"Bearer "+ghTok()},opt.headers||{})});
  }catch(err){throw new Error("Couldn't reach GitHub. Check your internet connection and try again.");}
  if(r.status===401){const e=new Error("GitHub did not accept this token (it may be mistyped or expired).");e.auth=true;throw e;}
  if(r.status===403||r.status===404){const e=new Error("GitHub refused the request (error "+r.status+"). Make sure the token has the “gist” box ticked.");throw e;}
  if(!r.ok) throw new Error("GitHub error "+r.status);
  return r.json();
}
async function ghReadGist(id){
  const g=await ghApi("/gists/"+id);
  const f=g.files&&g.files[GH_FILE];
  if(!f) return null;
  if(f.truncated&&f.raw_url){const r=await fetch(f.raw_url,{cache:"no-store"});return r.ok?r.text():null;}
  return f.content;
}
async function ghFindGist(){
  for(let p=1;p<=5;p++){
    const list=await ghApi("/gists?per_page=100&page="+p);
    const hit=list.find(g=>g.files&&g.files[GH_FILE]);
    if(hit) return hit.id;
    if(list.length<100) break;
  }
  return "";
}
async function ghCreate(raw){
  const g=await ghApi("/gists",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({description:"Peds Study Lab progress (private backup)",public:false,files:{[GH_FILE]:{content:raw}}})});
  return g.id;
}
async function ghPush(){
  if(!ghOn()) return;
  await ghApi("/gists/"+ghId(),{method:"PATCH",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({files:{[GH_FILE]:{content:JSON.stringify(S)}}})});
}
/* newest copy wins: load the cloud copy if it is newer, otherwise upload ours */
async function ghPull(){
  if(!ghOn()) return;
  const raw=await ghReadGist(ghId());
  let rts=0;
  if(raw){try{rts=JSON.parse(raw).ts||0;}catch(e){}mergeRemote(raw);}
  if((S.ts||0)>rts) await ghPush();
}
function ghFail(e){
  if(e&&e.auth){ghSet("pl_gh_token","");ghSet("pl_gh_gist","");}
  GH_MSG="⚠️ "+((e&&e.message)||"Could not reach GitHub")+" Your progress is still saved on this device.";
  updateSyncUI();
}
async function ghConnect(){
  const st=$("#syncStatusTxt"),tok=($("#ghToken").value||"").trim();
  if(!/^\S{20,}$/.test(tok)){GH_MSG="";st.textContent="Please paste the whole token you copied from GitHub (it starts with ghp_).";return;}
  st.textContent="Connecting to GitHub…";
  ghSet("pl_gh_token",tok);ghSet("pl_gh_gist","");
  try{
    await ghApi("/user");
    let id=await ghFindGist();
    if(id){ghSet("pl_gh_gist",id);await ghPull();}
    else{id=await ghCreate(JSON.stringify(S));ghSet("pl_gh_gist",id);}
    $("#ghToken").value="";GH_MSG="";
    flashSaved("Cloud connected ☁️");
  }catch(e){ghSet("pl_gh_token","");ghSet("pl_gh_gist","");GH_MSG="⚠️ Could not connect: "+e.message;}
  updateSyncUI();
}
async function ghSyncNow(){
  const st=$("#syncStatusTxt");st.textContent="Syncing…";
  try{await ghPull();GH_MSG="";flashSaved("Cloud synced ☁️");}catch(e){ghFail(e);return;}
  updateSyncUI();
}
function ghDisconnect(){
  ghSet("pl_gh_token","");ghSet("pl_gh_gist","");GH_MSG="Disconnected from this device. Your cloud copy is still in your GitHub account.";
  updateSyncUI();
}
function updateSyncUI(){
  const st=$("#syncStatusTxt"),setup=$("#ghSetup"),act=$("#ghActive");
  if(!st) return;
  if(ghOn()){
    st.textContent=GH_MSG||"✅ Connected. Your progress saves to a private Gist in your GitHub account automatically.";
    setup.style.display="none";act.style.display="flex";
  }else{
    st.textContent=GH_MSG||"Not connected yet. Follow the 3 steps below (one time per device).";
    setup.style.display="block";act.style.display="none";
  }
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&ghOn()) ghPull().catch(ghFail);});

function applyTheme(){
  if(S.theme) document.documentElement.setAttribute("data-theme",S.theme);
  else document.documentElement.removeAttribute("data-theme");
}
function toggleTheme(){
  const cur=S.theme||(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
  S.theme=cur==="dark"?"light":"dark";
  applyTheme();
  save();
}
applyTheme();

function flashSaved(txt){
  const b=$("#savedBadge");
  if(!b) return;
  b.textContent=txt||"Saved ✓";
  b.classList.add("show");
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>b.classList.remove("show"),1800);
}

const save=()=>{
  S.ts=Date.now();
  const raw=JSON.stringify(S);
  try{localStorage.setItem("pl2",raw);}catch(e){}
  flashSaved("Saved ✓");
  if(ghOn()){
    clearTimeout(cloudTimer);
    cloudTimer=setTimeout(()=>{
      ghPush().then(()=>{GH_MSG="";flashSaved("Cloud Synced ☁️");}).catch(ghFail);
    },2000);
  }else if(hasGAS()){
    clearTimeout(cloudTimer);
    cloudTimer=setTimeout(()=>{
      google.script.run.withSuccessHandler(()=>flashSaved("Cloud Synced ☁️")).saveProgress(raw);
    },500);
  }
};

function mergeRemote(raw){
  if(!raw) return;
  try{
    const r=typeof raw==="string"?JSON.parse(raw):raw;
    if(!r||typeof r!=="object") return;
    const localHasData=Object.keys(S.q).length||Object.keys(S.c).length||Object.keys(S.chk).length||(S.custom&&S.custom.length)||Object.keys(S.img||{}).length;
    if(!localHasData||(r.ts&&(!S.ts||r.ts>S.ts))){
      const keepId=S.syncId;
      S=Object.assign({q:{},c:{},chk:{},custom:[],mode:"sub",sub:"neph",doc:"ipek",les:"all",tab:"guide",cm:"all"},r);
      if(keepId) S.syncId=keepId;
      S.chk=S.chk||{};S.custom=S.custom||[];S.img=S.img||{};
      if(S.les==="thy") S.les="all";
if(S.sub==="res") S.sub="immu";
if(S.sub==="inf") S.sub="endo";
      applyCustomPacks();
      try{localStorage.setItem("pl2",JSON.stringify(S));}catch(e){}
      applyTheme();
      render();
      flashSaved("Cloud Loaded ☁️");
    }
  }catch(e){}
}

function openBackup(){
  const code=btoa(unescape(encodeURIComponent(JSON.stringify(S))));
  $("#exportCode").value=code;
  $("#importCode").value="";
  $("#backupMsg").textContent="";
  updateSyncUI();
  $("#backupModal").classList.add("open");
}
function closeBackup(){$("#backupModal").classList.remove("open");}
function copySaveCode(){
  const t=$("#exportCode");t.select();
  try{document.execCommand("copy");}catch(e){}
  const b=$("#copyCodeBtn");
  b.textContent="✅ Copied!";setTimeout(()=>b.textContent="Copy Save Code",1400);
}
function downloadBackup(){
  const blob=new Blob([JSON.stringify(S,null,2)],{type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="peds-progress.json";
  a.click();
  URL.revokeObjectURL(a.href);
}
function restoreFromCode(){
  const raw=$("#importCode").value.trim();
  const msg=$("#backupMsg");
  if(!raw){msg.textContent="Please paste a Save Code first.";return;}
  try{
    const parsed=JSON.parse(decodeURIComponent(escape(atob(raw))));
    if(!parsed||typeof parsed!=="object") throw new Error("Invalid");
    S=Object.assign({q:{},c:{},chk:{},mode:"sub",sub:"neph",doc:"ipek",les:"all",tab:"guide",cm:"all"},parsed);
    S.chk=S.chk||{};
    if(S.les==="thy") S.les="all";
if(S.sub==="res") S.sub="immu";
if(S.sub==="inf") S.sub="endo";
    applyTheme();save();render();
    msg.textContent="✅ Progress restored!";
    setTimeout(closeBackup,900);
  }catch(e){
    msg.textContent="❌ Invalid Save Code. Check that you copied the full text.";
  }
}
function uploadBackup(input){
  const file=input.files&&input.files[0];
  const msg=$("#backupMsg");
  if(!file) return;
  const r=new FileReader();
  r.onload=()=>{
    try{
      const parsed=JSON.parse(r.result);
      if(!parsed||typeof parsed!=="object") throw new Error("Invalid");
      S=Object.assign({q:{},c:{},chk:{},mode:"sub",sub:"neph",doc:"ipek",les:"all",tab:"guide",cm:"all"},parsed);
      S.chk=S.chk||{};
      if(S.les==="thy") S.les="all";
if(S.sub==="res") S.sub="immu";
if(S.sub==="inf") S.sub="endo";
      applyTheme();save();render();
      msg.textContent="✅ JSON backup restored!";
      setTimeout(closeBackup,900);
    }catch(e){
      msg.textContent="❌ Could not read that JSON file.";
    }
  };
  r.readAsText(file);
  input.value="";
}

const T=[["guide","Guide"],["notes","Notes"],["atlas","Image atlas"],["mech","Mechanisms"],["look","Look-alikes"],["quiz","MCQ quiz"],["writ","Written"],["cards","Flashcards"],["weak","My weaknesses"],["rap","Rapid review"],["track","📋 Tracker"]];
const CHK_ITEMS=[["n","Notes + Listened"],["f","Flashcards"],["r","Review"]];
const DOC_ORDER=Object.keys(DOCS);
const SL=()=>(S.mode=="doc"?L.filter(l=>l.dr==S.doc):L.filter(l=>l.s==S.sub)).sort((a,b)=>{
  if(S.mode!=="doc"&&a.dr!==b.dr) return DOC_ORDER.indexOf(a.dr)-DOC_ORDER.indexOf(b.dr);
  return (a.dn||99)-(b.dn||99);
});
const LS=()=>SL().filter(l=>S.les=="all"||l.id==S.les);
const num=l=>{if(S.mode!=="doc"&&l.s===S.sub){const i=SL().indexOf(l);if(i>=0)return i+1;}return l.dn||(SL().indexOf(l)+1);};
const isDone=id=>{const x=S.chk[id];return !!(x&&x.n&&x.f&&x.r);};
function toggleChk(id,key){
  S.chk[id]=S.chk[id]||{};
  S.chk[id][key]=!S.chk[id][key];
  go();
}
/* Podcast button is ONLY rendered at the lesson name; Tracker uses Notebook */
const podLessonBtn=l=>`<a class="pod-link" href="${getNb(l)}" target="_blank" rel="noopener noreferrer">🎧 Podcast ↗</a>`;
const nbTrackerBtn=l=>`<a class="pod-link" href="${getNb(l)}" target="_blank" rel="noopener noreferrer" style="padding:2px 9px;font-size:.74rem">📓 Notebook ↗</a>`;
const chkBar=id=>`<div class="chkbar">${CHK_ITEMS.map(([k,lbl])=>{const on=!!(S.chk[id]&&S.chk[id][k]);return `<button class="chkbtn${on?" done":""}" onclick="toggleChk('${id}','${k}')"><span class="box">${on?"✓":""}</span>${lbl}</button>`;}).join("")}</div>`;
const hd=l=>`<h2 style="color:${l.c};display:flex;align-items:center;gap:8px;flex-wrap:wrap">${num(l)}. ${l.n} <small class="mu" style="font-size:.75rem;font-weight:600">(${DOCS[l.dr]||""})</small>${S.les==="all"?podLessonBtn(l):""}</h2>${S.les==="all"?chkBar(l.id):""}`;

const V={};

V.guide=()=>LS().map(l=>hd(l)+
  (l.see?`<p class="mu">See also: ${l.see.map(([i,n])=>`<button onclick="jump('${i}')">${n}</button>`).join(" ")}</p>`:"")+
  `<div class="cc"><b>Concept</b><p>${l.a}</p></div>`+
  `<div class="cd"><b>Objective:</b> ${l.o}</div>`+
  `<h3>High-yield, ⭐ = must know</h3><ul>`+
  l.one.map(s=>{
    let st=s[0]=="*";if(st)s=s.slice(1);
    let tg=l.src||"✅ in lecture";
    if(s.endsWith("^")){s=s.slice(0,-1);tg="✅ in lecture";}
    else if(s.endsWith("~")){s=s.slice(0,-1);tg="⚠️ supplemental";}
    return `<li>${st?"⭐ ":""}${s} <span class="tag">${tg}</span></li>`;
  }).join("")+
  `</ul><h3>Exam traps</h3>`+
  l.tr.map(x=>`<div class="cd bad">${x}</div>`).join("")+
  l.cf.map(x=>`<div class="cd warn">${x}</div>`).join("")+
  `<h3>Check-in</h3>`+
  l.ck.map(([q,a])=>`<details><summary>${q}</summary>${a}</details>`).join("")
).join("");

V.notes=()=>LS().map(l=>{
  const nt=NOTES[l.id]||{exact:false,t:"⚠️ No summary note for this lecture was present in the uploaded notes PDFs."};
  const badge=nt.exact
    ? `<span class="note-src exact">✅ Exact Summary Note from Uploaded Notes PDF</span>`
    : `<span class="note-src gen">📝 Generated Note (Not present in uploaded notes PDFs)</span>`;
  return hd(l)+badge+`<div class="note-box">${nt.t.replace(/</g,"&lt;")}</div>`;
}).join("");

function revealAtlas(btn,title){
  const card=btn.closest(".u");
  const lbl=card.querySelector(".unk-title");
  if(lbl) lbl.textContent=title;
  btn.hidden=true;
  const rev=card.querySelector(".rev");
  if(rev) rev.hidden=false;
}

/* ---------- IMAGE ATLAS: real photos only (Wikimedia Commons) ---------- */
const escA=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const atlasQuery=t=>String(t).replace(/\([^)]*\)/g," ").replace(/[‘’“”&:\/—–·+\-]+/g," ").replace(/\s+/g," ").trim();
const imgKey=(l,a)=>l.id+"|"+a[0];
let ATLAS_MSG="";
function imgInfo(l,a){
  const k=imgKey(l,a),mine=(S.img||{})[k],shipped=(typeof IMGMAP!=="undefined"&&IMGMAP[k])||null;
  const raw=(typeof a[2]==="string"&&/^https?:\/\//i.test(a[2]))?a[2]:"";
  const o=mine||shipped||(raw?{u:raw}:null);
  if(!o||!o.u) return {k,u:""};
  let d=o.d||"";
  const m=o.u.match(/Special:FilePath\/([^?]+)/);
  if(!d&&m) d="https://commons.wikimedia.org/wiki/File:"+m[1];
  return {k,u:o.u,d,c:o.c||"",auto:!!o.auto,mine:!!mine};
}
const noPic=(why)=>`<div class="nopic">🖼️ ${why||"No photo yet"}${S.edit?`<br><button class="lk" onclick="atlasFind(this)">🔎 Find a real photo</button>`:""}</div>`;
const fullUrl=u=>String(u).replace(/([?&]width=)\d+/,"$11600");
const srcLine=I=>I.u?`<div class="src">📷 ${I.d?`<a href="${escA(I.d)}" target="_blank" rel="noopener">source &amp; license</a>`:"source unknown"}${I.c?" · "+escA(I.c):""}${I.auto?` · <b>auto-picked — check it matches</b>${S.edit?` <button class="lk" onclick="imgConfirm(this)">✓ Correct</button>`:""}`:""}</div>`:"";
V.atlas=()=>{
  const cards=LS().map(l=>{
    if(!l.at||!l.at.length) return "";
    return hd(l)+`<div class="g">`+l.at.map((a,i)=>{
      const [n,f,,pr]=a,q=a[4]||atlasQuery(n),I=imgInfo(l,a);
      return `
      <div class="u" data-k="${escA(I.k)}" data-q="${escA(q)}">
        <div class="aw">${I.u?`<img src="${escA(I.u)}" data-full="${escA(fullUrl(I.u))}" data-src="${escA(I.d||"")}" alt="Clinical Case ${i+1} (tap to enlarge)" title="Tap to view full picture" loading="lazy" referrerpolicy="no-referrer" onclick="openLightbox(this)" onerror="atlasBroken(this)">`:noPic()}</div>
        <b class="unk-title" style="font-size:1.02rem;color:var(--ac)">Unknown #${i+1}</b>
        ${pr?`<div class="prompt-box"><b>🔍 Prompt:</b> ${pr}</div>`:""}
        <button onclick='revealAtlas(this,${JSON.stringify(n)})'>I’ve named it · reveal</button>
        <div class="rev" hidden>${f}${srcLine(I)}</div>
        ${S.edit?`<button class="lk" onclick="atlasFind(this)">🖼️ Change photo</button>`:""}
      </div>`;}).join("")+`</div>`;
  }).join("");
  const bar=`<div class="atlasbar"><button class="lk" onclick="toggleEdit()">${S.edit?"✔ Done editing photos":"✏️ Edit photos"}</button>${S.edit?`<button class="lk" onclick="atlasAutoFill()">✨ Auto-find photos for empty cards</button><button class="lk" onclick="exportImages()">⬇️ Save my photo list</button>`:""}<span id="atlasStatus" class="mu">${escA(ATLAS_MSG)}</span></div>`;
  ATLAS_MSG="";
  return `<p class="mu">Inspect the clinical image and read the prompt to identify the finding, then tap reveal to replace <b>Unknown</b> with the clinical pearl's name.</p>`+(cards?bar:"")+(cards||`<p class="mu">No image atlas cards for this lesson yet.</p>`);
};
function toggleEdit(){S.edit=!S.edit;save();render();}
/* ----- full-size picture viewer ----- */
function openLightbox(img){
  const card=img.closest(".u"),rev=card&&card.querySelector(".rev"),lb=$("#lightbox"),li=$("#lbImg");
  li.src=img.dataset.full||img.src;
  lb.classList.remove("zoom");
  const link=$("#lbSrc"),src=img.dataset.src;
  if(src&&rev&&!rev.hidden){link.href=src;link.hidden=false;}else{link.hidden=true;}  /* file name is hidden until you reveal the answer */
  lb.classList.add("open");
}
function closeLightbox(){$("#lightbox").classList.remove("open");$("#lbImg").removeAttribute("src");}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("#lightbox")&&$("#lightbox").classList.contains("open"))closeLightbox();});
function atlasBroken(img){
  const w=img.closest(".aw"); if(w) w.innerHTML=noPic("This photo link is broken");
}
/* ----- Wikimedia Commons search (runs in your browser) ----- */
async function commonsSearch(q,n){
  const term=/filetype:/i.test(q)?q:q+" filetype:bitmap";
  const url="https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit="+(n||12)+
    "&gsrsearch="+encodeURIComponent(term)+"&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=640&iiextmetadatafilter=LicenseShortName|Artist";
  const r=await fetch(url);
  if(!r.ok) throw new Error("error "+r.status);
  const j=await r.json();
  const strip=h=>String(h||"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim().slice(0,60);
  return Object.values((j.query&&j.query.pages)||{}).sort((x,y)=>x.index-y.index).map(p=>{
    const ii=p.imageinfo&&p.imageinfo[0]; if(!ii||!/^image\//.test(ii.mime||"")) return null;
    const em=ii.extmetadata||{};
    return {title:String(p.title).replace(/^File:/,""),thumb:ii.thumburl||ii.url,page:ii.descriptionurl,
            lic:strip(em.LicenseShortName&&em.LicenseShortName.value),artist:strip(em.Artist&&em.Artist.value)};
  }).filter(Boolean);
}
const imgCredit=r=>(r.artist?r.artist+" · ":"")+(r.lic||"");
let IMGCTX=null;
function atlasFind(btn){
  const card=btn.closest(".u");
  S.img=S.img||{};
  IMGCTX={k:card.dataset.k,results:[]};
  $("#imgQ").value=card.dataset.q;$("#imgUrl").value="";$("#imgMsg").textContent="";$("#imgRes").innerHTML="";
  $("#imgModal").classList.add("open");
  imgRunSearch();
}
function closeImgModal(){$("#imgModal").classList.remove("open");}
async function imgRunSearch(){
  const q=$("#imgQ").value.trim(),box=$("#imgRes"),msg=$("#imgMsg");
  if(!q||!IMGCTX) return;
  box.innerHTML="";msg.textContent="Searching Wikimedia Commons…";
  try{
    const res=await commonsSearch(q,12);IMGCTX.results=res;
    if(!res.length){msg.textContent="No photos found. Try simpler words, e.g. just the sign or disease name.";return;}
    msg.textContent="Tap the photo that matches ("+res.length+" results from Wikimedia Commons).";
    box.innerHTML=res.map((r,i)=>`<button class="ires" onclick="imgPick(${i})" title="${escA(r.title)}"><img src="${escA(r.thumb)}" referrerpolicy="no-referrer" loading="lazy" alt=""><small>${escA(r.lic)}</small></button>`).join("");
  }catch(e){msg.textContent="Couldn't reach Wikimedia ("+e.message+"). Check your connection, or paste an image link below.";}
}
function imgPick(i){
  const r=IMGCTX.results[i]; if(!r) return;
  S.img[IMGCTX.k]={u:r.thumb,d:r.page,c:imgCredit(r)};
  save();closeImgModal();render();
}
function imgUseUrl(){
  const u=$("#imgUrl").value.trim();
  if(!/^https?:\/\/\S+$/i.test(u)){$("#imgMsg").textContent="Please paste a full link that starts with https://";return;}
  S.img[IMGCTX.k]={u};save();closeImgModal();render();
}
function atlasReset(){
  if(IMGCTX&&S.img[IMGCTX.k]){delete S.img[IMGCTX.k];save();}
  closeImgModal();render();
}
function imgConfirm(btn){
  const k=btn.closest(".u").dataset.k;
  S.img=S.img||{};
  if(S.img[k]){delete S.img[k].auto;save();}
  const s=btn.closest(".src");if(s) s.innerHTML=s.innerHTML.replace(/ · <b>auto-picked[\s\S]*$/,"");
}
async function atlasAutoFill(){
  const cards=[...document.querySelectorAll("#m .u")].filter(c=>c.querySelector(".nopic"));
  S.img=S.img||{};
  const st=$("#atlasStatus");
  if(!cards.length){st.textContent="Every card in this view already has a photo.";return;}
  let ok=0,fail="";
  for(let i=0;i<cards.length;i++){
    st.textContent="Searching "+(i+1)+" of "+cards.length+"…";
    try{
      const r=(await commonsSearch(cards[i].dataset.q,5))[0];
      if(r){S.img[cards[i].dataset.k]={u:r.thumb,d:r.page,c:imgCredit(r),auto:1};ok++;}
    }catch(e){fail=" Stopped: couldn't reach Wikimedia ("+e.message+").";break;}
    await new Promise(r=>setTimeout(r,250));
  }
  save();
  ATLAS_MSG="Added "+ok+" of "+cards.length+" photos. Open each card's reveal to check it matches, then tap ✓ Correct."+fail;
  render();
}
function exportImages(){
  const all=Object.assign({},typeof IMGMAP!=="undefined"?IMGMAP:{},S.img||{});
  const blob=new Blob([JSON.stringify({images:all},null,1)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="images.json";
  document.body.appendChild(a);a.click();a.remove();
  const st=$("#atlasStatus");if(st) st.textContent="Saved images.json — upload it to the data folder on GitHub to keep these photos for good.";
}

V.mech=()=>LS().map(l=>hd(l)+(l.mc||[]).map(([t,s,b,n])=>`<h3>${t}</h3><div class="ch">${s.map((x,i)=>`<div class="st${i==b?" br":""}">${x}</div>`).join('<div class="ar">↓</div>')}</div><p class="mu">🔴 Break point: ${n}</p>`).join("")).join("");

V.look=()=>{
  const out=LS().map(l=>l.lk&&l.lk.length?hd(l)+l.lk.map(([t,h,r])=>`<h3>${t}</h3><div class="sc"><table><tr>${h.map(x=>`<th>${x}</th>`).join("")}</tr>${r.map(w=>`<tr>${w.map(x=>`<td>${x}</td>`).join("")}</tr>`).join("")}</table></div>`).join(""):"").join("");
  return out||`<p class="mu">No look-alike comparison tables for this lesson yet.</p>`;
};

const QP=()=>{
  const p=Q.filter(q=>LS().some(l=>l.id==q.l));
  return S.mo?p.filter(q=>S.q[q.id]&&S.q[q.id].m):p;
};

V.quiz=()=>{
  const p=QP();
  const ctl=`<label style="display:inline-flex;align-items:center;gap:6px;margin-bottom:8px;font-weight:600"><input type="checkbox" ${S.mo?"checked":""} onchange="S.mo=this.checked;S.qi=0;S.a=null;go()"> Retest missed only</label>`;
  if(!p.length) return ctl+`<div class="cd">No questions match this filter.</div>`;
  const i=(S.qi||0)%p.length,q=p[i],a=S.a&&S.a.id==q.id?S.a.v:null;
  return ctl+`<p class="mu">Question ${i+1} of ${p.length}</p><div class="cd${q.src==="bank"?" bank-q":q.src==="hybrid"?" hyb-q":""}">${q.src==="bank"?`<div class="src-badge bank">🏦 Past Paper</div>`:q.src==="hybrid"?`<div class="src-badge hyb">🧩 Bank + Lecture</div>`:""}<b>${q.v}</b></div>`+
    q.o.map((o,j)=>`<button class="op ${a!=null?(j==q.a?"ok":j==a?"no":""):""}" ${a!=null?"disabled":""} onclick="ans('${q.id}',${j})">${"ABCDE"[j]}. ${o}${a!=null?`<br><small>${q.r[j]}</small>`:""}</button>`).join("")+
    (a!=null?`<div class="cd"><b>${a==q.a?"✅ Correct":"❌ Not quite"}</b><br>Gap: ${q.g}<br>One-liner: ${q.one}</div><button class="on" onclick="S.qi=(S.qi||0)+1;S.a=null;go()">Next question →</button>`:"");
};

function ans(id,j){
  const q=Q.find(x=>x.id==id),r=S.q[id]||{c:0,w:0};
  j==q.a?r.c++:r.w++;
  r.m=j!=q.a;
  S.q[id]=r;
  S.a={id,v:j};
  go();
}

V.writ=()=>{
  let c=0,w=0;
  Q.forEach(q=>{const r=S.q[q.id];if(r){c+=r.c;w+=r.w;}});
  if(c+w<5||c/(c+w)<.7){
    return `<div class="cd warn">🔒 Unlocks after 5+ MCQ answers at 70%+ accuracy (currently ${c} right of ${c+w}).</div>`;
  }
  const p=W.filter(x=>LS().some(l=>l.id==x.l));
  return p.length
    ? p.map(x=>`<div class="cd"><b>${x.q}</b></div><details><summary>Show model answer</summary>${x.a}</details>`).join("")
    : `<div class="cd warn">No written cases for this specific lesson yet — switch to "All" or try Puberty, Gastroenteritis, CAP, Resuscitation, Recurrent LRTI, URTI, Nephrotic, Nephritic, Hypertension, Vasculitis, Lymphomas, CNS Infections, Cyanotic CHD, Malabsorption, or Diabetes.</div>`;
};

V.weak=()=>{
  const m=Q.filter(x=>S.q[x.id]&&S.q[x.id].m);
  if(!Object.keys(S.q).length) return `<p class="mu">Nothing logged yet. Answer some MCQs and any missed topics will show up here.</p>`;
  const st=SL().map(l=>{
    let c=0,w=0;
    Q.filter(q=>q.l==l.id).forEach(q=>{const r=S.q[q.id];if(r){c+=r.c;w+=r.w;}});
    return c+w?`<li>${num(l)}. ${l.n}: <b>${c}/${c+w}</b> correct (${Math.round(c/(c+w)*100)}%)</li>`:"";
  }).join("");
  const resetUI=askReset
    ? `<div class="reset-box"><b>Reset all saved progress?</b> <button class="on" onclick="doReset()">Yes, reset</button> <button onclick="askReset=false;render()">Cancel</button></div>`
    : `<button onclick="askReset=true;render()">Reset progress</button>`;
  return (m.length
    ? m.map(x=>{const l=L.find(z=>z.id==x.l);return `<div class="cd bad"><b style="color:${l.c}">${l.n}</b><br>${x.v.slice(0,130)}…<br><b>Gap:</b> ${x.g}</div>`;}).join("")+`<button class="on" onclick="S.tab='quiz';S.mo=1;S.qi=0;S.a=null;go()">Retest missed MCQs</button>`
    : `<p>✅ No open misses right now.</p>`)+
    `<h3>Accuracy in current group</h3><ul>${st||"<li>No MCQs answered in this group yet.</li>"}</ul>`+resetUI;
};

function doReset(){
  askReset=false;
  S={q:{},c:{},chk:{},mode:S.mode,sub:S.sub,doc:S.doc,les:"all",tab:"weak",theme:S.theme,cm:S.cm};
  go();
}

/* BUILD STANDARD Q&A + CLOZE DELETION FLASHCARDS */
function buildCards(){
  const ls=LS();
  const std=ls.flatMap(l=>l.cd.map((c,i)=>({
    k:l.id+i,
    type:"qa",
    l,
    front:`<div>${c[0]}</div>`,
    back:`<div style="font-size:.95rem;color:var(--mu)">${c[0]}</div><div style="margin-top:6px">${c[1]}</div>`
  })));
  const cloze=ls.flatMap(l=>{
    const items=[];
    /* 1. Key-number tiles (kn) turned into fill-in-the-blank cloze sentences */
    (l.kn||[]).forEach((k,idx)=>{
      const promptTxt=`${l.sn}: ${k[1]}${k[2]?" ("+k[2]+")":""}`;
      items.push({
        k:l.id+"_cz_kn_"+idx,
        type:"cloze",
        l,
        front:`<div>${promptTxt} → <span class="cloze-blank">[ ... ]</span></div>`,
        back:`<div>${promptTxt} → <span class="cloze-ans">${k[0]}</span></div>`
      });
    });
    /* 2. Q&A cards formatted as Cloze deletion statements */
    l.cd.forEach((c,idx)=>{
      const qStem=c[0].replace(/\?$/,"");
      items.push({
        k:l.id+"_cz_cd_"+idx,
        type:"cloze",
        l,
        front:`<div>${qStem}: <span class="cloze-blank">[ ... ]</span></div>`,
        back:`<div>${qStem}: <span class="cloze-ans">${c[1]}</span></div>`
      });
    });
    return items;
  });
  if(S.cm==="qa") return std;
  if(S.cm==="cloze") return cloze;
  /* Interleave Standard Q&A and Cloze cards */
  const mixed=[];
  const maxLen=Math.max(std.length,cloze.length);
  for(let i=0;i<maxLen;i++){
    if(i<std.length) mixed.push(std[i]);
    if(i<cloze.length) mixed.push(cloze[i]);
  }
  return mixed;
}

V.cards=()=>{
  const d=buildCards();
  const modeBar=`<div class="row" style="margin-bottom:6px">
    <button class="mode-btn ${S.cm=="all"?"on":""}" onclick="S.cm='all';S.ci=0;S.fl=0;go()">All Cards (Q&A + Cloze)</button>
    <button class="mode-btn ${S.cm=="qa"?"on":""}" onclick="S.cm='qa';S.ci=0;S.fl=0;go()">Standard Q&A</button>
    <button class="mode-btn ${S.cm=="cloze"?"on":""}" onclick="S.cm='cloze';S.ci=0;S.fl=0;go()">Cloze Deletion [...]</button>
  </div>`;
  if(!d.length) return modeBar+`<p class="mu">No flashcards here yet.</p>`;
  const c=d[(S.ci||0)%d.length],kn=d.filter(x=>S.c[x.k]).length;
  return modeBar+
    `<p class="mu">Card ${((S.ci||0)%d.length)+1} of ${d.length} · Known ${kn} of ${d.length}. Tap card to ${S.fl?"hide":"reveal"}.</p>`+
    `<div class="fc" tabindex="0" style="border-color:${c.l.c}" onclick="S.fl=!S.fl;go()">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center">
        <small class="mu">${num(c.l)}. ${c.l.sn}</small>
        <span class="fc-type">${c.type==="cloze"?"Cloze [...]":"Standard Q&A"}</span>
      </div>
      ${S.fl?c.back:c.front}
    </div>`+
    `<button class="on" onclick="S.c['${c.k}']=1;S.ci=(S.ci||0)+1;S.fl=0;go()">Know it ✓</button> `+
    `<button onclick="delete S.c['${c.k}'];S.ci=(S.ci||0)+1;S.fl=0;go()">Again ↺</button>`;
};

V.rap=()=>LS().map(l=>hd(l)+
  `<div class="cd"><b>Slide emphasis:</b> ${l.rp[0]}</div>`+
  `<div class="cd"><b>Buzzwords:</b> ${l.rp[1]}</div>`+
  `<div class="cd"><b>Mnemonic:</b> ${l.rp[2]}</div>`
).join("");

V.track=()=>{
  const tot=L.length;
  const doneAll=L.filter(l=>isDone(l.id)).length;
  const doneN=L.filter(l=>S.chk[l.id]&&S.chk[l.id].n).length;
  const doneF=L.filter(l=>S.chk[l.id]&&S.chk[l.id].f).length;
  const doneR=L.filter(l=>S.chk[l.id]&&S.chk[l.id].r).length;
  const pct=tot?Math.round((doneAll/tot)*100):0;
  let partialUnits=0,partialLessons=0;
  L.forEach(l=>{
    if(isDone(l.id)) return;
    const x=S.chk[l.id]||{};
    const ticks=(x.n?1:0)+(x.f?1:0)+(x.r?1:0);
    if(ticks>0){partialLessons++;partialUnits+=(ticks/3);}
  });
  const partPct=tot?(partialUnits/tot)*100:0;
  const partDisp=Math.round(partPct);
  const docCards=Object.keys(DOCS).map(dk=>{
    const dls=L.filter(l=>l.dr==dk).sort((a,b)=>(a.dn||99)-(b.dn||99));
    if(!dls.length) return "";
    const dDone=dls.filter(l=>isDone(l.id)).length;
    return `<div class="trk-doc">
      <div class="trk-doc-hd">
        <h3>${DOCS[dk]}</h3>
        <span class="pill-stat">${dDone}/${dls.length} completed</span>
      </div>
      ${dls.map(l=>`<div class="trk-row">
        <div class="trk-info">
          <button class="trk-link" onclick="jumpDoc('${l.id}')">${l.dn||""}. ${l.n}</button>
          <span class="trk-sub">${SUBJ[l.s]||l.s}</span>
          ${nbTrackerBtn(l)}
        </div>
        ${chkBar(l.id)}
      </div>`).join("")}
    </div>`;
  }).join("");
  return `<div class="trk-prog">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <b>Overall Study Progress: ${doneAll} / ${tot} lectures fully done (${pct}%)</b>
      <button class="mode-btn on" onclick="S.tab='guide';go()">← Back to Study Guide</button>
    </div>
    <div class="mu" style="font-size:.86rem;margin-top:4px">Complete: ${doneAll}/${tot} (${pct}%) · Partial: ${partialLessons}/${tot} (~${partDisp}%) · Notes+Listened: ${doneN}/${tot} · Flashcards: ${doneF}/${tot} · Review: ${doneR}/${tot}</div>
    <div class="mu" style="font-size:.84rem;margin-top:2px">Green = Complete (${doneAll}/${tot}, ${pct}%) · Orange = Partial (${partialLessons}/${tot}, ~${partDisp}%)</div>
    <div class="trk-bar"><div class="trk-fill" style="width:${pct}%"></div><div class="trk-fill-part" style="width:${partPct}%"></div></div>
    <small class="mu">All ticks save automatically in this browser and are included in your 💾 Save / Restore code. Click any lecture title to open it.</small>
  </div>${docCards}`;
};

function jumpDoc(id){
  const l=L.find(x=>x.id==id);
  if(!l) return;
  S.mode="doc";S.doc=l.dr;S.les=id;S.tab="guide";S.qi=0;S.ci=0;S.a=null;
  go();
  window.scrollTo(0,0);
}

function jump(id){
  const l=L.find(x=>x.id==id);
  if(!l) return;
  S.mode="sub";S.sub=l.s;S.les=id;S.tab="guide";S.qi=0;S.ci=0;S.a=null;
  go();
  window.scrollTo(0,0);
}

function go(){save();render();}

function render(){
  let totC=0,totW=0;
  Q.forEach(q=>{const r=S.q[q.id];if(r){totC+=r.c;totW+=r.w;}});
  const totKnown=Object.keys(S.c).length;
  const totDone=L.filter(l=>isDone(l.id)).length;
  $("#stat").textContent=`Done: ${totDone}/${L.length} · MCQs: ${totC}/${totC+totW} · Cards: ${totKnown}`;

  const toggle=`<button class="mode-btn ${S.mode=="sub"?"on":""}" onclick="S.mode='sub';S.les='all';S.qi=0;S.ci=0;S.a=null;go()">By Subject</button><button class="mode-btn ${S.mode=="doc"?"on":""}" onclick="S.mode='doc';S.les='all';S.qi=0;S.ci=0;S.a=null;go()">By Doctor</button>`;
  const list=S.mode=="doc"
    ? Object.keys(DOCS).map(k=>`<button class="sub ${S.doc==k?"on":""}" onclick="S.doc='${k}';S.les='all';S.qi=0;S.ci=0;S.a=null;go()">${DOCS[k]}</button>`).join("")
    : Object.keys(SUBJ).map(k=>`<button class="sub ${S.sub==k?"on":""}" onclick="S.sub='${k}';S.les='all';S.qi=0;S.ci=0;S.a=null;go()">${SUBJ[k].toUpperCase()}</button>`).join("");
  $("#s").innerHTML=toggle+list;

  const sl=SL();
  $("#l").innerHTML=`<button class="${S.les=="all"?"on":""}" onclick="S.les='all';S.qi=0;S.ci=0;S.a=null;go()">All lessons (${sl.length})</button>`+
    sl.map(l=>`<button class="${S.les==l.id?"on":""}" onclick="S.les='${l.id}';S.qi=0;S.ci=0;S.a=null;go()">${num(l)}. ${l.sn}${isDone(l.id)?'<span class="l-done">✓</span>':""}</button>`).join("");

  const one=S.les!="all"?L.find(l=>l.id==S.les):null;
  const grp=S.mode=="doc"?DOCS[S.doc]:SUBJ[S.sub];
  $("#h").innerHTML=one
    ? `<div class="hero" style="background:linear-gradient(135deg,${one.c},color-mix(in srgb,${one.c} 55%,#1d0612))"><small>${SUBJ[one.s]} · ${DOCS[one.dr]} · Lesson ${num(one)}</small><h1 style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${one.n} ${podLessonBtn(one)}</h1><p>${one.o}</p><div style="margin-top:8px">${chkBar(one.id)}</div><div class="kn">${one.kn.map(k=>`<div><b>${k[0]}</b><i>${k[1]}</i><small>${k[2]}</small></div>`).join("")}</div></div>`
    : `<div class="hero" style="background:linear-gradient(135deg,#b0124a,#4a0f2c)"><small>${S.mode=="doc"?"Doctor":"Subject"}</small><h1>${grp}</h1><p>${sl.map(l=>num(l)+". "+l.sn).join(" · ")}. Pick a lesson above, or study the whole group.</p></div>`;

  $("#t").innerHTML=T.map(([k,n])=>`<button class="${S.tab==k?"on":""}" onclick="S.tab='${k}';go()">${n}</button>`).join("");
  const tb=$("#trkBtn");if(tb)tb.classList.toggle("on",S.tab==="track");
  $("#m").innerHTML=V[S.tab]();
}

render();
if(ghOn()){
  ghPull().catch(()=>{});
}else if(hasGAS()){
  google.script.run.withSuccessHandler(mergeRemote).loadProgress();
}
