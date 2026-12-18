/* Pianificatore risorse — interfaccia per telefono. */
"use strict";
const $=id=>document.getElementById(id);
(function detectFlexGap(){const d=document.createElement("div");d.style.cssText="display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
  d.appendChild(document.createElement("div"));d.appendChild(document.createElement("div"));document.body.appendChild(d);
  const ok=d.scrollHeight===1;d.remove();if(!ok)document.documentElement.classList.add("nogap");})();
const UI={view:"lavagna",lavMode:"grid",anaMode:"squadre",brush:null,day:null,posterOrient:"landscape",posterZoom:false,impPaint:false,techQuery:"",brushTipShown:false};
let impStart=null;
const VIEW_TITLES={lavagna:"Lavagna",impegni:"Impegni",panoramica:"Orizzonte",anagrafica:"Anagrafica",poster:"Poster"};
(function loadUiPrefs(){try{const p=JSON.parse(localStorage.getItem("pr_ui")||"{}");["lavMode","anaMode","posterOrient","brushTipShown"].forEach(k=>{if(p[k]!==undefined)UI[k]=p[k];});}catch(e){}})();
function saveUiPrefs(){try{localStorage.setItem("pr_ui",JSON.stringify({lavMode:UI.lavMode,anaMode:UI.anaMode,posterOrient:UI.posterOrient,brushTipShown:UI.brushTipShown}));}catch(e){}}
const svgChevron='<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
const svgPhone='<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>';

/* ======================================================================
   Dialoghi, toast, bottom sheet
   ====================================================================== */
let dlgResolve=null;
function dialog(msg,buttons,withInput,value){
  return new Promise(res=>{
    if(dlgResolve)dlgResolve(null);
    dlgResolve=res;
    $("dlgMsg").textContent=msg;
    const inp=$("dlgInput");inp.hidden=!withInput;inp.value=value||"";
    $("dlgBtns").innerHTML=buttons.map((b,i)=>`<button class="btn ${b.cls||''}" data-i="${i}">${escapeHtml(b.label)}</button>`).join("");
    $("dlgBtns").querySelectorAll("button").forEach(b=>b.onclick=()=>{const bt=buttons[+b.dataset.i];closeDialog(bt.value===undefined?true:(withInput&&bt.value===true?inp.value:bt.value));});
    $("dlgBack").hidden=false;
    if(withInput)setTimeout(()=>{inp.focus();inp.select();},60);
  });
}
function closeDialog(v){$("dlgBack").hidden=true;const r=dlgResolve;dlgResolve=null;if(r)r(v);}
$("dlgBack").addEventListener("click",e=>{if(e.target===$("dlgBack"))closeDialog(null);});
$("dlgInput").addEventListener("keydown",e=>{if(e.key==="Enter"){const b=$("dlgBtns").querySelector(".strong");if(b)b.click();}});
const alertDlg=msg=>dialog(msg,[{label:"OK",value:true,cls:"strong"}]);
const confirmDlg=(msg,ok,danger)=>dialog(msg,[{label:"Annulla",value:false},{label:ok||"OK",value:true,cls:danger?"danger":"strong"}]).then(v=>v===true);
const promptDlg=(msg,value,ok)=>dialog(msg,[{label:"Annulla",value:null},{label:ok||"OK",value:true,cls:"strong"}],true,value);
const choiceDlg=(msg,opts)=>dialog(msg,opts.map(o=>({label:o.label,value:o.id,cls:o.cls})));

let toastTimer=null;
function toast(msg,action){
  const t=$("toast");clearTimeout(toastTimer);
  t.innerHTML=`<span class="tx">${escapeHtml(msg)}</span>`+(action?`<button>${escapeHtml(action.label)}</button>`:"");
  if(action)t.querySelector("button").onclick=()=>{t.hidden=true;action.run();};
  t.hidden=false;toastTimer=setTimeout(()=>{t.hidden=true;},action?5500:2800);
}

let sheetOnClose=null;
function openSheet(title,html,onMount,onClose){
  if(sheetOnClose){const f=sheetOnClose;sheetOnClose=null;f();}
  $("sheetTitle").textContent=title;
  const b=$("sheetBody");b.innerHTML=html;b.scrollTop=0;
  $("sheet").hidden=false;$("sheetBack").hidden=false;
  sheetOnClose=onClose||null;
  if(onMount)onMount(b);
}
function closeSheet(){
  if($("sheet").hidden)return;
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
  $("sheet").hidden=true;$("sheetBack").hidden=true;
  const f=sheetOnClose;sheetOnClose=null;if(f)f();
}
$("sheetBack").addEventListener("click",closeSheet);
$("sheetClose").addEventListener("click",closeSheet);
const sheetOpen=()=>!$("sheet").hidden;

/* tasto Indietro di Android */
window.appBack=function(){
  if(!$("dlgBack").hidden){closeDialog(null);return true;}
  if(sheetOpen()){closeSheet();return true;}
  if(!$("welcome").hidden)return false;
  if(UI.brush){UI.brush=null;renderBrush();return true;}
  if(UI.view!=="lavagna"){showView("lavagna");return true;}
  return false;
};

/* ======================================================================
   Persistenza locale + backup
   ====================================================================== */
const Sync={info:null,conflict:false,lastSaved:"",saveTimer:null,bkTimer:null,busy:false,again:false,pending:false};
function changed(opts){
  persistSoon();
  if(!(opts&&opts.localOnly))scheduleBackup();
}
function persistSoon(){clearTimeout(Sync.saveTimer);Sync.saveTimer=setTimeout(saveLocal,350);}
async function saveLocal(){
  clearTimeout(Sync.saveTimer);if(!state)return true;
  const txt=serialize();if(txt===Sync.lastSaved)return true;
  Sync.lastSaved=txt;
  const r=await Native.call("state.save",{text:txt});
  if(!r.ok){Sync.lastSaved="";toast("Errore nel salvataggio sul telefono: "+r.error);}
  return r.ok;
}
const hasTarget=()=>!!(Sync.info&&Sync.info.hasTarget);
function scheduleBackup(){
  if(!hasTarget()||!Sync.info.auto||Sync.conflict)return;
  Sync.pending=true;setSyncIcon("pend");
  clearTimeout(Sync.bkTimer);Sync.bkTimer=setTimeout(()=>backupNow(false,true),4000);
}
async function backupNow(force,auto){
  clearTimeout(Sync.bkTimer);
  if(!hasTarget()){if(!auto)openBackupSheet();return false;}
  if(Sync.busy){Sync.again=true;return false;}
  Sync.busy=true;Sync.pending=false;
  const r=await Native.call("backup.write",{text:serialize(),force:!!force});
  Sync.busy=false;
  let ok=false;
  if(r.ok){ok=true;if(r.lastBackup)Sync.info.lastBackup=r.lastBackup;Sync.conflict=false;showConflict(false);setSyncIcon("ok");
    if(!auto)toast("Backup salvato in «"+Sync.info.fileName+"»");}
  else if(r.conflict){Sync.conflict=true;showConflict(true);setSyncIcon("err");}
  else{setSyncIcon("err");if(auto)toast("Backup non riuscito: "+r.error);else alertDlg("Backup non riuscito.\n\n"+r.error);}
  if(Sync.again){Sync.again=false;scheduleBackup();}
  refreshBackupSheet();
  return ok;
}
function setSyncIcon(s){
  const b=$("btnSync");b.classList.remove("ok","pend","err","none");
  if(!hasTarget())s="none";else if(Sync.conflict)s="err";
  b.classList.add(s);
}
function showConflict(on){$("conflictBar").hidden=!on;setSyncIcon(on?"err":(Sync.pending?"pend":"ok"));}
async function loadBackupInfo(){const r=await Native.call("backup.info");Sync.info=r.ok?r:{mode:"none",hasTarget:false};setSyncIcon(Sync.conflict?"err":"ok");return Sync.info;}

window.appFlush=function(){if(!state)return;saveLocal();if(Sync.pending&&hasTarget()&&!Sync.conflict)backupNow(false,true);};
let lastResumeCheck=0;
window.appResume=async function(){
  if(!state||!hasTarget()||Sync.conflict||Date.now()-lastResumeCheck<5000)return;
  lastResumeCheck=Date.now();
  const r=await Native.call("backup.status");
  if(r.ok&&r.changed){Sync.conflict=true;showConflict(true);}
};
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")window.appFlush();});

function fmtWhen(ts){if(!ts)return "mai";const d=new Date(ts);const today=new Date();
  const hm=d.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"});
  if(d.toDateString()===today.toDateString())return "oggi alle "+hm;
  return d.toLocaleDateString("it-IT",{day:"2-digit",month:"2-digit",year:"numeric"})+" "+hm;}
function fmtSize(n){if(n==null||n<0)return "";return n<1024?n+" B":(n/1024).toFixed(n<10240?1:0)+" KB";}

/** Applica uno stato appena letto (backup, import, versione locale). */
async function applyLoaded(s,reason){
  if(state)await Native.call("snap.create",{text:serialize(),reason:reason||"prima del ripristino"});
  state=s;state.current=0;jumpToToday();
  await saveLocal();
  bootUI();
}
function parsePlan(text){
  let obj;try{obj=JSON.parse(text);}catch(e){throw new Error("il file non è un JSON valido");}
  return migrate(obj);
}
async function restoreFromBackup(ask){
  if(!hasTarget()){openBackupSheet();return false;}
  if(ask&&state&&!(await confirmDlg("Caricare il backup «"+Sync.info.fileName+"»?\n\nI dati attuali del telefono verranno sostituiti. Una copia resta in «Versioni locali».","Carica")))return false;
  const r=await Native.call("backup.read");
  if(!r.ok){alertDlg("Lettura del backup non riuscita.\n\n"+r.error);return false;}
  let s;try{s=parsePlan(r.text);}catch(e){alertDlg("Il file «"+(r.name||"")+"» non contiene una pianificazione valida: "+e.message);return false;}
  Sync.conflict=false;showConflict(false);
  await applyLoaded(s,"prima del ripristino");
  setSyncIcon("ok");refreshBackupSheet();
  toast("Caricato il backup «"+(r.name||Sync.info.fileName)+"»");
  return true;
}
async function afterTargetChosen(u,existing){
  Sync.info=u;Sync.conflict=false;showConflict(false);
  const hasData=existing&&u.size!==0;
  if(!state){ // primo avvio
    if(hasData)return restoreFromBackup(false);
    const c=await choiceDlg("Il file «"+u.fileName+"» è nuovo. Con quali dati vuoi iniziare?",[{id:"empty",label:"Da zero"},{id:"seed",label:"Dati d'esempio",cls:"strong"}]);
    state=c==="seed"?seed():emptyState();jumpToToday();await saveLocal();bootUI();
    await backupNow(true,false);return true;
  }
  if(!hasData){await backupNow(true,false);return true;}
  const ch=await choiceDlg("Il file «"+u.fileName+"» contiene già una pianificazione"+(u.mod?" (modificata "+fmtWhen(u.mod)+")":"")+".\n\nCosa vuoi fare?",
    [{id:"later",label:"Decido dopo"},{id:"over",label:"Sovrascrivi con il telefono",cls:"danger"},{id:"load",label:"Carica nel telefono",cls:"strong"}]);
  if(ch==="load")return restoreFromBackup(false);
  if(ch==="over")return backupNow(true,false);
  Sync.conflict=true;showConflict(true);refreshBackupSheet();return true;
}
async function connectFolder(){
  const r=await Native.call("backup.pickFolder");
  if(!r.ok){if(!r.cancelled)alertDlg("Non è stato possibile usare la cartella.\n\n"+r.error+"\n\nSe la cartella è su un servizio cloud che non permette di sceglierla, usa «Scegli il file».");await loadBackupInfo();refreshBackupSheet();return false;}
  await loadBackupInfo();
  const pick=await chooseFolderFile(r.files||[],r.folderName);
  if(!pick){refreshBackupSheet();return false;}
  const u=await Native.call("backup.useFolderFile",pick);
  if(!u.ok){alertDlg("Impossibile usare il file.\n\n"+u.error);return false;}
  return afterTargetChosen(u,!!pick.docId);
}
async function connectFile(){
  const r=await Native.call("backup.pickFile");
  if(!r.ok){if(!r.cancelled)alertDlg("Non è stato possibile aprire il file.\n\n"+r.error);return false;}
  if(r.readOnly)toast("Attenzione: il file è in sola lettura, il backup non potrà sovrascriverlo.");
  return afterTargetChosen(r,true);
}
function chooseFolderFile(files,folderName){
  return new Promise(res=>{
    let done=false;const finish=v=>{if(done)return;done=true;res(v);};
    files=files.slice().sort((a,b)=>(b.mod||0)-(a.mod||0));
    const pref=files.find(f=>/^pianificazione/i.test(f.name));
    let h=`<p class="ssub">Cartella «${escapeHtml(folderName||"")}». Scegli il file di backup da usare, oppure creane uno nuovo.</p>`;
    if(files.length){h+=`<div class="opts">`+files.map((f,i)=>`<button class="opt${pref===f?' cur':''}" data-i="${i}"><span class="sw" style="background:var(--accent-bg);color:var(--accent)">{ }</span><span class="mid"><span class="a">${escapeHtml(f.name)}</span><span class="b">modificato ${escapeHtml(fmtWhen(f.mod))} · ${fmtSize(f.size)}</span></span></button>`).join("")+`</div>`;}
    else h+=`<div class="empty">Nessun file .json in questa cartella.</div>`;
    h+=`<div class="sdiv"></div><div class="form"><label class="fld"><span>Nuovo file</span><input id="newBkName" value="pianificazione_reparto.json" autocomplete="off"></label></div><button class="btn block" id="newBkBtn">Crea nuovo file nella cartella</button>`;
    openSheet("File di backup",h,b=>{
      b.querySelectorAll(".opt").forEach(o=>o.onclick=()=>{const f=files[+o.dataset.i];finish({docId:f.docId,name:f.name});closeSheet();});
      $("newBkBtn").onclick=()=>{const n=$("newBkName").value.trim()||"pianificazione_reparto.json";finish({create:n});closeSheet();};
    },()=>finish(null));
  });
}

