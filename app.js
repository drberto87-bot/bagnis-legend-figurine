{
const TOT=581;
const CONTEE=[{n:"Contea dell'Alce",s:"Alce",c:"#244767",img:"alce.jpg"},{n:"Contea del Granchio",s:"Granchio",c:"#9b2328",img:"granchio.jpg"},{n:"Contea della Trota",s:"Trota",c:"#a8771a",img:"trota.jpg"},{n:"Contea della Vipera",s:"Vipera",c:"#34522f",img:"vipera.jpg"}];
const SEZ=[{n:"Contea dell'Alce",a:1,z:150,k:0},{n:"Contea del Granchio",a:151,z:283,k:1},{n:"Contea della Trota",a:284,z:431,k:2},{n:"Contea della Vipera",a:432,z:565,k:3},{n:"Sponsor",a:566,z:581,k:-1}];
let PUNTI=["Stand Bagni's Games in piazza (sabato 10-12)","Biblioteca comunale (orari di apertura)","Edicola del centro","Festa finale dei Giochi"];
const KEY="bg-scambio-v3",OLDKEY="bg-scambio-v2";
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function rng(seed){return()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646}}

// MODE: "demo" (dati nel browser, collezionisti finti) oppure "server" (profili condivisi)
let MODE="demo", logged=false, CFG={}, ME={}, SOCIAL=false;// SOCIAL: profili social degli utenti e accesso con Facebook, per ora nascosti
let S={nick:"",contea:0,have:{},dup:{},props:[],soc:{t:"",h:"",pub:false}};
let MATCHES=[], PROPS=[];

// ------------------------------------------------ server
async function api(path,opt={}){
 const r=await fetch("api/"+path,{credentials:"same-origin",headers:{"Content-Type":"application/json"},...opt,body:opt.body?JSON.stringify(opt.body):undefined});
 let d=null;try{d=await r.json()}catch(e){}
 if(!r.ok){const e=new Error((d&&d.error)||"Errore "+r.status);e.status=r.status;throw e}
 return d;
}
const fail=e=>{if(e.status===401){logged=false;showAuth()}else toast(e.message||"Connessione non riuscita")};
async function loadAll(){
 const [me,al]=await Promise.all([api("me"),api("album")]);ME=me;
 S.nick=me.nick;S.contea=me.contea;S.soc=me.soc;S.have={};S.dup={};
 al.have.forEach(n=>S.have[n]=1);Object.entries(al.dup).forEach(([n,c])=>S.dup[n]=c);
 await Promise.all([refreshMatches(),refreshProps()]);
}
async function refreshMatches(){if(MODE!=="server")return;try{MATCHES=await api("matches")}catch(e){fail(e)}renderBadges();if(cur==="scambi")renderMatches()}
async function refreshProps(){if(MODE!=="server")return;try{PROPS=await api("proposals")}catch(e){fail(e)}renderBadges();if(cur==="proposte")renderProps()}
let syncT=null;const pending=new Set();
function queueSync(nums){if(MODE!=="server")return;nums.forEach(n=>pending.add(n));clearTimeout(syncT);syncT=setTimeout(flush,400)}
async function flush(){if(!pending.size)return;const items=[...pending].map(n=>[n,owned(n)?1:0,S.dup[n]||0]);pending.clear();
 try{await api("album",{method:"POST",body:{items}});refreshMatches()}catch(e){fail(e)}}
let profT=null;
function saveProfile(){if(MODE!=="server")return;clearTimeout(profT);profT=setTimeout(()=>api("me",{method:"PUT",body:{contea:S.contea,soc_t:S.soc.t,soc_h:S.soc.h,soc_pub:S.soc.pub}}).then(refreshMatches).catch(fail),600)}
const saveSocial=()=>MODE!=="server"?Promise.resolve({soc:S.soc}):api("me",{method:"PUT",body:{contea:S.contea,soc_t:S.soc.t,soc_h:S.soc.h,soc_pub:S.soc.pub}});

// ------------------------------------------------ demo
const NOMI=["Falco Veloce","Volpe Rossa","Lupo del Serchio","Gatto Nero","Aquila Reale","Riccio Furbo","Tasso Saggio","Cervo Agile","Gufo Notturno","Orso Bruno","Lince Grigia","Scoiattolo","Cinghiale","Airone Bianco"];
const OTHERS=NOMI.map((n,k)=>{const r=rng(100+k*31);const have={},dup={};const p=.35+r()*.45;
 for(let i=1;i<=TOT;i++){const x=r();if(x<p){have[i]=1;if(r()<.3)dup[i]=1+Math.floor(r()*2)}}
 const soc=k%3===0?{t:k%2?"fb":"ig",h:n.toLowerCase().replace(/ /g,"_")+"_bg"}:null;
 return{id:"u"+k,nick:n,contea:k%4,have,dup,soc}});
