const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR,root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8'),seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{for(const width of [1024,768,390]){
 const sheet=structuredClone(seed);Object.assign(sheet,{wizard_version:2,status:'OPEN',default_view:'stock',read_only:false,late_closing:false,scope_conflict:false,opening_blocker:null,stock_check:null,production_issue:null,overview_only:false});
 sheet.products=Array.from({length:8},(_,i)=>({...seed.products[0],id_product:101+i,name:'Product '+(i+1),category_id:i===7?2:1,category_name:i===7?'Breads':'Cakes',is_active:1,sale_enabled:1,supported:true,stock_quantity:'0',in_stock:'0',unit:'piece',is_piece_based:1,is_divisible:0,portions:i===0?[{id:901,label:'1/4',numerator:1,denominator:4}]:[],stock_portions:[]}));sheet.preparation_products=[];
 for(const [index,product] of sheet.products.entries()){
  product.shelf_life_category=index===2?'MSL':index===3?'LSL':'SSL';
  product.has_active_availability_period=index!==4;
 }
 sheet.products.push({...sheet.products[0],id_product:109,name:'Off-season category',category_id:3,category_name:'Seasonal',has_active_availability_period:false});
 const errors=[],warnings=[],writes=[];const page=await browser.newPage({viewport:{width,height:1000},hasTouch:true});page.on('pageerror',e=>errors.push(e.message));page.on('console',msg=>{if(msg.type()==='warning'||msg.type()==='error')warnings.push(msg.text());});
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;
 if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
 if(req.method()==='POST'&&p.endsWith('/adjust')){const body=req.postDataJSON();writes.push(body);const line=body.lines[0],product=sheet.products.find(p=>p.id_product===line.id_product);product.stock_quantity=product.in_stock=String(Number(product.in_stock)+Number(line.quantity));product.last_movement_id=String(Number(product.last_movement_id)+1);sheet.revision++;return route.fulfill({json:{success:true,data:sheet}});}
 if(p.endsWith('/production-day/data'))return route.fulfill({json:{success:true,data:sheet}});
 if(p.includes('/ajax/'))return route.fulfill({json:{success:true,items:[],count:0,total:0}});
 return route.fulfill({contentType:'text/html',body:fixture.replace('data-view="opening"','data-view="stock"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,'$1'+JSON.stringify(sheet)+'$2')});});
 await page.goto('http://kitchen.test/kitchen/production-day');
 await page.locator('#pd-add-toggle').click();
 const shelfLife=code=>page.locator('[data-add-shelf-life="'+code+'"]');
 assert.equal(await shelfLife('SSL').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('[data-add-category="3"]').count(),0);
 assert.equal(await page.locator('[data-add-category]').count(),2);
 assert.equal(await page.locator('#pd-dialog-body input').count(),0);
 await page.screenshot({path:path.join(dir,'stock-add-filter-'+width+'.png')});
 await shelfLife('MSL').click();
 await page.locator('[data-add-category="1"]').click();
 assert.deepEqual(await page.locator('[data-add-product]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addProduct)),['103']);
 await page.locator('#pd-dialog-back').click();
 assert.equal(await shelfLife('MSL').getAttribute('aria-pressed'),'true');
 await shelfLife('LSL').click();
 await page.locator('[data-add-category="1"]').click();
 assert.deepEqual(await page.locator('[data-add-product]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addProduct)),['104']);
 await page.locator('#pd-dialog-cancel').click();
 await page.locator('#pd-add-toggle').click();
 assert.equal(await shelfLife('SSL').getAttribute('aria-pressed'),'true');checks+=6;
 await page.locator('[data-add-category="1"]').click();
 assert.deepEqual(await page.locator('[data-add-product]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addProduct)),['101','102','106','107']);
 await page.locator('#pd-dialog-back').click();
 await page.locator('[data-add-category="2"]').click();
 assert.deepEqual(await page.locator('[data-add-product]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addProduct)),['108']);
 await page.locator('#pd-dialog-back').click();
 await page.locator('[data-add-category="1"]').click();
 await page.locator('[data-add-product="102"]').click();
 await page.locator('#pd-dialog-back').click();
 assert.equal(await page.locator('[data-add-stage="2"]').count(),1);
 await page.locator('[data-add-product="101"]').click();
 assert.match(await page.locator('.pd-adjust-product').innerText(),/Product 1/);
 assert.equal(await page.locator('[data-adjust-mode=waste]').count(),0);
 assert.equal(await page.locator('.pd-adjust-native-stepper input').count(),1);
 assert.equal(await page.locator('.pd-adjust-native-stepper .kp-portion-editor').count(),0);checks+=8;
 const control=page.locator('.pd-adjust-native-stepper');await control.locator('[data-quantity-delta="10"]').click();assert.equal(await control.locator('input').inputValue(),'11');assert.equal(await page.locator('#pd-modal-form').evaluate(form=>form.checkValidity()),true);checks+=2;
 const fits=await control.evaluate(node=>{const rects=[...node.querySelectorAll('button,input')].map(n=>n.getBoundingClientRect());return rects.every(a=>a.width>=44&&a.height>=48)&&rects.every((a,i)=>rects.every((b,j)=>i===j||a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));});assert.equal(fits,true);await page.screenshot({path:path.join(dir,'stock-add-'+width+'.png')});checks++;
 await page.locator('#pd-dialog-save').click();await page.locator('#pd-dialog[open]').waitFor({state:'hidden'});assert.equal(writes.length,1);assert.equal(writes[0].lines[0].quantity,'11');assert.equal(sheet.products[0].in_stock,'11');checks+=3;
 await page.locator('[data-stock-product="101"] button').click();assert.equal(await control.locator('[data-quantity-delta="0.25"]').innerText(),'+1/4');assert.equal(await control.locator('[data-quantity-delta="0.125"]').count(),0);
 await control.locator('input').fill('0.125');assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
 await control.locator('input').fill('0.3');assert.equal(await page.locator('#pd-dialog-save').isDisabled(),true);
 await control.locator('input').fill('0.25');assert.equal(await control.locator('[data-quantity-delta="-0.25"]').isDisabled(),true);checks+=5;await page.locator('#pd-dialog-save').click();await page.locator('#pd-dialog[open]').waitFor({state:'hidden'});assert.equal(writes[1].lines[0].quantity,'0.25');checks++;
 // Shared portion editor: inactive count must never block a form's native validation.
 const valid=await page.evaluate(()=>{const form=document.createElement('form'),input=document.createElement('input');input.type='number';input.required=true;input.value='1';input.step='.0001';form.append(KitchenPortions.decorate(input,{name:'Cake',unit:'piece',is_piece_based:1,is_divisible:0,portions:[{id:1,label:'1/4',numerator:1,denominator:4}]}));document.body.append(form);const count=form.querySelector('input[hidden]'),before=form.checkValidity();form.querySelector('[data-portion-id="1"]').click();const selected=form.checkValidity();form.querySelector('[data-portion-id=""]').click();const after=form.checkValidity(),disabled=count.disabled;form.remove();return {before,selected,after,disabled};});assert.deepEqual(valid,{before:true,selected:true,after:true,disabled:true});checks++;
 assert.deepEqual(errors,[]);assert.equal(warnings.some(text=>/not focusable|Unknown config/.test(text)),false);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks+=3;await page.close();
}console.log('Stock add product: '+checks+' checks PASS');}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1)});