function backupSheetHtml(){
  const i=Sync.info||{};
  let st;
  if(!i.hasTarget){
    st=i.mode==="folder"?`<div class="infobox warn"><div class="k">Destinazione</div>Cartella «${escapeHtml(i.folderName)}» scelta, ma nessun file selezionato.</div>`
      :`<div class="infobox"><div class="k">Destinazione</div>Nessuna. I dati sono salvati solo su questo telefono.</div>`;
  }else{
    const where=i.mode==="folder"?`📁 ${escapeHtml(i.folderName)} / <b>${escapeHtml(i.fileName)}</b>`:`📄 <b>${escapeHtml(i.fileName)}</b>`;
    st=`<div class="infobox ${Sync.conflict?'warn':'ok'}"><div class="k">Destinazione</div>${where}<br>Ultimo backup: ${escapeHtml(fmtWhen(i.lastBackup))}${Sync.conflict?"<br><b>Il file è stato modificato altrove: backup automatico in pausa.</b>":""}${i.readOnly?"<br><b>Sola lettura</b>":""}</div>`;
  }
  return `${st}
  <div class="actrow" style="margin-top:10px">
    <button class="btn primary" id="bkNow" ${i.hasTarget?"":"disabled"}>⬆ Salva backup ora</button>
    <button class="btn" id="bkLoad" ${i.hasTarget?"":"disabled"}>⬇ Carica dal backup</button>
  </div>
  <label class="switch"><input type="checkbox" id="bkAuto" ${i.auto?"checked":""}><span class="sl"></span><span class="lb">Backup automatico dopo ogni modifica</span></label>
  <label class="switch"><input type="checkbox" id="bkCheck" ${i.checkOnStart?"checked":""}><span class="sl"></span><span class="lb">All'avvio controlla se il file è stato aggiornato (es. dal PC)</span></label>
  <div class="sdiv"></div>
  <div class="opts">
    <button class="opt" id="bkFolder"><span class="sw" style="background:var(--accent-bg)">📁</span><span class="mid"><span class="a">${i.mode==="folder"?"Cambia cartella":"Scegli la cartella"}</span><span class="b">Memoria del telefono, SD, OneDrive, Drive…</span></span></button>
    ${i.mode==="folder"?`<button class="opt" id="bkFolderFile"><span class="sw" style="background:var(--accent-bg)">{ }</span><span class="mid"><span class="a">Scegli un altro file nella cartella</span><span class="b">o creane uno nuovo</span></span></button>
    <button class="opt" id="bkOther"><span class="sw" style="background:var(--surface-2)">⤓</span><span class="mid"><span class="a">Ripristina da un altro file della cartella</span><span class="b">senza cambiare la destinazione</span></span></button>`:""}
    <button class="opt" id="bkFile"><span class="sw" style="background:var(--accent-bg)">📄</span><span class="mid"><span class="a">Scegli il file direttamente</span><span class="b">Utile se il servizio cloud non permette di scegliere la cartella</span></span></button>
    ${i.mode&&i.mode!=="none"?`<button class="opt" id="bkDisc"><span class="sw" style="background:var(--bad-bg);color:var(--bad)">⏏</span><span class="mid"><span class="a">Scollega</span><span class="b">I dati restano sul telefono</span></span></button>`:""}
  </div>
  <p class="hint" style="margin-top:12px">Il file è lo stesso formato JSON dello strumento web: puoi usare il file che apri dal PC (es. nella cartella OneDrive/SharePoint sincronizzata). Se il file viene modificato altrove, l'app non lo sovrascrive senza chiedere.</p>`;
}
function openBackupSheet(){openSheet("Backup e ripristino",backupSheetHtml(),mountBackupSheet);}
function refreshBackupSheet(){if(sheetOpen()&&$("sheetTitle").textContent==="Backup e ripristino"){$("sheetBody").innerHTML=backupSheetHtml();mountBackupSheet($("sheetBody"));}}
function mountBackupSheet(){
  const on=(id,f)=>{const el=$(id);if(el)el.onclick=f;};
  on("bkNow",async()=>{if(Sync.conflict&&!(await confirmDlg("Il file è stato modificato altrove. Sovrascriverlo con i dati del telefono? Le modifiche fatte altrove andranno perse.","Sovrascrivi",true)))return;
    await backupNow(Sync.conflict,false);refreshBackupSheet();});
  on("bkLoad",()=>restoreFromBackup(true));
  on("bkFolder",()=>connectFolder().then(()=>refreshBackupSheet()));
  on("bkFile",()=>connectFile().then(()=>refreshBackupSheet()));
  on("bkFolderFile",async()=>{const r=await Native.call("backup.listFolder");if(!r.ok){alertDlg(r.error);return;}
    const pick=await chooseFolderFile(r.files||[],r.folderName);if(!pick){openBackupSheet();return;}
    const u=await Native.call("backup.useFolderFile",pick);if(!u.ok){alertDlg(u.error);return;}await afterTargetChosen(u,!!pick.docId);openBackupSheet();});
  on("bkOther",async()=>{const r=await Native.call("backup.listFolder");if(!r.ok){alertDlg(r.error);return;}
    const files=(r.files||[]).sort((a,b)=>(b.mod||0)-(a.mod||0));
    if(!files.length){alertDlg("Nessun file .json nella cartella.");return;}
    openSheet("Ripristina da file",`<p class="ssub">Il file scelto viene caricato nel telefono; la destinazione del backup non cambia.</p><div class="opts">`+files.map((f,i)=>`<button class="opt" data-i="${i}"><span class="sw" style="background:var(--surface-2)">{ }</span><span class="mid"><span class="a">${escapeHtml(f.name)}</span><span class="b">modificato ${escapeHtml(fmtWhen(f.mod))} · ${fmtSize(f.size)}</span></span></button>`).join("")+`</div>`,
      b=>b.querySelectorAll(".opt").forEach(o=>o.onclick=async()=>{const f=files[+o.dataset.i];
        if(!(await confirmDlg("Caricare «"+f.name+"»?\n\nI dati attuali del telefono verranno sostituiti (una copia resta in «Versioni locali»).","Carica")))return;
        const t=await Native.call("backup.readDoc",{docId:f.docId});if(!t.ok){alertDlg(t.error);return;}
        let s;try{s=parsePlan(t.text);}catch(e){alertDlg("File non valido: "+e.message);return;}
        closeSheet();await applyLoaded(s);changed();toast("Caricato «"+f.name+"»");}));});
  on("bkDisc",async()=>{if(!(await confirmDlg("Scollegare la destinazione del backup? I dati restano sul telefono e il file non viene toccato.","Scollega")))return;
    const r=await Native.call("backup.disconnect");Sync.info=r.ok?r:{hasTarget:false};Sync.conflict=false;showConflict(false);setSyncIcon("none");refreshBackupSheet();});
  const a=$("bkAuto"),c=$("bkCheck");
  if(a)a.onchange=async()=>{const r=await Native.call("backup.setOptions",{auto:a.checked});if(r.ok)Sync.info=r;if(a.checked)scheduleBackup();};
  if(c)c.onchange=async()=>{const r=await Native.call("backup.setOptions",{checkOnStart:c.checked});if(r.ok)Sync.info=r;};
}
$("btnSync").addEventListener("click",openBackupSheet);
$("cbReload").addEventListener("click",()=>restoreFromBackup(true));
$("cbOver").addEventListener("click",async()=>{if(await confirmDlg("Sovrascrivere il file di backup con i dati del telefono? Le modifiche fatte altrove a quel file andranno perse.","Sovrascrivi",true))backupNow(true,false);});

/* ======================================================================
   Esportazioni
   ====================================================================== */
async function offerExport(name,mime,b64){
  const c=await choiceDlg("«"+name+"» è pronto.",[{id:null,label:"Annulla"},{id:"share",label:"Condividi"},{id:"save",label:"Salva in…",cls:"strong"}]);
  if(!c)return;
  const r=await Native.call(c==="save"?"export.save":"export.share",{name,mime,b64});
  if(r.ok&&c==="save")toast("Salvato «"+(r.name||name)+"»");
  else if(!r.ok&&!r.cancelled)alertDlg("Esportazione non riuscita.\n\n"+r.error);
}
function posterPdfB64(){const r=buildPosterPDF(UI.posterOrient);if(!r)throw new Error("libreria PDF non disponibile");return {b64:Native.bufToB64(r.doc.output("arraybuffer")),wk:r.wk};}
async function pdfAction(kind){
  let p;try{p=posterPdfB64();}catch(e){alertDlg("Creazione PDF non riuscita: "+e.message);return;}
  const name="programma_settimana_"+p.wk+".pdf";
  if(kind==="print"){const r=await Native.call("print.pdf",{b64:p.b64,name:"Programma settimana "+p.wk,landscape:UI.posterOrient!=="portrait"});if(!r.ok)alertDlg("Stampa non disponibile: "+r.error);return;}
  const r=await Native.call(kind==="share"?"export.share":"export.save",{name,mime:"application/pdf",b64:p.b64});
  if(r.ok&&kind==="save")toast("PDF salvato: «"+(r.name||name)+"»");
  else if(!r.ok&&!r.cancelled)alertDlg("Operazione non riuscita.\n\n"+r.error);
}
function exportXlsx(){
  try{const b64=window.XLSX.write(buildWorkbook(),{bookType:"xlsx",type:"base64"});
    offerExport("programma_"+(state.reparto||"reparto").toLowerCase().replace(/\s+/g,"_")+".xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",b64);}
  catch(e){alertDlg("Export Excel non riuscito: "+e.message);}
}
function exportCsv(){offerExport("pianificazione_sett"+weekNum(parseD(cur().monday))+".csv","text/csv",Native.textToB64(buildCsv()));}
function exportJson(){offerExport("pianificazione_multisettimana.json","application/json",Native.textToB64(serialize()));}
async function importJson(){
  const r=await Native.call("backup.importPick");
  if(!r.ok){if(!r.cancelled)alertDlg("Impossibile leggere il file.\n\n"+r.error);return;}
  let s;try{s=parsePlan(r.text);}catch(e){alertDlg("«"+(r.name||"file")+"» non contiene una pianificazione valida: "+e.message);return;}
  if(state&&!(await confirmDlg("Sostituire i dati del telefono con «"+(r.name||"file")+"»?\n\nUna copia dei dati attuali resta in «Versioni locali».","Importa")))return;
  const first=!state;
  await applyLoaded(s,"prima dell'importazione");
  if(!first)changed();
  toast("Importato «"+(r.name||"file")+"»");
}

