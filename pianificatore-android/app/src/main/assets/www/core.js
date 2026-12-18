/* Pianificatore risorse — modello dati e calcoli.
   Logica e formato dati identici allo strumento web v3.9: un file JSON salvato
   dall'uno si apre nell'altro senza conversioni. */
"use strict";

const DAYS=["LUN","MAR","MER","GIO","VEN","SAB","DOM"];
const DAYS_LONG=["lunedì","martedì","mercoledì","giovedì","venerdì","sabato","domenica"];
const MESI=["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
const MESI3=["gen","feb","mar","apr","mag","giu","lug","ago","set","ott","nov","dic"];
const PALETTE=[["#dce9f7","#0c447c"],["#d7f0e6","#0f6e56"],["#fbebcf","#7a4a08"],["#e6e3fa","#3c3489"],["#e3f0d0","#3b6d11"],["#f8e2d8","#993c1d"],["#f8e0ea","#8a2a48"],["#d7eef2","#0d5a66"]];
const NIGHT=[["#26306a","#fff"],["#3a2c63","#fff"],["#1f4a5c","#fff"],["#4a2f52","#fff"],["#2c3a4d","#fff"],["#402c3a","#fff"]];
const RUOLI=["OSMI","CT","SPEC","REF"];
const TIPI_IMP=["cantiere","verifica","formazione","ferie","altro"];
const ORE_G=7.6;

let state=null;

/* ---------------- date ---------------- */
function fmtISO(d){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),day=String(d.getDate()).padStart(2,"0");return `${y}-${m}-${day}`;}
function parseD(s){const p=String(s||"").split("-");return new Date(+p[0],+p[1]-1,+p[2]);}
function weekNum(date){
  const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  const dn=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-dn+3);
  const ft=new Date(Date.UTC(d.getUTCFullYear(),0,4));
  const fdn=(ft.getUTCDay()+6)%7;ft.setUTCDate(ft.getUTCDate()-fdn+3);
  return 1+Math.round((d-ft)/604800000);
}
function mondayOf(d){const nd=new Date(d);const day=(nd.getDay()+6)%7;nd.setDate(nd.getDate()-day);nd.setHours(0,0,0,0);return nd;}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x;}
function dmStr(d){return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0");}
function pad2(n){return String(n).padStart(2,"0");}
function escapeHtml(s){return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function weekRangeShort(w){const m=parseD(w.monday),e=addDays(m,6);
  return m.getMonth()===e.getMonth()?`${m.getDate()}–${e.getDate()} ${MESI3[e.getMonth()]}`:`${m.getDate()} ${MESI3[m.getMonth()]} – ${e.getDate()} ${MESI3[e.getMonth()]}`;}

/* ---------------- dati d'esempio / vuoti ---------------- */
function seed(){
  const roles=["OSMI","CT","SPEC","REF"];
  const comp=[["ACC","RTB"],["MTR"],["ACC"],["RTB","CVT"],["MTR","BCA"],["ACC","MTR"],["RTB"],["CVT"],["ACC","RTB","MTR"],["MTR"],["ACC"],["RTB"],["BCA"],["ACC","CVT"],["MTR","RTB"],["ACC"],["RTB","MTR"]];
  const tecnici=[];
  for(let i=1;i<=17;i++)tecnici.push({id:"T"+i,matricola:"8000"+String(i).padStart(2,"0"),nome:"OPERATORE"+String(i).padStart(2,"0"),tel:"333 0"+String(100000+i*137).slice(0,6),ruolo:roles[i%4],valore:((i*7)%5)+1,comp:comp[i-1]||[]});
  const baseSquadre=()=>[
    {id:"1",tipo:"giorno",fin:"100184615",sub:"/0030",desc:"Predisposizione MTR",label:"MTR",req:"MTR"},
    {id:"2",tipo:"giorno",fin:"100170832",sub:"/0010",desc:"RTB Maccarese",label:"RTB",req:"RTB"},
    {id:"3",tipo:"giorno",fin:"100170832",sub:"/0040",desc:"Verifiche ACC Civitavecchia",label:"ACC",req:"ACC"},
    {id:"4",tipo:"giorno",fin:"100199001",sub:"/0020",desc:"Cantiere Tuscolana",label:"CANT",req:"CVT"},
    {id:"N1",tipo:"notte",fin:"100184615",sub:"/0030",desc:"MTR linea Grosseto",label:"N-MTR",req:"MTR"},
    {id:"N2",tipo:"notte",fin:"100170832",sub:"/0040",desc:"Verifiche ACC Civitavecchia",label:"N-ACC",req:"ACC"},
    {id:"N3",tipo:"notte",fin:"100170832",sub:"/0010",desc:"CVT RTB Maccarese",label:"N-RTB",req:"RTB"},
    {id:"N4",tipo:"notte",fin:"100170832",sub:"/0040",desc:"Verifiche ACC Civitavecchia",label:"N-ACC",req:"ACC"}];
  const g29=[["1","N2","1","N4","4"],["2","2","2","N3","4"],["3","N2","3","N4","4"],["","","","",""],["1","1","1","4","N1"],["2","2","2","N3","4"],["3","N2","3","N4","4"],["4","N1","4","4","N1"],["1","N2","1","2","N1"],["","N2","","",""],["","","","",""],["1","4","3","N4","4"],["","","","","N1"],["4","N1","4","4","N4"],["4","N1","4","4","N4"],["","","1","1","N4"],["1","1","1","1","N4"]];
  function mkAss(g){const a={};tecnici.forEach((t,i)=>{a[t.id]={};DAYS.forEach((d,di)=>{a[t.id][d]=(g[i]&&di<5)?(g[i][di]||null):null;});});return a;}
  const quadri=[{id:"Q1",matricola:"700001",nome:"QUADRO01"},{id:"Q2",matricola:"700002",nome:"QUADRO02"},{id:"Q3",matricola:"700003",nome:"QUADRO03"}];
  function mkAssQ(g){const a={};quadri.forEach((q,i)=>{a[q.id]={};DAYS.forEach((d,di)=>{a[q.id][d]=(g[i]&&di<5)?(g[i][di]||null):null;});});return a;}
  const q29=[["ALT:Riunione di reparto","N2",null,"ALT:Ufficio",null],[null,null,"3","ALT:Corso sicurezza",null],[null,"ALT:Gestione materiali",null,null,"N4"]];
  const g30=g29.map((_,i)=>g29[(i+3)%17]);
  const g31=g29.map((_,i)=>g29[(i+8)%17]);
  const M0=mondayOf(new Date());
  const wk=k=>fmtISO(addDays(M0,7*k));
  const dd=(w,k)=>fmtISO(addDays(M0,7*w+k));
  const mk=pairs=>{const g={};pairs.forEach(([w,ks,v])=>ks.forEach(k=>{g[dd(w,k)]=v;}));return g;};
  return {reparto:"Segnalamento",responsabile:"",tecnici,quadri,posterQuadri:true,tags:["ACC","RTB","MTR","BCA","CVT"],current:0,
    impCap:{g:4,n:2},impView:{weeks:8,prev:true},
    impegni:[
      {id:"IMP1",col:0,nome:"Cantiere Tuscolana — fase 2",tipo:"cantiere",sqT:1,stato:"confermato",note:"10 notti in interruzione",giorni:mk([[1,[0,1,2,3],"N"],[2,[1,2,3],"N"],[3,[0,1,2],"N"]])},
      {id:"IMP2",col:1,nome:"Verifica ACC Civitavecchia",tipo:"verifica",sqT:1,stato:"previsto",note:"",giorni:Object.assign(mk([[1,[0,1,3,4],"G"],[2,[0,1],"G"]]),mk([[2,[2],"GN"]]))},
      {id:"IMP3",col:2,nome:"RTB Maccarese — attivazione",tipo:"cantiere",sqT:2,stato:"previsto",note:"",giorni:mk([[1,[2,3,4],"N"],[3,[0,1,2],"G"]])}
    ],
    weeks:[
      {monday:wk(0),weekend:false,note:"",squadre:baseSquadre(),ass:mkAss(g29),assQ:mkAssQ(q29),hideQ:{}},
      {monday:wk(1),weekend:false,note:"",squadre:baseSquadre(),ass:mkAss(g30),assQ:mkAssQ([]),hideQ:{}},
      {monday:wk(2),weekend:false,note:"",squadre:baseSquadre(),ass:mkAss(g31),assQ:mkAssQ([]),hideQ:{}}
    ]};
}
function emptyState(){
  return {reparto:"Segnalamento",responsabile:"",tecnici:[],quadri:[],posterQuadri:true,tags:[],current:0,
    impCap:{g:4,n:2},impView:{weeks:8,prev:true},impegni:[],
    weeks:[{monday:fmtISO(mondayOf(new Date())),weekend:false,note:"",squadre:[],ass:{},assQ:{},hideQ:{}}]};
}

/* ---------------- migrazione (identica al web, più controlli di robustezza) ---------------- */
function migrate(s){
  if(!s||typeof s!=="object")throw new Error("Contenuto non valido");
  const fixT=arr=>{(arr||[]).forEach(t=>{if(t.matricola===undefined)t.matricola="";if(t.tel===undefined)t.tel="";if(!Array.isArray(t.comp))t.comp=t.comp?String(t.comp).split(",").map(x=>x.trim()).filter(Boolean):[];if(t.valore!==undefined)t.valore=+t.valore||3;});return arr||[];};
  const fixW=w=>{if(w.note===undefined)w.note="";if(!w.assQ)w.assQ={};if(!w.hideQ)w.hideQ={};if(!w.ass)w.ass={};if(!w.squadre)w.squadre=[];};
  let out;
  if(s.weeks){
    if(!Array.isArray(s.weeks)||!s.weeks.length)throw new Error("Nessuna settimana nel file");
    if(s.responsabile===undefined)s.responsabile="";if(!s.quadri)s.quadri=[];if(s.posterQuadri===undefined)s.posterQuadri=true;
    s.weeks.forEach(fixW);fixT(s.tecnici);fixT(s.quadri);out=migImp(s);
  }else{
    if(!s.monday&&!s.tecnici)throw new Error("Il file non sembra una pianificazione");
    out=migImp({reparto:s.reparto||"Segnalamento",responsabile:"",tecnici:fixT(s.tecnici),quadri:[],posterQuadri:true,tags:s.tags||[],current:0,impegni:s.impegni||[],
      weeks:[{monday:s.monday||fmtISO(mondayOf(new Date())),weekend:!!s.weekend,note:"",squadre:s.squadre||[],ass:s.ass||{},assQ:{},hideQ:{}}]});
  }
  if(!Array.isArray(out.tecnici))out.tecnici=[];
  if(!Array.isArray(out.tags))out.tags=[];
  if(typeof out.current!=="number"||out.current<0||out.current>=out.weeks.length)out.current=0;
  const cw=out.weeks[out.current];
  out.weeks.sort((a,b)=>a.monday<b.monday?-1:a.monday>b.monday?1:0);
  out.current=Math.max(0,out.weeks.indexOf(cw));
  return out;
}
function migImp(s){
  if(!s.impCap)s.impCap={g:4,n:2};
  if(!s.impView)s.impView={weeks:8,prev:true};
  s.impegni=s.impegni||[];
  s.impegni.forEach((im,i)=>{
    if(!im.giorni){im.giorni={};
      if(im.dataInizio&&im.dataFine){const v=((+im.sqG>0)?"G":"")+((+im.sqN>0)?"N":"");const e=parseD(im.dataFine);
        for(let d=parseD(im.dataInizio);d<=e;d=addDays(d,1)){if(((d.getDay()+6)%7)<5&&v)im.giorni[fmtISO(d)]=v;}}
      im.sqT=Math.max(1,+im.sqG||0,+im.sqN||0);}
    delete im.dataInizio;delete im.dataFine;delete im.sqG;delete im.sqN;
    if(!im.sqT)im.sqT=1;if(im.col===undefined)im.col=i;if(!im.stato)im.stato="previsto";if(!im.tipo)im.tipo="cantiere";if(im.note===undefined)im.note="";
  });
  return s;
}
function serialize(){return JSON.stringify(state,null,2);}

/* ---------------- helper settimana / squadre ---------------- */
const cur=()=>state.weeks[state.current];
const byName=(a,b)=>String(a.nome||"").localeCompare(String(b.nome||""),"it",{sensitivity:"base",numeric:true});
const techsSorted=()=>state.tecnici.slice().sort(byName);
const quadriSorted=()=>(state.quadri||[]).slice().sort(byName);
const isAlt=v=>typeof v==="string"&&v.indexOf("ALT:")===0;
const altText=v=>isAlt(v)?v.slice(4):"";
const isSquadVal=v=>!!v&&v!=="-"&&!isAlt(v);
function qAss(qid,d,w){w=w||cur();return (w.assQ&&w.assQ[qid])?w.assQ[qid][d]||null:null;}
function qShown(qid,d,w){w=w||cur();return isSquadVal(qAss(qid,d,w))&&!(w.hideQ&&w.hideQ[qid+"|"+d]);}
function qHasPoster(w){w=w||cur();return (state.quadri||[]).some(q=>activeDays(w).some(d=>qShown(q.id,d,w)));}
function activeDays(w){w=w||cur();return w.weekend?DAYS:DAYS.slice(0,5);}
function squadById(id,w){w=w||cur();return w.squadre.find(s=>s.id===id);}
function isNight(id,w){const s=squadById(id,w);return s?s.tipo==="notte":String(id||"").startsWith("N");}
function colorOf(id,w){w=w||cur();const s=squadById(id,w);if(!s)return{bg:"#eef1f4",ink:"#5f5e5a"};const list=s.tipo==="notte"?NIGHT:PALETTE;const idx=w.squadre.filter(x=>x.tipo===s.tipo).indexOf(s);const c=list[idx%list.length];return{bg:c[0],ink:c[1]};}
function wdays(tid,w){let n=0,nt=0;activeDays(w).forEach(d=>{const id=w.ass[tid]?.[d];if(id&&id!=="-"){n++;if(isNight(id,w))nt++;}});return{n,nt};}
function workedDays(tid){return wdays(tid,cur());}
function dayDate(w,i){return addDays(parseD(w.monday),i);}
function allTags(){const s=new Set(state.tags||[]);state.tecnici.forEach(t=>(t.comp||[]).forEach(c=>s.add(c)));state.weeks.forEach(w=>w.squadre.forEach(q=>{if(q.req)s.add(q.req);}));return [...s].sort();}

function sortWeeks(){const c=cur();state.weeks.sort((a,b)=>a.monday<b.monday?-1:1);state.current=state.weeks.indexOf(c);}
function blankAss(){const ass={};state.tecnici.forEach(t=>{ass[t.id]={};DAYS.forEach(d=>ass[t.id][d]=null);});return ass;}
function blankAssQ(){const a={};(state.quadri||[]).forEach(q=>{a[q.id]={};DAYS.forEach(d=>a[q.id][d]=null);});return a;}
/** Nuova settimana dopo l'ultima (come «+ sett.» del web). */
function addWeekAfterLast(){
  const last=state.weeks[state.weeks.length-1];const nm=addDays(parseD(last.monday),7);
  return addWeekAt(fmtISO(nm));
}
/** Nuova settimana al lunedì indicato, ereditando le squadre dalla settimana precedente più vicina. */
function addWeekAt(iso){
  const ex=state.weeks.findIndex(w=>w.monday===iso);if(ex>=0){state.current=ex;return {created:false,idx:ex};}
  const before=state.weeks.filter(w=>w.monday<iso);const src=before.length?before[before.length-1]:state.weeks[0];
  state.weeks.push({monday:iso,weekend:src?src.weekend:false,note:"",squadre:src?JSON.parse(JSON.stringify(src.squadre)):[],ass:blankAss(),assQ:blankAssQ(),hideQ:{}});
  const c=state.weeks[state.weeks.length-1];
  state.weeks.sort((a,b)=>a.monday<b.monday?-1:1);state.current=state.weeks.indexOf(c);
  return {created:true,idx:state.current,from:src,count:src?src.squadre.length:0};
}
function deleteCurrentWeek(){if(state.weeks.length<=1)return false;state.weeks.splice(state.current,1);state.current=Math.max(0,state.current-1);return true;}
function setWeekMonday(iso){const d=mondayOf(parseD(iso));const m=fmtISO(d);if(state.weeks.some((w,i)=>w.monday===m&&i!==state.current))return false;cur().monday=m;sortWeeks();return true;}

function assignTech(tid,d,brush){
  const w=cur();w.ass[tid]=w.ass[tid]||{};const c=w.ass[tid][d]||null;
  w.ass[tid][d]=(brush==="CLR")?null:(brush==="RIP")?(c==="-"?null:"-"):brush;
}
function toggleTech(tid,d,brush){ // comportamento «pennello» del web: ri-toccare la stessa squadra svuota
  const w=cur();w.ass[tid]=w.ass[tid]||{};const c=w.ass[tid][d]||null;
  w.ass[tid][d]=(brush==="CLR")?null:(brush==="RIP")?(c==="-"?null:"-"):(c===brush?null:brush);
}
function assignQuad(qid,d,val){ // val: id squadra | "-" | "ALT:testo" | null
  const w=cur();w.assQ[qid]=w.assQ[qid]||{};w.assQ[qid][d]=val||null;
  if(!isSquadVal(val))delete w.hideQ[qid+"|"+d];
}
function toggleQuadBrush(qid,d,brush){
  const w=cur();w.assQ[qid]=w.assQ[qid]||{};const c=w.assQ[qid][d]||null;
  if(brush==="CLR"){w.assQ[qid][d]=null;delete w.hideQ[qid+"|"+d];}
  else if(brush==="RIP"){w.assQ[qid][d]=(c==="-")?null:"-";delete w.hideQ[qid+"|"+d];}
  else{const nv=(c===brush)?null:brush;w.assQ[qid][d]=nv;if(nv)delete w.hideQ[qid+"|"+d];}
}
function toggleEye(qid,d){const k=qid+"|"+d,w=cur();if(w.hideQ[k])delete w.hideQ[k];else w.hideQ[k]=true;}

function addSquad(tipo){let id;if(tipo==="giorno"){let n=1;while(cur().squadre.some(s=>s.id===String(n)))n++;id=String(n);}else{let n=1;while(cur().squadre.some(s=>s.id==="N"+n))n++;id="N"+n;}
  const s={id,tipo,fin:"",sub:"",desc:"",label:"",req:""};cur().squadre.push(s);return s;}
function renameSquad(old,nw){
  const w=cur();nw=String(nw||"").trim();if(!nw||nw===old)return false;if(w.squadre.some(s=>s.id===nw))return false;
  const s=squadById(old,w);if(!s)return false;s.id=nw;
  Object.values(w.ass).forEach(a=>Object.keys(a).forEach(d=>{if(a[d]===old)a[d]=nw;}));
  Object.values(w.assQ||{}).forEach(a=>Object.keys(a).forEach(d=>{if(a[d]===old)a[d]=nw;}));
  return true;
}
function deleteSquad(id){const w=cur();const i=w.squadre.findIndex(s=>s.id===id);if(i<0)return;w.squadre.splice(i,1);
  Object.values(w.ass).forEach(a=>Object.keys(a).forEach(d=>{if(a[d]===id)a[d]=null;}));
  Object.entries(w.assQ||{}).forEach(([qid,a])=>Object.keys(a).forEach(d=>{if(a[d]===id){a[d]=null;delete w.hideQ[qid+"|"+d];}}));}
function missingFromPrev(){if(state.current<=0)return null;const prev=state.weeks[state.current-1],w=cur();
  return {prev,list:(prev.squadre||[]).filter(s=>!w.squadre.some(x=>x.id===s.id))};}
function inheritSquads(list){const w=cur();list.forEach(s=>w.squadre.push(JSON.parse(JSON.stringify(s))));
  w.squadre.sort((a,b)=>{const na=a.tipo==="notte",nb=b.tipo==="notte";if(na!==nb)return na?1:-1;return String(a.id).localeCompare(String(b.id),"it",{numeric:true});});}

function addTech(){let n=1;while(state.tecnici.some(t=>t.id==="T"+n))n++;const id="T"+n;const t={id,matricola:"",nome:"Nuovo tecnico",tel:"",ruolo:"OSMI",valore:3,comp:[]};state.tecnici.push(t);
  state.weeks.forEach(w=>{w.ass[id]={};DAYS.forEach(d=>w.ass[id][d]=null);});return t;}
function deleteTech(id){const i=state.tecnici.findIndex(t=>t.id===id);if(i<0)return;state.tecnici.splice(i,1);state.weeks.forEach(w=>delete w.ass[id]);}
function addQuad(){state.quadri=state.quadri||[];let n=1;while(state.quadri.some(q=>q.id==="Q"+n))n++;const id="Q"+n;const q={id,matricola:"",nome:"Nuovo quadro"};state.quadri.push(q);
  state.weeks.forEach(w=>{w.assQ=w.assQ||{};w.assQ[id]={};DAYS.forEach(d=>w.assQ[id][d]=null);});return q;}
function deleteQuad(id){const i=state.quadri.findIndex(q=>q.id===id);if(i<0)return;state.quadri.splice(i,1);
  state.weeks.forEach(w=>{delete w.assQ[id];Object.keys(w.hideQ||{}).forEach(k=>{if(k.indexOf(id+"|")===0)delete w.hideQ[k];});});}

/* ---------------- statistiche settimana ---------------- */
function squadsOfDay(d,w){
  w=w||cur();const groups={};
  state.tecnici.forEach(t=>{const id=w.ass[t.id]?.[d];if(id&&id!=="-")(groups[id]=groups[id]||[]).push(t);});
  return w.squadre.filter(s=>groups[s.id]).map(s=>{const g=groups[s.id].slice().sort(byName),c=colorOf(s.id,w);
    const avg=(g.reduce((a,x)=>a+(+x.valore||0),0)/g.length).toFixed(1);const rmix={};g.forEach(x=>rmix[x.ruolo]=(rmix[x.ruolo]||0)+1);
    const mix=Object.entries(rmix).map(([r,n])=>r+"·"+n).join(" ");const hasComp=!s.req||g.some(x=>(x.comp||[]).includes(s.req));
    const sup=(state.quadri||[]).filter(q=>qAss(q.id,d,w)===s.id).sort(byName);
    return {s,members:g,color:c,avg,mix,hasComp,solo:g.length===1,sup};});
}
function weekKpis(w){
  w=w||cur();let ore=0,gu=0,notti=0,scoperti=0;
  state.tecnici.forEach(t=>{const {n,nt}=wdays(t.id,w);gu+=n;notti+=nt;ore+=n*ORE_G;if(n===0)scoperti++;});
  let incompl=0;activeDays(w).forEach(d=>{const cnt={};state.tecnici.forEach(t=>{const id=w.ass[t.id]?.[d];if(id&&id!=="-")cnt[id]=(cnt[id]||0)+1;});
    Object.entries(cnt).forEach(([id,n])=>{const s=squadById(id,w);if(n===1||(s&&s.req&&!state.tecnici.some(t=>w.ass[t.id]?.[d]===id&&(t.comp||[]).includes(s.req))))incompl++;});});
  return {ore,gu,notti,scoperti,incompl,tot:state.tecnici.length};
}
function loadColor(n){return n===0?"#b4b2a9":n<3?"#ba7517":n<=5?"#639922":"#c0392b";}

/* ---------------- impegni ---------------- */
function impById(id){return (state.impegni||[]).find(im=>im.id===id);}
function impColorOf(im){const c=PALETTE[((im&&im.col)||0)%PALETTE.length];return{bg:c[0],ink:c[1]};}
function impCycle(v){return v==="G"?"N":v==="N"?"GN":v==="GN"?"":"G";}
function impSetDay(im,iso,v){im.giorni=im.giorni||{};if(v)im.giorni[iso]=v;else delete im.giorni[iso];}
function impStats(im){const ks=Object.keys(im.giorni||{}).sort();let g=0,n=0;const wk=new Set();
  ks.forEach(k=>{const v=im.giorni[k];if(v.indexOf("G")>=0)g++;if(v.indexOf("N")>=0)n++;wk.add(fmtISO(mondayOf(parseD(k))));});
  return{g,n,weeks:wk.size,first:ks[0]||null,last:ks[ks.length-1]||null};}
function addImp(){state.impegni=state.impegni||[];let n=1;while(state.impegni.some(im=>im.id==="IMP"+n))n++;const id="IMP"+n;
  const col=state.impegni.reduce((m,im)=>Math.max(m,(im.col==null?-1:im.col)),-1)+1;
  const im={id,col,nome:"Nuovo impegno",tipo:"cantiere",sqT:1,stato:"previsto",note:"",giorni:{}};state.impegni.push(im);return im;}
function deleteImp(id){const i=state.impegni.findIndex(im=>im.id===id);if(i>=0)state.impegni.splice(i,1);}

/* ---------------- PDF del poster (identico al web) ---------------- */
function pdfRgb(h){h=(h||"#000000").replace("#","");if(h.length===3)h=h.split("").map(c=>c+c).join("");const v=[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];return v.some(isNaN)?[128,128,128]:v;}
function pdfFill(doc,h){const c=pdfRgb(h);doc.setFillColor(c[0],c[1],c[2]);}
function pdfInk(doc,h){const c=pdfRgb(h);doc.setTextColor(c[0],c[1],c[2]);}
function pdfStroke(doc,h){const c=pdfRgb(h);doc.setDrawColor(c[0],c[1],c[2]);}
function pdfFit(doc,txt,maxW,size){doc.setFontSize(size);txt=String(txt==null?"":txt);if(doc.getTextWidth(txt)<=maxW)return txt;let s=txt;while(s.length>1&&doc.getTextWidth(s+"…")>maxW)s=s.slice(0,-1);return s+"…";}
function pdfAutoSize(doc,txt,maxW,start,min){txt=String(txt==null?"":txt);let s=start;while(s>min){doc.setFontSize(s);if(doc.getTextWidth(txt)<=maxW)return s;s-=0.2;}doc.setFontSize(min);return min;}
function safeColor(id,w){const s=squadById(id,w);if(!s)return{bg:"#eef1f4",ink:"#5f5e5a"};const c=colorOf(id,w);return{bg:(c.bg&&c.bg.charAt(0)==="#")?c.bg:"#eef1f4",ink:(c.ink&&c.ink.charAt(0)==="#")?c.ink:"#16202b"};}

function buildPosterPDF(posterOrient){
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J)return null;
  const land=posterOrient!=="portrait";
  const doc=new J({orientation:land?"landscape":"portrait",unit:"mm",format:"a3",compress:true});
  const PW=doc.internal.pageSize.getWidth(),PH=doc.internal.pageSize.getHeight(),M=10;
  const w=cur(),days=activeDays(w),m=parseD(w.monday),end=new Date(m);end.setDate(end.getDate()+6);
  const wk=weekNum(m),range=m.getDate()+"\u2013"+end.getDate()+" "+MESI[end.getMonth()]+" "+end.getFullYear();
  let gu=0,notti=0;state.tecnici.forEach(t=>{const r=wdays(t.id,w);gu+=r.n;notti+=r.nt;});
  const ore=(gu*ORE_G).toFixed(0);
  doc.setProperties({title:"Programma settimanale "+wk,subject:"Pianificazione risorse",author:state.responsabile||state.reparto||"",creator:"Pianificatore risorse"});
  const HH=17;
  pdfFill(doc,"#14243a");doc.roundedRect(M,M,PW-2*M,HH,2.5,2.5,"F");
  doc.setFont("helvetica","bold");doc.setFontSize(land?21:18);pdfInk(doc,"#ffffff");
  doc.text("PROGRAMMA SETTIMANALE",M+7,M+9);
  doc.setFont("helvetica","normal");doc.setFontSize(8.5);pdfInk(doc,"#9fb4cc");
  doc.text("Costruzione Impianti Sistemi Tecnologici",M+7,M+13.8);
  doc.setFont("helvetica","bold");doc.setFontSize(land?21:18);pdfInk(doc,"#eaf2fb");
  doc.text("SETTIMANA "+wk,PW-M-7,M+9,{align:"right"});
  doc.setFont("helvetica","normal");doc.setFontSize(8.5);pdfInk(doc,"#9fb4cc");
  doc.text(range,PW-M-7,M+13.8,{align:"right"});
  const SIGN_H=24,FOOT_H=8;
  const bottomY=PH-M-SIGN_H-FOOT_H-3;
  const top=M+HH+5;
  const squads=w.squadre;
  const legCols=land?2:1,LEGR=5.4,LEGT=6.2;
  const legRows=Math.ceil(squads.length/legCols);
  const legH=squads.length?LEGT+legRows*LEGR:0;
  const mxW=PW-2*M,legW=mxW,legX=M,headH=8;
  const availH=bottomY-top-(legH?legH+6:0);
  const visQ=(state.posterQuadri!==false)?(state.quadri||[]).filter(q=>days.some(d=>qShown(q.id,d,w))).sort(byName):[];
  const sepH=visQ.length?5:0;
  const NMIN=46,NMAX=Math.min(140,mxW*0.36);
  const people=state.tecnici.concat(visQ);
  doc.setFont("helvetica","bold");doc.setFontSize(8.6);
  let wN=0;people.forEach(t=>{wN=Math.max(wN,doc.getTextWidth(String(t.nome||"")));});
  doc.setFont("helvetica","normal");doc.setFontSize(6.0);
  let wM=0;people.forEach(t=>{wM=Math.max(wM,doc.getTextWidth([t.matricola,t.tel?"\u260e "+t.tel:""].filter(Boolean).join("  \u00b7  ")));});
  const nameW=Math.max(NMIN,Math.min(NMAX,Math.max(wN,wM)+7));
  const dayW=(mxW-nameW)/days.length;
  const rowH=Math.max(4.6,Math.min(11,(availH-headH-sepH)/Math.max(1,state.tecnici.length+visQ.length)));
  const legY=top+headH+rowH*state.tecnici.length+sepH+rowH*visQ.length+6;
  days.forEach((d,i)=>{
    const x=M+nameW+i*dayW;
    pdfFill(doc,"#eef1f4");doc.roundedRect(x+0.6,top,dayW-1.2,headH,1.2,1.2,"F");
    doc.setFont("helvetica","bold");doc.setFontSize(11);pdfInk(doc,"#16202b");
    doc.text(d,x+dayW/2,top+4.4,{align:"center"});
    const dt=new Date(m);dt.setDate(dt.getDate()+i);
    doc.setFont("helvetica","normal");doc.setFontSize(7);pdfInk(doc,"#8496a6");
    doc.text(pad2(dt.getDate())+"/"+pad2(dt.getMonth()+1),x+dayW/2,top+7.2,{align:"center"});
  });
  const big=Math.min(11,rowH*1.15),small=Math.min(6.4,rowH*0.62);
  techsSorted().forEach((t,ri)=>{
    const y=top+headH+ri*rowH;
    pdfFill(doc,"#f6f8fa");doc.roundedRect(M,y+0.5,nameW-1.2,rowH-1,1.2,1.2,"F");
    doc.setFont("helvetica","bold");pdfInk(doc,"#16202b");
    const matr=[t.matricola,t.tel?"\u260e "+t.tel:""].filter(Boolean).join("  \u00b7  ");
    const nmS=pdfAutoSize(doc,t.nome,nameW-6,Math.min(8.6,rowH*0.92),5.6);
    doc.text(pdfFit(doc,t.nome,nameW-6,nmS),M+3,y+rowH/2+(matr?-0.3:1.4));
    if(matr){
      doc.setFont("helvetica","normal");pdfInk(doc,"#8496a6");
      const mS=pdfAutoSize(doc,matr,nameW-6,small,4.2);
      doc.text(pdfFit(doc,matr,nameW-6,mS),M+3,y+rowH/2+2.9);
    }
    days.forEach((d,i)=>{
      const x=M+nameW+i*dayW,id=w.ass[t.id]?.[d];
      if(!id||id==="-"){
        pdfFill(doc,"#f1f3f5");doc.roundedRect(x+0.6,y+0.5,dayW-1.2,rowH-1,1.2,1.2,"F");
        doc.setFont("helvetica","bold");doc.setFontSize(10);pdfInk(doc,"#c2ccd4");
        doc.text("\u2013",x+dayW/2,y+rowH/2+1.4,{align:"center"});return;
      }
      const s=squadById(id,w),c=safeColor(id,w),night=isNight(id,w),lab=s&&s.label?s.label:"";
      pdfFill(doc,c.bg);doc.roundedRect(x+0.6,y+0.5,dayW-1.2,rowH-1,1.2,1.2,"F");
      doc.setFont("helvetica","bold");doc.setFontSize(big);pdfInk(doc,c.ink);
      doc.text(id,x+dayW/2,y+rowH/2+(lab?-0.3:1.4),{align:"center"});
      if(lab){doc.setFontSize(small);doc.text(pdfFit(doc,lab,dayW-3,small),x+dayW/2,y+rowH/2+3.1,{align:"center"});}
      if(night){pdfFill(doc,"#ffffff");doc.circle(x+dayW-2.6,y+2.4,0.8,"F");}
    });
  });
  if(visQ.length){
    const y0=top+headH+rowH*state.tecnici.length;
    pdfStroke(doc,"#c7d0d8");doc.setLineWidth(0.25);doc.line(M,y0+2,M+mxW,y0+2);
    doc.setFont("helvetica","bold");doc.setFontSize(6.6);pdfInk(doc,"#4a5a6a");
    doc.text("SUPPORTO QUADRI",M+3,y0+sepH-0.4);
    visQ.forEach((q,qi)=>{
      const y=y0+sepH+qi*rowH;
      pdfFill(doc,"#f6f8fa");doc.roundedRect(M,y+0.5,nameW-1.2,rowH-1,1.2,1.2,"F");
      doc.setFont("helvetica","bold");pdfInk(doc,"#16202b");
      const matr=String(q.matricola||"");
      const nmS=pdfAutoSize(doc,q.nome,nameW-6,Math.min(8.6,rowH*0.92),5.6);
      doc.text(pdfFit(doc,q.nome,nameW-6,nmS),M+3,y+rowH/2+(matr?-0.3:1.4));
      if(matr){doc.setFont("helvetica","normal");pdfInk(doc,"#8496a6");
        const mS=pdfAutoSize(doc,matr,nameW-6,small,4.6);
        doc.text(pdfFit(doc,matr,nameW-6,mS),M+3,y+rowH/2+2.9);}
      days.forEach((d,i)=>{
        if(!qShown(q.id,d,w))return;
        const x=M+nameW+i*dayW,id=qAss(q.id,d,w),s=squadById(id,w),c=safeColor(id,w),night=isNight(id,w),lab=s&&s.label?s.label:"";
        pdfFill(doc,c.bg);doc.roundedRect(x+0.6,y+0.5,dayW-1.2,rowH-1,1.2,1.2,"F");
        doc.setFont("helvetica","bold");doc.setFontSize(big);pdfInk(doc,c.ink);
        doc.text(id,x+dayW/2,y+rowH/2+(lab?-0.3:1.4),{align:"center"});
        if(lab){doc.setFontSize(small);doc.text(pdfFit(doc,lab,dayW-3,small),x+dayW/2,y+rowH/2+3.1,{align:"center"});}
        if(night){pdfFill(doc,"#ffffff");doc.circle(x+dayW-2.6,y+2.4,0.8,"F");}
      });
    });
  }
  if(squads.length){
    doc.setFont("helvetica","bold");doc.setFontSize(10);pdfInk(doc,"#14243a");
    doc.text("SQUADRE E ATTIVIT\u00c0",legX,legY+4);
    const colW=legW/legCols;
    squads.forEach((s,i)=>{
      const col=i%legCols,rw=Math.floor(i/legCols);
      const x=legX+col*colW,y=legY+LEGT+rw*LEGR;
      const c=safeColor(s.id,w);
      pdfFill(doc,c.bg);doc.roundedRect(x,y+0.9,4,4,0.9,0.9,"F");
      doc.setFont("helvetica","bold");doc.setFontSize(8.6);pdfInk(doc,"#16202b");
      doc.text("Sq. "+s.id,x+6,y+3.9);
      doc.setFontSize(8.2);
      doc.text(pdfFit(doc,(s.label||"")+(s.tipo==="notte"?" \u2022":""),18,8.2),x+20,y+3.9);
      doc.setFont("helvetica","normal");doc.setFontSize(7.2);pdfInk(doc,"#4a5a6a");
      doc.text(pdfFit(doc,(s.fin||"")+(s.sub||""),25,7.2),x+40,y+3.9);
      pdfInk(doc,"#16202b");
      const dW=colW-74,dTxt=s.desc||"\u2014";
      const dS=pdfAutoSize(doc,dTxt,dW,8,6.2);
      doc.text(pdfFit(doc,dTxt,dW,dS),x+67,y+3.9);
      pdfStroke(doc,"#eef1f4");doc.setLineWidth(0.15);doc.line(x,y+LEGR-0.6,x+colW-6,y+LEGR-0.6);
    });
  }
  const fy=PH-M-SIGN_H-4;
  pdfStroke(doc,"#dde3e9");doc.setLineWidth(0.25);doc.line(M,fy-3.4,PW-M,fy-3.4);
  doc.setFont("helvetica","normal");doc.setFontSize(7.2);pdfInk(doc,"#8496a6");
  doc.text(state.tecnici.length+" tecnici  \u00b7  "+ore+" ore-uomo  \u00b7  "+notti+" turni notte",M,fy);
  doc.text("numero = squadra  \u00b7  \u2022 = turno notturno  \u00b7  \u2013 = riposo",PW-M,fy,{align:"right"});
  const sy=PH-M-SIGN_H,signW=86,noteW=PW-2*M-signW-5;
  pdfStroke(doc,"#c7d0d8");doc.setLineWidth(0.25);
  doc.roundedRect(M,sy,noteW,SIGN_H,1.6,1.6,"S");
  doc.roundedRect(PW-M-signW,sy,signW,SIGN_H,1.6,1.6,"S");
  doc.setFont("helvetica","bold");doc.setFontSize(7);pdfInk(doc,"#14243a");
  doc.text("NOTE",M+3,sy+4.6);
  doc.setFont("helvetica","normal");doc.setFontSize(7.6);pdfInk(doc,"#16202b");
  const nl=doc.splitTextToSize(w.note||"",noteW-6);
  doc.text(nl.slice(0,5),M+3,sy+9);
  doc.setFont("helvetica","bold");doc.setFontSize(7);pdfInk(doc,"#14243a");
  doc.text("IL RESPONSABILE DEL REPARTO",PW-M-signW+3,sy+4.6);
  if(state.responsabile){doc.setFontSize(9.5);pdfInk(doc,"#16202b");doc.text(state.responsabile,PW-M-signW+3,sy+9.8);}
  pdfStroke(doc,"#16202b");doc.setLineWidth(0.25);
  doc.line(PW-M-signW+3,sy+SIGN_H-5,PW-M-4,sy+SIGN_H-5);
  doc.setFont("helvetica","normal");doc.setFontSize(6.2);pdfInk(doc,"#8496a6");
  doc.text("Firma",PW-M-signW+3,sy+SIGN_H-2.2);
  doc.text("Roma, "+new Date().toLocaleDateString("it-IT"),PW-M-4,sy+SIGN_H-2.2,{align:"right"});
  return {doc,wk};
}

/* ---------------- CSV (settimana corrente, identico al web) ---------------- */
function buildCsv(){
  const days=activeDays();const rows=[["Settimana",weekNum(parseD(cur().monday))],["Tecnico","Ruolo","Valore",...days,"Giorni","Ore"]];
  state.tecnici.forEach(t=>{const {n}=workedDays(t.id);rows.push([t.nome,t.ruolo,t.valore,...days.map(d=>cur().ass[t.id]?.[d]||"-"),n,(n*ORE_G).toFixed(1)]);});
  rows.push([]);rows.push(["Squadra","Finanziamento","Sotto-op","Attività","Acronimo"]);cur().squadre.forEach(s=>rows.push([s.id,s.fin,s.sub,s.desc,s.label]));
  return "\ufeff"+rows.map(r=>r.map(c=>`"${(c??"").toString().replace(/"/g,'""')}"`).join(";")).join("\n");
}

/* ---------------- Excel (identico al web) ---------------- */
function xlsxDate(m,offset){const d=new Date(m);d.setDate(d.getDate()+offset);return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+d.getFullYear();}
function buildWorkbook(){
  const X=window.XLSX;const wb=X.utils.book_new();
  const thin={style:"thin",color:{rgb:"D0D7DE"}};const bd={top:thin,bottom:thin,left:thin,right:thin};
  const HS={font:{bold:true,sz:10,color:{rgb:"FFFFFF"}},fill:{fgColor:{rgb:"1F3864"}},alignment:{horizontal:"center",vertical:"center",wrapText:true},border:bd};
  const base={font:{sz:10},border:bd,alignment:{vertical:"center"}};
  const weeks=state.weeks.slice().sort((a,b)=>a.monday<b.monday?-1:1);
  const styleHeader=(ws,ncol)=>{for(let c=0;c<ncol;c++){const a=X.utils.encode_cell({r:0,c});if(ws[a])ws[a].s=HS;}};
  const applyBase=(ws,r0,r1,ncol,center)=>{for(let r=r0;r<=r1;r++)for(let c=0;c<ncol;c++){const a=X.utils.encode_cell({r,c});if(ws[a]&&!ws[a].s)ws[a].s=Object.assign({},base,center&&center.includes(c)?{alignment:{horizontal:"center",vertical:"center"}}:{});}};
  const dh=["Settimana","Data","Giorno","Matricola","Tecnico","Ruolo","Squadra","Tipo","Finanziamento","Sotto-op.","Attività","Ore"];
  const drows=[dh];
  weeks.forEach(w=>{const wn=weekNum(parseD(w.monday));activeDays(w).forEach((d,di)=>{
    state.tecnici.forEach(t=>{const id=w.ass[t.id]?.[d];if(!id||id==="-")return;const s=squadById(id,w);
      drows.push([wn,xlsxDate(parseD(w.monday),di),d,t.matricola||"",t.nome,t.ruolo,id,isNight(id,w)?"notte":"giorno",s?.fin||"",s?.sub||"",s?.desc||"",ORE_G]);});});});
  const wsD=X.utils.aoa_to_sheet(drows);styleHeader(wsD,dh.length);applyBase(wsD,1,drows.length-1,dh.length,[0,1,2,3,5,6,7,11]);
  wsD["!cols"]=[{wch:9},{wch:11},{wch:7},{wch:10},{wch:16},{wch:7},{wch:8},{wch:8},{wch:13},{wch:9},{wch:34},{wch:6}];
  wsD["!autofilter"]={ref:"A1:"+X.utils.encode_cell({r:drows.length-1,c:dh.length-1})};
  wsD["!freeze"]={xSplit:0,ySplit:1};
  X.utils.book_append_sheet(wb,wsD,"Dati");
  const sh=["Settimana","Squadra","Tipo","Finanziamento","Sotto-op.","Attività","Acronimo","Comp. richiesta"];
  const srows=[sh];
  weeks.forEach(w=>{const wn=weekNum(parseD(w.monday));w.squadre.forEach(s=>srows.push([wn,s.id,s.tipo,s.fin||"",s.sub||"",s.desc||"",s.label||"",s.req||""]));});
  const wsS=X.utils.aoa_to_sheet(srows);styleHeader(wsS,sh.length);applyBase(wsS,1,srows.length-1,sh.length,[0,1,2,3,4,6,7]);
  wsS["!cols"]=[{wch:9},{wch:8},{wch:8},{wch:13},{wch:9},{wch:34},{wch:12},{wch:12}];
  X.utils.book_append_sheet(wb,wsS,"Squadre");
  const w=cur();const days=activeDays(w);const wn=weekNum(parseD(w.monday));
  const gh=["Matricola","Tecnico","Ruolo","V",...days.map((d,i)=>d+" "+xlsxDate(parseD(w.monday),i).slice(0,5)),"Giorni","Ore"];
  const grows=[gh];
  state.tecnici.forEach(t=>{const {n}=wdays(t.id,w);const row=[t.matricola||"",t.nome,t.ruolo,t.valore];
    days.forEach(d=>{const v=w.ass[t.id]?.[d];row.push(v&&v!=="-"?v:"–");});row.push(n,(n*ORE_G).toFixed(1));grows.push(row);});
  const wsG=X.utils.aoa_to_sheet(grows);styleHeader(wsG,gh.length);
  for(let r=1;r<grows.length;r++){for(let c=0;c<gh.length;c++){const a=X.utils.encode_cell({r,c});if(!wsG[a])continue;
    let st=Object.assign({},base,{alignment:{horizontal:(c===1?"left":"center"),vertical:"center"}});
    if(c>=4&&c<4+days.length){const id=grows[r][c];if(id&&id!=="–"){const col=colorOf(id,w);const night=isNight(id,w);
      st=Object.assign({},st,{fill:{fgColor:{rgb:col.bg.replace('#','').toUpperCase()}},font:{sz:10,bold:true,color:{rgb:(night?"FFFFFF":col.ink.replace('#','').toUpperCase())}}});}}
    wsG[a].s=st;}}
  wsG["!cols"]=[{wch:10},{wch:16},{wch:7},{wch:4},...days.map(()=>({wch:8})),{wch:7},{wch:7}];
  wsG["!freeze"]={xSplit:2,ySplit:1};
  const lr0=grows.length+1;
  X.utils.sheet_add_aoa(wsG,[["Squadra","Finanziamento","Sotto-op.","Attività","Acronimo"]],{origin:{r:lr0,c:0}});
  ["A","B","C","D","E"].forEach(cc=>{const a=cc+(lr0+1);if(wsG[a])wsG[a].s=HS;});
  w.squadre.forEach((s,i)=>{const rr=lr0+1+i;X.utils.sheet_add_aoa(wsG,[[s.id,s.fin||"",s.sub||"",s.desc||"",s.label||""]],{origin:{r:rr,c:0}});
    const c0=colorOf(s.id,w);const night=isNight(s.id,w);const a0="A"+(rr+1);
    if(wsG[a0])wsG[a0].s={font:{sz:10,bold:true,color:{rgb:night?"FFFFFF":c0.ink.replace('#','').toUpperCase()}},fill:{fgColor:{rgb:c0.bg.replace('#','').toUpperCase()}},border:bd,alignment:{horizontal:"center"}};
    ["B","C","D","E"].forEach(cc=>{const aa=cc+(rr+1);if(wsG[aa])wsG[aa].s=base;});});
  const ref=X.utils.decode_range(wsG["!ref"]);ref.e.r=Math.max(ref.e.r,lr0+1+w.squadre.length);wsG["!ref"]=X.utils.encode_range(ref);
  X.utils.book_append_sheet(wb,wsG,"Griglia sett "+wn);
  return wb;
}
