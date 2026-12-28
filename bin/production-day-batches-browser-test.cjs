const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-day-mvp'),root=path.resolve(__dirname,'..');const fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;try{for(const width of [1024,768,390]){
const sheet=structuredClone(seed),base=sheet.products[0];Object.assign(sheet,{wizard_version:2,status:'OPEN',default_view:'stock',read_only:false,late_closing:false,opening_blocker:null,stock_check:null,scope_conflict:false,overview_only:false,production_issue:null});sheet.products=[
{...base,id_product:101,name:'Croissant PDM',category_id:10,category_name:'Viennoiserie',shelf_life_category:'SSL',has_active_availability_period:true,stock_quantity:'5',in_stock:'5',is_active:1,sale_enabled:1,is_piece_based:1,is_divisible:0,unit:'piece',is_pdm:true,is_prepared_before_sales:false},
{...base,id_product:102,name:'Dough PDM',category_id:20,category_name:'Dough',shelf_life_category:'MSL',has_active_availability_period:true,stock_quantity:'2',in_stock:'2',is_active:1,sale_enabled:1,is_piece_based:0,is_divisible:1,unit:'kg',is_pdm:true,is_prepared_before_sales:false},
{...base,id_product:103,name:'Other preparation',is_pdm:false,is_prepared_before_sales:true},
{...base,id_product:104,name:'Inactive PDM',is_active:0,is_pdm:true,is_prepared_before_sales:false},
{...base,id_product:105,name:'Earlier seasonal preparation',category_id:30,category_name:'Seasonal',shelf_life_category:'SSL',has_active_availability_period:false,is_pdm:true}];sheet.preparation_products=structuredClone(sheet.products);sheet.preparation={target_date:'2026-11-03',lines:[{id_product:101,quantity:'20.0000'},{id_product:105,quantity:'7.0000'}]};const stock=sheet.products.map(p=>p.stock_quantity),posts=[],replays=new Map(),errors=[];let lose=true,applied=0;
const page=await browser.newPage({viewport:{width,height:1000},isMobile:width<1000,hasTouch:width<1000});page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
if(url.pathname.startsWith('/kitchen/assets/')){const f=path.join(root,'public',url.pathname.slice('/kitchen/'.length));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
if(url.pathname==='/kitchen/production-day/data'){await new Promise(r=>setTimeout(r,350));return route.fulfill({json:{success:true,data:sheet}});}
if(url.pathname.startsWith('/kitchen/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
if(req.method()==='POST'){assert.ok(url.pathname.endsWith('/prepare_add'));const data=req.postDataJSON();posts.push(data);await new Promise(r=>setTimeout(r,350));if(!replays.has(data.request_id)){assert.equal(data.expected_revision,sheet.revision);for(const line of data.lines){assert.ok([101,102].includes(line.id_product));let old=sheet.preparation.lines.find(l=>l.id_product===line.id_product);if(!old){old={id_product:line.id_product,quantity:'0'};sheet.preparation.lines.push(old);}old.quantity=(Number(old.quantity)+Number(line.quantity)).toFixed(4);}sheet.revision++;applied++;replays.set(data.request_id,{success:true,data:{status:'OPEN',revision:sheet.revision}});}if(lose){lose=false;return route.abort('failed');}return route.fulfill({json:replays.get(data.request_id)});}
return route.fulfill({contentType:'text/html',body:fixture.replace('data-view="opening"','data-view="stock"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,(_,a,b)=>a+JSON.stringify(sheet)+b)});
});
await page.goto('http://kitchen.test/kitchen/production-day');
/* Tomorrow's preparation sits in the evening (step 5): the day screen no longer carries its button */const prep=async()=>{if(!await page.locator('#pd-preparation-batch').count()){const step=page.locator('[data-wizard-step="5"]');if(await step.isHidden())await page.locator('[data-wizard-moment="evening"]').click();await step.click();}prepStep=await page.locator('[data-wizard-step][aria-current="step"]').getAttribute('data-wizard-step');await page.locator('#pd-preparation-batch').click();};let prepStep=null;
await prep();
const picker=page.locator('.pd-batch-picker'),filter=code=>picker.locator('[data-add-shelf-life="'+code+'"]');
assert.equal(await filter('SSL').getAttribute('aria-pressed'),'true');
assert.equal(await picker.locator('select,input').count(),0);
assert.deepEqual(await picker.locator('[data-add-category]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addCategory)),['10']);
assert.equal(await page.locator('[data-batch-product]').count(),2,'Previously recorded preparation remains visible');
assert.equal(await page.locator('[data-batch-quantity="105"]').count(),0,'An out-of-season product cannot get another batch');
assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
await page.screenshot({path:path.join(dir,'preparation-picker-'+width+'.png')});
await picker.locator('[data-add-category="10"]').click();
assert.deepEqual(await picker.locator('[data-add-product]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addProduct)),['101']);
await picker.locator('button').first().click();
assert.equal(await filter('SSL').getAttribute('aria-pressed'),'true');
await filter('LSL').click();
assert.equal(await picker.locator('[data-add-category]').count(),0);
await filter('MSL').click();
await picker.locator('[data-add-category="20"]').click();
await picker.locator('[data-add-product="102"]').click();
assert.equal(await page.locator('[data-batch-quantity="102"]').isVisible(),true);
assert.equal(await page.locator('[data-batch-quantity="102"]').evaluate(input=>document.activeElement!==input),true);
await page.locator('[data-batch-quantity="102"]').fill('1.125');
await picker.locator('button').click();
assert.equal(await filter('MSL').getAttribute('aria-pressed'),'true');
await page.locator('[data-batch-quantity="101"]').fill('0.5');
assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true,'Piece products cannot use fractional quantities');
await page.locator('[data-batch-quantity="101"]').fill('15');
assert.ok((await page.locator('[data-batch-product="101"]').innerText()).includes('35'));
assert.equal(await page.locator('dialog .pd-quantity-control button').count(),12);checks+=15;
await page.locator('#pd-dialog-save').click();assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);assert.equal(await page.locator('#pd-dialog-save').getAttribute('aria-busy'),'true');await page.waitForSelector('#pd-footer [data-retry]');assert.equal(applied,1);assert.equal(await page.locator('#pd-footer button').count(),1,'« Try again » is the only button of the footer');assert.equal(await page.locator('#pd-footer .k-msg.is-error, #pd-footer .k-message').first().isVisible(),true);await page.reload();await page.locator('#pd-footer [data-retry]').click();await page.waitForFunction(()=>document.getElementById('production-day').getAttribute('aria-busy')!=='true'&&!document.querySelector('#pd-footer [data-retry]'));assert.equal(applied,1,'Retry adds the batch once');assert.equal(posts[0].request_id,posts[1].request_id);assert.equal(await page.locator('[data-wizard-step][aria-current="step"]').getAttribute('data-wizard-step'),prepStep,'The batch returns to tomorrow’s preparation, where it was opened');assert.equal(await page.locator('#pd-preparation-batch').count(),1);checks+=8;
await prep();assert.equal(await page.locator('[data-batch-product]').count(),3);await page.locator('[data-batch-product="101"] [data-quantity-delta="5"]').click();await page.locator('#pd-dialog-save').click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.equal(applied,2);assert.equal(sheet.preparation.lines.find(l=>l.id_product===101).quantity,'40.0000');assert.equal(sheet.preparation.lines.find(l=>l.id_product===102).quantity,'1.1250');checks+=4;
await prep();assert.equal(await filter('SSL').getAttribute('aria-pressed'),'true');await page.locator('[data-batch-quantity="101"]').fill('99');const saveBox=await page.locator('#pd-dialog-save').boundingBox();assert.ok(saveBox.y>=0&&saveBox.y+saveBox.height<=1000,'Save stays visible while product list scrolls');await page.screenshot({path:path.join(dir,'preparation-batches-'+width+'.png')});await page.locator('#pd-dialog-cancel').click();assert.equal(applied,2,'Cancelled drafts are not recorded');await (async()=>{const step=page.locator('[data-wizard-step="4"]');/* steps of another moment are hidden: its moment first */if(await step.isHidden())await page.locator('[data-wizard-moment="evening"]').click();await step.click();})();for(const [id,quantity] of [[101,'40'],[102,'1,125']]){if(!await page.locator('[data-prepare-jump="'+id+'"]').isVisible())await page.getByRole('button',{name:'Lista',exact:true}).click();await page.locator('[data-prepare-jump="'+id+'"]').click();assert.equal(await page.locator('[data-preparation-product="'+id+'"]').inputValue(),quantity,'Tomorrow’s trays hold every batch recorded');}assert.deepEqual(sheet.products.map(p=>p.stock_quantity),stock,'No ready stock is increased');assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks+=6;await page.close();}
console.log('Preparation batches browser: '+checks+' checks PASS (three layouts, shelf life, active periods, PDM filter, totals, weights, retry once, no stock changes, cancel and step five).');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
