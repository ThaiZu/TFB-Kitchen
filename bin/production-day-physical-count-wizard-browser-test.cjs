const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||'/workspace/work/kitchen-layout',root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8').replace('id="production-day"','id="production-day" data-walk-mode="card"')/* the morning walked as product cards */,seed=JSON.parse(fixture.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;try{for(const width of [1180,768,390]){
 const sheet=structuredClone(seed),base=sheet.products[0],half={id:1,type:'ONE_HALF',label:'1/2',numerator:1,denominator:2},quarter={id:2,type:'ONE_QUARTER',label:'1/4',numerator:1,denominator:4};
 sheet.products=[[],[half],[half,quarter]].map((portions,i)=>({...base,id_product:401+i,name:['Whole product','Half product','Quarter product'][i],sector_name:i===0?'Bakery':'Pastry',unit:'piece',is_piece_based:1,is_divisible:0,in_stock:'2.0000',stock_quantity:'2.0000',portions,stock_portions:[half,quarter],supported:true,default_opening:true}));
 sheet.products.push({...sheet.products[0],id_product:404,name:'Weighted',unit:'kg',is_piece_based:0,is_divisible:1,portions:[quarter],stock_portions:[]});
 Object.assign(sheet,{status:'NOT_OPEN',wizard_version:2,opening_blocker:null,read_only:true,production_issue:null,late_closing:false,stock_check:{required:true,can_count:true,token:'b'.repeat(64),products:sheet.products}});
  let rejectStaleCount=false,failRead=false,hasShift=true;
 const writes=[],errors=[],page=await browser.newPage({viewport:{width,height:950},isMobile:width<1000,hasTouch:width<1000});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url()),p=url.pathname;
 if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.svg')?'image/svg+xml':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
 if(req.method()==='POST'){
  assert.ok(p.endsWith('/count'));
  writes.push(req.postDataJSON());
  await new Promise(r=>setTimeout(r,400));
  if(rejectStaleCount){
   sheet.stock_check={required:true,can_count:true,token:'d'.repeat(64),products:[{...sheet.products[0],in_stock:'4.0000'}]};
   return route.fulfill({status:409,json:{success:false,description:'KITCHEN_DAY_COUNT_CONTEXT_CHANGED'}});
  }
  sheet.stock_check={required:false,can_count:false,products:[]};
  sheet.read_only=false;
  return route.fulfill({json:{success:true,data:sheet}});
 }
 if(p.endsWith('/production-day/data')){
  if(failRead){failRead=false;return route.fulfill({status:503,json:{success:false}});}
  return route.fulfill({json:{success:true,data:sheet}});
 }
 if(p.includes('/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
 return route.fulfill({contentType:'text/html',body:fixture.replace('data-shift="1"','data-shift="'+(hasShift?1:0)+'"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,'$1'+JSON.stringify(sheet)+'$2')});});
 await page.goto('http://kitchen.test/kitchen/production-day');
 const next=page.locator('#pd-count-next'),back=page.locator('#pd-count-back'),list=page.locator('#pd-count-list');
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.equal(await page.locator('[data-count-product]').count(),1);
 assert.equal(await back.count(),0,'Nothing before the first product: one button');
 assert.equal(await list.isVisible(),width>600);
 if(width===390){
  const toggle=page.getByRole('button',{name:'Lista',exact:true});
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await list.locator('[data-count-edit="402"]').click();
  assert.equal(await page.locator('[data-count-product="402"]').count(),1);
  assert.equal(await list.isVisible(),false);
  await back.click();
 }
 checks+=width===390?7:4;
 const first=page.locator('[data-count-product="401"]');
 await first.fill('-1');
 assert.equal(await next.isDisabled(),true);
 assert.equal(await page.locator('#pd-count-validation').isVisible(),true);
 await first.fill('3');
 assert.match(await page.locator('.pd-count-difference').innerText(),/\+1/);
 await page.screenshot({path:path.join(dir,'physical-count-inline-'+width+'.png')});
 await next.click();
 await back.click();
 assert.equal(await first.inputValue(),'3');
 await next.click();
 checks+=4;
 const asNumber=async input=>Number((await input.inputValue()).replace(',','.'));
 const fractions={402:['0.5','1/2'],403:['0.25','1/4']};
 for(const [id,[step,label]] of Object.entries(fractions)){
  const input=page.locator('[data-count-product="'+id+'"]'),control=page.locator('.pd-count-steps');
  assert.equal(await control.locator('.pd-fraction-delta').count(),2);
  assert.equal(await control.locator('[data-quantity-delta="-'+step+'"]').innerText(),'−'+label);
  await control.locator('[data-quantity-delta="-'+step+'"]').click();
  assert.equal(await asNumber(input),2-Number(step));
  await input.fill('7');
  await control.locator('[data-quantity-delta="'+step+'"]').click();
  assert.equal(await asNumber(input),7+Number(step));
  await next.click();
  assert.equal(writes.length,0);
  checks+=5;
 }
 const weighted=page.locator('[data-count-product="404"]');
 await page.locator('[data-quantity-delta="-0.1"]').click();
 assert.equal(await weighted.inputValue(),'1,9');
 const boxes=await page.locator('.pd-count-steps button').evaluateAll(nodes=>nodes.map(node=>{
  const box=node.getBoundingClientRect();return {left:box.left,right:box.right,height:box.height};
 }));
 assert.ok(boxes.every(box=>box.left>=0&&box.right<=width&&box.height>=44));
 await weighted.fill('0,125');
 await next.click();
 assert.equal(await list.locator('[data-count-edit]').count(),4);
 assert.match(await list.innerText(),/4 z 4/);
 await list.locator('[data-count-edit="403"]').click();
 const quarterInput=page.locator('[data-count-product="403"]');
 assert.equal(await asNumber(quarterInput),7.25);
 await quarterInput.fill('1.25');
 await next.click();
 assert.equal(writes.length,0);
 const response=page.waitForResponse(r=>r.url().endsWith('/count')&&r.request().method()==='POST');
 await next.click();
 assert.equal(await next.isDisabled(),true);
 assert.equal(await next.getAttribute('aria-busy'),'true');
 await response;
 await page.waitForSelector('.pd-inline-count',{state:'hidden'});
 assert.equal(writes.length,1);
 assert.equal(writes[0].expected_check_token,'b'.repeat(64));
 assert.equal(writes[0].confirmed_count,true);
 assert.deepEqual(writes[0].lines.map(l=>l.quantity),['3','7.5','1.25','0.125']);
 assert.ok(writes[0].lines.every(l=>l.expected_stock==='2.0000'&&!('portion'in l)));
 assert.deepEqual(errors,[]);
 checks+=15;
 if(width===390){
  sheet.stock_check={required:true,can_count:true,token:'c'.repeat(64),products:[sheet.products[0]]};
  sheet.read_only=true;
  hasShift=false;
  await page.reload();
  assert.equal(await page.locator('#pd-footer [data-shift-action="login"]').isVisible(),true,'Without an employee, the button at the bottom opens the employee drawer');
  assert.equal(await next.count(),0);
  hasShift=true;
  await page.reload();
  await page.locator('[data-count-product]').fill('8');
  await next.click();
  rejectStaleCount=true;
  failRead=true;
  await next.click();
  await page.locator('#pd-reload').waitFor();
  assert.equal(await next.isDisabled(),true);
  assert.equal(writes.length,2);
  assert.equal(writes.at(-1).expected_check_token,'c'.repeat(64));
  await page.locator('#pd-reload').click();
  assert.equal(await page.locator('[data-count-product]').inputValue(),'4');
  rejectStaleCount=false;
  await next.click();
  await next.click();
  await page.waitForSelector('.pd-inline-count',{state:'hidden'});
  assert.equal(writes.length,3);
  assert.equal(writes.at(-1).expected_check_token,'d'.repeat(64));
  assert.equal(writes.at(-1).lines[0].expected_stock,'4.0000');
  checks+=9;
 }
 await page.close();
}
console.log('Physical stock count: '+checks+' checks PASS (inline layout, mobile list, portions, weighted shortcuts, review/edit, atomic count, 1180/768/390px).');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
