const {chromium}=require('playwright'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_DELIVERY_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-deliveries');
const choose=(page,id)=>page.locator(`#dlPallet [data-value="${id}"]`).click();
const read=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{
 for(const [width,height] of [[1024,768],[768,1024],[390,844],[1280,900]]){
  const page=await browser.newPage({viewport:{width,height}});let mode='success',writes=[],detailFixture='receive';const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),p=url.pathname;
   if(p.endsWith('/receive')&&request.method()==='POST'){
    writes.push(request.postDataJSON());
    if(mode==='mapping'&&writes.length===1)return route.fulfill({status:422,json:{success:false,reason:'DELIVERY_CATALOG_MAPPING_MISMATCH',errors:{unmapped_products:[{material_name:'Unknown <b>product</b>',supplier_sku:'UNKNOWN'}]}}});
    if(mode==='unknown')return route.fulfill({status:500,json:{success:false}});
    if(mode==='stale')return route.fulfill({status:409,json:{success:false,reason:'DELIVERY_SHIPMENT_UPDATED'}});
    if(mode==='shift')return route.fulfill({status:403,json:{success:false,reason:'KITCHEN_SHIFT_INVALID'}});
    return route.fulfill({json:{success:true,data:{success_insert_delivery:true,success_recalculate_costs:mode!=='costs',excluded_unmapped_products:mode==='mapping'?[{line_index:1}]:[]}}});
   }
   if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')));if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.fulfill({status:404,body:''});}
   if(p==='/kitchen/deliveries/40')return route.fulfill({contentType:'text/html',body:read(detailFixture)});
   if(p==='/kitchen/deliveries')return route.fulfill({contentType:'text/html',body:read('index')});
   return route.fulfill({json:[]});
  });
  await page.goto('http://kitchen.test/kitchen/deliveries');
  assert.equal(await page.locator('.dl-order:visible').count(),1);await page.locator('.dl-order:visible').click();await page.locator('.dl-line').first().waitFor();
  assert.equal(await page.locator('.dl-line').count(),2);assert.equal(await page.locator('.dl-line input').first().inputValue(),'2');checks+=3;
  assert.equal(await page.locator('.dl-line .k-step button').first().evaluate(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.width>=44;}),true);checks++;
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks++;
  assert.equal(await page.locator('.dl-ordered strong').first().textContent(),'3');assert.equal(await page.locator('output.dl-difference').first().textContent(),'\u22121');checks+=2;
  await page.locator('.dl-line input').first().fill('4');assert.equal(await page.locator('output.dl-difference').first().textContent(),'+1');
  await page.locator('.dl-line input').first().fill('2');assert.equal(await page.locator('output.dl-difference').first().textContent(),'\u22121');
  await page.locator('.dl-line input').first().fill('2.5');assert.equal(await page.locator('.dl-line input').first().evaluate(el=>el.validity.stepMismatch),true);checks+=3;
  await page.locator('#dlDate').fill('2026-11-03');await page.locator('#dlTime').fill('08:35');
  await page.locator('.dl-line input').first().fill('2');await page.locator('#dlSave').click();assert.equal(writes.length,0);
  // The window lists what differs, and nothing is sent before the second tap.
  assert.match(await page.locator('#dlConfirmTitle').textContent(),/^Przyjmij .*3$/);
  assert.deepEqual(await page.locator('#dlIssues li').evaluateAll(rows=>rows.map(row=>[...row.children].map(cell=>cell.textContent).slice(1))),[['2 z 3','\u22121'],['1 z 0','+1']]);
  assert.equal(await page.locator('#dlConfirm button').count(),2);
  assert.equal(await page.locator('#dlConfirm').evaluate(box=>{const [a,b]=[...box.querySelectorAll('button')].map(x=>x.getBoundingClientRect());return Math.abs(a.width-b.width)<1&&a.top===b.top;}),true);
  await page.locator('#dlCancel').click();assert.equal(writes.length,0);assert.equal(await page.locator('#dlConfirm').evaluate(e=>e.open),false);checks+=7;
  // Without a difference the row is quiet: ordered in grey, nothing in the last column.
  await page.locator('.dl-line input').first().fill('3');assert.equal(await page.locator('output.dl-difference').first().isVisible(),false);
  await page.locator('.dl-line input').first().fill('2');assert.equal(await page.locator('output.dl-difference').first().isVisible(),true);
  // The bar stays on screen, clear of the tab bar.
  assert.equal(await page.evaluate(()=>{const bar=document.querySelector('.dl-actions').getBoundingClientRect(),nav=document.querySelector('.app-tabbar-bar').getBoundingClientRect();return bar.bottom<=nav.top+1&&bar.top>=0;}),true);
  assert.equal(await page.locator('#dlSummary').evaluate(e=>e.scrollWidth<=e.clientWidth),true);checks+=4;
  await choose(page,'123');
  assert.equal(await page.locator('.dl-line:visible').count(),1);
  assert.equal(await page.locator('.dl-line input').nth(1).inputValue(),'1');
  // On a tablet the columns are still named when the first lines are hidden, and only once; a phone writes « ordered » on each line.
  assert.equal(await page.locator('.dl-cols:visible').count(),width>600?1:0);
  // The second page keeps the same columns, named once per pallet.
  await page.locator('.dl-tabs a').nth(1).click();
  assert.equal(await page.locator('.dl-ov-pallet').count(),2);assert.equal(await page.locator('.dl-ov-pallet thead').count(),2);assert.equal(await page.locator('.dl-ov-totals').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('.dl-tabs a').first().click();
  checks+=7;
  await page.screenshot({path:path.join(dir,`delivery-${width}.png`),fullPage:true});
  await page.locator('#dlSave').click();await page.locator('#dlConfirmSave').click();await page.waitForFunction(()=>!document.getElementById('dlSave'));
  assert.equal(writes.length,1);assert.deepEqual(Object.values(writes[0].quantities),['2','1']);assert.equal(writes[0].shipment_revision,3);assert.equal(writes[0].delivered_on,'2026-11-03T08:35');assert.equal(await page.locator('#dlForm input, #dlForm button').count(),0);assert.match(await page.locator('#dlDateFields').textContent(),/3 lis(?: \d{4})?, 08:35/);assert.equal(await page.locator('#dlDateFields input').count(),0);assert.equal(await page.locator('.dl-head .k-state.is-ok').count(),1);checks+=3;assert.equal('materials' in writes[0],false);assert.equal(await page.locator('fieldset').evaluate(e=>e.disabled),true);checks+=5;
  for(const scenario of ['mapping','unknown','stale','costs','shift']){
   mode=scenario;writes=[];await page.goto('http://kitchen.test/kitchen/deliveries/40');await page.evaluate(()=>sessionStorage.clear());await page.reload();if(['unknown','shift'].includes(scenario)){await page.locator('.dl-line input').first().fill('7');await page.locator('#dlDate').fill('2026-11-02');}await page.locator('#dlSave').click();await page.locator('#dlConfirmSave').click();
   if(scenario==='mapping'){
    await page.locator('#dlIssues li',{hasText:'Unknown'}).waitFor();assert.equal(await page.locator('#dlIssues b:not(.k-grow)').count(),0);assert.equal(await page.locator('#dlIssues li').textContent(),'Unknown <b>product</b>');await page.locator('#dlConfirmSave').click();await page.waitForFunction(()=>!document.getElementById('dlSave'));assert.equal(writes.length,2);assert.equal(writes[1].confirm_exclude_unmapped_products,true);
    assert.equal(await page.locator('#dlPallet [data-value="456"]').count(),0);
    assert.equal(await page.locator('.dl-line:visible').count(),1);checks+=6;
   }else{
    await page.locator('#dlCheck').waitFor({state:'visible'});assert.equal(writes.length,1);assert.equal(await page.locator('fieldset').evaluate(e=>e.disabled),true);checks+=2;
    // La saisie ne se perd pas : elle revient après « Vérifier », ou reprend dès que quelqu'un s'est identifié. Un envoi modifié a ses propres quantités.
    const typed=()=>page.evaluate(()=>[...document.querySelectorAll('.dl-line input')].map(i=>i.value).join()+' '+document.getElementById('dlDate').value);
    if(scenario==='unknown'){assert.match(await page.locator('#dlCheck').getAttribute('href'),/\/deliveries\/40$/);await page.reload();checks++;assert.equal(await typed(),'7,1 2026-11-02');assert.equal(await page.locator('fieldset').evaluate(e=>e.disabled),false);assert.equal(await page.locator('output.dl-difference').first().textContent(),'+4');checks+=3;}
    if(scenario==='shift'){await page.locator('#tabletWorkerModal.show').waitFor();await page.waitForTimeout(400);await page.evaluate(()=>{bootstrap.Modal.getInstance(document.getElementById('tabletWorkerModal')).hide();dispatchEvent(new CustomEvent('kitchen:worker-session-restored'));});await page.locator('#tabletWorkerModal').waitFor({state:'hidden'});assert.equal(await page.locator('fieldset').evaluate(e=>e.disabled),false);assert.equal(await page.locator('#dlDate').isDisabled(),false);assert.equal(await page.locator('#dlCheck').isHidden()&&await page.locator('#dlNotice').isHidden(),true);assert.equal(await typed(),'7,1 2026-11-02');checks+=4;
     mode='success';await page.locator('#dlSave').click();await page.locator('#dlConfirmSave').click();await page.waitForFunction(()=>!document.getElementById('dlSave'));assert.deepEqual(writes[1].quantities,writes[0].quantities);assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('kitchen:delivery:')).length),0);checks+=2;}
    if(scenario==='costs'){assert.match(await page.locator('#dlNotice').textContent(),/Nie zapisuj ponownie/);checks++;}
   }
  }
  detailFixture='legacy';await page.goto('http://kitchen.test/kitchen/deliveries/40');
  assert.equal(await page.locator('#dlNoPallets').count(),0);
  assert.equal(await page.locator('#dlPallet').isVisible(),false);
  assert.equal(await page.locator('.dl-line:visible').count(),2);
  assert.equal(await page.locator('#qty-1').inputValue(),'3');checks+=4;
  detailFixture='mixed';await page.goto('http://kitchen.test/kitchen/deliveries/40');
  await choose(page,'unassigned');
  assert.equal(await page.locator('.dl-line:visible .dl-product strong').textContent(),'Gift');
  assert.equal(await page.locator('.dl-line:visible output').textContent(),'+1');
  assert.equal(await page.locator('#dlSave').count(),0);checks+=3;
  for(const fixture of ['closed','archived']){
   detailFixture=fixture;await page.goto('http://kitchen.test/kitchen/deliveries/40');
   assert.equal(await page.locator('#dlForm input, #dlForm button').count(),0);
   assert.equal(await page.locator('#dlForm .dl-received').count(),2);
   assert.equal(await page.locator('.dl-ov-totals > div').count(),4);assert.equal(await page.locator('.dl-diff-cell:visible').count(),2);
   assert.equal(await page.locator('#dlConfirm').count(),0);
   assert.equal(await page.getByText('Ta dostawa została już przyjęta.',{exact:true}).count(),0);
   assert.equal(await page.getByText('To zamówienie nie jest dostępne do przyjęcia.',{exact:true}).count(),0);
   await choose(page,'456');
   assert.equal(await page.locator('.dl-line:visible .dl-product strong').textContent(),'Gift');checks++;
   if(fixture==='closed')assert.match(await page.locator('#dlForm .dl-date').textContent(),/3 lis(?: \d{4})?, 09:45/);
   else assert.match(await page.locator('#dlForm .dl-date').textContent(),/—/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.screenshot({path:path.join(dir,`${fixture}-${width}.png`),fullPage:true});checks+=7;
  }
  const openGrouped=async (fixture='grouped',scenario='success')=>{
   mode=scenario;writes=[];detailFixture=fixture;
   await page.goto('http://kitchen.test/kitchen/deliveries/40');
   await page.locator('#dlManifest').waitFor();
  };
  const pick=value=>page.locator('#dlPallet [data-value="'+value+'"]').click();
  const scan=async value=>{
   await page.locator('#dlPalletCode').fill(value);
   await page.locator('#dlPalletCode').press('Enter');
  };
  const saved=()=>page.locator('#dlNotice.is-ok').waitFor();
  const long='900719925474099312345',a='a'.repeat(64),b='b'.repeat(64),d='d'.repeat(64);
  await openGrouped();
  assert.equal(await page.locator('#qty-1').inputValue(),'1');
  await scan('999');
  assert.equal(await page.locator('#dlPalletError').isVisible(),true);
  await scan(long);
  assert.equal(await page.locator('#qty-2').isVisible(),true);
  assert.equal(await page.locator('#dlPalletError').isVisible(),false);
  assert.equal(writes.length,0);
  await page.locator('[data-step="1"]:visible').click();
  assert.equal(await page.locator('#qty-2').inputValue(),'3');
  await pick('456');
  assert.equal(await page.locator('.dl-pallet-panel:visible input, .dl-actions:visible').count(),0);
  assert.match(await page.locator('.dl-pallet-panel:visible').textContent(),/Ada · 03.11.2026 09:45/);
  await pick('123');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(dir,`pallet-${width}.png`),fullPage:true});
  detailFixture='one';
  await page.locator('#dlSave').click();
  await saved();
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].quantities,{[a]:1});
  assert.equal(writes[0].pallet_id,'123');
  assert.equal(await page.locator('#qty-1').count(),0);
  assert.equal(await page.locator('#qty-2').inputValue(),'3');
  checks+=14;

  await openGrouped();
  await page.locator('#qty-1').fill('0');
  await scan(long);
  await page.locator('.dl-damage input:visible').fill('3');
  await page.locator('[data-action="all"]').click();
  assert.equal(writes.length,0);
  assert.equal(await page.locator('#dlConfirm').isVisible(),false);
  await page.locator('.dl-damage input:visible').fill('1');
  await page.locator('[data-add]:visible').click();
  await page.locator('.dl-extra input[type="text"]').fill('<b>Milk</b>');
  await page.locator('.dl-extra input[type="number"]').fill('4');
  await page.locator('#dlNote').fill('Cold');
  await pick('123');
  assert.equal(await page.locator('#dlNote').inputValue(),'');
  await scan(long);
  assert.equal(await page.locator('#dlNote').inputValue(),'Cold');
  await page.locator('[data-action="all"]').click();
  assert.equal(await page.locator('#dlIssues input').count(),3);
  assert.equal(await page.locator('#dlIssues b').count(),0);
  assert.equal(await page.locator('#dlConfirmSave').isDisabled(),true);
  await page.locator('#dlCancel').click();
  assert.equal(writes.length,0);
  await page.locator('[data-action="all"]').click();
  await page.locator('#dlIssues input').nth(1).check();
  await page.locator('#dlIssues input').last().check();
  await page.screenshot({path:path.join(dir,`pallet-issues-${width}.png`)});
  detailFixture='done';
  await page.locator('#dlConfirmSave').click();
  await saved();
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0],{action:'receive',shipment_revision:3,pallet_id:'all',quantities:{[a]:0,[b]:2},
    damaged:{[a]:0,[b]:1},extras:[{pallet_id:long,name:'<b>Milk</b>',quantity:4,claim:true}],claims:[b],note:'',pallet_notes:{[long]:'Cold'}});
  await pick('789');
  detailFixture='found';
  await page.locator('#dlFound').click();
  await page.locator('#dlSave').waitFor({state:'detached'});
  assert.equal(writes[1].action,'found');
  assert.deepEqual(writes[1].quantities,{[d]:4});
  checks+=10;

  await openGrouped();
  await page.locator('[data-action="missing"]:visible').click();
  assert.equal(await page.locator('#dlWithout').isVisible(),false);
  assert.equal(writes.length,0);
  detailFixture='missing';
  await page.locator('#dlConfirmSave').click();
  await saved();
  assert.deepEqual(writes[0],{action:'missing',pallet_id:'123',shipment_revision:3,claims:[],note:'',confirm_missing:true});
  await openGrouped('resolved');
  await pick('789');
  assert.equal(await page.locator('#dlFound').count(),0);
  await openGrouped('unsigned');
  assert.equal(await page.locator('#dlSave').count(),0);
  await openGrouped('invoice','stale');
  assert.equal(await page.locator('#dlPalletCode').count(),0);
  await page.locator('#qty-1').fill('2');
  await page.locator('#dlSave').click();
  await page.locator('#dlWithout').click();
  await page.locator('#dlCheck').waitFor();
  assert.deepEqual(writes[0].claims,[]);
  assert.deepEqual(writes[0].quantities,{'0':2});
  assert.equal(writes[0].pallet_id,'loose');
  assert.equal(await page.locator('#dlSave').isDisabled(),true);
  checks+=10;
  await openGrouped('grouped','mapping');
  await page.locator('#qty-1').fill('2');
  await page.locator('#dlSave').click();
  await page.locator('#dlIssues input').check();
  await page.locator('#dlConfirmSave').click();
  await page.locator('#dlIssues li').filter({hasText:'Unknown'}).waitFor();
  assert.equal(await page.locator('#dlConfirmTitle').textContent(),await page.locator('#dlData').evaluate(el=>JSON.parse(el.textContent).messages.exclude_title));checks++;
  assert.equal(await page.locator('#dlIssues b').count(),0);
  assert.equal(await page.locator('#dlWithout').isVisible(),false);
  detailFixture='one';
  await page.locator('#dlConfirmSave').click();
  await page.locator('#qty-1').waitFor({state:'detached'});
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],{...writes[0],confirm_exclude_unmapped_products:true});
  assert.deepEqual(writes[1].claims,[a]);
  checks+=5;
  for(const scenario of ['unknown','shift']){
   await openGrouped('grouped',scenario);
   await page.locator('#dlSave').click();
   await page.locator('#dlCheck').waitFor();
   assert.equal(writes.length,1);
   assert.equal(await page.locator('#dlSave').isDisabled(),true);
   checks+=2;
  }
  assert.deepEqual(errors,[]);checks++;await page.close();
 }
 console.log(`Kitchen delivery browser: ${checks} checks PASS (4 layouts, correction, confirmation, success, exclusions, stale shipment, uncertain write, cost warning, expired shift, pallet receipts, claims, missing and found, invoices)`);
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1)});