function demoLoad(){
 try{const raw=localStorage.getItem(KEY);if(raw)S=Object.assign(S,JSON.parse(raw));
  else{const o=JSON.parse(localStorage.getItem(OLDKEY)||"null");// vecchio prototipo: album riempito a caso, si tiene solo il profilo
   if(o){S.nick=o.nick||"";S.contea=o.contea||0;if(o.soc)S.soc=o.soc;localStorage.removeItem(OLDKEY)}}}catch(e){}
 delete S.mode;delete S.seeded;
}
const save=()=>{if(MODE!=="demo")return;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const reservedDemo=()=>{const m={};S.props.filter(p=>p.st==="in attesa"||p.st==="accettata").forEach(p=>p.give.forEach(n=>m[n]=(m[n]||0)+1));return m};
function demoMatches(){
 const miss=new Set(myMiss()),res=reservedDemo();
 const mine=myDups().filter(i=>S.dup[i]-(res[i]||0)>0);
 return OTHERS.map(o=>{const give=mine.filter(i=>!o.have[i]&&!o.dup[i]);const get=Object.keys(o.dup).map(Number).filter(i=>miss.has(i)).sort((a,b)=>a-b);
  return{id:o.id,nick:o.nick,contea:o.contea,soc:o.soc,give,get,n:Math.min(give.length,get.length)}})
  .filter(m=>m.give.length||m.get.length).sort((a,b)=>b.n-a.n||(b.give.length+b.get.length)-(a.give.length+a.get.length));
}
const demoProps=()=>S.props.map(p=>{const o=OTHERS.find(x=>x.id===p.to);return{id:p.id,dir:"out",other:{nick:o.nick,contea:o.contea,soc:o.soc},give:p.give,get:p.get,punto:p.pt,status:p.st}});
const getMatches=()=>MODE==="server"?MATCHES:demoMatches();
const getProps=()=>MODE==="server"?PROPS:demoProps();

// ------------------------------------------------ comuni
const ICO={ig:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',fb:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 8h3V4h-3c-2.8 0-4 1.8-4 4.5V11H7v4h3v6h4v-6h3l1-4h-4V8.6c0-.4.3-.6.6-.6z"/></svg>'};
const socUrl=s=>{const h=String(s.h);if(s.t==="ig")return"https://www.instagram.com/"+encodeURIComponent(h)+"/";
 if(h.startsWith("id:"))return"https://www.facebook.com/profile.php?id="+encodeURIComponent(h.slice(3));
 if(h.startsWith("share:"))return"https://www.facebook.com/share/"+encodeURIComponent(h.slice(6))+"/";
 return"https://www.facebook.com/"+encodeURIComponent(h)};
const socName=s=>s.t==="ig"?"@"+s.h:/^(id|share):/.test(s.h)?"Facebook":s.h;
const socChip=s=>SOCIAL&&s&&ICO[s.t]&&s.h?`<a class="soc ${s.t}" href="${socUrl(s)}" target="_blank" rel="noopener" title="Apri su ${s.t==="ig"?"Instagram":"Facebook"}">${ICO[s.t]}${esc(socName(s))}</a>`:"";
// accetta il nome utente oppure il link copiato dall'app (uguale al server)
function normSoc(t,raw){let s=String(raw||"").trim();
 const m=s.match(/^(?:https?:\/\/)?(?:[a-z]+\.)?(instagram\.com|instagr\.am|facebook\.com|fb\.com|fb\.me)\/(.*)$/i);
 if(m){t=/^instagr/i.test(m[1])?"ig":"fb";const [path,query=""]=m[2].split("?");const parts=path.split("/").filter(Boolean);
  if(t==="fb"&&parts[0]==="profile.php")return{t,h:"id:"+(new URLSearchParams(query).get("id")||"")};
  if(t==="fb"&&parts[0]==="share"&&parts.length>1)return{t,h:"share:"+parts[parts.length-1]};
  if(parts[0]==="people"&&parts.length>2)return{t,h:"id:"+parts[2]};
  s=parts[0]||""}
 return{t,h:s.replace(/^@/,"")}}
const socValid=(t,h)=>/^[A-Za-z0-9._]{1,40}$/.test(h)||(t==="fb"&&/^(id:\d{3,25}|share:[A-Za-z0-9]{3,40})$/.test(h));
const owned=i=>!!(S.have[i]||S.dup[i]);
const myMiss=()=>{const a=[];for(let i=1;i<=TOT;i++)if(!owned(i))a.push(i);return a};
const myDups=()=>Object.keys(S.dup).map(Number).filter(i=>S.dup[i]>0).sort((a,b)=>a-b);
const compact=a=>{const o=[];for(let i=0;i<a.length;i++){let j=i;while(j+1<a.length&&a[j+1]===a[j]+1)j++;o.push(j>i+1?a[i]+"-"+a[j]:j===i+1?a[i]+", "+a[j]:a[i]);i=j}return o.join(", ")};
function parseNums(t){const out=new Set();t.split(/[\s,;]+/).forEach(p=>{const m=p.match(/^(\d+)(?:-(\d+))?$/);if(!m)return;let a=+m[1],b=m[2]?+m[2]:a;if(a>b)[a,b]=[b,a];for(let i=Math.max(1,a);i<=b&&i<=TOT;i++)out.add(i)});return[...out]}

let undo=null;
const snap=nums=>nums.map(i=>[i,S.have[i],S.dup[i]]);
const restore=sn=>sn.forEach(([i,h,d])=>{if(h)S.have[i]=h;else delete S.have[i];if(d)S.dup[i]=d;else delete S.dup[i]});
function apply(i,m){
 if(m==="add"){if(owned(i))S.dup[i]=(S.dup[i]||0)+1;else S.have[i]=1}// "ne ho trovata una"
 else if(m==="have"){S.have[i]=1;delete S.dup[i]}
 else if(m==="dup"){S.have[i]=1;S.dup[i]=(S.dup[i]||0)+1}
 else if(m==="undup"){if(S.dup[i]>1)S.dup[i]--;else delete S.dup[i]}
 else if(m==="miss"){delete S.have[i];delete S.dup[i]}
}
const stTxt=i=>S.dup[i]?`ce l'ho + ${S.dup[i]} doppion${S.dup[i]>1?"i":"e"}`:owned(i)?"ce l'ho":"mi manca";
// u={sn,fix}: sn per Annulla, fix = numero da correggere
function toast(t,u){$("#tmsg").textContent=t;undo=u||null;$("#tundo").hidden=!u;$("#tfix").hidden=!(u&&u.fix);const e=$("#toast");e.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("on"),u?6000:2600)}
$("#tundo").onclick=()=>{if(!undo)return;const nums=undo.sn.map(x=>x[0]);restore(undo.sn);save();queueSync(nums);nums.forEach(renderCell);renderStats();undo=null;$("#toast").classList.remove("on")};
$("#tfix").onclick=()=>{if(undo&&undo.fix)openFix(undo.fix)};

