// Material stocktaking in the browser: « Filtrer » drawer, client-side filters, and the sticky footer clearance.
// Fixture: run `php bin/material-stocktaking-test.php` first (writes KITCHEN_MATERIAL_FIXTURE_DIR/material-stocktaking.html).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_MATERIAL_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-material-stocktaking');
const fixture=fs.readFileSync(path.join(dir,'material-stocktaking.html'),'utf8');
const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
(async()=>{const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});let checks=0;const ok=(value,label)=>{assert.ok(value,label);checks++;};
try{for(const [width,height,touch] of [[800,1340,true],[390,844,true],[1180,820,false]]){
 const context=await browser.newContext({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],posts=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push('browser prompt');d.dismiss();});let previewStatus=200;
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
  if(url.pathname.startsWith('/kitchen/assets/')){const file=path.join(root,'public',url.pathname.slice('/kitchen/'.length));return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});}
  if(url.pathname.endsWith('/preview')){const {codes}=req.postDataJSON(),known={A1:[100,'Biscuiterie article 1',50],A2:[100,'Biscuiterie article 1',25],B1:[114,'Boissons article 1',6]};
   if(previewStatus!==200)return route.fulfill({status:previewStatus,json:{success:false,reason:'failed'}});
   const items=codes.filter(c=>known[c]).map(c=>({code:c,id_material:known[c][0],name:known[c][1],unit_name:'pcs',package_size_in_base_unit:known[c][2],id_unit:5,quantity:1}));
   return items.length?route.fulfill({json:{success:true,items}}):route.fulfill({status:422,json:{success:false,reason:'no_recognised_codes'}});}
  if(req.method()==='POST'){posts.push([url.pathname,req.postDataJSON()]);return route.fulfill({json:{success:true}});}
  if(url.pathname.includes('/ajax/'))return route.fulfill({json:{success:true,count:0,total:0}});
  return route.fulfill({contentType:'text/html',body:fixture});});
 await page.goto('http://localhost/kitchen/material-stocktaking');await page.locator('#msManualLines .ms-row').first().waitFor();
 const at=`[${width}px]`,rows=()=>page.locator('#msManualLines .ms-row').count(),active=()=>page.evaluate(()=>{const n=document.activeElement;return {id:n.id,cls:n.className,text:n.textContent.trim(),key:n.dataset.filterKey||'',section:n.closest('[data-filter-section]')?.dataset.filterSection||''};});
 ok(await rows()===54,`${at} the whole list is shown first`);
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${at} no horizontal overflow`);
 // Action bar: 8 px above the tab bar, as wide as the list, opaque, its two buttons equal on a tablet.
 const footer=await page.evaluate(()=>{const box=document.getElementById('msManualActions'),bar=box.getBoundingClientRect(),tab=document.querySelector('.app-tabbar-bar').getBoundingClientRect(),list=document.getElementById('msManualLines').getBoundingClientRect(),buttons=[...box.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
  const outside=[...document.querySelectorAll('#msManualLines .ms-row :is(button,input)')].filter(n=>{const q=n.getBoundingClientRect();return q.right>list.right-13||q.left<list.left+13;}).length;
  return {gap:tab.top-bar.bottom,left:bar.left-list.left,right:list.right-bar.right,outside,background:getComputedStyle(box).backgroundColor,widths:buttons.map(b=>Math.round(b.width)),low:Math.min(...buttons.map(b=>b.height)),text:box.textContent};});
 ok(Math.abs(footer.gap-8)<1.5,`${at} the bar stands 8 px above the tab bar (gap ${footer.gap})`);
 ok(Math.abs(footer.left)<=1.5&&Math.abs(footer.right)<=1.5&&footer.outside===0,`${at} the bar is as wide as the list and no row control sticks out`);
 ok(footer.background==='rgb(255, 255, 255)'&&footer.low>=48,`${at} the bar is opaque, its buttons at least 48 px high`);
 ok(width<700||footer.widths[0]===footer.widths[1],`${at} the two actions are equal (${footer.widths})`);
 ok(!/Remplace le stock/.test(footer.text),`${at} the warning is not under the list`);
 // A row: no coloured background, one stepper, targets of 44 px at least.
 ok(await page.evaluate(()=>[...document.querySelectorAll('#msManualLines .ms-row')].slice(0,6).every(row=>getComputedStyle(row).backgroundColor==='rgba(0, 0, 0, 0)'&&[...row.querySelectorAll('button,input')].every(n=>{const q=n.getBoundingClientRect();return q.width>=44&&q.height>=44;}))),`${at} plain rows, targets of 44 px`);
 // « Comme prévu » turns green; a gap is written; an emptied field is not counted again, never 0.
 const first=page.locator('#msManualLines .ms-row').first();
 await first.locator('.ms-expected').click();
 ok(await first.locator('.ms-expected').getAttribute('aria-pressed')==='true'&&await first.locator('input').inputValue()==='1'&&await first.locator('.ms-state').isHidden(),`${at} « Comme prévu » takes the expected quantity`);
 ok(await page.evaluate(()=>getComputedStyle(document.querySelector('#msManualLines .ms-row')).backgroundColor)==='rgba(0, 0, 0, 0)',`${at} a counted row keeps a plain background`);
 await first.locator('.k-step button').last().click();
 ok(await first.locator('.ms-state').textContent()==='+1 pcs'&&await first.locator('.ms-expected').getAttribute('aria-pressed')==='false',`${at} the gap is written next to what was expected`);
 await first.locator('input').fill('');await first.locator('input').blur();
 ok(await first.locator('input').inputValue()===''&&await page.locator('#msManualProgress').textContent()==='54 matières pas comptées',`${at} an emptied field is not counted, never 0`);
 // A quantity that cannot be saved is said on the field itself, and is not counted.
 await first.locator('input').fill('-2');
 ok(await first.locator('input').getAttribute('aria-invalid')==='true'&&await page.locator('#msManualProgress').textContent()==='54 matières pas comptées',`${at} a negative quantity is marked, not counted`);
 await first.locator('input').fill('');
 ok(await first.locator('input').getAttribute('aria-invalid')===null,`${at} emptying the field clears the mark`);
 // Leaving with a count under way asks first; nothing counted, nothing asked.
 const leaves=()=>page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
 ok(await leaves()===true,`${at} an untouched list is left freely`);await first.locator('.ms-expected').click();
 ok(await leaves()===false,`${at} a count under way is not lost without a question`);await first.locator('input').fill('');await first.locator('input').blur();
 // « Filtrer » opens the drawer in one tap.
 await page.click('#msFilterOpen');ok(await page.locator('#msFilterDrawer[open]').count()===1,`${at} drawer opens in one tap`);
 const status=await page.locator('#msStatusTiles .ms-filter-tile').evaluateAll(ns=>ns.map(n=>[n.dataset.filterValue,n.querySelector('small').textContent,Math.round(n.getBoundingClientRect().width)]));
 ok(JSON.stringify(status.map(s=>s.slice(0,2)))==='[["all","54"],["todo","54"],["done","0"]]',`${at} status tiles Tous / À compter / Comptés with counts`);
 ok(new Set(status.map(s=>s[2])).size===1,`${at} status tiles are equal`);
 const tiles=await page.locator('#msCategoryTiles .ms-filter-tile').evaluateAll(ns=>ns.map(n=>[n.querySelector('.ms-filter-tile-label').textContent,n.querySelector('small').textContent]));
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
 const shown=await page.evaluate(()=>({result:!document.getElementById('msFilterResult').hidden,summary:document.getElementById('msFilterSummary').textContent,label:document.getElementById('msFilterLabel').textContent,focus:document.activeElement.textContent,top:document.getElementById('msFilterBar').getBoundingClientRect().top-document.querySelector('.app-topbar').getBoundingClientRect().bottom,end:scrollY+innerHeight>=document.documentElement.scrollHeight-1}));
 ok(shown.result&&shown.summary==='Chocolaterie · À compter · 9 matières'&&shown.label==='Filtrer · 2',`${at} the active filter shows outside the drawer`);
 ok(shown.focus==='Chocolaterie'&&shown.top>=0&&(shown.top<40||shown.end),`${at} the filtered list starts under the top bar (or the page is too short to scroll), its heading focused`);
 // « Matière suivante à compter »: every focused row lands clear of the footer and of the top bar.
 for(let i=0;i<9;i++){
  await page.click('#msNextManual');
  const r=await page.evaluate(()=>{const row=document.activeElement.closest('.ms-row'),q=row.getBoundingClientRect(),f=document.getElementById('msManualActions').getBoundingClientRect(),t=document.querySelector('.app-topbar').getBoundingClientRect();return {name:row.querySelector('strong').textContent,below:q.top-t.bottom,above:f.top-q.bottom};});
  ok(r.name==='Chocolaterie article '+(i+1)&&r.below>=0&&r.above>=0,`${at} next row ${r.name} is clear of the bars (${Math.round(r.below)} / ${Math.round(r.above)})`);
  await page.keyboard.type(String(i%3));
 }
 ok(await page.locator('#msManualProgress').textContent()==='45 matières pas comptées',`${at} the bar says what is left to count`);
 // Category done: the next tap moves the filter to the next category still to count.
 await page.click('#msNextManual');
 ok(await page.locator('#msFilterSummary').textContent()==='Biscuiterie · À compter · 14 matières'&&(await active()).cls===''&&await page.evaluate(()=>document.activeElement.dataset.materialId==='100'),`${at} then moves on to the next category to count`);
 // Saving while lines are missing shows the next one instead of writing.
 await page.click('#msSaveManual');ok(posts.length===0&&await page.evaluate(()=>document.activeElement.matches('#msManualLines input')),`${at} saving with lines left shows the next one to count`);
 // Status « Comptés » keeps only counted lines.
 await page.click('#msFilterOpen');await page.click('#msStatusTiles [data-filter-value="done"]');
 ok(await page.locator('#msStatusTiles [data-filter-value="done"] small').textContent()==='0'&&await rows()===0&&await page.locator('.ms-empty').count()===1,`${at} « Comptés » in Biscuiterie is empty, with a message`);
 await page.click('#msCategoryTiles [data-filter-value=""]');ok(await rows()===9,`${at} « Comptés » over all categories lists the 9 counted lines`);
 await page.keyboard.press('Escape');ok(await page.locator('#msFilterDrawer[open]').count()===0&&(await active()).id==='msFilterOpen',`${at} Escape closes the drawer and gives focus back to « Filtrer »`);
 // Clear from outside the drawer.
 await page.click('#msFilterClear');
 ok(await rows()===54&&await page.locator('#msFilterResult').isHidden()&&await page.locator('#msFilterLabel').textContent()==='Filtrer',`${at} « Effacer » shows the whole list again`);
 // End of the list: the last row is above the footer.
 await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
 ok(await page.evaluate(()=>{const rows=document.querySelectorAll('#msManualLines .ms-row');return document.getElementById('msManualActions').getBoundingClientRect().top-rows[rows.length-1].getBoundingClientRect().bottom>=0;}),`${at} the last row ends above the footer`);
 // Search ignores accents and ligatures.
 await page.fill('#msSearch','oeufs');ok(await rows()===3&&await page.locator('#msFilterSummary').textContent()==='3 matières',`${at} search « oeufs » finds Œufs`);
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${at} still no horizontal overflow`);
 // Drawer: the shared one, white, with a 44 px cross that closes it.
 await page.click('#msFilterClear');await page.click('#msFilterOpen');
 ok(await page.evaluate(()=>{const d=document.getElementById('msFilterDrawer'),x=d.querySelector('[data-k-close]').getBoundingClientRect();return d.classList.contains('k-drawer')&&getComputedStyle(d).backgroundColor==='rgb(255, 255, 255)'&&x.width===44&&x.height===44;}),`${at} the filter drawer is the shared one`);
 await page.click('#msFilterDrawer [data-k-close]');ok(await page.locator('#msFilterDrawer[open]').count()===0,`${at} its cross closes it`);
 // Everything counted: the bar says so, and saving asks once in the page's own window.
 await page.evaluate(()=>document.querySelectorAll('.ms-expected').forEach(b=>b.click()));
 ok(await page.locator('#msManualProgress').textContent()==='54 sur 54',`${at} all counted`);
 await page.click('#msSaveManual');
 ok(await page.locator('#msConfirm[open]').count()===1&&/Remplace le stock de toutes les matières/.test(await page.locator('#msConfirm').textContent())&&posts.length===0,`${at} the window says what saving replaces, nothing is written yet`);
 await page.click('#msConfirm [data-k-close]');ok(posts.length===0&&await page.locator('#msConfirm[open]').count()===0,`${at} « Revenir » writes nothing`);
 // Scanner: one row per material, no digits; the trash removes every scan of that material.
 await page.click('[data-pane="scanner"]');ok((await active()).id==='msCode',`${at} the scan field is ready`);
 const scan=async code=>{await page.keyboard.type(code);await page.keyboard.press('Enter');await page.waitForTimeout(80);};
 await scan('A1');await scan('A2');await scan('B1');
 ok(JSON.stringify(await page.locator('.ms-scanned').evaluateAll(rows=>rows.map(r=>[...r.querySelectorAll('b,span')].map(n=>n.textContent))))===JSON.stringify([['Biscuiterie article 1','2 emballages','75 pcs'],['Boissons article 1','1 emballage','6 pcs']]),`${at} one row per material with packs and quantity`);
 ok(!/A1|A2|B1/.test(await page.locator('#msScanner').innerText()),`${at} the codes are not shown`);
 ok(await page.locator('#msZeroCount').textContent()==='52 matières passeront à 0'&&await page.locator('#msScannerProgress').textContent()==='2 sur 54',`${at} what will go to 0 is counted`);
 await page.click('#msZero summary');ok(await page.locator('#msZeroNames').isVisible(),`${at} one tap opens the names`);
 await scan('nope');ok(/pas reconnu/.test(await page.locator('#msNotice').textContent())&&await page.locator('.ms-scanned').count()===2&&await page.locator('#msSaveScanner').isEnabled(),`${at} an unknown code is said, and dropped`);
 // The check fails: the scan is kept, saving waits, one tap tries again.
 previewStatus=503;await scan('B1');ok(await page.locator('#msSaveScanner').isDisabled(),`${at} a scan that is not checked cannot be saved`);
 previewStatus=200;await page.click('#msNotice button');await page.waitForTimeout(80);
 ok(await page.locator('.ms-scanned-packs').last().textContent()==='2 emballages'&&await page.locator('#msNotice').isHidden()&&await page.locator('#msSaveScanner').isEnabled(),`${at} trying again keeps the scan`);
 await page.locator('.ms-scanned button').first().click();
 ok(await page.locator('.ms-scanned').count()===1&&await page.locator('#msZeroCount').textContent()==='53 matières passeront à 0',`${at} the trash removes every scan of the material`);
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${at} no horizontal overflow in the scanner`);
 await page.click('#msSaveScanner');ok(/53 matières passeront à 0/.test(await page.locator('#msConfirm').textContent())&&posts.length===0,`${at} the window repeats what goes to 0`);
 await page.click('#msConfirmSave');await page.waitForTimeout(80);
 ok(posts.length===1&&posts[0][0].endsWith('/save')&&JSON.stringify(posts[0][1])==='{"type":"scanner","codes":["B1","B1"]}',`${at} saved once, with the remaining codes`);
 // La page neuve redit que c'est enregistré, une seule fois.
 await page.waitForEvent('load');await page.locator('#msNotice .k-msg.is-ok').waitFor();
 ok(/enregistré/.test(await page.locator('#msNotice').textContent()),`${at} the fresh page still says it is saved`);
 await page.reload();ok(await page.locator('#msNotice').isHidden(),`${at} and only once`);
 ok(errors.length===0,`${at} no page errors: ${errors.join(' | ')}`);
 await context.close();
}}finally{await browser.close();}
console.log(`Kitchen material stocktaking browser: ${checks} checks passed`);
})().catch(error=>{console.error(error);process.exit(1);});