/* ======================================================================
   Menu, settimane, versioni locali
   ====================================================================== */
function openMenu(){
  const it=(id,ic,a,b)=>`<button class="opt" id="${id}"><span class="ic">${ic}</span><span class="mid"><span class="a">${a}</span>${b?`<span class="b">${b}</span>`:""}</span></button>`;
  openSheet("Menu",`<div class="opts menu">
    ${it("mBackup","☁️","Backup e ripristino",hasTarget()?"«"+escapeHtml(Sync.info.fileName)+"» · "+escapeHtml(fmtWhen(Sync.info.lastBackup)):"Scegli la cartella del backup")}
    ${it("mXlsx","📊","Esporta Excel","tutte le settimane + griglia della settimana")}
    ${it("mCsv","🧾","Esporta CSV","settimana "+weekNum(parseD(cur().monday)))}
    ${it("mPrint","🖨️","Stampa il poster","A3, settimana "+weekNum(parseD(cur().monday)))}
    ${it("mJson","💾","Esporta una copia (.json)","da inviare o conservare")}
    ${it("mImport","📥","Importa da file (.json)","es. il file scaricato con «Salva» dallo strumento web")}
    ${it("mSnaps","🕘","Versioni locali","copie automatiche sul telefono")}
    ${it("mReparto","🏷️","Nome del reparto",escapeHtml(state.reparto||""))}
    ${it("mReset","↺","Carica i dati d'esempio","sostituisce i dati attuali")}
    ${it("mInfo","ⓘ","Informazioni","")}
  </div>`,()=>{
    const on=(id,f)=>$(id).onclick=()=>{closeSheet();f();};
    on("mBackup",openBackupSheet);on("mXlsx",exportXlsx);on("mCsv",exportCsv);on("mPrint",()=>pdfAction("print"));
    on("mJson",exportJson);on("mImport",importJson);on("mSnaps",openSnaps);on("mInfo",openInfo);
    on("mReparto",async()=>{const v=await promptDlg("Nome del reparto",state.reparto||"");if(v===null)return;state.reparto=v.trim()||"Segnalamento";changed();renderHeader();});
    on("mReset",async()=>{if(!(await confirmDlg("Caricare i dati d'esempio? I dati attuali vengono sostituiti (una copia resta in «Versioni locali»).","Carica esempio",true)))return;
      await applyLoaded(seed(),"prima dei dati d'esempio");changed();});
  });
}
$("btnMenu").addEventListener("click",openMenu);

async function openSnaps(){
  const r=await Native.call("snap.list");const items=(r.ok&&r.items)||[];
  const h=items.length?`<p class="ssub">Copie create automaticamente (una al giorno e prima di ogni ripristino). Tocca per tornare a quella versione.</p><div class="opts">`+items.map((s,i)=>`<button class="opt" data-i="${i}"><span class="sw" style="background:var(--surface-2)">🕘</span><span class="mid"><span class="a">${escapeHtml(fmtWhen(s.mod))}</span><span class="b">${escapeHtml(s.reason)} · ${fmtSize(s.size)}</span></span></button>`).join("")+`</div>`
    :`<div class="empty">Nessuna copia ancora. L'app ne crea una al giorno e prima di ogni ripristino.</div>`;
  openSheet("Versioni locali",h,b=>b.querySelectorAll(".opt").forEach(o=>o.onclick=async()=>{
    const s=items[+o.dataset.i];if(!(await confirmDlg("Tornare alla versione del "+fmtWhen(s.mod)+"?\n\nI dati attuali diventano a loro volta una copia.","Ripristina")))return;
    const t=await Native.call("snap.read",{id:s.id});if(!t.ok){alertDlg(t.error);return;}
    let st;try{st=parsePlan(t.text);}catch(e){alertDlg("Copia non leggibile: "+e.message);return;}
    closeSheet();await applyLoaded(st,"prima del ritorno a versione");changed();toast("Versione ripristinata");}));
}
async function openInfo(){
  const r=await Native.call("app.info");
  openSheet("Informazioni",`<div class="infobox"><b>Pianificatore risorse</b> · versione ${escapeHtml(r.version||"")}<br>Android ${escapeHtml(r.android||"")}</div>
  <p class="hint" style="margin-top:12px">I dati sono salvati nella memoria interna dell'app ad ogni modifica, e funzionano senza connessione. Il backup scrive lo stesso file JSON dello strumento web, nella cartella o nel file che scegli.<br><br>
  Disinstallare l'app cancella i dati sul telefono: tieni attivo il backup.</p>
  <p class="hint">Librerie incluse: SheetJS/xlsx-js-style (Apache 2.0), jsPDF (MIT). Caratteri: Inter, Space Grotesk, IBM Plex Mono (SIL OFL).</p>`);
}

function openWeekSheet(){
  const rows=state.weeks.map((w,i)=>{let gu=0;state.tecnici.forEach(t=>{gu+=wdays(t.id,w).n;});
    return `<button class="opt${i===state.current?' cur':''}" data-i="${i}"><span class="sw" style="background:${i===state.current?'var(--accent)':'var(--surface-2)'};color:${i===state.current?'#fff':'var(--ink-2)'}">${weekNum(parseD(w.monday))}</span><span class="mid"><span class="a">Settimana ${weekNum(parseD(w.monday))}</span><span class="b">${escapeHtml(weekRangeShort(w))} ${parseD(w.monday).getFullYear()} · ${w.squadre.length} squadre</span></span><span class="r">${gu} g-u</span></button>`;}).join("");
  openSheet("Settimane",`<div class="opts">${rows}</div>
    <div class="actrow"><button class="btn primary" id="wsAdd">+ Settimana successiva</button><button class="btn" id="wsAddAt">+ Settimana in data…</button></div>
    <div class="sdiv"></div>
    <div class="form">
      <label class="fld"><span>Lunedì della settimana ${weekNum(parseD(cur().monday))}</span><input type="date" id="wsMon" value="${cur().monday}"></label>
      <label class="switch"><input type="checkbox" id="wsWknd" ${cur().weekend?"checked":""}><span class="sl"></span><span class="lb">Sabato e domenica lavorativi</span></label>
    </div>
    <button class="btn danger block" id="wsDel" ${state.weeks.length<=1?"disabled":""}>Elimina la settimana ${weekNum(parseD(cur().monday))}</button>`,b=>{
    b.querySelectorAll(".opt").forEach(o=>o.onclick=()=>{state.current=+o.dataset.i;closeSheet();changed({localOnly:true});renderAll();});
    $("wsAdd").onclick=()=>{const last=state.weeks[state.weeks.length-1];const r=addWeekAfterLast();closeSheet();changed();renderAll();
      toast("Settimana "+weekNum(parseD(cur().monday))+" creata: ereditate "+(r.count||0)+" squadre dalla settimana "+weekNum(parseD(last.monday))+".");};
    $("wsAddAt").onclick=async()=>{const v=await promptDlg("Data (qualsiasi giorno della settimana, gg/mm/aaaa)",dmStr(new Date())+"/"+new Date().getFullYear(),"Crea");if(!v)return;
      const d=parseItDate(v);if(!d){alertDlg("Data non valida. Usa il formato gg/mm/aaaa.");return;}
      const r=addWeekAt(fmtISO(mondayOf(d)));closeSheet();changed();renderAll();toast(r.created?"Settimana "+weekNum(mondayOf(d))+" creata":"La settimana esisteva già");};
    $("wsMon").onchange=function(){if(!this.value)return;if(!setWeekMonday(this.value)){alertDlg("Esiste già una settimana con quel lunedì.");this.value=cur().monday;return;}changed();renderAll();openWeekSheet();};
    $("wsWknd").onchange=function(){cur().weekend=this.checked;UI.day=null;changed();renderAll();};
    $("wsDel").onclick=async()=>{if(!(await confirmDlg("Eliminare la settimana "+weekNum(parseD(cur().monday))+" con tutte le sue assegnazioni?","Elimina",true)))return;deleteCurrentWeek();closeSheet();changed();renderAll();};
  });
}
function parseItDate(s){const m=String(s).trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);if(m){let y=+m[3];if(y<100)y+=2000;const d=new Date(y,+m[2]-1,+m[1]);return isNaN(d)||d.getDate()!==+m[1]?null:d;}
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return parseD(s);return null;}
$("wkPick").addEventListener("click",openWeekSheet);
$("wkPrev").addEventListener("click",()=>{if(state.current>0){state.current--;UI.day=null;changed({localOnly:true});renderAll();}});
$("wkNext").addEventListener("click",()=>{if(state.current<state.weeks.length-1){state.current++;UI.day=null;changed({localOnly:true});renderAll();}});

/* ======================================================================
   Navigazione
   ====================================================================== */
function showView(v){
  UI.view=v;
  document.querySelectorAll(".view").forEach(s=>s.hidden=s.id!=="view-"+v);
  document.querySelectorAll("#bottomnav button").forEach(b=>b.classList.toggle("on",b.dataset.view===v));
  if(v!=="lavagna")UI.brush=null;
  renderAll();
}
document.querySelectorAll("#bottomnav button").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
function renderHeader(){
  $("viewTitle").textContent=VIEW_TITLES[UI.view];
  const w=cur(),m=parseD(w.monday);
  $("viewSub").textContent=(state.reparto||"Segnalamento")+" · "+state.tecnici.length+" tecnici";
  const showWeek=UI.view==="lavagna"||UI.view==="poster"||(UI.view==="anagrafica"&&UI.anaMode==="squadre");
  $("weekBar").hidden=!showWeek;
  $("wkNum").textContent="Sett. "+weekNum(m);
  $("wkRange").textContent=weekRangeShort(w)+" "+addDays(m,6).getFullYear()+" · "+(state.current+1)+"/"+state.weeks.length;
  $("wkPrev").disabled=state.current===0;$("wkNext").disabled=state.current===state.weeks.length-1;
  $("brushbar").hidden=!(UI.view==="lavagna"&&UI.lavMode==="grid");
  const fab=UI.view==="impegni"||UI.view==="anagrafica";$("fab").hidden=!fab;
}
function renderAll(){
  if(!state)return;
  renderHeader();
  switch(UI.view){
    case "lavagna":renderLavagna();break;
    case "impegni":renderGantt();renderImpList();break;
    case "panoramica":renderPano();break;
    case "anagrafica":renderAnagrafica();break;
    case "poster":syncPosterInputs();renderPoster();break;
  }
}
function jumpToToday(){const m=fmtISO(mondayOf(new Date()));const i=state.weeks.findIndex(w=>w.monday===m);if(i>=0)state.current=i;}

/* ======================================================================
   LAVAGNA
   ====================================================================== */