// ------------------------------------------------ album
let filt="all";
const cellCls=i=>S.dup[i]?"dup":owned(i)?"have":"";
const cellLbl=i=>`Figurina ${i}, ${stTxt(i)}`;
const visible=i=>filt==="all"||(filt==="miss"&&!owned(i))||(filt==="dup"&&S.dup[i]>0);
function renderAlbum(){
 $("#blocks").innerHTML=SEZ.map(sz=>{
  const c=sz.k<0?"#7a5a2a":CONTEE[sz.k].c,img=sz.k<0?"":`<img src="${CONTEE[sz.k].img}" alt="">`;
  let cells="";for(let i=sz.a;i<=sz.z;i++){const d=S.dup[i]||0;cells+=`<button class="cell ${cellCls(i)}" data-i="${i}" aria-label="${cellLbl(i)}"${visible(i)?"":" hidden"}>${i}${d?`<sup>${d}</sup>`:""}</button>`}
  return `<div class="block" id="b${sz.a}" style="--c:${c}"><div class="bh">${img}<h3>${sz.n}</h3><span>${sz.a}–${sz.z} · <span id="sz${sz.a}"></span>/${sz.z-sz.a+1}</span></div><div class="grid">${cells}</div></div>`}).join("");
 renderStats();
}
function renderCell(i){const el=document.querySelector(`.cell[data-i="${i}"]`);if(!el)return;const d=S.dup[i]||0;
 el.className="cell "+cellCls(i);el.innerHTML=i+(d?`<sup>${d}</sup>`:"");el.setAttribute("aria-label",cellLbl(i));el.hidden=!visible(i)}
function secCount(sz){let g=0;for(let i=sz.a;i<=sz.z;i++)if(owned(i))g++;return g}
function renderBadges(){
 $("#nMatch").textContent=getMatches().filter(m=>m.n>0).length;
 $("#nProp").textContent=getProps().filter(p=>p.status==="accettata"||(p.status==="in attesa"&&(p.dir==="in"||MODE==="demo"))).length;
}
function renderStats(){
 SEZ.forEach(sz=>{const e=document.getElementById("sz"+sz.a);if(e)e.textContent=secCount(sz)});
 $("#contee").innerHTML=SEZ.filter(s=>s.k>=0).map(sz=>{const C=CONTEE[sz.k],g=secCount(sz),n=sz.z-sz.a+1,p=Math.round(g/n*100);
  return `<button class="ct" data-j="${sz.a}" style="--c:${C.c}"><img src="${C.img}" alt=""><span><b>${C.s}</b><span class="pc">${p}%</span> <span class="muted">${g}/${n}</span><div class="bar"><i style="width:${p}%"></i></div></span></button>`}).join("");
 const own=TOT-myMiss().length,dups=myDups().reduce((s,i)=>s+S.dup[i],0);
 $("#mstat").innerHTML=`${own} su ${TOT} (${Math.round(own/TOT*100)}%)<br><span class="muted">${dups} doppion${dups===1?"e":"i"} · ${TOT-own} mancanti</span>`;
 $("#tot").innerHTML=`<div><b>${Math.round(own/TOT*100)}%</b><span>album completo · ${own} su ${TOT}</span></div><div><b>${TOT-own}</b><span>figurine che ti mancano</span></div><div><b>${dups}</b><span>doppioni da scambiare</span></div>`;
 renderBadges();
 const s=S.soc||{};$("#profSum").textContent=(S.nick||"senza soprannome")+" · "+CONTEE[S.contea].n+(SOCIAL&&s.t&&s.pub&&s.h?" · "+socName(s):"");
 const m=compact(myMiss()),d=compact(myDups());
 $("#waMiss").href="https://wa.me/?text="+encodeURIComponent("Bagni's Legend – mi mancano: "+(m||"nessuna!"));
 $("#waDup").href="https://wa.me/?text="+encodeURIComponent("Bagni's Legend – doppioni: "+(d||"nessuno"));
}

