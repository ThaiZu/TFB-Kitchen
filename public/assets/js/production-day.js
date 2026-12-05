(()=>{
'use strict';
const root=document.getElementById('production-day'),seed=document.getElementById('pd-seed');if(!root||!seed)return;
let sheet=JSON.parse(seed.textContent);const t=JSON.parse(document.getElementById('pd-translations').textContent),$=id=>document.getElementById(id),tr=k=>t['day_'+k]||k;
// A window open until closing (« 14:00 + ») has no end time: its texts say « closing », in their own wording where the language needs it.
const format=(key,values)=>{const closing=values.time==='',template=closing&&t['day_'+key+'_closing']?t['day_'+key+'_closing']:tr(key);return Object.entries(closing?{...values,time:tr('gauge_closing')}:values).reduce((text,[k,v])=>text.replaceAll('{'+k+'}',String(v)),template);};
const businessDateLabel=date=>{
 const parsed=new Date(date+'T12:00:00Z');
 return Number.isNaN(parsed.getTime())?date:new Intl.DateTimeFormat(document.documentElement.lang||undefined,{dateStyle:'long',timeZone:'UTC'}).format(parsed);
};
const footer=$('pd-footer'),tabbar=document.querySelector('.app-tabbar-bar'),dock=elDock();
function elDock(){const node=document.createElement('div');node.className='pd-bottom-dock';root.append(node);node.append(footer);if(tabbar)node.append(tabbar);return node;}
function sizeFooter(){const height=dock.getBoundingClientRect().height;root.style.paddingBottom=(height+24)+'px';root.style.setProperty('--pd-dock-height',height+'px');root.style.setProperty('--pd-topbar-height',(document.querySelector('.app-topbar')?.getBoundingClientRect().height||80)+'px');}
if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(sizeFooter);observer.observe(dock);}window.addEventListener('resize',sizeFooter);window.visualViewport?.addEventListener('resize',sizeFooter);

const body=$('pd-body'),dialog=$('pd-dialog'),notice=$('pd-feedback');let addProductAction=null;let closingReached=false,openingStep=0,openingReached=0,preparation=new Map();let page=root.dataset.view,opening=new Map(),closing=new Map(),filter='SSL',openingFilters={life:'',group:'',category:'',search:''},sending=false,loading=false,navigating=false,needsRefresh=false,photoTasks=0,busyButton=null,pending=null,modalSave=null,bakeWindows=null,bakeGeneration=0,stockValues=null,closingCursor=0,carryCursor=0,nightCursor=0,productionCursor=0,prepareCursor=0,batchData=null,walkMode=root.dataset.walkMode==='card'?'card':'list';
const nightConfirmed=new Set(),productionConfirmed=new Set();
const overdue=()=>!!sheet.late_closing||sheet.opening_blocker?.reason==='previous_open';
const wizard=()=>sheet.wizard_version===2,closingWizard=()=>sheet.closing_wizard_version===1,prepCatalog=()=>sheet.preparation_products||sheet.products,prepWritable=()=>!overdue()&&root.dataset.shift==='1'&&(sheet.can_prepare??(sheet.status==='OPEN'&&!sheet.late_closing));
const productionDayKey=()=>`kitchen-production-day:${sheet.shop_id}:${sheet.date}:${sheet.sector_id??0}`;
const storageKey=productionDayKey(),writable=()=>!sheet.read_only&&root.dataset.shift==='1',stock=p=>Number(p.stock_quantity),product=id=>sheet.products.find(p=>p.id_product===Number(id))||prepCatalog().find(p=>p.id_product===Number(id))||(sheet.stock_products||[]).find(p=>p.id_product===Number(id));
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,fn,disabled=false)=>{const n=el('button',text);n.type='button';n.disabled=disabled;n.addEventListener('click',fn);return n;};
function message(text,error=false){notice.textContent=error?text:'';notice.hidden=!error;notice.className=error?'pd-warning':'';}
const isPdm=p=>Number(p?.is_pdm)===1;
const portionEditor=(input,p)=>window.KitchenPortions?.decorate(input,p,{whole:tr('whole_product'),portion:tr('portion'),quantity:tr('quantity'),pieces:tr('pieces')})||input;
const portionEvidence=input=>window.KitchenPortions?.evidence(input)||{};
const fractional=p=>weighted(p)||((p?.stock_portions?.length||0)+(p?.portions?.length||0))>0||(scale(p?.in_stock??'0')||0)%10000!==0;
const weighted=p=>p&&(p.unit==='kg'||Number(p.is_divisible)===1||Number(p.is_piece_based)===0);
const scale=n=>{const m=String(n).replace(',','.').match(/^(0|[1-9]\d{0,7})(?:\.(\d{1,4}))?$/);return m?Number(m[1])*10000+Number((m[2]||'').padEnd(4,'0')):null;};
const decimal=n=>{const a=Math.abs(n);return (n<0?'-':'')+Math.floor(a/10000)+(a%10000?'.'+String(a%10000).padStart(4,'0').replace(/0+$/,''):'');};
const difference=(a,b)=>decimal(scale(a)-scale(b));
// « 1 pièce », « 2 pièces » : singular only for exactly one piece.
const unit=(p,value)=>weighted(p)?'kg':tr(value!==undefined&&Math.abs(scale(value))===10000?'piece':'pieces');
let quantityId=0;
function quantity(value=0,readonly=false,p=null){const n=el('input');n.type='number';n.id='pd-quantity-'+(++quantityId);n.min='0';n.max='99999999';n.step=fractional(p)?'0.0001':'1';n.inputMode=fractional(p)?'decimal':'numeric';n.value=String(value);n.required=true;n.readOnly=readonly;return n;}
function valid(n,p=null){const v=scale(n);return v!==null&&(p===null||fractional(p)||v%10000===0);}
function modalQuantity(input,p,{inputFirst=false}={}){
 if(input.readOnly)return input;
 const wrap=el('fieldset',undefined,'pd-quantity-control'),editor=portionEditor(input,p);
 wrap.disabled=input.disabled;
 input._quantityControl=wrap;
 if(inputFirst)wrap.append(editor);
 for(const sign of [-1,1]){
  const group=el('div',undefined,'pd-quantity-buttons');
  for(const amount of sign<0?[10,5,1]:[1,5,10]){
   const b=btn((sign<0?'−':'+')+amount,()=>{
    if(window.KitchenPortions?.change(input,sign*amount))return;
    const current=scale(input.value)||0,max=scale(input.max)||999999990000;
    input.value=decimal(Math.max(0,Math.min(max,current+sign*amount*10000)));
    input.dispatchEvent(new Event('input',{bubbles:true}));
   });
   b.dataset.quantityDelta=String(sign*amount);
   b.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' '+amount+' '+unit(p));
   group.append(b);
  }
  wrap.append(group);
  if(!inputFirst&&sign<0)wrap.append(editor);
 }
 return wrap;
}
const photoEntries=new WeakMap();
// A photo leaves the tablet as a JPEG of at most 1600 px, under an id chosen here, to the existing photo route of the day.
const photoId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
async function photoJpeg(file){
 if(file.size>20971520||!file.type.startsWith('image/'))throw Error();
 const image=await createImageBitmap(file),ratio=Math.min(1,1600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
 const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);image.close();
 return canvas.toDataURL('image/jpeg',.85).split(',')[1];
}
async function photoSend(p,entry){
 try{
  const r=await fetch(root.dataset.root+'/production-day/photos',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},body:JSON.stringify({id_product:p.id_product,upload_id:entry.id,base64:entry.base64})}),j=await r.json();
  if(!r.ok||j.success!==true||j.data?.id!==entry.id)throw Error();
  entry.status='done';
 }catch(_){entry.status='error';}
}
// The « Photo » tile of the mockups, in a row's tiles: a tap takes a picture or chooses one, which replaces the previous one. The tile
// then says the photo is taken; a failed upload says so and is tried again by a new tap.
function photoTile(p,draft,onChange,{need='photo',done='photo_taken'}={}){
 const tile=el('label',undefined,'pd-photo-tile'),text=el('span'),input=el('input');
 input.type='file';input.accept='image/*';input.dataset.wastePhotoInput='gallery';input.setAttribute('aria-label',tr(need)+' — '+p.name);
 tile.append(text,input);
 const entries=photoEntries.get(draft)||(draft.photo_ids||[]).map(id=>({id,status:'done',base64:null}));
 photoEntries.set(draft,entries);draft.photo_ids=draft.photo_ids||[];
 function show(notify=true){
  draft.photo_ids=entries.filter(e=>e.status==='done').map(e=>e.id);
  const busy=entries.some(e=>e.status==='loading'),failed=entries.some(e=>e.status==='error'),ready=draft.photo_ids.length>0&&!busy;
  text.textContent=busy?tr('photo_uploading'):failed?tr('photo_retry'):ready?tr(done):tr(need);
  tile.classList.toggle('is-done',ready);tile.classList.toggle('is-busy',busy);tile.classList.toggle('is-failed',failed&&!busy);
  input.disabled=busy||!writable();
  if(notify)onChange();
 }
 input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  const entry={id:photoId(),status:'loading',base64:null};entries.splice(0,entries.length,entry);photoBusy(1);show();
  try{entry.base64=await photoJpeg(file);await photoSend(p,entry);}catch(_){entry.status='error';}
  finally{photoBusy(-1);show();}
 };
 show(false);
 return tile;
}
function photosReady(draft){const entries=photoEntries.get(draft)||[];return entries.length>0&&entries.every(e=>e.status==='done')&&(draft.photo_ids||[]).length===entries.length;}
function photoBusy(delta){photoTasks+=delta;dialog.querySelectorAll('#pd-dialog-cancel,#pd-dialog-back,.pd-adjust-footer button,.pd-restore').forEach(n=>n.disabled=photoTasks>0||sending||loading||navigating);}
function wastePhotos(container,p,draft,onChange=()=>{}){const wrap=el('section',undefined,'pd-waste-photos'),list=el('div',undefined,'pd-photo-list'),status=el('p',undefined,'pd-warning'),controls=el('div',undefined,'pd-photo-controls');wrap.append(el('p',tr('photos_required')),controls,list,status);status.setAttribute('role','status');const entries=photoEntries.get(draft)||(draft.photo_ids||[]).map(id=>({id,status:'done',base64:null}));photoEntries.set(draft,entries);draft.photo_ids=draft.photo_ids||[];
function renderPhotos(notify=true){draft.photo_ids=entries.filter(e=>e.status==='done').map(e=>e.id);list.replaceChildren();for(const entry of entries){const item=el('div',undefined,'pd-photo-item');if(entry.base64){const img=el('img');img.src='data:image/jpeg;base64,'+entry.base64;img.alt=tr('photo_preview');item.append(img);}item.append(el('span',entry.status==='done'?tr('photo_ready'):entry.status==='error'?tr('photo_failed'):tr('photo_uploading')));if(entry.status==='error'&&entry.base64)item.append(btn(tr('retry'),()=>upload(entry)));item.append(btn(tr('remove_photo'),()=>{entries.splice(entries.indexOf(entry),1);renderPhotos();}));if(entry.status==='loading')item.classList.add('pd-photo-loading');list.append(item);}const uploading=entries.some(e=>e.status==='loading');controls.querySelectorAll('input').forEach(n=>{n.disabled=uploading||sending||loading;delete n.dataset.baseDisabled;});if(notify)onChange();}
async function upload(entry){photoBusy(1);try{entry.status='loading';renderPhotos();await photoSend(p,entry);renderPhotos();}finally{photoBusy(-1);}}
async function addFiles(files){photoBusy(1);try{status.textContent='';if(files.length+entries.length>10){status.textContent=tr('photo_limit');return;}for(const file of files){const entry={id:photoId(),status:'loading',base64:null};entries.push(entry);renderPhotos();try{entry.base64=await photoJpeg(file);await upload(entry);}catch(_){entry.status='error';status.textContent=tr('photo_failed');renderPhotos();}}}finally{photoBusy(-1);}}
for(const camera of [true,false]){const label=el('label',tr(camera?'take_photo':'choose_photos'),'pd-photo-picker'),input=el('input');input.type='file';input.accept='image/*';if(camera)input.setAttribute('capture','environment');else input.multiple=true;input.dataset.wastePhotoInput=camera?'camera':'gallery';input.onchange=()=>{addFiles([...input.files]);input.value='';};label.append(input);controls.append(label);}container.append(wrap);queueMicrotask(()=>renderPhotos(false));return wrap;}
// Carry review, daytime production and tomorrow preparation edit native quantities with fraction shortcuts.
function carryStepper(input,p,{weightStep=false}={}){
 const wrap=el('div',undefined,'pd-stepper pd-carry-stepper');
 const portions=weighted(p)?[]:(p.portions||[]),fractions=portions.map(part=>Math.round(part.numerator*10000/part.denominator)).filter(n=>n>0&&n<10000),fraction=weighted(p)&&weightStep?1000:fractions.length?Math.min(...fractions):0;
 for(const sign of [-1,1]){
  const group=el('div',undefined,'pd-stepper-buttons');
  const amounts=fraction?(sign<0?[fraction,100000,10000]:[10000,100000,fraction]):(sign<0?[100000,50000,10000]:[10000,50000,100000]);
  for(const amount of amounts){
   const part=portions.find(part=>Math.round(part.numerator*10000/part.denominator)===amount),amountLabel=amount===fraction&&part?part.numerator+'/'+part.denominator:decimal(amount),delta=sign*amount,label=(sign<0?'−':'+')+amountLabel,button=btn(label,()=>{const current=scale(input.value)||0,max=scale(input.max)??999999990000;input.value=decimal(Math.min(max,Math.max(0,current+delta)));input.dispatchEvent(new Event('input',{bubbles:true}));},input.disabled||input.readOnly);
   button.dataset.quantityDelta=String(delta/10000);button.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' '+amountLabel+' '+unit(p));if(amount===fraction)button.classList.add('pd-fraction-delta');group.append(button);
  }
  if(sign<0)wrap.append(group,input);else wrap.append(group);
 }
 return wrap;
}
function stepper(input,p,carry=false){
 if(carry)return carryStepper(input,typeof p==='function'?p():p);
 const wrap=el('div',undefined,'pd-stepper'),resolve=()=>typeof p==='function'?p():p,holder=el('div');
 holder.className='pd-portion-holder';
 for(const sign of [-1,1]){
  const group=el('div',undefined,'pd-stepper-buttons');
  for(const amount of sign<0?[10,5,1]:[1,5,10]){
   const b=btn((sign<0?'−':'+')+amount,()=>{if(window.KitchenPortions?.change(input,sign*amount))return;const current=scale(input.value)||0,max=scale(input.max)||999999990000;input.value=decimal(Math.min(max,Math.max(0,current+sign*amount*10000)));input.dispatchEvent(new Event('input',{bubbles:true}));},input.disabled||input.readOnly);
   b.dataset.quantityDelta=String(sign*amount);group.append(b);
  }
  if(sign<0)wrap.append(group,holder);else wrap.append(group);
 }
 wrap.refreshUnits=()=>{holder.replaceChildren(portionEditor(input,resolve()));wrap.querySelectorAll('[data-quantity-delta]').forEach(b=>{const n=Number(b.dataset.quantityDelta);b.setAttribute('aria-label',tr(n<0?'decrease':'increase')+' '+Math.abs(n)+' '+unit(resolve()));});};
 wrap.refreshUnits();return wrap;
}

function pre(p){return {id_product:p.id_product,expected_stock:String(p.in_stock),expected_initialized_at:p.inventory_initialized_at,expected_movement_id:String(p.last_movement_id),reason:null,comment:null,discard_confirmed:false};}
function table(headers){const wrap=el('div',undefined,'pd-scroll'),table=el('table',undefined,'pd-table'),head=el('thead'),r=el('tr'),rows=el('tbody');headers.forEach(h=>{const th=el('th',h);th.scope='col';r.append(th);});head.append(r);table.append(head,rows);wrap.append(table);body.append(wrap);return rows;}
function group(rows,p){const key=String(p.sector_id??'none');if(rows.dataset.sector===key)return;rows.dataset.sector=key;const row=el('tr',undefined,'pd-sector-heading'),th=el('th',p.sector_name||tr('unassigned'));th.colSpan=rows.closest('table').tHead.rows[0].cells.length;th.scope='rowgroup';row.append(th);rows.append(row);}
function productPhoto(p){const image=el('img',undefined,'pd-product-photo'),url=p?.webshop_image?.url;image.alt=p?.name||'';image.loading='lazy';image.decoding='async';image.hidden=true;if(typeof url==='string'&&/^https?:\/\//i.test(url)){image.hidden=false;image.onerror=()=>image.remove();image.src=url;}return image;}
function nameCell(p,taxonomy=false){const td=el('td'),name=el('strong',undefined,'pd-product-name'),badges=el('div',undefined,'pd-product-badges');if(p.is_mandatory_assortment){const lock=el('span','🔒','pd-mandatory-lock');lock.role='img';lock.setAttribute('aria-label',tr('mandatory'));lock.title=tr('mandatory');name.append(lock,document.createTextNode(' '));}name.append(document.createTextNode(p.name));td.append(name,badges,productPhoto(p));const life=p.shelf_life_category||'unknown';badges.append(el('span',['SSL','MSL','LSL'].includes(life)?life:tr('unknown'),'pd-badge pd-life-'+life.toLowerCase()));if(taxonomy){for(const g of p.category_groups||[])badges.append(el('span',g.name,'pd-badge pd-category-group'));if(p.category_name)badges.append(el('span',p.category_name,'pd-badge pd-category'));}if(p.supported===false)td.append(el('small',tr('unsupported'),'pd-warning'));return td;}
function stockCell(value,p){const cell=el('td',String(value));cell.append(document.createTextNode(' '),el('span',unit(p,value),'pd-unit'));return cell;}

function defaults(){sheet.products=sheet.products.filter(p=>Number(p.production_planning_enabled??1)===1);if(sheet.preparation_products)sheet.preparation_products=sheet.preparation_products.filter(p=>Number(p.production_planning_enabled??1)===1);carryCursor=0;nightCursor=0;productionCursor=0;prepareCursor=0;nightConfirmed.clear();productionConfirmed.clear();openingStep=0;openingReached=0;preparation=new Map(prepCatalog().filter(p=>(p.is_prepared_before_sales||p.is_pdm)&&p.supported&&Number(p.is_active)&&Number(p.sale_enabled)).map(p=>[p.id_product,String(sheet.preparation?.lines?.find(l=>l.id_product===p.id_product)?.quantity??0)]));sheet.products.sort((a,b)=>(a.sector_id===null?1:0)-(b.sector_id===null?1:0)||(a.sector_name||'').localeCompare(b.sector_name||''));opening=new Map(sheet.products.filter(p=>p.default_opening||Number(p.planned_production_quantity)>0||(wizard()&&p.supported&&sheet.prepared_for_today?.lines?.some(l=>l.id_product===p.id_product&&Number(l.quantity)>0))).map(p=>[p.id_product,{quantity:String(stock(p)),reason:null,comment:null,discard_confirmed:false,...(wizard()?newOpeningDraft(p):{})}]));if(wizard())for(const d of opening.values())updateOpeningTotal(d);
closing = new Map(sheet.products.filter(p => stock(p) > 0).map(p => [
 p.id_product,
 {
  quantity: p.shelf_life_category === 'SSL' ? String(stock(p)) : '0',
  reason: p.shelf_life_category === 'SSL' ? 'expiration' : null,
  comment: null,
  discard_confirmed: false,
  ...(closingWizard() ? {draft_revision:0} : {})
 }
]));
for (const saved of sheet.closing_drafts ?? []) {
 const draft=closing.get(saved.id_product), p=product(saved.id_product), line=saved.line;
 if (!draft || !p) continue;
 draft.draft_revision=saved.draft_revision;
 if (line.expected_stock!==String(p.in_stock) || line.expected_movement_id!==String(p.last_movement_id)
     || line.expected_initialized_at!==p.inventory_initialized_at) continue;
 if (line.count_only === true) {
  // Only an explicitly reported loss can be reused; the old count is never recorded as waste.
  const reported=scale(line.reported_waste_quantity),counted=scale(line.quantity),balance=scale(p.stock_quantity);
  if(reported>0&&counted!==null&&reported+counted===balance
      &&(p.shelf_life_category!=='SSL'||counted===0)&&line.reason&&line.photo_ids?.length){
   Object.assign(draft,{quantity:decimal(reported),reason:line.reason,photo_ids:line.photo_ids});
  }
  continue;
 }
 Object.assign(draft,{quantity:line.quantity,reason:line.reason,comment:null,discard_confirmed:line.discard_confirmed,photo_ids:line.photo_ids||[]});
}
}
let closingRender=null, stockCountDraft=null;
function modal(title,build,save){closingRender=null;dialog.classList.remove('pd-adjust-dialog','pd-closing-dialog','pd-count-drawer','pd-action-drawer','pd-batch-dialog','pd-walk-close','pd-shortage-wizard','pd-add-wizard','pd-filter-drawer','pd-day-drawer');dialog.removeAttribute('aria-describedby');document.body.classList.remove('pd-modal-open');$('pd-dialog-kicker').hidden=true;$('pd-dialog-description').hidden=true;$('pd-dialog-progress').hidden=true;$('pd-dialog-back').hidden=true;$('pd-dialog-back').disabled=false;delete $('pd-dialog-back').dataset.baseDisabled;$('pd-dialog-back').onclick=()=>{if(!sending&&!loading&&!photoTasks)dialog.close();};delete $('pd-dialog-save').dataset.baseDisabled;$('pd-dialog-save').disabled=false;$('pd-dialog-save').hidden=false;$('pd-dialog-save').textContent=tr('confirm');dialog.querySelector('.pd-adjust-footer')?.remove();dialog.querySelector('.pd-day-footer')?.remove();dialog.querySelector('footer .pd-adjust-summary')?.remove();dialog.querySelector('.pd-count-preview')?.remove();dialog.querySelector('.pd-adjust-heading')?.remove();$('pd-dialog-title').textContent=title;$('pd-dialog-body').replaceChildren();$('pd-dialog-error').textContent='';modalSave=save;build($('pd-dialog-body'));dialog.showModal();}
$('pd-dialog-cancel').onclick=()=>{if(!sending&&!loading&&!navigating&&!photoTasks)dialog.close();};dialog.addEventListener('cancel',e=>{if(sending||loading||navigating||photoTasks)e.preventDefault();});dialog.addEventListener('close',()=>{if(!dialog.open)document.body.classList.remove('pd-modal-open');});$('pd-dialog-back').onclick=()=>{if(!sending&&!loading&&!navigating&&!photoTasks)dialog.close();};
$('pd-modal-form').addEventListener('submit',async e=>{e.preventDefault();if(sending||loading||navigating||photoTasks||pending)return;try{await modalSave();}catch(error){$('pd-dialog-error').textContent=error.message;}});
async function refresh(){bakeWindows=null;stockValues=null;if(batchData?.status==='unavailable')batchData=null;bakeGeneration++;if(loading)return;loading=true;if(!sending)busyButton=$('pd-reload');lock();busyStatus(tr(sending?'saving':'loading'));try{const r=await fetch(root.dataset.root+'/production-day/data',{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}),j=await r.json();if(!r.ok||j.success!==true)throw Error(tr('unavailable'));const kept=morningKept();sheet=j.data;sheetReadAt=new Date();needsRefresh=false;defaults();restoreMorning(kept);keepMorning();reconcileEvening();render();}finally{loading=false;lock();if(!sending)busyStatus('');}}

function remember(){try{pending?sessionStorage.setItem(storageKey,JSON.stringify(pending)):sessionStorage.removeItem(storageKey);}catch(_){}}
function errorText(code,status){const keys={KITCHEN_CLOSING_DRAFT_CHANGED:'draft_changed',KITCHEN_DAY_PILOT_MODE_CHANGED:'state_changed',KITCHEN_WASTE_PHOTO_REQUIRED:'photos_required',KITCHEN_WASTE_PHOTO_INVALID:'photo_failed',KITCHEN_DAY_ABSENCE_REASON_REQUIRED:'wizard_absence_required',KITCHEN_DAY_OPENING_DETAILS_REQUIRED:'wizard_absence_required',KITCHEN_DAY_OPENING_DETAILS_INVALID:'invalid',KITCHEN_DAY_WASTE_ALLOCATION_INVALID:'allocation_error',KITCHEN_DAY_WASTE_ALLOCATION_TOTAL:'allocation_error',KITCHEN_DAY_COUNT_CONTEXT_CHANGED:'count_changed',KITCHEN_DAY_EMPTY_STOCK_CHANGED:'empty_stock_changed',KITCHEN_DAY_PREVIOUS_OPEN:'previous_open',KITCHEN_DAY_SCOPE_CONFLICT:'scope_conflict',KITCHEN_DAY_SECTOR_INVALID:'choose_sector',KITCHEN_DAY_MIGRATION_REQUIRED:'migration',KITCHEN_SHIFT_REQUIRED:'shift',KITCHEN_SHIFT_INVALID:'shift',KITCHEN_DAY_SSL_MUST_BE_WASTED:'ssl_hint',INVENTORY_WEIGHTED_UNSUPPORTED:'unsupported',KITCHEN_DAY_WASTE_REASON_REQUIRED:'reason_required',PRODUCTION_RECONCILIATION_REQUIRED:'reconciliation',PRODUCTION_CURRENT_DAY_REQUIRED:'today_only',KITCHEN_DAY_STATE_INVALID:'state_changed'};return keys[code]?tr(keys[code]):status===409?tr('conflict'):tr('failed');}
const pendingDialogRecovery=new WeakMap();
let writeAcknowledged=false;
async function write(operation,lines,extra={},recover=null){
 if(sending||loading||navigating||needsRefresh)return;
 if(pending){message(tr('retry_hint'),true);return;}
 pending={operation,returnPage:page,returnCursor:closingCursor,payload:{...extra,...(wizard()?{workflow_version:2}:{}),...(sheet.preparation_revision!==undefined&&['prepare','prepare_add'].includes(operation)?{expected_preparation_revision:sheet.preparation_revision}:{}),...(operation==='close'&&sheet.can_confirm_empty_close?{confirm_empty_day:true}:{}),sector_id:sheet.sector_id??null,date:sheet.date,expected_revision:sheet.revision,request_id:typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),lines}};
 if(recover)pendingDialogRecovery.set(pending,recover);
 remember();await sendPending();
}
function showDialogWriteError(text,retry=null){
 const error=$('pd-dialog-error');
 error.textContent=text;
 if(!retry)return;
 const button=btn(tr('retry'),retry);
 button.dataset.retry='1';
 error.append(document.createTextNode(' '),button);
}
async function reloadAfterAddConflict(recover,code){
 try{
  await refresh();
 }catch(_){
  recover(false);
  showDialogWriteError(tr('unavailable'),()=>reloadAfterAddConflict(recover,code));
  return;
 }
 const recovered=recover(true);
 const quantityChanged=['KITCHEN_DAY_CHANGED','INVENTORY_STATE_CHANGED'].includes(code);
 showDialogWriteError(recovered&&quantityChanged?tr('add_wizard_conflict'):errorText(code,409));
}
async function sendPending(){
 if(!pending||sending)return;
 const command=pending,recover=dialog.open?pendingDialogRecovery.get(command):null;
 writeAcknowledged=false;sending=true;busyButton=dialog.open?$('pd-dialog-save'):document.activeElement?.closest('button');lock();busyStatus(tr('saving'));
 let acknowledged=false;
 try{
  const r=await fetch(root.dataset.root+'/production-day/'+command.operation,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},body:JSON.stringify(command.payload)});
  const j=await r.json();
  if(!r.ok||j.success!==true){
   if([400,403,409,422].includes(r.status)){
    pending=null;remember();
    if(r.status===409){
     if(recover){await reloadAfterAddConflict(recover,j.description);return;}
     if(command.operation==='count')stockCountDraft=null;
     dialog.close();
     try{await refresh();}
     catch(error){if(['count','stock_count'].includes(command.operation))needsRefresh=true;throw error;}
    }
   }
   throw Error(errorText(j.description,r.status));
  }
  acknowledged=true;
  if(command.operation==='adjust')dayLogAdd(command);
  const {operation:op,returnPage,returnCursor}=command,returnToToday=op==='close'&&command.payload.date<sheet.today;
  if(op==='prepare'||op==='close')closingReached=true;
  pending=null;remember();
  if(returnToToday){location.assign(root.dataset.root+'/production-day');return;}
  // The evening saves its trays and its closing counts one after the other and stays on its screen meanwhile.
  writeAcknowledged=true;
  page=returnPage==='evening'&&['prepare','close_draft'].includes(op)?'evening':op==='prepare'?(sheet.preparation_revision===undefined?'closing':'prepare'):op==='prepare_add'?(returnPage==='prepare'?'prepare':'stock'):op==='close_draft'?'closing':op==='count'?(sheet.status==='NOT_OPEN'?'opening':returnPage==='closing'?'closing':'stock'):op==='close'||op==='prepare'?'closing':'stock';
  await refresh();
  if(op==='close_draft'&&sheet.status==='OPEN'&&page!=='evening'){beginClose(returnCursor);wizardFocus();}else dialog.close();
  if(page!=='evening')message(tr('saved'));
 }catch(e){
  if(recover&&!acknowledged){
   showDialogWriteError(pending?tr('retry_hint'):e.message||tr('network'),pending?sendPending:null);
  }else{
   if(acknowledged){needsRefresh=true;dialog.close();}else if(pending)dialog.close();
   message(acknowledged?tr('saved_refresh'):e.message||tr('network'),true);
   $('pd-dialog-error').textContent=notice.textContent;
   if(needsRefresh)readRetry();
  }
 }finally{
  sending=false;lock();busyStatus('');
  if(closingRender&&dialog.open)closingRender();
  if(pending)retryNotice();
  if(command.operation==='count')notice.querySelector('button')?.focus();
 }
}
function busyStatus(text){let status=$('pd-busy-status');if(!status){status=el('div',undefined,'pd-busy-status');status.id='pd-busy-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');root.append(status);}status.textContent=text;status.hidden=!text;root.setAttribute('aria-busy',String(!!text));}
function lock(){const busy=sending||loading||navigating;root.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!n.dataset.baseDisabled)n.dataset.baseDisabled=n.disabled?'1':'0';n.disabled=busy||(needsRefresh&&n.dataset.refreshRetry!=='1')||(!n.dataset.retry&&!!pending&&!(dialog.open&&n.id==='pd-dialog-cancel'&&pendingDialogRecovery.has(pending)))||n.dataset.baseDisabled==='1';if(n.tagName==='BUTTON'){const spin=busy&&(n===busyButton||(dialog.open&&n.id==='pd-dialog-save'));n.classList.toggle('pd-button-loading',spin);if(spin)n.setAttribute('aria-busy','true');else n.removeAttribute('aria-busy');}});}

