/* Le tiroir « Atelier de production » : toucher un nom suffit. */
(()=>{
'use strict';
const modal=document.getElementById('productionSectorModal');if(!modal)return;
const list=document.getElementById('productionSectorList'),error=document.getElementById('productionSectorError'),root=modal.dataset.root;
let saving=false,loading=0;
const say=(text,action)=>Kit.message('error',text,{into:error,action});
function lock(value){list.setAttribute('aria-busy',String(value));list.querySelectorAll('button').forEach(button=>button.disabled=value);}
async function choose(sector){
 if(saving)return;saving=true;lock(true);error.hidden=true;
 try{
  const r=await fetch(root+'/ajax/production-sector',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest','Accept':'application/json'},body:JSON.stringify({sector_id:sector.id})}),j=await r.json();
  if(!r.ok||!j.success)throw Error();
  document.querySelectorAll('[data-sector-name]').forEach(n=>n.textContent=sector.name);
  const url=new URL(location.href);location.assign(url.pathname.includes('/knowledge/product')?url.pathname:root+'/production-day');
 }catch(_){say(modal.dataset.error);saving=false;lock(false);}
}
async function load(){
 const request=++loading;error.hidden=true;list.replaceChildren();list.setAttribute('aria-busy','true');
 try{
  const r=await fetch(root+'/ajax/production-sector',{credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json','X-Requested-With':'XMLHttpRequest'}}),j=await r.json();
  if(request!==loading)return;if(!r.ok||!j.success)throw Error();
  for(const sector of [{id:null,name:modal.dataset.all},...j.items]){
   const button=document.createElement('button');button.type='button';button.className='app-choice';button.dataset.sectorId=sector.id??'';
   button.setAttribute('aria-pressed',String(sector.id===j.selected));button.textContent=sector.name;button.onclick=()=>choose(sector);list.append(button);
  }
  lock(saving);
 }catch(_){if(request===loading){say(modal.dataset.load,{onClick:load});list.setAttribute('aria-busy','false');}}
}
modal.addEventListener('show.bs.modal',load);
})();
