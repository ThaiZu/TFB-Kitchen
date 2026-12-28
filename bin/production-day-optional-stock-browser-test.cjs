const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||'/workspace/work/kitchen-layout',root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;try{for(const width of [1180,768,390]){
 const sheet=structuredClone(seed),base=sheet.products[0];Object.assign(sheet,{status:'OPEN',wizard_version:2,preparation_revision:0,default_view:'stock',read_only:false,opening_blocker:null,stock_check:null,production_issue:null,late_closing:false,scope_conflict:false,overview_only:false});
 sheet.products=[{...base,id_product:93,name:'Daily pastry',production_planning_enabled:1,in_stock:'4',stock_quantity:'4',unit:'piece',is_piece_based:1,is_divisible:0,supported:true}];
 sheet.stock_products=[{...sheet.products[0],id_product:92,name:'Canned drink',production_planning_enabled:0,in_stock:'12',stock_quantity:'12'},{...sheet.products[0],id_product:94,name:'Zero drink',production_planning_enabled:0,in_stock:'0',stock_quantity:'0'},...['Bottled water','Coffee cup','Napkins'].map((name,i)=>({...sheet.products[0],id_product:95+i,name,production_planning_enabled:0,in_stock:'1',stock_quantity:'1'}))];
 sheet.stock_products[0].webshop_image={url:'https://images.example/optional-drink.svg'};sheet.products.push({...sheet.stock_products[0],default_opening:true});
 const writes=[],errors=[],applied=new Set();let loseResponse=null;const page=await browser.newPage({viewport:{width,height:950},isMobile:width<1000,hasTouch:width<1000});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url()),p=url.pathname;if(url.hostname==='images.example')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#e9d6b3"/></svg>'});
 if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
 if(req.method()==='POST'){
  assert.ok(p.endsWith('/stock_count'));
  const input=req.postDataJSON();
  writes.push(input);
  await new Promise(r=>setTimeout(r,250));
  const failure=loseResponse;
  loseResponse=null;
  if(failure==='before')return route.abort('failed');
  if(!applied.has(input.request_id)){
   const item=sheet.stock_products.find(p=>p.id_product===input.lines[0].id_product);
   item.in_stock=item.stock_quantity=input.lines[0].quantity;
   sheet.revision++;
   applied.add(input.request_id);
  }
  if(failure==='after')return route.abort('failed');
  return route.fulfill({json:{success:true,data:sheet}});
 }
 if(p.endsWith('/data'))return route.fulfill({json:{success:true,data:sheet}});if(p.endsWith('/windows'))return route.fulfill({json:{success:true,data:{status:'not_configured',windows:[]}}});if(p.includes('/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
 return route.fulfill({contentType:'text/html',body:fixture.replace('data-view="opening"','data-view="'+(sheet.status==='NOT_OPEN'?'opening':'stock')+'"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,'$1'+JSON.stringify(sheet)+'$2')});});
 await page.goto('http://kitchen.test/kitchen/production-day');assert.equal(await page.locator('[data-stock-product="93"]').count(),1);assert.equal(await page.locator('[data-stock-product="92"]').count(),0);checks+=2;
 await page.locator('#pd-optional-stock-count').click();assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);assert.equal(await page.locator('[data-adjust-mode], [data-waste-photo-input]').count(),0);checks+=2;
 const drawer=page.locator('#pd-dialog.pd-day-drawer'),search=drawer.getByRole('searchbox'),tile=name=>drawer.locator('[data-day-product]').filter({hasText:name});
 const choose=async name=>{if(!await tile(name).count()){await drawer.locator('[data-day-other]').click();await drawer.locator('[data-day-pick]').filter({hasText:name}).click();}else await tile(name).click();assert.equal(await tile(name).getAttribute('aria-pressed'),'true');};
 assert.equal(await drawer.locator('[data-day-product]').count(),3,'Three products as tiles');
 assert.equal(await drawer.locator('[aria-pressed="true"], input').count(),0,'No product is chosen for the employee');
 await drawer.locator('[data-day-other]').click();
 await search.fill('x-no-product');
 assert.equal(await drawer.locator('[data-day-pick]').count(),0);
 await search.fill('Canned');
 assert.equal(await drawer.locator('[data-day-pick]').count(),1);
 await drawer.locator('[data-day-pick="92"]').click();
 assert.equal(await tile('Canned drink').getAttribute('aria-pressed'),'true');
 const input=page.locator('[data-day-quantity="count"]');
 assert.equal(await input.inputValue(),'12');
 await input.fill('8');
 assert.match(await drawer.locator('[data-day-result] span').innerText(),/12/);
 assert.match(await drawer.locator('[data-day-result] strong').innerText(),/8/);
 const bounds=await drawer.boundingBox();
 assert.ok(Math.abs(width-bounds.x-bounds.width)<2);
 await drawer.screenshot({path:path.join(dir,'optional-count-drawer-'+width+'.png')});
 const response=page.waitForResponse(r=>r.url().endsWith('/stock_count'));
 await page.locator('#pd-dialog-save').click();
 assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
 assert.equal(await page.locator('#pd-dialog-save').getAttribute('aria-busy'),'true');
 await response;
 await page.waitForSelector('dialog[open]',{state:'hidden'});
 checks+=11;
 assert.equal(writes.length,1);assert.deepEqual(writes[0].lines[0],{id_product:92,quantity:'8',expected_stock:'12',expected_initialized_at:sheet.stock_products[0].inventory_initialized_at,expected_movement_id:String(sheet.stock_products[0].last_movement_id)});assert.equal(sheet.products[0].in_stock,'4');assert.equal(await page.locator('[data-stock-product="92"]').count(),0);checks+=4;
 for(const failure of ['before','after']){
  const previous=sheet.stock_products[0].in_stock,quantity=failure==='before'?'9':'10';
  loseResponse=failure;
  await page.locator('#pd-optional-stock-count').click();
  await choose('Canned drink');
  await input.fill(quantity);
  const requestCount=writes.length,appliedCount=applied.size,retry=page.locator('[data-retry]');
  await page.locator('#pd-dialog-save').click();
  await drawer.locator('#pd-dialog-save[data-retry]').waitFor();
  assert.equal(await input.inputValue(),quantity,'What was typed stays in the drawer');
  assert.equal(sheet.stock_products[0].in_stock,failure==='before'?previous:quantity);
  await page.reload();
  await retry.waitFor();
  assert.equal(await page.locator('#pd-optional-stock-count').isDisabled(),true);
  const acknowledged=page.waitForResponse(r=>r.url().endsWith('/stock_count'));
  await retry.click();
  assert.equal((await acknowledged).status(),200);
  await retry.waitFor({state:'hidden'});
  assert.equal(writes.length,requestCount+2);
  assert.deepEqual(writes[requestCount+1],writes[requestCount]);
  assert.equal(applied.size,appliedCount+1);
  assert.equal(sheet.stock_products[0].in_stock,quantity);
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('kitchen-production-day:'))),false);
  checks+=9;
 }
 await page.locator('#pd-optional-stock-count').click();await choose('Zero drink');assert.equal(await input.inputValue(),'0');assert.equal(await page.locator('#pd-dialog-save').isEnabled(),true);await page.locator('#pd-dialog-cancel').click();checks+=2;
 await (async()=>{const step=page.locator('[data-wizard-step="4"]');/* steps of another moment are hidden: its moment first */if(await step.isHidden())await page.locator('[data-wizard-moment="evening"]').click();await step.click();})();assert.equal(await page.locator('[data-closing-product="92"],[data-closing-card="92"]').count(),0);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks+=3;
 sheet.status='NOT_OPEN';sheet.products[0].default_opening=true;await page.reload();assert.equal(await page.locator('[data-carry-card="93"]').count(),1);assert.equal(await page.locator('[data-opening-product="92"]').count(),0);assert.equal(await page.locator('#pd-optional-stock-count').count(),0);checks+=3;
 sheet.stock_check={required:true,can_count:true,token:'b'.repeat(64),products:[sheet.stock_products[0]]};sheet.read_only=true;await page.reload();assert.equal(await page.locator('[data-count-product="92"]').count(),1,'An explicitly required reconciliation product is not suppressed by its planning flag');checks++;await page.close();
}console.log('Optional non-production stock: '+checks+' checks PASS (separate catalogue, searchable count, zero stock, native audit payload, busy state, no production/waste).');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