function readRetry(){const retry=btn(tr('retry'),async()=>{try{await refresh();message('');}catch(e){message(e.message,true);readRetry();lock();}});retry.id='pd-reload';retry.dataset.refreshRetry='1';notice.append(document.createTextNode(' '),retry);}
function retryNotice(){
 notice.hidden=false;notice.className='pd-warning';
 const retry=btn(tr('retry'),sendPending);retry.dataset.retry='1';
 notice.replaceChildren(el('span',tr('retry_hint')+' '),retry);
 const visible=page==='stock'&&pending?.operation==='adjust';
 if(visible){
  const line=pending.payload.lines[0],p=product(line.id_product);
  const row=body.querySelector('[data-stock-product="'+line.id_product+'"]');
  if(row&&p){
   const quantity=(line.mode==='waste'?'−':'+')+countQuantityText(line.quantity,p);
   row.querySelector('.pd-stock-pending')?.remove();
   row.firstElementChild.append(el('small',quantity+' · '+tr('retry_hint'),'pd-stock-pending'));
  }
  footer.replaceChildren(notice);
 }else root.querySelector('#pd-body').before(notice);
}
const canPickProduct=p=>p.supported&&Number(p.is_active)&&Number(p.sale_enabled)&&p.has_active_availability_period!==false;
function addSelector(currentQuantity,onAdd,eligible=()=>true,{withQuantity=true,nativeQuantity=false}={}){
 const context=productionDayKey();
 const products=sheet.products.filter(p=>canPickProduct(p)&&eligible(p));
 const select=(p,options)=>{
  const current=productionDayKey()===context&&sheet.products.find(row=>row.id_product===p.id_product&&canPickProduct(row)&&eligible(row));
  if(current)onAdd(current,options);
  else message(tr('state_changed'),true);
 };
 addProductAction=btn(tr('add_product_button'),()=>beginProductAdd(products,select,{withQuantity,nativeQuantity,currentQuantity}),!writable());
 addProductAction.id='pd-add-toggle';
 addProductAction.setAttribute('aria-haspopup','dialog');
 addProductAction.setAttribute('aria-controls','pd-dialog');
}
const pickerNameOrder=(a,b)=>a.name.localeCompare(b.name,document.documentElement.lang||undefined,{numeric:true});
function pickerCategories(products,shelfLife){
 const categories=new Map();
 for(const p of products){
  if(p.shelf_life_category!==shelfLife)continue;
  const key=String(p.category_id??p.category_name??'');
  if(!categories.has(key))categories.set(key,{name:p.category_name||tr('uncategorized'),products:[]});
  categories.get(key).products.push(p);
 }
 return categories;
}
function pickerShelfLifeButtons(active,onChange){
 const filters=el('div',undefined,'pd-filter-badges pd-add-life-filters');
 filters.setAttribute('role','group');
 filters.setAttribute('aria-label',tr('filter_shelf_life'));
 for(const code of ['SSL','MSL','LSL']){
  const label=tr(code.toLowerCase());
  const filter=btn(label,()=>{if(code!==active)onChange(code);});
  filter.title=label;
  filter.setAttribute('aria-label',label);
  filter.setAttribute('aria-pressed',String(active===code));
  filter.dataset.addShelfLife=code;
  filters.append(filter);
 }
 return filters;
}
const pickerSearchText=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();
function pickerTiles(categories,category,onCategory,onProduct,{currentQuantity,search=''}={}){
 const tiles=el('div',undefined,'pd-add-tiles');
 if(category===null){
  for(const [id,item] of [...categories].sort(([,a],[,b])=>pickerNameOrder(a,b))){
   const tile=btn(item.name,()=>onCategory(id));
   tile.dataset.addCategory=id;
   tiles.append(tile);
  }
 }else{
  for(const p of [...categories.get(category).products].sort(pickerNameOrder)){
   if(search&&!pickerSearchText(p.name).includes(search))continue;
   const tile=btn(p.name,()=>onProduct(p));
   tile.dataset.addProduct=String(p.id_product);
   if(currentQuantity&&currentQuantity(p)!==null)tile.append(el('span',tr('add_wizard_existing'),'pd-add-existing'));
   tiles.append(tile);
  }
 }
 return tiles.children.length?tiles:el('p',tr('no_results'),'pd-muted');
}
function beginProductAdd(products,onAdd,{withQuantity,nativeQuantity,currentQuantity}){
 let shelfLife='SSL';
 let category=null,selection=null,amount='1',total=null,stage=0,search='';
 let categories=pickerCategories(products,shelfLife);
 const showStage=(next,focus)=>{
  stage=next;
  const save=$('pd-dialog-save'),back=$('pd-dialog-back');
  modal(tr('add_product_button'),container=>{
   dialog.classList.add('pd-closing-dialog','pd-add-wizard');
   const progress=el('p',tr('add_wizard_progress').replace('{step}',String(stage+1)),'pc-progress');
   progress.setAttribute('role','status');
   const heading=el('h3',tr(['add_wizard_category','add_wizard_product','add_wizard_quantity'][stage]));
   heading.dataset.addStage=String(stage+1);heading.tabIndex=-1;
   container.append(progress);
   if(stage===0)container.append(pickerShelfLifeButtons(shelfLife,code=>{
    shelfLife=code;
    category=null;
    selection=null;
    amount='1';
    search='';
    categories=pickerCategories(products,shelfLife);
    showStage(0,'shelf-life');
   }));
   container.append(heading);
   if(stage>0)container.append(el('p',categories.get(category).name,'pd-muted'));
   back.hidden=stage===0;back.textContent=tr('back');
   back.onclick=()=>{if(writable()&&!sending&&!loading&&!navigating)showStage(stage-1,stage===1?'category':'product');};
   save.hidden=stage!==2;
   save.textContent=tr('add');
   if(stage<2){
    const selectCategory=id=>{category=id;search='';showStage(1);};
    const selectProduct=p=>{
     if(selection!==p)amount='1';
     selection=p;
     if(withQuantity)showStage(2);
     else onAdd(p,{back:()=>showStage(1,'product')});
    };
    if(stage===0)container.append(pickerTiles(categories,null,selectCategory,selectProduct));
    else{
     const searchInput=el('input',undefined,'pd-add-search'),results=el('div');
     searchInput.type='search';searchInput.value=search;
     searchInput.placeholder=tr('search_products');searchInput.setAttribute('aria-label',tr('search_products'));
     const showResults=()=>results.replaceChildren(pickerTiles(categories,category,selectCategory,selectProduct,{currentQuantity,search:pickerSearchText(search.trim())}));
     searchInput.addEventListener('input',()=>{search=searchInput.value;showResults();});
     container.append(searchInput,results);showResults();
    }
    return;
   }
   const current=currentQuantity(selection),existing=current!==null;
   const card=el('section',undefined,'pc-card-panel'),qty=quantity(amount,false,selection);
   const caption=el('label',tr(existing?'add_wizard_increment':'quantity')+' ('+unit(selection)+')');
   const preview=el('strong');
   caption.htmlFor=qty.id;qty.dataset.addQuantity=String(selection.id_product);
   qty.min=fractional(selection)?'0.0001':'1';
   function update(){
    amount=qty.value;
    const base=existing?scale(current):0,delta=scale(amount);
    total=base===null||delta===null?null:decimal(base+delta);
    const validAmount=qty.checkValidity()&&valid(amount,selection)&&delta>0&&total!==null&&valid(total,selection);
    preview.textContent=validAmount?total+' '+unit(selection):'—';
    save.disabled=!validAmount||!writable();
    save.dataset.baseDisabled=save.disabled?'1':'0';
   }
   qty.oninput=update;
   card.append(el('strong',selection.name),productPhoto(selection));
   if(existing)card.append(quantitySummary('add_wizard_current',valid(current,selection)?decimal(scale(current))+' '+unit(selection):'—','current'));
   card.append(caption,stepper(qty,selection,nativeQuantity||existing));
   if(existing){const summary=quantitySummary('add_wizard_after',preview,'after');summary.setAttribute('aria-live','polite');card.append(summary);}
   container.append(card);update();
  },()=>{
   if(stage!==2||save.disabled||!writable())return;
   dialog.close();onAdd(selection,{total});
   $('pd-add-toggle')?.focus({preventScroll:true});
  });
  $('pd-dialog-body').scrollTop=0;
  const target=focus==='category'?[...dialog.querySelectorAll('[data-add-category]')].find(b=>b.dataset.addCategory===category)
   :focus==='product'?[...dialog.querySelectorAll('[data-add-product]')].find(b=>b.dataset.addProduct===String(selection?.id_product))
   :focus==='shelf-life'?dialog.querySelector('[data-add-shelf-life][aria-pressed="true"]')
   :dialog.querySelector('[data-add-stage]');
  target?.focus({preventScroll:true});
 };
 showStage(0);
}
function quantitySummary(label,value,kind){
 const summary=el('div',undefined,'pd-add-total');
 summary.dataset.addTotal=kind;
 summary.append(el('span',tr(label)),typeof value==='string'?el('strong',value):value);
 return summary;
}
function footerActions(){if(wizard()&&wizardFooter())return;if(dayLive()){dayFooter();footer.hidden=false;return;}const actions=el('div',undefined,'pd-footer-actions');
if(page==='closing'){const close=btn(tr(sheet.can_confirm_empty_close?'empty_close':sheet.late_closing?'late_close':'close'),beginClose,!writable()||sheet.status!=='OPEN'||!!sheet.closing_blocked);close.classList.add('pd-primary');actions.append(close);}
else{if(addProductAction)actions.append(addProductAction);if(sheet.status==='NOT_OPEN'){const open=btn(tr('open'),beginOpen,!writable());open.classList.add('pd-primary');actions.append(open);}}
if(page==='stock'&&sheet.status==='OPEN'&&!sheet.late_closing)actions.append(preparationAction());if(actions.children.length){if(actions.children.length===1)actions.classList.add('pd-footer-single');footer.append(actions);}footer.hidden=!footer.children.length;}

const folded=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
function matchesOpeningFilters(p,filters=openingFilters){const term=folded(filters.search);return (!filters.life||p.shelf_life_category===filters.life)&&(!filters.group||(p.category_groups||[]).some(g=>String(g.id)===filters.group))&&(!filters.category||String(p.category_id)===filters.category)&&(!term||folded(p.name).includes(term));}
// Choices offered for a catalogue: each level only lists what the level above leaves, and a choice that no longer exists is cleared.
function filterOptions(filters,catalog){
 const groups=new Map(),categories=new Map();
 const lifeCodes=['SSL','MSL','LSL'].filter(code=>catalog.some(p=>p.shelf_life_category===code));
 if(filters.life&&!lifeCodes.includes(filters.life))filters.life='';
 const lifeProducts=catalog.filter(p=>!filters.life||p.shelf_life_category===filters.life);
 for(const p of lifeProducts)for(const g of p.category_groups||[])groups.set(String(g.id),g.name);
 if(filters.group&&!groups.has(filters.group))filters.group='';
 for(const p of lifeProducts)if(p.category_id!=null&&p.category_name&&(!filters.group||(p.category_groups||[]).some(g=>String(g.id)===filters.group)))categories.set(String(p.category_id),p.category_name);
 if(filters.category&&!categories.has(filters.category))filters.category='';
 const sorted=map=>[...map].sort((a,b)=>a[1].localeCompare(b[1])||a[0].localeCompare(b[0]));
 return {life:lifeCodes.map(code=>[code,code]),group:sorted(groups),category:sorted(categories)};
}
const activeFilterCount=filters=>['life','group','category'].filter(key=>filters[key]).length;
const productCountText=n=>tr(n===1?'product_count':'products_count').replace('%s',String(n));
// One search field and one « Filtres » button above the list; the filters themselves open in a drawer.
function openingFilterControls(filters=openingFilters,scope='opening',catalog=sheet.products){
 const options=filterOptions(filters,catalog),count=activeFilterCount(filters),shown=catalog.filter(p=>matchesOpeningFilters(p,filters)).length;
 const panel=el('section',undefined,'pd-opening-filters');panel.setAttribute('aria-label',tr(scope==='stock'?'stock_filters':'opening_filters'));
 const line=el('div',undefined,'pd-filter-row'),label=el('label',undefined,'pd-filter-search'),search=el('input'),fullPlaceholder=tr('search_products').replace(/\s*(…|\.\.\.)$/,''),placeholder=matchMedia('(max-width: 600px)').matches?tr('search'):fullPlaceholder;
 search.type='search';search.value=filters.search||'';search.placeholder=placeholder;search.setAttribute('aria-label',fullPlaceholder);search.dataset.filterSearch=scope;search.autocomplete='off';
 search.oninput=e=>{if(e.isComposing)return;filters.search=search.value;const caret=search.selectionStart;render();const next=body.querySelector('[data-filter-search="'+scope+'"]');if(next){next.focus({preventScroll:true});next.setSelectionRange(caret,caret);}};
 label.append(closeIcon('search'),search);
 const open=btn('',()=>filterDrawer(filters,scope,catalog));open.className='pd-filter-open';open.dataset.filterOpen=scope;open.setAttribute('aria-haspopup','dialog');open.append(closeIcon('filter'),el('span',tr('filters')+(count?' ('+count+')':'')));
 line.append(label,open);panel.append(line);
 if(count||folded(filters.search)){
  const result=el('div',undefined,'pd-filter-result'),text=el('p'),names=['life','group','category'].map(key=>options[key].find(([value])=>value===filters[key])?.[1]).filter(Boolean);
  if(names.length)text.append(names.join(' › ')+' · ');text.append(el('strong',productCountText(shown)));
  const clear=btn(tr('clear_filters'),()=>{Object.assign(filters,{life:'',group:'',category:'',search:''});render();body.querySelector('[data-filter-search="'+scope+'"]')?.focus({preventScroll:true});});clear.dataset.filterClear=scope;
  result.append(text,clear);panel.append(result);
 }
 body.append(panel);
}
// Drawer of filters: conservation, then group, then category. Each tap filters the list at once and moves focus to the next level; the last one leads to « Voir N produits ».
function filterDrawer(filters,scope,catalog){
 let options;
 const counted=extra=>catalog.filter(p=>matchesOpeningFilters(p,{...filters,...extra})).length;
 const save=$('pd-dialog-save'),clear=$('pd-dialog-back');
 function section(key,title,items,columns){
  const box=el('section',undefined,'pd-filter-section'),head=el('div',undefined,'pd-filter-head'),heading=el('h3',title),grid=el('div',undefined,'pd-filter-grid');
  box.dataset.filterSection=key;heading.id='pd-filter-'+key+'-title';grid.setAttribute('role','group');grid.setAttribute('aria-labelledby',heading.id);grid.style.setProperty('--pd-filter-columns',String(Math.min(items.length+(key==='life'?1:0),columns)));grid.style.setProperty('--pd-filter-columns-narrow',String(Math.min(items.length+(key==='life'?1:0),key==='group'?3:key==='category'?2:columns)));head.append(heading);
  const choose=value=>()=>{filters[key]=value;if(key==='group')filters.category='';render();draw();const next=key==='life'?'group':key==='group'?'category':'';const target=next&&$('pd-dialog-body').querySelector('[data-filter-section="'+next+'"]');if(target)focusStep(target,target.querySelector('.pd-filter-tile[aria-pressed=true]')||target.querySelector('.pd-filter-tile'));else save.focus({preventScroll:true});};
  const tile=(value,text,amount,cls='pd-filter-tile')=>{const b=btn('',choose(value));b.className=cls;b.setAttribute('data-'+scope+'-filter',key);b.dataset.filterValue=value;b.setAttribute('aria-pressed',String(filters[key]===value));b.append(el('span',text));if(amount!==undefined)b.append(el('small',String(amount)));return b;};
  const scopeFilters=value=>key==='life'?{life:value,group:'',category:''}:key==='group'?{group:value,category:''}:{category:value};
  if(key==='life')grid.append(tile('',tr('filter_all'),counted(scopeFilters(''))));
  else head.append(tile('',tr(key==='group'?'all_groups':'all_categories'),undefined,'pd-filter-reset'));
  for(const [value,text]of items){const b=tile(value,text,counted(scopeFilters(value)));if(key==='life'){b.title=tr(value.toLowerCase());b.setAttribute('aria-label',tr(value.toLowerCase()));}grid.append(b);}
  box.append(head,grid);return box;
 }
 function draw(){
  options=filterOptions(filters,catalog);
  const container=$('pd-dialog-body'),parts=[];
  if(options.life.length)parts.push(section('life',tr('filter_shelf_life'),options.life,options.life.length+1));
  if(options.group.length)parts.push(section('group',tr('filter_groups'),options.group,3));
  const groupName=options.group.find(([value])=>value===filters.group)?.[1];
  if(options.category.length)parts.push(section('category',tr('filter_categories')+(groupName?' · '+groupName:''),options.category,3));
  container.replaceChildren(...parts);
  const shown=catalog.filter(p=>matchesOpeningFilters(p,filters)).length;
  save.textContent=tr(shown===1?'show_product':'show_products').replace('%s',String(shown));
  clear.disabled=!activeFilterCount(filters);
 }
 modal(tr('filters'),()=>{dialog.classList.add('pd-action-drawer','pd-filter-drawer');draw();},async()=>{dialog.close();const first=body.querySelector('[data-stock-product],tbody tr:not(.pd-category-heading)');if(first){first.tabIndex=-1;first.scrollIntoView({block:'center'});first.focus({preventScroll:true});}});
 clear.hidden=false;clear.textContent=tr('clear_filters');clear.onclick=()=>{Object.assign(filters,{life:'',group:'',category:''});render();draw();$('pd-dialog-body').querySelector('[data-filter-section] button')?.focus({preventScroll:true});};
 dialog.addEventListener('close',()=>{if(!document.activeElement||document.activeElement===document.body||!document.activeElement.isConnected)body.querySelector('[data-filter-open="'+scope+'"]')?.focus({preventScroll:true});},{once:true});
 queueMicrotask(()=>{const section=$('pd-dialog-body').querySelector('[data-filter-section]');stepFocus(section,section?.querySelector('.pd-filter-tile[aria-pressed=true]')||section?.querySelector('.pd-filter-tile'));});
}
function productOrder(x,y){return (x.sector_id===null?1:0)-(y.sector_id===null?1:0)||(x.sector_name||'').localeCompare(y.sector_name||'')||Number(x.sector_id||0)-Number(y.sector_id||0)||(x.category_id==null?1:0)-(y.category_id==null?1:0)||(x.category_name||'').localeCompare(y.category_name||'')||Number(x.category_id||0)-Number(y.category_id||0)||x.name.localeCompare(y.name)||Number(x.id_product)-Number(y.id_product);}
function openingEntries(){return [...opening].sort(([a],[b])=>productOrder(product(a),product(b)));}
function openingGroup(rows,p){group(rows,p);const key=String(p.sector_id??'none')+':'+String(p.category_id??'none');if(rows.dataset.category===key)return;rows.dataset.category=key;const row=el('tr',undefined,'pd-category-heading'),th=el('th',p.category_name||tr('uncategorized'));th.colSpan=rows.closest('table').tHead.rows[0].cells.length;th.scope='rowgroup';row.dataset.categoryId=String(p.category_id??'none');row.append(th);rows.append(row);}
// The plan may arrive as a number or as a string with more than four decimals: keep its value, written as Kitchen reads it.
function plannedQuantity(p){const n=Number(p.planned_production_quantity??0);return Number.isFinite(n)&&n>0?decimal(Math.round(n*10000)):'0';}
function newOpeningDraft(p){return {base:morningStock(p),carried_quantity:String(stock(p)),overnight_quantity:preparedQuantity(p),production_quantity:plannedQuantity(p),stock_checked:false,absence_reason:null,absence_comment:null};}
function updateOpeningTotal(d){const values=[d.carried_quantity,d.overnight_quantity,d.production_quantity].map(scale);d.quantity=values.every(v=>v!==null)?decimal(values.reduce((a,b)=>a+b,0)):'invalid';}
function wizardOpeningLine(id,d){const line={...pre(product(id)),quantity:String(d.quantity),reason:d.reason,comment:d.comment,discard_confirmed:d.discard_confirmed,opening_details:{carried_quantity:d.carried_quantity,overnight_quantity:d.overnight_quantity,production_quantity:d.production_quantity,stock_checked:d.stock_checked,absence_reason:d.absence_reason,absence_comment:d.absence_comment}};if(d.portion_details&&Object.keys(d.portion_details).length)line.opening_details.portion_details=d.portion_details;if(d.photo_ids?.length)line.photo_ids=d.photo_ids;if(d.waste_allocations?.length)line.waste_allocations=d.waste_allocations;return line;}
function wizardOpeningValid(){return [...opening].every(([id,d])=>{const p=product(id);return d.stock_checked&&[d.quantity,d.carried_quantity,d.overnight_quantity,d.production_quantity].every(v=>valid(v,p))&&Number(d.carried_quantity)<=stock(p)&&(!p.is_mandatory_assortment||!Number(p.is_active)||!Number(p.sale_enabled)||Number(d.quantity)>0||((sheet.absence_reasons||[]).includes(d.absence_reason)&&(d.absence_reason!=='other'||(d.absence_comment||'').trim().length>0)));});}
function wizardFocus(){const title=body.querySelector('.pd-night-card h2')||body.querySelector('h2')||body;title.tabIndex=-1;title.focus({preventScroll:true});body.scrollIntoView({block:'start'});}
function finishCarryReview(){for(const d of opening.values())d.stock_checked=true;openingStep=1;openingFilters={life:'',group:'',category:'',search:''};openingReached=Math.max(openingReached,1);render();wizardFocus();}
function wizardNavigationLegacy(){const nav=root.querySelector('.pd-tabs');nav.classList.add('pd-wizard-nav');nav.replaceChildren();const active=sheet.status==='NOT_OPEN'?openingStep:page==='prepare'?4:page==='closing'?5:3;for(let i=0;i<6;i++){const label=['wizard_carry','wizard_night','wizard_production','stock','wizard_prepare','closing'][i],b=btn('',()=>{if(i<3){openingStep=i;page='opening';}else page=i===3?'stock':i===4?'prepare':(closingReached||sheet.late_closing||page==='closing')?'closing':'prepare';render();body.scrollIntoView({block:'start'});});const badge=el('span',i<active?'✓':String(i+1),'pd-wizard-number');b.append(badge,el('span',tr(label),'pd-wizard-label'));b.dataset.wizardStep=String(i);b.disabled=overdue()?i!==5:sheet.status==='NOT_OPEN'?i>openingReached:(i<3||(sheet.status==='CLOSED'&&i!==5)||(sheet.late_closing&&i!==5));if(i===active)b.setAttribute('aria-current','step');nav.append(b);}wizardCaption(nav,active+1,['wizard_carry','wizard_night','wizard_production','stock','wizard_prepare','closing'][active]);}
// The day in three moments, as on the approved tablet mockups: Matin (restes, plaques, production, ouverture), Journée (stock en direct),
// Soir (restes, poubelle, plaques, fermeture). The moments fill the first row. Each screen then shows its title, « Étape N sur 4 » and
// the steps as four thin bars named below (done in green, current in bordeaux): momentHead() moves them under the title.
// A moment opens where the work stands: the morning on its current step, the evening on its current step, else its first free one.
const dayMoments=[['morning',[0,1,2,6]],['day',[3]],['evening',[7,8,5,4]]];
const eveningSteps=[7,8,5,4];
let momentStepInfo=null,momentStepRow=null;
function wizardNavigation(){
 if(sheet.preparation_revision===undefined)return wizardNavigationLegacy();
 const nav=root.querySelector('.pd-tabs');
 nav.classList.add('pd-wizard-nav','pd-moment-nav');nav.replaceChildren();
 if(nav.nextElementSibling?.classList.contains('pd-wizard-caption'))nav.nextElementSibling.remove();
 // The morning's fourth step, « Ouverture », is step 6 here and opening step 3 in the page.
 const active=page==='evening'?eveningSteps[eveningStep]:page==='prepare'?5:sheet.status==='NOT_OPEN'?(openingStep===3?6:openingStep):page==='closing'?4:3;
 const labels=['step_carry','step_night','wizard_production_short','stock','step_close','step_trays','opening','step_rest','step_waste'];
 const open=eveningOpen();
 const locked=step=>{
  // A day left open: its evening only, without the trays for tomorrow (they come once it is closed).
  if(overdue())return open?!(step===7||step===8&&eveningReached>=1||step===4&&eveningReached>=3):step!==4;
  if((sheet.opening_blocker||sheet.stock_check?.can_count)&&sheet.can_prepare&&step!==5)return true;
  // Tomorrow's trays are set in the evening: before the opening, only when the day cannot open (the mockups grey the evening out).
 if(step===5)return sheet.status==='NOT_OPEN'&&!sheet.opening_blocker&&!sheet.stock_check?.can_count;
  if(step===7||step===8)return !open||step===8&&eveningReached<1;
  if(step===4&&open)return eveningReached<3;
  return sheet.status==='NOT_OPEN'?(step===6?3:step)>openingReached:(step<3||step===6||(sheet.status==='CLOSED'&&step!==4));
 };
 const go=step=>{
  if(step<3||step===6){openingStep=step===6?3:step;page='opening';}
  else if(step===3)page='stock';
  else if(open&&eveningSteps.includes(step)){page='evening';eveningStep=eveningSteps.indexOf(step);}
  else page=step===4?'closing':'prepare';
  if(eveningDrafts.size)keepEvening();
  render();body.scrollIntoView({block:'start'});
 };
 const [current,steps]=dayMoments.find(([,list])=>list.includes(active));
 const doneStep=step=>sheet.status==='CLOSED'||step<3&&step<active||step===6&&sheet.status!=='NOT_OPEN'||step===3&&(page==='closing'||page==='evening')
  ||page==='evening'&&eveningSteps.includes(step)&&eveningSteps.indexOf(step)<eveningStep;
 const momentRow=el('div',undefined,'pd-moments'),stepRow=el('div',undefined,'pd-moment-steps');
 momentRow.setAttribute('role','group');momentRow.setAttribute('aria-label',tr('moments'));
 stepRow.setAttribute('role','group');stepRow.setAttribute('aria-label',tr('steps'));
 for(const [key,list] of dayMoments){
  const free=list.filter(step=>!locked(step)),here=key===current;
  const morningStep=openingStep===3?6:openingStep,eveningAt=eveningSteps[eveningStep];
  const target=key==='morning'&&free.includes(morningStep)?morningStep:key==='evening'&&open&&free.includes(eveningAt)?eveningAt:free[0];
  const moment=btn(tr('moment_'+key),()=>{if(!here)go(target);},!here&&!free.length);
  moment.dataset.wizardMoment=key;
  if(here)moment.setAttribute('aria-current','true');
  // A moment whose steps are all validated fades like them, so that what is left to do stands out.
  moment.classList.toggle('is-done',!here&&list.every(doneStep));
  momentRow.append(moment);
 }
 for(const step of [0,1,2,6,3,7,8,5,4]){
  const button=btn('',()=>go(step));
  const done=doneStep(step);
  button.append(el('span',undefined,'pd-step-bar'),el('span',tr(labels[step]),'pd-wizard-label'));
  button.dataset.wizardStep=String(step);
  button.classList.toggle('is-done',done);
  button.disabled=locked(step);
  // Steps of the other moments stay in the page, hidden: their moment opens them. A moment with one step shows none.
  button.hidden=!steps.includes(step)||steps.length===1;
  if(step===active)button.setAttribute('aria-current','step');
  stepRow.append(button);
 }
 stepRow.style.setProperty('--pd-step-count',String(steps.length));
 stepRow.dataset.count=String(steps.length);
 stepRow.hidden=steps.length===1;
 momentStepInfo=steps.length>1?{index:steps.indexOf(active),count:steps.length}:null;
 // The step bars stand under the screen's title (momentHead). Drawn again while a screen is shown, they replace those of its head.
 const placed=momentStepRow&&body.contains(momentStepRow);
 nav.append(momentRow);
 if(placed)momentStepRow.replaceWith(stepRow);else nav.append(stepRow);
 momentStepRow=stepRow;
}
// Top of a moment's screen, as on the mockups: the title with « Étape N sur 4 » (or the time of the last read) on its right,
// the step bars under it, then one sentence saying what to do.
function momentHead(title,intro,right=null){
 const head=el('section',undefined,'pd-morning-head pd-moment-head'),top=el('div',undefined,'pd-morning-title');
 top.append(el('h2',title));
 const steps=momentStepRow;
 if(right)top.append(right);
 else if(steps&&!steps.hidden&&momentStepInfo&&momentStepInfo.index>=0)top.append(el('span',format('step_of',{n:momentStepInfo.index+1,total:momentStepInfo.count}),'pd-step-count'));
 head.append(top);
 if(steps&&!steps.hidden)head.append(steps);
 if(intro)head.append(el('p',intro,'pd-morning-intro'));
 body.append(head);
 return head;
}
// Phones show the six steps as number tiles; the current step is named once below them.
function wizardCaption(nav,number,label){
 let caption=nav.nextElementSibling;
 if(!caption?.classList.contains('pd-wizard-caption')){caption=el('p',undefined,'pd-wizard-caption');caption.setAttribute('aria-hidden','true');nav.after(caption);}
 caption.textContent=number+' · '+tr(label);
}
function pageHelp(key){const content=$('pd-help-content');if(!content||content.querySelector('[data-help-key="'+key+'"]'))return;const text=el('p',tr(key));text.dataset.helpKey=key;content.append(text);}
function resetHelp(){const content=$('pd-help-content');if(content)content.replaceChildren();pageHelp('hint');}
function preparationAction(){const batch=btn(tr('batch_start'),preparationBatch,!prepWritable());batch.id='pd-preparation-batch';return batch;}
function wizardHeading(title,hint){if(!['wizard_carry_title','wizard_prepare_title'].includes(title)){const h=el('div',undefined,'pd-wizard-heading');h.append(el('h2',tr(title)));body.append(h);}pageHelp(hint);}
function carryEntries(){return openingEntries().filter(([id])=>stock(product(id))>0);}
function productWalk(entries,cursor,select,{quantityOf,confirmed,selector,groupOf,canEdit=writable()}){
 const frame=el('div',undefined,'pd-count-layout pd-product-walk');
 const list=el('section',undefined,'pd-count-list'),groups=new Map();
 list.id='pd-product-walk-list';list.setAttribute('aria-label',tr('count_list'));
 const progress=el('progress'),status=el('strong'),totals=new Map();
 progress.max=entries.length||1;progress.setAttribute('aria-label',tr('count_list'));
 list.append(status,progress);
 for(const [index,[id,draft]] of entries.entries()){
  const p=product(id),key=groupOf?groupOf(p):p.sector_name||tr('unassigned');
  if(!groups.has(key)){
   const group=el('div',undefined,'pd-count-list-group');
   group.append(el('h3',key));list.append(group);groups.set(key,group);
  }
  const link=btn('',()=>select(index),!canEdit),labels=el('span'),value=el('span');
  if(selector)link.dataset[selector]=String(id);
  if(index===cursor)link.setAttribute('aria-current','step');
  labels.append(el('strong',p.name),el('small',countQuantityText(p.stock_quantity,p)));
  link.append(labels,value);groups.get(key).append(link);totals.set(id,value);
 }
 const toolbar=el('div',undefined,'pd-count-card-toolbar');
 const toggle=btn(tr('count_list'),()=>{
  const expanded=frame.classList.toggle('pd-count-list-open');
  toggle.setAttribute('aria-expanded',String(expanded));
  if(expanded)list.querySelector('[aria-current="step"]')?.focus();
 });
 toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',list.id);
 toolbar.append(el('span',format('count_position',{position:cursor+1,total:entries.length})),toggle);
 function update(){
  const done=entries.filter(([id,draft])=>confirmed(id,draft)).length;
  progress.value=done;status.textContent=format('count_progress',{done,total:entries.length});
  for(const [index,[id,draft]] of entries.entries()){
   // The current row repeats its quantity only once it differs from the stock shown under the name.
   const value=quantityOf(draft),verified=confirmed(id,draft),cell=totals.get(id),p=product(id),text=valid(value,p)?countQuantityText(value,p):'';
   cell.textContent=verified||index===cursor&&text!==countQuantityText(p.stock_quantity,p)?text:'';
   cell.classList.toggle('pd-count-verified',verified);
  }
 }
 return {
  update,
  append(card){card.prepend(toolbar);frame.append(card,list);body.append(frame);update();}
 };
}

// Name and labels on the left, product photo at the top right of the card.
function productWalkHeading(card,p){
 const head=el('div',undefined,'pd-walk-head'),text=el('div',undefined,'pd-walk-title');
 text.append(el('h2',p.name));
 const labels=[p.sector_name,p.category_name,p.shelf_life_category&&tr(p.shelf_life_category.toLowerCase())].filter(Boolean);
 if(labels.length)text.append(el('p',labels.join(' · '),'pd-muted'));
 head.append(text,productPhoto(p));
 card.append(head);
}