// ------------------------------------------------ scambi
const av=o=>`<img class="av" style="--c:${CONTEE[o.contea].c}" src="${CONTEE[o.contea].img}" alt="">`;
const tag=c=>`<span class="tag" style="background:${CONTEE[c].c}">${CONTEE[c].s}</span>`;
const nums=(a,cls,max=24)=>`<div class="nums ${cls}">${a.slice(0,max).map(n=>`<span>${+n}</span>`).join("")}${a.length>max?`<span>+${a.length-max}</span>`:""}</div>`;
function renderMatches(){
 const f=$("#fCont").value;
 const list=getMatches().filter(m=>f===""||m.contea==+f);
 $("#matches").innerHTML=list.length?list.map(m=>`<div class="card match">${av(m)}
  <div><div class="row"><b>${esc(m.nick)}</b>${tag(m.contea)}${socChip(m.soc)}<span class="muted">${m.n} scambi alla pari possibili</span></div>
  <div class="muted" style="margin-top:6px">Tu dai (${m.give.length}):</div>${m.give.length?nums(m.give,"give"):`<div class="muted">nessuno dei tuoi doppioni gli manca</div>`}
  <div class="muted" style="margin-top:6px">Tu ricevi (${m.get.length}):</div>${m.get.length?nums(m.get,"get"):`<div class="muted">non ha doppioni che ti mancano</div>`}</div>
  <div class="act"><button class="btn pri" data-p="${esc(m.id)}" ${m.n?"":"disabled"}>Proponi scambio</button></div></div>`).join("")
  :`<div class="card">${MODE==="server"?"Per ora nessuno scambio possibile. Segna i tuoi doppioni e torna quando si saranno iscritti altri collezionisti.":"Nessuno scambio possibile per ora. Aggiungi i tuoi doppioni nell'album."}</div>`;
}
function openProp(id){
 const m=getMatches().find(x=>String(x.id)===id);if(!m)return;const k=m.n;
 const chk=(a,name)=>`<div class="chk">${a.map((n,j)=>`<label><input type="checkbox" name="${name}" value="${+n}" ${j<k?"checked":""}>${+n}</label>`).join("")}</div>`;
 $("#pform").innerHTML=`<div class="row">${av(m)}<h2 style="font-size:24px">Proposta a ${esc(m.nick)}</h2></div><p class="muted">Abbiamo già scelto ${k} contro ${k}. Puoi cambiare la selezione.</p>
 <b>Tu dai</b>${chk(m.give,"g")}<div style="height:10px"></div><b>Tu ricevi</b>${chk(m.get,"r")}
 <div style="height:12px"></div><label class="f">Dove vi incontrate<select name="pt">${PUNTI.map(p=>`<option>${esc(p)}</option>`).join("")}</select></label>
 <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" type="button" id="pcancel">Annulla</button><button class="btn pri">Invia proposta</button></div>`;
 $("#pcancel").onclick=()=>$("#dlg").close();
 $("#pform").onsubmit=async e=>{e.preventDefault();const fd=new FormData($("#pform"));
  const give=fd.getAll("g").map(Number),get=fd.getAll("r").map(Number),pt=fd.get("pt");
  if(!give.length||!get.length){toast("Scegli almeno una figurina da dare e una da ricevere");return}
  if(MODE==="server"){
   try{await api("proposals",{method:"POST",body:{to:m.id,give,get,punto:pt}})}catch(err){fail(err);return}
   $("#dlg").close();toast("Proposta inviata a "+m.nick);refreshProps();refreshMatches();return}
  const p={id:Date.now(),to:id,give,get,pt,st:"in attesa"};S.props.unshift(p);save();$("#dlg").close();
  toast("Proposta inviata a "+m.nick);renderBadges();renderMatches();
  setTimeout(()=>{const q=S.props.find(x=>x.id===p.id);if(!q||q.st!=="in attesa")return;q.st=give.length>=get.length?"accettata":"rifiutata";save();renderBadges();if(cur==="proposte")renderProps();toast(m.nick+(q.st==="accettata"?" ha accettato!":" ha rifiutato"))},4000);
 };
 $("#dlg").showModal();
}
$("#matches").onclick=e=>{const b=e.target.closest("[data-p]");if(b)openProp(b.dataset.p)};
$("#fCont").onchange=renderMatches;
const stCol={"in attesa":"#7a7468","accettata":"#3e6b3f","rifiutata":"#c8455a","fatto":"#2c5f8a","ritirata":"#7a7468","annullata":"#7a7468"};
function propCard(p){
 const o=p.other,b=[];
 if(p.status==="in attesa"&&p.dir==="in")b.push(`<button class="btn gold" data-a="accept" data-id="${p.id}">Accetta</button>`,`<button class="btn" data-a="reject" data-id="${p.id}">Rifiuta</button>`);
 if(p.status==="in attesa"&&p.dir==="out")b.push(`<button class="btn" data-a="withdraw" data-id="${p.id}">Ritira</button>`);
 if(p.status==="accettata")b.push(`<button class="btn gold" data-a="done" data-id="${p.id}">Scambio fatto</button>`,...(MODE==="server"?[`<button class="btn sm" data-a="cancel" data-id="${p.id}">Annulla</button>`]:[]));
 return `<div class="card match">${av(o)}
  <div><div class="row"><b>${esc(o.nick)}</b>${socChip(o.soc)}<span class="tag" style="background:${stCol[p.status]||"#7a7468"}">${p.status==="fatto"?"scambio fatto":esc(p.status)}</span></div>
  <div class="muted" style="margin-top:4px">Ritrovo: ${esc(p.punto)}</div>
  <div class="muted" style="margin-top:6px">Dai:</div>${nums(p.give,"give")}<div class="muted" style="margin-top:6px">Ricevi:</div>${nums(p.get,"get")}</div>
  <div class="act row">${b.join("")}</div></div>`;
}
function renderProps(){
 const all=getProps(),inc=all.filter(p=>p.dir==="in"),out=all.filter(p=>p.dir==="out");
 let h="";
 if(MODE==="server")h+=`<h3 class="sec-h">Ricevute</h3>`+(inc.length?inc.map(propCard).join(""):`<div class="card muted">Nessuna proposta ricevuta.</div>`)+`<h3 class="sec-h">Inviate</h3>`;
 h+=out.length?out.map(propCard).join(""):`<div class="card">Non hai ancora fatto proposte. Vai su <b>Scambi possibili</b>.</div>`;
 $("#props").innerHTML=h;
}
$("#props").onclick=async e=>{
 const b=e.target.closest("[data-a]");if(!b)return;const a=b.dataset.a,id=b.dataset.id;
 if(MODE==="server"){
  b.disabled=true;
  try{await api(`proposals/${encodeURIComponent(id)}/${a}`,{method:"POST"})}catch(err){fail(err);b.disabled=false;return}
  if(a==="done"){const al=await api("album").catch(()=>null);if(al){S.have={};S.dup={};al.have.forEach(n=>S.have[n]=1);Object.entries(al.dup).forEach(([n,c])=>S.dup[n]=c);renderAlbum()}toast("Album aggiornato")}
  refreshProps();refreshMatches();return}
 const p=S.props.find(x=>String(x.id)===id);if(!p)return;
 if(a==="done"){p.give.forEach(n=>apply(n,"undup"));p.get.forEach(n=>apply(n,"have"));p.st="fatto";save();renderAlbum();toast("Album aggiornato: +"+p.get.length+" figurine")}
 if(a==="withdraw")S.props=S.props.filter(x=>x!==p);
 save();renderProps();renderBadges();
};