document.querySelectorAll("#lavSeg button").forEach(b=>b.addEventListener("click",()=>{UI.lavMode=b.dataset.m;saveUiPrefs();if(UI.lavMode!=="grid")UI.brush=null;renderHeader();renderLavagna();}));
function renderLavagna(){
  document.querySelectorAll("#lavSeg button").forEach(b=>b.classList.toggle("on",b.dataset.m===UI.lavMode));
  ["grid","day","sum"].forEach(m=>$("lav-"+m).hidden=m!==UI.lavMode);
  if(UI.lavMode==="grid"){renderBrush();renderBoard();}
  else if(UI.lavMode==="day")renderDay();
  else renderSummary();
}
function cellLook(v,w){
  if(!v)return{cls:"",style:"",html:""};
  if(v==="-")return{cls:"rest",style:"",html:"<span>–</span>"};
  if(isAlt(v))return{cls:"alt",style:"",html:`<span class="altx">${escapeHtml(altText(v))}</span>`};
  const c=colorOf(v,w),s=squadById(v,w);
  return{cls:"",style:`background:${c.bg};color:${c.ink}`,html:`<span>${escapeHtml(v)}</span>`+(s&&s.label?`<span class="sub">${escapeHtml(s.label)}</span>`:"")};
}
function techMeta(t){return [t.ruolo,`<span class="val">v${t.valore}</span>`,(t.comp||[]).join(" ")||"—"].join(" · ");}
function renderBoard(){
  const w=cur(),days=activeDays(w),tb=$("board");const todayISO=fmtISO(new Date());
  tb.style.minWidth=`calc(var(--namew) + ${days.length*46}px)`;
  let h=`<colgroup><col class="cname">${days.map(()=>"<col>").join("")}</colgroup><thead><tr><th class="tname">Tecnico</th>`;
  days.forEach((d,i)=>{const dt=dayDate(w,i);h+=`<th class="${i>4?'weekend':''} ${fmtISO(dt)===todayISO?'today':''}"><span class="dn">${d}</span><span class="dd">${dmStr(dt)}</span></th>`;});
  h+="</tr></thead><tbody>";
  const techs=techsSorted();
  if(!techs.length)h+=`<tr class="emptyrow"><td colspan="${days.length+1}">Nessun tecnico. Aggiungili da <b>Anagrafica → Tecnici</b>.</td></tr>`;
  techs.forEach(t=>{
    h+=`<tr><td class="tname"><button class="tcell" data-tech="${escapeHtml(t.id)}"><span class="nm">${escapeHtml(t.nome)}</span><span class="meta">${techMeta(t)}</span></button></td>`;
    days.forEach((d,i)=>{const L=cellLook(w.ass[t.id]?.[d]||null,w);
      h+=`<td class="dcell ${i>4?'weekend':''}"><button class="daycell ${L.cls}" style="${L.style}" data-t="${escapeHtml(t.id)}" data-d="${d}">${L.html}</button></td>`;});
    h+="</tr>";});
  if((state.quadri||[]).length){
    h+=`<tr class="qsep"><td class="tname">QUADRI</td><td colspan="${days.length}">👁 = giorno visibile nel poster</td></tr>`;
    quadriSorted().forEach(q=>{
      h+=`<tr class="qrow"><td class="tname"><button class="tcell" data-quad="${escapeHtml(q.id)}"><span class="nm">${escapeHtml(q.nome)}</span><span class="meta">${escapeHtml(q.matricola||"quadro")}</span></button></td>`;
      days.forEach((d,i)=>{const v=qAss(q.id,d,w);const L=cellLook(v,w);
        const eye=isSquadVal(v)?`<span class="eye${qShown(q.id,d,w)?'':' off'}" data-eq="${escapeHtml(q.id)}" data-ed="${d}">👁</span>`:"";
        h+=`<td class="dcell ${i>4?'weekend':''}"><button class="daycell ${L.cls}" style="${L.style}" data-q="${escapeHtml(q.id)}" data-d="${d}">${L.html}</button>${eye}</td>`;});
      h+="</tr>";});
  }
  tb.innerHTML=h+"</tbody>";
}
$("board").addEventListener("click",async e=>{
  const eye=e.target.closest(".eye");
  if(eye){toggleEye(eye.dataset.eq,eye.dataset.ed);changed();renderBoard();toast(qShown(eye.dataset.eq,eye.dataset.ed)?"Visibile nel poster":"Nascosto nel poster");return;}
  const tc=e.target.closest(".tcell");
  if(tc){if(tc.dataset.tech)openTechEditor(tc.dataset.tech);else if(tc.dataset.quad)openQuadEditor(tc.dataset.quad);return;}
  const cell=e.target.closest(".daycell");if(!cell)return;
  const d=cell.dataset.d;
  if(!UI.brush){openCellPicker(cell.dataset.q?"q":"t",cell.dataset.q||cell.dataset.t,d);return;}
  if(cell.dataset.q){
    const q=cell.dataset.q;
    if(UI.brush==="ALT"){const c=qAss(q,d);const t=await promptDlg("Attività del quadro (non compare mai nel poster):",isAlt(c)?altText(c):"");if(t===null)return;assignQuad(q,d,t.trim()?"ALT:"+t.trim():null);}
    else toggleQuadBrush(q,d,UI.brush);
  }else{
    if(UI.brush==="ALT"){toast("«Altro…» è riservato alle righe dei quadri.");return;}
    toggleTech(cell.dataset.t,d,UI.brush);
  }
  changed();renderBoard();
  const sel=`.daycell[data-${cell.dataset.q?'q':'t'}="${CSS.escape(cell.dataset.q||cell.dataset.t)}"][data-d="${d}"]`;const nc=$("board").querySelector(sel);if(nc)nc.classList.add("flash");
});
function renderBrush(){
  const bar=$("brushbar");const w=cur();
  let h=`<button class="chip lead${UI.brush===null?' sel':''}" data-b="">✋ Tocca e scegli</button>`;
  w.squadre.forEach(s=>{const c=colorOf(s.id,w);h+=`<button class="chip${UI.brush===s.id?' sel':''}" data-b="${escapeHtml(s.id)}"><span class="sw" style="background:${c.bg}"></span><span class="id">${escapeHtml(s.id)}</span>${escapeHtml(s.label||'')}</button>`;});
  h+=`<button class="chip${UI.brush==='RIP'?' sel':''}" data-b="RIP"><span class="sw" style="background:#e7e7e7;border:1px solid var(--line-2)"></span>– riposo</button>`;
  if((state.quadri||[]).length)h+=`<button class="chip${UI.brush==='ALT'?' sel':''}" data-b="ALT"><span class="sw" style="background:#efe6d8;border:1px solid var(--line-2)"></span>Altro… (quadri)</button>`;
  h+=`<button class="chip${UI.brush==='CLR'?' sel':''}" data-b="CLR"><span class="sw" style="background:var(--surface);border:1px dashed var(--line-2)"></span>svuota</button>`;
  bar.innerHTML=h;
  bar.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{const b=c.dataset.b||null;UI.brush=(UI.brush===b)?null:b;renderBrush();
    if(UI.brush&&!UI.brushTipShown){UI.brushTipShown=true;saveUiPrefs();toast("Pennello attivo: ogni cella che tocchi riceve questo valore. Ritocca la stessa cella per svuotarla.");}});
  const sel=bar.querySelector(".chip.sel");if(sel&&sel.scrollIntoView)sel.scrollIntoView({block:"nearest",inline:"nearest"});
}

/* selettore per una singola cella (tecnico o quadro × giorno) */
function openCellPicker(kind,id,d){
  const w=cur(),days=activeDays(w),di=DAYS.indexOf(d),dt=dayDate(w,di);
  const person=kind==="t"?state.tecnici.find(t=>t.id===id):(state.quadri||[]).find(q=>q.id===id);if(!person)return;
  const curV=kind==="t"?(w.ass[id]?.[d]||null):qAss(id,d,w);
  const counts={};state.tecnici.forEach(t=>{const v=w.ass[t.id]?.[d];if(v&&v!=="-")counts[v]=(counts[v]||0)+1;});
  let h=`<p class="ssub">${DAYS_LONG[di]} ${dmStr(dt)} · settimana ${weekNum(parseD(w.monday))}${kind==="q"?" · quadro":""}</p>
    <label class="switch" style="margin-top:-6px"><input type="checkbox" id="cpAll"><span class="sl"></span><span class="lb">Applica a tutti i giorni (${days[0]}–${days[days.length-1]})</span></label><div class="opts">`;
  if(!w.squadre.length)h+=`<div class="empty">Nessuna squadra in questa settimana. Creale da <b>Anagrafica → Squadre</b>.</div>`;
  w.squadre.forEach(s=>{const c=colorOf(s.id,w);let flag="";
    if(kind==="t"&&s.req)flag=(person.comp||[]).includes(s.req)?`<span class="flag ok">${escapeHtml(s.req)} ✓</span>`:`<span class="flag bad">manca ${escapeHtml(s.req)}</span>`;
    const n=counts[s.id]||0;
    h+=`<button class="opt${curV===s.id?' cur':''}" data-v="${escapeHtml(s.id)}"><span class="sw" style="background:${c.bg};color:${c.ink}">${escapeHtml(s.id)}</span><span class="mid"><span class="a">${escapeHtml(s.label||"Sq. "+s.id)} ${s.tipo==="notte"?'<span class="pill night">notte</span>':""} ${flag}</span><span class="b">${escapeHtml(s.desc||"—")}${s.fin?" · "+escapeHtml(s.fin+(s.sub||"")):""}</span></span><span class="r">${n?n+" tecn.":""}</span></button>`;});
  h+=`</div><div class="optgrid"><button class="opt${curV==="-"?' cur':''}" data-v="-"><span class="sw" style="background:#efefef;color:#9c9c9c">–</span><span class="mid"><span class="a">Riposo</span></span></button>
    <button class="opt" data-v=""><span class="sw" style="background:var(--surface);border:1px dashed var(--line-2)"></span><span class="mid"><span class="a">Svuota</span></span></button></div>`;
  if(kind==="q"){
    h+=`<div class="sdiv"></div><div class="form"><label class="fld"><span>Altra attività del quadro (non compare nel poster)</span><input id="cpAlt" value="${escapeHtml(isAlt(curV)?altText(curV):"")}" placeholder="es. Riunione, Ufficio, Corso…"></label></div><button class="btn block" id="cpAltOk">Imposta «Altro»</button>`;
    if(isSquadVal(curV))h+=`<label class="switch" style="margin-top:8px"><input type="checkbox" id="cpEye" ${qShown(id,d,w)?"checked":""}><span class="sl"></span><span class="lb">Visibile nel poster (supporto alla squadra ${escapeHtml(curV)})</span></label>`;
  }
  openSheet(person.nome,h,b=>{
    const apply=v=>{const all=$("cpAll").checked;const list=all?days:[d];
      list.forEach(dd=>{if(kind==="t"){w.ass[id]=w.ass[id]||{};w.ass[id][dd]=v||null;}else assignQuad(id,dd,v||null);});
      closeSheet();changed();renderLavagna();};
    b.querySelectorAll(".opt[data-v]").forEach(o=>o.onclick=()=>apply(o.dataset.v));
    if(kind==="q"){$("cpAltOk").onclick=()=>{const t=$("cpAlt").value.trim();apply(t?"ALT:"+t:"");};
      const e=$("cpEye");if(e)e.onchange=()=>{toggleEye(id,d);changed();renderLavagna();};}
  });
}