function carryReviewView(){
 const entries=carryEntries();carryCursor=Math.min(carryCursor,entries.length);
 if(carryCursor===entries.length){
  const progress=el('section',undefined,'pd-carry-progress'),bar=el('progress');
  const checked=entries.filter(([,d])=>d.stock_checked).length;
  bar.max=entries.length||1;bar.value=checked;
  progress.append(el('strong',format('count_progress',{done:checked,total:entries.length})),bar);
  body.append(progress,el('h2',tr('carry_walk_summary')),el('p',tr(entries.length?'carry_walk_summary_hint':'wizard_no_carry'),'pd-muted'));
  if(entries.length){const rows=table([tr('product'),tr('carry'),tr('wizard_available'),tr('action')]);for(const [id,d]of entries){const p=product(id),row=el('tr'),action=el('td'),edit=btn(tr('carry_walk_edit'),()=>{carryCursor=entries.findIndex(([pid])=>pid===id);render();wizardFocus();},!writable());edit.dataset.carryEdit=String(id);action.append(edit);const current=stockCell(d.carried_quantity,p);current.dataset.carryTotal=String(id);row.append(nameCell(p,true),stockCell(stock(p),p),current,action);rows.append(row);}}
  return;
 }
 const [id,d]=entries[carryCursor],p=product(id),card=el('section',undefined,'pd-count-card');
 const walk=productWalk(entries,carryCursor,index=>{carryCursor=index;render();wizardFocus();},{quantityOf:d=>d.carried_quantity,confirmed:(_,d)=>d.stock_checked,selector:'carryJump'});
 card.dataset.carryCard=String(id);productWalkHeading(card,p);
 const labels=el('div',undefined,'pd-count-labels'),label=el('label',tr('wizard_available')),input=countInput(d.carried_quantity,p),hint=el('p',undefined,'pd-carry-shortage');
 input.max=String(stock(p));input.readOnly=!p.supported;input.disabled=!writable()||!p.supported;
 input.dataset.openingProduct=String(id);input.dataset.openingField='carried_quantity';label.htmlFor=input.id;
 labels.append(label,el('span',tr('carry')+' · '+countQuantityText(p.stock_quantity,p)));
 const quick=el('div',undefined,'pd-carry-quick'),delta=el('div',undefined,'pd-count-difference'),value=el('strong');
 delta.append(el('span',tr('count_difference')),value);value.setAttribute('aria-live','polite');
 for(const [title,quantity] of [['carry_all_available',p.stock_quantity],['carry_none_available','0']]){
  quick.append(btn(tr(title),()=>{input.value=countInputFormatter.format(scale(quantity)/10000);input.dispatchEvent(new Event('input',{bubbles:true}));},input.disabled));
 }
 function update(){
  const counted=scale(input.value),before=scale(p.stock_quantity),good=valid(input.value,p)&&counted<=before,change=before-counted;
  hint.hidden=good&&change===0;
  hint.textContent=good?format('carry_walk_shortage',{quantity:countInputFormatter.format(change/10000)}):tr('invalid');
  value.textContent=good?(change?'−':'')+countQuantityText(decimal(change),p):'—';
  delta.dataset.changed=String(good&&change!==0);input.setAttribute('aria-invalid',String(!good));
  const next=$('pd-wizard-next');if(next){next.dataset.baseDisabled=good&&writable()?'0':'1';next.disabled=!good||!writable()||sending||loading||navigating||needsRefresh||!!pending;}
  walk.update();
 }
 input.oninput=()=>{
  const count=scale(input.value);
  d.carried_quantity=count===null?input.value:decimal(count);
  d.stock_checked=false;d.discard_confirmed=false;d.reason=null;d.photo_ids=[];delete d.waste_allocations;
  openingReached=0;updateOpeningTotal(d);wizardNavigation();update();
 };
 card.append(labels,countQuantityControl(input,p),quick,delta,hint);
 walk.append(card);queueMicrotask(update);
}
function carryReviewFooter(){
 const entries=carryEntries(),actions=el('div',undefined,'pd-footer-actions pd-wizard-actions');{const back=btn(tr('close_walk_previous'),()=>{carryCursor--;render();wizardFocus();},carryCursor===0);back.id='pd-carry-back';actions.append(back);}
 const summary=carryCursor===entries.length,next=btn(tr(summary?'wizard_review_next':'carry_walk_next'),()=>{if(summary){if(entries.some(([,d])=>!d.stock_checked)){carryCursor=entries.findIndex(([,d])=>!d.stock_checked);render();return;}beginOpen();return;}const [id,d]=entries[carryCursor];if(!valid(d.carried_quantity,product(id))||Number(d.carried_quantity)>stock(product(id)))return;d.stock_checked=true;carryCursor++;render();wizardFocus();},!writable());next.id='pd-wizard-next';next.classList.add('pd-primary');actions.append(morningListButton(entries[carryCursor]?.[0]),next);footer.append(actions);
}
function overnightEntries(){return openingEntries().filter(([id])=>isPdm(product(id)));}
function overnightReviewView(){
 const entries=overnightEntries(),entry=entries[nightCursor];
 wizardHeading('wizard_night_title','wizard_night_hint');
 const progress=el('section',undefined,'pd-carry-progress'),bar=el('progress');
 const status=el('strong');
 const updateProgress=()=>{
  const checked=entries.filter(([id])=>nightConfirmed.has(id)).length;
  bar.value=checked;
  status.textContent=tr('carry_walk_progress').replace('{done}',String(checked)).replace('{total}',String(entries.length));
 };
 bar.max=entries.length||1;updateProgress();
 progress.append(status,bar);if(!entry)body.append(progress);
 const plan=(sheet.prepared_for_today?.lines||[]).filter(line=>Number(line.quantity)>0&&isPdm(product(line.id_product)));
 if(plan.length){
  const details=el('details',undefined,'pd-wizard-plan');
  details.append(el('summary',tr('wizard_prepared_yesterday')));
  for(const line of plan){
   const p=product(line.id_product);
   details.append(el('p',p.name+' · '+Number(line.quantity)+' '+unit(p)));
  }
  body.append(details);
 }

 if(!entry){
  body.append(el('h2',tr('night_walk_summary')));
  if(!entries.length){
   body.append(el('p',tr(sheet.products.some(isPdm)?'filter_empty':'night_pdm_empty'),'pd-muted'));
  }else{
   const rows=table([tr('product'),tr('wizard_night_quantity'),tr('action')]);
   for(const [index,[id,d]] of entries.entries()){
    const p=product(id),row=el('tr'),action=el('td');
    const edit=btn(tr('carry_walk_edit'),()=>{nightCursor=index;render();wizardFocus();},!writable());
    edit.dataset.nightEdit=String(id);
    edit.setAttribute('aria-label',tr('carry_walk_edit')+' — '+p.name);
    action.append(edit);row.append(nameCell(p),stockCell(d.overnight_quantity,p),action);rows.append(row);
   }
  }
 }else{
  const [id,d]=entry,p=product(id),card=el('section',undefined,'pd-count-card pd-night-card');
  const walk=productWalk(entries,nightCursor,index=>{nightCursor=index;render();wizardFocus();},{quantityOf:d=>d.overnight_quantity,confirmed:id=>nightConfirmed.has(id),selector:'nightJump'});
  card.dataset.nightCard=String(id);productWalkHeading(card,p);
  const label=el('label',tr('wizard_night_quantity')),input=countInput(d.overnight_quantity,p);
  input.disabled=!writable()||!p.supported;input.readOnly=!p.supported;
  input.dataset.openingProduct=String(id);input.dataset.openingField='overnight_quantity';label.htmlFor=input.id;
  const planned=plan.find(line=>Number(line.id_product)===id);
  if(planned)card.append(quantitySummary('wizard_prepared_yesterday',countQuantityText(planned.quantity,p),'previous-plan'));
  const detail=el('div',undefined,'pd-opening-facts');
  detail.append(quantitySummary('wizard_available',countQuantityText(d.carried_quantity,p),'carry'),quantitySummary('wizard_produced_quantity',countQuantityText(d.production_quantity,p),'plan'));
  const total=el('strong'),preview=quantitySummary('wizard_total',total,'opening');
  preview.setAttribute('aria-live','polite');
  const updateTotal=()=>{total.textContent=valid(d.quantity,p)?countQuantityText(d.quantity,p):'—';};
  input.oninput=()=>{
   const value=scale(input.value);d.overnight_quantity=value===null?input.value:decimal(value);
   nightConfirmed.delete(id);openingReached=Math.min(openingReached,1);updateOpeningTotal(d);
   if(Number(d.quantity)>0){d.absence_reason=null;d.absence_comment=null;}
   wizardNavigation();updateTotal();walk.update();updateWizardActions();
  };
  updateTotal();card.append(detail,label,countQuantityControl(input,p),preview);walk.append(card);
 }

 addSelector(p=>opening.get(p.id_product)?.overnight_quantity??null,(p,{total})=>{
  increaseOpeningQuantity(p,'overnight_quantity',total);
  nightConfirmed.delete(p.id_product);
  openingReached=Math.min(openingReached,1);
  nightCursor=overnightEntries().findIndex(([id])=>id===p.id_product);
  render();wizardFocus();
 },isPdm,{nativeQuantity:true});
}
function overnightReviewFooter(){
 const entries=overnightEntries(),entry=entries[nightCursor],actions=el('div',undefined,'pd-footer-actions pd-wizard-actions');
 const back=btn(tr(nightCursor>0?'close_walk_previous':'back'),()=>{
  if(nightCursor>0)nightCursor--;
  else{openingStep=0;carryCursor=carryEntries().length;}
  render();wizardFocus();
 });
 back.id='pd-night-back';actions.append(back);
 if(addProductAction)actions.append(addProductAction);
 const missing=entries.findIndex(([id])=>!nightConfirmed.has(id));
 const next=btn(tr(entry||missing>=0?'carry_walk_next':'wizard_production_next'),()=>{
  if(entry){
   const [id,d]=entry;
   if(!valid(d.overnight_quantity,product(id)))return;
   nightConfirmed.add(id);
   const nextIndex=entries.findIndex(([pid],index)=>index>nightCursor&&!nightConfirmed.has(pid));
   nightCursor=nextIndex<0?entries.length:nextIndex;
  }else if(missing>=0)nightCursor=missing;
  else{openingStep=2;openingReached=2;}
  render();wizardFocus();
 },!writable());
 next.id='pd-wizard-next';next.classList.add('pd-primary');actions.append(morningListButton(entries[nightCursor]?.[0]),next);footer.append(actions);
 updateWizardActions();
}
// ---------- Matin : quatre écrans, « Précédent » et « Suivant » ----------
// Restes, plaques, production, ouverture. Each list comes filled (yesterday's stock, last night's trays, the plan): the worker corrects only
// what differs, and « Suivant » confirms the whole screen. A smaller leftover asks its waste reason and its photo on its row; a mandatory
// product at 0, its absence reason. What is still missing is named under the buttons, and « Suivant » takes the worker to it. At the
// production step the gauge compares the opening with the day's forecast and proposes what to add, rounded to the batch; what has enough
// stays folded. The last screen sums up the opening and its points to note. A row's name opens the product card (photo, portions); « Voir
// la liste » comes back. The opening sent to the API is the same as with the cards: only the drafts' filling changes.
// The page starts with the lists; data-walk-mode="card" on #production-day starts with the cards instead (the card tests use it).
const morningFields=['carried_quantity','overnight_quantity','production_quantity'],morningNames=['carry','night','production'];
const pluralRule=new Intl.PluralRules(document.documentElement.lang||undefined);
// « 1 produit », « 2 produits », and the Polish few / many forms: key_one, key_few, key_many, key_other.
const plural=(key,n,values={})=>{const form=key+'_'+pluralRule.select(n);return format(t['day_'+form]!==undefined?form:key+'_other',{...values,n});};
let morningRefresh=null;
// The morning in progress (ticks, quantities typed in, step reached) outlives a new read of the day (after a save or a refused opening)
// and a reload of the page (another worker, another page and back, a tablet asleep): the tablet keeps it for this shop, date and sector
// until the day opens. A product whose stock moved since it was checked is the only one to check again; the leftovers say which.
let morningMoved=[];
const morningKey=()=>productionDayKey()+':morning';
function morningStock(p){return String(p?.stock_quantity??'')+'|'+String(p?.in_stock??'');}
function morningKept(){return wizard()&&sheet.status==='NOT_OPEN'&&opening.size?{date:sheet.date,step:openingStep,reached:openingReached,night:[...nightConfirmed],production:[...productionConfirmed],drafts:[...opening]}:null;}
function keepMorning(){try{const kept=morningKept();if(kept)localStorage.setItem(morningKey(),JSON.stringify(kept));else localStorage.removeItem(morningKey());}catch(_){}}
function storedMorning(){try{for(const key of Object.keys(localStorage))if(key.startsWith('kitchen-production-day:')&&key.endsWith(':morning')&&key!==morningKey())localStorage.removeItem(key);return JSON.parse(localStorage.getItem(morningKey()));}catch(_){return null;}}
function restoreMorning(kept){
 morningMoved=[];
 if(!wizard()||sheet.status!=='NOT_OPEN'){try{localStorage.removeItem(morningKey());}catch(_){}return;}
 if(!kept||kept.date!==sheet.date||!Array.isArray(kept.drafts))return;
 for(const [id,saved] of kept.drafts){
  const p=sheet.products.find(item=>item.id_product===Number(id));
  if(!p||!saved||typeof saved!=='object')continue;
  const d={reason:null,comment:null,discard_confirmed:false,...newOpeningDraft(p),...(opening.get(p.id_product)||{}),...saved};
  if(saved.base!==morningStock(p)){
   // Sold, counted or corrected meanwhile: its leftover proposes the new stock and is checked again; nothing to check without stock.
   Object.assign(d,{base:morningStock(p),carried_quantity:String(stock(p)),stock_checked:stock(p)>0?false:!!saved.stock_checked,discard_confirmed:false,reason:null,comment:null,photo_ids:[]});
   delete d.waste_allocations;
   if(stock(p)>0)morningMoved.push(p.id_product);
  }
  updateOpeningTotal(d);
  if(Number(d.quantity)>0){d.absence_reason=null;d.absence_comment=null;}
  opening.set(p.id_product,d);
 }
 for(const id of kept.night||[])if(opening.has(Number(id)))nightConfirmed.add(Number(id));
 for(const id of kept.production||[])if(opening.has(Number(id)))productionConfirmed.add(Number(id));
 let reached=Math.min(3,Math.max(0,Number(kept.reached)||0));
 if(!morningReady(0))reached=0;else if(reached>1&&!morningReady(1))reached=1;else if(reached>2&&!morningReady(2))reached=2;
 openingReached=reached;openingStep=Math.min(Math.max(0,Number(kept.step)||0),reached);
}
function morningEntries(step){return step===0?carryEntries():step===1?overnightEntries():openingEntries();}
function morningChecked(step,id,d){return step===0?!!d.stock_checked:(step===1?nightConfirmed:productionConfirmed).has(id);}
function morningValid(step,id,d){const p=product(id),value=d[morningFields[step]];return valid(value,p)&&(step!==0||scale(value)<=scale(p.stock_quantity));}
// A mandatory product at 0 still needs its absence reason, given on its row.
function morningDecision(id,d){const p=product(id);return mandatoryMissing(p,d)&&(!(sheet.absence_reasons||[]).includes(d.absence_reason)||d.absence_reason==='other'&&!(d.absence_comment||'').trim());}
function morningGap(id,d){const p=product(id);return valid(d.carried_quantity,p)&&scale(d.carried_quantity)<scale(p.stock_quantity);}
function morningPhotosReady(d){return (d.photo_ids||[]).length>0&&!(photoEntries.get(d)||[]).some(entry=>entry.status!=='done');}
// A smaller leftover is justified on its row: one waste reason for the whole difference and at least one uploaded photo.
function morningGapReady(id,d){return !morningGap(id,d)||!!d.discard_confirmed&&!!d.waste_allocations?.length&&morningPhotosReady(d);}
function setMorningGapReason(id,d,reason){
 const p=product(id);d.reason=null;d.comment=null;
 if(reason&&morningGap(id,d))d.waste_allocations=[{reason,quantity:difference(p.stock_quantity,d.carried_quantity),comment:null}];else delete d.waste_allocations;
 d.discard_confirmed=!!d.waste_allocations&&morningPhotosReady(d);
}
// What « Suivant » needs from a row: a valid quantity, the reason and photo of a smaller leftover, the reason of a mandatory product at 0.
function morningComplete(step,id,d){return morningValid(step,id,d)&&(step!==0||morningGapReady(id,d))&&(step!==2||!morningDecision(id,d));}
function morningDone(step,id,d){return morningComplete(step,id,d)&&morningChecked(step,id,d);}
function morningReady(step){return morningEntries(step).every(([id,d])=>morningDone(step,id,d));}
function morningOpenReady(){return wizardOpeningValid()&&carryEntries().every(([id,d])=>morningGapReady(id,d));}
function setMorningChecked(step,id,d,on){if(step===0)d.stock_checked=on;else{const set=step===1?nightConfirmed:productionConfirmed;if(on)set.add(id);else set.delete(id);}}
// Last night's trays, as prepared yesterday for today: the night step starts from them, as on the approved mockup, and the worker
// corrects what was not baked as planned; a product baked otherwise is named in the opening review.
function preparedQuantity(p){const line=isPdm(p)?(sheet.prepared_for_today?.lines||[]).find(item=>Number(item.id_product)===p.id_product&&Number(item.quantity)>0):null;return line?decimal(scale(String(line.quantity))):'0';}
function nightChanged(id,d){const p=product(id);return valid(d.overnight_quantity,p)&&scale(d.overnight_quantity)!==scale(preparedQuantity(p));}
const morningWasteOrder=['expiration','damage','quality','tasting','other_waste'];
function morningWasteReasons(){return [...(sheet.waste_reasons||[])].sort((a,b)=>(morningWasteOrder.indexOf(a.key)+1||99)-(morningWasteOrder.indexOf(b.key)+1||99));}
function morningWasteLabel(d){const key=d.waste_allocations?.[0]?.reason;return (sheet.waste_reasons||[]).find(reason=>reason.key===key)?.label||'';}
// The day's forecast against the opening quantity. The API's projected stock describes today's stock, so the morning does not use it.
function morningForecast(p,d,windows,currentIndex){return currentIndex>=0&&valid(d.quantity,p)?stockForecast(p,windows,currentIndex,windows.length-1,Number(d.quantity),false):null;}
function openMorningCard(step,id){
 walkMode='card';
 const index=Math.max(0,morningEntries(step).findIndex(([pid])=>pid===id));
 if(step===0)carryCursor=index;else if(step===1)nightCursor=index;else productionCursor=index;
 render();wizardFocus();
}
function morningListButton(id){
 const list=btn(tr('morning_list'),()=>{walkMode='list';render();const row=body.querySelector('[data-morning-product="'+id+'"]');if(row){row.scrollIntoView({block:'center'});row.querySelector('input')?.focus({preventScroll:true});}else wizardFocus();});
 list.id='pd-list-mode';return list;
}
// What is left on a step, named in the footer: « Suivant » takes the worker to the first of them.
function morningLeft(step){
 const entries=morningEntries(step),bad=entries.filter(([id,d])=>!morningValid(step,id,d)).length;
 const gaps=step===0?entries.filter(([id,d])=>morningValid(0,id,d)&&!morningGapReady(id,d)).length:0;
 const decisions=step===2?entries.filter(([id,d])=>morningValid(2,id,d)&&morningDecision(id,d)).length:0;
 const parts=[bad&&plural('morning_count_invalid',bad),gaps&&plural('morning_count_gaps',gaps),decisions&&plural('morning_count_decisions',decisions)].filter(Boolean);
 return parts.length>1?format('morning_hint_and',{a:parts.slice(0,-1).join(', '),b:parts[parts.length-1]}):parts[0]||'';
}
// The products that the opening and the production still leave short before closing ([id, time]), from the production step.
let morningShort=[];
// What the footer says above the buttons: the screen's total, then in bold what is still left or still short.
function morningHint(step){
 const left=morningLeft(step);if(left)return ['',format('morning_hint_go',{text:left})];
 const entries=morningEntries(step);
 if(step===0){const fixed=entries.filter(([id,d])=>morningGap(id,d)).length;return [[plural('morning_summary_products',entries.length),fixed&&plural('morning_summary_fixed',fixed)].filter(Boolean).join(', '),''];}
 if(step===1){const changed=entries.filter(([id,d])=>nightChanged(id,d)).length;return [[plural('morning_summary_products',entries.length),changed&&plural('morning_summary_changed',changed)].filter(Boolean).join(', '),''];}
 const made=entries.filter(([,d])=>scale(d.production_quantity)>0);
 const summary=made.length?plural('morning_summary_pieces',made.length,{amount:piecesText(made.map(([id,d])=>[product(id),Number(d.production_quantity)]))}):tr('morning_summary_nothing');
 return [summary+'.',morningShortText()];
}
// « 60 pièces », « 60 pièces + 2,5 kg »: the pieces and the weight of a list of [product, quantity].
function piecesText(list){
 const pieces=list.filter(([p])=>!weighted(p)).reduce((sum,[,n])=>sum+n,0),kg=list.filter(([p])=>weighted(p)).reduce((sum,[,n])=>sum+n,0);
 return [(pieces||!kg)&&amountText(pieces,{unit:'piece'}),kg&&amountText(kg,{unit:'kg'})].filter(Boolean).join(' + ');
}
function morningShortText(){
 const short=morningShort.map(([id,time])=>[product(id)?.name,time]).filter(([name])=>name);
 if(!short.length)return '';
 if(short.length===1)return format(short[0][1]?'morning_short_one':'morning_short_one_closing',{name:short[0][0],time:short[0][1]});
 return format('morning_short_many',{names:short.slice(0,3).map(([name])=>name).join(', ')+(short.length>3?' …':'')});
}
// « Suivant » confirms the whole screen. Something still missing: the first row concerned is shown with the control to fill.
function morningAdvance(step){
 const open=morningEntries(step).find(([id,d])=>!morningComplete(step,id,d));
 if(open){morningShow(step,open[0]);return;}
 for(const [id,d] of morningEntries(step))setMorningChecked(step,id,d,true);
 if(step===0){finishCarryReview();return;}
 if(step===2&&sheet.preparation_revision===undefined){submitOpen();return;}
 openingStep=step+1;openingReached=Math.max(openingReached,step+1);render();wizardFocus();
}
function morningShow(step,id){
 let row=body.querySelector('[data-morning-product="'+id+'"]');
 if(!row){Object.assign(openingFilters,{life:'',group:'',category:'',search:''});if(step===2)morningShowAll=true;render();row=body.querySelector('[data-morning-product="'+id+'"]');}
 const d=opening.get(id);if(!row||!d)return;
 // A row already complete (reached from the opening review) takes the cursor in its quantity.
 const control=!morningValid(step,id,d)||morningComplete(step,id,d)?row.querySelector('input[data-opening-field]')
  :step===0?(!d.waste_allocations?.length?row.querySelector('[data-morning-reason]'):row.querySelector('[data-waste-photo-input]'))
  :(sheet.absence_reasons||[]).includes(d.absence_reason)?row.querySelector('[data-morning-comment]'):row.querySelector('[data-morning-absence]');
 row.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 (control||row.querySelector('input'))?.focus({preventScroll:true});
 morningRefresh?.();
}
let morningShowAll=false;
// One search field over a list, as on the mockups. It searches by name; the page is drawn again with the cursor kept in the field.
function momentSearch(value,onInput){
 const field=el('input',undefined,'pd-moment-search');
 field.type='search';field.placeholder=tr('search_products').replace(/\s*(…|\.\.\.)$/,'');field.value=value||'';field.autocomplete='off';
 field.dataset.filterSearch='moment';field.setAttribute('aria-label',field.placeholder);
 field.oninput=()=>{onInput(field.value);stockRender();};
 body.append(field);
 return field;
}
// A band of a list: the category or the section, its count on the right.
function momentBand(card,title,count,kind=''){
 const band=el('div',undefined,'pd-day-section pd-moment-band'+(kind?' pd-day-section-'+kind:''));
 band.append(el('h3',title),el('span',plural('morning_group_products',count)));card.append(band);return band;
}
// The production proposed from the day's forecast is filled in once, as the mockup says, for each product without a plan that would run
// short with its leftovers and last night's trays; the worker adjusts it. A quantity the worker has set is kept.
function morningPropose(windows,currentIndex){
 if(currentIndex<0||!writable()||stockBatchData().status==='loading')return;
 let changed=false;
 for(const [id,d] of opening){
  if(d.proposed!==undefined)continue;
  const p=product(id);d.proposed='0';changed=true;
  if(!p?.supported||scale(plannedQuantity(p))>0||scale(d.production_quantity)!==0||productionConfirmed.has(id))continue;
  const proposal=rebakeProposal(p,morningBaseForecast(p,d,windows,currentIndex));
  if(!proposal)continue;
  d.production_quantity=decimal(Math.round(proposal.quantity*10000));d.proposed=d.production_quantity;
  updateOpeningTotal(d);if(Number(d.quantity)>0){d.absence_reason=null;d.absence_comment=null;}
 }
 if(changed)keepMorning();
}
// The forecast with the leftovers and the trays only, before any production: what the proposal makes up for.
function morningBaseForecast(p,d,windows,currentIndex){
 const base=(scale(d.carried_quantity)??0)+(scale(d.overnight_quantity)??0);
 return currentIndex>=0?stockForecast(p,windows,currentIndex,windows.length-1,base/10000,false):null;
}
// Production row of the mockup: what is there before production (leftovers, trays), then the bar of the opening against the sales
// expected until closing, then − / the quantity / + by batch with the proposal or the plan under it.
// What a row's bar shows: the opening (leftovers and trays), the production, what will be missing. The rows of a list share one scale,
// so that a small product has a short bar, as on the mockup.
function morningGaugeParts(d,forecast){
 return [Math.max(0,(Number(d.carried_quantity)||0)+(Number(d.overnight_quantity)||0)),Math.max(0,Number(d.production_quantity)||0),forecast&&forecast.end<0?-forecast.end:0];
}
function morningGauge(p,d,forecast,windows,max=0){
 const box=el('div',undefined,'pd-morning-gauge'),bar=el('div',undefined,'pd-morning-bar'),caption=el('p',undefined,'pd-morning-caption');
 const [open,make,missing]=morningGaugeParts(d,forecast),rest=Math.max(0,max-open-make-missing);
 bar.setAttribute('aria-hidden','true');
 for(const [value,kind] of [[open,'open'],[make,'make'],[missing,'missing']])if(value>0){const part=el('i',undefined,'pd-morning-'+kind);part.style.flexGrow=String(value);bar.append(part);}
 if(!bar.children.length)bar.classList.add('is-empty');
 else if(rest>0){const part=el('i',undefined,'pd-morning-rest');part.style.flexGrow=String(rest);bar.append(part);}
 const now=gaugeAmount(open+make,p);
 if(forecast){
  const time=windowEnd(windows[forecast.shortIndex??windows.length-1]);
  const status=el('span',missing?format(time?'morning_short_before':'morning_short_before_closing',{quantity:gaugeAmount(missing,p),time}):tr('live_ok_closing'),missing?'is-short':'is-ok');
  caption.append(rich(tr('morning_gauge_caption'),{open:now,sales:gaugeAmount(forecast.sales,p),status}));
 }else caption.append(rich(tr('morning_gauge_open'),{open:now}));
 box.append(bar,caption);
 return box;
}
function morningListView(step){
 const entries=morningEntries(step),name=morningNames[step];
 if(step===2&&sheet.production_plan_available===false){const warning=el('p',tr('plan_unavailable'),'pd-warning');warning.setAttribute('role','status');body.append(warning);}
 const head=momentHead(tr('morning_title_'+name),tr('morning_intro_'+name));
 // After a new read of the day: the leftovers whose stock moved since they were confirmed, named at the top until « Suivant » again.
 const moved=step===0?morningMoved.filter(id=>opening.get(id)&&!opening.get(id).stock_checked).map(id=>product(id)?.name).filter(Boolean):[];
 if(moved.length){const note=el('p',format('morning_moved',{names:moved.slice(0,5).join(', ')+(moved.length>5?' …':'')}),'pd-warning pd-morning-moved');note.setAttribute('role','status');head.append(note);}
 pageHelp('wizard_'+name+'_hint');
 // The forecast and the batch sizes load from the first step, so that the production list is drawn once with its gauges.
 const windows=step===2?stockWindows():(loadWindows(),[]),currentIndex=windows.findIndex(w=>w.current);
 if(writable())stockBatchData();
 if(step===2)morningPropose(windows,currentIndex);
 if(!entries.length)body.append(el('p',tr(step===1?(sheet.products.some(isPdm)?'filter_empty':'night_pdm_empty'):step===0?'wizard_no_carry':'empty'),'pd-muted'));
 const rowsInfo=entries.map(([id,d])=>({id,d,p:product(id)}));
 const forecastOf=info=>{info.now=Number(info.d.quantity);info.forecast=morningForecast(info.p,info.d,windows,currentIndex);info.kind=stockKind(info.p,info.forecast,currentIndex,info.now);};
 if(step===2)rowsInfo.forEach(forecastOf);
 // One scale for the bars of the list, set when the list is drawn.
 const gaugeMax=step===2?Math.max(0,...rowsInfo.map(info=>morningGaugeParts(info.d,info.forecast).reduce((a,b)=>a+b,0))):0;
 // With the day's forecast, the production step lists what to make (what runs short, what is planned or proposed, a mandatory product
 // at 0) and folds what has enough. Without it, every product by category, with the search as on the other steps.
 const split=step===2&&currentIndex>=0,searchable=!split&&entries.length>0;
 if(searchable)momentSearch(openingFilters.search,value=>{openingFilters.search=value;});
 const shown=rowsInfo.filter(info=>!searchable||matchesOpeningFilters(info.p,{life:'',group:'',category:'',search:openingFilters.search}));
 const needs=info=>info.kind==='short'||info.kind==='soon'||scale(info.d.production_quantity)>0||mandatoryMissing(info.p,info.d)||!morningValid(2,info.id,info.d);
 const make=split?shown.filter(needs).sort((a,b)=>{const ua=a.kind==='short'||a.kind==='soon',ub=b.kind==='short'||b.kind==='soon';return ub-ua||(ua&&ub?urgency(a,b):productOrder(a.p,b.p));}):shown;
 const enough=split?shown.filter(info=>!needs(info)):[];
 const card=el('div',undefined,'pd-day-list pd-morning-list pd-morning-step-'+name),sectors=new Set(entries.map(([id])=>product(id).sector_name||''));
 function addRow(info){
  const {id,d,p}=info;
  const row=el('article',undefined,'pd-morning-row'+(step===2?' pd-morning-prow':'')),open=btn('',()=>openMorningCard(step,id)),sub=el('small');
  row.dataset.morningProduct=String(id);open.className='pd-morning-name';open.dataset.morningOpen=String(id);open.append(el('strong',p.name),sub);
  const field=morningFields[step],input=countInput(d[field],p);
  input.dataset.openingProduct=String(id);input.dataset.openingField=field;input.disabled=!writable()||!p.supported;input.readOnly=!p.supported;
  input.setAttribute('aria-label',tr(['morning_col_carry','morning_col_night','morning_col_production'][step])+' — '+p.name);
  if(step===0)input.max=String(stock(p));
  row.append(open);
  const gauge=step===2?el('div',undefined,'pd-morning-gauge-cell'):null,note=el('small',undefined,'pd-morning-qty-note');
  if(gauge)row.append(gauge);
  if(step===2){
   // − / the quantity / +, by batch when its size is known; the plan or the proposal under it.
   const batch=rebakeBatch(p),unitStep=batch?Math.round(batch*10000):weighted(p)?1000:fractional(p)?2500:10000;
   const box=el('div',undefined,'pd-morning-qty'),stepper=el('div',undefined,'pd-morning-stepper');
   const buttons=[-1,1].map(sign=>{
    const button=btn(sign<0?'−':'+',()=>{
     const now=scale(input.value)??0,next=Math.max(0,sign>0?(Math.floor(now/unitStep)+1)*unitStep:(Math.ceil(now/unitStep)-1)*unitStep);
     if(next===now)return;
     input.value=countInputFormatter.format(next/10000);input.dispatchEvent(new Event('input',{bubbles:true}));
    },input.disabled);
    button.dataset.morningStep=id+':'+sign;
    button.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' '+(batch?tr('rebake_batch_one'):weighted(p)?'0,1 kg':countQuantityText(decimal(unitStep),p))+' — '+p.name);
    return button;
   });
   stepper.append(buttons[0],input,buttons[1]);box.append(stepper,note);row.append(box);
  }else row.append(input);
  // A smaller leftover asks its waste reason and its photo on the row, in one row of tiles; a mandatory product at 0, its absence reason.
  const fix=el('div',undefined,'pd-morning-fix');fix.hidden=true;row.append(fix);
  function buildGap(){
   const reasons=el('div',undefined,'pd-morning-reasons');reasons.setAttribute('role','group');reasons.setAttribute('aria-label',format('morning_reason_label',{name:p.name}));
   for(const reason of morningWasteReasons()){
    const option=btn(reason.label,()=>{setMorningGapReason(id,d,reason.key);d.stock_checked=false;openingReached=0;wizardNavigation();updateRow();update();
     if(!morningPhotosReady(d))fix.querySelector('[data-waste-photo-input]')?.focus({preventScroll:true});},input.disabled);
    option.dataset.morningReason=id+':'+reason.key;reasons.append(option);
   }
   reasons.append(photoTile(p,d,()=>{setMorningGapReason(id,d,d.waste_allocations?.[0]?.reason||null);if(!morningGapReady(id,d)&&(d.stock_checked||openingReached)){d.stock_checked=false;openingReached=0;wizardNavigation();}updateRow();update();}));
   fix.append(reasons);
  }
  function buildAbsence(){
   const reasons=el('div',undefined,'pd-morning-reasons');reasons.setAttribute('role','group');reasons.setAttribute('aria-label',tr('wizard_absence_label')+' — '+p.name);
   for(const reason of sheet.absence_reasons||[]){
    const option=btn(tr('wizard_absence_'+reason),()=>{
     d.absence_reason=reason;if(reason!=='other')d.absence_comment=null;productionConfirmed.delete(id);updateRow();update();
     if(reason==='other')fix.querySelector('[data-morning-comment]')?.focus({preventScroll:true});
    },!writable());
    option.dataset.morningAbsence=id+':'+reason;reasons.append(option);
   }
   const comment=el('label',tr('wizard_absence_comment'),'pd-morning-comment'),text=el('textarea');
   text.value=d.absence_comment||'';text.maxLength=500;text.required=true;text.disabled=!writable();text.dataset.morningComment=String(id);
   text.oninput=()=>{d.absence_comment=text.value;productionConfirmed.delete(id);updateRow();update();};
   comment.append(text);fix.append(reasons,comment);
  }
  function updateFix(){
   const kind=step===0&&morningGap(id,d)?'gap':step===2&&mandatoryMissing(p,d)?'absence':'';
   if(fix.dataset.kind!==kind){fix.replaceChildren();fix.dataset.kind=kind;if(kind==='gap')buildGap();if(kind==='absence')buildAbsence();}
   fix.hidden=!kind;
   for(const option of fix.querySelectorAll('[data-morning-reason]'))option.setAttribute('aria-pressed',String(option.dataset.morningReason===id+':'+(d.waste_allocations?.[0]?.reason||'')));
   for(const option of fix.querySelectorAll('[data-morning-absence]'))option.setAttribute('aria-pressed',String(option.dataset.morningAbsence===id+':'+(d.absence_reason||'')));
   const comment=fix.querySelector('.pd-morning-comment');if(comment)comment.hidden=d.absence_reason!=='other';
  }
  function updateRow(){
   const good=morningValid(step,id,d),gap=step===0&&morningGap(id,d),changed=step===1&&nightChanged(id,d),decision=step===2&&morningDecision(id,d),missing=step===2&&mandatoryMissing(p,d);
   input.setAttribute('aria-invalid',String(!good));row.classList.toggle('is-invalid',!good);row.classList.toggle('is-gap',good&&(gap||changed||missing));
   const planned=step===1?preparedQuantity(p):'0',before=(Number(d.carried_quantity)||0)+(Number(d.overnight_quantity)||0);
   const mandatoryEmpty=step===2&&p.is_mandatory_assortment&&before<=0;
   sub.className=!good?'pd-morning-error':gap&&!morningGapReady(id,d)||decision||mandatoryEmpty?'pd-morning-warning':'';
   sub.textContent=!good?(step===0?format('morning_invalid_carry',{quantity:countQuantityText(p.stock_quantity,p)}):tr('morning_invalid'))
    :step===0?(!gap?format('morning_yesterday',{quantity:countQuantityText(p.stock_quantity,p)})
     :format(morningGapReady(id,d)?'morning_gap_done':'morning_gap_why',{yesterday:countQuantityText(p.stock_quantity,p),quantity:gaugeAmount(Number(difference(p.stock_quantity,d.carried_quantity)),p),reason:morningWasteLabel(d)}))
    :step===1?(scale(planned)>0?format(changed?'morning_trays_changed':'morning_trays',{quantity:gaugeAmount(Number(planned),p),done:gaugeAmount(Number(d.overnight_quantity)||0,p)}):tr('morning_trays_none'))
    :decision?tr('morning_mandatory'):mandatoryEmpty?tr('morning_mandatory_empty'):morningParts(p,d);
   updateFix();
   if(!gauge)return;
   forecastOf(info);
   gauge.replaceChildren(morningGauge(p,d,info.forecast,windows,gaugeMax));
   const plan=plannedQuantity(p),proposal=info.forecast?rebakeProposal(p,morningBaseForecast(p,d,windows,currentIndex)):null;
   note.textContent=scale(plan)>0?format('morning_planned',{quantity:gaugeAmount(Number(plan),p)})
    :proposal?format('morning_proposed',{text:proposal.batch?format('live_batches_of',{batches:batchText(proposal.batches),size:gaugeAmount(proposal.batch,p)}):gaugeAmount(proposal.quantity,p)}):'';
   note.classList.toggle('is-short',!!info.forecast&&info.forecast.end<0);
   input.closest('.pd-morning-stepper')?.classList.toggle('is-set',(scale(d.production_quantity)||0)>0);
  }
  input.oninput=()=>{
   const value=scale(input.value);d[field]=value===null?input.value:decimal(value);
   if(step===0){
    // A new count keeps the reason and the photos while a difference is left; with no difference left they go.
    d.stock_checked=false;openingReached=0;
    if(!morningValid(0,id,d))d.discard_confirmed=false;
    else if(morningGap(id,d))setMorningGapReason(id,d,d.waste_allocations?.[0]?.reason||null);
    else{d.discard_confirmed=false;d.reason=null;d.comment=null;delete d.waste_allocations;d.photo_ids=[];photoEntries.delete(d);}
   }
   if(step===1){nightConfirmed.delete(id);openingReached=Math.min(openingReached,1);}
   if(step===2){productionConfirmed.delete(id);openingReached=Math.min(openingReached,2);}
   updateOpeningTotal(d);if(Number(d.quantity)>0){d.absence_reason=null;d.absence_comment=null;}
   if(step===2)for(const button of row.querySelectorAll('[data-morning-step]'))button.disabled=input.disabled||button.dataset.morningStep.endsWith(':-1')&&(scale(input.value)??0)<=0;
   wizardNavigation();updateRow();update();
  };
  updateRow();
  if(step===2)for(const button of row.querySelectorAll('[data-morning-step]'))button.disabled=input.disabled||button.dataset.morningStep.endsWith(':-1')&&(scale(input.value)??0)<=0;
  card.append(row);
 }
 // Bands in the order of the list, each followed by its rows.
 const bands=new Map();
 for(const info of make){
  const {p}=info,key=split?'make':String(p.sector_id??'none')+':'+String(p.category_id??'none');
  if(!bands.has(key))bands.set(key,{title:split?tr('morning_group_make'):[sectors.size>1&&p.sector_name,p.category_name||tr('uncategorized')].filter(Boolean).join(' › '),list:[]});
  bands.get(key).list.push(info);
 }
 for(const {title,list} of bands.values()){momentBand(card,title,list.length);list.forEach(addRow);}
 if(enough.length){
  const fold=el('div',undefined,'pd-day-enough pd-morning-enough'),toggle=btn(tr(morningShowAll?'morning_hide':'morning_show'),()=>{morningShowAll=!morningShowAll;stockRender();});
  toggle.dataset.morningShow='1';toggle.setAttribute('aria-expanded',String(morningShowAll));
  fold.append(el('strong',plural('morning_enough',enough.length)),toggle);card.append(fold);
  if(morningShowAll){momentBand(card,tr('morning_group_enough'),enough.length);enough.forEach(addRow);}
 }
 if(!shown.length&&entries.length)card.append(el('p',tr('filter_empty'),'pd-day-calm pd-muted'));
 if(card.children.length)body.append(card);
 function update(){
  if(step===2&&currentIndex>=0){
   rowsInfo.forEach(forecastOf);
   morningShort=rowsInfo.filter(info=>info.kind==='short'||info.kind==='soon').map(info=>[info.id,windowEnd(windows[info.forecast.shortIndex??windows.length-1])]);
  }else if(step===2)morningShort=[];
  morningRefresh?.();
 }
 morningRefresh=null;update();
 if(step===1)addSelector(p=>opening.get(p.id_product)?.overnight_quantity??null,(p,{total})=>{
  increaseOpeningQuantity(p,'overnight_quantity',total);nightConfirmed.delete(p.id_product);openingReached=Math.min(openingReached,1);
  render();body.querySelector('[data-morning-product="'+p.id_product+'"] input')?.focus();
 },isPdm,{nativeQuantity:true});
 if(step===2)addSelector(p=>opening.get(p.id_product)?.production_quantity??null,(p,{total})=>{
  increaseOpeningQuantity(p,'production_quantity',total);productionConfirmed.delete(p.id_product);openingReached=Math.min(openingReached,2);
  render();body.querySelector('[data-morning-product="'+p.id_product+'"] input')?.focus();
 });
 // « Ajouter un produit » sits under the list, so that the footer keeps « Précédent » and « Suivant » only.
 if(step>0&&addProductAction){const more=el('div',undefined,'pd-moment-more');more.append(addProductAction);body.append(more);}
}
// « Restes 10, plaques 24 »: what is there before production, or « Rien en stock ».
function morningParts(p,d){
 const parts=[[d.carried_quantity,'morning_part_rest'],[d.overnight_quantity,'morning_part_trays']].filter(([n])=>Number(n)>0).map(([n,key])=>format(key,{n:gaugeAmount(Number(n),p)}));
 const text=parts.join(', ')||tr('morning_part_none');
 return text.charAt(0).toLocaleUpperCase(document.documentElement.lang||undefined)+text.slice(1);
}
// Last step of the morning: what the opening will record, the points to note, then « Ouvrir la journée ».
function morningReviewView(){
 momentHead(tr('morning_title_review'),tr('morning_intro_review'));
 const carry=carryEntries(),night=overnightEntries(),made=openingEntries().filter(([,d])=>scale(d.production_quantity)>0);
 const fixed=carry.filter(([id,d])=>morningGap(id,d)),changed=night.filter(([id,d])=>nightChanged(id,d));
 const pieces=made.map(([id,d])=>[product(id),Number(d.production_quantity)]);
 momentTiles([
  [tr('wizard_carry'),String(carry.length),[plural('morning_review_noun',carry.length),fixed.length?plural('morning_review_fixed',fixed.length):tr('morning_review_none')].join(', ')],
  [tr('wizard_night'),String(night.length),[plural('morning_review_noun',night.length),changed.length?plural('morning_review_fixed',changed.length):tr('morning_review_none')].join(', ')],
  [tr('wizard_production_short'),gaugeFormatter.format(pieces.filter(([p])=>!weighted(p)).reduce((sum,[,n])=>sum+n,0)),plural('morning_review_pieces',made.length)]]);
 const notes=[];
 for(const [id,d] of fixed){const p=product(id);notes.push([0,id,format('morning_note_gap',{counted:gaugeAmount(Number(d.carried_quantity),p),yesterday:gaugeAmount(Number(p.stock_quantity),p),reason:morningWasteLabel(d)})]);}
 for(const [id,d] of changed){const p=product(id);notes.push([1,id,format('morning_note_night',{done:gaugeAmount(Number(d.overnight_quantity)||0,p),planned:gaugeAmount(Number(preparedQuantity(p)),p)})]);}
 for(const [id,d] of openingEntries()){const p=product(id);if(mandatoryMissing(p,d))notes.push([2,id,format('morning_note_absence',{reason:[tr('wizard_absence_'+d.absence_reason),d.absence_reason==='other'&&(d.absence_comment||'').trim()].filter(Boolean).join(' : ')})]);}
 // Still short with this production: from the day's forecast, once the bake windows are read (the page is drawn again then).
 loadWindows();const windows=bakeWindows?.status==='available'?bakeWindows.windows||[]:[],current=windows.findIndex(w=>w.current);
 if(current>=0)for(const [id,d] of openingEntries()){
  const p=product(id),forecast=morningForecast(p,d,windows,current);
  if(!forecast||!(forecast.end<0)||Number(d.quantity)<=0&&!scale(d.production_quantity)&&!p.is_mandatory_assortment&&!scale(plannedQuantity(p)))continue;
  const time=windowEnd(windows[forecast.shortIndex??windows.length-1]);
  notes.push([2,id,format((scale(d.production_quantity)>0?'morning_note_short':'morning_note_short_none')+(time?'':'_closing'),{quantity:gaugeAmount(-forecast.end,p),time})]);
 }
 momentNotes(notes.map(([step,id,text])=>({id,text,step:tr(['step_carry','step_night','wizard_production_short'][step]),go:()=>{openingStep=step;render();morningShow(step,id);},key:step+':'+id,attr:'morningNote'})));
}
// The three tiles of a review screen: what it is, the number, what the number counts.
function momentTiles(list){
 const tiles=el('div',undefined,'pd-moment-tiles');
 for(const [label,count,note] of list){const tile=el('div',undefined,'pd-moment-tile');tile.append(el('span',label),el('strong',count),el('small',note));tiles.append(tile);}
 body.append(tiles);
}
// « À noter » : one row per point, with its step on the right; a tap goes back to the row on that step.
function momentNotes(notes){
 const box=el('section',undefined,'pd-moment-notes'),list=el('div',undefined,'pd-day-list');
 box.append(el('h3',tr('morning_review_notes')));
 if(!notes.length)list.append(el('p',tr('morning_note_none'),'pd-day-calm pd-muted'));
 for(const note of notes){
  const p=product(note.id);if(!p)continue;
  const row=el('div',undefined,'pd-moment-note'),words=el('div');words.append(el('strong',p.name),el('small',note.text));
  const back=btn(note.step,note.go,!writable());
  back.dataset[note.attr]=note.key;back.setAttribute('aria-label',format('morning_note_go',{step:note.step,name:p.name}));
  row.append(words,back);list.append(row);
 }
 box.append(list);body.append(box);
}
// Footer of the mockups: what is recorded (or what is left, in bold) over « Précédent » and « Suivant », of the same width.
// While something is left, « Suivant » looks paused and takes the worker to it.
function momentFooter(back,next){
 const actions=el('div',undefined,'pd-footer-actions pd-wizard-actions pd-morning-actions'),line=el('p',undefined,'pd-wizard-footer-hint pd-morning-hint');
 line.setAttribute('role','status');
 next.id='pd-wizard-next';next.classList.add('pd-primary');actions.append(back,next);footer.append(line,actions);
 return ([text,warn])=>{
  line.replaceChildren();if(text)line.append(text);
  if(warn){if(text)line.append(' ');line.append(el('b',warn));}
  line.classList.toggle('is-left',!text&&!!warn);
  next.setAttribute('aria-disabled',String(!!warn&&!text));
 };
}
function morningFooter(step){
 const back=btn(tr('morning_previous'),()=>{openingStep=step-1;render();wizardFocus();},step===0);back.id='pd-morning-back';
 const label=step===3||step===2&&sheet.preparation_revision===undefined?'open':['morning_to_night','morning_to_production','morning_to_review'][step];
 const next=btn(tr(label),()=>{if(step===3){if(morningOpenReady())submitOpen();else message(tr('wizard_absence_required'),true);return;}morningAdvance(step);});
 const show=momentFooter(back,next);
 morningRefresh=()=>{
  show(step===3?(morningOpenReady()?[tr('morning_ready_open'),'']:['',tr('wizard_absence_required')]):morningHint(step));
  updateWizardActions();
 };
 morningRefresh();
}
function wizardOpeningView(){
 if(openingStep===3){morningReviewView();return;}
 if(walkMode==='list'){morningListView(openingStep);return;}
 if(openingStep===0){carryReviewView();return;}
 if(openingStep===1){overnightReviewView();return;}
 if(sheet.production_plan_available===false){
  const warning=el('p',tr('plan_unavailable'),'pd-warning');
  warning.setAttribute('role','status');body.append(warning);
 }
 wizardHeading('wizard_production_title','wizard_production_hint');
 const entries=openingEntries();
 productionCursor=Math.min(productionCursor,Math.max(0,entries.length-1));
 const selected=entries[productionCursor];
 if(!selected)body.append(el('p',tr('empty'),'pd-muted'));
 else{
  const [id,d]=selected,p=product(id),card=el('section',undefined,'pd-count-card');
  const confirmed=(_,draft)=>valid(draft.quantity)&&(scale(draft.quantity)>0||!!draft.absence_reason);
  const walk=productWalk(entries,productionCursor,index=>{productionCursor=index;render();wizardFocus();},{quantityOf:draft=>draft.quantity,confirmed,selector:'productionJump'});
  productWalkHeading(card,p);
  const facts=el('div',undefined,'pd-opening-facts');
  facts.append(quantitySummary('wizard_available',countQuantityText(d.carried_quantity,p),'carry'),quantitySummary('wizard_night_quantity',countQuantityText(d.overnight_quantity,p),'overnight'));
  const input=countInput(d.production_quantity,p),label=el('label',tr('wizard_produced_quantity'));
  input.disabled=!writable()||!p.supported;input.readOnly=!p.supported;input.dataset.openingProduct=String(id);input.dataset.openingField='production_quantity';label.htmlFor=input.id;
  const total=el('strong'),preview=quantitySummary('opening_quantity',total,'opening'),absence=el('section',undefined,'pd-wizard-absence');
  absence.dataset.absenceProduct=String(id);preview.setAttribute('aria-live','polite');
  function updateAbsence(){
   absence.hidden=!mandatoryMissing(p,d);
   absence.replaceChildren();
   if(absence.hidden)return;
   const reasons=el('div',undefined,'pd-stock-reason-badges');
   reasons.setAttribute('role','group');reasons.setAttribute('aria-label',tr('wizard_absence_label'));
   absence.append(el('strong',tr('mandatory')),el('p',tr('wizard_absence_label')),reasons);
   for(const reason of sheet.absence_reasons||[]){
    const option=btn(tr('wizard_absence_'+reason),()=>{
     d.absence_reason=reason;
     if(reason!=='other')d.absence_comment=null;
     updateAbsence();walk.update();updateWizardActions();
     absence.querySelector('[data-absence-reason="'+reason+'"]')?.focus({preventScroll:true});
    },!writable());
    option.setAttribute('aria-pressed',String(d.absence_reason===reason));option.dataset.absenceReason=reason;reasons.append(option);
   }
   if(d.absence_reason==='other'){
    const comment=el('label',tr('wizard_absence_comment')),text=el('textarea');
    text.value=d.absence_comment||'';text.maxLength=500;text.required=true;text.disabled=!writable();
    text.oninput=()=>{d.absence_comment=text.value;updateWizardActions();};
    comment.append(text);absence.append(comment);
   }
  }
  function update(){
   total.textContent=valid(d.quantity,p)?countQuantityText(d.quantity,p):'—';
   updateAbsence();walk.update();updateWizardActions();
  }
  input.oninput=()=>{
   const value=scale(input.value);d.production_quantity=value===null?input.value:decimal(value);
   updateOpeningTotal(d);if(Number(d.quantity)>0){d.absence_reason=null;d.absence_comment=null;}update();
  };
  card.append(facts,label,countQuantityControl(input,p),preview,absence);
  walk.append(card);update();
 }
 addSelector(p=>opening.get(p.id_product)?.production_quantity??null,(p,{total})=>{
  increaseOpeningQuantity(p,'production_quantity',total);
  productionCursor=openingEntries().findIndex(([id])=>id===p.id_product);render();wizardFocus();
 });
}

