// Réclamations dans le navigateur : deux pages, le tiroir, le motif à choisir.
// Fixtures : lancer d'abord `php bin/complaints-test.php` (écrit KITCHEN_COMPLAINTS_FIXTURE_DIR).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_COMPLAINTS_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-complaints');
const read=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8'),pages={'/kitchen/complaints':read('list'),'/kitchen/complaints/new':read('form')};
const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
(async()=>{const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});let checks=0;const ok=(value,label)=>{assert.ok(value,label);checks++;};
try{for(const [width,height] of [[1180,820],[768,1024],[390,844],[360,740]]){
 const context=await browser.newContext({viewport:{width,height},hasTouch:width<1000,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],posts=[],asked=[];
 let answer=null,sending='ok';
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push('browser prompt: '+d.message());d.dismiss();});
 await context.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
  if(url.hostname==='files.test')return route.fulfill({contentType:'text/plain',body:'photo'});
  if(url.pathname.startsWith('/kitchen/assets/')){const file=path.join(root,'public',url.pathname.slice('/kitchen/'.length));return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});}
  if(url.pathname.includes('/complaints/attachment/')){asked.push(url.pathname);return answer?route.fulfill({json:answer}):route.fulfill({status:400,json:{ok:false}});}
  if(url.pathname.includes('/ajax/'))return route.fulfill({json:{success:true,count:0,total:0}});
  if(req.method()==='POST'){posts.push({path:url.pathname,body:req.postData()||''});if(sending==='cut')return route.abort();return sending==='ok'?route.fulfill({json:{ok:true,url:'/kitchen/complaints'}}):route.fulfill({status:502,json:{ok:false}});}
  return pages[url.pathname]?route.fulfill({contentType:'text/html',body:pages[url.pathname]}):route.fulfill({status:404,body:''});});
 const at=`[${width}px]`,fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),visible=()=>page.locator('.kux-claim:visible strong').allTextContents();

 // ── Liste ──
 await page.goto('http://localhost/kitchen/complaints');
 ok((await visible()).length===3&&await page.locator('#clPane-closed').isHidden(),`${at} the waiting page is shown first`);
 ok(await fits(),`${at} no horizontal overflow`);
 const bar=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),tabs=[...document.querySelectorAll('.cl-bar [role=tab]')].map(t=>t.getBoundingClientRect()),head=r('.k-head h1'),add=r('.k-head .k-btn-p');
  return {tabs:tabs.map(t=>[Math.round(t.width),t.height]),seg:r('.cl-bar .k-seg'),select:r('#clSupplier'),add,sameLine:head.top<add.bottom&&head.bottom>add.top,wide:add.width/innerWidth};});
 ok(bar.tabs[0][0]===bar.tabs[1][0]&&bar.tabs.every(t=>t[1]>=44)&&bar.select.height>=44&&bar.add.height>=44,`${at} equal pages, targets of 44 px`);
 ok(bar.sameLine&&bar.wide<.55,`${at} the button sits next to the title, at its own size`);
 ok(width>600?bar.select.left>=bar.seg.right&&Math.abs(bar.select.height-bar.seg.height)<1:bar.select.top>=bar.seg.bottom&&Math.abs(bar.select.width-bar.seg.width)<1,`${at} the supplier list stands beside on a tablet, below on a phone`);
 await page.click('#clTab-closed');
 ok((await visible()).join()==='Matière 4,Matière 3'&&await page.locator('#clPane-waiting').isHidden()&&await page.locator('#clTab-closed').getAttribute('aria-selected')==='true',`${at} one tap shows the closed page alone`);
 await page.keyboard.press('ArrowLeft');ok(await page.evaluate(()=>document.activeElement.id)==='clTab-waiting'&&(await visible()).length===3,`${at} the arrows change page too`);
 // Le fournisseur vaut pour les deux pages ; une page vide le dit.
 await page.selectOption('#clSupplier','Emballages');
 ok((await visible()).length===0&&await page.locator('#clPane-waiting [data-cl-empty]').isVisible()&&(await page.locator('[data-cl-count]').allTextContents()).join()==='0,1',`${at} the numbers follow the supplier, an empty page says so`);
 await page.selectOption('#clSupplier','');ok((await visible()).length===3&&await page.locator('#clPane-waiting [data-cl-empty]').isHidden(),`${at} all suppliers again`);

 // « Envoyée, mais pas les photos » : l'adresse redevient celle de la liste, recharger ne le répète pas.
 await page.goto('http://localhost/kitchen/complaints?photos=lost');ok(page.url()==='http://localhost/kitchen/complaints',`${at} the address is cleaned`);

 // ── Tiroir ──
 await page.locator('.kux-claim',{hasText:'Fraises'}).click();const drawer=page.locator('#clDrawer[open]');
 ok(await drawer.count()===1&&await page.locator('#clDrawerTitle').textContent()==='Fraises <img src=x onerror=alert(1)>',`${at} the drawer opens, its title is the product, as plain text`);
 const box=await page.evaluate(()=>{const d=document.getElementById('clDrawer'),r=s=>d.querySelector(s).getBoundingClientRect(),tiles=[...d.querySelectorAll('.k-tile')].map(t=>t.getBoundingClientRect());
  return {bg:getComputedStyle(d).backgroundColor,x:r('[data-k-close]'),answer:r('.cl-answer'),facts:r('.cl-facts'),foot:r('.cl-foot'),tiles:tiles.map(t=>[Math.round(t.width),t.height]),over:d.querySelector('.k-drawer-b').scrollWidth-d.querySelector('.k-drawer-b').clientWidth,buttons:d.querySelectorAll('button').length,hacked:window.hacked};});
 ok(box.bg==='rgb(255, 255, 255)'&&box.x.width===44&&box.x.height===44,`${at} white drawer with its 44 px cross`);
 ok(box.answer.bottom<=box.facts.top&&box.facts.bottom<box.foot.top&&box.over<=0,`${at} the answer comes first, the numbers last, nothing overflows`);
 ok(new Set(box.tiles.map(t=>t[0])).size===1&&box.tiles.every(t=>t[1]>=44)&&box.buttons===4&&!box.hacked,`${at} equal file tiles, no « Retour » button, no script from the API`);
 // Un fichier : la page dit quand il ne s'ouvre pas, dans le tiroir ; sinon il s'ouvre à part.
 await page.locator('#clDrawer .k-tile').nth(1).click();await page.locator('#clFileMessage .k-msg').waitFor();
 ok(/ne s’ouvre pas/.test(await page.locator('#clFileMessage').textContent())&&asked[0].endsWith('/bb%2F2%22/presigned-url'),`${at} a file that does not open is said in the drawer`);
 answer={ok:true,url:'javascript:alert(1)'};await page.locator('#clDrawer .k-tile').first().click();await page.waitForTimeout(80);
 ok(await page.locator('#clFileMessage .k-msg').count()===1,`${at} only a web address is opened`);
 answer={ok:true,url:'https://files.test/photo'};const popup=context.waitForEvent('page');await page.locator('#clDrawer .k-tile').first().click();
 const opened=await popup;await opened.waitForURL('https://files.test/photo');ok(await page.locator('#clFileMessage').isHidden(),`${at} one tap opens the photo in its own page`);await opened.close();
 await page.click('#clDrawer [data-k-close]');ok(await drawer.count()===0,`${at} the cross closes it`);
 await page.locator('.kux-claim',{hasText:'Matière 5'}).click();ok(await page.locator('#clDrawerTitle').textContent()==='Matière 5'&&await page.locator('#clDrawer .k-tile').count()===0,`${at} another claim replaces the first`);
 await page.keyboard.press('Escape');ok(await drawer.count()===0,`${at} Escape closes it`);

 // ── Formulaire : le motif se choisit, sinon rien ne part ──
 await page.goto('http://localhost/kitchen/complaints/new');
 await page.fill('#complaintSearch','PS-0412');
 ok(/dim\. 21 déc\. 2025/.test(await page.locator('#complaintSearchResults').textContent()),`${at} the delivery day is written like everywhere else`);
 await page.locator('#complaintSearchResults button').first().click();
 ok(/^\(max\. 2\s000\spcs\)$/.test(await page.locator('#qtyMaxLabel').textContent()),`${at} the greatest quantity is written the French way`);
 const reason=page.locator('#complaint_reason_code');
 ok(await reason.inputValue()===''&&await reason.evaluate(n=>n.selectedOptions[0].textContent)==='Choisir un motif'&&await page.locator('#reasonMissing').isHidden(),`${at} no reason is chosen in advance`);
 const grey=await reason.evaluate(n=>getComputedStyle(n).color);
 await page.click('#submit_complaint');await page.waitForTimeout(500);
 ok(posts.length===0&&await page.locator('#reasonMissing').isVisible()&&await reason.getAttribute('aria-invalid')==='true',`${at} nothing is sent without a reason, and the page says why`);
 ok(await page.evaluate(()=>{const n=document.getElementById('complaint_reason_code'),r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.left+20,r.top+r.height/2);return document.activeElement===n&&hit===n;}),`${at} the reason is on screen, not behind a bar, ready to choose`);
 await reason.selectOption('MISSING');
 ok(await page.locator('#reasonMissing').isHidden()&&await reason.evaluate(n=>getComputedStyle(n).color)!==grey,`${at} choosing clears the message and darkens the text`);
 ok(await fits()&&await page.locator('#lotSection').count()===0,`${at} the form fits, without the block to be developed`);
 // Sans réseau, refusée, ou réponse perdue : le formulaire reste rempli, photo comprise, et la page dit quoi faire.
 await page.fill('#product_quantity','3');await page.fill('#description','Boîtes ouvertes');await page.setInputFiles('#attachments_1',{name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from('photo')});
 const kept=()=>page.evaluate(()=>[document.getElementById('product_quantity').value,document.getElementById('description').value,document.getElementById('attachments_1').files.length,document.getElementById('complaint_reason_code').value].join('|')),said=()=>page.locator('#complaintNotice').textContent();
 await context.setOffline(true);await page.click('#submit_complaint');await page.locator('#complaintNotice .k-msg').waitFor();
 ok(posts.length===0&&/n’est pas envoyée/.test(await said())&&await kept()==='3|Boîtes ouvertes|1|MISSING'&&await page.locator('#submit_complaint').isEnabled(),`${at} offline: nothing leaves, nothing is lost`);
 await context.setOffline(false);sending='refused';await page.click('#submit_complaint');await page.waitForFunction(()=>!document.getElementById('submit_complaint').disabled);
 ok(posts.length===1&&/n’est pas envoyée/.test(await said())&&await kept()==='3|Boîtes ouvertes|1|MISSING',`${at} refused: the page stays as it was`);
 sending='cut';await page.click('#submit_complaint');await page.waitForFunction(()=>!document.getElementById('submit_complaint').disabled);
 ok(posts.length===2&&/Nous ne savons pas/.test(await said())&&await page.locator('#complaintNotice button').textContent()==='Voir la liste'&&await kept()==='3|Boîtes ouvertes|1|MISSING',`${at} answer lost: look at the list first`);
 ok(await fits(),`${at} the message fits`);
 sending='ok';await page.click('#submit_complaint');await page.waitForURL('http://localhost/kitchen/complaints');
 ok(posts.length===3&&posts.every(p=>p.path==='/kitchen/complaints/new'&&p.body.includes('name="id_material"')&&p.body.includes('a.jpg')),`${at} sent, with its photo, then the list`);
 ok(errors.length===0,`${at} no page errors: ${errors}`);await context.close();
}}finally{await browser.close();}
console.log(`Complaints browser: ${checks} checks passed`);
})().catch(error=>{console.error(error);process.exitCode=1;});