/* --- vista per giorno --- */
function renderDay(){
  const w=cur(),days=activeDays(w);const todayISO=fmtISO(new Date());
  if(!UI.day||!days.includes(UI.day)){UI.day=days.find((d,i)=>fmtISO(dayDate(w,i))===todayISO)||days[0];}
  $("dayChips").innerHTML=days.map((d,i)=>{let n=0;state.tecnici.forEach(t=>{const v=w.ass[t.id]?.[d];if(v&&v!=="-")n++;});
    return `<button class="dchip${UI.day===d?' on':''}" data-d="${d}"><b>${d}</b><span>${dmStr(dayDate(w,i))}</span><i>${n}/${state.tecnici.length}</i></button>`;}).join("");
  $("dayChips").querySelectorAll(".dchip").forEach(c=>c.onclick=()=>{UI.day=c.dataset.d;renderDay();});
  const d=UI.day;const groups=squadsOfDay(d,w);
  let h=`<div class="secthead"><h3 class="sect">Squadre del giorno</h3><span class="sub">${groups.length} attive</span></div>`;
  if(!groups.length)h+=`<div class="empty">Nessuna squadra assegnata in questo giorno.</div>`;
  groups.forEach(g=>{const s=g.s;let flags="";
    if(g.solo)flags+='<span class="flag warn">solo 1</span>';if(s.req&&!g.hasComp)flags+=`<span class="flag bad">manca ${escapeHtml(s.req)}</span>`;if(!g.solo&&g.hasComp)flags+='<span class="flag ok">ok</span>';
    h+=`<div class="squadcard" style="border-left-color:${s.tipo==='notte'?g.color.bg:g.color.ink}"><div class="t"><span class="id">${escapeHtml(s.id)}</span> ${escapeHtml(s.label||'')} ${s.tipo==="notte"?'<span class="pill night">notte</span>':""} ${flags}</div>
      <div class="act">${escapeHtml((s.fin||"")+(s.sub||""))}${s.fin?" · ":""}${escapeHtml(s.desc||'—')}</div>
      <div class="st"><span>${g.members.length} tecnici</span><span>valore ⌀ ${g.avg}</span><span>${escapeHtml(g.mix)}</span></div>
      <div class="mem">${g.members.map(m=>`<span class="${s.req&&(m.comp||[]).includes(s.req)?'c':''}">${escapeHtml(m.nome)}</span>`).join("")}</div>
      ${g.sup.length?`<div class="sup">+ supporto: ${g.sup.map(q=>escapeHtml(q.nome)+(qShown(q.id,d,w)?" 👁":"")).join(", ")}</div>`:""}</div>`;});
  h+=`<div class="secthead"><h3 class="sect">Tecnici</h3><span class="sub">tocca per assegnare</span></div><div class="list">`;
  const techs=techsSorted();
  if(!techs.length)h+=`<div class="empty">Nessun tecnico in anagrafica.</div>`;
  techs.forEach(t=>{const v=w.ass[t.id]?.[d]||null;h+=dayRow("t",t,v,t.ruolo+" · v"+t.valore+" · "+((t.comp||[]).join(" ")||"—"),w);});
  if((state.quadri||[]).length){h+=`</div><div class="secthead"><h3 class="sect">Quadri</h3></div><div class="list">`;
    quadriSorted().forEach(q=>{h+=dayRow("q",q,qAss(q.id,d,w),q.matricola||"quadro",w);});}
  h+="</div>";
  $("dayBody").innerHTML=h;
  $("dayBody").querySelectorAll(".row[data-k]").forEach(r=>r.onclick=()=>openCellPicker(r.dataset.k,r.dataset.id,d));
}
function dayRow(k,p,v,meta,w){
  let asg;
  if(!v)asg=`<span class="asg">+</span>`;
  else if(v==="-")asg=`<span class="asg set" style="background:#efefef;color:#9c9c9c">–</span>`;
  else if(isAlt(v))asg=`<span class="asg set" style="background:#efe6d8;color:#6b5636;font-family:var(--sans);font-size:11px;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;line-height:40px">${escapeHtml(altText(v))}</span>`;
  else{const c=colorOf(v,w),s=squadById(v,w);asg=`<span class="asg set" style="background:${c.bg};color:${c.ink}">${escapeHtml(v)}${s&&s.label?`<small>${escapeHtml(s.label)}</small>`:""}</span>`;}
  return `<button class="row" data-k="${k}" data-id="${escapeHtml(p.id)}"><span class="mid"><span class="l1">${escapeHtml(p.nome)}</span><span class="l2">${escapeHtml(meta)}</span></span><span class="end">${asg}</span></button>`;
}

/* --- riepilogo --- */
function renderSummary(){
  const k=weekKpis();
  const K=[["Ore totali",k.ore.toFixed(0),"h"],["Giorni-uomo",k.gu,""],["Turni notte",k.notti,""],["Tecnici scoperti",k.scoperti,"/"+k.tot,k.scoperti>0],["Squadre da rivedere",k.incompl,"",k.incompl>0]];
  $("kpis").innerHTML=K.map(x=>`<div class="kpi${x[3]?' bad':''}"><div class="k">${x[0]}</div><div class="v">${x[1]}<small> ${x[2]}</small></div></div>`).join("");
  const max=activeDays().length;
  $("loadpanel").innerHTML=techsSorted().map(t=>{const {n,nt}=workedDays(t.id);
    return `<div class="loadrow"><span class="nm">${escapeHtml(t.nome)}</span><span class="bar"><span style="width:${n/max*100}%;background:${loadColor(n)}"></span></span><span class="num">${n}g·${(n*ORE_G).toFixed(1)}h${nt?" ·"+nt+"🌙":""}</span></div>`;}).join("")||`<div class="hint">Nessun tecnico.</div>`;
}

/* ======================================================================
   ORIZZONTE
   ====================================================================== */
function renderPano(){
  const weeks=state.weeks;
  let h="<thead><tr><th class='name'>Tecnico</th>";
  weeks.forEach((w,i)=>{h+=`<th class="wkh ${i===state.current?'curwk':''}" data-w="${i}">Sett. ${weekNum(parseD(w.monday))}<br><span style="font-weight:400;color:var(--ink-3);font-size:10.5px">${dmStr(parseD(w.monday))}</span></th>`;});
  h+="<th class='tot'>Tot ore</th></tr></thead><tbody>";
  techsSorted().forEach(t=>{
    h+=`<tr><td class="name">${escapeHtml(t.nome)} <span style="color:var(--ink-3);font-size:10.5px">${escapeHtml(t.ruolo)}·v${t.valore}</span></td>`;let tot=0;
    weeks.forEach((w,i)=>{const {n,nt}=wdays(t.id,w);tot+=n*ORE_G;
      const col=n===0?"#eef1f4":n<3?"#fbeedd":n<=5?"#e2f1e8":"#f8e3e3";const ink=n===0?"#b4b2a9":n<3?"#8a5a15":n<=5?"#2f7d4f":"#b03636";
      h+=`<td><span class="pcell" data-w="${i}" style="background:${col};color:${ink}">${n?n+"g":"–"}${nt?`<span class="moon">${nt}🌙</span>`:""}</span></td>`;});
    h+=`<td class="tot">${tot.toFixed(0)}</td></tr>`;});
  h+="<tr class='sumrow'><td class='name'>Ore-uomo</td>";let gtot=0;
  weeks.forEach(w=>{let o=0;state.tecnici.forEach(t=>{o+=wdays(t.id,w).n*ORE_G;});gtot+=o;h+=`<td>${o.toFixed(0)}</td>`;});
  h+=`<td class="tot">${gtot.toFixed(0)}</td></tr><tr class='sumrow'><td class='name'>Turni notte</td>`;let ntot=0;
  weeks.forEach(w=>{let x=0;state.tecnici.forEach(t=>{x+=wdays(t.id,w).nt;});ntot+=x;h+=`<td>${x}</td>`;});
  h+=`<td class="tot">${ntot}</td></tr>`;
  const tbl=$("panoLoad");tbl.innerHTML=h+"</tbody>";
  tbl.querySelectorAll("[data-w]").forEach(el=>el.onclick=()=>{state.current=+el.dataset.w;changed({localOnly:true});showView("lavagna");});
  const fins={};
  weeks.forEach((w,wi)=>{state.tecnici.forEach(t=>{activeDays(w).forEach(d=>{const id=w.ass[t.id]?.[d];if(!id)return;const s=squadById(id,w);if(!s||!s.fin)return;fins[s.fin]=fins[s.fin]||{desc:s.desc,byW:{}};fins[s.fin].byW[wi]=(fins[s.fin].byW[wi]||0)+ORE_G;});});});
  let f="<thead><tr><th class='name'>Finanziamento</th>";weeks.forEach(w=>{f+=`<th>Sett. ${weekNum(parseD(w.monday))}</th>`;});f+="<th class='tot'>Tot</th></tr></thead><tbody>";
  const keys=Object.keys(fins).sort();
  if(!keys.length)f+=`<tr><td class="name" colspan="${weeks.length+2}" style="color:var(--ink-3)">Nessuna assegnazione.</td></tr>`;
  keys.forEach(k=>{let tot=0;f+=`<tr><td class="name"><span style="font-family:var(--mono)">${escapeHtml(k)}</span> <span style="color:var(--ink-3);font-size:10.5px">${escapeHtml(fins[k].desc||'')}</span></td>`;
    weeks.forEach((w,wi)=>{const v=fins[k].byW[wi]||0;tot+=v;f+=`<td>${v?v.toFixed(0):"–"}</td>`;});f+=`<td class="tot">${tot.toFixed(0)}</td></tr>`;});
  $("panoFin").innerHTML=f+"</tbody>";
}

/* ======================================================================
   IMPEGNI
   ====================================================================== */
function impDays(){const start=impStart||mondayOf(new Date());const nW=+((state.impView&&state.impView.weeks)||8);const days=[];for(let i=0;i<nW*7;i++)days.push(addDays(start,i));return{start,nW,days};}
function impCellParts(im,iso,f){
  const v=(im.giorni||{})[iso]||"";const c=impColorOf(im);const tent=im.stato!=="confermato";
  const cls=["dc"];if(f.we)cls.push("we");if(f.sun)cls.push("wkend");if(f.past)cls.push("past");if(f.today)cls.push("today");
  let style="",inner="";const imgs=[];
  if(v==="G"){style=`background-color:${c.bg};color:${c.ink}`;inner="G";}
  else if(v==="N"){style=`background-color:${c.ink};color:#fff`;inner="N";}
  else if(v==="GN"){style=`background-color:${c.ink};color:#fff`;inner=`<span class="gl" style="color:${c.ink}">G</span><span class="nl">N</span>`;}
  if(v&&tent)imgs.push("repeating-linear-gradient(45deg,rgba(255,255,255,.34) 0 3px,transparent 3px 6px)");
  if(v==="GN")imgs.push(`linear-gradient(135deg,${c.bg} 50%,${c.ink} 50%)`);
  if(imgs.length)style+=`;background-image:${imgs.join(",")}`;
  return {cls:cls.join(" "),style,inner};
}
function impCell(im,iso,f){const p=impCellParts(im,iso,f);
  return `<td class="${p.cls}" style="${p.style}" data-id="${escapeHtml(im.id)}" data-d="${iso}" data-f="${[f.we?1:0,f.sun?1:0,f.past?1:0,f.today?1:0].join('')}">${p.inner}</td>`;}
function impRepaint(td,im){const fl=td.dataset.f||"0000";const p=impCellParts(im,td.dataset.d,{we:fl[0]==="1",sun:fl[1]==="1",past:fl[2]==="1",today:fl[3]==="1"});
  td.className=p.cls;td.setAttribute("style",p.style);td.innerHTML=p.inner;}
