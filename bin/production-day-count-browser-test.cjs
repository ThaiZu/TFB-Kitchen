const reviewCarry=require('./helpers/carry-review.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-day-mvp'),kitchen=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,initial=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;try{for(const width of [1024,768,390]){
let sheet={...structuredClone(initial),wizard_version:2,absence_reasons:['missing_ingredients','equipment_failure','not_ready','other'],opening_blocker:{date:initial.date,reason:'inventory_status'},read_only:true},counted=false,failCount=width===390,failRead=false;const writes=[],applied=new Map(),errors=[],today=initial.date,other=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);
sheet.stock_check={required:true,can_count:true,token:'a'.repeat(64),products:[sheet.products.find(p=>p.id_product===2),sheet.products.find(p=>p.id_product===6)]};
const page=await browser.newPage({viewport:{width,height:1000},isMobile:width<1000,hasTouch:width<1000});page.on('pageerror',e=>errors.push(e.message));const delay=ms=>new Promise(r=>setTimeout(r,ms));
await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url()),p=url.pathname,date=url.searchParams.get('date')||today;if(p.startsWith('/kitchen/assets/')){const f=path.join(kitchen,'public',p.slice('/kitchen/'.length));return route.fulfill({contentType:p.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}if(p.startsWith('/kitchen/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
if(p==='/kitchen/production-day/data'){await delay(600);if(failRead){failRead=false;return route.fulfill({status:503,json:{success:false}});}return route.fulfill({json:{success:true,data:sheet}});}
if(req.method()==='POST'){const input=req.postDataJSON(),op=p.split('/').pop();writes.push({op,input});await delay(450);if(applied.has(input.request_id))return route.fulfill({json:applied.get(input.request_id)});if(op==='count'){assert.equal(input.confirmed_count,true);assert.equal(input.expected_check_token,'a'.repeat(64));if(failCount){failCount=false;return route.fulfill({status:503,json:{success:false}});}for(const line of input.lines){const product=sheet.products.find(p=>p.id_product===line.id_product);product.stock_quantity=product.in_stock=Number(line.quantity).toFixed(4);product.last_movement_id=String(Number(product.last_movement_id)+1);product.default_opening=Number(line.quantity)>0||product.is_mandatory_assortment;}counted=true;sheet.stock_check={required:false,can_count:false,products:[],token:'b'.repeat(64)};sheet.opening_blocker=null;sheet.read_only=false;}
else if(op==='open'){sheet.status='OPEN';sheet.revision=1;sheet.default_view='stock';sheet.opening={lines:input.lines.map(l=>({...l,name:sheet.products.find(p=>p.id_product===l.id_product).name,opening_quantity:l.quantity,previous_quantity:l.expected_stock,produced_quantity:'0'}))};if(width===768)failRead=true;}
else if(op==='close'){sheet.status='CLOSED';sheet.read_only=true;sheet.default_view='closing';sheet.closing={lines:[]};}else throw Error(op);const result={success:true,data:{status:sheet.status,revision:sheet.revision}};applied.set(input.request_id,result);return route.fulfill({json:result});}
if(date!==today)await delay(500);const data=date===today?sheet:{...sheet,date,status:'CLOSED',read_only:true,default_view:'closing',closing:{lines:[]}};return route.fulfill({contentType:'text/html',body:fixture.replace(/(name="date" type="date" value=")[^"]*/,(_,prefix)=>prefix+data.date).replace('data-view="opening"','data-view="'+(data.default_view||'opening')+'"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,(_,a,b)=>a+JSON.stringify(data).replace(/</g,'\\u003c')+b)});
});
await page.goto('http://kitchen.test/kitchen/production-day?date='+today);
assert.equal(await page.locator('[data-count-product]').count(),1);
assert.equal(await page.locator('dialog[open], .pd-count-card .kp-portion-editor').count(),0);
while(await page.locator('[data-count-product]').count()){
 const input=page.locator('[data-count-product]'),id=await input.getAttribute('data-count-product');
 await input.fill(id==='2'?'3':'1.125');
 await page.locator('#pd-count-next').click();
}
assert.equal(writes.length,0,'Per-product confirmations do not write inventory');
await page.screenshot({path:path.join(dir,'stock-count-'+width+'.png')});
let readStarted=page.waitForRequest(r=>new URL(r.url()).pathname==='/kitchen/production-day/data');
await page.locator('#pd-count-next').click();
assert.equal(await page.locator('#pd-count-next').isDisabled(),true);
assert.equal(await page.locator('#pd-count-next').getAttribute('aria-busy'),'true');
await page.locator('#pd-count-next').evaluate(button=>button.dispatchEvent(new Event('click')));
if(width===390){
 await page.waitForSelector('#pd-footer [data-retry]');
 assert.equal(await page.locator('#pd-footer button').count(),1,'Nothing else to press while the request waits');
 assert.equal(await page.locator('[data-count-edit]:not(:disabled)').count(),0);
 assert.equal(await page.locator('#pd-busy-status').isVisible(),false);
 const requestId=writes.at(-1).input.request_id;
 await page.locator('#pd-footer [data-retry]').click();
 await readStarted;
 await page.waitForSelector('[data-carry-card]');
 assert.equal(writes.at(-1).input.request_id,requestId);
}else{
 await readStarted;
 assert.equal(await page.locator('.pd-count-review').isVisible(),true,'The inline count remains visible until refreshed');
 assert.equal(await page.locator('#pd-count-next').isDisabled(),true);
 await page.waitForSelector('.pd-inline-count',{state:'hidden'});
}
assert.equal(counted,true);assert.equal(applied.size,1);assert.equal(writes.filter(w=>w.op==='count').length,width===390?2:1);assert.equal(Number(sheet.products.find(p=>p.id_product===2).stock_quantity),3);checks+=7;
await reviewCarry(page);await page.locator('#pd-wizard-next').click();const openResponse=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/production-day/open'));await page.locator('#pd-wizard-next').click();assert.equal(await page.locator('#pd-wizard-next').isDisabled(),true);assert.equal(await page.locator('#pd-wizard-next').getAttribute('aria-busy'),'true');await page.locator('#pd-wizard-next').evaluate(n=>n.dispatchEvent(new Event('click',{bubbles:true})));await openResponse;
if(width===768){await page.waitForSelector('#pd-reload');assert.equal(await page.locator('#pd-wizard-next').isDisabled(),true);assert.equal(writes.filter(w=>w.op==='open').length,1);await page.locator('#pd-reload').click();assert.equal(await page.locator('#pd-reload').getAttribute('aria-busy'),'true');}
await page.waitForFunction(()=>document.getElementById('pd-status').textContent==='Dzień otwarty');assert.equal(writes.filter(w=>w.op==='open').length,1);checks+=4;
// Normal close also retains its modal through POST and the following read.
for(const product of sheet.products){product.stock_quantity=product.in_stock='0.0000';}await page.reload();await (async()=>{const step=page.locator('[data-wizard-step="5"]');/* steps of another moment are hidden: its moment first */if(await step.isHidden())await page.locator('[data-wizard-moment="evening"]').click();await step.click();})();await page.getByRole('button',{name:'Przejdź do zamknięcia',exact:true}).click();await page.locator('#pd-footer').getByRole('button',{name:'Zamknij dzień',exact:true}).click();readStarted=page.waitForRequest(r=>new URL(r.url()).pathname==='/kitchen/production-day/data');await page.locator('#pd-dialog-save').click();assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);assert.equal(await page.locator('#pd-dialog-save').getAttribute('aria-busy'),'true');await readStarted;assert.equal(await page.locator('dialog[open]').count(),1);await page.waitForSelector('dialog[open]',{state:'hidden'});assert.equal(writes.filter(w=>w.op==='close').length,1);checks+=3;
assert.equal(await page.locator('input[type=date], .pd-date-form').count(),0);assert.equal(await page.locator('#pd-business-date').getAttribute('datetime'),today);checks+=2;await page.close();}
console.log('Kitchen stock count/feedback: '+checks+' checks PASS (3 layouts, count, double submit, delayed reads, retries, fixed business date and retries).');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
