const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-day-mvp'),root=path.resolve(__dirname,'..');const fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;try{for(const width of [1024,768,390]){
const sheet=structuredClone(seed),base=sheet.products[0];Object.assign(sheet,{wizard_version:2,closing_wizard_version:1,preparation_revision:0,can_prepare:true,status:'OPEN',default_view:'stock',read_only:false,late_closing:false,opening_blocker:null,stock_check:null,production_issue:null,scope_conflict:false,overview_only:false,closing_drafts:[],preparation_log:[]});sheet.products=[{...base,id_product:101,name:'Croissant',shelf_life_category:'SSL',in_stock:'10.0000',stock_quantity:'10.0000',last_movement_id:'101',is_pdm:true,is_prepared_before_sales:false},{...base,id_product:102,name:'Cake',shelf_life_category:'MSL',in_stock:'4.0000',stock_quantity:'4.0000',last_movement_id:'102',is_pdm:false,is_prepared_before_sales:false},{...base,id_product:103,name:'Cola',shelf_life_category:'LSL',in_stock:'5.0000',stock_quantity:'5.0000',last_movement_id:'103',is_pdm:false,is_prepared_before_sales:false}];sheet.preparation_products=[structuredClone(sheet.products[0])];sheet.preparation={target_date:'2026-11-03',lines:[]};const originalStock=sheet.products.map(p=>p.in_stock),writes=[],replays=new Map(),errors=[];let loseDraft=true;/* The closing cards below are the older closing screen: the evening's four screens replace it when the API offers the preparation revision, so it is served here as an older API does, without it, opened on the closing. */let olderApi=false;const served=()=>olderApi?{...sheet,preparation_revision:undefined}:sheet;
const page=await browser.newPage({viewport:{width,height:1000},isMobile:width<1000,hasTouch:width<1000});page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
if(url.pathname.startsWith('/kitchen/assets/')){const f=path.join(root,'public',url.pathname.slice('/kitchen/'.length));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
if(url.pathname==='/kitchen/production-day/windows')return route.fulfill({json:{success:true,data:{status:'available',windows:[{key:'first',label:'≤ 10:00',current:true,average:{101:'8.0000',102:'3.0000',103:'1.0000'},remaining_average:{101:'4.0000'},projected_stock:{101:'6.0000',102:'1.0000',103:'4.0000'}},{key:'second',label:'10:00–13:00',current:false,average:{101:'5.0000'}}]}}});
if(url.pathname==='/kitchen/production-day/data'){await new Promise(r=>setTimeout(r,200));return route.fulfill({json:{success:true,data:served()}});}
if(url.pathname==='/kitchen/production-day/photos')return route.fulfill({json:{success:true,data:{id:req.postDataJSON().upload_id}}});
if(url.pathname.startsWith('/kitchen/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
if(req.method()==='POST'){const op=url.pathname.split('/').pop(),input=req.postDataJSON();assert.equal(input.closing_count_only,undefined);writes.push({op,input});await new Promise(r=>setTimeout(r,150));if(replays.has(input.request_id))return route.fulfill({json:replays.get(input.request_id)});
if(op==='close_draft'){const line=structuredClone(input.lines[0]),existing=sheet.closing_drafts.find(d=>d.id_product===line.id_product);assert.equal(line.draft_revision,existing?.draft_revision||0);delete line.draft_revision;assert.equal(line.reported_waste_quantity,undefined);const updated={id_product:line.id_product,draft_revision:(existing?.draft_revision||0)+1,line};if(existing)Object.assign(existing,updated);else sheet.closing_drafts.push(updated);}
else if(op==='close'){assert.equal(input.closing_draft_version,1);assert.equal(sheet.closing_drafts.length,sheet.products.length);for(const line of input.lines){const p=sheet.products.find(p=>p.id_product===line.id_product);p.in_stock=p.stock_quantity=(Number(p.in_stock)-Number(line.quantity)).toFixed(4);}sheet.status='CLOSED';sheet.read_only=true;sheet.revision++;}
else if(op==='prepare'||op==='prepare_add'){assert.equal(input.expected_preparation_revision,sheet.preparation_revision);assert.ok(['CLOSED','NOT_OPEN'].includes(sheet.status));sheet.preparation_revision++;for(const line of input.lines){let old=sheet.preparation.lines.find(l=>l.id_product===line.id_product);if(!old){old={id_product:line.id_product,quantity:'0'};sheet.preparation.lines.push(old);}old.quantity=(op==='prepare_add'?Number(old.quantity)+Number(line.quantity):Number(line.quantity)).toFixed(4);sheet.preparation_log.unshift({id_product:line.id_product,name:'Croissant',quantity:line.quantity,operation:op,id_employee:9,employee_name:'Ada',created_at_utc:'2026-11-02 18:01:00',unit:'piece'});}}
else throw Error('Unexpected '+op);const result={success:true,data:{status:sheet.status,revision:sheet.revision}};replays.set(input.request_id,result);if(op==='close_draft'&&loseDraft){loseDraft=false;return route.abort('failed');}return route.fulfill({json:result});}
return route.fulfill({contentType:'text/html',body:fixture.replace('data-view="opening"','data-view="'+(sheet.status==='CLOSED'||olderApi?'closing':'stock')+'"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,(_,a,b)=>a+JSON.stringify(served())+b)});
});
await page.goto('http://kitchen.test/kitchen/production-day');assert.equal(await page.locator('.app-tabbar-bar a[href$="/knowledge"]').count(),0);assert.ok((await page.locator('[data-wizard-step="4"]').innerText()).includes('Zamknięcie'));/* the mockup's short step names */assert.equal(await page.locator('[data-wizard-step="5"]').textContent(),'Blachy');/* Journée: 6 left at 10:00 as the API projects it, 5 sold until 13:00: the croissant lasts until closing, folded with the others */await page.waitForSelector('[data-day-show]');assert.equal(await page.locator('[data-stock-product="101"]').count(),0);await page.locator('[data-day-show]').click();assert.match(await page.locator('[data-stock-product="101"] .pd-day-caption').evaluate(n=>n.textContent),/^W witrynie 10: wystarczy do zamknięcia$/,"No sales read: the stock only");assert.equal(await page.locator('[data-stock-product="101"]').getAttribute('data-day-kind'),'ok');assert.equal(await page.evaluate(()=>document.activeElement?.dataset.dayShow),'1');checks+=5;
olderApi=true;await page.reload();await page.waitForSelector('[data-closing-card]');assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.locator('#pd-body table').count(),0);assert.equal(await page.locator('[data-closing-card]').count(),1);assert.equal(await page.locator('[data-walk-quantity="101"]').isEditable(),false);assert.equal(await page.locator('#pd-close-save').isDisabled(),true);checks+=5;
const stockSummary=page.locator('#pd-footer .pd-opening-facts');
const standardStockLabels=await stockSummary.locator('span').allTextContents();
const standardQuantityLabel=await page.locator('[data-closing-card] .pd-count-labels label').textContent();
const standardQuantityBounds=await page.locator('[data-walk-quantity="101"]').boundingBox();
await page.screenshot({path:path.join(dir,'walk-close-standard-'+width+'.png')});
const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=4;return c.toDataURL('image/png').split(',')[1];});await page.locator('[data-waste-photo-input="gallery"]').setInputFiles({name:'waste.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.waitForFunction(()=>document.querySelector('.pd-photo-item')?.textContent.includes('Zdjęcie zapisane'));await page.waitForFunction(()=>!document.getElementById('pd-close-save').disabled);await page.screenshot({path:path.join(dir,'walk-close-'+width+'.png')});await page.locator('#pd-close-save').click();assert.equal(await page.locator('#pd-close-save').isDisabled(),true);await page.waitForSelector('#pd-feedback button');await page.reload();await page.locator('#pd-feedback button').click();/* the page opens on the closing: wait for the replayed answer, not only for the next card */await page.waitForFunction(()=>!Object.keys(sessionStorage).some(k=>k.startsWith('kitchen-production-day:')));await page.waitForSelector('[data-walk-quantity="102"]');assert.equal(sheet.closing_drafts.length,1);assert.equal(writes.filter(w=>w.op==='close_draft').length,2);assert.deepEqual(sheet.products.map(p=>p.in_stock),originalStock);checks+=4;
await page.reload();await page.waitForSelector('[data-walk-quantity="102"]');assert.equal(await page.locator('[data-walk-quantity="102"]').inputValue(),'4');await page.locator('#pd-close-save').click();await page.waitForSelector('[data-walk-quantity="103"]');assert.equal(await page.locator('[data-walk-quantity="103"]').inputValue(),'5','LSL carries all current stock by default');assert.equal(await page.locator('.pd-stock-reason-badges').isVisible(),false);await page.locator('#pd-close-save').click();await page.waitForFunction(()=>document.getElementById('pd-close-save').textContent==='Zamknij dzień');checks+=3;
await page.locator('#pd-close-back').click();await page.waitForSelector('[data-walk-quantity="103"]');await page.locator('#pd-close-back').click();await page.waitForSelector('[data-walk-quantity="102"]');await page.locator('[data-walk-quantity="102"]').fill('3');await page.locator('[data-closing-reason="damage"]').click();await page.locator('[data-waste-photo-input="gallery"]').setInputFiles({name:'cake-waste.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.waitForFunction(()=>!document.getElementById('pd-close-save').disabled);await page.locator('#pd-close-save').click();await page.waitForSelector('[data-walk-quantity="103"]');await page.locator('#pd-close-save').click();await page.waitForFunction(()=>document.getElementById('pd-close-save').textContent==='Zamknij dzień');assert.equal(sheet.closing_drafts.length,3,'Editing does not create another draft row');await page.locator('#pd-close-save').click();await page.waitForFunction(()=>document.getElementById('pd-status').textContent==='Dzień zamknięty');assert.deepEqual(sheet.products.map(p=>p.in_stock),['0.0000','3.0000','5.0000']);checks+=2;
olderApi=false;await page.reload();assert.equal(await page.locator('[data-wizard-step="5"]').isEnabled(),true);await (async()=>{const step=page.locator('[data-wizard-step="5"]');/* steps of another moment are hidden: its moment first */if(await step.isHidden())await page.locator('[data-wizard-moment="evening"]').click();await step.click();})();await page.locator('[data-preparation-product="101"]').fill('20');await page.locator('#pd-wizard-next').click();await page.waitForFunction(()=>document.querySelector('.pd-preparation-log')?.textContent.includes('Ada'));assert.equal(sheet.status,'CLOSED');assert.equal(await page.locator('[data-wizard-step="5"]').getAttribute('aria-current'),'step');assert.ok((await page.locator('.pd-preparation-log').innerText()).includes('20'));assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks+=6;

const ssl={...sheet.products[0],in_stock:'10.0000',stock_quantity:'10.0000'};
const medium={...sheet.products[1],in_stock:'4.0000',stock_quantity:'4.0000',
    portions:[{id:7,label:'1/2',numerator:1,denominator:2}],stock_portions:[]};
const legacyPhoto='e'.repeat(32);
const legacyDraft=(p,quantity,extra={})=>({id_product:p.id_product,draft_revision:1,line:{count_only:true,
    id_product:p.id_product,quantity,expected_stock:p.in_stock,expected_initialized_at:p.inventory_initialized_at,
    expected_movement_id:p.last_movement_id,reason:null,photo_ids:[],discard_confirmed:true,...extra}});
Object.assign(sheet,{status:'OPEN',default_view:'stock',read_only:false,reconciliation_pilot:true,pilot_closing_waste_supported:true,
    closing_drafts:[legacyDraft(ssl,'0',{reported_waste_quantity:'10',reason:'expiration',photo_ids:[legacyPhoto]}),
        legacyDraft(medium,'1')],products:[ssl,medium]});
olderApi=true;await page.reload();
await page.waitForSelector('[data-closing-card]');

const sslInput=page.locator('[data-walk-quantity="101"]');
assert.deepEqual(await stockSummary.locator('span').allTextContents(),standardStockLabels);
assert.equal(await page.locator('[data-closing-card] .pd-count-labels label').textContent(),standardQuantityLabel);
assert.equal(await sslInput.inputValue(),'10');
assert.equal(await sslInput.isEditable(),false);
const sslBounds=await sslInput.boundingBox();
assert.ok(Math.abs(sslBounds.x-standardQuantityBounds.x)<=1);
assert.equal(sslBounds.width,standardQuantityBounds.width);
assert.equal(await page.locator('.pd-photo-item').count(),1,'Explicit legacy waste evidence is reused after confirmation');
assert.equal(await page.locator('#pd-close-save').isEnabled(),true);
await page.locator('#pd-close-save').click();
const mediumInput=page.locator('[data-walk-quantity="102"]');
await mediumInput.waitFor();
const sslDraft=writes.at(-1);
assert.equal(sslDraft.op,'close_draft');
assert.equal(sslDraft.input.lines[0].quantity,'10');
assert.equal(sslDraft.input.lines[0].draft_revision,1);
assert.deepEqual(sslDraft.input.lines[0].photo_ids,[legacyPhoto]);
assert.equal(await mediumInput.inputValue(),'4','A historic count alone is never taken as declared waste');
assert.equal(await mediumInput.getAttribute('max'),'4');
await mediumInput.fill('3');
assert.equal(await page.locator('.pd-photo-controls').isVisible(),true);
assert.equal(await page.locator('#pd-close-save').isDisabled(),true);
await page.locator('[data-portion-id="7"]').click();
await page.locator('.kp-portion-editor input:visible').fill('7');
assert.equal(await mediumInput.inputValue(),'3,5','The closing field shows the local decimal separator, like the opening cards');
await page.locator('[data-closing-reason="damage"]').click();
await page.locator('[data-waste-photo-input="gallery"]').setInputFiles({name:'cake-waste.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
await page.waitForFunction(()=>!document.getElementById('pd-close-save').disabled);
await page.locator('#pd-close-save').click();
await page.waitForFunction(()=>document.getElementById('pd-close-save').textContent==='Zamknij dzień');
assert.equal(writes.at(-1).input.lines[0].quantity,'0.5');
assert.equal(ssl.in_stock,'10.0000','Drafts do not change stock');
await page.locator('#pd-close-save').click();
await page.waitForFunction(()=>document.getElementById('pd-status').textContent==='Dzień zamknięty');
assert.equal(writes.at(-1).input.closing_count_only,undefined);
assert.equal(ssl.in_stock,'0.0000');
assert.equal(medium.in_stock,'3.5000');
assert.deepEqual(errors,[]);
checks+=25;

olderApi=false;sheet.status='NOT_OPEN';sheet.opening_blocker={reason:'previous_open',date:'2026-11-01'};sheet.products=[];sheet.read_only=true;await page.goto('http://kitchen.test/kitchen/production-day');assert.equal(await page.locator('[data-wizard-step="5"]').isDisabled(),true);assert.equal(await page.locator('[data-preparation-product]').count(),0);assert.equal(await page.locator('.pd-entry-blocker').isVisible(),true);checks+=3;await page.close();}
console.log('Workflow browser: '+checks+' checks PASS (reordered steps, bake columns, per-product draft replay/resume, full LSL carry, standard closing with legacy pilot fields and drafts, independent preparation).');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