// ------------------------------------------------ navigazione
let cur="album";const VIEWS=["album","scambi","proposte","info"];
function show(v,scroll){
 if(MODE==="server"&&!logged&&v!=="info")v="auth";
 if(v!==cur&&undo&&undo.fix)$("#toast").classList.remove("on");
 cur=v;document.querySelectorAll("main>section").forEach(s=>s.hidden=s.id!==v);
 document.querySelectorAll("#tabs button").forEach(b=>b.setAttribute("aria-current",b.dataset.v===v));
 if(v==="scambi"){renderMatches();refreshMatches()}if(v==="proposte"){renderProps();refreshProps()}
 if(VIEWS.includes(v)&&location.hash.slice(1)!==v)history.replaceState(null,"","#"+v);
 if(scroll)$("nav").scrollIntoView({behavior:"smooth"})}
function showAuth(){show("auth")}
$("#tabs").onclick=e=>{const b=e.target.closest("button");if(b)show(b.dataset.v,$("nav").getBoundingClientRect().top>1)};
document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>show(b.dataset.go,true));
addEventListener("hashchange",()=>{const v=location.hash.slice(1);if(VIEWS.includes(v))show(v)});

// ------------------------------------------------ strumenti
$("#filt").onclick=e=>{const b=e.target.closest("button");if(!b)return;filt=b.dataset.f;
 document.querySelectorAll("#filt button").forEach(x=>x.setAttribute("aria-pressed",x===b));
 document.querySelectorAll(".cell").forEach(c=>c.hidden=!visible(+c.dataset.i))};
// tocco = una copia in più; tenere premuto (o tasto destro) = pannello per correggere
const commit=a=>{save();queueSync(a);a.forEach(renderCell);renderStats()};
let lp=null,lpDone=false,quiet=0,lastTap={i:0,t:0};// quiet: dopo il pannello i tocchi sulle figurine non contano per un attimo
const lpStop=()=>{if(lp){clearTimeout(lp.t);lp.c.classList.remove("press");lp=null}};
$("#blocks").addEventListener("pointerdown",e=>{const c=e.target.closest(".cell");lpDone=false;lpStop();if(!c||e.button)return;
 c.classList.add("press");lp={c,x:e.clientX,y:e.clientY,t:setTimeout(()=>{lpDone=true;lpStop();navigator.vibrate&&navigator.vibrate(30);openFix(+c.dataset.i)},500)}});
