/* Ponte verso i servizi Android. Fuori dall'app (browser, per prove) usa
   localStorage e i download del browser, così l'interfaccia resta provabile. */
"use strict";
const Native=(function(){
  const A=window.AndroidBridge;
  const inApp=!!(A&&A.call);
  let seq=0;const pend={};
  window.__nativeCb=function(id,res){const p=pend[id];if(!p)return;delete pend[id];let r;
    try{r=typeof res==="string"?JSON.parse(res):res;}catch(e){r={ok:false,error:"risposta non valida"};}p(r);};

  function b64ToBlob(b64,mime){const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new Blob([u],{type:mime});}
  const LS="pianificatore_risorse_v1";
  function fallback(method,a){
    try{
      switch(method){
        case "state.load":return {ok:true,text:localStorage.getItem(LS)||""};
        case "state.save":localStorage.setItem(LS,a.text);return {ok:true};
        case "snap.list":return {ok:true,items:[]};
        case "snap.create":return {ok:true};
        case "app.info":return {ok:true,version:"web",android:"-"};
        case "backup.info":return {ok:true,mode:"none",hasTarget:false,auto:false,checkOnStart:false,lastBackup:0};
        case "backup.status":return {ok:true,configured:false};
        case "export.save":case "export.share":{const url=URL.createObjectURL(b64ToBlob(a.b64,a.mime));const el=document.createElement("a");el.href=url;el.download=a.name;document.body.appendChild(el);el.click();el.remove();return {ok:true,name:a.name};}
        case "print.pdf":{const url=URL.createObjectURL(b64ToBlob(a.b64,"application/pdf"));window.open(url);return {ok:true};}
        case "app.open":window.open(a.url);return {ok:true};
        case "app.toast":return {ok:true};
        case "backup.importPick":return new Promise(res=>{const inp=document.createElement("input");inp.type="file";inp.accept=".json,application/json";
          inp.onchange=()=>{const f=inp.files[0];if(!f){res({ok:false,cancelled:true});return;}const r=new FileReader();r.onload=()=>res({ok:true,text:r.result,name:f.name});r.readAsText(f);};inp.click();});
      }
    }catch(e){return {ok:false,error:String(e.message||e)};}
    return {ok:false,error:"Disponibile solo nell'app Android"};
  }
  function call(method,args){
    if(!inApp)return Promise.resolve(fallback(method,args||{}));
    return new Promise(res=>{const id="c"+(++seq);pend[id]=res;
      try{A.call(id,method,JSON.stringify(args||{}));}catch(e){delete pend[id];res({ok:false,error:String(e)});}});
  }
  /* stringa → base64 (UTF-8) */
  function textToB64(s){const bytes=new TextEncoder().encode(s);let bin="";for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(bin);}
  function bufToB64(buf){const bytes=new Uint8Array(buf);let bin="";for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(bin);}
  return {inApp,call,textToB64,bufToB64};
})();
