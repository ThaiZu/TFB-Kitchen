const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||'/workspace/work/kitchen-layout',root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(dir,'kitchen-runtime-day.html'),'utf8'),seed=JSON.parse(html.match(/<script id="pd-seed"[^>]*>([\s\S]*?)<\/script>/)[1]);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{for(const width of [390,768,1024]){
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];let starts=0,documents=0,selected=false,inventoryWrites=0;const sheet={...seed,wizard_version:2,status:'NOT_OPEN',read_only:false,opening_blocker:null,stock_check:null,production_issue:null,late_closing:false,overview_only:false};page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;
  if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(file)?fs.readFileSync(file):''});}
  if(p.endsWith('/tablet-worker/roster'))return route.fulfill({json:{success:true,employees:[{id:24,name:'Clock worker',initials:'CW'}]}});
  if(p.endsWith('/tablet-worker/start')){starts++;if(starts>1)selected=true;return starts===1?route.fulfill({status:503,json:{success:false,message:'shop_clock_unavailable'}}):route.fulfill({json:{success:true}});}
  if(req.method()==='POST')inventoryWrites++;
  if(p.includes('/ajax/'))return route.fulfill({json:{success:true,count:0,total:0,items:[]}});
  documents++;return route.fulfill({contentType:'text/html',body:html.replace(/data-shift="[01]"/,'data-shift="'+(selected?'1':'0')+'"').replace(/(<script id="pd-seed"[^>]*>)[\s\S]*?(<\/script>)/,(_,a,b)=>a+JSON.stringify(sheet)+b)});
 });
 await page.goto('http://localhost/kitchen/production-day');
 // Without a worker the page keeps no employee panel of its own: the shift button is the only one at the bottom of the screen, it opens the staff drawer and replaces the one at the top.
 const login=page.locator('#pd-footer .pd-start'),top=page.locator('#tabletWorkerStatus [data-shift-action="login"]');
 assert.equal(await page.locator('#pd-worker-required').count(),0);assert.equal(await page.locator('#pd-body .tablet-worker-grid, #pd-body [data-shift-action]').count(),0,'No second employee picker on the page');assert.equal(await page.locator('#pd-footer button').count(),1);assert.equal(await login.getAttribute('data-shift-action'),'login');assert.equal(await login.innerText(),'Rozpocznij obsługę');checks+=4;
 const bounds=await login.boundingBox();assert.ok(bounds.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width,'The shift button is a full touch target on screen');assert.equal(await top.isVisible(),false,'The one at the top is hidden: the same button is not shown twice');checks+=2;
 assert.equal(await page.locator('#pd-body input:not([disabled]), #pd-body textarea:not([disabled]), [data-morning-check]').count(),0,'Nothing can be entered without a worker');assert.equal(await page.locator('#pd-wizard-next').count(),0,'The day cannot be opened without a worker');checks+=2;
 await page.screenshot({path:path.join(dir,'production-worker-hint-'+width+'.png')});
 await login.click();await page.locator('#tabletWorkerModal.show').waitFor();await page.locator('[data-tablet-worker-id="24"]').click();
 const boxes=page.locator('#tabletWorkerPinBoxes input');for(let i=0;i<4;i++)await boxes.nth(i).fill(String(i+1));
 await page.locator('#tabletWorkerStart').click();await page.waitForFunction(()=>!document.getElementById('tabletWorkerStart').disabled);
 const message=await page.locator('#tabletWorkerError').innerText();assert.ok(message.length>0&&!message.includes('shop_clock_unavailable'),'Clock outage shows localized UI text');assert.equal(starts,1);assert.equal(documents,1,'A failed start does not reload the page');assert.equal(await page.locator('#production-day').getAttribute('data-shift'),'0');assert.equal(await page.locator('#pd-wizard-next').count(),0);checks+=5;
 await page.locator('#tabletWorkerStart').click();await page.waitForFunction(()=>document.getElementById('production-day').dataset.shift==='1'&&!document.getElementById('tabletWorkerModal').classList.contains('show'));
 assert.equal(starts,2);assert.ok(documents>=2,'Successful retry reloads the server-rendered worker/production context');assert.deepEqual(errors,[]);assert.equal(await login.count(),0);assert.equal(inventoryWrites,0,'Selecting a worker never opens the production day automatically');checks+=5;
 // With the worker the morning list can be filled in; « Suivant » confirms the whole screen, with no tick per line, and writes nothing.
 const inputs=page.locator('[data-morning-product] input:not([disabled])'),next=page.locator('#pd-wizard-next'),count=await inputs.count();assert.ok(count>0,'The morning list is editable once the shift has started');assert.equal(await next.isEnabled(),true,'« Suivant » is there to confirm the screen');assert.equal(await page.locator('[data-morning-check]').count(),0,'No tick to press line by line');checks+=3;
 await next.click();await page.waitForFunction(()=>document.getElementById('production-day').dataset.wizardView==='night');assert.equal(inventoryWrites,0,'Confirming the leftovers writes nothing before the day opens');checks+=2;await page.close();
}
console.log('Worker date browser: '+checks+' checks PASS (one shift button at the bottom, the one at the top hidden, localized clock failure, retry reload, editable morning list, Suivant confirms the screen).');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
