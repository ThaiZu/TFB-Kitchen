(()=>{'use strict';
const root=document.getElementById('product-labels');if(!root)return;
const t=JSON.parse(root.querySelector('[data-messages]').textContent),find=s=>root.querySelector(s);
const search=find('[data-search]'),list=find('[data-products]'),noMatch=find('[data-no-match]'),lineList=find('[data-lines]'),queueEmpty=find('[data-queue-empty]'),send=find('[data-send]'),prepared=find('[data-prepared]'),preparedTime=find('[data-prepared-time]'),preparedText=find('[data-prepared-text]'),tabTotal=find('[data-tab-total]'),refresh=find('[data-refresh]');
const form=find('[data-submit]'),when=find('[data-when]'),whenFields=document.getElementById('lpWhenFields'),sendbar=find('[data-sendbar]'),barRow=find('[data-bar-row]'),barSend=find('[data-sendbar-send]'),updated=find('[data-updated]'),historyPanel=document.getElementById('kux-section-printed');
const spots={form:find('[data-form-message]'),bar:find('[data-bar-message]'),history:find('[data-history-message]')};
const MAX_LINE=300,MAX_TOTAL=1000,MAX_LINES=100,SENT_MS=10000;
let catalog=[],lines=[],pending=null,busy=false,preparedTouched=false,sendInView=false,note=null,noteTimer=0;
const phone=matchMedia('(max-width: 820px)');
const uuid=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const localDay=shift=>{const now=new Date();now.setDate(now.getDate()+shift);return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString();};
const localNow=()=>localDay(0).slice(0,16);
const clock=()=>localNow().slice(11,16);
// « 1 étiquette », « 12 étiquettes » : _one pour 1, _few pour 2 à 4 (polonais), _many sinon.
const counted=(key,n)=>t[key+(n===1?'_one':n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?'_few':'_many')].replace('%d',Kit.number(n));
const preparedValue=()=>prepared.value&&preparedTime.value?prepared.value+'T'+preparedTime.value:'';
// Tant que personne n'y touche, l'heure de préparation suit l'horloge.
function setNow(){const now=localNow();prepared.value=now.slice(0,10);preparedTime.value=now.slice(11,16);}
function preparedAt(){
 const value=preparedValue();if(!value)return '';
 return value.slice(0,10)===localNow().slice(0,10)?t.lp_today+', '+value.slice(11,16):Kit.dateShort(value,{time:true});
}
function describe(){
 const text=preparedAt();
 preparedText.textContent=text?t.lp_prepared_at.replace('%s',text[0].toLocaleLowerCase()+text.slice(1)):t.lp_prepared;
 summary();
}
function openWhen(open){whenFields.hidden=!open;when.setAttribute('aria-expanded',String(open));}
const total=()=>lines.reduce((sum,line)=>sum+line.count,0);
const historyOpen=()=>!historyPanel.hidden;
/* Le résultat s'affiche là où le doigt vient d'appuyer : à la place du bouton sur tablette, dans la barre du bas au téléphone,
   au bas de la liste pour une réimpression. Une réussite s'efface seule, ou dès qu'on ajoute un produit. */
function say(kind='',text='',action=null){
 clearTimeout(noteTimer);note=text?{kind,text,action}:null;
 if(kind==='ok')noteTimer=setTimeout(()=>say(),SENT_MS);
 paintNote();summary();
}
function paintNote(){
 const spot=historyOpen()?spots.history:phone.matches?spots.bar:spots.form;
 for(const box of Object.values(spots))if(box!==spot||!note)Kit.message('ok','',{into:box});
 if(note)Kit.message(note.kind,note.text,{into:spot,action:note.action});
}
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
async function request(action,body){
 const opts={credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}};
 if(body){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
 const r=await fetch(root.dataset.root+'/ajax/product-labels/'+action,opts),result=await r.json();
 if(!r.ok||!result.success){
  if(r.status===422){
   const error=new Error('invalid');
   error.description=typeof result.data?.description==='string'?result.data.description:t.lp_invalid;
   throw error;
  }
  throw Error(result.reason==='shift'?'shift':'request');
 }
 return result.data;
}
// Un appui sur le nom ajoute une étiquette du produit entier ; +5 et +10 en ajoutent plusieurs.
const QUICK=[5,10];
function products(){
 const term=search.value.trim().toLocaleLowerCase();
 const matches=catalog.filter(item=>item.name.toLocaleLowerCase().includes(term));
 list.replaceChildren();
 for(const item of matches){
  const row=el('div','lp-product-row'),button=el('button','lp-product');button.type='button';button.dataset.productId=String(item.id);
  button.append(el('span','lp-product-name',item.name),el('span','lp-product-count'));
  button.onclick=()=>add(item);
  row.append(button);
  for(const amount of QUICK){
   const quick=el('button','lp-product-quick','+'+amount);quick.type='button';quick.dataset.quick=String(amount);
   quick.setAttribute('aria-label','+'+amount+' · '+item.name);
   quick.onclick=()=>add(item,amount);
   row.append(quick);
  }
  list.append(row);
 }
 noMatch.hidden=!catalog.length||matches.length>0;
 paintProducts();
}
function paintProducts(){
 const counts=new Map(),byId=new Map(catalog.map(product=>[String(product.id),product]));
 for(const line of lines)counts.set(line.product_id,(counts.get(line.product_id)??0)+line.count);
 for(const row of list.children){
  const button=row.querySelector('.lp-product'),item=byId.get(button.dataset.productId),count=counts.get(item?.id);
  for(const quick of row.querySelectorAll('.lp-product-quick'))quick.disabled=busy||!canAdd(item,Number(quick.dataset.quick));
  button.disabled=busy;row.classList.toggle('is-queued',Boolean(count));button.classList.toggle('is-queued',Boolean(count));
  button.querySelector('.lp-product-count').textContent=count?'× '+count:'+1';
  button.setAttribute('aria-label',t.lp_add+' · '+(item?.name??'')+(count?' · '+count:''));
 }
}
function canAdd(item,amount){
 const line=lines.find(entry=>entry.product_id===item?.id&&entry.portion_id===null);
 return total()+amount<=MAX_TOTAL&&(line?line.count+amount<=MAX_LINE:lines.length<MAX_LINES&&amount<=MAX_LINE);
}
function add(item,amount=1){
 if(busy)return;
 const line=lines.find(entry=>entry.product_id===item.id&&entry.portion_id===null);
 if(!canAdd(item,amount)){say('error',t.lp_invalid);return;}
 if(line)line.count+=amount;
 else lines.push({product_id:item.id,portion_id:null,count:amount,name:item.name});
 pending=null;say();render();
}
function render(){
 const focused=document.activeElement?.closest('.lp-line [data-focus]')?.dataset.focus;
 lineList.replaceChildren();
 for(const [index,line] of lines.entries()){
  const row=el('li','lp-line'),main=el('div','lp-line-main');
  main.append(el('strong','',line.name));
  const variants=catalog.find(item=>item.id===line.product_id)?.portions??[];
  if(variants.length){
   const select=el('select','k-in');select.disabled=busy;select.dataset.focus='portion-'+index;
   select.setAttribute('aria-label',t.lp_portion+' · '+line.name);
   for(const [id,label] of [['',t.lp_whole],...variants.map(variant=>[String(variant.id),variant.name])]){
    const option=el('option','',label);option.value=id;select.append(option);
   }
   select.value=line.portion_id===null?'':String(line.portion_id);
   select.onchange=()=>{line.portion_id=select.value===''?null:Number(select.value);pending=null;};
   main.append(select);
  }
  // − nombre + ; à 1, la poubelle remplace le − et retire la ligne.
  line.box=Kit.stepper({value:line.count,min:1,name:line.name,remove:true,input:true,
   onChange:value=>{line.count=Math.min(limit(line),Math.max(1,Math.round(value)));pending=null;update();},
   onRemove:()=>{lines.splice(index,1);pending=null;render();lineList.querySelector(`[data-focus="less-${Math.min(index,lines.length-1)}"]`)?.focus();}});
  const [less,input,more]=line.box.children;
  less.dataset.focus='less-'+index;input.dataset.focus='count-'+index;more.dataset.focus='more-'+index;
  input.inputMode='numeric';input.setAttribute('aria-label',t.lp_count+' · '+line.name);
  row.append(main,line.box);lineList.append(row);
 }
 update();
 if(focused){const target=lineList.querySelector(`[data-focus="${focused}"]`);if(target&&!target.disabled)target.focus({preventScroll:true});}
}
// La plus grande quantité possible pour une ligne : 300, et 1 000 étiquettes en tout.
const limit=line=>Math.min(MAX_LINE,MAX_TOTAL-total()+line.count);
function update(){
 for(const line of lines){
  line.box.dataset.max=String(limit(line));
  if(busy)line.box.dataset.disabled='';else delete line.box.dataset.disabled;
  line.box.children[1].disabled=busy;
  Kit.step(line.box,line.count);
 }
 summary();
}
function summary(){
 const sum=total(),sent=note?.kind==='ok';
 if(tabTotal)tabTotal.textContent=sum?'· '+sum:'';
 queueEmpty.hidden=lines.length>0;lineList.hidden=!lines.length;
 send.textContent=busy?t.lp_sending:sum?t.lp_send+' · '+sum:t.lp_send;
 send.disabled=busy||!lines.length;send.setAttribute('aria-busy',String(busy));
 send.hidden=sent&&!phone.matches&&!historyOpen();
 // Téléphone : la barre reste au-dessus des onglets tant que le bouton de la file n'est pas à l'écran.
 barRow.hidden=!lines.length||sendInView;
 sendbar.hidden=barRow.hidden&&spots.bar.hidden;
 find('[data-sendbar-total]').textContent=t.kux_print_queue+' · '+sum;
 find('[data-sendbar-when]').textContent=preparedAt();
 barSend.textContent=busy?t.lp_sending:t.lp_send_short+' · '+sum;barSend.disabled=busy||!lines.length;
 paintProducts();
}
const states={submitted:['ok','check'],failed:['late','alert-triangle'],uncertain:['warn','alert-triangle'],blocked:['warn','alert-triangle'],pending:['idle','clock'],leased:['idle','clock'],submitting:['run','clock'],cancelled:['idle','x']};
const dayName=day=>day===localDay(0).slice(0,10)?t.lp_today:day===localDay(-1).slice(0,10)?t.lp_yesterday:Kit.dateTitle(day);
// Une demande de réimpression garde son numéro : la renvoyer après une coupure n'imprime pas deux fois.
const reprintIds=new Map();
function reprint(job,button){
 const id=String(job.id);
 Kit.drawer({title:t.lp_reprint_title,body:t.lp_confirm_reprint,side:'center',foot:[{label:t.lp_reprint,primary:true,onClick:async dialog=>{
  Kit.close(dialog,true);button.disabled=true;say();
  if(!reprintIds.has(id))reprintIds.set(id,uuid());
  try{await request('reprint',{job_id:id,request_id:reprintIds.get(id)});reprintIds.delete(id);say('ok',t.lp_reprinted);await jobs(true);}
  catch(e){say('error',e.message==='shift'?t.lp_shift:t.lp_failed);button.disabled=false;}
 }}]});
}
// quiet : la mise à jour toutes les 15 s, qui ne dit rien si elle échoue.
async function jobs(quiet=false){
 refresh.disabled=true;
 const focusedJob=document.activeElement?.dataset?.jobId;
 try{
  const data=await request('jobs'),box=find('[data-jobs]'),all=data.jobs??[],first=find('[data-first-day]');
  box.replaceChildren();first.textContent=all.length?t.lp_recent:t.lp_history_empty;
  let lastDay;
  for(const job of all){
   const source=String(job.created_at??''),day=source.slice(0,10),name=dayName(day);
   if(day!==lastDay&&name){
    if(lastDay===undefined&&!box.children.length)first.textContent=name;else box.append(el('h2','lp-day',name));
    lastDay=day;
   }
   let payload;
   try{payload=typeof job.payload_json==='string'?JSON.parse(job.payload_json):job.payload_json;}catch(_){payload={};}
   const quantities=new Map();
   for(const product of payload?.products??[]){
    if(!product.ProductName)continue;
    const quantity=payload.version===0?Number(payload.requested_count)||1:1;
    quantities.set(product.ProductName,(quantities.get(product.ProductName)??0)+quantity);
   }
   const row=el('div','lp-job'),main=el('div'),title=el('p','lp-job-name'),meta=el('div','lp-job-meta');
   for(const [index,[product,quantity]] of [...quantities].entries()){
    const part=el('span');part.append(el('b','',quantity+' ×'),' '+product+(index<quantities.size-1?',':''));title.append(part,' ');
   }
   if(!quantities.size)title.textContent='—';
   const [tone,glyph]=states[job.status]??['idle','circle-alert'],state=el('span','k-state is-'+tone);
   state.append(Kit.icon(glyph,16),el('span','',t['lp_status_'+job.status]??t.lp_status_uncertain));
   meta.append(state,el('span','',source.length>=16?source.slice(11,16):source));
   main.append(title,meta);row.append(main);
   if(['submitted','failed','uncertain'].includes(job.status)){
    const button=el('button',(job.status==='failed'?'k-btn-p':'k-btn')+' lp-reprint');button.type='button';button.dataset.jobId=String(job.id);
    button.append(Kit.icon('printer'),el('span','',t.lp_reprint));
    button.onclick=()=>reprint(job,button);
    row.append(button);
   }
   box.append(row);
  }
  if(focusedJob)box.querySelector(`[data-job-id="${CSS.escape(focusedJob)}"]`)?.focus({preventScroll:true});
  updated.textContent=t.lp_updated.replace('%s',clock());
  if(!quiet&&note?.action&&historyOpen())say();
 }catch(_){if(!quiet&&historyOpen())say('error',t.lp_history_failed,{onClick:()=>jobs()});}
 finally{refresh.disabled=false;}
}
search.addEventListener('input',products);
// Entrée ajoute le produit quand la recherche n'en laisse qu'un.
search.addEventListener('keydown',event=>{if(event.key!=='Enter')return;event.preventDefault();const only=list.children.length===1?catalog.find(item=>String(item.id)===list.querySelector('.lp-product').dataset.productId):null;if(only)add(only);});
when.addEventListener('click',()=>{openWhen(whenFields.hidden);if(!whenFields.hidden){whenFields.scrollIntoView({block:'center'});prepared.focus({preventScroll:true});}});
for(const input of [prepared,preparedTime])input.addEventListener('input',()=>{preparedTouched=true;pending=null;describe();});
setInterval(()=>{if(!preparedTouched&&!busy&&!pending){setNow();describe();}},30000);
barSend.addEventListener('click',()=>{if(send.disabled)return;if(form.requestSubmit)form.requestSubmit(send);else send.click();});
if('IntersectionObserver' in window)new IntersectionObserver(entries=>{sendInView=entries.at(-1).intersectionRatio>.95;summary();},{threshold:[0,.95,1],rootMargin:'0px 0px -76px 0px'}).observe(send);
phone.addEventListener('change',()=>{paintNote();summary();});
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!lines.length)return;
 if(!pending&&!preparedTouched)setNow();
 const value=preparedValue(),count=total();
 if(!value){openWhen(true);form.reportValidity();return;}
 busy=true;say();update();prepared.disabled=preparedTime.disabled=when.disabled=search.disabled=true;
 let result;
 try{
  pending??={request_id:uuid(),prepared_at:new Date(value).toISOString().replace('.000Z','Z'),lines:lines.map(({product_id,portion_id,count})=>({product_id,portion_id,count}))};
  await request('create',pending);
  lines=[];pending=null;preparedTouched=false;setNow();openWhen(false);
  result=['ok',counted('lp_sent',count)];
 }catch(e){
  if(e.message==='invalid'){pending=null;result=['error',e.description];}
  else result=['error',e.message==='shift'?t.lp_shift:t.lp_failed];
 }
 busy=false;prepared.disabled=preparedTime.disabled=when.disabled=false;search.disabled=!catalog.length;
 render();describe();say(...result);
 if(result[0]==='ok')jobs(true);
});
refresh.addEventListener('click',()=>jobs());
// La page des impressions ouverte se met à jour toute seule.
const watching=()=>historyOpen()&&document.visibilityState==='visible'&&!refresh.disabled;
setInterval(()=>{if(watching())jobs(true);},15000);
document.addEventListener('visibilitychange',()=>{if(watching())jobs(true);});
// Changer de page efface le message et montre l'état du moment (la bascule elle-même est dans kitchen-ux.js).
new MutationObserver(()=>{say();if(historyOpen())jobs();else measure();}).observe(historyPanel,{attributes:true,attributeFilter:['hidden']});
// Tablette : les deux cartes vont du haut de la page aux onglets. Téléphone : la barre d'envoi a la largeur des cartes.
function measure(){
 const print=document.getElementById('kux-section-labels');if(print.hidden)return;
 const box=print.getBoundingClientRect();root.style.setProperty('--lp-top',Math.round(box.top+scrollY)+'px');root.style.setProperty('--lp-side',Math.round(box.left)+'px');
}
if('ResizeObserver' in window)new ResizeObserver(measure).observe(root);
addEventListener('resize',measure);
async function load(){
 const failed=find('[data-load-error]');
 try{
  const data=await request('catalog');
  Kit.message('error','',{into:failed});
  catalog=data.products??[];
  search.disabled=!catalog.length;find('[data-empty-catalog]').hidden=catalog.length>0;
  find('[data-printer-note]').hidden=Boolean(data.printer_configured);
  products();summary();
 }catch(_){Kit.message('error',t.lp_load_failed,{into:failed,action:{onClick:load}});}
}
setNow();describe();measure();load();jobs(!historyOpen());
})();