$("#blocks").addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>10)lpStop()});
["pointerup","pointercancel","pointerleave"].forEach(t=>$("#blocks").addEventListener(t,lpStop));
$("#blocks").addEventListener("contextmenu",e=>{const c=e.target.closest(".cell");if(!c)return;e.preventDefault();lpStop();lpDone=true;openFix(+c.dataset.i)});
$("#blocks").onclick=e=>{const c=e.target.closest(".cell");if(!c)return;if(lpDone&&e.detail){lpDone=false;return}lpDone=false;
 const i=+c.dataset.i,now=Date.now();if(now<quiet||(lastTap.i===i&&now-lastTap.t<350))return;lastTap={i,t:now};// niente doppioni da tocchi doppi involontari
 const sn=snap([i]);apply(i,"add");commit([i]);
 const el=document.querySelector(`.cell[data-i="${i}"]`);el.classList.remove("pop");void el.offsetWidth;el.classList.add("pop");
 toast(`N° ${i}: ${stTxt(i)}`,{sn,fix:i})};
$("#quick").onsubmit=e=>{e.preventDefault();const a=parseNums($("#qn").value);if(!a.length){toast("Scrivi dei numeri da 1 a "+TOT);return}
 const sn=snap(a);a.forEach(i=>apply(i,"add"));commit(a);$("#qn").value="";
 toast(a.length===1?`N° ${a[0]}: ${stTxt(a[0])}`:a.length+" figurine aggiunte",{sn,fix:a.length===1&&a[0]})};

// pannello "correggi"
const fix=$("#fix");let fixI=0,fixSn=null,fixArm=false,fixDown=false;
function fixUpd(){const d=S.dup[fixI]||0,fc=$("#fixCell");fc.className="cell "+cellCls(fixI);fc.innerHTML=fixI+(d?`<sup>${d}</sup>`:"");
 fix.querySelector("[data-s=have]").textContent=d?"Ce l'ho, senza doppioni":"Ce l'ho";$("#fixT").textContent="Figurina N° "+fixI;$("#fixNow").textContent="Ora: "+stTxt(fixI);$("#fixN").textContent=d;
 fix.querySelector("[data-s=miss]").setAttribute("aria-pressed",!owned(fixI));fix.querySelector("[data-s=have]").setAttribute("aria-pressed",owned(fixI)&&!d);
 fix.querySelector("[data-s=minus]").disabled=!d}
function openFix(i){if(fix.open&&fixI===i)return;if(fix.open)fix.close();
 fixI=i;fixSn=snap([i]);fixArm=false;fixUpd();$("#toast").classList.remove("on");fix.showModal()}
// il dito che ha aperto il pannello non deve premere un tasto: serve un nuovo tocco
fix.addEventListener("pointerdown",e=>{fixArm=true;fixDown=e.target===fix});
fix.onclick=e=>{if(e.target===fix){if(fixDown)fix.close();return}
 const b=e.target.closest("[data-s]");if(!b||(!fixArm&&e.detail))return;const s=b.dataset.s;
 if(s==="close"){fix.close();return}
 apply(fixI,{miss:"miss",have:"have",plus:"dup",minus:"undup"}[s]);commit([fixI]);fixUpd();
 if(s==="miss"||s==="have")fix.close()};
fix.onclose=()=>{quiet=Date.now()+450;const sn=fixSn,i=fixI;fixSn=null;if(!sn)return;const [,h,d]=sn[0];
 if(!!(h||d)!==owned(i)||(d||0)!==(S.dup[i]||0))toast(`N° ${i}: ${stTxt(i)}`,{sn,fix:i})};
const goTo=el=>{const t=$(".tools"),sticky=getComputedStyle(t).position==="sticky",mb=$(".mbar");
 const off=$("nav").offsetHeight+(sticky?t.offsetHeight:0)+(mb.offsetHeight||0)+12;
 scrollTo({top:el.getBoundingClientRect().top+scrollY-off,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})};
const jumpTo=i=>{let el=document.querySelector(`.cell[data-i="${i}"]`);if(!el)return;
 if(el.hidden)document.querySelector('#filt [data-f=all]').click();
 el.scrollIntoView({behavior:"smooth",block:"center"});el.classList.add("hit");el.focus({preventScroll:true});setTimeout(()=>el.classList.remove("hit"),1800)};
$("#jump").onsubmit=e=>{e.preventDefault();const i=+$("#jn").value;if(i>=1&&i<=TOT)jumpTo(i);else toast("Numero da 1 a "+TOT)};
$("#contee").onclick=e=>{const b=e.target.closest("[data-j]");if(b)goTo(document.getElementById("b"+b.dataset.j))};

// cellulare: strumenti e profilo stanno nel menu (gli stessi elementi, spostati)
const menu=$("#menu"),phone=matchMedia("(max-width:720px)"),menuParts=[".tools","#profD"].map(q=>[$(q),$(q).nextSibling]);
function placeMenu(){menuParts.forEach(([el,next])=>{if(phone.matches)$("#menuBox").appendChild(el);else next.parentNode.insertBefore(el,next)});if(!phone.matches&&menu.open)menu.close()}
phone.addEventListener("change",placeMenu);placeMenu();
$("#menuBtn").onclick=()=>menu.showModal();$("#menuX").onclick=()=>menu.close();
let menuDown=false;menu.addEventListener("pointerdown",e=>menuDown=e.target===menu);menu.addEventListener("click",e=>{if(e.target===menu&&menuDown)menu.close()});
const inMenu=()=>menu.open&&(menu.close(),true);
["#filt","#quick","#jump"].forEach(q=>$(q).addEventListener(q==="#filt"?"click":"submit",e=>{if(q!=="#filt"||e.target.closest("button"))inMenu()},true));

