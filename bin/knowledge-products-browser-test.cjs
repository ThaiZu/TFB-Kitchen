const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||'/workspace/work/kitchen-layout',root=path.resolve(__dirname,'..'),fixture=fs.readFileSync(path.join(dir,'kitchen-product-cards.html'),'utf8');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{for(const width of [1440,1280,1024,768,390,360]){
 const page=await browser.newPage({viewport:{width,height:1000},isMobile:width<1000||width===1280,hasTouch:width<1000||width===1280}),errors=[];let posts=0;page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;if(req.method()==='POST')posts++;
  if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:p.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
  if(p.includes('/ajax/'))return route.fulfill({json:{success:true,total:0,count:0,items:[]}});
  if(p.endsWith('main.jpg'))return p.includes('/101/')?route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0fcAAAAASUVORK5CYII=','base64')}):route.abort();
  return route.fulfill({contentType:'text/html',body:fixture});
 });
 await page.goto('http://kitchen.test/kitchen/knowledge/products');
 const ids=()=>page.locator('.product-item:not([hidden])').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.productId)).sort((a,b)=>a-b));
 const drawer=page.locator('#kpFilters'),shut=async()=>{if(await drawer.isVisible()){await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});}};
 const choose=async(key,value)=>{
  const button=page.locator('[data-card-filter="'+key+'"][data-filter-value="'+value+'"]');
  if(key==='life'){await shut();if(await button.getAttribute('aria-pressed')!=='true')await button.click();return;}
  if(!await drawer.isVisible())await page.locator('#kpFilter').click();
  await button.click();assert.equal(await drawer.isVisible(),true,'The drawer stays open for the next choice');assert.equal(await button.getAttribute('aria-pressed'),'true');assert.equal(await button.evaluate(n=>n===document.activeElement),true);
 };
 const options=key=>page.locator('[data-card-options='+key+'] button').evaluateAll(nodes=>nodes.map(n=>n.dataset.filterValue)),pressed=key=>page.locator('[data-card-filter="'+key+'"][aria-pressed=true]').getAttribute('data-filter-value'),life=value=>page.locator('[data-card-filter=life][data-filter-value="'+value+'"]');
 const filterText=()=>page.locator('#kpFilter').evaluate(n=>[n.textContent.trim(),n.classList.contains('is-on')]);
 assert.equal(await drawer.isVisible(),false);assert.deepEqual(await ids(),[101,102,103,104,105,106]);assert.equal(await life('').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.kp-chip,.kp-photo-flags,.kp-foot').count(),0);assert.deepEqual(await filterText(),['Filtruj',false]);checks+=4;
 assert.deepEqual(await page.locator('[data-card-filter=life]').evaluateAll(n=>n.map(e=>e.textContent)),['Wszystkie6','Krótka4','Średnia1','Długa1']);assert.equal(await page.locator('main').evaluate(n=>/\b[SML]SL\b/.test([...n.querySelectorAll('.kp-meta')].map(e=>e.textContent).join())),false,'Shelf life is written in plain words');checks+=2;
 await choose('sector','1');assert.deepEqual(await ids(),[101,102]);assert.deepEqual(await options('group'),['','1','2']);assert.deepEqual(await options('category'),['','11','10']);checks+=3;
 await choose('group','2');assert.deepEqual(await options('category'),['','10']);assert.deepEqual(await ids(),[101]);await choose('category','10');assert.deepEqual(await ids(),[101]);assert.equal(await page.locator('#kpFilterSee').innerText(),'Pokaż 1 produkt');checks+=4;
 // Le tiroir fermé, « Filtrer » reste rose avec le nombre de choix ; une durée sans produit est éteinte mais lisible
 await page.locator('#kpFilterSee').click();await drawer.waitFor({state:'hidden'});assert.deepEqual(await filterText(),['Filtruj · 3',true]);assert.equal(await page.locator('#kpFilter').evaluate(n=>n===document.activeElement),true);
 assert.equal(await life('MSL').locator('[data-life-count]').textContent(),'0','Shelf-life without matching products has a zero count');assert.deepEqual(await life('MSL').evaluate(n=>[n.disabled,getComputedStyle(n).opacity,getComputedStyle(n).color]),[true,'1','rgb(103, 91, 81)']);checks+=4;
 await choose('sector','2');assert.equal(await pressed('group'),'','Changing section clears incompatible category');assert.equal(await pressed('category'),'','Changing section clears incompatible subcategory');assert.deepEqual(await options('group'),['','3']);assert.deepEqual(await ids(),[103,106]);assert.deepEqual(await options('category'),['','40','20']);assert.equal(await page.locator('#kpFilterSee').innerText(),'Pokaż 2 produkty');await choose('life','MSL');assert.deepEqual(await ids(),[103]);await choose('group','3');checks+=7;await choose('category','20');assert.deepEqual(await ids(),[103]);await choose('life','');assert.deepEqual(await ids(),[103]);checks+=2;
 await choose('group','');await choose('sector','none');await shut();assert.deepEqual(await ids(),[104,105]);await page.locator('#productSearch').fill('juice');assert.deepEqual(await ids(),[104]);assert.deepEqual(await options('category'),['','30']);checks+=3;await page.locator('#productSearch').fill('does not exist');assert.equal(await page.locator('#noResults').isVisible(),true);assert.equal(await page.locator('#kpFilterSee').textContent(),'Pokaż 0 produktów');assert.deepEqual(await options('sector'),['','none'],'The active choice stays visible when the search leaves nothing');await page.locator('#productSearch').fill('');await choose('sector','');await choose('life','SSL');checks+=2;
 const card=page.locator('[data-product-id="101"] .kp-card'),photo=card.locator('.kp-photo');const cardBox=await card.boundingBox(),photoBox=await photo.boundingBox();assert.ok(Math.abs(photoBox.width/cardBox.width-1)<.02,'Product photo spans the top of its card');assert.equal(await card.evaluate(n=>getComputedStyle(n).borderRadius),'12px');assert.equal(await page.locator('#productionSectorButton').evaluate(n=>getComputedStyle(n).borderRadius),'10px');assert.equal(await page.locator('#tabletWorkerStatus .app-shift-status').evaluate(n=>getComputedStyle(n).borderRadius),'10px');checks+=4;
 await page.locator('[data-product-id="101"]').scrollIntoViewIfNeeded();await page.waitForFunction(()=>document.querySelector('[data-product-id="101"] .kp-photo img')?.naturalWidth>0);assert.equal(await photo.locator('img').isVisible(),true);await choose('life','LSL');await page.waitForFunction(()=>document.querySelector('[data-product-id="104"] img')?.hidden===true);assert.equal(await page.locator('[data-product-id="104"] .kp-photo span').isVisible(),true,'Broken photo keeps a compact placeholder');await choose('life','SSL');assert.equal(await page.locator('#productCount').textContent(),'4 produkty');assert.equal(posts,0);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 // Une rangée sur tablette, deux au téléphone ; rien sous 44 px
 const filterHeight=(await page.locator('.kp-filters').boundingBox()).height;assert.ok(filterHeight<=(width<=480?134:width<=1000?138:78),`Filters remain compact at ${width}px (${filterHeight}px)`);
 assert.deepEqual(await page.locator('.kp-filters :is(.k-search,.k-seg>*,#kpFilter)').evaluateAll(n=>n.map(e=>e.getBoundingClientRect()).filter(r=>r.width<44||r.height<44).length),0);assert.equal(await page.locator('.kp-filters .k-seg>*').evaluateAll(n=>n.every(e=>e.scrollWidth<=e.clientWidth)),true,'Every word of the shelf lives fits its cell');
 await page.locator('#kpFilter').click();assert.equal(await drawer.isVisible(),true);assert.deepEqual(await drawer.locator('.k-tile').evaluateAll(n=>[new Set(n.map(e=>Math.round(e.getBoundingClientRect().width))).size,n.every(e=>e.getBoundingClientRect().height>=48)]),[1,true],'Equal tiles');
 assert.equal(await drawer.locator('.k-tile').last().evaluate(n=>{const was=n.textContent;n.textContent='Entremets et pâtisseriesdefêtetrèslonguesspécialités';const fits=n.scrollWidth<=n.clientWidth;n.textContent=was;return fits;}),true,'A very long word stays inside its tile');checks++;
 await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});assert.equal(await page.locator('#kpFilter').evaluate(n=>n===document.activeElement),true);checks+=5;
 // Défiler garde la rangée sous la barre du haut
 await page.evaluate(()=>scrollTo(0,200));assert.ok(await page.locator('.kp-filters').evaluate(n=>{const r=n.querySelector('.k-search').getBoundingClientRect();return scrollY<5||r.top>=document.querySelector('.app-topbar').getBoundingClientRect().bottom&&r.top<100;}),'The filter row stays under the top bar');await page.evaluate(()=>scrollTo(0,0));checks++;
 await choose('life','');assert.deepEqual(await ids(),[101,102,103,104,105,106]);await choose('life','SSL');checks++;
 if(width<1200||width===1280){const boxes=await page.locator('.product-item:not([hidden])').evaluateAll(nodes=>nodes.slice(0,2).map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y};}));assert.ok(Math.abs(boxes[0].y-boxes[1].y)<2&&boxes[1].x>boxes[0].x);checks++;}
 await choose('life','');await choose('sector','1');await page.locator('#kpFilterClear').click();assert.deepEqual(await ids(),[101,102,103,104,105,106]);assert.equal(await page.locator('#kpFilterClear').isDisabled(),true);await shut();assert.deepEqual(await filterText(),['Filtruj',false]);await choose('life','SSL');checks+=3;
 await page.locator('#productSearch').fill('does not exist');assert.equal(await page.locator('#kpShowAll').isVisible(),true);await page.locator('#kpShowAll').click();assert.equal(await page.inputValue('#productSearch'),'');assert.deepEqual(await ids(),[101,102,103,104,105,106]);await choose('life','SSL');checks+=2;await page.screenshot({path:path.join(dir,'product-cards-'+width+'.png')});checks+=5;
 const listImage=await page.locator('[data-product-id="101"] img').getAttribute('src');await page.route('**/knowledge/products/101',route=>route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(dir,'kitchen-product-detail.html'),'utf8')}));await page.locator('[data-product-id="101"] .kp-card').click();const hero=page.locator('.fiche-hero>img');assert.equal(await hero.getAttribute('src'),listImage);await hero.click();assert.equal(await page.locator('#ficheLightbox').evaluate(n=>n.classList.contains('active')),true);assert.equal(await page.locator('#ficheLightboxImg').getAttribute('src'),await hero.getAttribute('src'));await page.keyboard.press('Escape');assert.equal(await page.locator('#ficheLightbox').evaluate(n=>n.classList.contains('active')),false);checks+=4;
 // The exact same global controls are rectangular on non-production pages as well.
 for(const file of ['kitchen-runtime-navigation.html','kitchen-plan-ready.html']){const html=fs.readFileSync(path.join(dir,file),'utf8');await page.route('**/shell-check',route=>route.fulfill({contentType:'text/html',body:html}));await page.goto('http://kitchen.test/shell-check');assert.equal(await page.locator('#productionSectorButton').evaluate(n=>getComputedStyle(n).borderRadius),'10px');assert.equal(await page.locator('#tabletWorkerStatus .app-shift-status').evaluate(n=>getComputedStyle(n).borderRadius),'10px');checks+=2;}
 await page.close();
 }
 // Global tablet sector defaults the catalogue and narrows dependent options.
 const selected=await browser.newPage();let sectorPosts=0;
 await selected.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;
  if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:p.endsWith('.js')?'application/javascript':'text/css',body:fs.existsSync(f)?fs.readFileSync(f):''});}
  if(p.endsWith('/ajax/production-sector')){if(req.method()==='POST')sectorPosts++;return route.fulfill({json:{success:true,selected:1,items:[{id:1,name:'Bakery'},{id:2,name:'Kitchen'}]}});}
  if(p.includes('/ajax/'))return route.fulfill({json:{success:true,items:[],count:0,total:0}});
  return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(dir,'kitchen-product-cards-sector.html'),'utf8')});
 });
 await selected.goto('http://localhost/kitchen/knowledge/products');
 assert.deepEqual(await selected.locator('.product-item:not([hidden])').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.productId)).sort((a,b)=>a-b)),[101,102]);
 assert.equal(await selected.locator('[data-card-filter="sector"][aria-pressed=true]').getAttribute('data-filter-value'),'1');
 assert.deepEqual(await selected.locator('[data-card-options=group] button').evaluateAll(nodes=>nodes.map(n=>n.dataset.filterValue)),['','1','2']);
 assert.deepEqual(await selected.locator('[data-card-options=category] button').evaluateAll(nodes=>nodes.map(n=>n.dataset.filterValue)),['','11','10']);
 await selected.locator('#productionSectorModal').evaluate(node=>node.dispatchEvent(new Event('show.bs.modal')));
 await selected.locator('#productionSectorList button[data-sector-id="2"]').evaluate(node=>node.click());
 await selected.waitForFunction(()=>location.pathname==='/kitchen/knowledge/products'&&document.readyState==='complete');
 await selected.waitForTimeout(100);assert.equal(sectorPosts,1);assert.ok(selected.url().endsWith('/kitchen/knowledge/products'));checks+=6;
 await selected.close();
 console.log('Kitchen product cards: '+checks+' checks PASS (desktop/tablet/touch/mobile layouts, combined filters, complete default catalogue, photos/fallback, compact cards and global selector corners).');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
