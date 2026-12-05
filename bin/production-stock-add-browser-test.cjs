const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR,root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{for(const width of [1024,768,390]){
 const sheet=structuredClone(seed);Object.assign(sheet,{wizard_version:2,status:'OPEN',default_view:'stock',read_only:false,late_closing:false,scope_conflict:false,opening_blocker:null,stock_check:null,production_issue:null,overview_only:false});
 sheet.products=Array.from({length:8},(_,i)=>({...seed.products[0],id_product:101+i,name:'Product '+(i+1),category_id:i===7?2:1,category_name:i===7?'Breads':'Cakes',is_active:1,sale_enabled:1,supported:true,stock_quantity:'0',in_stock:'0',unit:'piece',is_piece_based:1,is_divisible:0,portions:i===0?[{id:901,label:'1/4',numerator:1,denominator:4}]:[],stock_portions:[]}));sheet.preparation_products=[];
 for(const [index,product] of sheet.products.entries()){
  product.shelf_life_category=index===2?'MSL':index===3?'LSL':'SSL';
  product.has_active_availability_period=index!==4;
 }
 sheet.products.push({...sheet.products[0],id_product:109,name:'Off-season category',category_id:3,category_name:'Seasonal',has_active_availability_period:false});
 const errors=[],warnings=[],writes=[];const page=await browser.newPage({viewport:{width,height:1000},hasTouch:true});page.on('pageerror',e=>errors.push(e.message));page.on('console',msg=>{if((msg.type()==='warning'||msg.type()==='error')&&!msg.text().startsWith('Failed to load resource'))warnings.push(msg.text());});
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;
 if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
 if(req.method()==='POST'&&p.endsWith('/adjust')){const body=req.postDataJSON();writes.push(body);const line=body.lines[0],product=sheet.products.find(p=>p.id_product===line.id_product);product.stock_quantity=product.in_stock=String(Number(product.in_stock)+Number(line.quantity));product.last_movement_id=String(Number(product.last_movement_id)+1);sheet.revision++;return route.fulfill({json:{success:true,data:sheet}});}
 if(p.endsWith('/production-day/data'))return route.fulfill({json:{success:true,data:sheet}});
 if(p.includes('/production-day/'))return route.fulfill({status:503,json:{success:false}});
 if(p.includes('/ajax/'))return route.fulfill({json:{success:true,items:[],count:0,total:0}});
 return route.fulfill({contentType:'text/html',body:fixture.replace('data-view="opening"','data-view="stock"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,'$1'+JSON.stringify(sheet)+'$2')});});
 await page.goto('http://kitchen.test/kitchen/production-day');
 // Journée: « + Cuisson » without the day's forecast starts from the product list, its search and the shelf-life tiles.
 const dialog=page.locator('#pd-dialog'),ids=()=>dialog.locator('[data-day-pick]').evaluateAll(nodes=>nodes.map(n=>n.dataset.dayPick));
 await page.locator('#pd-day-bake').click();
 const shelfLife=code=>dialog.locator('[data-day-picker-life="'+code+'"]');
 assert.equal(await shelfLife('').getAttribute('aria-pressed'),'true');
 assert.equal(await dialog.locator('[data-day-picker-search]').count(),1);
 assert.deepEqual(await ids(),['108','101','102','103','104','106','107'],'By category, then name; no product out of season');
 await page.screenshot({path:path.join(dir,'stock-add-filter-'+width+'.png')});
 await shelfLife('MSL').click();
 assert.deepEqual(await ids(),['103']);
 await shelfLife('LSL').click();
 assert.deepEqual(await ids(),['104']);
 await dialog.locator('[data-day-cancel]').click();
 await page.locator('#pd-day-bake').click();
 assert.equal(await shelfLife('').getAttribute('aria-pressed'),'true');
 const search=dialog.locator('[data-day-picker-search]');
 await search.fill('no matching product');
 assert.equal(await dialog.locator('[data-day-pick]').count(),0);
 await search.fill('');
 await shelfLife('SSL').click();
 assert.equal(await dialog.locator('[data-day-pick="108"]').count(),1);
 checks+=8;
 // A product chosen, « Autre produit » goes back to the list and « Retour » to the form.
 await dialog.locator('[data-day-pick="102"]').click();
 await dialog.locator('[data-day-other]').click();
 assert.equal(await dialog.locator('[data-day-picker-search]').count(),1);
 await page.locator('#pd-dialog-back').click();
 assert.equal(await dialog.locator('[data-day-product="102"]').getAttribute('aria-pressed'),'true');
 await dialog.locator('[data-day-other]').click();
 await dialog.locator('[data-day-pick="101"]').click();
 assert.equal(await dialog.locator('[data-day-product="101"]').getAttribute('aria-pressed'),'true');
 assert.equal(await dialog.locator('[data-day-reason]').count(),0,'A bake asks no reason');
 assert.equal(await dialog.locator('[data-day-quantity="produce"]').count(),1);
 assert.equal(await dialog.locator('.kp-portion-editor').count(),0);checks+=6;
 const control=dialog.locator('.pd-day-qty'),input=control.locator('input');
 assert.equal(await input.inputValue(),'1');
 await input.fill('11');assert.equal(await page.locator('#pd-dialog-save').isDisabled(),false);assert.equal(await page.locator('#pd-modal-form').evaluate(form=>form.checkValidity()),true);checks+=3;
 const fits=await control.evaluate(node=>{const rects=[...node.querySelectorAll('button,label')].map(n=>n.getBoundingClientRect());return rects.every(a=>a.width>=44&&a.height>=48)&&rects.every((a,i)=>rects.every((b,j)=>i===j||a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));});assert.equal(fits,true);await page.screenshot({path:path.join(dir,'stock-add-'+width+'.png')});checks++;
 await page.locator('#pd-dialog-save').click();await page.locator('#pd-dialog[open]').waitFor({state:'hidden'});assert.equal(writes.length,1);assert.equal(writes[0].lines[0].quantity,'11');assert.equal(writes[0].lines[0].mode,'produce');assert.equal(sheet.products[0].in_stock,'11');checks+=4;
 // Sold by the quarter: the steps go by 1/4; anything off the quarter cannot be saved.
 await page.locator('[data-stock-product="101"]').waitFor();
 await page.locator('#pd-day-bake').click();await dialog.locator('[data-day-pick="101"]').click();
 await control.locator('[data-day-step="1"]').click();assert.equal(await input.inputValue(),'1,25');
 await input.fill('0.125');assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
 await input.fill('0.3');assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
 await input.fill('0.25');assert.equal(await control.locator('[data-day-step="-1"]').isDisabled(),true);checks+=4;await page.locator('#pd-dialog-save').click();await page.locator('#pd-dialog[open]').waitFor({state:'hidden'});assert.equal(writes[1].lines[0].quantity,'0.25');checks++;
 // Shared portion editor: inactive count must never block a form's native validation.
 const valid=await page.evaluate(()=>{const form=document.createElement('form'),input=document.createElement('input');input.type='number';input.required=true;input.value='1';input.step='.0001';form.append(KitchenPortions.decorate(input,{name:'Cake',unit:'piece',is_piece_based:1,is_divisible:0,portions:[{id:1,label:'1/4',numerator:1,denominator:4}]}));document.body.append(form);const count=form.querySelector('input[hidden]'),before=form.checkValidity();form.querySelector('[data-portion-id="1"]').click();const selected=form.checkValidity();form.querySelector('[data-portion-id=""]').click();const after=form.checkValidity(),disabled=count.disabled;form.remove();return {before,selected,after,disabled};});assert.deepEqual(valid,{before:true,selected:true,after:true,disabled:true});checks++;
 assert.deepEqual(errors,[]);assert.equal(warnings.some(text=>/not focusable|Unknown config/.test(text)),false);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks+=3;await page.close();
}console.log('Bake drawer, product list and quantity: '+checks+' checks PASS');}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1)});