// ------------------------------------------------ profilo
const contOpts=CONTEE.map((c,i)=>`<option value="${i}">${c.n}</option>`).join("");
$("#contea").innerHTML=contOpts;$("#regContea").innerHTML=contOpts;$("#fbContea").innerHTML=contOpts;
$("#fCont").innerHTML+=contOpts;
$("#contea").onchange=e=>{S.contea=+e.target.value;save();saveProfile();renderStats()};
$("#nick").oninput=e=>{if(MODE!=="demo")return;S.nick=e.target.value;save();renderStats()};
// ---- profilo social: si sceglie Instagram/Facebook e si incolla il link copiato dall'app
const HOW={ig:["Apri l'app <b>Instagram</b> sul telefono.","Tocca la tua foto in basso a destra: si apre il tuo profilo.","Tocca <b>Condividi profilo</b> (oppure i tre puntini ⋯) e poi <b>Copia link</b>.","Torna qui e premi il pulsante giallo <b>Incolla</b>, poi <b>Salva</b>."],
 fb:["Apri l'app <b>Facebook</b> sul telefono.","Tocca la tua foto o il tuo nome: si apre il tuo profilo.","Tocca i tre puntini <b>⋯</b> e poi <b>Copia link del profilo</b>.","Torna qui e premi il pulsante giallo <b>Incolla</b>, poi <b>Salva</b>."]};