function mandatoryMissing(p,d){
 return p.is_mandatory_assortment&&Number(p.is_active)&&Number(p.sale_enabled)&&scale(d.quantity)===0;
}

function increaseOpeningQuantity(p,field,total){
 const draft=opening.get(p.id_product)??{reason:null,comment:null,discard_confirmed:false,...newOpeningDraft(p),stock_checked:true};
 draft[field]=total;
 updateOpeningTotal(draft);
 if(Number(draft.quantity)>0){draft.absence_reason=null;draft.absence_comment=null;}
 opening.set(p.id_product,draft);
}
function updateWizardActions(){const next=$('pd-wizard-next');if(!next)return;let bad=false;if(page==='prepare')bad=[...preparation].some(([id,n])=>!valid(n,product(id)));else if(sheet.status==='NOT_OPEN')bad=openingStep===3?!morningOpenReady():walkMode==='list'?false:openingStep===2?!wizardOpeningValid():overnightEntries().slice(nightCursor,nightCursor+1).some(([id,d])=>!valid(d.overnight_quantity,product(id)));const baseDisabled=bad||!(page==='prepare'?prepWritable():writable());next.dataset.baseDisabled=baseDisabled?'1':'0';next.disabled=baseDisabled||sending||loading||navigating||!!pending||needsRefresh;const hint=footer.querySelector('.pd-wizard-footer-hint');const missing=$('pd-wizard-missing');if(missing){const count=[...opening].filter(([id,d])=>{const p=product(id);return !valid(d.quantity,p)||p.is_mandatory_assortment&&Number(p.is_active)&&Number(p.sale_enabled)&&Number(d.quantity)===0&&(!(sheet.absence_reasons||[]).includes(d.absence_reason)||(d.absence_reason==='other'&&!(d.absence_comment||'').trim()));}).length;missing.hidden=count===0;missing.textContent=tr('wizard_missing_guide').replace('{count}',String(count));}if(hint&&!(walkMode==='list'&&sheet.status==='NOT_OPEN'))hint.textContent=tr('wizard_opening_progress').replace('{step}',String(openingStep+1))+(openingStep===2&&!wizardOpeningValid()?' · '+tr('wizard_absence_required'):'');}
function wizardFooter(){if(page==='evening'){eveningFooter();return true;}if(page==='prepare'&&sheet.preparation_revision!==undefined){const actions=el('div',undefined,'pd-footer-actions');const save=btn(tr('preparation_save_only'),()=>write('prepare',[...preparation].map(([id,n])=>({id_product:id,quantity:n}))),!prepWritable());save.id='pd-wizard-next';save.classList.add('pd-primary');actions.append(preparationAction(),save);if(sheet.status==='OPEN'&&!sheet.late_closing)actions.append(btn(tr('close_walk_go'),()=>{page='closing';render();wizardFocus();},!writable()));footer.append(actions);updateWizardActions();return true;}if(closingWizard()&&!sheet.can_confirm_empty_close&&page==='closing')return true;if(sheet.status==='NOT_OPEN'&&page==='opening'&&(walkMode==='list'||openingStep===3)){morningFooter(openingStep);return true;}if(sheet.status==='NOT_OPEN'&&openingStep===0){carryReviewFooter();return true;}if(sheet.status==='NOT_OPEN'&&openingStep===1){overnightReviewFooter();return true;}if(sheet.status==='NOT_OPEN'){const actions=el('div',undefined,'pd-footer-actions pd-wizard-actions');if(openingStep>0)actions.append(btn(tr('back'),()=>{openingStep--;render();wizardFocus();}));if(addProductAction)actions.append(addProductAction);if(openingStep===2){const show=btn(tr('wizard_show_missing'),()=>{const at=openingEntries().findIndex(([id,d])=>!valid(d.quantity,product(id))||mandatoryMissing(product(id),d)&&(!d.absence_reason||d.absence_reason==='other'&&!(d.absence_comment||'').trim()));if(at>=0)productionCursor=at;render();const target=body.querySelector('[data-absence-product]:not([hidden])'),field=target?.querySelector('button,textarea')||body.querySelector('[data-opening-field="production_quantity"]');field?.focus({preventScroll:true});(target||field)?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});show.id='pd-wizard-missing';show.classList.add('pd-missing-guide');footer.append(show);}const next=btn(tr('open'),submitOpen);next.id='pd-wizard-next';next.classList.add('pd-primary');if(openingStep===2)actions.append(morningListButton(openingEntries()[productionCursor]?.[0]));actions.append(next);footer.append(actions);const status=el('p',tr('wizard_opening_progress').replace('{step}',String(openingStep+1)),'pd-wizard-footer-hint');if(openingStep===2&&!wizardOpeningValid())status.textContent+=' · '+tr('wizard_absence_required');status.setAttribute('role','status');footer.append(status);updateWizardActions();return true;}
if(page==='prepare'&&sheet.status==='OPEN'&&!sheet.late_closing){const actions=el('div',undefined,'pd-footer-actions pd-wizard-actions');actions.append(preparationAction(),btn(tr('back'),()=>{page='stock';render();}),btn(tr('wizard_skip'),()=>{closingReached=true;page='closing';render();wizardFocus();},!writable()));const next=btn(tr('wizard_prepare_save'),()=>write('prepare',[...preparation].map(([id,n])=>({id_product:id,quantity:n}))));next.id='pd-wizard-next';next.classList.add('pd-primary');actions.append(next);footer.append(actions);updateWizardActions();return true;}
if(dayLive()){dayFooter();return true;}return false;}
function preparationView(){
 if(!(sheet.can_prepare??(sheet.status==='OPEN'&&!sheet.late_closing))){body.append(el('p',tr('closed_readonly')));return;}
 wizardHeading('wizard_prepare_title','wizard_prepare_hint');
 const target=sheet.preparation?.target_date;
 body.append(el('p',tr('wizard_target_date')+(target?' '+businessDateLabel(target):''),'pd-wizard-target'));
 pageHelp('wizard_prepare_catalog_hint');pageHelp('wizard_prepare_result_hint');
 pageHelp(sheet.status==='OPEN'?'preparation_log_open':'preparation_log_closed');
 const entries=[...preparation].map(([id,quantity])=>[id,{quantity}]).sort(([a],[b])=>productOrder(product(a),product(b)));
 if(!entries.length){body.append(el('p',tr('wizard_prepare_empty'),'pd-muted'));return;}
 prepareCursor=Math.min(prepareCursor,entries.length-1);
 const [id,draft]=entries[prepareCursor],p=product(id),card=el('section',undefined,'pd-count-card');
 const walk=productWalk(entries,prepareCursor,index=>{prepareCursor=index;render();wizardFocus();},{
  quantityOf:d=>d.quantity,confirmed:(_,d)=>valid(d.quantity)&&scale(d.quantity)>0,selector:'prepareJump',canEdit:true
 });
 productWalkHeading(card,p);
 const input=countInput(draft.quantity,p),label=el('label',tr('wizard_prepare_quantity'));
 input.disabled=!prepWritable();input.dataset.preparationProduct=String(id);label.htmlFor=input.id;
 input.oninput=()=>{
  const value=scale(input.value);draft.quantity=value===null?input.value:decimal(value);
  preparation.set(id,draft.quantity);walk.update();updateWizardActions();
 };
 const log=el('div',undefined,'pd-preparation-log');
 for(const entry of (sheet.preparation_log||[]).filter(row=>Number(row.id_product)===id)){
  const timestamp=new Date(entry.created_at_utc.replace(' ','T')+'Z');
  const time=el('time',timestamp.toLocaleTimeString(undefined,{timeZone:sheet.timezone,hour:'2-digit',minute:'2-digit'}));
  time.dateTime=timestamp.toISOString();
  const row=el('p');row.append(time,el('span',' · '+(entry.employee_name||('#'+entry.id_employee))+' · '),el('strong',countQuantityText(String(entry.quantity),p)));
  log.append(row);
 }
 if(!log.children.length)log.append(el('p',tr('preparation_log_empty'),'pd-muted'));
 card.append(label,countQuantityControl(input,p),log); // « Ajouter une préparation pour demain » stays in the dock only.
 walk.append(card);
}
function openingView(){if(wizard()&&sheet.status==='NOT_OPEN'){wizardOpeningView();return;}if(wizard()&&sheet.opening?.lines?.some(l=>l.opening_details)){const rows=table([tr('product'),tr('wizard_available'),tr('wizard_night_quantity'),tr('wizard_produced_quantity'),tr('opening_quantity')]);for(const p of sheet.opening.lines){const row=el('tr'),cell=nameCell(p),d=p.opening_details;if(d?.absence_reason)cell.append(el('p',tr('wizard_absence_'+d.absence_reason)+(d.absence_comment?' · '+d.absence_comment:''),'pd-wizard-absence-receipt'));row.append(cell);for(const value of [d?.carried_quantity??p.previous_quantity,d?.overnight_quantity??0,d?.production_quantity??p.produced_quantity,p.opening_quantity])row.append(stockCell(Number(value),p));rows.append(row);}return;}if(sheet.status!=='NOT_OPEN'){body.append(el('p',tr('already_open')));const rows=table([tr('product'),tr('carry'),tr('produced'),tr('opening_quantity')]);for(const p of sheet.opening?.lines||[]){const row=el('tr');row.append(nameCell(p));[Number(p.previous_quantity),Number(p.produced_quantity),Number(p.opening_quantity)].forEach(v=>row.append(stockCell(v,p)));rows.append(row);}return;}
pageHelp('opening_hint');openingFilterControls(openingFilters,'opening',openingEntries().map(([id])=>product(id)));const rows=table([tr('product'),tr('carry'),tr('opening_quantity')]);for(const [id,draft]of openingEntries()){const p=product(id);if(!matchesOpeningFilters(p))continue;openingGroup(rows,p);const row=el('tr'),input=quantity(draft.quantity,!p.supported,p);input.disabled=!writable()||!p.supported;input.setAttribute('aria-label',tr('opening_quantity')+' — '+p.name);input.dataset.openingProduct=id;input.oninput=()=>{draft.quantity=input.value;draft.discard_confirmed=false;draft.reason=null;delete draft.waste_allocations;};const count=el('td');count.append(stepper(input,p));row.append(nameCell(p,true),stockCell(stock(p),p),count);rows.append(row);}if(!rows.children.length){const row=el('tr'),cell=el('td',tr('filter_empty'),'pd-filter-empty');cell.colSpan=3;cell.setAttribute('role','status');row.append(cell);rows.append(row);}addSelector(p=>opening.get(p.id_product)?.quantity??null,(p,{total})=>{const draft=opening.get(p.id_product)??{comment:null};Object.assign(draft,{quantity:total,reason:null,discard_confirmed:false});delete draft.waste_allocations;opening.set(p.id_product,draft);openingFilters={life:'',group:'',category:'',search:''};render();});}
function differenceValue(p,d){return difference(p.stock_quantity,wizard()?d.carried_quantity:d.quantity);}
function shortageWizard(container,decisions){
dialog.classList.add('pd-shortage-wizard','pd-action-drawer');let index=decisions.findIndex(b=>b.dataset.resolved!=='1');if(index<0)index=decisions.length;for(const box of decisions){const frame=el('fieldset',undefined,'pd-shortage-page');box.replaceWith(frame);frame.append(box);}const submit=modalSave,heading=el('section',undefined,'pd-shortage-progress'),status=el('strong'),bar=el('progress'),summary=el('p',tr('shortage_summary'),'pd-shortage-summary');status.setAttribute('role','status');status.setAttribute('aria-live','polite');bar.max=decisions.length;heading.append(status,bar);container.prepend(heading);container.append(summary);const back=$('pd-dialog-back');back.textContent=tr('close_walk_previous');
function active(){return decisions.filter(b=>b.isConnected);}
function update(){const boxes=active();index=Math.min(index,boxes.length);const done=decisions.filter(b=>b.dataset.resolved==='1').length;status.textContent=tr('close_walk_progress').replace('{done}',String(done)).replace('{total}',String(decisions.length))+' · '+tr('closing_remaining').replace('{remaining}',String(decisions.length-done));bar.value=done;container.querySelectorAll('.pd-shortage-page:empty').forEach(n=>n.remove());for(const [i,b]of boxes.entries()){b.hidden=i!==index;const frame=b.closest('.pd-shortage-page');frame.hidden=i!==index;frame.disabled=i!==index;}summary.hidden=index<boxes.length;container.querySelector('.pd-no-shortages')?.remove();back.hidden=index===0;back.disabled=sending||loading||photoTasks>0;const save=$('pd-dialog-save'),ready=index<boxes.length?boxes[index].dataset.resolved==='1':done===decisions.length;save.dataset.baseDisabled=ready?'0':'1';save.disabled=!ready||sending||loading||!!pending||needsRefresh;save.textContent=tr(index<boxes.length?'shortage_next':'confirm');}
back.onclick=()=>{if(sending||loading||photoTasks)return;index=Math.max(0,index-1);update();$('pd-dialog-body').scrollTop=0;};modalSave=async()=>{const boxes=active();if(index<boxes.length){if(boxes[index].dataset.resolved!=='1')throw Error(tr('confirm_each'));index++;update();$('pd-dialog-body').scrollTop=0;return;}await submit();};return update;
}
// Step 1 checks only what it shows: the carried quantity of each reviewed product. Planned production is checked at step 3, where it can be corrected.
function beginOpen(){const invalid=wizard()&&openingStep===0?carryEntries().some(([id,d])=>!valid(d.carried_quantity,product(id))):[...opening].some(([id,d])=>!valid(d.quantity,product(id)));if(invalid){message(tr('invalid'),true);return;}const shortages=[...opening].filter(([id,d])=>Number(wizard()?d.carried_quantity:d.quantity)<stock(product(id)));if(!shortages.length){if(wizard()&&openingStep===0)finishCarryReview();else submitOpen();return;}
const decisions=[];let flowUpdate=null;function updateSave(){if(flowUpdate){flowUpdate();return;}const save=$('pd-dialog-save');save.dataset.baseDisabled=decisions.some(b=>b.isConnected&&b.dataset.resolved!=='1')?'1':'0';save.disabled=save.dataset.baseDisabled==='1'||sending||loading||!!pending||needsRefresh;}modal(tr('differences'),container=>{container.append(el('p',tr('differences_hint')));for(const [id,draft]of shortages){const p=product(id),box=el('section',undefined,'pd-decision'),previouslyConfirmed=draft.discard_confirmed===true,difference=differenceValue(p,draft),missingLabel=el('label',tr('missing')),amount=quantity(difference,true,p);box.append(el('strong',p.name),productPhoto(p));missingLabel.append(amount);box.append(missingLabel);
const fields=el('div',undefined,'pd-reason pd-allocation'),total=el('p',undefined,'pd-allocation-total'),rows=[];
fields.append(el('p',tr('allocation_hint')));

function parts(){return rows.filter(r=>r.selected).map(r=>({reason:r.reason,quantity:r.qty.value,comment:null,...portionEvidence(r.qty)}));}
function update(invalidate=true){const entries=parts(),sum=entries.reduce((n,r)=>n+(scale(r.quantity)||0),0),complete=entries.length>0&&sum===scale(difference)&&entries.every(r=>valid(r.quantity,p)&&scale(r.quantity)>0)&&photosReady(draft);total.textContent=tr('allocation_total')+': '+decimal(sum)+' / '+difference+' '+unit(p);confirm.disabled=!complete;for(const row of rows)row.node.hidden=!row.selected&&sum>=scale(difference);if(invalidate){delete box.dataset.resolved;draft.discard_confirmed=false;delete draft.waste_allocations;}updateConfirmation();updateSave();return complete;}
for(const reason of sheet.waste_reasons){const row=el('div',undefined,'pd-allocation-row'),badge=btn(reason.label,()=>{entry.selected=!entry.selected;badge.setAttribute('aria-pressed',String(entry.selected));label.hidden=!entry.selected;qty.disabled=!entry.selected;qty._quantityControl.disabled=qty.disabled;if(entry.selected&&(scale(qty.value)||0)===0){const used=parts().filter(r=>r.reason!==reason.key).reduce((n,r)=>n+(scale(r.quantity)||0),0);qty.value=decimal(Math.max(0,scale(difference)-used));}update();});badge.dataset.wasteReason=reason.key;badge.setAttribute('aria-pressed','false');
const label=el('div',undefined,'pd-allocation-quantity'),caption=el('label',tr('quantity')+' ('+unit(p)+')','pd-sr-only'),qty=quantity(0,false,p);qty.setAttribute('aria-label',reason.label+' — '+tr('quantity')+' ('+unit(p)+')');qty.min=fractional(p)?'0.0001':'1';qty.max=difference;qty.dataset.allocationQuantity=reason.key;qty.disabled=true;caption.htmlFor=qty.id;label.append(caption,modalQuantity(qty,p));label.hidden=true;qty.disabled=true;const entry={reason:reason.key,selected:false,qty,node:row};const saved=draft.waste_allocations?.find(r=>r.reason===reason.key);if(saved){entry.selected=true;qty.value=saved.quantity;label.hidden=false;qty.disabled=false;qty._quantityControl.disabled=false;badge.setAttribute('aria-pressed','true');}qty.oninput=()=>update();row.append(badge,label);fields.append(row);rows.push(entry);}
const confirm=btn(tr('confirm_waste'),()=>{if(!update(false)){error.textContent=tr('allocation_error');return;}draft.reason=null;draft.comment=null;draft.waste_allocations=parts().map(r=>({...r,quantity:decimal(scale(r.quantity))}));draft.discard_confirmed=true;box.dataset.resolved='1';error.textContent='';updateConfirmation();updateSave();});const error=el('p',undefined,'pd-warning');error.setAttribute('role','alert');confirm.classList.add('pd-disposal-confirm');function updateConfirmation(){const done=box.dataset.resolved==='1';confirm.classList.toggle('pd-success',done);confirm.setAttribute('aria-pressed',String(done));confirm.textContent=tr(done?'waste_confirmed':'confirm_waste');}fields.append(total,error);wastePhotos(fields,p,draft,()=>update());if(previouslyConfirmed&&update(false)){box.dataset.resolved='1';updateConfirmation();}else update(false);
const confirmation=el('div',undefined,'pd-shortage-confirmation');confirmation.append(confirm);box.append(fields,confirmation,btn(tr('restore'),()=>{if(photoTasks||sending||loading||navigating)return;draft.quantity=String(stock(p));if(wizard()){draft.carried_quantity=String(stock(p));updateOpeningTotal(draft);}draft.reason=null;draft.comment=null;delete draft.waste_allocations;draft.photo_ids=[];draft.discard_confirmed=false;box.dataset.resolved='1';box.remove();updateSave();const openingInput=root.querySelector('[data-opening-product="'+id+'"]');if(openingInput)openingInput.value=wizard()?draft.carried_quantity:draft.quantity;const carryTotal=root.querySelector('[data-carry-total="'+id+'"]');if(carryTotal)carryTotal.replaceChildren(...stockCell(stock(p),p).childNodes);if(!container.querySelector('.pd-decision'))container.append(el('p',tr('no_shortages'),'pd-no-shortages'));}));box.lastElementChild.classList.add('pd-restore');container.append(box);decisions.push(box);}flowUpdate=shortageWizard(container,decisions);updateSave();},async()=>{if(decisions.some(b=>b.isConnected&&b.dataset.resolved!=='1'))throw Error(tr('confirm_each'));if(wizard()&&openingStep===0){dialog.close();finishCarryReview();}else await submitOpen();});}
async function submitOpen(){if(wizard()&&!wizardOpeningValid()){message(tr('wizard_absence_required'),true);return;}const lines=[...opening].map(([id,d])=>wizard()?wizardOpeningLine(id,d):({...pre(product(id)),...d,quantity:String(d.quantity)}));await write('open',lines);}
function preparationBatch(preselectedId){
 const catalog=prepCatalog().filter(p=>isPdm(p)&&p.supported&&Number(p.is_active)&&Number(p.sale_enabled)).sort(pickerNameOrder);
 // Older sheets can fall back to today's stock products, whose period is for today.
 const eligible=sheet.preparation_products?catalog.filter(p=>p.has_active_availability_period!==false):catalog;
 const eligibleIds=new Set(eligible.map(p=>p.id_product));
 const drafts=new Map(),cards=new Map();
 let shelfLife='SSL',category=null;
 modal(tr('batch_title'),container=>{
  dialog.classList.add('pd-batch-dialog','pd-action-drawer');
  const picker=el('section',undefined,'pd-batch-picker');
  const list=el('div',undefined,'pd-batch-list');
  const empty=el('p',tr('batch_empty'),'pd-muted');
  list.append(empty);
  container.append(el('p',tr('batch_hint'),'pd-recovery-notice'),picker,el('h3',tr('batch_running')),list);

  function update(){
   const save=$('pd-dialog-save');
   const bad=[...drafts].some(([id,n])=>!valid(n,product(id))||!valid(decimal(scale(preparation.get(id)||'0')+(scale(n)||0)),product(id)));
   const any=[...drafts.values()].some(n=>scale(n)>0);
   save.dataset.baseDisabled=bad||!any?'1':'0';
   save.disabled=bad||!any||!prepWritable()||sending||loading||!!pending||needsRefresh;
  }

  function addCard(p){
   if(cards.has(p.id_product))return cards.get(p.id_product);
   empty.hidden=true;
   const card=el('section',undefined,'pd-batch-product'),name=el('strong',p.name);
   card.dataset.batchProduct=String(p.id_product);
   name.tabIndex=-1;
   card.append(name,productPhoto(p),el('p',tr('batch_current')+': '+Number(preparation.get(p.id_product)||0)+' '+unit(p),'pd-muted'));
   if(eligibleIds.has(p.id_product)){
    const input=quantity(0,false,p),preview=el('p');
    input.dataset.batchQuantity=String(p.id_product);
    input.setAttribute('aria-label',tr('batch_add_quantity')+' — '+p.name);
    const caption=el('label',tr('batch_add_quantity')+' ('+unit(p)+')');
    caption.htmlFor=input.id;
    function change(){
     drafts.set(p.id_product,input.value);
     preview.textContent=valid(input.value,p)?tr('batch_total')+': '+decimal(scale(preparation.get(p.id_product)||'0')+scale(input.value))+' '+unit(p):tr('invalid');
     update();
    }
    input.oninput=change;
    card.append(caption,modalQuantity(input,p),preview);
    change();
   }
   list.append(card);
   cards.set(p.id_product,card);
   return card;
  }

  function renderPicker(focus){
   const categories=pickerCategories(eligible,shelfLife);
   const heading=el('h3',tr(category===null?'add_wizard_category':'add_wizard_product'));
   heading.tabIndex=-1;
   picker.replaceChildren();
   if(category===null){
    picker.append(pickerShelfLifeButtons(shelfLife,code=>{
     shelfLife=code;
     renderPicker('filter');
    }));
   }else{
    picker.append(btn(tr('back'),()=>{
     const previous=category;
     category=null;
     renderPicker();
     [...picker.querySelectorAll('[data-add-category]')].find(tile=>tile.dataset.addCategory===previous)?.focus();
    }));
   }
   picker.append(heading);
   if(category!==null)picker.append(el('p',categories.get(category).name,'pd-muted'));
   picker.append(pickerTiles(categories,category,id=>{
    category=id;
    renderPicker('heading');
   },p=>{
    const card=addCard(p);
    const addAnother=btn(tr('add_product_button'),()=>{
     category=null;
     renderPicker('heading');
    });
    picker.replaceChildren(addAnother);
    card.querySelector('strong').focus({preventScroll:true});
    card.scrollIntoView({block:'center'});
   }));
   if(focus==='filter')picker.querySelector('[data-add-shelf-life][aria-pressed="true"]').focus();
   if(focus==='heading')heading.focus();
  }

  for(const p of catalog)if(scale(preparation.get(p.id_product)||'0')>0)addCard(p);
  const preselected=eligible.find(p=>p.id_product===preselectedId);
  if(preselected)addCard(preselected);
  if(eligible.length)renderPicker();
  else picker.append(el('p',tr('batch_no_products'),'pd-muted'));
  update();
  $('pd-dialog-save').textContent=tr('batch_save');
 },async()=>{
  if($('pd-dialog-save').disabled||!prepWritable())return;
  const lines=[...drafts].filter(([,n])=>scale(n)>0).map(([id,n])=>({id_product:id,quantity:n}));
  await write('prepare_add',lines);
 });
}
// Loads the day's forecast windows once; the morning starts it early, without showing anything.
function loadWindows(){if(bakeWindows===null){bakeWindows={status:'loading',windows:[]};const generation=bakeGeneration;fetch(root.dataset.root+'/production-day/windows?date='+encodeURIComponent(sheet.date),{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async r=>{const j=await r.json();if(!r.ok||!j.success)throw Error();return j.data;}).catch(()=>({status:'unavailable',windows:[]})).then(data=>{if(generation!==bakeGeneration)return;bakeWindows=data&&typeof data.status==='string'&&Array.isArray(data.windows)?data:{status:'unavailable',windows:[]};liveRender();});}return bakeWindows;}
function stockWindows(){loadWindows();if(bakeWindows.status==='available'||bakeWindows.status==='not_configured')pageHelp(bakeWindows.status==='available'?'windows_hint':'windows_not_configured');else{const hint=el('p',tr(bakeWindows.status==='loading'?'windows_loading':'windows_unavailable'),'pd-muted');hint.id='pd-windows-status';hint.setAttribute('role','status');body.append(hint);}return bakeWindows.windows||[];}
function countQuantityText(value,p){
 return remainingFormatter.format(scale(value)/10000)+' '+unit(p,value);
}

const countInputFormatter=new Intl.NumberFormat(document.documentElement.lang||undefined,{useGrouping:false,maximumFractionDigits:4});
// Shows a quantity the way the opening cards do (« 1,8 », not « 1.8 »), also after a button changes it.
function localCountInput(input){
 input.type='text';input.autocomplete='off';
 const format=()=>{const scaled=scale(input.value);if(scaled!==null)input.value=countInputFormatter.format(scaled/10000);};
 format();input.addEventListener('input',event=>{if(!event.isTrusted)format();});
 return input;
}
function countInput(value,p){
 const input=quantity(value,false,p);
 input.type='text';
 input.autocomplete='off';
 const scaled=scale(value);
 input.value=scaled===null?String(value):countInputFormatter.format(scaled/10000);
 return input;
}

function countQuantityControl(input,p){
 const field=el('div',undefined,'pd-count-quantity'),stepper=el('div',undefined,'pd-count-steps');
 const portions=weighted(p)?[]:(p.portions||[]).map(part=>({
  amount:Math.round(part.numerator*10000/part.denominator),label:part.numerator+'/'+part.denominator
 })).filter(part=>part.amount>0&&part.amount<10000).sort((a,b)=>a.amount-b.amount);
 const fraction=portions[0];
 const steps=weighted(p)?[10000,5000,1000]:fraction?[100000,10000,fraction.amount]:[100000,50000,10000];
 field.append(input,el('span',unit(p)));
 for(const delta of [...steps.map(n=>-n),...[...steps].reverse()]){
  const amount=Math.abs(delta);
  const label=amount===fraction?.amount?fraction.label:remainingFormatter.format(amount/10000);
  const button=btn((delta<0?'−':'+')+label,()=>{
   const value=Math.min(scale(input.max),Math.max(0,(scale(input.value)??0)+delta));
   input.value=countInputFormatter.format(value/10000);
   input.dispatchEvent(new Event('input',{bubbles:true}));
  },input.disabled||input.readOnly);
  button.dataset.quantityDelta=String(delta/10000);
  button.setAttribute('aria-label',tr(delta<0?'decrease':'increase')+' '+label+' '+unit(p));
  if(amount===fraction?.amount)button.classList.add('pd-fraction-delta');
  stepper.append(button);
 }
 const control=el('div',undefined,'pd-count-control');
 control.append(field,stepper);
 return control;
}

function countValidation(){
 const error=el('p',tr('count_invalid'),'pd-warning');
 error.id='pd-count-validation';
 error.hidden=true;
 return error;
}

function countLine(p,value){
 return {id_product:p.id_product,quantity:decimal(scale(value)),expected_stock:String(p.in_stock),
  expected_initialized_at:p.inventory_initialized_at,expected_movement_id:String(p.last_movement_id)};
}

function optionalStockCount(){
 const products=sheet.stock_products||[];
 if(!writable()||sheet.status!=='OPEN'||sheet.late_closing||!products.length)return;
 let selected=null,input=null;
 modal(tr('optional_count_title'),container=>{
  dialog.classList.add('pd-count-drawer');
  $('pd-dialog-description').textContent=tr('optional_count_hint');
  $('pd-dialog-description').hidden=false;
  dialog.setAttribute('aria-describedby','pd-dialog-description');
  const label=el('label',tr('search_products')),search=el('input');
  search.type='search';
  search.autofocus=true;
  label.append(search);
  const group=el('fieldset',undefined,'pd-count-options');
  group.append(el('legend',tr('product')));
  const options=el('div',undefined,'pd-count-options-list'),empty=el('p',tr('no_results'),'pd-muted');
  empty.setAttribute('role','status');
  group.append(options,empty);
  const card=el('section',undefined,'pd-count-editor'),validation=countValidation();
  const before=el('strong','—'),after=el('strong','—');
  const preview=el('div',undefined,'pd-count-preview');
  preview.append(quantitySummary('count_system',before,'current'),quantitySummary('optional_count_after',after,'after'));
  const save=$('pd-dialog-save');
  save.textContent=tr('optional_count_save');
  save.before(preview);
  const update=()=>{
   const good=!!input&&valid(input.value,selected);
   after.textContent=good?countQuantityText(input.value,selected):'—';
   if(input){
    validation.hidden=good;
    input.setAttribute('aria-invalid',String(!good));
   }
   save.dataset.baseDisabled=good?'0':'1';
   save.disabled=!good||sending||loading||!!pending;
  };
  const select=p=>{
   selected=p;
   input=countInput(p.in_stock,p);
   input.dataset.optionalStockProduct=String(p.id_product);
   input.addEventListener('input',update);
   input.setAttribute('aria-describedby',validation.id);
   const countLabel=el('label',tr('optional_count_actual'));
   input.setAttribute('aria-label',tr('optional_count_actual')+' '+p.name);
   countLabel.htmlFor=input.id;
   card.replaceChildren(countLabel,countQuantityControl(input,p),validation);
   before.textContent=countQuantityText(p.in_stock,p);
   update();
  };
  const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();
  const rows=products.map(p=>{
   const option=el('label',undefined,'pd-count-option'),radio=el('input');
   radio.type='radio';
   radio.name='optional-stock-product';
   radio.value=String(p.id_product);
   radio.addEventListener('change',()=>select(p));
   const text=el('span');
   text.append(el('strong',p.name),el('small',tr('count_system')+' · '+countQuantityText(p.in_stock,p)));
   option.append(text,radio);
   options.append(option);
   return {option,filter:normalize([p.name,p.category_name,p.id_product].join(' '))};
  });
  search.addEventListener('input',()=>{
   const term=normalize(search.value.trim());
   for(const {option,filter} of rows)option.hidden=!filter.includes(term);
   empty.hidden=rows.some(({option})=>!option.hidden);
  });
  search.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
  empty.hidden=true;
  container.append(label,group,card);
  update();
 },async()=>{
  if(!input||!valid(input.value,selected)||!writable())throw Error(tr('invalid'));
  await write('stock_count',[countLine(selected,input.value)]);
 });
}

const remainingFormatter = new Intl.NumberFormat(document.documentElement.lang || undefined, {
 maximumFractionDigits: 4,
 useGrouping: false,
});
// Stock actuel (option D) : prix et ventes du jour lus par la route Kitchen /production-day/stock-values,
// qui ne relaie que des routes du swagger TFBuddy (catalogue du magasin et statistiques tirées des transactions).
function stockValueData(){
 if(stockValues===null){
  stockValues={status:'loading'};const generation=bakeGeneration;
  fetch(root.dataset.root+'/production-day/stock-values?date='+encodeURIComponent(sheet.date),{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async r=>{
   const j=await r.json(),d=j?.data;
   if(!r.ok||j.success!==true||!d||typeof d.prices!=='object'||d.prices===null)throw Error();
   return {status:'available',prices:d.prices,sold:d.sold&&typeof d.sold==='object'?d.sold:null,currency:typeof d.currency==='string'&&/^[A-Z]{3}$/.test(d.currency)?d.currency:'EUR'};
  }).catch(()=>({status:'unavailable'})).then(data=>{if(generation!==bakeGeneration)return;stockValues=data;liveRender();});
 }
 return stockValues;
}
// Data that arrives later redraws the list without moving the person: same scroll, same focused search field or window tile.
// Late data (forecast, prices, batch sizes) redraws the page that shows it: the stock, or the morning list of today's production.
function liveRender(){if(!dialog.open&&!sending&&!loading&&(page==='stock'||page==='evening'&&eveningStep>0&&!eveningClosing||page==='opening'&&sheet.status==='NOT_OPEN'&&(openingStep===2&&walkMode==='list'||openingStep===3)))stockRender();}
function stockRender(){
 const active=document.activeElement,data=active?.dataset||{},y=window.scrollY;
 const caret=active instanceof HTMLInputElement&&active.type!=='number'||active instanceof HTMLTextAreaElement?active.selectionStart:null;
 const key=['filterSearch','windowTile','quickFilter','dayShow','dayBake','morningShow','morningReason','morningAbsence','morningComment','morningNote','morningAdd','morningStep','eveningCount','eveningThrown','eveningTray','eveningReason','eveningShow','eveningNote','eveningStep','eveningTrayStep'].find(name=>data[name]!==undefined);
 const selector=data.openingProduct&&data.openingField?'[data-opening-product="'+CSS.escape(data.openingProduct)+'"][data-opening-field="'+CSS.escape(data.openingField)+'"]'
  :key?'[data-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+CSS.escape(data[key])+'"]':null;
 render();window.scrollTo(0,y);
 const next=selector?body.querySelector(selector):null;
 if(next){next.focus({preventScroll:true});if(caret!==null&&typeof next.setSelectionRange==='function')next.setSelectionRange(caret,caret);}
}
const gaugeFormatter=new Intl.NumberFormat(document.documentElement.lang||undefined,{maximumFractionDigits:2,useGrouping:false});
let moneyFormatter=null;
function money(value,currency){
 if(moneyFormatter?.currency!==currency){
  let formatter;try{formatter=new Intl.NumberFormat(document.documentElement.lang||undefined,{style:'currency',currency});}catch(_){formatter=new Intl.NumberFormat(document.documentElement.lang||undefined,{minimumFractionDigits:2,maximumFractionDigits:2});}
  moneyFormatter={currency,formatter};
 }
 return moneyFormatter.formatter.format(value);
}
const finite=value=>value!==null&&value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value));
// Whole pieces are forecast in whole pieces (rounded up); weighted products and products sold by portions keep decimals.
function wholePieces(p){
 // The stock editor also includes generic halves/quarters/eighths (id=null).
 const configured=Array.isArray(p.portions)?p.portions:p.stock_portions;
 return !weighted(p)&&!(configured||[]).some(portion=>Number(portion?.id)>0);
}
const gaugeAmount=(value,p)=>gaugeFormatter.format(value)+(weighted(p)?' kg':'');
const amountText=(value,p)=>gaugeFormatter.format(value)+' '+(weighted(p)?'kg':tr(value===1?'piece':'pieces'));
// End of a window, read from its label (« 10:00–14:00 », « ≤ 10:00 »).
// « 14:00 + » runs until closing (its end is 24:00): no time, the texts say « closing ».
const windowEnd=w=>{const label=String(w?.label||''),times=label.match(/\d{1,2}[:h.]\d{2}/g);if(/\+\s*$/.test(label)||/^2[4-9]:/.test(String(w?.end||'')))return '';return times?times[times.length-1]:label;};
// Sales expected from now to the end of the chosen window: the rest of the current window (as the API projects it),
// then the average of each later window up to the chosen one. Null when one of these averages is unknown.
function stockForecast(p,windows,currentIndex,horizonIndex,now=stock(p),useProjected=true,offset=0){
 const id=p.id_product,current=windows[currentIndex];
 const projected=useProjected&&finite(current.projected_stock?.[id])?Number(current.projected_stock[id])+offset:finite(current.remaining_average?.[id])?now-Number(current.remaining_average[id]):null;
 if(projected===null)return null;
 let left=projected,shortIndex=left<-1e-9?currentIndex:null;
 for(let i=currentIndex+1;i<=horizonIndex;i++){
  const average=windows[i].average?.[id];
  if(!finite(average))return null;
  left-=Math.max(0,Number(average));
  if(shortIndex===null&&left<-1e-9)shortIndex=i;
 }
 const round=value=>Math.max(0,wholePieces(p)?Math.ceil(value-1e-9):value);
 const sales=round(now-left);
 return {sales,end:now-sales,shortIndex,currentSales:Math.min(sales,round(now-projected))};
}
function gaugeStatus(p,forecast,windows,horizonIndex,price,currency,now=stock(p)){
 const icon=(name,kind,text)=>{const line=el('p',undefined,'pd-gauge-status pd-gauge-status-'+kind);line.append(closeIcon(name),el('span',text));return line;};
 if(now<=0)return icon('quality','out',tr('gauge_out'));
 if(!forecast)return null;
 const last=horizonIndex===windows.length-1,time=windowEnd(windows[horizonIndex]);
 if(forecast.end<0)return icon('quality','short',format('gauge_short',{time:windowEnd(windows[forecast.shortIndex??horizonIndex])}));
 if(last&&p.shelf_life_category==='SSL'&&forecast.end>Math.max(wholePieces(p)?1:0,forecast.sales*.1)){
  let text=format('gauge_waste_status',{time,quantity:amountText(forecast.end,p)});
  if(price!==null)text+=' · '+money(forecast.end*price,currency);
  return icon('stock','waste',text);
 }
 return icon('check','ok',format('gauge_ok',{time}));
}
// Gauge colour: how far the stock is from the sales expected. Within 2 % green, within 5 % orange, then a red darker at each step up to
// black. A shortage always counts; a surplus counts only where it ends in the bin: short shelf life, forecast until closing.
const gaugeLimits=[.02,.05,.15,.3,.5];
function gaugeLevel(p,forecast,now,last){
 if(!forecast)return null;
 const gap=now-forecast.sales,counted=gap<0||last&&p.shelf_life_category==='SSL'?Math.abs(gap):0;
 if(counted<=0)return 0;
 const ratio=forecast.sales>0?counted/forecast.sales:Infinity,level=gaugeLimits.findIndex(limit=>ratio<=limit+1e-9);
 return level<0?gaugeLimits.length:level;
}
// Gauge: a thin solid bar. Sold today (light), then the stock in the colour of its gap; a vertical bar marks the sales expected until the
// chosen window ends. A stock that stops before the bar is short by the empty part; past the bar is what is left.
function stockGauge(p,forecast,sold,status,tick,current=stock(p),last=false){
 const box=el('div',undefined,'pd-gauge'),track=el('div',undefined,'pd-gauge-track'),caption=el('p',undefined,'pd-gauge-caption'),now=Math.max(0,current),done=sold!==null&&sold>0?sold:0;
 track.setAttribute('aria-hidden','true');
 const demand=forecast?done+Math.max(0,forecast.sales):0,total=Math.max(done+now,demand),level=gaugeLevel(p,forecast,now,last);
 if(level!==null)box.dataset.gaugeLevel=String(level);
 const at=value=>(value/total*100).toFixed(2)+'%';
 if(total){
  if(done>0){const part=el('span',undefined,'pd-gauge-sold');part.style.left='0';part.style.width=at(done);track.append(part);}
  if(now>0){const part=el('span',undefined,forecast?'pd-gauge-level':'pd-gauge-stock');part.style.left=done>0?'calc('+at(done)+' + 2px)':'0';part.style.width=done>0?'calc('+at(now)+' - 2px)':at(now);track.append(part);}
  if(forecast){const mark=el('i',undefined,'pd-gauge-marker');mark.style.left=at(demand);track.append(mark);}
  if(forecast&&tick){const mark=el('i',undefined,'pd-gauge-tick');mark.style.left=at(done+forecast.currentSales);track.append(mark);}
 }else track.classList.add('pd-gauge-empty');
 if(sold!==null)caption.append(el('span',format('gauge_sold_n',{n:gaugeAmount(sold,p)})));
 if(forecast)caption.append(el('span',format('gauge_forecast_n',{n:gaugeAmount(forecast.sales,p)})),el('span',format(forecast.end<0?'gauge_missing_n':'gauge_rest_n',{n:gaugeAmount(Math.abs(forecast.end),p)})));
 else caption.append(el('span',format('gauge_stock_n',{n:gaugeAmount(now,p)})));
 box.append(track,caption);
 if(status)box.append(status);
 else if(!forecast)box.append(el('p',tr('gauge_no_forecast'),'pd-gauge-note'));
 return box;
}
// Legend of the gauge: sold today, the bar of the sales expected, and the colours of the gap.
const gaugePercent=new Intl.NumberFormat(document.documentElement.lang||undefined,{style:'percent',maximumFractionDigits:0});
function gaugeLegend({sold=true,forecast=true,stockOnly=false,tickTime=null}={}){
 const legend=el('div',undefined,'pd-gauge-legend'),item=(swatchClass,text)=>{const span=el('span'),swatch=el('i',undefined,swatchClass);swatch.setAttribute('aria-hidden','true');span.append(swatch,text);legend.append(span);};
 if(sold)item('pd-gauge-swatch pd-gauge-sold',tr('gauge_sold'));
 if(forecast){
  item('pd-gauge-swatch-marker',tr('gauge_forecast'));
  if(tickTime)item('pd-gauge-swatch-tick',format('gauge_tick',{time:tickTime}));
  const scale=el('span',undefined,'pd-gauge-levels');scale.append(el('span',tr('gauge_levels')));
  [...gaugeLimits,null].forEach((limit,index)=>{const step=el('span'),swatch=el('i',undefined,'pd-gauge-swatch pd-gauge-swatch-level');swatch.dataset.gaugeLevel=String(index);swatch.setAttribute('aria-hidden','true');step.append(swatch,limit===null?tr('gauge_level_beyond'):format('gauge_level_within',{n:gaugePercent.format(limit)}));scale.append(step);});
  legend.append(scale);
 }
 if(stockOnly)item('pd-gauge-swatch pd-gauge-stock',tr('gauge_stock'));
 return legend;
}
// Taille de fournée par produit (route Kitchen /production-day/batches, lue sur le catalogue de production) : elle arrondit les recuissons proposées.
// Lue une fois par page ; un échec est retenté au prochain rafraîchissement. Sans taille connue, la proposition se fait à l'unité.
function stockBatchData(){
 if(batchData===null){
  batchData={status:'loading',sizes:{}};
  fetch(root.dataset.root+'/production-day/batches',{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async r=>{
   const j=await r.json(),sizes=j?.data?.sizes;
   if(!r.ok||j.success!==true||!sizes||typeof sizes!=='object'||Array.isArray(sizes))throw Error();
   return {status:'available',sizes};
  }).catch(()=>({status:'unavailable',sizes:{}})).then(data=>{batchData=data;liveRender();});
 }
 return batchData;
}
// A batch counts only when it can be baked as declared: whole pieces need a whole batch of two or more; weighted products take any positive size.
// Under a proposal: its batches, « à l'unité » for pieces, nothing for a weighted product without a batch size (kg say it already).
function rebakeNote(p,proposal){return proposal.batch?[el('small',batchText(proposal.batches))]:weighted(p)?[]:[el('small',tr('rebake_unit'))];}
function rebakeBatch(p){
 const size=Number(stockBatchData().sizes?.[p.id_product]);
 if(!Number.isFinite(size)||size<=0)return null;
 return weighted(p)||(Number.isInteger(size)&&size>1)?size:null;
}
// Rebake proposal for a product that runs short before the chosen window ends: the missing quantity, rounded up to whole batches,
// or by the unit (a piece, a quarter for products sold in portions, 0.1 kg) when no batch size is declared.
function rebakeProposal(p,forecast){
 if(!forecast||!(forecast.end<0))return null;
 const need=-forecast.end,batch=rebakeBatch(p),step=batch||(weighted(p)?.1:fractional(p)?.25:1);
 const quantity=Number((Math.ceil(need/step-1e-9)*step).toFixed(4));
 return {need,batch,quantity,batches:batch?Math.round(quantity/batch):0};
}
const batchText=n=>n===1?tr('rebake_batch_one'):format('rebake_batch_many',{n});
// Morning production: out of stock or short before the current window ends (short), short later (soon), enough (ok).
function stockKind(p,forecast,currentIndex,now=stock(p)){
 if(!forecast)return null;
 if(forecast.end<0)return now<=0||(forecast.shortIndex??currentIndex)===currentIndex?'short':'soon';
 return now>0?'ok':null;
}
// Most urgent first: out of stock, then the earliest window that runs short, then the largest shortfall.
const urgencyOf=row=>(row.now??stock(row.p))<=0?-1:row.forecast.shortIndex??0;
const urgency=(a,b)=>urgencyOf(a)-urgencyOf(b)||a.forecast.end-b.forecast.end||productOrder(a.p,b.p);
// ---------- Journée : le stock en direct (maquette validée) ----------
// What is short now comes first, then what runs short before each window ends, each with the quantity to bake; the products that last
// until closing stay folded on one line. Below the list, what this tablet recorded today. Two actions at the bottom: a removal for a
// problem and a bake. Both are saved as the stock drawer saved them: one « adjust » line, « waste » or « produce ».
let dayShowAll=false,sheetReadAt=new Date();
const clockFormatter=new Intl.DateTimeFormat(document.documentElement.lang||undefined,{hour:'2-digit',minute:'2-digit'});
const dayLive=()=>page==='stock'&&sheet.status==='OPEN'&&!sheet.late_closing&&sheet.date===sheet.today;
const dayRemovable=p=>p.supported&&stock(p)>0;
const dayBakeable=p=>p.supported&&canPickProduct(p);
// A translated sentence whose values are set in bold (« Vendu 5, en vitrine 0 »); a value may also be a node.
function rich(text,values){
 const out=document.createDocumentFragment();
 String(text).split(/\{(\w+)\}/).forEach((part,index)=>{if(index%2){const value=values[part];out.append(value instanceof Node?value:el('b',String(value??'')));}else if(part)out.append(document.createTextNode(part));});
 return out;
}
// The forecast always runs until closing. A change of stock (a bake, a removal) moves the stock and the API's projection alike.
function dayWindows(){const windows=bakeWindows?.status==='available'?bakeWindows.windows||[]:[];return {windows,currentIndex:windows.findIndex(w=>w.current),last:windows.length-1};}
const dayForecast=(w,p,delta=0)=>w.currentIndex>=0?stockForecast(p,w.windows,w.currentIndex,w.last,stock(p)+delta,true,delta):null;
const dayKind=(forecast,now)=>!forecast?(now>0?'plain':null):forecast.end<0?(now<=0?'now':'soon'):now>0?'ok':null;
const dayShortTime=(w,forecast)=>windowEnd(w.windows[forecast.shortIndex??w.last]);
function dayGauge(p,now,sold,forecast){
 const box=el('div',undefined,'pd-day-gauge'),bar=el('div',undefined,'pd-day-bar'),done=sold>0?sold:0,shelf=Math.max(0,now),missing=forecast&&forecast.end<0?-forecast.end:0;
 bar.setAttribute('aria-hidden','true');
 for(const [value,kind] of [[done,'sold'],[shelf,'shelf'],[missing,'missing']])if(value>0){const part=el('i',undefined,'pd-day-'+kind);part.style.flexGrow=String(value);bar.append(part);}
 if(!bar.children.length)bar.classList.add('is-empty');
 const counts=document.createElement('span');
 counts.append(sold===null?rich(tr('live_caption_stock'),{now:gaugeAmount(shelf,p)}):rich(tr('live_caption_sold'),{sold:gaugeAmount(done,p),now:gaugeAmount(shelf,p)}));
 const caption=el('p',undefined,'pd-day-caption');
 if(forecast)caption.append(rich(tr('live_caption_join'),{counts,status:el('span',forecast.end<0?format('live_short_closing',{quantity:gaugeAmount(missing,p)}):tr('live_ok_closing'),forecast.end<0?'is-short':'is-ok')}));
 else caption.append(counts);
 box.append(bar,caption);
 return box;
}
function dayRow(row,sold){
 const {p,now,forecast}=row,article=el('article',undefined,'pd-day-row'),name=el('div',undefined,'pd-day-name');
 article.dataset.stockProduct=String(p.id_product);article.dataset.dayKind=row.kind||'';
 const batch=rebakeBatch(p),sub=now<=0?tr('live_empty_shelf'):batch?format('live_batch_size',{size:gaugeAmount(batch,p)}):'';
 name.append(el('h3',p.name));if(sub)name.append(el('small',sub));
 article.append(name,dayGauge(p,now,sold,forecast));
 const proposal=writable()&&dayBakeable(p)?rebakeProposal(p,forecast):null;
 if(proposal){
  const bake=btn(format('live_bake_n',{quantity:gaugeAmount(proposal.quantity,p)}),()=>dayBake(p,proposal.quantity));
  bake.className='pd-day-bake';bake.dataset.dayBake=String(p.id_product);bake.dataset.stockRebake=String(proposal.quantity);
  bake.setAttribute('aria-label',format('live_bake_n',{quantity:amountText(proposal.quantity,p)})+' — '+p.name);
  article.append(bake);
 }
 return article;
}
function stockView(){
 if(sheet.late_closing){body.append(el('p',tr('late_closing_hint'),'pd-warning'));return;}
 if(sheet.status==='NOT_OPEN'){body.append(el('p',tr('open_first')));return;}
 if(sheet.status==='CLOSED'||sheet.date!==sheet.today){history();return;}
 const head=el('section',undefined,'pd-morning-head pd-day-head'),top=el('div',undefined,'pd-morning-title'),time=el('p',format('live_read_at',{time:clockFormatter.format(sheetReadAt)}),'pd-day-time');
 time.dataset.dayReadAt='';top.append(el('h2',tr('live_title')),time);head.append(top,el('p',tr('live_intro'),'pd-morning-intro'));body.append(head);
 stockWindows();
 const values=stockValueData(),w=dayWindows(),soldToday=values.status==='available'?values.sold:null;
 if(writable())stockBatchData();
 if(values.status!=='available'){const hint=el('p',tr(values.status==='loading'?'live_sales_loading':'live_sales_unavailable'),'pd-muted');hint.id='pd-values-status';hint.setAttribute('role','status');body.append(hint);}
 const soldOf=p=>soldToday===null?null:finite(soldToday[p.id_product])?Math.max(0,Number(soldToday[p.id_product])):0;
 const rows=sheet.products.filter(p=>stock(p)>0||canPickProduct(p)).map(p=>{const now=stock(p),forecast=dayForecast(w,p);return {p,now,forecast,kind:dayKind(forecast,now)};});
 const card=el('div',undefined,'pd-day-list'),legend=el('div',undefined,'pd-day-legend');
 const swatch=(kind,text)=>{const item=el('span'),mark=el('i',undefined,'pd-day-'+kind);mark.setAttribute('aria-hidden','true');item.append(mark,text);legend.append(item);};
 if(soldToday!==null)swatch('sold',tr('live_legend_sold'));
 swatch('shelf',tr('live_legend_shelf'));
 if(w.currentIndex>=0)swatch('missing',tr('live_legend_missing'));
 card.append(legend);
 const section=(title,count,kind)=>{const row=el('div',undefined,'pd-day-section pd-day-section-'+kind);row.dataset.daySection=kind;row.append(el('h3',title),el('span',plural('morning_group_products',count)));card.append(row);};
 const add=list=>list.forEach(row=>card.append(dayRow(row,soldOf(row.p))));
 const byEnd=(a,b)=>a.forecast.end-b.forecast.end||productOrder(a.p,b.p),byName=(a,b)=>productOrder(a.p,b.p);
 const shortNow=rows.filter(row=>row.kind==='now').sort(byEnd),soon=new Map();
 for(const row of rows.filter(row=>row.kind==='soon').sort((a,b)=>(a.forecast.shortIndex??w.last)-(b.forecast.shortIndex??w.last)||byEnd(a,b))){
  const at=dayShortTime(w,row.forecast);if(!soon.has(at))soon.set(at,[]);soon.get(at).push(row);
 }
 if(shortNow.length){section(tr('live_section_now'),shortNow.length,'now');add(shortNow);}
 for(const [at,list] of soon){section(format('live_section_soon',{time:at}),list.length,'soon');add(list);}
 const enough=rows.filter(row=>row.kind==='ok').sort(byName),plain=rows.filter(row=>row.kind==='plain').sort(byName);
 if(w.currentIndex<0){
  // Without the day's forecast, every product in the shop window, in catalogue order.
  if(plain.length){section(tr('live_section_shelf'),plain.length,'plain');add(plain);}
 }else{
  if(!shortNow.length&&!soon.size)card.append(el('p',tr('live_nothing_short'),'pd-day-calm'));
  if(enough.length||plain.length){
   const fold=el('div',undefined,'pd-day-enough'),text=el('div'),toggle=btn(tr(dayShowAll?'morning_hide':'morning_show'),()=>{dayShowAll=!dayShowAll;stockRender();});
   toggle.dataset.dayShow='1';toggle.setAttribute('aria-expanded',String(dayShowAll));
   if(enough.length)text.append(el('strong',plural('live_enough',enough.length)));
   if(plain.length)text.append(el('small',plural('live_no_forecast',plain.length)));
   fold.append(text,toggle);card.append(fold);
   if(dayShowAll){
    if(enough.length){section(tr('live_section_ok'),enough.length,'ok');add(enough);}
    if(plain.length){section(tr('live_section_plain'),plain.length,'plain');add(plain);}
   }
  }
 }
 if(!rows.some(row=>row.kind))card.append(el('p',tr('empty'),'pd-day-calm pd-muted'));
 dayLogView(card);
 body.append(card);
 if((sheet.stock_products||[]).length){
  const other=el('section',undefined,'pd-stock-section'),count=btn(tr('optional_count_title'),optionalStockCount,!writable());
  count.id='pd-optional-stock-count';other.append(el('h2',tr('stock_other_products')),count);body.append(other);
 }
}
// Bottom of the day: a removal for a problem, then a bake, the same width.
function dayFooter(){
 const actions=el('div',undefined,'pd-footer-actions pd-morning-actions pd-day-actions');
 const remove=btn('− '+tr('live_remove_action'),()=>dayRemove(),!writable()||!sheet.products.some(dayRemovable));
 const bake=btn('+ '+tr('live_bake_action'),()=>dayBake(),!writable()||!sheet.products.some(dayBakeable));
 remove.id='pd-day-remove';bake.id='pd-day-bake';bake.classList.add('pd-primary');
 for(const button of [remove,bake])button.setAttribute('aria-haspopup','dialog');
 actions.append(remove,bake);footer.append(actions);
}
// « Fait aujourd'hui » : the bakes and removals saved from this tablet today, newest first. The API keeps no list of the day's
// movements, so the list is kept on the tablet, per shop, day and sector, and says so.
const dayLogKey=()=>productionDayKey()+':done';
function dayLogRead(){
 try{const list=JSON.parse(localStorage.getItem(dayLogKey())||'[]');return Array.isArray(list)?list.filter(e=>e&&Number.isFinite(e.at)&&['produce','waste'].includes(e.mode)&&typeof e.name==='string'&&typeof e.quantity==='string'):[];}
 catch(_){return [];}
}
function dayLogAdd(command){
 const line=command.payload?.lines?.[0],p=line&&product(line.id_product);
 if(!p||!['produce','waste'].includes(line.mode))return;
 const reason=line.mode==='waste'?(sheet.waste_reasons||[]).find(item=>item.key===line.reason)?.label||'':'';
 const list=[{at:Date.now(),mode:line.mode,name:p.name,quantity:countQuantityText(line.quantity,p),reason,photos:(line.photo_ids||[]).length},...dayLogRead()].slice(0,50);
 try{
  for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith('kitchen-production-day:')&&key.endsWith(':done')&&key!==dayLogKey())localStorage.removeItem(key);}
  localStorage.setItem(dayLogKey(),JSON.stringify(list));
 }catch(_){}
}
function dayLogView(card){
 const entries=dayLogRead(),head=el('div',undefined,'pd-day-section pd-day-section-log');
 head.dataset.daySection='log';head.append(el('h3',tr('live_log_title')),el('span',plural('live_log_count',entries.length)));card.append(head);
 if(!entries.length){card.append(el('p',tr('live_log_empty'),'pd-day-log-empty'));return;}
 for(const entry of entries){
  const row=el('p',undefined,'pd-day-log-row'),at=new Date(entry.at),time=el('time',clockFormatter.format(at));time.dateTime=at.toISOString();
  const reason=entry.reason?entry.reason.toLocaleLowerCase(document.documentElement.lang||undefined):'';
  let text=entry.mode==='produce'?format('live_log_bake',{name:entry.name,quantity:entry.quantity}):format(reason?'live_log_remove':'live_log_remove_plain',{name:entry.name,quantity:entry.quantity,reason});
  if(entry.mode==='waste'&&entry.photos>0)text+=tr('live_log_photo');
  row.dataset.dayLog=entry.mode;row.append(time,el('span',text));card.append(row);
 }
}
// « Stock en direct » : the page reads the day again every five minutes while it is shown and nobody is typing or saving.
function dayAutoRead(){
 if(!dayLive()||dialog.open||sending||loading||navigating||pending||needsRefresh||document.visibilityState!=='visible')return;
 const active=document.activeElement;if(active&&active!==document.body&&active.matches('input,textarea,select'))return;
 const y=window.scrollY;refresh().then(()=>window.scrollTo(0,y)).catch(()=>{});
}

