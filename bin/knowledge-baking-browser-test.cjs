const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_BAKING_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-baking');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;
try{for(const width of [1920,1280,1024,768,390,320]){
 let fixture='pl',writes=0;const errors=[];const page=await browser.newPage({viewport:{width,height:1000},hasTouch:width<=1024,reducedMotion:'reduce'});page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;if(req.method()==='POST')writes++;
 if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill({contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});}
 if(p.endsWith('.jpg'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#f6dcac"/><circle cx="200" cy="100" r="90" fill="#c78a42"/></svg>'});
 if(p.includes('/ajax/'))return route.fulfill({json:{success:true,count:0,total:0,items:[]}});
 return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(dir,'baking-'+fixture+'.html'))});});
 await page.goto('http://kitchen.test/kitchen/knowledge/products/101');
 await page.screenshot({path:path.join(dir,'general-'+width+'.png')});
 const photo=page.locator('.fiche-hero>img');await photo.waitFor();const box=await page.locator('.fiche-hero').boundingBox();assert.ok(Math.abs(box.width-box.height)<2,'Square hero on every viewport');assert.equal(await photo.evaluate(node=>getComputedStyle(node).objectFit),'contain');checks+=2;
 assert.equal(await page.locator('#ficheBakingPanel').isVisible(),true,'Baking is a section, always shown');assert.equal(await page.locator('[role=tab],[role=tablist]').count(),0,'No duplicated general/baking toggle');await photo.click();assert.equal(await page.locator('#ficheLightbox').isVisible(),true);await page.keyboard.press('Escape');checks+=3;
 const bakingLink=page.locator('.fiche-section-nav a[href="#ficheBakingPanel"]');await bakingLink.click();assert.equal(await bakingLink.getAttribute('aria-current'),'location');assert.equal(await page.locator('#ficheBakingTitle').evaluate(node=>node===document.activeElement),true,'Section title takes focus');{const bar=await page.locator('.fiche-section-nav').boundingBox(),title=await page.locator('#ficheBakingTitle').boundingBox();assert.ok(title.y>=bar.y+bar.height-1,'Section title is not hidden under the sticky bar');}assert.equal(await page.locator('[data-baking-stage]:visible').count(),3);assert.equal(await page.locator('[data-baking-shop]:visible').count(),1,'The shop has its own block');assert.ok((await page.locator('#ficheBakingPanel').innerText()).includes('180'));assert.ok((await page.locator('#ficheBakingPanel').innerText()).includes('190'));assert.equal(await page.locator('#ficheBakingPanel script').count(),0);assert.equal(await page.locator('#ficheBakingPanel input').count(),0);checks+=9;
 assert.match(await page.locator('[data-baking-stage="11"] [data-baking-row="oven"]').innerText(), /Main oven.*7/s);checks++;
 const instructions = page.locator('#ficheBakingPanel');
 assert.equal(await instructions.locator('[data-baking-note="notes_1"]').innerText(), 'Leave a gap\nKeep trays even');
 assert.equal(await instructions.locator('[data-baking-note="notes_2"]').innerText(), 'Check <script>example()</script>\nCool on rack');
 checks += 5;
 for (const kind of ['correct', 'incorrect']) {
    const buttons = instructions.locator(`[data-baking-gallery="${kind}"] button`);
    assert.equal(await buttons.count(), 2);
    await buttons.first().focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#ficheLightbox').isVisible(), true);
    assert.match(await page.locator('#ficheLightboxImg').getAttribute('src'), new RegExp(`${kind}-1[.]jpg$`));
    await page.keyboard.press('Escape');
    assert.equal(await buttons.first().evaluate(node => node === document.activeElement), true);
    checks += 4;
 }
 // Four equal figures: a row on a tablet, two by two on a phone; every label and number whole.
 assert.deepEqual(await page.locator('[data-baking-stage="11"] [data-baking-tile]').evaluateAll(tiles => {
    const boxes = tiles.map(tile => tile.getBoundingClientRect());
    return [new Set(boxes.map(b => Math.round(b.width))).size, new Set(boxes.map(b => Math.round(b.height))).size, new Set(boxes.map(b => Math.round(b.top))).size,
        tiles.every(tile => [...tile.querySelectorAll('dt,b')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 1.8 * parseFloat(getComputedStyle(e).fontSize)))];
 }), [1, 1, width > 700 ? 1 : 2, true], 'Four equal figures at ' + width);
 // The labels of the instructions never run into their text.
 assert.equal(await page.locator('#ficheBakingPanel .bk-rows > div').evaluateAll(rows => rows.every(row => row.children[0].scrollWidth <= row.children[0].clientWidth + 1 && row.children[0].getBoundingClientRect().right <= row.children[1].getBoundingClientRect().left)), true, 'Labels and texts apart at ' + width);
 checks += 2;
 await page.locator('[data-baking-stage="11"]').scrollIntoViewIfNeeded();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('#ficheBakingPanel').screenshot({ path: path.join(dir, 'baking-panel-' + width + '.png') });
 await page.screenshot({path:path.join(dir,'baking-'+width+'.png'),fullPage:false});
 checks++;
 await page.goto('http://kitchen.test/kitchen/knowledge/products/101#ficheBakingPanel');assert.equal(await page.locator('.fiche-section-nav a[href="#ficheBakingPanel"]').getAttribute('aria-current'),'location','Deep link marks its section');{const bar=await page.locator('.fiche-section-nav').boundingBox(),title=await page.locator('#ficheBakingTitle').boundingBox();assert.ok(title.y>=bar.y+bar.height-1&&title.y<bar.y+bar.height+60,'Deep link opens just below the sticky bar');}assert.ok((await page.locator('.fiche-section-nav a').allTextContents()).length>=2);checks+=3;
 for(const state of ['empty','unavailable']){fixture=state;await page.goto('http://kitchen.test/kitchen/knowledge/products/101');assert.ok((await page.locator('#ficheBakingPanel').innerText()).trim().length>20);assert.equal(await page.locator('[data-baking-stage]').count(),0);assert.equal(await page.locator('#ficheBakingPanel').isVisible(),true);checks+=3;}
 fixture = 'partial';
 await page.goto('http://kitchen.test/kitchen/knowledge/products/101');
 assert.equal(await instructions.locator('[data-baking-note="notes_2"]').innerText(), 'Partial configuration\nWithout a shop program');
 assert.equal(await instructions.locator('[data-baking-gallery],[data-baking-tile],[data-baking-note="notes_1"]').count(), 0);
 checks += 3;
 // In every language: no label cut in two, on any width.
 for (const lang of ['fr', 'nl', 'en', 'it', 'pl']) {
    fixture = lang;
    await page.goto('http://kitchen.test/kitchen/knowledge/products/101');
    assert.deepEqual(await page.locator('#ficheBakingPanel :is(.bk-rows,.bk-tiles) dt').evaluateAll(list => list.filter(e => e.getBoundingClientRect().height > 30 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)), [], 'Whole labels in ' + lang + ' at ' + width);
    checks++;
 }
 // One pass in the oven and a shop that does it another way: its value right under the figure, one list, no title.
 fixture = 'shop';
 await page.goto('http://kitchen.test/kitchen/knowledge/products/101');
 assert.match(await page.locator('[data-baking-tile="temperature"]').innerText(), /180\s°C\s+Ici\s:\s190\s°C/);
 assert.equal(await page.locator('[data-baking-tile="temperature"]').evaluate(tile => tile.querySelector('strong').getBoundingClientRect().top >= tile.querySelector('b').getBoundingClientRect().bottom), true);
 // Whatever is written under them, the figures stay on one line.
 assert.equal(await page.locator('[data-baking-tile] b').evaluateAll(list => new Set(list.slice(0, 2).map(b => Math.round(b.getBoundingClientRect().top))).size === 1 && list.every(b => b.getBoundingClientRect().height < 40)), true, 'Figures aligned and whole at ' + width);
 checks++;
 assert.deepEqual([await page.locator('#ficheBakingPanel h3').count(), await page.locator('#ficheBakingPanel .bk-rows').count()], [0, 1]);
 assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
 await page.locator('#ficheBakingPanel').screenshot({ path: path.join(dir, 'baking-shop-' + width + '.png') });
 checks += 4;
 assert.equal(writes,0);assert.deepEqual(errors,[]);checks+=2;await page.close();
}console.log('Knowledge baking browser: '+checks+' checks PASS');}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1)});
