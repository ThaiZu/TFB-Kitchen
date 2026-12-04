// Material stocktaking in the browser: « Filtres » drawer, client-side filters, and the sticky footer clearance.
// Fixture: run `php bin/material-stocktaking-test.php` first (writes KITCHEN_MATERIAL_FIXTURE_DIR/material-stocktaking.html).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_MATERIAL_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-material-stocktaking');
const fixture=fs.readFileSync(path.join(dir,'material-stocktaking.html'),'utf8');
const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
(async()=>{const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});let checks=0;const ok=(value,label)=>{assert.ok(value,label);checks++;};
try{for(const [width,height,touch] of [[800,1340,true],[390,844,true],[1180,820,false]]){
 const context=await browser.newContext({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],posts=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
  if(url.pathname.startsWith('/kitchen/assets/')){const file=path.join(root,'public',url.pathname.slice('/kitchen/'.length));return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});}
  if(req.method()==='POST'){posts.push(url.pathname);return route.fulfill({json:{success:true}});}
  if(url.pathname.includes('/ajax/'))return route.fulfill({json:{success:true,count:0,total:0}});
  return route.fulfill({contentType:'text/html',body:fixture});});
 await page.goto('http://localhost/kitchen/material-stocktaking');await page.locator('#msManualLines .ms-row').first().waitFor();
 const at=`[${width}px]`,rows=()=>page.locator('#msManualLines .ms-row').count(),active=()=>page.evaluate(()=>{const n=document.activeElement;return {id:n.id,cls:n.className,text:n.textContent.trim(),key:n.dataset.filterKey||'',section:n.closest('[data-filter-section]')?.dataset.filterSection||''};});
 ok(await rows()===54,`${at} the whole list is shown first`);
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${at} no horizontal overflow`);
 // Sticky footer: flush on the tab bar, as wide as the card, and no row control sticks out beside it.
 const footer=await page.evaluate(()=>{const bar=document.getElementById('msManualActions').getBoundingClientRect(),tab=document.querySelector('.app-tabbar-bar').getBoundingClientRect(),card=document.querySelector('.ms-card').getBoundingClientRect();
  const outside=[...document.querySelectorAll('#msManualLines .ms-row :is(button,input)')].filter(n=>{const q=n.getBoundingClientRect();return q.right>bar.right-14||q.left<bar.left+14;}).length;
  return {gap:tab.top-bar.bottom,left:bar.left-card.left,right:card.right-bar.right,outside,background:getComputedStyle(document.getElementById('msManualActions')).backgroundColor};});
 ok(Math.abs(footer.gap)<1,`${at} footer sits on the tab bar (gap ${footer.gap})`);
 ok(footer.left<=1.5&&footer.right<=1.5&&footer.outside===0,`${at} footer covers the card width and nothing peeks out beside it`);
 ok(footer.background==='rgb(255, 255, 255)',`${at} footer is opaque`);
 // « Filtres » opens the drawer in one tap.
 await page.click('#msFilterOpen');ok(await page.locator('#msFilterDrawer[open]').count()===1,`${at} drawer opens in one tap`);
 const status=await page.locator('#msStatusTiles .ms-filter-tile').evaluateAll(ns=>ns.map(n=>[n.dataset.filterValue,n.querySelector('small').textContent,Math.round(n.getBoundingClientRect().width)]));
 ok(JSON.stringify(status.map(s=>s.slice(0,2)))==='[["all","54"],["todo","54"],["done","0"]]',`${at} status tiles Tous / À compter / Comptés with counts`);
 ok(new Set(status.map(s=>s[2])).size===1,`${at} status tiles are equal`);
 const tiles=await page.locator('#msCategoryTiles .ms-filter-tile').evaluateAll(ns=>ns.map(n=>[n.querySelector('span span').textContent,n.querySelector('small').textContent]));
 ok(JSON.stringify(tiles)===JSON.stringify([['Toutes les catégories','54'],['Biscuiterie','14'],['Boissons','6'],['Chocolaterie','9'],['Emballages','12'],['Entremets - 4/6 personnes','5'],['Étiquettes','4'],['Œufs','3'],['Sans catégorie','1']]),`${at} one tile per category with its number of materials, « Sans catégorie » last`);
 const grid=await page.evaluate(()=>{const g=document.getElementById('msCategoryTiles').getBoundingClientRect(),rows=new Map();for(const t of document.querySelectorAll('#msCategoryTiles .ms-filter-tile')){const q=t.getBoundingClientRect(),k=Math.round(q.top);(rows.get(k)||rows.set(k,[]).get(k)).push(q);}
  return [...rows.values()].every(r=>new Set(r.map(q=>Math.round(q.width))).size===1&&Math.abs(r[0].left-g.left)<1&&Math.abs(r.at(-1).right-g.right)<1)&&[...document.querySelectorAll('#msFilterDrawer button')].every(b=>{const q=b.getBoundingClientRect();return q.height>=44&&q.width>=44;});});
 ok(grid,`${at} each row of tiles is equal and spread over the full width; drawer targets are at least 44 px`);
 ok((await active()).section==='status',`${at} focus starts on the first step`);
 // One tap applies; focus moves to the next step, then to « Voir N matières ».
 await page.click('#msStatusTiles [data-filter-value="todo"]');
 ok((await active()).section==='category',`${at} after the status, focus moves to the categories`);
 await page.click('#msCategoryTiles [data-filter-value="Chocolaterie"]');
 ok(await rows()===9,`${at} the list behind is filtered at once`);
 ok((await active()).id==='msFilterApply'&&/9/.test((await active()).text),`${at} the last choice leads to « Voir 9 matières »`);
 await page.click('#msFilterApply');
 ok(await page.locator('#msFilterDrawer[open]').count()===0,`${at} the drawer closes`);
 const shown=await page.evaluate(()=>({result:!document.getElementById('msFilterResult').hidden,summary:document.getElementById('msFilterSummary').textContent,label:document.getElementById('msFilterLabel').textContent,focus:document.activeElement.textContent,top:document.getElementById('msFilterBar').getBoundingClientRect().top-document.querySelector('.app-topbar').getBoundingClientRect().bottom}));
 ok(shown.result&&shown.summary==='Chocolaterie · À compter · 9 matières'&&shown.label==='Filtres (2)',`${at} the active filter shows outside the drawer`);
 ok(shown.focus==='Chocolaterie'&&shown.top>=0&&shown.top<40,`${at} the filtered list starts under the top bar, its heading focused`);
 // « Matière suivante à compter »: every focused row lands clear of the footer and of the top bar.
 for(let i=0;i<9;i++){
  await page.click('#msNextManual');
  const r=await page.evaluate(()=>{const row=document.activeElement.closest('.ms-row'),q=row.getBoundingClientRect(),f=document.getElementById('msManualActions').getBoundingClientRect(),t=document.querySelector('.app-topbar').getBoundingClientRect();return {name:row.querySelector('strong').textContent,below:q.top-t.bottom,above:f.top-q.bottom};});
  ok(r.name==='Chocolaterie article '+(i+1)&&r.below>=0&&r.above>=0,`${at} next row ${r.name} is clear of the bars (${Math.round(r.below)} / ${Math.round(r.above)})`);
  await page.keyboard.type(String(i%3));
 }
 ok(await page.locator('#msManualProgress').textContent()==='9 sur 54 comptés',`${at} progress counts the typed quantities`);
 // Category done: the next tap moves the filter to the next category still to count.
 await page.click('#msNextManual');
 ok(await page.locator('#msFilterSummary').textContent()==='Biscuiterie · À compter · 14 matières'&&(await active()).cls===''&&await page.evaluate(()=>document.activeElement.dataset.materialId==='100'),`${at} then moves on to the next category to count`);
 // Saving while lines are missing shows the next one instead of writing.
 await page.click('#msSaveManual');ok(posts.length===0&&await page.evaluate(()=>document.activeElement.matches('#msManualLines input')),`${at} saving with lines left shows the next one to count`);
 // Status « Comptés » keeps only counted lines.
 await page.click('#msFilterOpen');await page.click('#msStatusTiles [data-filter-value="done"]');
 ok(await page.locator('#msStatusTiles [data-filter-value="done"] small').textContent()==='0'&&await rows()===0&&await page.locator('.ms-empty').count()===1,`${at} « Comptés » in Biscuiterie is empty, with a message`);
 await page.click('#msCategoryTiles [data-filter-value=""]');ok(await rows()===9,`${at} « Comptés » over all categories lists the 9 counted lines`);
 await page.keyboard.press('Escape');ok(await page.locator('#msFilterDrawer[open]').count()===0&&(await active()).id==='msFilterOpen',`${at} Escape closes the drawer and gives focus back to « Filtres »`);
 // Clear from outside the drawer.
 await page.click('#msFilterClear');
 ok(await rows()===54&&await page.locator('#msFilterResult').isHidden()&&await page.locator('#msFilterLabel').textContent()==='Filtres',`${at} « Effacer les filtres » shows the whole list again`);
 // End of the list: the last row is above the footer.
 await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
 ok(await page.evaluate(()=>{const rows=document.querySelectorAll('#msManualLines .ms-row');return document.getElementById('msManualActions').getBoundingClientRect().top-rows[rows.length-1].getBoundingClientRect().bottom>=0;}),`${at} the last row ends above the footer`);
 // Search ignores accents and ligatures.
 await page.fill('#msSearch','oeufs');ok(await rows()===3&&await page.locator('#msFilterSummary').textContent()==='3 matières',`${at} search « oeufs » finds Œufs`);
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${at} still no horizontal overflow`);
 ok(errors.length===0,`${at} no page errors: ${errors.join(' | ')}`);
 await context.close();
}}finally{await browser.close();}
console.log(`Kitchen material stocktaking browser: ${checks} checks passed`);
})().catch(error=>{console.error(error);process.exit(1);});