function renderGantt(){
  const tbl=$("ganttTable");const {start,nW,days}=impDays();const todayISO=fmtISO(new Date());const curMon=fmtISO(mondayOf(new Date()));
  const cap=state.impCap||{g:0,n:0};const inclPrev=!(state.impView&&state.impView.prev===false);
  const imps=state.impegni||[];const counted=imps.filter(im=>inclPrev||im.stato==="confermato");
  const last=days[days.length-1];
  $("impRange").textContent="Sett. "+weekNum(start)+"–"+weekNum(last)+" · dal "+dmStr(start)+" al "+dmStr(last)+"/"+last.getFullYear();
  tbl.classList.toggle("paint",UI.impPaint);$("impPaint").classList.toggle("on",UI.impPaint);
  $("impHint").textContent=UI.impPaint?"Modalità trascina: tocca una cella e scorri il dito sulla riga per ripetere il valore. Per scorrere la griglia usa i nomi o le intestazioni.":"Tocca: vuoto → G → N → G+N · tieni premuto: svuota · tocca il nome per modificare";
  let h1="<thead><tr><th class='name' rowspan='2'>Impegno</th>",h2="<tr>";
  for(let w=0;w<nW;w++){
    const wm=days[w*7],iso=fmtISO(wm),wi=state.weeks.findIndex(x=>x.monday===iso);
    let g=0,n=0;counted.forEach(im=>{for(let k=0;k<7;k++){const v=(im.giorni||{})[fmtISO(days[w*7+k])];if(v){if(v.indexOf("G")>=0)g+=(+im.sqT||1);if(v.indexOf("N")>=0)n+=(+im.sqT||1);}}});
    const cls=["gwk"];if(wi>=0)cls.push("inlav");if(iso===curMon)cls.push("curwk");
    h1+=`<th class="${cls.join(' ')}" colspan="7" data-wi="${wi}" data-wm="${iso}"><span class="wn">Sett. ${weekNum(wm)}</span><span class="ws">${dmStr(wm)} · ${(g||n)?g+"G "+n+"N":"—"}</span></th>`;
    for(let k=0;k<7;k++){const d=days[w*7+k],di=fmtISO(d);const c=["dh"];if(k>4)c.push("we");if(k===6)c.push("wkend");if(di===todayISO)c.push("today");
      h2+=`<th class="${c.join(' ')}"><b>${"LMMGVSD"[k]}</b>${d.getDate()}</th>`;}
  }
  let h=h1+"</tr>"+h2+"</tr></thead><tbody>";
  if(!imps.length)h+=`<tr><td class="name" style="white-space:normal;color:var(--ink-3)">Nessun impegno: tocca + per aggiungerne uno.</td>${days.map(()=>"<td></td>").join("")}</tr>`;
  imps.forEach(im=>{const c=impColorOf(im);const st=impStats(im);
    h+=`<tr><td class="name" data-imp="${escapeHtml(im.id)}"><div class="nm"><span class="swpick" style="background:${c.ink}"></span><span class="t">${escapeHtml(im.nome||'—')}</span></div><div class="sm">${st.n}N·${st.g}G · ${im.sqT||1}sq${im.stato!=='confermato'?' · prev.':''}</div></td>`;
    days.forEach((d,i)=>{const iso=fmtISO(d),k=i%7;h+=impCell(im,iso,{we:k>4,sun:k===6,past:iso<todayISO,today:iso===todayISO});});
    h+="</tr>";});
  if(imps.length){
    [["G","Squadre giorno",+cap.g||0],["N","Squadre notte",+cap.n||0]].forEach(([t,lbl,cp],ri)=>{
      h+=`<tr class="sumrow${ri===0?' first':''}"><td class="name">${lbl}${cp?` <span style="font-weight:400;color:var(--ink-3)">/ ${cp}</span>`:""}</td>`;
      days.forEach((d,i)=>{const iso=fmtISO(d);let v=0;counted.forEach(im=>{const x=(im.giorni||{})[iso];if(x&&x.indexOf(t)>=0)v+=(+im.sqT||1);});
        const cls=[];if(i%7===6)cls.push("wkend");if(iso===todayISO)cls.push("today");
        if(cp>0)cls.push(v===0?"c-zero":v<cp?"c-free":v===cp?"c-full":"c-over");
        h+=`<td class="${cls.join(' ')}">${v||"·"}</td>`;});
      h+="</tr>";});
  }
  tbl.innerHTML=h+"</tbody>";
}
function renderImpList(){
  const imps=state.impegni||[];
  $("impList").innerHTML=imps.length?imps.map(im=>{const c=impColorOf(im);const st=impStats(im);
    const rie=st.first?`${st.n} ${st.n===1?"notte":"notti"} · ${st.g} ${st.g===1?"giorno":"giorni"} · ${dmStr(parseD(st.first))}–${dmStr(parseD(st.last))}`:"nessun giorno segnato";
    return `<button class="row" data-imp="${escapeHtml(im.id)}"><span class="sw" style="background:${c.ink};color:#fff">${im.sqT||1}</span><span class="mid"><span class="l1">${escapeHtml(im.nome||"—")}</span><span class="l2">${rie}</span><span class="l3"><span class="pill">${escapeHtml(im.tipo)}</span><span class="pill ${im.stato==="confermato"?"acc":""}">${escapeHtml(im.stato)}</span>${im.note?`<span>${escapeHtml(im.note)}</span>`:""}</span></span><span class="end">${svgChevron}</span></button>`;}).join("")
    :`<div class="empty">Nessun impegno inserito.</div>`;
  $("impList").querySelectorAll(".row").forEach(r=>r.onclick=()=>openImpEditor(r.dataset.imp));
}
(function ganttEvents(){
  const tbl=$("ganttTable");let lp=null,drag=null,suppress=false;
  const cellAt=(x,y)=>{const el=document.elementFromPoint(x,y);return el&&el.closest?el.closest("#ganttTable td.dc"):null;};
  const onMove=e=>{
    if(drag){const td=cellAt(e.clientX,e.clientY);if(!td||td.dataset.id!==drag.id)return;const im=impById(drag.id);if(!im)return;
      if(((im.giorni||{})[td.dataset.d]||"")===drag.val)return;impSetDay(im,td.dataset.d,drag.val);impRepaint(td,im);return;}
    if(lp&&(Math.abs(e.clientX-lp.x)>8||Math.abs(e.clientY-lp.y)>8)){clearTimeout(lp.t);lp=null;}
  };
  const onEnd=()=>{window.removeEventListener("pointermove",onMove);window.removeEventListener("pointerup",onEnd);window.removeEventListener("pointercancel",onEnd);
    if(lp){clearTimeout(lp.t);lp=null;}
    if(drag){drag=null;changed();renderGantt();renderImpList();}};
  tbl.addEventListener("pointerdown",e=>{
    suppress=false;
    const td=e.target.closest("td.dc");if(!td)return;const im=impById(td.dataset.id);if(!im)return;
    window.addEventListener("pointermove",onMove);window.addEventListener("pointerup",onEnd);window.addEventListener("pointercancel",onEnd);
    if(UI.impPaint){e.preventDefault();const nv=impCycle((im.giorni||{})[td.dataset.d]||"");impSetDay(im,td.dataset.d,nv);drag={id:im.id,val:nv};impRepaint(td,im);suppress=true;return;}
    lp={x:e.clientX,y:e.clientY,t:setTimeout(()=>{lp=null;suppress=true;
      if((im.giorni||{})[td.dataset.d]){impSetDay(im,td.dataset.d,"");impRepaint(td,im);changed();renderImpList();toast("Giorno svuotato");}},550)};
  });
  tbl.addEventListener("contextmenu",e=>e.preventDefault());
  tbl.addEventListener("click",async e=>{
    if(suppress){suppress=false;return;}
    const td=e.target.closest("td.dc");
    if(td){const im=impById(td.dataset.id);if(!im)return;impSetDay(im,td.dataset.d,impCycle((im.giorni||{})[td.dataset.d]||""));impRepaint(td,im);changed();renderImpList();
      clearTimeout(tbl._rt);tbl._rt=setTimeout(()=>{if(!drag)renderGantt();},900);return;}
    const nm=e.target.closest("td.name[data-imp]");if(nm){openImpEditor(nm.dataset.imp);return;}
    const th=e.target.closest("th.gwk");if(!th)return;const wi=+th.dataset.wi;
    if(wi<0){const n=weekNum(parseD(th.dataset.wm));
      if(!(await confirmDlg("La settimana "+n+" non è ancora nella Lavagna. Crearla ora (con le squadre della settimana precedente)?","Crea")))return;
      addWeekAt(th.dataset.wm);changed();showView("lavagna");toast("Settimana "+n+" creata");return;}
    state.current=wi;changed({localOnly:true});showView("lavagna");
  });
  const shift=n=>{impStart=addDays(impDays().start,n);renderGantt();};
  $("impPrev").onclick=()=>shift(-28);$("impNext").onclick=()=>shift(28);
  $("impToday").onclick=()=>{impStart=null;renderGantt();const gw=$("ganttWrap");gw.scrollLeft=0;};
  $("impPaint").onclick=()=>{UI.impPaint=!UI.impPaint;renderGantt();if(UI.impPaint)toast("Trascina attivo: scorri il dito su una riga per riempire più giorni.");};
  $("impOpts").onclick=openImpOptions;
})();
function openImpOptions(){
  const {start,nW}=impDays();const cap=state.impCap||{g:0,n:0};const inclPrev=!(state.impView&&state.impView.prev===false);
  openSheet("Opzioni griglia impegni",`<div class="form">
    <label class="fld"><span>La griglia parte dalla settimana del</span><input type="date" id="ioStart" value="${fmtISO(start)}"></label>
    <label class="fld"><span>Settimane visibili</span><select id="ioWeeks">${[4,6,8,12,16,26].map(n=>`<option${n===nW?' selected':''}>${n}</option>`).join("")}</select></label>
    <div class="fldrow">
      <label class="fld"><span>Capacità squadre · giorno</span>${stepper("ioG",cap.g||0,0,30)}</label>
      <label class="fld"><span>· notte</span>${stepper("ioN",cap.n||0,0,30)}</label>
    </div>
    <label class="switch"><input type="checkbox" id="ioPrev" ${inclPrev?"checked":""}><span class="sl"></span><span class="lb">Conta anche gli impegni «previsti»</span></label>
  </div><p class="hint">La capacità è il numero massimo di squadre che riesci a mettere in campo per turno: le righe dei totali diventano arancioni quando la raggiungi e rosse quando la superi.</p>`,b=>{
    mountSteppers(b);
    $("ioStart").onchange=function(){if(this.value){impStart=mondayOf(parseD(this.value));renderGantt();}};
    $("ioWeeks").onchange=function(){state.impView=state.impView||{};state.impView.weeks=+this.value||8;changed();renderGantt();};
    $("ioG").onchange=function(){state.impCap=state.impCap||{};state.impCap.g=Math.max(0,parseInt(this.value,10)||0);changed();renderGantt();};
    $("ioN").onchange=function(){state.impCap=state.impCap||{};state.impCap.n=Math.max(0,parseInt(this.value,10)||0);changed();renderGantt();};
    $("ioPrev").onchange=function(){state.impView=state.impView||{};state.impView.prev=this.checked;changed();renderGantt();};
  });
}
function stepper(id,v,min,max){return `<div class="stepper"><button type="button" data-st="${id}" data-dir="-1">−</button><input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${v}"><button type="button" data-st="${id}" data-dir="1">+</button></div>`;}
function mountSteppers(root){root.querySelectorAll("[data-st]").forEach(b=>b.onclick=e=>{e.preventDefault();const inp=$(b.dataset.st);const mn=+inp.min,mx=+inp.max;
  inp.value=Math.min(mx,Math.max(mn,(parseInt(inp.value,10)||0)+(+b.dataset.dir)));inp.dispatchEvent(new Event("change"));});}
function openImpEditor(id){
  const im=impById(id);if(!im)return;const st=impStats(im);
  openSheet(im.nome||"Impegno",`<div class="form">
    <label class="fld"><span>Nome impegno</span><input id="ieNome" value="${escapeHtml(im.nome||"")}" placeholder="es. Cantiere Tuscolana"></label>
    <div class="fldrow">
      <label class="fld"><span>Tipo</span><select id="ieTipo">${TIPI_IMP.map(x=>`<option${im.tipo===x?' selected':''}>${x}</option>`).join("")}</select></label>
      <label class="fld"><span>Squadre per turno</span>${stepper("ieSq",im.sqT||1,1,9)}</label>
    </div>
    <div class="fld"><span>Stato</span><div class="seg small" id="ieStato" style="margin:0"><button data-s="confermato" class="${im.stato==="confermato"?"on":""}">confermato</button><button data-s="previsto" class="${im.stato!=="confermato"?"on":""}">previsto</button></div></div>
    <label class="fld"><span>Note</span><textarea id="ieNote" rows="2" placeholder="facoltative">${escapeHtml(im.note||"")}</textarea></label>
  </div>
  <div class="infobox"><div class="k">Riepilogo</div>${st.first?`${st.n} notti · ${st.g} giorni · ${st.weeks} settimane<br>dal ${dmStr(parseD(st.first))} al ${dmStr(parseD(st.last))}/${parseD(st.last).getFullYear()}`:"Nessun giorno segnato: segnali toccando le celle della sua riga nella griglia."}</div>
  <div class="sfoot"><button class="btn danger" id="ieDel">Elimina</button><button class="btn" id="ieGo" ${st.first?"":"disabled"}>Mostra in griglia</button><button class="btn primary" id="ieOk">Fatto</button></div>`,b=>{
    mountSteppers(b);
    const up=()=>{changed();renderGantt();renderImpList();};
    $("ieNome").onchange=function(){im.nome=this.value;$("sheetTitle").textContent=im.nome||"Impegno";up();};
    $("ieTipo").onchange=function(){im.tipo=this.value;up();};
    $("ieSq").onchange=function(){im.sqT=Math.min(9,Math.max(1,parseInt(this.value,10)||1));this.value=im.sqT;up();};
    $("ieNote").onchange=function(){im.note=this.value;up();};
    $("ieStato").querySelectorAll("button").forEach(x=>x.onclick=()=>{im.stato=x.dataset.s;$("ieStato").querySelectorAll("button").forEach(y=>y.classList.toggle("on",y===x));up();});
    $("ieOk").onclick=closeSheet;
    $("ieGo").onclick=()=>{impStart=mondayOf(parseD(st.first));closeSheet();renderGantt();$("ganttWrap").scrollLeft=0;$("ganttWrap").scrollIntoView({behavior:"smooth",block:"start"});};
    $("ieDel").onclick=async()=>{if(!(await confirmDlg("Eliminare l'impegno «"+(im.nome||"senza nome")+"» e tutti i giorni segnati?","Elimina",true)))return;deleteImp(im.id);closeSheet();up();};
  });
}

