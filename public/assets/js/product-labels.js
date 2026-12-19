(()=>{'use strict';
const root=document.getElementById('product-labels');if(!root)return;
const t=JSON.parse(root.querySelector('[data-messages]').textContent),find=s=>root.querySelector(s);
const search=find('[data-search]'),list=find('[data-products]'),noMatch=find('[data-no-match]'),lineList=find('[data-lines]'),queueEmpty=find('[data-queue-empty]'),send=find('[data-send]'),notice=find('[data-notice]'),prepared=find('[data-prepared]'),preparedTime=find('[data-prepared-time]'),preparedText=find('[data-prepared-text]'),tabTotal=find('[data-tab-total]'),refresh=find('[data-refresh]');
const form=find('[data-submit]'),sendbar=find('[data-sendbar]'),barSend=find('[data-sendbar-send]'),autoBox=find('[data-auto]'),autoText=find('[data-auto-text]'),historyPanel=document.getElementById('kux-section-printed');
const MAX_LINE=300,MAX_TOTAL=1000,MAX_LINES=100;
let catalog=[],lines=[],pending=null,busy=false,preparedTouched=false,sendInView=false;
const uuid=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
// Until someone edits it, the preparation time follows the clock.
const localNow=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const lang=document.documentElement.lang||undefined,clock=new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit'});
const preparedValue=()=>prepared.value&&preparedTime.value?prepared.value+'T'+preparedTime.value:'';
function setNow(){const now=localNow();prepared.value=now.slice(0,10);preparedTime.value=now.slice(11,16);}
// Readable preparation time (« Aujourd'hui, 19:33 »), with a hint while it follows the clock.
function when(){
 const value=preparedValue(),date=new Date(value);if(!value||Number.isNaN(date.getTime()))return '';
 const day=value.slice(0,10)===localNow().slice(0,10)?t.lp_today:date.toLocaleDateString(lang,{weekday:'long',day:'numeric',month:'long'});
 return day+', '+clock.format(date);
}
function describe(){
 preparedText.replaceChildren();const text=when();
 if(text){preparedText.append(el('strong','',text));if(!preparedTouched)preparedText.append(' · '+t.lp_follows_clock);}
 summary();
}
setNow();
const total=()=>lines.reduce((sum,line)=>sum+line.count,0);
const say=(text,tone='')=>{notice.textContent=text;notice.dataset.tone=tone;};
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function icon(name){const node=el('i','bi '+name);node.setAttribute('aria-hidden','true');return node;}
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
// Product list: one tap on the name adds a label of the whole product; +5 and +10 add more at once.
const QUICK=[5,10];
function products(){
 const term=search.value.trim().toLocaleLowerCase();
 const matches=catalog.filter(item=>item.name.toLocaleLowerCase().includes(term));
 list.replaceChildren();
 for(const item of matches){
  const row=el('div','lp-product-row'),button=el('button','lp-product');button.type='button';button.dataset.productId=String(item.id);
  button.append(el('span','lp-product-name',item.name));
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
  button.querySelector('.lp-product-count, i')?.remove();
  button.append(count?el('span','lp-product-count','× '+count):el('span','lp-product-count lp-product-add','+1'));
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
 if(!canAdd(item,amount)){say(t.lp_invalid,'error');return;}
 if(line)line.count+=amount;
 else lines.push({product_id:item.id,portion_id:null,count:amount,name:item.name,portionName:t.lp_whole});
 pending=null;say('');render();
}
function render(){
 const focused=document.activeElement?.dataset?.focus;
 lineList.replaceChildren();
 const sum=total();
 for(const [index,line] of lines.entries()){
  const row=el('li','lp-line'),main=el('div','lp-line-main');
  main.append(el('strong','',line.name));
  const variants=catalog.find(item=>item.id===line.product_id)?.portions??[];
  if(variants.length){
   const select=el('select');select.disabled=busy;select.dataset.focus='portion-'+index;
   select.setAttribute('aria-label',t.lp_portion+' · '+line.name);
   for(const [id,label] of [['',t.lp_whole],...variants.map(variant=>[String(variant.id),variant.name])]){
    const option=el('option','',label);option.value=id;select.append(option);
   }
   select.value=line.portion_id===null?'':String(line.portion_id);
   select.onchange=()=>{line.portion_id=select.value===''?null:Number(select.value);line.portionName=select.selectedOptions[0]?.textContent??'';pending=null;};
   main.append(select);
  }else main.append(el('small','',t.lp_whole));
  const stepper=el('div','lp-stepper'),input=el('input');
  input.type='number';input.min='1';input.max=String(MAX_LINE);input.step='1';input.inputMode='numeric';
  input.value=String(line.count);input.disabled=busy;input.dataset.focus='count-'+index;
  input.setAttribute('aria-label',t.lp_count+' · '+line.name);
  input.oninput=()=>{const n=Number(input.value);if(Number.isInteger(n)&&n>=1&&n<=MAX_LINE&&total()-line.count+n<=MAX_TOTAL){line.count=n;pending=null;summary();}};
  input.onchange=()=>{if(Number(input.value)!==line.count)say(t.lp_invalid,'error');render();};
  function step(label,delta){
   const button=el('button','',label);button.type='button';button.dataset.focus=(delta<0?'minus':'plus')+Math.abs(delta)+'-'+index;
   button.setAttribute('aria-label',label+' · '+line.name);
   button.disabled=busy||line.count+delta<1||line.count+delta>MAX_LINE||sum+delta>MAX_TOTAL;
   button.onclick=()=>{line.count+=delta;pending=null;render();};return button;
  }
  // −1 · nombre · +1 +5 +10 : les ajouts courants en un geste.
  stepper.append(step('−1',-1),input,step('+1',1),step('+5',5),step('+10',10));
  const remove=el('button','lp-remove');remove.type='button';remove.append(icon('bi-trash'));remove.dataset.focus='remove-'+index;
  remove.setAttribute('aria-label',t.lp_remove+' · '+line.name);remove.disabled=busy;
  remove.onclick=()=>{lines.splice(index,1);pending=null;render();if(!lines.length)search.focus();};
  row.append(main,stepper,remove);lineList.append(row);
 }
 if(focused){const target=lineList.querySelector(`[data-focus="${focused}"]`);if(target&&!target.disabled)target.focus();}
 summary();
}
function summary(){
 const sum=total();
 find('[data-total]').value=String(sum);
 if(tabTotal)tabTotal.textContent=sum?'· '+sum:'';
 queueEmpty.hidden=lines.length>0;
 send.textContent=sum?t.lp_send+' · '+sum:t.lp_send;
 send.disabled=busy||!lines.length;
 // Phone: the send bar stays above the tabs while the queue's own button is off screen.
 sendbar.hidden=!lines.length||sendInView;
 find('[data-sendbar-total]').textContent=(t.kux_print_queue??t.lp_send)+' · '+sum;
 find('[data-sendbar-when]').textContent=when();
 barSend.textContent=t.lp_send_short+' · '+sum;barSend.disabled=busy||!lines.length;
 paintProducts();
}
const tones={submitted:['ok','bi-check2'],failed:['error','bi-exclamation-triangle'],uncertain:['warn','bi-exclamation-triangle'],blocked:['warn','bi-exclamation-triangle'],pending:['wait','bi-hourglass-split'],leased:['wait','bi-hourglass-split'],submitting:['wait','bi-send'],cancelled:['muted','bi-dash-lg']};
// auto: the 15 s refresh of the open history page, which stays quiet on errors.
async function jobs(auto=false){
 refresh.disabled=true;
 const focusedJob=document.activeElement?.dataset?.jobId;
 try{
  const data=await request('jobs'),box=find('[data-jobs]'),all=data.jobs??[];
  box.replaceChildren();find('[data-jobs-empty]').hidden=all.length>0;
  let lastDay;
  for(const job of all){
   const source=String(job.created_at??''),day=source.slice(0,10);
   if(day!==lastDay&&/^\d{4}-\d{2}-\d{2}$/.test(day)){
    const date=new Date(day+'T12:00:00Z');
    box.append(el('h3','kux-label-history-day',Number.isNaN(date.getTime())?day:date.toLocaleDateString(document.documentElement.lang||undefined,{dateStyle:'long',timeZone:'UTC'})));
    lastDay=day;
   }
   let payload;
   try{payload=typeof job.payload_json==='string'?JSON.parse(job.payload_json):job.payload_json;}catch(_){payload={};}
   const quantities=new Map(),extra=[];let title;
   if(payload?.kind==='recipe'){
    // Étiquette de recette : nom, lot et bac, puis DLC et opérateur (docs/recipe-label-printing.md § 7).
    const index=Number(payload.container_index),count=Number(payload.container_count);
    title=[payload.recipe?.name,payload.lot?(t.rl_label_lot??'')+' '+payload.lot:null,count>1&&index>0?index+'/'+count:null].filter(Boolean).join(' · ');
    const until=payload.expires_at?new Date(payload.expires_at):null;
    if(until&&!Number.isNaN(until.getTime()))extra.push((t.rl_history_expiry??'%s').replace('%s',until.toLocaleDateString(lang,{weekday:'short',day:'2-digit',month:'2-digit'})+' '+clock.format(until)));
    if(payload.operator?.name)extra.push((t.rl_history_by??'%s').replace('%s',String(payload.operator.name)));
   }
   for(const product of payload?.products??[]){
    if(!product.ProductName)continue;
    const quantity=payload.version===0?Number(payload.requested_count)||1:1;
    quantities.set(product.ProductName,(quantities.get(product.ProductName)??0)+quantity);
   }
   const row=el('div','lp-job'),main=el('div'),meta=el('div','lp-job-meta');
   main.append(el('strong','lp-job-name',title||Array.from(quantities,([name,quantity])=>`${name} · ${quantity}`).join(', ')||'—'));
   const [tone,glyph]=tones[job.status]??['muted','bi-dash-lg'],status=el('span','lp-status lp-status--'+tone);
   status.append(icon(glyph),el('span','',t['lp_status_'+job.status]??job.status));
   meta.append(status,el('span','',source.length>=16?source.slice(11,16):source),...extra.map(text=>el('span','',text)));
   main.append(meta);row.append(main);
   if(['submitted','failed','uncertain'].includes(job.status)){
    const button=el('button','lp-reprint'+(job.status==='failed'?'':' is-secondary'),t.lp_reprint);button.type='button';button.dataset.jobId=String(job.id);
    let retryId=null;
    button.onclick=async()=>{
     if(!confirm(t.lp_confirm_reprint))return;
     button.disabled=true;retryId??=uuid();
     try{await request('reprint',{job_id:String(job.id),request_id:retryId});say(t.lp_queued,'ok');await jobs();}
     catch(e){say(e.message==='shift'?t.lp_shift:t.lp_failed,'error');button.disabled=false;}
    };
    row.append(button);
   }
   box.append(row);
  }
  if(focusedJob)box.querySelector(`[data-job-id="${CSS.escape(focusedJob)}"]`)?.focus();
  autoBox.hidden=false;autoText.textContent=t.lp_auto_refresh+' · '+clock.format(new Date());
 }catch(_){if(!auto)say(t.lp_failed,'error');}
 finally{refresh.disabled=false;}
}
search.addEventListener('input',products);
// Enter adds the product when the search leaves exactly one.
search.addEventListener('keydown',event=>{if(event.key!=='Enter')return;event.preventDefault();const only=list.children.length===1?catalog.find(item=>String(item.id)===list.children[0].dataset.productId):null;if(only)add(only);});
for(const input of [prepared,preparedTime])input.addEventListener('input',()=>{preparedTouched=true;pending=null;describe();});
// Until someone edits it, the preparation time keeps following the clock.
setInterval(()=>{if(!preparedTouched&&!busy&&!pending){setNow();describe();}},30000);
barSend.addEventListener('click',()=>{if(send.disabled)return;if(form.requestSubmit)form.requestSubmit(send);else send.click();});
if('IntersectionObserver' in window)new IntersectionObserver(entries=>{sendInView=entries.some(entry=>entry.isIntersecting);summary();},{rootMargin:'0px 0px -160px 0px'}).observe(send);
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!lines.length)return;
 if(!pending&&!preparedTouched)setNow();
 const value=preparedValue();if(!value)return;
 busy=true;render();prepared.disabled=preparedTime.disabled=true;search.disabled=true;say(t.lp_sending);
 try{
  pending??={request_id:uuid(),prepared_at:new Date(value).toISOString().replace('.000Z','Z'),lines:lines.map(({product_id,portion_id,count})=>({product_id,portion_id,count}))};
  await request('create',pending);
  lines=[];pending=null;preparedTouched=false;setNow();say(t.lp_queued,'ok');await jobs();
 }catch(e){
  if(e.message==='invalid'){pending=null;say(e.description,'error');}
  else say(e.message==='shift'?t.lp_shift:t.lp_failed,'error');
 }finally{busy=false;prepared.disabled=preparedTime.disabled=false;search.disabled=!catalog.length;render();describe();}
});
refresh.addEventListener('click',()=>jobs());
// The open history page refreshes itself every 15 s (same request as the button).
const historyOpen=()=>historyPanel&&!historyPanel.hidden&&document.visibilityState==='visible';
setInterval(()=>{if(historyOpen()&&!refresh.disabled)jobs(true);},15000);
document.addEventListener('visibilitychange',()=>{if(historyOpen()&&!refresh.disabled)jobs(true);});
// Opening the history page shows the latest state of the printer.
root.querySelector('a[href="#kux-section-printed"]')?.addEventListener('click',()=>{if(!refresh.disabled)jobs();});
(async()=>{
 describe();
 try{
  const data=await request('catalog');
  // L'onglet Recettes (product-label-recipes.js) lit le même catalogue.
  root.lpCatalog=data??{};root.dispatchEvent(new CustomEvent('lp:catalog',{detail:root.lpCatalog}));
  catalog=data?.products??[];
  search.disabled=!catalog.length;find('[data-empty-catalog]').hidden=catalog.length>0;
  find('[data-printer-note]').hidden=Boolean(data.printer_configured);
  products();summary();
  await jobs();
 }catch(_){if(root.lpCatalog===undefined){root.lpCatalog=null;root.dispatchEvent(new CustomEvent('lp:catalog',{detail:null}));}say(t.lp_failed,'error');}
})();
// Une étiquette de recette envoyée : l'historique la montre tout de suite.
root.addEventListener('lp:queued',()=>{if(!refresh.disabled)jobs();});
})();
