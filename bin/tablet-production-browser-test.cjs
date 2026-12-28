const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||require('node:os').tmpdir(),html=fs.readFileSync(path.join(dir,'kitchen-runtime-navigation.html'),'utf8'),root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});try{for(const width of [1024,390]){const page=await browser.newPage({viewport:{width,height:1000}}),requests=[],starts=[],errors=[];let selected=null;page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const req=route.request(),url=new URL(req.url());if(url.pathname.startsWith('/kitchen/assets/')){const p=path.join(root,'public',url.pathname.slice('/kitchen/'.length));if(fs.existsSync(p))return route.fulfill({body:fs.readFileSync(p),contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream'});return route.fulfill({body:''});}
if(url.pathname.endsWith('/ajax/tablet-worker/roster'))return route.fulfill({json:{success:true,employees:[{id:9,name:'Test Employee',initials:'TE'}]}});
if(url.pathname.endsWith('/ajax/tablet-worker/start')){starts.push(req.postData());return route.fulfill(starts.length===1?{status:422,json:{success:false,message:'invalid_pin'}}:{json:{success:true}});}
if(url.pathname.endsWith('/ajax/production-sector')){if(req.method()==='POST'){requests.push(req.postDataJSON());selected=req.postDataJSON().sector_id;}return route.fulfill({json:{success:true,items:[{id:1,name:'Bakery'},{id:2,name:'Kitchen'}],selected}});}
if(url.pathname.includes('/ajax/'))return route.fulfill({json:{success:true,total:0,count:0}});
return route.fulfill({contentType:'text/html',body:selected===null?html:html.replace(/(<button[^>]*id="productionSectorButton"[^>]*>)[\s\S]*?(<\/button>)/,(_,a,b)=>a+(selected===1?'Bakery':'Kitchen')+b)});});
await page.goto('http://localhost/kitchen/dashboard');
// Phone: logo, operator and menu on one row; the department moves into the menu drawer.
if(width<650){const controls=await Promise.all(['.app-topbar .app-brand','#tabletWorkerStatus [data-shift-action=login]','#appHamburger'].map(x=>page.locator(x).boundingBox()));assert.ok(Math.max(...controls.map(b=>b.y+b.height/2))-Math.min(...controls.map(b=>b.y+b.height/2))<2,'Mobile navbar controls share a row');assert.ok(controls.every(b=>b.x>=0&&b.x+b.width<=width),'Navbar fits viewport');assert.equal(await page.locator('#productionSectorButton').isVisible(),false);assert.equal(await page.locator('.app-nav-sector').count(),1);}
const openSector=async()=>{if(await page.locator('#productionSectorButton').isVisible())return page.locator('#productionSectorButton').click();await page.locator('#appHamburger').click();await page.locator('.app-nav-sector').click();};
const colors=await page.locator('#productionSectorButton').evaluate(n=>({bg:getComputedStyle(n).backgroundColor,fg:getComputedStyle(n).color}));assert.equal(colors.fg,'rgb(56, 43, 36)');assert.equal(colors.bg,'rgb(244, 239, 232)');
await page.locator('#tabletWorkerStatus [data-shift-action=login]').click();await page.locator('[data-tablet-worker-id="9"]').click();
// Une personne, quatre cases, douze touches égales : le quatrième chiffre commence le service, sans bouton de plus.
const boxes=page.locator('#tabletWorkerPinBoxes input'),key=k=>page.locator('#tabletWorkerKeypad [data-pin-key="'+k+'"]'),filled=()=>boxes.evaluateAll(b=>b.map(x=>x.value).join(''));
const active=()=>boxes.evaluateAll(b=>b.indexOf(document.activeElement));
assert.equal(await boxes.count(),4);assert.equal(await page.locator('#tabletWorkerKeypad button').count(),12);assert.equal(await page.locator('#tabletWorkerList .app-choice').count(),1,'Only the chosen person stays');assert.equal(await page.locator('#tabletWorkerModal .modal-footer').count(),0,'No extra button under the keypad');
for(let i=0;i<3;i++)await boxes.nth(i).fill(String(i+1));assert.equal(await filled(),'123');assert.equal(starts.length,0,'Three digits start nothing');
await key('back').click();assert.equal(await filled(),'12');assert.equal(await active(),2);
const pin=await page.locator('#tabletWorkerPinBoxes').boundingBox(),clear=await key('clear').boundingBox(),zero=await key('0').boundingBox();
assert.ok(Math.abs(clear.width-zero.width)<2&&Math.abs(clear.height-zero.height)<2,'Clear is a key of the same size as the digits');assert.ok(clear.y>=pin.y+pin.height,'Clear stands below the boxes');assert.ok(zero.y+zero.height<=1000,'The whole keypad is on screen');
await key('clear').click();assert.equal(await filled(),'');assert.equal(await active(),0);assert.equal(await page.locator('[data-tablet-worker-id="9"][aria-pressed=true]').count(),1,'Clearing the code keeps the person');
for(const k of '9999')await key(k).click();await page.locator('#tabletWorkerError .k-msg').waitFor();
assert.equal(starts.length,1);assert.ok(starts[0].includes('employee_id=9')&&starts[0].includes('pin=9999'));assert.equal(await filled(),'','A wrong code empties the boxes');assert.equal(await active(),0);assert.ok(!(await page.locator('#tabletWorkerError').innerText()).includes('invalid_pin'),'A sentence, never the server code');
await key('1').click();assert.equal(await page.locator('#tabletWorkerError').isVisible(),false,'The next digit clears the message');await key('clear').click();
await page.locator('[data-tablet-worker-id="9"]').click();assert.equal(await page.locator('#tabletWorkerPinGroup').isVisible(),false,'Touching the person goes back to the list');
await page.locator('#tabletWorkerModal [data-bs-dismiss=modal]').first().click();await page.waitForSelector('#tabletWorkerModal.show',{state:'hidden'});
// « Cuisson » se signe : sans personne en service, le code d'abord, la page ensuite.
await page.locator('.home a[data-shift-first]').click();await page.locator('#tabletWorkerModal.show').waitFor();assert.equal(new URL(page.url()).pathname,'/kitchen/dashboard');
await page.locator('[data-tablet-worker-id="9"]').click();for(const k of '1234')await key(k).click();await page.waitForURL('**/production-day?view=stock&add=1');assert.equal(starts.length,2);await page.goto('http://localhost/kitchen/dashboard');
await openSector();
const sectorChoices=page.locator('#productionSectorList button');await sectorChoices.last().waitFor();assert.equal(await sectorChoices.count(),3);assert.equal(await page.locator('#productionSectorModal select').count(),0);
assert.equal(await page.locator('[data-sector-id=""]').getAttribute('aria-pressed'),'true');
for(const choice of await sectorChoices.all()){const rect=await choice.boundingBox();assert.ok(rect.height>=56&&rect.width>=100,'Department choice has a large touch target');}
await page.locator('[data-sector-id="2"]').click();await page.waitForURL('**/production-day');assert.deepEqual(requests.at(-1),{sector_id:2});assert.equal(await page.locator('#productionSectorButton').innerText(),'Kitchen');
await openSector();await page.waitForSelector('[data-sector-id="2"][aria-pressed="true"]');await page.locator('[data-sector-id=""]').click();await page.waitForFunction(()=>!document.getElementById('productionSectorModal').classList.contains('show'));assert.deepEqual(requests.at(-1),{sector_id:null});
assert.equal(await page.locator('a[href="http://localhost/kitchen/production/today"],a[href="http://localhost/kitchen/production-list"],a[href="http://localhost/kitchen/inventory"]').count(),0);assert.deepEqual(errors,[]);await page.close();}
console.log('Tablet production: four digits start the shift, wrong code, baking asks for the code first, department selection and clean navigation PASS (tablet/mobile).');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