// ---------- Tiroirs de la journée : Cuisson et Sortie pour problème ----------
// Quantity steps: a batch for a bake when its size is known, else a piece, a quarter for products sold in portions, 0.1 kg.
function dayLimits(p,mode){
 const quarter=mode==='produce'&&!weighted(p)&&fractional(p);
 const portions=(p.portions||[]).map(part=>Math.round(part.numerator*10000/part.denominator)).filter(n=>n>0&&n<10000);
 const batch=mode==='produce'?rebakeBatch(p):null;
 const step=batch?Math.round(batch*10000):weighted(p)?1000:quarter?2500:fractional(p)?(portions.length?Math.min(...portions):2500):10000;
 return {batch,step,min:quarter?'0.25':fractional(p)?'0.0001':'1',inputStep:quarter?'0.25':fractional(p)?'0.0001':'1',max:mode==='waste'?String(stock(p)):'99999999'};
}
function dayAmount(p,input){
 const amount=scale(input.value);
 return amount!==null&&amount>0&&valid(input.value,p)&&amount>=scale(input.min)&&amount<=scale(input.max)&&onStep(input)?amount:null;
}
// « Combien ? » : − / the quantity, typed or stepped / +, three equal tiles.
function dayQuantity(p,mode,start,onChange){
 const limits=dayLimits(p,mode),box=el('div',undefined,'pd-day-qty'),value=el('label',undefined,'pd-day-qty-value'),caption=el('small');
 const input=localCountInput(quantity(decimal(start),false,p));
 input.min=limits.min;input.step=limits.inputStep;input.max=limits.max;input.dataset.dayQuantity=mode;
 input.setAttribute('aria-label',tr('live_how_many')+' — '+p.name);
 value.append(input,caption);
 const stepLabel=limits.batch?tr('rebake_batch_one'):weighted(p)?'0,1 kg':decimal(limits.step);
 const buttons=[-1,1].map(sign=>{
  const button=btn(limits.batch?tr(sign<0?'rebake_minus':'rebake_plus'):sign<0?'−':'+',()=>{
   const now=scale(input.value)||0,next=Math.min(scale(input.max),now+sign*limits.step);
   if(next<scale(input.min)||next===now)return;
   input.value=countInputFormatter.format(next/10000);input.dispatchEvent(new Event('input',{bubbles:true}));
   // At the limit the button turns off: the focus goes to the other one rather than back to the page.
   (button.disabled?buttons.find(other=>!other.disabled)||input:button).focus({preventScroll:true});
  });
  button.dataset.dayStep=String(sign);button.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' '+stepLabel+(limits.batch?'':' '+unit(p)));
  return button;
 });
 box.append(buttons[0],value,buttons[1]);
 function update(){
  const amount=scale(input.value),ok=dayAmount(p,input)!==null;
  const batches=limits.batch&&ok&&amount%limits.step===0?amount/limits.step:0;
  caption.textContent=batches?format('live_batches_of',{batches:batchText(batches),size:gaugeAmount(limits.batch,p)}):unit(p,ok?decimal(amount):undefined);
  value.classList.toggle('is-invalid',!ok);input.setAttribute('aria-invalid',String(!ok));
  buttons[0].disabled=!writable()||amount===null||amount-limits.step<scale(input.min);
  buttons[1].disabled=!writable()||amount===null||amount+limits.step>scale(input.max);
  onChange(ok?amount:null);
 }
 input.addEventListener('input',update);
 return {box,input,update};
}
// A product list with a search and the shelf-life tiles, inside the drawer: a tap chooses the product.
function dayPicker(container,products,onPick,subText){
 let life='',term='';
 const top=el('div',undefined,'pd-day-picker-top'),label=el('label',tr('search_products').replace(/\s*(…|\.\.\.)$/,''),'pd-picker-search'),search=el('input');
 search.type='search';search.dataset.dayPickerSearch='';label.append(search);
 const filters=el('div',undefined,'pd-day-picker-life'),list=el('div',undefined,'pd-day-picker-list');
 for(const key of ['','SSL','MSL','LSL'].filter(key=>!key||products.some(p=>p.shelf_life_category===key))){
  const button=btn(tr(key?key.toLowerCase():'filter_all'),()=>{life=key;filters.querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));draw();list.querySelector('button')?.focus({preventScroll:true});});
  button.dataset.dayPickerLife=key;button.setAttribute('aria-pressed',String(key===life));filters.append(button);
 }
 filters.style.setProperty('--pd-day-tiles',String(filters.children.length));
 function draw(){
  list.replaceChildren();
  const found=products.filter(p=>(!life||p.shelf_life_category===life)&&pickerSearchText(p.name).includes(pickerSearchText(term.trim()))).sort(productOrder);
  for(const p of found){
   const button=btn('',()=>onPick(p));button.className='pd-day-picker-item';button.dataset.dayPick=String(p.id_product);
   button.append(el('strong',p.name),el('small',subText(p)));list.append(button);
  }
  if(!found.length)list.append(el('p',tr('no_results'),'pd-muted'));
 }
 search.oninput=()=>{term=search.value;draw();};
 search.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
 top.append(label,filters);container.append(top,list);draw();
 return search;
}
// Shared frame of both drawers: title, what the action does on the right, and at the bottom « Annuler » and the validation, the same width.
function dayDrawer(title,help){
 dialog.classList.add('pd-day-drawer');
 const description=$('pd-dialog-description');description.hidden=false;description.textContent=help;
 const tools=el('div',undefined,'pd-day-footer'),hint=el('p',undefined,'pd-day-hint'),cancel=btn(tr('cancel'),()=>{if(!sending&&!loading&&!navigating&&!photoTasks)dialog.close();});
 hint.setAttribute('role','status');cancel.dataset.dayCancel='';tools.append(hint,cancel);dialog.querySelector('footer').prepend(tools);
 return {hint,cancel};
}
function daySave(text,ready,hintText=''){
 const save=$('pd-dialog-save'),frame=dialog.querySelector('.pd-day-footer .pd-day-hint');
 save.hidden=false;save.textContent=text;save.dataset.baseDisabled=ready?'0':'1';save.disabled=!ready||sending||loading||!!pending;
 if(frame){frame.textContent=hintText;frame.hidden=!hintText;}
}
// Picker view: « Retour » goes back to the form when there is one; nothing to validate.
function dayPickFooter(back){
 const save=$('pd-dialog-save'),button=$('pd-dialog-back');
 save.hidden=true;save.dataset.baseDisabled='1';
 button.hidden=!back;button.textContent=tr('back');button.disabled=false;delete button.dataset.baseDisabled;
 button.onclick=()=>{if(back&&!sending&&!loading&&!photoTasks)back();};
 const hint=dialog.querySelector('.pd-day-footer .pd-day-hint');if(hint){hint.textContent='';hint.hidden=true;}
}
// After a conflict the drawer stays open with the product read again, as the stock drawer did.
function dayRecover(getProduct,setProduct,redraw,context){
 return refreshed=>{
  const current=getProduct(),updated=refreshed&&current&&productionDayKey()===context&&sheet.status==='OPEN'&&writable()?sheet.products.find(row=>row.id_product===current.id_product):null;
  if(updated){setProduct(updated);redraw();}
  return !!updated;
 };
}