/* ======================================================================
   ANAGRAFICA
   ====================================================================== */
document.querySelectorAll("#anaSeg button").forEach(b=>b.addEventListener("click",()=>{UI.anaMode=b.dataset.m;saveUiPrefs();renderHeader();renderAnagrafica();}));
function renderAnagrafica(){
  document.querySelectorAll("#anaSeg button").forEach(b=>b.classList.toggle("on",b.dataset.m===UI.anaMode));
  ["squadre","tecnici","quadri"].forEach(m=>$("ana-"+m).hidden=m!==UI.anaMode);
  if(UI.anaMode==="squadre")renderSquadList();else if(UI.anaMode==="tecnici")renderTechList();else renderQuadList();
}
function renderSquadList(){
  const w=cur();
  $("squadHint").textContent="Squadre della settimana "+weekNum(parseD(w.monday))+". Il numero è la maniglia univoca; attività e acronimo li definisci tu. Le nuove settimane ereditano queste squadre.";
  $("squadList").innerHTML=w.squadre.length?w.squadre.map(s=>{const c=colorOf(s.id,w);
    return `<button class="row" data-sq="${escapeHtml(s.id)}"><span class="sw" style="background:${c.bg};color:${c.ink}">${escapeHtml(s.id)}</span><span class="mid"><span class="l1">${escapeHtml(s.label||"Sq. "+s.id)} ${s.tipo==="notte"?'<span class="pill night">notte</span>':'<span class="pill">giorno</span>'}</span><span class="l2">${escapeHtml(s.desc||"—")}</span><span class="l3">${s.fin?`<span class="pill mono">${escapeHtml(s.fin+(s.sub||""))}</span>`:""}${s.req?`<span class="pill acc">richiede ${escapeHtml(s.req)}</span>`:""}</span></span><span class="end">${svgChevron}</span></button>`;}).join("")
    :`<div class="empty">Nessuna squadra in questa settimana.</div>`;
  $("squadList").querySelectorAll(".row").forEach(r=>r.onclick=()=>openSquadEditor(r.dataset.sq));
  $("inheritSquad").disabled=state.current<=0;
}
$("addSquadG").onclick=()=>{const s=addSquad("giorno");changed();renderAnagrafica();openSquadEditor(s.id,true);};
$("addSquadN").onclick=()=>{const s=addSquad("notte");changed();renderAnagrafica();openSquadEditor(s.id,true);};
$("inheritSquad").onclick=async()=>{
  const m=missingFromPrev();if(!m){alertDlg("Questa è la prima settimana: non c'è una settimana precedente da cui ereditare.");return;}
  if(!m.list.length){alertDlg("Nessuna novità: questa settimana ha già tutte le squadre della precedente.");return;}
  const elenco=m.list.map(s=>"· Sq. "+s.id+(s.label?" ("+s.label+")":"")+(s.desc?" — "+s.desc:"")).join("\n");
  if(!(await confirmDlg("Aggiungere "+m.list.length+" squadr"+(m.list.length===1?"a":"e")+" dalla settimana "+weekNum(parseD(m.prev.monday))+"?\n\n"+elenco+"\n\nLe squadre già presenti non vengono modificate.","Aggiungi")))return;
  inheritSquads(m.list);changed();renderAnagrafica();
};
function tagPicker(id,selected,multi){
  const tags=allTags();selected.forEach(t=>{if(t&&!tags.includes(t))tags.push(t);});
  return `<div class="tagpick" id="${id}" data-multi="${multi?1:0}">${tags.map(t=>`<button type="button" data-tag="${escapeHtml(t)}" class="${selected.includes(t)?"on":""}">${escapeHtml(t)}</button>`).join("")}<button type="button" data-add="1">+ nuova</button></div>`;
}
function mountTagPicker(id,onChange){
  const box=$(id);const multi=box.dataset.multi==="1";
  const sel=()=>[...box.querySelectorAll("button.on")].map(b=>b.dataset.tag);
  box.onclick=async e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.add){const v=await promptDlg("Nuova sigla di competenza (es. ACC)","");if(!v)return;const t=v.trim().toUpperCase();if(!t)return;
      if(!state.tags.includes(t))state.tags.push(t);
      let ex=box.querySelector(`button[data-tag="${CSS.escape(t)}"]`);
      if(!ex){ex=document.createElement("button");ex.type="button";ex.dataset.tag=t;ex.textContent=t;box.insertBefore(ex,b);}
      if(!multi)box.querySelectorAll("button.on").forEach(x=>x.classList.remove("on"));
      ex.classList.add("on");onChange(sel());return;}
    if(!multi){const was=b.classList.contains("on");box.querySelectorAll("button.on").forEach(x=>x.classList.remove("on"));if(!was)b.classList.add("on");}
    else b.classList.toggle("on");
    onChange(sel());};
}
function openSquadEditor(id,isNew){
  const w=cur();const s=squadById(id,w);if(!s)return;let curId=s.id;
  openSheet((isNew?"Nuova squadra ":"Squadra ")+s.id,`<div class="form">
    <div class="fldrow">
      <label class="fld"><span>Numero (univoco)</span><input id="seId" class="mono" value="${escapeHtml(s.id)}" autocomplete="off"></label>
      <div class="fld"><span>Turno</span><div class="seg small" id="seTipo" style="margin:0"><button data-t="giorno" class="${s.tipo!=="notte"?"on":""}">giorno</button><button data-t="notte" class="${s.tipo==="notte"?"on":""}">notte</button></div></div>
    </div>
    <label class="fld"><span>Descrizione attività</span><input id="seDesc" value="${escapeHtml(s.desc||"")}" placeholder="es. Verifiche ACC Civitavecchia"></label>
    <label class="fld"><span>Acronimo (compare nelle celle)</span><input id="seLabel" value="${escapeHtml(s.label||"")}" placeholder="es. ACC" autocapitalize="characters"></label>
    <div class="fldrow">
      <label class="fld"><span>Finanziamento</span><input id="seFin" class="mono" inputmode="numeric" value="${escapeHtml(s.fin||"")}" placeholder="100184615"></label>
      <label class="fld" style="flex:.6"><span>Sotto-op.</span><input id="seSub" class="mono" value="${escapeHtml(s.sub||"")}" placeholder="/0030"></label>
    </div>
    <div class="fld"><span>Competenza richiesta</span>${tagPicker("seReq",s.req?[s.req]:[],false)}</div>
  </div>
  <div class="sfoot"><button class="btn danger" id="seDel">Elimina</button><button class="btn primary" id="seOk">Fatto</button></div>`,()=>{
    const sq=()=>squadById(curId,w);
    const up=()=>{changed();renderAnagrafica();};
    $("seId").onchange=function(){const v=this.value.trim();if(v===curId)return;
      if(!v||w.squadre.some(x=>x.id===v)){alertDlg(v?"Esiste già una squadra con il numero "+v+".":"Il numero non può essere vuoto.");this.value=curId;return;}
      renameSquad(curId,v);curId=v;$("sheetTitle").textContent="Squadra "+v;up();};
    $("seTipo").querySelectorAll("button").forEach(x=>x.onclick=()=>{sq().tipo=x.dataset.t;$("seTipo").querySelectorAll("button").forEach(y=>y.classList.toggle("on",y===x));up();});
    [["seDesc","desc"],["seLabel","label"],["seFin","fin"],["seSub","sub"]].forEach(([el,f])=>$(el).onchange=function(){sq()[f]=this.value.trim();up();});
    mountTagPicker("seReq",sel=>{sq().req=sel[0]||"";up();});
    $("seOk").onclick=closeSheet;
    $("seDel").onclick=async()=>{if(!(await confirmDlg("Eliminare la squadra "+curId+"? Le assegnazioni collegate in questa settimana verranno svuotate.","Elimina",true)))return;deleteSquad(curId);closeSheet();up();};
  },()=>renderAll());
}
function renderTechList(){
  const q=UI.techQuery.trim().toLowerCase();
  let list=techsSorted();
  if(q)list=list.filter(t=>[t.nome,t.matricola,t.tel,t.ruolo,(t.comp||[]).join(" ")].join(" ").toLowerCase().includes(q));
  $("techList").innerHTML=list.length?list.map(t=>`<div class="row" data-t="${escapeHtml(t.id)}" role="button"><span class="sw" style="background:var(--accent-bg);color:var(--accent)">${t.valore}</span><span class="mid"><span class="l1">${escapeHtml(t.nome)}</span><span class="l2">${escapeHtml([t.ruolo,t.matricola].filter(Boolean).join(" · "))}${t.tel?" · ☎ "+escapeHtml(t.tel):""}</span><span class="l3">${(t.comp||[]).map(c=>`<span class="pill mono">${escapeHtml(c)}</span>`).join("")||"<span>nessuna competenza</span>"}</span></span><span class="end">${t.tel?`<a class="callbtn" href="tel:${escapeHtml(String(t.tel).replace(/[^\d+]/g,""))}" data-call="1" aria-label="Chiama">${svgPhone}</a>`:""}${svgChevron}</span></div>`).join("")
    :`<div class="empty">${q?"Nessun tecnico corrisponde alla ricerca.":"Nessun tecnico. Tocca + per aggiungerne uno."}</div>`;
  $("techList").querySelectorAll(".row").forEach(r=>r.onclick=e=>{if(e.target.closest("[data-call]"))return;openTechEditor(r.dataset.t);});
}
$("techSearch").addEventListener("input",function(){UI.techQuery=this.value;renderTechList();});
function openTechEditor(id,isNew){
  const t=state.tecnici.find(x=>x.id===id);if(!t)return;
  openSheet(isNew?"Nuovo tecnico":t.nome,`<div class="form">
    <label class="fld"><span>Nome</span><input id="teNome" value="${escapeHtml(t.nome)}" autocapitalize="characters"></label>
    <div class="fldrow">
      <label class="fld"><span>Matricola</span><input id="teMat" class="mono" inputmode="numeric" value="${escapeHtml(t.matricola||"")}" placeholder="800001"></label>
      <label class="fld"><span>Telefono</span><input id="teTel" class="mono" type="tel" value="${escapeHtml(t.tel||"")}" placeholder="333 1234567"></label>
    </div>
    <div class="fld"><span>Ruolo</span><div class="seg small" id="teRuolo" style="margin:0">${RUOLI.map(r=>`<button data-r="${r}" class="${t.ruolo===r?"on":""}">${r}</button>`).join("")}</div></div>
    <div class="fld"><span>Valore (1–5)</span><div class="stars" id="teVal">${[1,2,3,4,5].map(v=>`<button data-v="${v}" class="${+t.valore===v?"on":""}">${v}</button>`).join("")}</div></div>
    <div class="fld"><span>Competenze</span>${tagPicker("teComp",t.comp||[],true)}</div>
  </div>
  <div class="sfoot"><button class="btn danger" id="teDel">Elimina</button>${t.tel?`<button class="btn" id="teCall">☎ Chiama</button>`:""}<button class="btn primary" id="teOk">Fatto</button></div>`,()=>{
    const up=()=>{changed();renderAll();};
    $("teNome").onchange=function(){t.nome=this.value.trim()||t.nome;this.value=t.nome;$("sheetTitle").textContent=t.nome;up();};
    $("teMat").onchange=function(){t.matricola=this.value.trim();up();};
    $("teTel").onchange=function(){t.tel=this.value.trim();up();};
    $("teRuolo").querySelectorAll("button").forEach(x=>x.onclick=()=>{t.ruolo=x.dataset.r;$("teRuolo").querySelectorAll("button").forEach(y=>y.classList.toggle("on",y===x));up();});
    $("teVal").querySelectorAll("button").forEach(x=>x.onclick=()=>{t.valore=+x.dataset.v;$("teVal").querySelectorAll("button").forEach(y=>y.classList.toggle("on",y===x));up();});
    mountTagPicker("teComp",sel=>{t.comp=sel;up();});
    $("teOk").onclick=closeSheet;
    if($("teCall"))$("teCall").onclick=()=>Native.call("app.open",{url:"tel:"+String(t.tel).replace(/[^\d+]/g,"")});
    $("teDel").onclick=async()=>{if(!(await confirmDlg("Eliminare "+t.nome+"? Le sue assegnazioni in tutte le settimane verranno rimosse.","Elimina",true)))return;deleteTech(t.id);closeSheet();up();};
    if(isNew)setTimeout(()=>{$("teNome").focus();$("teNome").select();},120);
  });
}
function renderQuadList(){
  const list=quadriSorted();
  $("quadList").innerHTML=list.length?list.map(q=>`<button class="row" data-q="${escapeHtml(q.id)}"><span class="sw" style="background:#f0eee9;color:var(--ink-2)">Q</span><span class="mid"><span class="l1">${escapeHtml(q.nome)}</span><span class="l2">${escapeHtml(q.matricola||"—")}</span></span><span class="end">${svgChevron}</span></button>`).join("")
    :`<div class="empty">Nessun quadro inserito. Tocca + per aggiungerne uno.</div>`;
  $("quadList").querySelectorAll(".row").forEach(r=>r.onclick=()=>openQuadEditor(r.dataset.q));
}
function openQuadEditor(id,isNew){
  const q=(state.quadri||[]).find(x=>x.id===id);if(!q)return;
  openSheet(isNew?"Nuovo quadro":q.nome,`<div class="form">
    <label class="fld"><span>Nome</span><input id="qeNome" value="${escapeHtml(q.nome||"")}" autocapitalize="characters"></label>
    <label class="fld"><span>Matricola</span><input id="qeMat" class="mono" inputmode="numeric" value="${escapeHtml(q.matricola||"")}" placeholder="700001"></label>
  </div><div class="sfoot"><button class="btn danger" id="qeDel">Elimina</button><button class="btn primary" id="qeOk">Fatto</button></div>`,()=>{
    const up=()=>{changed();renderAll();};
    $("qeNome").onchange=function(){q.nome=this.value.trim()||q.nome;this.value=q.nome;$("sheetTitle").textContent=q.nome;up();};
    $("qeMat").onchange=function(){q.matricola=this.value.trim();up();};
    $("qeOk").onclick=closeSheet;
    $("qeDel").onclick=async()=>{if(!(await confirmDlg("Eliminare "+q.nome+"?","Elimina",true)))return;deleteQuad(q.id);closeSheet();up();};
    if(isNew)setTimeout(()=>{$("qeNome").focus();$("qeNome").select();},120);
  });
}
$("fab").addEventListener("click",()=>{
  if(UI.view==="impegni"){const im=addImp();changed();renderGantt();renderImpList();openImpEditor(im.id);setTimeout(()=>{const n=$("ieNome");if(n){n.focus();n.select();}},120);return;}
  if(UI.view!=="anagrafica")return;
  if(UI.anaMode==="squadre"){choiceDlg("Che tipo di squadra?",[{id:null,label:"Annulla"},{id:"notte",label:"Notte"},{id:"giorno",label:"Giorno",cls:"strong"}]).then(t=>{if(!t)return;const s=addSquad(t);changed();renderAnagrafica();openSquadEditor(s.id,true);});}
  else if(UI.anaMode==="tecnici"){const t=addTech();changed();renderAnagrafica();openTechEditor(t.id,true);}
  else{const q=addQuad();changed();renderAnagrafica();openQuadEditor(q.id,true);}
});

