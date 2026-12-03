(()=>{'use strict';const root=document.getElementById('product-labels');if(!root)return;const t=JSON.parse(root.querySelector('[data-messages]').textContent),find=s=>root.querySelector(s),product=find('[data-product]'),portion=find('[data-portion]'),count=find('[data-count]'),send=find('[data-send]'),notice=find('[data-notice]'),prepared=find('[data-prepared]');let catalog=[],lines=[],pending=null,busy=false;
const uuid=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),now=new Date();prepared.value=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,19);
const cell=(row,value)=>{const td=document.createElement('td');td.textContent=value;row.append(td);return td;};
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
function portions(){portion.replaceChildren();const opt=document.createElement('option');opt.value='';opt.textContent=t.lp_whole;portion.append(opt);for(const p of catalog.find(p=>p.id===Number(product.value))?.portions??[]){const o=document.createElement('option');o.value=p.id;o.textContent=p.name;portion.append(o);}portion.disabled=!product.value;}
function products(){
 const id=product.value,term=find('[data-search]').value.trim().toLocaleLowerCase();
 product.replaceChildren();
 for(const item of catalog.filter(item=>item.name.toLocaleLowerCase().includes(term))){
  const option=document.createElement('option');option.value=item.id;option.textContent=item.name;product.append(option);
 }
 product.value=[...product.options].some(option=>option.value===id)?id:product.options[0]?.value??'';
 product.disabled=!product.value;
 find('[data-add-button]').disabled=busy||!product.value;
 portions();
}
function render(){
 const tbody=find('[data-lines]');tbody.replaceChildren();
 const total=lines.reduce((sum,line)=>sum+line.count,0);
 for(const [index,line] of lines.entries()){
  const row=document.createElement('tr');cell(row,line.name);
  const variants=catalog.find(item=>item.id===line.product_id)?.portions??[];
  const formatCell=cell(row,line.portionName);
  if(variants.length){
   const select=document.createElement('select');select.disabled=busy;
   select.setAttribute('aria-label',t.lp_portion+' · '+line.name);
   for(const [id,label] of [['',t.lp_whole],...variants.map(variant=>[String(variant.id),variant.name])]){
    const option=document.createElement('option');option.value=id;option.textContent=label;select.append(option);
   }
   select.value=line.portion_id===null?'':String(line.portion_id);
   select.onchange=()=>{line.portion_id=select.value===''?null:Number(select.value);line.portionName=select.selectedOptions[0]?.textContent??'';pending=null;};
   formatCell.replaceChildren(select);
  }
  const control=cell(row,'');control.className='kux-label-stepper';
  const output=document.createElement('output');output.value=String(line.count);
  function step(label,delta){
   const button=document.createElement('button');button.type='button';button.textContent=label;
   button.setAttribute('aria-label',(delta<0?'−1':'+1')+' '+line.name);
   button.disabled=busy||line.count+delta<1||line.count+delta>300||total+delta>1000;
   button.onclick=()=>{line.count+=delta;pending=null;render();};return button;
  }
  control.append(step('−',-1),output,step('+',1));
  const remove=document.createElement('button');remove.type='button';
  remove.innerHTML='<i class="bi bi-trash" aria-hidden="true"></i>';
  remove.setAttribute('aria-label',t.lp_remove+' '+line.name);remove.disabled=busy;
  remove.onclick=()=>{lines.splice(index,1);pending=null;render();};cell(row,'').append(remove);tbody.append(row);
 }
 const result=find('[data-total]');if(result)result.value=String(total);
 send.textContent=total?t.lp_send+' · '+total:t.lp_send;
 send.disabled=busy||!lines.length;
}
async function jobs(){
 try{
  const data=await request('jobs'),tbody=find('[data-jobs]');
  tbody.replaceChildren();
  let lastDay;
  for(const job of data.jobs??[]){
   const source=String(job.created_at??''),day=source.slice(0,10);
   if(day!==lastDay&&/^\d{4}-\d{2}-\d{2}$/.test(day)){
    const header=document.createElement('tr'),heading=document.createElement('th');
    heading.colSpan=4;heading.scope='rowgroup';
    const date=new Date(day+'T12:00:00Z');
    heading.textContent=Number.isNaN(date.getTime())?day:date.toLocaleDateString(document.documentElement.lang||undefined,{dateStyle:'long',timeZone:'UTC'});
    header.className='kux-label-history-day';header.append(heading);tbody.append(header);lastDay=day;
   }
   const row=document.createElement('tr');
   let payload;
   try{payload=typeof job.payload_json==='string'?JSON.parse(job.payload_json):job.payload_json;}catch(_){payload={};}
   const quantities=new Map();
   for(const product of payload?.products??[]){
    if(!product.ProductName)continue;
    const quantity=payload.version===0?Number(payload.requested_count)||1:1;
    quantities.set(product.ProductName,(quantities.get(product.ProductName)??0)+quantity);
   }
   cell(row,Array.from(quantities,([name,quantity])=>`${name} · ${quantity}`).join(', '));
   cell(row,t['lp_status_'+job.status]??job.status);
   cell(row,source.length>=16?source.slice(11,16):source);
   const action=cell(row,'');
   if(['submitted','failed','uncertain'].includes(job.status)){
    const button=document.createElement('button');button.type='button';button.textContent=t.lp_reprint;
    if(job.status!=='failed')button.classList.add('kux-secondary-reprint');
    let retryId=null;
    button.onclick=async()=>{
     if(!confirm(t.lp_confirm_reprint))return;
     button.disabled=true;retryId??=uuid();
     try{await request('reprint',{job_id:String(job.id),request_id:retryId});notice.textContent=t.lp_queued;await jobs();}
     catch(e){notice.textContent=e.message==='shift'?t.lp_shift:t.lp_failed;button.disabled=false;}
    };
    action.append(button);
   }
   tbody.append(row);
  }
 }catch(_){notice.textContent=t.lp_failed;}
}
find('[data-search]').addEventListener('input',products);product.addEventListener('change',portions);prepared.addEventListener('input',()=>pending=null);
find('[data-add]').addEventListener('submit',e=>{e.preventDefault();if(busy)return;const p=catalog.find(p=>p.id===Number(product.value)),n=Number(count.value);if(!p||!Number.isInteger(n)||n<1||n>300||lines.length>=100||lines.reduce((s,l)=>s+l.count,0)+n>1000){notice.textContent=t.lp_invalid;return;}lines.push({product_id:p.id,portion_id:portion.value===''?null:Number(portion.value),count:n,name:p.name,portionName:portion.selectedOptions[0]?.textContent??''});pending=null;render();});
find('[data-submit]').addEventListener('submit',async e=>{e.preventDefault();if(busy||!lines.length||!prepared.value)return;busy=true;render();find('[data-add-button]').disabled=true;prepared.disabled=true;notice.textContent=t.lp_sending;
try{pending??={request_id:uuid(),prepared_at:new Date(prepared.value).toISOString().replace('.000Z','Z'),lines:lines.map(({product_id,portion_id,count})=>({product_id,portion_id,count}))};await request('create',pending);lines=[];pending=null;notice.textContent=t.lp_queued;await jobs();}catch(e){
 if(e.message==='invalid'){pending=null;notice.textContent=e.description;}
 else notice.textContent=e.message==='shift'?t.lp_shift:t.lp_failed;
}finally{busy=false;prepared.disabled=false;find('[data-add-button]').disabled=!product.value;render();}});
find('[data-refresh]').onclick=jobs;
(async()=>{try{const data=await request('catalog');catalog=data.products??[];products();find('[data-empty-catalog]').hidden=catalog.length>0;if(!data.printer_configured)notice.textContent=t.lp_no_printer;await jobs();}catch(_){notice.textContent=t.lp_failed;}})();
})();