// Cuisson : which product (what runs short first, or any other), how much (± one batch), and the shop window after it.
function dayBake(chosen=null,start=null){
 loadWindows();if(writable())stockBatchData();
 const context=productionDayKey();
 let p=chosen&&dayBakeable(chosen)?chosen:null,amount=null,qty=null,view='form';
 const urgentRows=()=>{const w=dayWindows();return sheet.products.filter(dayBakeable).map(x=>({p:x,now:stock(x),forecast:dayForecast(w,x)})).filter(row=>row.forecast&&row.forecast.end<0).sort(urgency);};
 const startAmount=x=>{const proposal=rebakeProposal(x,dayForecast(dayWindows(),x)),batch=rebakeBatch(x);return Math.round((proposal?.quantity??batch??(weighted(x)?.1:1))*10000);};
 if(!p){const first=urgentRows()[0];if(first)p=first.p;else view='pick';}
 if(p)amount=start!==null?Math.round(start*10000):startAmount(p);
 let container;
 modal(tr('live_bake_title'),node=>{container=node;dayDrawer(tr('live_bake_title'),tr('live_bake_help'));draw();},async()=>{
  if(view!=='form'||!p||!writable()||$('pd-dialog-save').disabled)return;
  const value=dayAmount(p,qty);if(value===null)throw Error(tr('invalid'));
  await write('adjust',[{...pre(p),mode:'produce',...portionEvidence(qty),quantity:decimal(value),reason:null,comment:null,photo_ids:[],discard_confirmed:false}],{},dayRecover(()=>p,x=>{p=x;},draw,context));
 });
 function draw(){
  container.replaceChildren();$('pd-dialog-body').scrollTop=0;
  if(view==='pick'){
   const search=dayPicker(container,sheet.products.filter(dayBakeable),x=>{p=x;amount=startAmount(x);view='form';draw();},x=>format('live_shelf_n',{n:gaugeAmount(stock(x),x)}));
   dayPickFooter(p||urgentRows().length?()=>{view='form';draw();}:null);
   queueMicrotask(()=>{if(!matchMedia('(pointer: coarse)').matches)search.focus({preventScroll:true});});
   return;
  }
  $('pd-dialog-back').hidden=true;
  const w=dayWindows(),urgent=urgentRows(),tiles=[...(p&&!urgent.slice(0,3).some(row=>row.p.id_product===p.id_product)?[{p,now:stock(p),forecast:dayForecast(w,p)}]:[]),...urgent].slice(0,3);
  const pickStep=el('section',undefined,'pd-day-step'),pick=el('div',undefined,'pd-day-pick');
  pick.setAttribute('role','group');pick.setAttribute('aria-label',tr('live_which_product'));
  for(const row of tiles){
   const tile=btn('',()=>{if(p?.id_product!==row.p.id_product){p=row.p;amount=startAmount(row.p);}draw();});
   const forecast=row.forecast,sub=el('small',forecast&&forecast.end<0?(row.now<=0?tr('live_section_now'):format('live_section_soon',{time:dayShortTime(w,forecast)})):format('live_shelf_n',{n:gaugeAmount(stock(row.p),row.p)}));
   if(forecast&&forecast.end<0&&row.now<=0)sub.className='is-short';
   tile.dataset.dayProduct=String(row.p.id_product);tile.setAttribute('aria-pressed',String(row.p.id_product===p?.id_product));tile.append(el('strong',row.p.name),sub);pick.append(tile);
  }
  const other=btn('',()=>{view='pick';draw();});other.className='pd-day-pick-other';other.dataset.dayOther='';other.append(el('strong',tr('live_other_product')),el('small',tr('live_search')));pick.append(other);
  pick.style.setProperty('--pd-day-tiles',String(pick.children.length));
  pickStep.append(el('h3',tr('live_which_product')),pick);container.append(pickStep);
  const qtyStep=el('section',undefined,'pd-day-step pd-day-step-quantity'),result=el('p',undefined,'pd-day-result');
  result.setAttribute('aria-live','polite');result.dataset.dayResult='';
  const control=dayQuantity(p,'produce',amount,value=>{
   amount=value===null?amount:value;
   const shelf=el('span',format('live_shelf_n',{n:value===null?'—':gaugeAmount((scale(p.stock_quantity)+value)/10000,p)}));
   const forecast=value===null?null:dayForecast(dayWindows(),p,value/10000);
   result.className='pd-day-result'+(forecast?forecast.end<0?' is-short':' is-ok':'');
   result.replaceChildren(el('strong',!forecast?tr('live_bake_after'):forecast.end<0?format('live_bake_after_short',{quantity:gaugeAmount(-forecast.end,p)}):tr('live_bake_after_ok')),shelf);
   daySave(tr('live_bake_save'),value!==null&&writable(),value===null?tr('invalid'):'');
  });
  qty=control.input;
  qtyStep.append(el('h3',tr('live_how_many')),control.box,result);container.append(qtyStep);control.update();
  queueMicrotask(()=>stepFocus(qtyStep,qty));
 }
}

// Sortie pour problème : the product, how much, why, and a photo; the shop window after it says until when the stock still lasts.
function dayRemove(chosen=null){
 loadWindows();
 const context=productionDayKey();
 let p=chosen&&dayRemovable(chosen)?chosen:null,amount=null,qty=null,reason=null,evidence={photo_ids:[]},view=p?'form':'pick';
 const startAmount=x=>Math.min(scale(x.stock_quantity),weighted(x)?1000:10000);
 if(p)amount=startAmount(p);
 let container,updateForm=null;
 modal(tr('live_remove_title'),node=>{container=node;dayDrawer(tr('live_remove_title'),tr('live_remove_help'));draw();},async()=>{
  if(view!=='form'||!p||!writable()||$('pd-dialog-save').disabled)return;
  const value=dayAmount(p,qty);if(value===null)throw Error(tr('invalid'));
  if(!reason)throw Error(tr('live_remove_need_reason'));
  if(!photosReady(evidence))throw Error(tr('photos_required'));
  await write('adjust',[{...pre(p),mode:'waste',...portionEvidence(qty),quantity:decimal(value),reason,comment:null,photo_ids:evidence.photo_ids,discard_confirmed:true}],{},dayRecover(()=>p,x=>{p=x;amount=Math.min(amount??0,scale(x.stock_quantity));},()=>{if(!dayRemovable(p)){view='pick';}draw();},context));
 });
 function draw(focus='quantity'){
  container.replaceChildren();$('pd-dialog-body').scrollTop=0;
  if(view==='pick'){
   const search=dayPicker(container,sheet.products.filter(dayRemovable),x=>{if(x.id_product!==p?.id_product){p=x;amount=startAmount(x);evidence={photo_ids:[]};}view='form';draw();},x=>format('live_shelf_n',{n:gaugeAmount(stock(x),x)}));
   dayPickFooter(p?()=>{view='form';draw();}:null);
   queueMicrotask(()=>{if(!matchMedia('(pointer: coarse)').matches)search.focus({preventScroll:true});});
   return;
  }
  $('pd-dialog-back').hidden=true;
  const pickStep=el('section',undefined,'pd-day-step'),chosenBox=el('div',undefined,'pd-day-chosen'),card=el('div');
  card.dataset.dayChosen=String(p.id_product);card.append(el('strong',p.name),el('small',format('live_shelf_n',{n:gaugeAmount(stock(p),p)})));
  const change=btn(tr('live_change'),()=>{view='pick';draw();});change.dataset.dayChange='';
  chosenBox.append(card,change);pickStep.append(el('h3',tr('live_which_product')),chosenBox);
  const qtyStep=el('section',undefined,'pd-day-step pd-day-step-quantity'),result=el('p',undefined,'pd-day-result');
  result.setAttribute('aria-live','polite');result.dataset.dayResult='';
  const reasonStep=el('section',undefined,'pd-day-step pd-day-step-reason'),reasons=el('div',undefined,'pd-day-reasons');
  reasons.setAttribute('role','group');reasons.setAttribute('aria-label',tr('live_why'));
  const order=['expiration','damage','quality','tasting','other_waste'];
  for(const item of [...(sheet.waste_reasons||[])].sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key))){
   const option=btn(item.label,()=>{reason=item.key;reasons.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===option)));updateForm();
    if(!photosReady(evidence))focusStep(photoStep,photoStep.querySelector('[data-waste-photo-input="camera"]'));else focusSave();});
   option.dataset.dayReason=item.key;option.setAttribute('aria-pressed',String(item.key===reason));reasons.append(option);
  }
  reasonStep.append(el('h3',tr('live_why')),reasons);
  const photoStep=el('section',undefined,'pd-day-step pd-day-step-photo');photoStep.append(el('h3',tr('live_photo')));
  let photosWereReady=photosReady(evidence);
  const control=dayQuantity(p,'waste',amount,value=>{
   amount=value===null?amount:value;
   const after=value===null?null:scale(p.stock_quantity)-value,forecast=value===null?null:dayForecast(dayWindows(),p,-value/10000);
   const right=after===null?null:after<=0?el('span',tr('live_empty_shelf'),'is-short'):!forecast?null:forecast.end<0?el('span',format('live_remove_short',{time:dayShortTime(dayWindows(),forecast)}),'is-short'):el('span',tr('live_ok_until_closing'),'is-ok');
   result.replaceChildren(el('strong',format('live_remove_after',{n:after===null?'—':gaugeAmount(after/10000,p)})),...(right?[right]:[]));
   updateForm?.();
  });
  qty=control.input;
  qtyStep.append(el('h3',tr('live_how_many')),control.box,result);
  container.append(pickStep,qtyStep,reasonStep,photoStep);
  wastePhotos(photoStep,p,evidence,()=>{updateForm?.();const ready=photosReady(evidence);if(ready&&!photosWereReady){if(!reason)focusStep(reasonStep,reasons.querySelector('button'));else focusSave();}photosWereReady=ready;});
  updateForm=()=>{
   const value=dayAmount(p,qty),missing=value===null?tr('invalid'):!reason?tr('live_remove_need_reason'):!photosReady(evidence)?tr('live_remove_need_photo'):'';
   daySave(tr('live_remove_save'),!missing&&writable(),missing);
  };
  control.update();
  if(focus)queueMicrotask(()=>stepFocus(qtyStep,qty));
 }
 function focusSave(){const save=$('pd-dialog-save');if(!save.disabled)save.focus({preventScroll:true});}
}
// A text field (shown « 1,5 ») no longer checks its step natively: same rule as a number field, counted from its minimum.
function onStep(input){const value=scale(input.value),step=scale(input.step),base=scale(input.min)||0;return value===null||!step||(value-base)%step===0;}
// Moves focus to the next step of a drawer. On touch screens the step title takes focus, so no keyboard pops up over the buttons.
function stepFocus(section,input){
 if(!section||section.hidden)return null;
 const target=input&&!matchMedia('(pointer: coarse)').matches?input:section.querySelector('h3,label,legend')||section;
 if(!target.matches('input,button,select,textarea,a[href]'))target.tabIndex=-1;
 target.focus({preventScroll:true});if(target===input&&input.select)input.select();
 return target;
}
// Same, after a choice inside a scrolling drawer: the next step is scrolled to the top of the drawer first.
function focusStep(section,input){
 if(!section||section.hidden)return;
 section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 stepFocus(section,input);
}

function wasteTotal(){const totals={piece:0,kg:0};for(const [id,d]of closing){const key=weighted(product(id))?'kg':'piece';totals[key]+=scale(d.quantity)||0;}return tr('waste_total')+': '+decimal(totals.piece)+' '+tr('pieces')+' · '+decimal(totals.kg)+' kg';}
function closingView(){
 pageHelp(closingWizard()?'close_walk_help':'closing_hint');
 if(!closingWizard()||sheet.can_confirm_empty_close||sheet.status!=='OPEN'||sheet.closing_blocked)return closingViewLegacy();
 beginClose();
}