/* ======================================================================
   POSTER
   ====================================================================== */
function syncPosterInputs(){
  $("posterResp").value=state.responsabile||"";$("posterNote").value=cur().note||"";$("posterQ").checked=state.posterQuadri!==false;
  document.querySelectorAll("#posterOrient button").forEach(b=>b.classList.toggle("on",b.dataset.o===UI.posterOrient));
}
$("posterResp").addEventListener("input",function(){state.responsabile=this.value;changed();renderPoster();});
$("posterNote").addEventListener("input",function(){cur().note=this.value;changed();renderPoster();});
$("posterQ").addEventListener("change",function(){state.posterQuadri=this.checked;changed();renderPoster();});
document.querySelectorAll("#posterOrient button").forEach(b=>b.addEventListener("click",()=>{UI.posterOrient=b.dataset.o;saveUiPrefs();syncPosterInputs();renderPoster();}));
$("pdfSave").onclick=()=>pdfAction("save");$("pdfShare").onclick=()=>pdfAction("share");$("pdfPrint").onclick=()=>pdfAction("print");
$("posterBox").addEventListener("click",()=>{UI.posterZoom=!UI.posterZoom;fitPoster();});
function renderPoster(){
  const w=cur(),days=activeDays(w);const m=parseD(w.monday),end=addDays(m,6);
  const range=m.getDate()+"\u2013"+end.getDate()+" "+MESI[end.getMonth()]+" "+end.getFullYear();
  let gu=0,notti=0;state.tecnici.forEach(t=>{const {n,nt}=workedDays(t.id);gu+=n;notti+=nt;});const ore=(gu*ORE_G).toFixed(0);
  let dh="";days.forEach((d,i)=>{const dt=dayDate(w,i);dh+=`<th class="dh"><span class="dn">${d}</span><span class="dd">${dmStr(dt)}</span></th>`;});
  const cellHtml=id=>{const s=squadById(id),c=colorOf(id);return `<td class="cell" style="background:${c.bg};color:${c.ink}"><span class="sid">${escapeHtml(id)}</span>${isNight(id)?'<span class="moon">\u263e</span>':''}<span class="lab">${escapeHtml(s?.label||'')}</span></td>`;};
  let rows="";techsSorted().forEach(t=>{let cells="";days.forEach(d=>{const id=w.ass[t.id]?.[d];cells+=(!id||id==="-")?'<td class="cell empty">\u2013</td>':cellHtml(id);});
    rows+=`<tr><td class="name"><span class="nm">${escapeHtml(t.nome)}</span>${(t.matricola||t.tel)?`<span class="rv">${escapeHtml([t.matricola,t.tel?"☎ "+t.tel:""].filter(Boolean).join(" · "))}</span>`:""}</td>${cells}</tr>`;});
  if(state.posterQuadri!==false&&qHasPoster()){
    rows+=`<tr class="qposep"><td class="name">SUPPORTO QUADRI</td>${days.map(()=>'<td class="cell blank"></td>').join("")}</tr>`;
    quadriSorted().forEach(q=>{if(!days.some(d=>qShown(q.id,d)))return;
      rows+=`<tr class="qporow"><td class="name"><span class="nm">${escapeHtml(q.nome)}</span>${q.matricola?`<span class="rv">${escapeHtml(q.matricola)}</span>`:""}</td>${days.map(d=>qShown(q.id,d)?cellHtml(qAss(q.id,d)):'<td class="cell blank"></td>').join("")}</tr>`;});
  }
  const leg=w.squadre.map(s=>{const c=colorOf(s.id);return `<div class="lc"><span class="lsw" style="background:${c.bg}"></span><span class="lc-id">Sq. ${escapeHtml(s.id)}</span><span class="lc-lab">${escapeHtml(s.label||'')}${s.tipo==="notte"?' \u263e':''}</span><span class="lc-fin">${escapeHtml((s.fin||'')+(s.sub||''))}</span><span class="lc-desc">${escapeHtml(s.desc||'—')}</span></div>`;}).join("");
  const p=$("poster");p.className="poster "+UI.posterOrient;
  const mx=`<table class="mx"><thead><tr><th class="corner"></th>${dh}</tr></thead><tbody>${rows}</tbody></table>`;
  const lg=`<div class="legtitle">SQUADRE E ATTIVITÀ</div>${leg}`;
  const outer=UI.posterOrient==="landscape"?`<table class="outer"><tbody><tr><td class="leftcol">${mx}</td><td class="rightcol">${lg}</td></tr></tbody></table>`:`<div class="outer"><div class="leftcol">${mx}</div><div class="rightcol">${lg}</div></div>`;
  const resp=escapeHtml(state.responsabile||""),note=escapeHtml(w.note||"");
  p.innerHTML=`<div class="hdr"><div class="l"><div class="t">PROGRAMMA SETTIMANALE</div><div class="s">Costruzione Impianti Sistemi Tecnologici</div></div><div class="r"><div class="w">SETTIMANA ${weekNum(m)}</div><div class="d">${range}</div></div></div>${outer}
    <div class="foot"><span>${state.tecnici.length} tecnici &nbsp;·&nbsp; <b>${ore}</b> ore-uomo &nbsp;·&nbsp; <b>${notti}</b> turni notte</span><span>numero = squadra &nbsp;·&nbsp; \u263e = notte &nbsp;·&nbsp; \u2013 = riposo</span></div>
    <div class="signblock"><div class="notebox"><div class="sb-lbl">Note</div><div class="noteval">${note}</div></div><div class="signbox"><div class="sb-lbl">Il Responsabile</div>${resp?`<div class="signname">${resp}</div>`:'<div class="signspace"></div>'}<div class="signspace"></div><div class="signline"><span>Firma</span><span>Roma, ${new Date().toLocaleDateString("it-IT")}</span></div></div></div>`;
  requestAnimationFrame(fitPoster);
}
function fitPoster(){
  const box=$("posterBox"),p=$("poster");if(!box.offsetWidth)return;
  p.style.transform="none";const pw=p.offsetWidth,ph=p.offsetHeight;
  const fit=box.clientWidth/pw;const s=UI.posterZoom?Math.max(fit,0.62):fit;
  p.style.transform=`scale(${s})`;box.style.height=Math.ceil(ph*s)+"px";
  box.style.overflow=UI.posterZoom?"auto":"hidden";
  if(UI.posterZoom){box.style.height=Math.min(Math.ceil(ph*s),window.innerHeight*0.7)+"px";p.style.marginRight=(pw*s-pw)+"px";p.style.marginBottom=(ph*s-ph)+"px";}
  else{p.style.marginRight="";p.style.marginBottom="";}
}
window.addEventListener("resize",()=>{if(UI.view==="poster")fitPoster();});

/* ======================================================================
   Avvio
   ====================================================================== */
function bootUI(){
  $("welcome").hidden=true;$("app").hidden=false;
  showView(UI.view||"lavagna");
}
function showWelcome(msg){
  $("welcome").hidden=false;
  if(msg)setTimeout(()=>alertDlg(msg),200);
}
$("wFolder").onclick=()=>connectFolder();
$("wFile").onclick=()=>connectFile();
$("wSample").onclick=async()=>{state=seed();jumpToToday();await saveLocal();bootUI();toast("Dati d'esempio caricati. Quando vuoi, collega il backup dal ☁︎ in alto.");};
$("wEmpty").onclick=async()=>{state=emptyState();UI.anaMode="tecnici";await saveLocal();UI.view="anagrafica";bootUI();toast("Inizia aggiungendo i tecnici con il tasto +");};

(async function start(){
  const [ld]=await Promise.all([Native.call("state.load"),loadBackupInfo()]);
  let problem=null;
  if(ld.ok&&ld.text){try{state=migrate(JSON.parse(ld.text));Sync.lastSaved=ld.text;}catch(e){state=null;problem="L'archivio del telefono non è leggibile ("+e.message+"). Puoi ricaricare il backup o una versione locale dal menu.";}}
  if(!state){showWelcome(problem);return;}
  jumpToToday();bootUI();
  if(hasTarget()&&Sync.info.checkOnStart){
    const r=await Native.call("backup.status");
    if(r.ok&&r.changed){
      const c=await choiceDlg("Il file di backup «"+Sync.info.fileName+"» è stato modificato altrove"+(r.mod?" ("+fmtWhen(r.mod)+")":"")+" dopo l'ultima sincronizzazione.\n\nVuoi caricarlo nel telefono?",
        [{id:"keep",label:"Tieni i dati del telefono"},{id:"load",label:"Carica il file",cls:"strong"}]);
      if(c==="load")await restoreFromBackup(false);
      else{Sync.conflict=true;showConflict(true);}
    }
  }
})();
