// Une commande et son formulaire dans le navigateur : créer, modifier, annuler, échecs et retours.
// Lit les pages écrites par bin/order-form-test.php (lancer celui-ci d'abord).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_ORDERS_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-orders');
const read=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8'),B='http://localhost/kitchen';
const LIST='<!doctype html><body style="margin:0"><div id="or" style="height:4000px"></div><a id="open" style="position:absolute;top:1500px" href="/kitchen/orders/1042">1042</a><a id="new" style="position:absolute;top:1400px" href="/kitchen/orders/new">+</a><script src="/kitchen/assets/js/orders-back.js"></script><script>OrdersBack.restore()</script>';
(async()=>{
 const launch=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{};
 const browser=await chromium.launch({headless:true,...launch});let checks=0;
 const ok=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},yes=(v,m)=>{assert.ok(v,m);checks++;};
 try{
  for(const [width,height,lang=''] of [[1180,820],[390,844],[360,740,'-pl']]){
   const mobile=width<700,fr=!lang,page=await browser.newPage({viewport:{width,height},locale:'fr-BE',timezoneId:'Europe/Brussels'}),errors=[],sent=[],dialogs=[];
   page.on('pageerror',e=>errors.push(e.message));let accept=true;page.on('dialog',d=>{dialogs.push(d.type());accept?d.accept():d.dismiss();});
   let answer={status:201,json:{status:'success',inserted_id:1042}},wait=0,guest=false,nl=false;
   await page.route('**/*',async route=>{
    const r=route.request(),p=new URL(r.url()).pathname;
    if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')));return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
    if(/\/ajax\/(client-orders|clients)/.test(p)&&r.method()!=='GET'){sent.push([r.method(),p.replace('/kitchen',''),r.postDataJSON()]);if(wait)await new Promise(f=>setTimeout(f,wait));return answer==='cut'?route.abort():route.fulfill(answer).catch(()=>{});}
    const name={'/kitchen/orders/new':'form-new','/kitchen/orders/1042':'form-order','/kitchen/orders/1042/edit':'form-edit'}[p];
    if(p==='/kitchen/orders/1045/edit')return route.fulfill({contentType:'text/html',body:read('form-portions')});
    if(nl&&name)return route.fulfill({contentType:'text/html',body:read(name+'-nl')});
    if(name)return route.fulfill({contentType:'text/html',body:guest?read(name+lang).replace('"client":302','"client":null'):read(name+lang)});
    if(p==='/kitchen/orders')return route.fulfill({contentType:'text/html',body:LIST});
    return route.fulfill({json:{}});
   });
   const $=(s,o)=>page.locator(s,o),text=async s=>(await $(s).innerText()).replace(/[\s\u00a0]+/g,' ').trim(),step=async()=>page.evaluate(()=>[...document.querySelectorAll('.of-steps>section')].filter(s=>!s.hidden).map(s=>s.id.split('-').pop()).join());
   const fits=async w=>yes(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),w+' : no sideways scroll at '+width);
   const tile=id=>$(`#ofShelves .of-prod[data-id="${id}"]`);

   /* ---- Les portions ---- */
   await page.goto(B+'/orders/1045/edit');await tile('7:12').waitFor();
   ok(await $('#ofShelves .of-prod[data-id] strong').allTextContents(),['Tarte aux fraises · 1/2','Croissant au beurre','Tarte aux fraises','Quiche · 1/4'],'A half and a whole tart: two tiles');
   ok(await $('#ofTicket b').allTextContents(),['1 × 1/2','2','1','3 × 1/4'],'The ticket says the portion');await fits('portions');
   await tile(7).locator('[data-k-more]').click();ok(await $('#ofTicket b').allTextContents(),['1 × 1/2','2','2','3 × 1/4'],'One more whole tart, not one more half');
   await tile('7:12').locator('[data-k-more]').click();ok(await $('#ofTicket b').allTextContents(),['2 × 1/2','2','2','3 × 1/4']);

   /* ---- Créer ---- */
   await page.goto(B+'/orders?from=2026-12-24&to=2026-12-30&view=hours');await page.evaluate(()=>scrollTo(0,1200));await $('#new').click();await page.waitForURL('**/orders/new');
   ok(await step(),'customer');await fits('client');
   ok(await $('#clientList button').count(),3);yes((await text('#clientList')).includes('Cabinet <b>Lemaire</b></script>'),'A name is text, never markup');
   await $('#clientSearch').fill('0000 02');ok(await $('#clientList button').count(),1,'Found by phone, spaces or not');await $('#clientSearch').fill('zzz');ok(await $('#clientList button').count(),0);await $('#clientSearch').fill('dubois');
   await $('#clientList button').click();
   ok(await step(),'products','One tap on the client goes on to the products');ok(await text('#ofClientTab'),'Claire Dubois','The tab carries the name');
   yes(await $('#toPickup').isDisabled(),'Nothing chosen yet');ok(await $('.of-shelf').count(),3,'Three shelves, the products without one included');await fits('rayons');
   await $('.of-shelf').first().click();ok(await $('.of-shelfbar h2').innerText(),'Viennoiseries');ok(await $('#ofShelves .of-prod').count(),3);
   await tile(1).locator('.of-add').click();await tile(1).locator('[data-k-more]').click();ok(await tile(1).locator('input').inputValue(),'2');
   await tile(1).locator('input').fill('5');await tile(1).locator('input').press('Tab');
   await tile(2).locator('.of-add').click();await tile(2).locator('.of-add').click();
   ok(await text('.of-side .k-bar-t'),fr?'7 pièces 9,30 €':'7 sztuk 9,30 €');
   await tile(2).locator('[data-k-less]').click();await tile(2).locator('[data-k-less]').click();ok(await tile(2).locator('.k-step').count(),0,'Back to « + » at zero');await tile(2).locator('.of-add').click();
   yes((await tile(4).innerText()).includes(fr?'Sans prix':'Bez ceny'),'No price: said on the tile');await tile(4).locator('.of-add').click();
   ok(await page.evaluate(()=>[...document.querySelectorAll('#ofTicket em')].map(e=>e.textContent.replace(/\u00a0/g,' '))),['6,50 €','1,40 €',''],'No amount for a product without a price');
   ok(await $('#ofTicket').isVisible(),!mobile,'The ticket is on the side on a tablet, a bar on a phone');
   const bar=await $('.of-side .k-bar').evaluate(e=>({p:getComputedStyle(e).position,b:e.getBoundingClientRect().bottom}));ok(bar.p,mobile?'sticky':'static');if(mobile)yes(bar.b<height,'Bar in sight: '+bar.b);await fits('produits');
   await $('#productSearch').fill('tarte');ok(await $('#ofShelves .of-prod').count(),1);await $('#productSearch').fill('zzz');ok(await $('#ofShelves .k-empty').count(),1);await $('#productSearch').fill('');
   ok(await $('#ofShelves .of-prod[data-id]').count(),3,'What is in the order stays at hand under the shelves');
   await $('#toPickup').click();ok(await step(),'pickup');await fits('retrait');
   // Le message ne se cache jamais sous les onglets collés, même la page tout en bas.
   await page.setViewportSize({width,height:560});await page.evaluate(()=>{scrollTo({top:9999,behavior:'instant'});document.getElementById('submitOrderBtn').click();});ok(await $('#orderFormMessage .k-msg.is-warn').count(),1,'Day and time asked for');await page.waitForFunction(()=>{const r=document.querySelector('#orderFormMessage .k-msg').getBoundingClientRect(),n=document.querySelector('.kux-section-nav').getBoundingClientRect();return r.top>=n.bottom&&r.bottom<innerHeight;},null,{timeout:3000});checks++;await page.setViewportSize({width,height});ok(sent.length,0);
   ok(await $('#ofDays>*').count(),8);await $('#ofDays button').nth(2).click();ok(await $('#ofHours>*').count(),9);ok(await $('#orderFormMessage').isHidden(),true,'The message leaves with the first change');
   await $('#ofHours button').nth(2).click();ok(await $('#ofCases [aria-pressed=true]').count(),0);ok(await $('.of-cases [aria-pressed=true]').count(),2);
   await $('#ofHours input').evaluate(e=>{e.value='13:15';e.dispatchEvent(new Event('change',{bubbles:true}));});ok(await text('#ofHours label.on'),'13:15');ok(await $('#ofHours [aria-pressed=true]').count(),0);
   const sizes=await $('.of-cases>*').evaluateAll(l=>l.map(e=>Math.round(e.getBoundingClientRect().height)));yes(sizes.every(h=>h>=(mobile?50:60)),'Easy to touch: '+sizes);
   await $('#orderComment').fill('Bougies <b>');

   // Refus, puis réseau coupé, puis service non commencé : la page reste, le bouton se rallume.
   for(const [a,want] of [[{status:500,json:{status:'error',description:'FAILED_INSERT_ORDER'}},'failed'],['cut','failed'],[{status:403,json:{status:'error',without_shift:true}},'shift']]){
    answer=a;await $('#submitOrderBtn').click();await $('#orderFormMessage .is-error').waitFor();
    ok((await text('#orderFormMessage')),await page.evaluate(k=>JSON.parse(document.getElementById('ofData').textContent).text[k],want));yes(await $('#submitOrderBtn').isEnabled());
   }
   ok(sent.map(x=>x[2].retry),[undefined,true,true],'After a failure the server is asked to look for the order first');
   yes(!(await text('body')).includes('FAILED_'),'No code on screen');ok(await $('#orderComment').inputValue(),'Bougies <b>','Nothing typed is lost');
   // Deux appuis d'affilée : une seule commande.
   sent.length=0;answer={status:201,json:{status:'success',inserted_id:1042}};wait=500;
   await $('#submitOrderBtn').evaluate(b=>{b.click();b.click();});yes(await $('#submitOrderBtn').isDisabled(),'Off from the first tap');ok(sent[0][2].retry,true);delete sent[0][2].retry;
   ok(await text('#submitOrderBtn'),fr?'Enregistrement…':'Zapisywanie…');ok(await $('.of-steps').evaluate(e=>e.inert),true);
   await page.waitForURL('**/orders/1042');wait=0;ok(sent.length,1,'One order for two taps');
   const day=await page.evaluate(()=>{const d=new Date(JSON.parse(document.getElementById('kitData').textContent).today+'T12:00');d.setDate(d.getDate()+2);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;});
   ok(sent[0],['POST','/ajax/client-orders',{id_client:302,pick_up_datetime:day+' 13:15:00',comment:'Bougies <b>',products:[
    {id_product:1,name:'Croissant au beurre',weight:60,item_tax_perc:6,item_discount_value:0,quantity:5,unit_gross_price:1.3,total_gross_value_after_discount:6.5},
    {id_product:2,name:'Pain au chocolat',weight:0,item_tax_perc:6,item_discount_value:0,quantity:1,unit_gross_price:1.4,total_gross_value_after_discount:1.4},
    {id_product:4,name:'Pain suisse',weight:0,item_discount_value:0,quantity:1,unit_gross_price:0,total_gross_value_after_discount:0}]}]);

   /* ---- La commande ---- */
   await $('.od .k-msg.is-ok').waitFor({timeout:5000});checks++; // « Commande enregistrée »
   await fits('commande');
   await page.reload();ok(await $('.od .k-msg.is-ok').count(),0,'Not said again after a reload');
   await $('.k-back').click();await page.waitForURL(/orders\?from=2026-12-24&to=2026-12-30&view=hours$/);await page.waitForFunction(()=>scrollY===1200);checks++; // la vue, les dates et l'endroit
   await $('#open').click();await page.waitForURL('**/orders/1042');
   for(const a of [{status:502,json:{success:false}},{status:200,json:{success:false}},'cut']){
    answer=a;await $('#odCancel').click();await $('#odMessage .is-error').waitFor();ok(await text('#odMessage'),await $('#odCancel').getAttribute('data-failed'));yes(await $('#odCancel').isEnabled()&&page.url().endsWith('/1042'),'Still here, can be tried again');
   }
   accept=false;sent.length=0;await $('#odCancel').click();ok(sent.length,0,'« Non » cancels nothing');accept=true;
   answer={status:200,json:{success:true}};await $('#odCancel').click();await page.waitForURL(/view=hours$/);ok(sent[0].slice(0,2),['DELETE','/ajax/client-orders/1042']);

   /* ---- Modifier ---- */
   sent.length=0;dialogs.length=0;await page.goto(B+'/orders/1042/edit');
   ok(await step(),'products','Edit opens on the products');ok(await page.evaluate(()=>scrollY),0);yes(await $('#submitOrderBtn').isDisabled(),'Grey until something changes');await fits('modifier');
   ok(await text('.of .k-bar-t'),fr?'9 pièces 41,40 €':'9 sztuk 41,40 €');
   nl=true;await page.reload();ok((await text('.of .k-bar-t')).split(' ').slice(-2).join(' '),'€ 41,40','Dutch puts the sign first, as in Vente');await fits('modifier nl');nl=false;await page.reload();
   ok(await $('#ofShelves .of-tiles').first().locator('.of-prod').count(),4,'Every product of the order, even out of the catalogue');
   await tile(1).first().locator('[data-k-more]').click();ok(await text('#ofTotal'),'42,60 €','The price of the order, not the price of today');yes(await $('#submitOrderBtn').isEnabled());
   await tile(1).first().locator('[data-k-less]').click();yes(await $('#submitOrderBtn').isDisabled(),'Back to what it was: grey again');
   await $('.k-back').click();await page.waitForURL('**/orders/1042');ok(dialogs.length,0,'Nothing changed: no question');
   await page.goto(B+'/orders/1042/edit');await tile(66).locator('input').fill('4');await tile(66).locator('input').press('Tab');ok(await text('#ofTotal'),'44,70 €','A discount follows the quantity');
   await tile(55).locator('[data-k-more]').click();ok(await text('#ofTotal'),'47,10 €','Weighed: by 0.1 kg');
   await tile('7:12').first().locator('[data-k-less]').click();await tile('7:12').first().locator('.of-add').click();
   await $('.kux-section-nav a').first().click();await $('#clientList button',{hasText:'Youssef'}).click();ok(await text('#ofTitle'),'Youssef Amrani','The new client shows in the title');
   await $('.k-back').click();const ask=$('dialog.k-drawer');await ask.waitFor();yes(page.url().includes('/edit'));await fits('question');
   await ask.locator('.k-btn-p').click();ok(await $('dialog.k-drawer[open]').count(),0);yes(page.url().includes('/edit'),'« Rester » keeps the page');
   await $('.app-tabbar-bar a[href]:visible').first().click();await ask.waitFor();await page.keyboard.press('Escape');ok(await $('dialog.k-drawer[open]').count(),0,'The bottom bar asks too');
   answer={status:409,json:{success:false,closed:true}};await $('#submitOrderBtn').click();await $('#orderFormMessage .is-error').waitFor();ok(await text('#orderFormMessage'),await page.evaluate(()=>JSON.parse(document.getElementById('ofData').textContent).text.closed));
   answer={status:200,json:{status:'success',success:true}};sent.length=0;dialogs.length=0;await $('#submitOrderBtn').click();await page.waitForURL('**/orders/1042');ok(dialogs.length,0);await $('.od .k-msg.is-ok').waitFor({timeout:5000});
   ok(sent[0],['PATCH','/ajax/client-orders/1042',{id_client:304,pick_up_datetime:'2026-12-24 09:35:20',comment:'Bougies,\nmerci.',products:[
    {id_product:1,name:'Croissant au beurre',weight:60,item_tax_perc:6,item_discount_value:0,quantity:6,unit_gross_price:1.2,total_gross_value_after_discount:7.2},
    {id_product:55,name:'Pâté maison',weight:0,item_tax_perc:6,item_discount_value:0,quantity:.6,unit_gross_price:24,total_gross_value_after_discount:14.4},
    {id_product:66,name:'Quiche retirée du catalogue',weight:0,item_tax_perc:6,item_discount_value:1.4,quantity:4,unit_gross_price:2,total_gross_value_after_discount:6.6},
    {id_product:7,name:'Tarte aux fraises, 6 parts',weight:0,item_tax_perc:6,item_discount_value:0,quantity:1,unit_gross_price:18.9,total_gross_value_after_discount:18.9,note:'Joyeux <b>anniversaire</b>',id_product_portion:12}]}],'What is not touched goes back as it was');
   await page.goto(B+'/orders/1042/edit');await tile(1).first().locator('[data-k-more]').click();await $('.k-back').click();await $('dialog.k-drawer .k-btn').first().click();await page.waitForURL('**/orders/1042');ok(dialogs.length,0,'« Quitter » asks only once');
   guest=true;await page.goto(B+'/orders/1042/edit');await tile(1).first().locator('[data-k-more]').click();sent.length=0;await $('#submitOrderBtn').click();await page.waitForURL('**/orders/1042');ok('id_client' in sent[0][2],false,'A web order without a client card stays without one');guest=false;

   // Le clavier garde sa touche ; ce qu'on écrit compte tout de suite, « Enregistrer » marche du premier appui.
   await page.goto(B+'/orders/1042/edit');const one=tile(1).first(),plus=one.locator('[data-k-more]');await plus.focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');
   ok(await one.locator('input').inputValue(),'8');ok(await plus.evaluate(e=>e===document.activeElement),true,'Focus stays on « + »');
   await one.locator('input').click();await page.keyboard.press('Control+A');await page.keyboard.press('Delete');ok(await one.locator('input').count(),1,'An emptied field waits');await page.keyboard.type('2,5');ok(await one.locator('input').inputValue(),'2,5');yes(await $('#submitOrderBtn').isEnabled(),'On while typing');
   sent.length=0;const at=await $('#submitOrderBtn').boundingBox();await page.mouse.click(at.x+at.width/2,at.y+at.height/2);await page.waitForURL('**/orders/1042');ok(sent[0][2].products[0].quantity,3,'Whole pieces only');
   // Une commande commencée ne se perd pas sans question ; rien de choisi, rien à demander.
   await page.goto(B+'/orders/new');await $('#clientList button').first().click();await $('.k-back').click();await page.waitForURL(u=>u.pathname==='/kitchen/orders');ok(await $('dialog.k-drawer[open]').count(),0);
   await page.goto(B+'/orders/new');await $('#clientList button').first().click();await $('.of-shelf').first().click();await tile(1).locator('.of-add').click();await $('.k-back').click();await ask.waitFor();await ask.locator('.k-btn-p').click();yes(page.url().includes('/orders/new'));
   accept=false;dialogs.length=0;await page.goBack({timeout:1500}).catch(()=>{});yes(page.url().includes('/orders/new'));ok(dialogs,['beforeunload'],'The browser back button asks too');accept=true;
   await $('.k-back').click();await ask.locator('.k-btn').first().click();await page.waitForURL(u=>u.pathname==='/kitchen/orders');

   /* ---- Nouveau client ---- */
   answer={status:500,json:{status:'error',description:'X_CODE'}};sent.length=0;await page.goto(B+'/orders/new');await $('#showClientForm').click();await $('#addClientBtn').click();ok(await $('#clientFormMessage .is-error').count(),1);ok(sent.length,0,'Phone needed');
   await $('#clientPhone').fill('0470 11 22 33');await $('#clientName').fill('Bartholomeus-Maximiliaan');await $('#clientSurname').fill('Vandenbroucke-Van der Straeten');
   await $('#addClientBtn').click();await $('#clientFormMessage .is-error').waitFor();yes(!(await text('#clientFormMessage')).includes('X_CODE')&&await $('#addClientBtn').isEnabled());
   answer={status:201,json:{status:'success',inserted_id:900}};await $('#addClientBtn').click();await page.waitForFunction(()=>!document.getElementById('kux-section-order-products').hidden);
   const name=await $('#ofClientTab').evaluate(e=>({cut:e.scrollWidth>e.clientWidth,h:e.offsetHeight}));yes(name.h<30&&(!mobile||name.cut),'A long name is cut on one line');await fits('nom long');
   // L'API ne rend pas de numéro : la liste, avec la même ligne verte.
   answer={status:201,json:{status:'success'}};await $('.of-shelf').first().click();await tile(1).locator('.of-add').click();await $('#toPickup').click();await $('#ofDays button').nth(1).click();await $('#ofHours button').first().click();await $('#submitOrderBtn').click();
   await page.waitForURL(u=>u.pathname==='/kitchen/orders');checks++;ok(await page.evaluate(()=>sessionStorage.getItem('kitchen_order_saved')),'"list"');
   ok(errors,[]);await page.close();
  }
 }finally{await browser.close();}
 console.log(`PASS: ${checks} checks`);
})().catch(e=>{console.error(e);process.exit(1);});