// ---------- Soir : restes, poubelle, plaques, fermeture (maquettes validées) ----------
// Four screens on the closing and preparation commands Kitchen already sends. « Restes »: the stock calculated with the day's sales is
// filled in; the worker counts and corrects what differs, and a smaller count is recorded as waste at closing. « Poubelle »: short shelf
// life is thrown entirely, with a photo; for the rest, what is thrown tonight. Any waste needs one reason and a photo (the closing line
// takes one reason). « Plaques »: what goes on trays for tomorrow, saved with « prepare ». « Fermeture »: the summary, then « Fermer la
// journée » saves each product's closing count (« close_draft ») and closes the day (« close »), one command after the other; stopped
// on the way, it resumes where it stopped. Until then the screens are kept on the tablet, per shop, day and sector.
let eveningStep=0,eveningReached=0,eveningDrafts=new Map(),eveningTrays=null,eveningMoved=[],eveningShowEmpty=false,eveningSearch='',eveningClosing=null,eveningRefresh=null;
function eveningOpen(){return wizard()&&closingWizard()&&sheet.preparation_revision!==undefined&&sheet.status==='OPEN'&&!sheet.can_confirm_empty_close&&!sheet.closing_blocked;}
const eveningKey=()=>productionDayKey()+':evening';
const shortLife=p=>p?.shelf_life_category==='SSL';
function eveningEntries(){return [...closing.keys()].map(id=>[id,product(id)]).filter(([,p])=>p).sort(([,a],[,b])=>productOrder(a,b));}
// A product's evening: counted (the calculated stock until corrected), thrown tonight (all of it for short shelf life), its reason and photos.
function eveningDraft(id){
 let d=eveningDrafts.get(id);if(d)return d;
 const p=product(id),saved=closing.get(id);
 d={base:morningStock(p),counted:decimal(scale(String(p.stock_quantity))),thrown:'0',reason:shortLife(p)?'expiration':null,photo_ids:[]};
 // A count already saved for this day (another tablet, the previous closing walk) is taken back: its waste as thrown tonight.
 if(saved?.discard_confirmed&&valid(saved.quantity,p)&&scale(saved.quantity)<=scale(p.stock_quantity)){
  if(!shortLife(p))d.thrown=decimal(scale(saved.quantity));
  if(scale(saved.quantity)>0){d.reason=saved.reason||d.reason;d.photo_ids=[...(saved.photo_ids||[])];}
 }
 eveningDrafts.set(id,d);return d;
}
function eveningCountValid(p,d){const counted=scale(d.counted);return valid(d.counted,p)&&counted!==null&&counted<=scale(String(p.stock_quantity));}
function eveningThrownValid(p,d){return shortLife(p)||valid(d.thrown,p)&&scale(d.thrown)!==null&&scale(d.thrown)<=scale(d.counted);}
function eveningGap(p,d){return eveningCountValid(p,d)&&scale(d.counted)<scale(String(p.stock_quantity));}
// What goes to waste at closing (scaled): all of it for short shelf life, else what is missing from the count and what is thrown.
function eveningWaste(p,d){
 if(!eveningCountValid(p,d)||!eveningThrownValid(p,d))return null;
 return shortLife(p)?scale(String(p.stock_quantity)):scale(String(p.stock_quantity))-scale(d.counted)+scale(d.thrown);
}
function eveningWhy(p,d){return (eveningWaste(p,d)||0)>0;}
function eveningReady(p,d){return eveningCountValid(p,d)&&eveningThrownValid(p,d)&&(!eveningWhy(p,d)||!!d.reason&&morningPhotosReady(d));}
function eveningLine(id){
 const p=product(id),d=eveningDraft(id),waste=eveningWaste(p,d)||0;
 return closingQuantityLine(id,{quantity:decimal(waste),reason:waste>0?d.reason:null,photo_ids:waste>0?d.photo_ids:[]});
}
// The trays for tomorrow: the preparation saved tonight, else this morning's trays rounded up to the batch, once the batch sizes are read.
function morningTrays(p){
 const line=(sheet.opening?.lines||[]).find(item=>Number(item.id_product)===p.id_product),details=line?.opening_details;
 const value=details&&details.overnight_quantity!==undefined?details.overnight_quantity:preparedQuantity(p);
 return Math.max(0,Number(value)||0);
}
const savedTrays=()=>new Map((sheet.preparation?.lines||[]).map(line=>[Number(line.id_product),decimal(scale(String(line.quantity))??0)]));
function eveningTraysReady(){
 if(eveningTrays)return eveningTrays;
 const saved=savedTrays();
 if(!saved.size&&stockBatchData().status==='loading')return null;
 eveningTrays=new Map([...preparation.keys()].map(id=>{
  const p=product(id);if(saved.has(id))return [id,saved.get(id)];
  const batch=rebakeBatch(p),morning=morningTrays(p);
  return [id,decimal(Math.round((batch&&morning>0?Math.ceil(morning/batch-1e-9)*batch:morning)*10000))];
 }));
 return eveningTrays;
}
function traysChanged(){const trays=eveningTraysReady(),saved=savedTrays();return !!trays&&[...trays].some(([id,n])=>scale(n)!==(scale(saved.get(id)??'0')??0));}
function keepEvening(){
 try{
  if(!eveningOpen()){localStorage.removeItem(eveningKey());return;}
  localStorage.setItem(eveningKey(),JSON.stringify({date:sheet.date,page:page==='evening'?'evening':'other',step:eveningStep,reached:eveningReached,drafts:[...eveningDrafts],trays:eveningTrays?[...eveningTrays]:null}));
 }catch(_){}
}
function storedEvening(){
 try{for(const key of Object.keys(localStorage))if(key.startsWith('kitchen-production-day:')&&key.endsWith(':evening')&&key!==eveningKey())localStorage.removeItem(key);return JSON.parse(localStorage.getItem(eveningKey()));}
 catch(_){return null;}
}
function restoreEvening(kept){
 if(kept&&kept.date===sheet.date&&Array.isArray(kept.drafts)){
  for(const [id,saved] of kept.drafts)if(saved&&typeof saved==='object'&&closing.has(Number(id)))eveningDrafts.set(Number(id),{...saved,photo_ids:Array.isArray(saved.photo_ids)?saved.photo_ids:[]});
  if(Array.isArray(kept.trays))eveningTrays=new Map(kept.trays.filter(([id])=>preparation.has(Number(id))).map(([id,n])=>[Number(id),String(n)]));
  eveningReached=Math.min(3,Math.max(0,Number(kept.reached)||0));eveningStep=Math.min(Math.max(0,Number(kept.step)||0),eveningReached);
  // Reopened in the middle of the evening, the tablet goes back to it.
  if(kept.page==='evening'&&page==='stock'&&eveningOpen())page='evening';
 }
 reconcileEvening();
}
// After a new read of the day: a product sold, baked or removed since it was counted keeps its difference with the count, so that the
// count follows the shop window; it is named at the top of the screen. A product without stock leaves the evening.
function reconcileEvening(){
 eveningMoved=[];
 if(!eveningOpen()){eveningDrafts.clear();eveningTrays=null;eveningClosing=null;keepEvening();return;}
 for(const [id,d] of [...eveningDrafts]){
  const p=product(id);
  if(!p||!closing.has(id)){eveningDrafts.delete(id);continue;}
  if(d.base===morningStock(p))continue;
  const before=scale(String(d.base).split('|')[0])??scale(String(p.stock_quantity)),after=scale(String(p.stock_quantity));
  const counted=scale(d.counted);
  if(counted!==null&&before!==null){d.counted=decimal(Math.max(0,Math.min(after,counted+after-before)));if(scale(d.thrown)>scale(d.counted))d.thrown=d.counted;}
  d.base=morningStock(p);eveningMoved.push(id);
 }
 if(eveningTrays)for(const id of [...eveningTrays.keys()])if(!preparation.has(id))eveningTrays.delete(id);
 if(overdue()&&eveningStep===2)eveningStep=eveningReached>=3?3:1;
 keepEvening();
}
function eveningGo(step){
 eveningStep=step;eveningReached=Math.max(eveningReached,step);keepEvening();render();wizardFocus();
}
function eveningRowShow(id,selector){
 let row=body.querySelector('[data-evening-product="'+id+'"]');
 if(!row&&eveningSearch){eveningSearch='';render();row=body.querySelector('[data-evening-product="'+id+'"]');}
 if(!row&&!eveningShowEmpty){eveningShowEmpty=true;render();row=body.querySelector('[data-evening-product="'+id+'"]');}
 if(!row)return;
 row.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 (row.querySelector(selector)||row.querySelector('input'))?.focus({preventScroll:true});
}
// What is left on a step, for the footer; « Suivant » takes the worker to the first of it.
function eveningLeft(step){
 const entries=eveningEntries();
 if(step===0){const bad=entries.filter(([id,p])=>!eveningCountValid(p,eveningDraft(id)));return bad.length?[bad[0][0],plural('morning_count_invalid',bad.length),'input']:null;}
 if(step===1){
  const bad=entries.filter(([id,p])=>!eveningThrownValid(p,eveningDraft(id)));
  if(bad.length)return [bad[0][0],plural('morning_count_invalid',bad.length),'input'];
  const why=entries.filter(([id,p])=>{const d=eveningDraft(id);return eveningWhy(p,d)&&!d.reason;});
  if(why.length)return [why[0][0],why.length===1?format('evening_missing_reason_name',{name:why[0][1].name}):plural('evening_missing_reason',why.length),'[data-evening-reason]'];
  const photo=entries.filter(([id,p])=>{const d=eveningDraft(id);return eveningWhy(p,d)&&!morningPhotosReady(d);});
  if(photo.length)return [photo[0][0],photo.length===1?format('evening_missing_photo_name',{name:photo[0][1].name}):plural('evening_missing_photo',photo.length),'[data-waste-photo-input]'];
  return null;
 }
 if(step===2){const trays=eveningTraysReady();const bad=trays?[...trays].filter(([id,n])=>!valid(n,product(id))):[];return bad.length?[bad[0][0],plural('morning_count_invalid',bad.length),'input']:null;}
 for(const s of [0,1])if(eveningLeft(s))return [...eveningLeft(s),s];
 return null;
}
function eveningTotals(){
 const values=stockValueData(),prices=values.status==='available'?values.prices||{}:null;
 const waste=[],kept=[];let money=prices?0:null;
 for(const [id,p] of eveningEntries()){
  const d=eveningDraft(id),w=eveningWaste(p,d);if(w===null)continue;
  const k=scale(String(p.stock_quantity))-w;
  if(w>0){waste.push([p,w/10000]);if(money!==null){const price=Number(prices[id]);if(Number.isFinite(price))money+=price*w/10000;}}
  if(k>0)kept.push([p,k/10000]);
 }
 return {waste,kept,money,currency:values.currency||'EUR'};
}
function eveningView(){
 if(!eveningOpen()){page='closing';closingView();return;}
 if(overdue()&&eveningStep===2)eveningStep=3;
 if(sheet.late_closing)body.append(el('p',tr('late_closing_hint'),'pd-warning'));
 stockValueData();if(writable())stockBatchData();
 [eveningRestView,eveningWasteView,eveningTraysView,eveningCloseView][eveningStep]();
}
function eveningMovedNote(head){
 const names=eveningMoved.map(id=>product(id)?.name).filter(Boolean);
 if(!names.length)return;
 const note=el('p',format('evening_moved',{names:names.slice(0,5).join(', ')+(names.length>5?' …':'')}),'pd-warning pd-morning-moved');note.setAttribute('role','status');head.append(note);
}
// Rows grouped by category, one band each, as on the morning screens.
function eveningBands(card,list,addRow){
 const sectors=new Set(list.map(([,p])=>p.sector_name||'')),bands=new Map();
 for(const [id,p] of list){
  const key=String(p.sector_id??'none')+':'+String(p.category_id??'none');
  if(!bands.has(key))bands.set(key,{title:[sectors.size>1&&p.sector_name,p.category_name||tr('uncategorized')].filter(Boolean).join(' › '),rows:[]});
  bands.get(key).rows.push([id,p]);
 }
 for(const {title,rows} of bands.values()){momentBand(card,title,rows.length);rows.forEach(([id,p])=>addRow(id,p));}
}
// Step 1: the calculated stock, counted.
function eveningRestView(){
 const head=momentHead(tr('evening_title_rest'),tr('evening_intro_rest'));eveningMovedNote(head);
 const entries=eveningEntries();
 if(!entries.length){body.append(el('p',tr('evening_nothing_left'),'pd-muted'));return;}
 momentSearch(eveningSearch,value=>{eveningSearch=value;});
 const term=folded(eveningSearch),shown=entries.filter(([,p])=>!term||folded(p.name).includes(term));
 const card=el('div',undefined,'pd-day-list pd-evening-list pd-evening-rest');
 eveningBands(card,shown,(id,p)=>{
  const d=eveningDraft(id),row=el('article',undefined,'pd-morning-row'),name=el('div',undefined,'pd-morning-name'),sub=el('small'),input=countInput(d.counted,p);
  row.dataset.eveningProduct=String(id);name.append(el('strong',p.name),sub);
  input.dataset.eveningCount=String(id);input.max=String(stock(p));input.disabled=!writable()||!p.supported;
  input.setAttribute('aria-label',tr('evening_counted')+' — '+p.name);
  function update(){
   const good=eveningCountValid(p,d),gap=eveningGap(p,d),calculated=gaugeAmount(stock(p),p);
   row.classList.toggle('is-invalid',!good);row.classList.toggle('is-gap',good&&gap);input.setAttribute('aria-invalid',String(!good));
   sub.className=!good?'pd-morning-error':'';
   sub.textContent=!good?(scale(d.counted)!==null&&scale(d.counted)>scale(String(p.stock_quantity))?format('evening_count_above',{calculated}):tr('morning_invalid'))
    :gap?format('evening_count_gap',{calculated,quantity:gaugeAmount(Number(difference(p.stock_quantity,d.counted)),p)}):format('evening_calculated',{calculated});
  }
  input.oninput=()=>{const value=scale(input.value);d.counted=value===null?input.value:decimal(value);if(eveningCountValid(p,d)&&scale(d.thrown)>scale(d.counted))d.thrown=d.counted;keepEvening();update();eveningRefresh?.();};
  update();row.append(name,input);card.append(row);
 });
 if(!shown.length)card.append(el('p',tr('filter_empty'),'pd-day-calm pd-muted'));
 body.append(card);
}
// Step 2: the waste. Short shelf life first (all of it, with a photo), then what is kept for tomorrow and what is thrown of it.
function eveningWasteView(){
 const head=momentHead(tr('evening_title_waste'),tr('evening_intro_waste'));eveningMovedNote(head);
 const entries=eveningEntries(),short=entries.filter(([,p])=>shortLife(p)),kept=entries.filter(([,p])=>!shortLife(p));
 if(!entries.length){body.append(el('p',tr('evening_nothing_left'),'pd-muted'));return;}
 const card=el('div',undefined,'pd-day-list pd-evening-list pd-evening-waste');
 function addRow(id,p){
  const d=eveningDraft(id),row=el('article',undefined,'pd-evening-row'),name=el('div',undefined,'pd-morning-name'),sub=el('small');
  row.dataset.eveningProduct=String(id);name.append(el('strong',p.name),sub);row.append(name);
  const photoCell=el('div',undefined,'pd-evening-photo'),fix=el('div',undefined,'pd-morning-fix');
  let input=null;
  if(shortLife(p)){
   const amount=el('div',gaugeAmount(stock(p),p),'pd-evening-fixed');amount.setAttribute('aria-label',format('evening_all_thrown',{quantity:countQuantityText(p.stock_quantity,p)})+' — '+p.name);row.append(amount);
  }else{
   input=countInput(d.thrown,p);input.dataset.eveningThrown=String(id);input.min='0';input.disabled=!writable()||!p.supported;
   input.setAttribute('aria-label',tr('evening_thrown')+' — '+p.name);
   const unitStep=weighted(p)?1000:fractional(p)?2500:10000,stepper=el('div',undefined,'pd-morning-stepper pd-evening-stepper');
   const buttons=[-1,1].map(sign=>{
    const button=btn(sign<0?'−':'+',()=>{
     const now=scale(input.value)??0,next=Math.min(scale(d.counted)??0,Math.max(0,now+sign*unitStep));
     if(next===now)return;input.value=countInputFormatter.format(next/10000);input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    button.dataset.eveningStep=id+':'+sign;button.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' — '+p.name);return button;
   });
   stepper.append(buttons[0],input,buttons[1]);row.append(stepper);
   input.oninput=()=>{const value=scale(input.value);d.thrown=value===null?input.value:decimal(value);keepEvening();update();eveningRefresh?.();};
   row.update=()=>{const now=scale(input.value)??0;buttons[0].disabled=!writable()||now<=0;buttons[1].disabled=!writable()||now>=(scale(d.counted)??0);stepper.classList.toggle('is-set',now>0);};
  }
  row.append(photoCell,fix);
  const reasons=el('div',undefined,'pd-morning-reasons');reasons.setAttribute('role','group');reasons.setAttribute('aria-label',format('morning_reason_label',{name:p.name}));
  if(!shortLife(p))for(const reason of morningWasteReasons()){
   const option=btn(reason.label,()=>{d.reason=reason.key;keepEvening();update();eveningRefresh?.();if(!morningPhotosReady(d))photoCell.querySelector('input')?.focus({preventScroll:true});},!writable());
   option.dataset.eveningReason=id+':'+reason.key;reasons.append(option);
  }
  fix.append(reasons);
  const tile=photoTile(p,d,()=>{keepEvening();update();eveningRefresh?.();},{need:'evening_take_photo',done:'photo_taken'});
  function update(){
   const waste=eveningWaste(p,d),why=(waste||0)>0,ready=eveningReady(p,d),reason=(sheet.waste_reasons||[]).find(item=>item.key===d.reason)?.label||'';
   row.classList.toggle('is-gap',why&&!ready);row.classList.toggle('is-invalid',waste===null);
   if(input)input.setAttribute('aria-invalid',String(!eveningThrownValid(p,d)));
   fix.hidden=shortLife(p)||!why;
   for(const option of reasons.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option.dataset.eveningReason===id+':'+d.reason));
   photoCell.replaceChildren(why?tile:el('span',tr('evening_nothing_to_throw'),'pd-evening-none'));
   tile.classList.toggle('is-need',why&&!morningPhotosReady(d));
   const missing=[why&&!d.reason&&tr('evening_reason_missing'),why&&!morningPhotosReady(d)&&tr('evening_photo_missing')].filter(Boolean).join(' ');
   if(shortLife(p))sub.textContent=[reason,!morningPhotosReady(d)&&tr('evening_photo_missing')].filter(Boolean).join('. ')||reason;
   else if(waste===null)sub.textContent=tr('morning_invalid');
   else{
    const counted=Number(d.counted)||0,thrown=Number(d.thrown)||0,gap=Number(difference(p.stock_quantity,d.counted));
    sub.textContent=[thrown>0?format('evening_kept_some',{counted:gaugeAmount(counted,p),thrown:gaugeAmount(thrown,p),kept:gaugeAmount(counted-thrown,p)}):format('evening_kept_all',{counted:gaugeAmount(counted,p)}),
     gap>0&&format('evening_gap_short',{quantity:gaugeAmount(gap,p)}),missing].filter(Boolean).join('. ');
   }
   sub.className=waste===null?'pd-morning-error':why&&!ready?'pd-morning-warning':'';
   row.update?.();
  }
  update();card.append(row);
 }
 if(short.length){momentBand(card,tr('evening_band_short'),short.length);short.forEach(([id,p])=>addRow(id,p));}
 if(kept.length){momentBand(card,tr('evening_band_kept'),kept.length);kept.forEach(([id,p])=>addRow(id,p));}
 body.append(card);
}
// Step 3: the trays for tomorrow, from this morning's, by batch.
function eveningTraysView(){
 const head=momentHead(tr('evening_title_trays'),tr('evening_intro_trays'));eveningMovedNote(head);
 const trays=eveningTraysReady();
 if(!trays){body.append(el('p',tr('windows_loading'),'pd-muted'));return;}
 if(!trays.size){body.append(el('p',tr('wizard_prepare_empty'),'pd-muted'));return;}
 const list=[...trays.keys()].map(id=>[id,product(id)]).filter(([,p])=>p).sort(([,a],[,b])=>productOrder(a,b));
 const active=list.filter(([id,p])=>scale(trays.get(id))>0||morningTrays(p)>0),empty=list.filter(item=>!active.includes(item));
 const card=el('div',undefined,'pd-day-list pd-evening-list pd-evening-trays');
 function addRow(id,p){
  const row=el('article',undefined,'pd-evening-tray'),name=el('div',undefined,'pd-morning-name'),sub=el('small'),added=el('small',tr('evening_added'),'pd-evening-added');
  row.dataset.eveningProduct=String(id);name.append(el('strong',p.name),sub,added);
  const input=countInput(trays.get(id),p),batch=rebakeBatch(p),unitStep=batch?Math.round(batch*10000):weighted(p)?1000:fractional(p)?2500:10000;
  input.dataset.eveningTray=String(id);input.min='0';input.disabled=!prepWritable()||!p.supported;input.setAttribute('aria-label',tr('wizard_prepare_quantity')+' — '+p.name);
  const box=el('div',undefined,'pd-morning-qty'),stepper=el('div',undefined,'pd-morning-stepper'),note=el('small',undefined,'pd-morning-qty-note');
  const buttons=[-1,1].map(sign=>{
   const button=btn(sign<0?'−':'+',()=>{
    const now=scale(input.value)??0,next=Math.max(0,sign>0?(Math.floor(now/unitStep)+1)*unitStep:(Math.ceil(now/unitStep)-1)*unitStep);
    if(next===now)return;input.value=countInputFormatter.format(next/10000);input.dispatchEvent(new Event('input',{bubbles:true}));
   },input.disabled);
   button.dataset.eveningTrayStep=id+':'+sign;button.setAttribute('aria-label',tr(sign<0?'decrease':'increase')+' '+(batch?tr('rebake_batch_one'):weighted(p)?'0,1 kg':countQuantityText(decimal(unitStep),p))+' — '+p.name);
   return button;
  });
  stepper.append(buttons[0],input,buttons[1]);box.append(stepper,note);row.append(name,box);
  function update(){
   const value=scale(trays.get(id)),morning=morningTrays(p),good=valid(trays.get(id),p)&&value!==null&&value>=0;
   sub.textContent=format('evening_this_morning',{quantity:gaugeAmount(morning,p)});
   added.hidden=!good||!(value>0)||morning>0;
   const batches=batch&&good&&value>0&&value%unitStep===0?value/unitStep:0;
   note.textContent=batches?format('live_batches_of',{batches:batchText(batches),size:gaugeAmount(batch,p)}):good&&value>0?unit(p,decimal(value)):'';
   row.classList.toggle('is-invalid',!good);input.setAttribute('aria-invalid',String(!good));
   stepper.classList.toggle('is-set',good&&value>0&&value!==Math.round(morning*10000));
   buttons[0].disabled=input.disabled||!good||value<=0;buttons[1].disabled=input.disabled;
  }
  input.oninput=()=>{const value=scale(input.value);trays.set(id,value===null?input.value:decimal(value));keepEvening();update();eveningRefresh?.();};
  update();card.append(row);
 }
 momentBand(card,tr('evening_band_trays'),active.length);
 active.forEach(([id,p])=>addRow(id,p));
 if(!active.length)card.append(el('p',tr('evening_no_trays'),'pd-day-calm pd-muted'));
 if(empty.length){
  const fold=el('div',undefined,'pd-day-enough pd-morning-enough'),toggle=btn(tr(eveningShowEmpty?'morning_hide':'morning_show'),()=>{eveningShowEmpty=!eveningShowEmpty;stockRender();});
  toggle.dataset.eveningShow='1';toggle.setAttribute('aria-expanded',String(eveningShowEmpty));
  fold.append(el('span',plural('evening_no_tray',empty.length)),toggle);card.append(fold);
  if(eveningShowEmpty){momentBand(card,tr('evening_band_empty'),empty.length);empty.forEach(([id,p])=>addRow(id,p));}
 }
 body.append(card);
}
// Step 4: what the closing will record, the points to note, then « Fermer la journée ».
function eveningCloseView(){
 momentHead(tr('evening_title_close'),tr('evening_intro_close'));
 const totals=eveningTotals(),trays=eveningTraysReady(),trayList=trays?[...trays].filter(([id,n])=>scale(n)>0&&product(id)).map(([id,n])=>[product(id),Number(n)]):[];
 const pieces=list=>gaugeFormatter.format(list.filter(([p])=>!weighted(p)).reduce((sum,[,n])=>sum+n,0));
 momentTiles([
  [tr('evening_tile_kept'),pieces(totals.kept),plural('morning_review_pieces',totals.kept.length)],
  [tr('evening_tile_waste'),pieces(totals.waste),totals.money!==null&&totals.waste.length?format('evening_tile_money',{money:money(totals.money,totals.currency)}):plural('morning_review_pieces',totals.waste.length)],
  [tr('evening_tile_trays'),overdue()?'—':pieces(trayList),overdue()?tr('evening_trays_later'):plural('morning_review_pieces',trayList.length)]]);
 const notes=[];
 for(const [id,p] of eveningEntries()){
  const d=eveningDraft(id);
  if(eveningGap(p,d))notes.push({id,step:0,text:format('evening_note_gap',{counted:gaugeAmount(Number(d.counted),p),calculated:gaugeAmount(stock(p),p)})});
  if(!shortLife(p)&&scale(d.thrown)>0){const reason=(sheet.waste_reasons||[]).find(item=>item.key===d.reason)?.label||'';notes.push({id,step:1,text:format('evening_note_thrown',{thrown:gaugeAmount(Number(d.thrown),p),counted:gaugeAmount(Number(d.counted),p),reason})});}
 }
 if(trays&&!overdue())for(const [id,n] of trays){const p=product(id);if(p&&scale(n)>0&&morningTrays(p)===0)notes.push({id,step:2,text:format('evening_note_added',{quantity:gaugeAmount(Number(n),p)})});}
 momentNotes(notes.map(note=>({id:note.id,text:note.text,step:tr(['step_rest','step_waste','step_trays'][note.step]),key:note.step+':'+note.id,attr:'eveningNote',
  go:()=>{eveningStep=note.step;render();eveningRowShow(note.id,'input');}})));
}
// « Fermer la journée »: the trays when changed, then each product's closing count that differs from the one saved, then the closing.
// Each command reads the day again; a refused or uncertain one stops here and the next tap resumes.
async function eveningClose(){
 if(eveningClosing||!writable()||sending||loading||navigating||pending||needsRefresh||photoTasks)return;
 const left=eveningLeft(3);if(left){const [id,,selector,step]=left;eveningStep=step;render();eveningRowShow(id,selector);return;}
 const entries=eveningEntries();
 eveningClosing={done:0,total:entries.length};
 try{
  if(!overdue()&&prepWritable()&&traysChanged()){
   await write('prepare',[...eveningTraysReady()].map(([id,n])=>({id_product:id,quantity:n})));
   if(!writeAcknowledged)return;
  }
  for(const [id] of eveningEntries()){
   const line=eveningLine(id),saved=closing.get(id);
   const same=saved?.discard_confirmed&&scale(saved.quantity)===scale(line.quantity)&&(saved.reason||null)===(line.reason||null)&&String(saved.photo_ids||[])===String(line.photo_ids||[]);
   if(!same){
    await write('close_draft',[{...line,draft_revision:saved?.draft_revision??0}]);
    if(!writeAcknowledged||!eveningOpen())return;
   }
   eveningClosing.done++;eveningRefresh?.();
  }
  await write('close',eveningEntries().map(([id])=>eveningLine(id)),{closing_draft_version:1});
 }finally{
  eveningClosing=null;
  if(sheet.status==='CLOSED'){eveningDrafts.clear();eveningTrays=null;eveningStep=0;eveningReached=0;}
  keepEvening();
  if(page==='evening')render();
 }
}
function eveningFooter(){
 const step=eveningStep;
 const back=btn(tr('morning_previous'),()=>eveningGo(step===3&&overdue()?1:step-1),step===0||!!eveningClosing);back.id='pd-evening-back';
 const label=['evening_to_waste',overdue()?'evening_to_close':'evening_to_trays','evening_to_close','evening_close'][step];
 const next=btn(tr(label),async()=>{
  if(step===3){await eveningClose();return;}
  const left=eveningLeft(step);
  if(left){eveningRowShow(left[0],left[2]);return;}
  if(step===2&&prepWritable()&&traysChanged()){
   await write('prepare',[...eveningTraysReady()].map(([id,n])=>({id_product:id,quantity:n})));
   if(!writeAcknowledged)return;
  }
  eveningGo(step===1&&overdue()?3:step+1);
 },!!eveningClosing||(step===3||step===2&&traysChanged())&&!writable());
 const show=momentFooter(back,next);
 eveningRefresh=()=>{
  const left=eveningLeft(step);
  if(eveningClosing){show([format('evening_saving',{done:eveningClosing.done,total:eveningClosing.total}),'']);return;}
  if(left){show(['',step===3?tr('evening_left_before_close')+' '+left[1]:format('morning_hint_go',{text:left[1]})]);return;}
  const entries=eveningEntries();
  if(step===0){const fixed=entries.filter(([id,p])=>eveningGap(p,eveningDraft(id))).length;show([[plural('morning_summary_products',entries.length),fixed&&plural('morning_summary_changed',fixed)].filter(Boolean).join(', '),'']);}
  else if(step===1){
   const totals=eveningTotals();
   show([[totals.waste.length?format(totals.money!==null?'evening_summary_waste_money':'evening_summary_waste',{amount:piecesText(totals.waste),money:totals.money!==null?money(totals.money,totals.currency):''}):tr('evening_summary_no_waste'),
    totals.kept.length&&format('evening_summary_kept',{amount:piecesText(totals.kept)})].filter(Boolean).join(', ')+'.','']);
  }else if(step===2){const trays=[...(eveningTraysReady()||new Map())].filter(([id,n])=>scale(n)>0&&product(id));show([trays.length?plural('evening_summary_trays',trays.length,{amount:piecesText(trays.map(([id,n])=>[product(id),Number(n)]))}):tr('evening_no_trays'),'']);}
  else show([tr('morning_ready_open'),'']);
 };
 eveningRefresh();
}

function closingQuantityLine(id,draft){
 const waste=scale(draft.quantity);
 return {...pre(product(id)),quantity:decimal(waste),reason:waste>0?draft.reason:null,comment:null,
  discard_confirmed:true,photo_ids:waste>0?(draft.photo_ids||[]):[]};
}

function closingReview(entries){
 const review=el('div',undefined,'pd-close-review');
 for(const key of ['waste','keep']){
  const section=el('section',undefined,'pd-count-list'),totals={piece:0,kg:0};
  section.append(el('h3',tr(key)));
  for(const [id,d] of entries){
   const p=product(id),amount=key==='waste'?scale(d.quantity):scale(p.stock_quantity)-scale(d.quantity);
   if(amount<=0)continue;
   totals[weighted(p)?'kg':'piece']+=amount;
   const row=el('div',undefined,'pd-close-review-row');
   row.append(el('strong',p.name),el('span',countQuantityText(decimal(amount),p)));
   if(key==='waste')row.append(el('small',[sheet.waste_reasons.find(r=>r.key===d.reason)?.label,format('closing_photo_count',{count:d.photo_ids?.length||0})].filter(Boolean).join(' · ')));
   section.append(row);
  }
  const total=Object.entries(totals).filter(([,n])=>n>0).map(([unitKey,n])=>countQuantityText(decimal(n),{unit:unitKey})).join(' · ');
  section.querySelector('h3').after(el('p',total||'—'));
  review.append(section);
 }
 return review;
}