let socT="";
function socPick(t){socT=t;document.querySelectorAll("#socPick button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.t===t));
 $("#socFields").hidden=!t;if(t){$("#howTxt").innerHTML=HOW[t].map(x=>`<li>${x}</li>`).join("");
  $("#socH").placeholder=t==="ig"?"es. https://www.instagram.com/tuonome":"es. https://www.facebook.com/tuonome"}socPreview()}
function socPreview(){const n=normSoc(socT,$("#socH").value),ok=!!socT&&!!n.h&&socValid(n.t,n.h);
 $("#socTest").hidden=!ok;if(ok)$("#socTest").href=socUrl(n);return ok?n:null}
function socNote(){const s=S.soc||{};$("#socNote").textContent=s.t&&s.h?(s.pub?"Collegato: gli altri vedono il pulsante "+(s.t==="ig"?"Instagram":"Facebook")+" accanto al tuo soprannome.":"Collegato ma nascosto: spunta la casella per farlo vedere agli altri."):"Nessun profilo collegato."}
$("#socPick").onclick=e=>{const b=e.target.closest("button");if(!b)return;socPick(b.dataset.t);
 if(!b.dataset.t&&S.soc&&S.soc.t){S.soc={t:"",h:"",pub:false};save();saveSocial().then(()=>{socNote();renderStats();refreshMatches();toast("Profilo social tolto")}).catch(fail)}};
$("#socH").addEventListener("input",socPreview);
$("#socPaste").onclick=async()=>{try{const t=await navigator.clipboard.readText();if(!t){toast("Non hai ancora copiato nulla");return}
  $("#socH").value=t.trim();const n=normSoc(socT,t);if(n.t&&n.t!==socT)socPick(n.t);else socPreview();
  toast(socPreview()?"Link incollato: ora premi Salva":"Questo non sembra il link di un profilo")}
 catch(e){$("#socH").focus();toast("Tieni premuto nel riquadro e scegli Incolla")}};
$("#socSave").onclick=async()=>{const n=socPreview();
 if(!n){toast(socT?"Incolla il link del profilo o scrivi il nome utente":"Scegli Instagram o Facebook");$("#socH").focus();return}
 S.soc={t:n.t,h:n.h,pub:$("#socPub").checked};save();
 try{const r=await saveSocial();if(r&&r.soc)S.soc=r.soc}catch(e){fail(e);return}
 $("#socH").value=S.soc.h&&!/^(id|share):/.test(S.soc.h)?S.soc.h:socUrl(S.soc);socNote();renderStats();refreshMatches();toast("Profilo social salvato")};
$("#socPub").onchange=()=>{if(S.soc&&S.soc.t&&S.soc.h){S.soc.pub=$("#socPub").checked;save();saveSocial().then(()=>{socNote();renderStats();refreshMatches()}).catch(fail)}};
document.querySelectorAll("[data-showpw]").forEach(c=>c.onchange=()=>c.closest("form").querySelectorAll("input[name=password]").forEach(i=>i.type=c.checked?"text":"password"));
function fillFb(){document.querySelectorAll(".socOnly").forEach(e=>e.hidden=!SOCIAL);if(MODE!=="server")return;$("#linkFb").hidden=!(SOCIAL&&CFG.fb&&!ME.fb);$("#unlinkFb").hidden=!(SOCIAL&&ME.fb&&ME.has_pw)}
$("#unlinkFb").onclick=async()=>{try{await api("me/unlink_fb",{method:"POST"});ME.fb=false;fillFb();toast("Facebook scollegato")}catch(e){fail(e)}};
$("#fFb").onsubmit=async e=>{e.preventDefault();const f=e.target,fd=new FormData(f),err=f.querySelector(".err");err.textContent="";
 try{await api("register_fb",{method:"POST",body:{nick:fd.get("nick"),contea:+fd.get("contea")}});history.replaceState(null,"","#album");await enter()}catch(x){err.textContent=x.message}};
function fillProfile(){fillFb();$("#contea").value=S.contea;$("#nick").value=S.nick;S.soc=S.soc||{t:"",h:"",pub:false};
 const s=S.soc;$("#socH").value=s.h?(/^(id|share):/.test(s.h)?socUrl(s):s.h):"";$("#socPub").checked=s.t?!!s.pub:true;socPick(s.t||"");socNote()}
const copy=async(t,ok)=>{try{await navigator.clipboard.writeText(t);toast(ok)}catch(e){toast("Copia non riuscita su questo dispositivo")}};
$("#copyMiss").onclick=()=>copy("Bagni's Legend – mi mancano: "+compact(myMiss()),"Lista mancanti copiata");
$("#copyDup").onclick=()=>copy("Bagni's Legend – doppioni: "+compact(myDups()),"Lista doppioni copiata");
$("#reset").onclick=()=>{const all=[];for(let i=1;i<=TOT;i++)all.push(i);const sn=snap(all);S.have={};S.dup={};save();queueSync(all);renderAlbum();toast("Album svuotato",{sn})};
$("#logout").onclick=async()=>{await api("logout",{method:"POST"}).catch(()=>{});logged=false;showAuth()};
$("#delAcc").onclick=()=>{
 $("#pform").innerHTML=`<h2 style="font-size:24px">Cancella il profilo</h2><p>Spariscono il tuo album, le proposte e il soprannome. Non si può tornare indietro.</p>
 ${ME.has_pw?'<label class="f">Password<input type="password" name="pw" required autocomplete="current-password"></label>':'<label class="f">Per confermare scrivi CANCELLA<input type="text" name="pw" required autocomplete="off"></label>'}<p class="err" id="delErr"></p>
 <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" type="button" id="pcancel">Annulla</button><button class="btn pri">Cancella per sempre</button></div>`;
 $("#pcancel").onclick=()=>$("#dlg").close();
 $("#pform").onsubmit=async e=>{e.preventDefault();try{await api("me/delete",{method:"POST",body:{password:new FormData($("#pform")).get("pw")}})}catch(err){$("#delErr").textContent=err.message;return}
  $("#dlg").close();logged=false;showAuth();toast("Profilo cancellato")};
 $("#dlg").showModal()};

// ------------------------------------------------ accesso
async function enter(){
 logged=true;await loadAll().catch(fail);fillProfile();renderAlbum();
 const h=location.hash.slice(1);show(VIEWS.includes(h)?h:"album");
}
const authForm=(id,path)=>$(id).onsubmit=async e=>{e.preventDefault();const f=e.target,fd=new FormData(f),err=f.querySelector(".err");err.textContent="";
 const body={nick:fd.get("nick"),password:fd.get("password"),contea:+(fd.get("contea")||0)};
 f.querySelector("button").disabled=true;
 try{await api(path,{method:"POST",body});f.reset();await enter()}catch(x){err.textContent=x.message}
 f.querySelector("button").disabled=false};
authForm("#fLogin","login");authForm("#fReg","register");

// ------------------------------------------------ avvio
async function start(){
 let r=null;try{r=await fetch("api/config",{credentials:"same-origin"})}catch(e){}
 if(r&&r.ok&&(r.headers.get("content-type")||"").includes("json")){
  MODE="server";const cfg=await r.json();if(cfg.punti)PUNTI=cfg.punti;
  $("#demoNote").hidden=true;$("#reset").textContent="Svuota il mio album";
  $("#logout").hidden=false;$("#delAcc").hidden=false;$("#nick").readOnly=true;
  $("#footNote").textContent="Bagni's Legend – La Sfida delle Contee · Scambio figurine dei Bagni's Games 2026. Si vedono solo soprannome, contea e numeri.";
  CFG=cfg;SOCIAL=!!cfg.social;$("#fbBox").hidden=!(cfg.fb&&SOCIAL);$("#privLink").hidden=false;
  const h=location.hash.slice(1),msg={"accesso-annullato":"Accesso con Facebook annullato","accesso-errore":"Accesso con Facebook non riuscito, riprova","facebook-gia-usato":"Questo Facebook è già collegato a un altro profilo"}[h];
  if(msg){toast(msg);history.replaceState(null,"","#album")}
  try{await api("me");await enter()}catch(e){logged=false;renderAlbum();
   if(cfg.fb_pending){$("#fbNick").value=cfg.fb_pending.first||"";cur="completa";document.querySelectorAll("main>section").forEach(s=>s.hidden=s.id!=="completa")}else showAuth()}
  setInterval(()=>{if(logged&&!document.hidden){refreshProps();refreshMatches()}},60000);
 }else{
  demoLoad();fillProfile();renderAlbum();save();
  const h0=location.hash.slice(1);if(VIEWS.includes(h0)&&h0!=="album")show(h0);
 }
}
start();
}