function beginClose(cursor){
 if(!closingWizard()||sheet.can_confirm_empty_close)return beginCloseLegacy();
 if(sheet.closing_blocked||sheet.status!=='OPEN')return;
 const entries=[...closing].sort(([lhs],[rhs])=>{
  const a=product(lhs),b=product(rhs),life=['SSL','MSL','LSL'];
  return life.indexOf(a.shelf_life_category)-life.indexOf(b.shelf_life_category)||productOrder(a,b);
 });
 const first=entries.findIndex(([,d])=>!d.discard_confirmed);
 const at=Number.isInteger(cursor)?Math.min(Math.max(cursor,0),entries.length):first<0?entries.length:first;
 const entry=entries[at],review=!entry;
 closingCursor=at;
 body.replaceChildren();footer.replaceChildren();
 if(sheet.late_closing)body.append(el('p',tr('late_closing_hint'),'pd-warning'));
 const actions=el('div',undefined,'pd-count-actions'),back=btn(tr('close_walk_previous'),()=>move(at-1),at===0);
 const save=btn(tr(review?'close':'close_walk_next'),submit,!writable());
 back.id='pd-close-back';save.id='pd-close-save';save.classList.add('pd-primary');
 const card=el('section',undefined,'pd-count-card');
 actions.append(back,save);
 function move(position){
  if(sending||loading||navigating||photoTasks||pending||needsRefresh)return;
  beginClose(position);wizardFocus();
 }
 function validDraft(p,d){return valid(d.quantity,p)&&scale(d.quantity)<=scale(p.stock_quantity);}
 async function submit(){
  if(!writable()||sending||loading||navigating||photoTasks||pending||needsRefresh||save.disabled)return;
  if(review){
   if(entries.some(([,draft])=>!draft.discard_confirmed))return;
   await write('close',entries.map(([id,draft])=>closingQuantityLine(id,draft)),{closing_draft_version:1});
  }else{
   const [id,d]=entry,p=product(id);
   if(!validDraft(p,d)||scale(d.quantity)>0&&(!d.reason||!photosReady(d)))return;
   closingCursor=at+1;
   await write('close_draft',[{...closingQuantityLine(id,d),draft_revision:d.draft_revision??0}]);
  }
 }
 if(review){
  const firstPending=entries.findIndex(([,draft])=>!draft.discard_confirmed);
  if(firstPending>=0){save.disabled=true;const edit=btn(tr('carry_walk_edit'),()=>move(firstPending),!writable());actions.prepend(edit);}
  body.append(el('h2',tr('close_walk_summary')),el('p',tr('close_walk_final_hint')),closingReview(entries));
 }else{
  const [id,d]=entry,p=product(id),keep=p.shelf_life_category!=='SSL';
  const walk=productWalk(entries,at,move,{quantityOf:draft=>draft.quantity,confirmed:(_,draft)=>draft.discard_confirmed,selector:'closeJump',groupOf:p=>tr(p.shelf_life_category?.toLowerCase()||'unknown')});
  card.dataset.closingCard=String(id);productWalkHeading(card,p);
  const remaining=()=>validDraft(p,d)?difference(p.stock_quantity,d.quantity):null;
  const input=quantity(keep?remaining()??'':d.quantity,!keep,p),label=el('label',tr(keep?'keep':'waste'));
  input.readOnly=!keep;input.disabled=!writable();input.max=String(stock(p));input.dataset.walkQuantity=String(id);label.htmlFor=input.id;
  localCountInput(input);
  const labels=el('div',undefined,'pd-count-labels');
  labels.append(label,el('span',tr('closing_before')+' · '+countQuantityText(p.stock_quantity,p)));
  if(!keep)card.append(el('p',tr('ssl_hint'),'pd-recovery-notice'));
  card.append(labels,keep?modalQuantity(input,p,{inputFirst:true}):input);
  if(keep){
   const quick=el('div',undefined,'pd-carry-quick');
   for(const [labelText,amount] of [['carry_all_available',p.stock_quantity],['carry_none_available','0']]){
    quick.append(btn(tr(labelText),()=>{input.value=decimal(scale(amount));input.dispatchEvent(new Event('input',{bubbles:true}));},!writable()));
   }
   card.append(quick);
  }
  const discarded=el('strong'),delta=quantitySummary('waste',discarded,'waste');
  card.append(delta);
  const reasons=el('div',undefined,'pd-stock-reason-badges'),photos=el('div'),issue=el('p',undefined,'pd-warning');
  reasons.setAttribute('role','group');reasons.setAttribute('aria-label',tr('reason'));
  issue.setAttribute('role','status');
  const footerFacts=el('div',undefined,'pd-opening-facts'),after=el('strong','—');
  footerFacts.append(quantitySummary('closing_before',countQuantityText(p.stock_quantity,p),'current'),quantitySummary('closing_after',after,'after'));
  footer.append(footerFacts);
  for(const reason of sheet.waste_reasons){
   const option=btn(reason.label,()=>{d.reason=reason.key;d.discard_confirmed=false;update();},!writable());
   option.dataset.closingReason=reason.key;reasons.append(option);
  }
  card.append(reasons,photos,issue);
  function update(){
   const good=validDraft(p,d),waste=good&&scale(d.quantity)>0;
   after.textContent=good?countQuantityText(remaining(),p):'—';
   discarded.textContent=good?countQuantityText(d.quantity,p):'—';
   delta.classList.toggle('pd-close-waste',waste);
   reasons.hidden=photos.hidden=!waste;
   reasons.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.closingReason===d.reason)));
   const error=!good?tr('invalid'):waste&&!d.reason?tr('reason_required'):waste&&!photosReady(d)?tr('photos_required'):'';
   issue.textContent=error;issue.hidden=!error;
   save.dataset.baseDisabled=error||!writable()?'1':'0';
   save.disabled=!!error||!writable()||sending||loading||navigating||!!pending||needsRefresh;
   walk.update();
  }
  wastePhotos(photos,p,d,()=>{d.discard_confirmed=false;update();});
  input.oninput=()=>{
   d.quantity=valid(input.value,p)&&scale(input.value)<=scale(p.stock_quantity)?difference(p.stock_quantity,input.value):'invalid';
   d.discard_confirmed=false;if(scale(d.quantity)===0)d.reason=null;update();
  };
  walk.append(card);update();
 }
 footer.append(actions);footer.hidden=false;sizeFooter();
 if(sending||loading||navigating||pending||needsRefresh)lock();
}

function closingViewLegacy(){if(sheet.closing_blocked){body.append(el('p',tr('closing_issue'),'pd-warning pd-recovery-notice'));return;}if(sheet.can_confirm_empty_close)body.append(el('p',tr('empty_close_hint'),'pd-recovery-notice'));if(sheet.late_closing)body.append(el('p',tr('late_closing_hint'),'pd-warning'));if(sheet.status==='NOT_OPEN'){body.append(el('p',tr('open_first')));return;}if(sheet.status==='CLOSED'||(sheet.date!==sheet.today&&!sheet.late_closing)){history();return;}pageHelp('closing_hint');const filters=el('div',undefined,'pd-filters');for(const code of ['SSL','MSL','LSL']){const b=btn(tr(code.toLowerCase()),()=>{filter=code;render();});if(filter===code)b.setAttribute('aria-current','page');filters.append(b);}body.append(filters);pageHelp(filter==='SSL'?'ssl_hint':'keep_hint');const rows=table([tr('product'),tr('stock_quantity'),tr('waste'),tr('keep')]);for(const [id,draft]of closing){const p=product(id);if(p.shelf_life_category!==filter)continue;group(rows,p);const row=el('tr'),w=el('td'),input=quantity(draft.quantity,filter==='SSL',p),keep=el('td',difference(p.stock_quantity,draft.quantity));input.max=String(stock(p));input.disabled=!writable()||!p.supported;input.dataset.closingProduct=id;input.setAttribute('aria-label',tr('waste')+' — '+p.name);input.oninput=()=>{draft.quantity=input.value;draft.discard_confirmed=false;keep.textContent=valid(input.value,p)?difference(p.stock_quantity,input.value):'—';const total=document.getElementById('pd-waste-total');if(total)total.textContent=wasteTotal();};w.append(stepper(input,p));row.append(nameCell(p),stockCell(stock(p),p),w,keep);rows.append(row);}const totalNode=el('p',wasteTotal(),'pd-total');totalNode.id='pd-waste-total';body.append(totalNode);}
function closeIcon(name){const paths={search:'M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13 M16 16l4.5 4.5',filter:'M4 7h9 M18 7h2 M4 17h3 M12 17h8 M13 4.5h4v5h-4z M7 14.5h4v5H7z',check:'M5 12l4 4L19 6',circle:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',chevron:'M6 9l6 6 6-6',expiration:'M12 8v5l3 2 M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',damage:'M13 2L4 14h7l-1 8 10-12h-7z',quality:'M12 8v5m0 3v1 M12 3L2 21h20z',tasting:'M5 4h12v10a5 5 0 0 1-10 0V4m10 1h2a3 3 0 0 1 0 6h-2 M5 21h14',other_waste:'M5 12h1m5 0h1m5 0h1',camera:'M3 7h4l2-3h6l2 3h4v13H3z M12 10a3 3 0 1 0 0 6a3 3 0 1 0 0-6',stock:'M3 8l9-5 9 5-9 5z M3 8v9l9 5 9-5V8 M12 13v9'};const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',paths[name]||paths.other_waste);svg.append(path);return svg;}
function beginCloseLegacy(){if(sheet.closing_blocked){message(tr('closing_issue'),true);return;}if([...closing].some(([id,d])=>!valid(d.quantity,product(id))||Number(d.quantity)>stock(product(id)))){message(tr('invalid'),true);return;}
const waste=[...closing].filter(([,d])=>Number(d.quantity)>0),cards=[];let active=null,summary,bar,ready,live,countValues;
function openCard(card,focus=false){active=active===card&&!focus?null:card;for(const c of cards){const expanded=c===active;c.panel.hidden=!expanded;c.header.setAttribute('aria-expanded',String(expanded));}if(focus&&card){card.header.focus({preventScroll:true});card.header.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}}
function renderClosing(){const confirmed=cards.filter(c=>c.confirmed()).length,total=cards.length,remaining=total-confirmed;
countValues[0].textContent=String(total);countValues[1].textContent=format('closing_count',{confirmed,total});countValues[2].textContent=String(remaining);bar.max=total||1;bar.value=total?confirmed:1;
live.textContent=format('closing_progress_text',{confirmed,total,remaining});ready.hidden=remaining!==0;ready.textContent=sheet.can_confirm_empty_close?tr('empty_confirmation'):total?tr('closing_ready'):tr('no_waste');$('pd-dialog-progress').textContent=format('closing_remaining',{remaining});
const save=$('pd-dialog-save');save.disabled=remaining>0||sending||!!pending||!writable();delete save.dataset.baseDisabled;
for(const card of cards){const done=card.confirmed();card.node.classList.toggle('pc-confirmed',done);card.statusIcon.replaceChildren(closeIcon(done?'check':'circle'));card.status.textContent=tr(done?'closing_done':'closing_pending');card.headerSummary.hidden=!done;const label=sheet.waste_reasons.find(r=>r.key===card.draft.reason)?.label||'';card.headerSummary.textContent=label+' · '+format('closing_photo_count',{count:(card.draft.photo_ids||[]).length});const issue=card.issue();card.hint.textContent=issue||tr('closing_can_confirm');card.confirm.disabled=!!issue||sending||!!pending;delete card.confirm.dataset.baseDisabled;}
}
modal(tr(sheet.can_confirm_empty_close?'empty_close_title':'closing_title'),container=>{
summary=el('section',undefined,'pc-progress');summary.setAttribute('aria-label',tr('closing_progress'));const counts=el('div',undefined,'pc-counts');countValues=[];for(const key of ['closing_total','closing_confirmed','closing_left']){const item=el('div');const value=el('strong');item.append(el('span',tr(key)),value);counts.append(item);countValues.push(value);}bar=el('progress');bar.setAttribute('aria-label',tr('closing_progress'));live=el('p',undefined,'pd-sr-only');live.setAttribute('role','status');live.setAttribute('aria-live','polite');summary.append(counts,bar,live);ready=el('p',undefined,'pc-ready');ready.setAttribute('role','status');container.append(summary,ready);
const list=el('div',undefined,'pc-list');container.append(list);
for(const [id,draft]of waste){const p=product(id),node=el('section',undefined,'pc-card'),panel=el('div',undefined,'pc-card-panel'),statusIcon=el('span',undefined,'pc-status-icon'),status=el('span',undefined,'pc-status'),headerSummary=el('span',undefined,'pc-card-summary');panel.id='pc-panel-'+id;panel.hidden=true;node.dataset.closingCard=String(id);
const header=btn('',()=>openCard(card));header.className='pc-card-heading';header.id='pc-heading-'+id;header.setAttribute('aria-controls',panel.id);header.setAttribute('aria-expanded','false');panel.setAttribute('role','region');panel.setAttribute('aria-labelledby',header.id);
const title=el('span',undefined,'pc-card-title'),name=el('strong',p.name),meta=el('span',undefined,'pc-card-meta');meta.append(el('span',p.shelf_life_category,'pc-life'),el('span',String(Number(draft.quantity))+' '+unit(p),'pc-waste-amount'),status);title.append(name,meta,headerSummary);const arrow=el('span',undefined,'pc-arrow');arrow.append(closeIcon('chevron'));header.append(statusIcon,title,arrow);
const stockView=el('div',undefined,'pc-stock-preview');for(const [key,value]of [['closing_before',p.stock_quantity],['closing_after',difference(p.stock_quantity,draft.quantity)]]){const cell=el('div');cell.append(el('span',tr(key)),el('strong',String(Number(value))+' '+unit(p)));stockView.append(cell);}stockView.children[0].append(closeIcon('stock'));panel.append(productPhoto(p),stockView);
const reasonSection=el('section',undefined,'pc-reasons'),heading=el('div',undefined,'pc-step-title');heading.append(el('h3',tr('closing_step_reason')),el('span',tr('closing_required')));const reasons=el('div',undefined,'pc-reason-grid');reasons.setAttribute('role','group');reasons.setAttribute('aria-label',tr('reason'));reasonSection.append(heading,reasons);panel.append(reasonSection);
if(!draft.reason&&p.shelf_life_category==='SSL')draft.reason='expiration';draft.comment=null;
for(const item of sheet.waste_reasons){const tile=btn('',()=>{if(draft.reason!==item.key){draft.reason=item.key;draft.discard_confirmed=false;}updateReasons();renderClosing();});tile.className='pc-reason-tile';tile.dataset.closingReason=item.key;tile.append(closeIcon(item.key),el('span',item.label),el('span','✓','pc-tile-check'));reasons.append(tile);}
function updateReasons(){reasons.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.closingReason===draft.reason)));}updateReasons();
const photoSection=el('section',undefined,'pc-photos'),photoHeading=el('div',undefined,'pc-step-title');photoHeading.append(el('h3',tr('closing_step_photo')),el('span',tr('closing_required')));const camera=el('div',undefined,'pc-camera-icon');camera.append(closeIcon('camera'));photoSection.append(photoHeading,camera);panel.append(photoSection);wastePhotos(photoSection,p,draft,()=>{draft.discard_confirmed=false;renderClosing();});const photoText=photoSection.querySelector('.pd-waste-photos>p');if(photoText)photoText.textContent=tr('closing_photo_hint');const picker=photoSection.querySelectorAll('.pd-photo-picker');if(picker[1])picker[1].firstChild.textContent=tr('closing_choose_file');
const hint=el('p',undefined,'pc-confirm-hint');hint.setAttribute('role','status');const confirm=btn(format('closing_confirm_amount',{quantity:Number(draft.quantity),unit:unit(p)}),()=>{if(card.issue())return;draft.discard_confirmed=true;renderClosing();const index=cards.indexOf(card),next=cards.slice(index+1).find(c=>!c.confirmed())||cards.find(c=>c!==card&&!c.confirmed());if(next)openCard(next,true);else{active=null;for(const c of cards){c.panel.hidden=true;c.header.setAttribute('aria-expanded','false');}$('pd-dialog-save').focus({preventScroll:true});}});confirm.dataset.confirmDisposal='1';confirm.className='pc-confirm';
const card={node,panel,header,draft,statusIcon,status,headerSummary,hint,confirm,issue:()=>{if(!sheet.waste_reasons.some(r=>r.key===draft.reason))return tr('closing_need_reason');const entries=photoEntries.get(draft)||[];if(!entries.length)return tr('closing_need_photo');if(entries.some(e=>e.status==='loading'))return tr('photo_uploading');if(entries.some(e=>e.status==='error'))return tr('photo_failed');return photosReady(draft)?null:tr('closing_need_photo');},confirmed:()=>draft.discard_confirmed===true&&!card.issue()};panel.append(hint,confirm);node.append(header,panel);list.append(node);cards.push(card);
}
closingRender=renderClosing;document.body.classList.add('pd-modal-open');dialog.classList.add('pd-closing-dialog');dialog.setAttribute('aria-describedby','pd-dialog-description');$('pd-dialog-kicker').textContent=tr('closing_kicker');$('pd-dialog-kicker').hidden=false;$('pd-dialog-description').textContent=tr(sheet.can_confirm_empty_close?'empty_close_hint':'closing_description');$('pd-dialog-description').hidden=false;$('pd-dialog-progress').hidden=false;$('pd-dialog-back').hidden=false;$('pd-dialog-save').textContent=tr(sheet.can_confirm_empty_close?'empty_confirmation_button':sheet.late_closing?'late_close':'close');
renderClosing();const first=cards.find(c=>!c.confirmed());if(first){active=first;for(const c of cards){c.panel.hidden=c!==first;c.header.setAttribute('aria-expanded',String(c===first));}queueMicrotask(()=>{if(dialog.open)first.header.focus({preventScroll:true});});}
},async()=>{if(cards.some(c=>!c.confirmed()))throw Error(tr('confirm_each'));await write('close',[...closing].map(([id,d])=>({...pre(product(id)),...d,quantity:String(d.quantity)})));});}
function history(){
 const snapshot=sheet.closing;
 if(!snapshot){body.append(el('p',tr('history_empty')));return;}
 const headline=el('section',undefined,'pd-count-intro'),copy=el('div');
 copy.append(el('h2',tr('status_closed')),el('p',tr(snapshot.count_only?'reconciliation_pilot_saved':'closed_readonly')));
 headline.append(copy);body.append(headline);
 const groups=new Map(),totals={waste:{piece:0,kg:0},keep:{piece:0,kg:0}};
 for(const p of snapshot.lines){
  const waste=p.waste_quantity,keep=p.carryover_quantity;
  const key=p.sector_name||product(p.id_product)?.sector_name||tr('unassigned');
  const reference=product(p.id_product)||p,unitKey=weighted(reference)?'kg':'piece';
  if(!groups.has(key)){
   const section=el('section',undefined,'pd-stock-section');
   section.append(el('h3',key));groups.set(key,section);
  }
  const row=el('div',undefined,'pd-close-review-row');
  row.append(el('strong',p.name));
  if(snapshot.count_only)row.append(el('span',countQuantityText(p.counted_quantity??keep,reference)));
  else{
   totals.waste[unitKey]+=scale(waste)||0;totals.keep[unitKey]+=scale(keep)||0;
   row.append(el('span',tr('waste')+' · '+countQuantityText(waste,reference)),el('span',tr('keep')+' · '+countQuantityText(keep,reference)));
  }
  groups.get(key).append(row);
 }
 if(!snapshot.count_only){
  const summary=el('div',undefined,'pd-opening-facts');
  for(const [key,units] of Object.entries(totals)){
   const label=Object.entries(units).filter(([,n])=>n>0).map(([unitKey,n])=>countQuantityText(decimal(n),{unit:unitKey})).join(' · ');
   summary.append(quantitySummary(key,label||'0',key));
  }
  body.append(summary);
 }
 body.append(...groups.values());
}
function stockCheckGate(){
 const {products=[],token}=sheet.stock_check;
 const canCount=sheet.stock_check.can_count&&root.dataset.shift==='1'&&products.length>0;
 const intro=el('section',undefined,'pd-count-intro'),copy=el('div');
 const icon=el('img');
 icon.src=root.dataset.root+'/assets/vendors/bootstrap-icons/hash.svg';
 icon.alt='';
 intro.append(icon,copy);
 copy.append(el('h2',format('count_before_open',{total:products.length})),el('p',tr('count_explanation')));
 if(wizard()&&sheet.preparation_revision!==undefined&&sheet.can_prepare){
  const prepare=btn(tr('wizard_prepare'),()=>{page='prepare';render();body.scrollIntoView({block:'start'});});
  prepare.classList.add('pd-count-prepare');
  intro.append(prepare);
 }
 body.append(intro);
 if(!canCount)return;

 const key=productionDayKey()+':'+token;
 if(stockCountDraft?.key!==key){
  stockCountDraft={key,at:0,items:products.map(p=>({p,quantity:decimal(scale(p.in_stock)),confirmed:false}))};
 }
 const draft=stockCountDraft,{items,at}=draft,review=at===items.length;
 const active=items[at],layout=el('div',undefined,'pd-count-layout');
 const card=el('section',undefined,'pd-count-card'),list=el('section',undefined,'pd-count-list');
 list.id='pd-count-list';
 list.setAttribute('aria-label',tr('count_list'));
 const actions=el('div',undefined,'pd-count-actions');
 const previous=btn('',()=>move(at-1),at===0);
 previous.append(el('span',tr('close_walk_previous'),'pd-count-long-label'),el('span',tr('count_previous_short'),'pd-count-short-label'));
 previous.id='pd-count-back';
 const next=btn(review?tr('count_confirm'):'',confirm);
 if(!review)next.append(el('span',tr('count_next'),'pd-count-long-label'),el('span',tr('count_next_short'),'pd-count-short-label'));
 next.id='pd-count-next';
 next.classList.add('pd-primary');
 actions.append(previous,next);
 footer.append(actions);

 function move(position){
  draft.at=position;
  body.replaceChildren();
  footer.replaceChildren();
  stockCheckGate();
  $('pd-count-heading').focus();
  sizeFooter();
  lock();
 }

 async function confirm(){
  if(sending||loading||navigating||pending||needsRefresh)return;
  if(review){
   if(items.every(({p,quantity,confirmed})=>confirmed&&valid(quantity,p))){
    await write('count',items.map(({p,quantity})=>countLine(p,quantity)),{confirmed_count:true,expected_check_token:token});
   }
   return;
  }
  if(!valid(active.quantity,active.p))return;
  active.confirmed=true;
  const nextUnconfirmed=items.findIndex((item,i)=>i>at&&!item.confirmed);
  const firstUnconfirmed=items.findIndex(item=>!item.confirmed);
  move(nextUnconfirmed>=0?nextUnconfirmed:firstUnconfirmed>=0?firstUnconfirmed:items.length);
 }

 const groups=new Map(),progress=el('progress'),progressText=el('strong');
 progress.max=items.length;
 progress.setAttribute('aria-labelledby','pd-count-progress');
 progressText.id='pd-count-progress';
 progressText.setAttribute('aria-live','polite');
 list.append(progressText,progress);
 const rows=items.map(({p},i)=>{
  const sector=p.sector_name||tr('unassigned');
  if(!groups.has(sector)){
   const group=el('div',undefined,'pd-count-list-group');
   group.append(el('h3',sector));
   groups.set(sector,group);
   list.append(group);
  }
  const row=btn('',()=>move(i)),text=el('span'),count=el('span');
  row.dataset.countEdit=String(p.id_product);
  if(i===at)row.setAttribute('aria-current','step');
  text.append(el('strong',p.name),el('small',tr('count_system')+' · '+countQuantityText(p.in_stock,p)));
  row.append(text,count);
  groups.get(sector).append(row);
  return count;
 });
 function update(){
  const done=items.filter(item=>item.confirmed).length;
  progress.value=done;
  progressText.textContent=format('count_progress',{done,total:items.length});
  for(const [i,item] of items.entries()){
   const count=rows[i];
   const text=valid(item.quantity,item.p)?countQuantityText(item.quantity,item.p):'';
   count.textContent=item.confirmed?countQuantityText(item.quantity,item.p):i===at&&text!==countQuantityText(item.p.in_stock,item.p)?text:'';
   count.classList.toggle('pd-count-verified',item.confirmed);
   if(item.confirmed)count.append(el('span',' · '+tr('closing_done'),'pd-sr-only'));
  }
  const good=review?done===items.length:valid(active.quantity,active.p);
  next.dataset.baseDisabled=good?'0':'1';
  next.disabled=!good||sending||loading||navigating||!!pending||needsRefresh;
 }

 const heading=el('h2',review?tr('count_summary'):active.p.name);
 heading.id='pd-count-heading';
 card.setAttribute('aria-labelledby',heading.id);
 heading.tabIndex=-1;
 if(review){
  card.append(heading,el('p',tr('count_confirmation')));
 }else{
  const {p}=active,toolbar=el('div',undefined,'pd-count-card-toolbar');
  const listButton=btn(tr('count_list'),()=>{
   const expanded=layout.classList.toggle('pd-count-list-open');
   listButton.setAttribute('aria-expanded',String(expanded));
   if(expanded)list.querySelector('[aria-current=step]')?.focus();
  });
  listButton.setAttribute('aria-expanded','false');
  listButton.setAttribute('aria-controls',list.id);
  toolbar.append(el('span',format('count_position',{position:at+1,total:items.length})),listButton);
  const meta=[p.sector_name,p.category_name,p.shelf_life_category].filter(Boolean);
  const input=countInput(active.quantity,p),label=el('label',tr('count_actual')),labels=el('div',undefined,'pd-count-labels');
  input.dataset.countProduct=String(p.id_product);
  label.htmlFor=input.id;
  const validation=countValidation();
  input.setAttribute('aria-describedby',validation.id);
  labels.append(label,el('span',tr('count_system')+' · '+countQuantityText(p.in_stock,p)));
  const diff=el('div',undefined,'pd-count-difference'),value=el('strong');
  diff.setAttribute('aria-live','polite');
  diff.append(el('span',tr('count_difference')),value);
  const updateDifference=()=>{
   const good=valid(active.quantity,p),delta=good?scale(active.quantity)-scale(p.in_stock):0;
   value.textContent=good?(delta>0?'+':delta<0?'−':'')+countQuantityText(decimal(Math.abs(delta)),p):'—';
   diff.dataset.changed=String(delta!==0);
   validation.hidden=good;
   input.setAttribute('aria-invalid',String(!good));
   update();
  };
  input.addEventListener('input',()=>{active.quantity=input.value;active.confirmed=false;updateDifference();});
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();confirm();}});
  card.append(toolbar,heading);
  if(meta.length)card.append(el('p',meta.join(' · '),'pd-muted'));
  card.append(labels,countQuantityControl(input,p),validation,diff);
  updateDifference();
 }
 layout.classList.toggle('pd-count-review',review);
 layout.append(card,list);
 body.append(layout);
 update();
}

function openingBlockerView(){const blocker=sheet.opening_blocker,panel=el('section',undefined,'pd-entry-blocker');panel.setAttribute('role','alert');panel.append(el('h2',tr(blocker.reason==='previous_open'?'opening_blocked_title':'opening_status_title')),el('p',tr(blocker.reason==='previous_open'?'opening_blocked_hint':'opening_status_hint').replace('{date}',blocker.date)));body.append(panel);if(blocker.reason==='previous_open'){const go=btn(tr('opening_resolve').replace('{date}',blocker.date),()=>location.assign(root.dataset.root+'/production-day'));go.classList.add('pd-primary');footer.append(go);}else footer.append(btn(tr('retry'),()=>location.reload()));$('pd-status').textContent=tr('opening_blocked_status');}
function openingPreview(){
 const group=el('section',undefined,'pd-stock-section');
 group.append(el('h2',tr('wizard_carry_title')));
 for(const [id] of carryEntries()){
  const p=product(id),row=el('div',undefined,'pd-close-review-row');
  row.append(el('strong',p.name),el('span',countQuantityText(p.stock_quantity,p)));
  if(p.sector_name)row.append(el('small',p.sector_name));
  group.append(row);
 }
 body.append(group);footer.hidden=true;sizeFooter();
}
function render(){const workerHint=$('pd-worker-hint');if(workerHint){workerHint.hidden=root.dataset.shift==='1'||sheet.status==='CLOSED';workerHint.textContent=tr(sheet.status==='NOT_OPEN'&&page!=='prepare'?'worker_hint':'shift');}if(eveningOpen()&&(page==='prepare'||page==='closing')){eveningStep=page==='prepare'?2:Math.min(eveningReached,3);page='evening';}if(overdue())page=eveningOpen()?'evening':'closing';const activeDate=$('pd-business-date');if(activeDate){activeDate.textContent=businessDateLabel(sheet.date);activeDate.dateTime=sheet.date;}resetHelp();const checkGate=sheet.stock_check?.required&&sheet.stock_check.can_count&&!sheet.can_confirm_empty_close;if(!checkGate)stockCountDraft=null;root.classList.toggle('pd-inline-count',page!=='prepare'&&!!checkGate&&sheet.opening_blocker?.reason!=='previous_open');root.classList.toggle('pd-entry-blocked',page!=='prepare'&&(!!sheet.opening_blocker||!!checkGate));root.classList.toggle('pd-independent-preparation',sheet.preparation_revision!==undefined);root.classList.toggle('pd-wizard',wizard());root.classList.toggle('pd-moments-mode',wizard()&&sheet.preparation_revision!==undefined);root.dataset.wizardView=wizard()?(page==='prepare'?'prepare':sheet.status==='NOT_OPEN'?['carry','night','production','review'][openingStep]:page==='evening'?['evening-rest','evening-waste','evening-trays','evening-close'][eveningStep]:page):'';if(wizard())wizardNavigation();addProductAction=null;body.before(notice);body.replaceChildren();footer.replaceChildren();$('pd-status').textContent=tr(sheet.status==='OPEN'?'status_open':sheet.status==='CLOSED'?'status_closed':'status_not_open');root.querySelectorAll('[data-page]').forEach(b=>{b.disabled=sheet.late_closing?b.dataset.page!=='closing':sheet.status==='NOT_OPEN'&&b.dataset.page!=='opening';if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');delete b.dataset.baseDisabled;});if(page!=='prepare'&&checkGate&&sheet.opening_blocker?.reason!=='previous_open'){stockCheckGate();footer.hidden=false;sizeFooter();if(pending)retryNotice();if(sending||loading||navigating||pending)lock();return;}if(page!=='prepare'&&sheet.opening_blocker){openingBlockerView();footer.hidden=false;sizeFooter();if(pending)retryNotice();if(sending||loading||navigating||pending)lock();return;}if(page==='opening'&&sheet.status==='NOT_OPEN'&&root.dataset.shift!=='1'&&wizard()){openingPreview();return;}if(sheet.production_issue&&sheet.status!=='CLOSED'&&page!=='closing'&&page!=='prepare'){const issue=el('section',undefined,'pd-recovery-notice');issue.setAttribute('role','status');issue.append(el('p',tr(sheet.can_confirm_empty_close?'empty_close_hint':'closing_issue')));if(sheet.can_confirm_empty_close)issue.append(btn(tr('empty_close'),()=>{page='closing';render();},!writable()));body.append(issue);}if(sheet.scope_conflict)body.append(el('p',tr('scope_conflict'),'pd-warning'));({opening:openingView,stock:stockView,prepare:preparationView,closing:closingView,evening:eveningView}[page]||openingView)();if(momentStepRow&&!momentStepRow.isConnected)root.querySelector('.pd-moment-nav')?.append(momentStepRow);footer.hidden=false;footerActions();sizeFooter();if(pending)retryNotice();if(sending||loading||navigating||pending)lock();}
const help=$('pd-help');document.addEventListener('click',e=>{if(help?.open&&!help.contains(e.target))help.open=false;});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&help?.open&&!dialog.open){help.open=false;help.querySelector('summary').focus();e.preventDefault();}});
root.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{page=b.dataset.page;render();});
root.addEventListener('focusin',event=>{const input=event.target;if(input instanceof HTMLInputElement&&input.type==='number'&&!input.disabled&&!input.readOnly){const original=input.value;input.select();requestAnimationFrame(()=>{if(document.activeElement===input&&input.value===original)input.select();});}});
root.addEventListener('click',event=>{const input=event.target;if(input instanceof HTMLInputElement&&input.type==='number'&&!input.disabled&&!input.readOnly)input.select();});
defaults();restoreMorning(storedMorning());keepMorning();restoreEvening(storedEvening());addEventListener('pagehide',keepMorning);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')keepMorning();});try{const saved=JSON.parse(sessionStorage.getItem(storageKey));if(saved?.payload?.date===sheet.date&&['open','adjust','close','prepare','prepare_add','close_draft','count','stock_count'].includes(saved.operation))pending=saved;}catch(_){}if(sheet.status==='NOT_OPEN'&&page!=='prepare')page='opening';render();
// « Ajouter en production » (accueil) : ?view=stock&add=1 ouvre une fois le tiroir « Cuisson ».
{const url=new URL(location.href);if(url.searchParams.get('add')==='1'){url.searchParams.delete('add');window.history.replaceState(window.history.state,'',url);if(page==='stock'&&$('pd-day-bake')&&!$('pd-day-bake').disabled)dayBake();}}
setInterval(dayAutoRead,300000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-sheetReadAt.getTime()>=300000)dayAutoRead();});
})();
