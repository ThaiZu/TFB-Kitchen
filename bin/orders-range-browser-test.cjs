// Commandes à venir (/orders) dans le navigateur : filtres, vues, jours.
// Lit les pages écrites par bin/orders-range-test.php (lancer celui-ci d'abord).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_ORDERS_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-orders');
const read=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8');
(async()=>{
 const launch=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{};
 const browser=await chromium.launch({headless:true,...launch});let checks=0;
 try{
  for(const [width,height] of [[1180,820],[1024,768],[768,1024],[390,844]]){
   const mobile=width<700;
   const page=await browser.newPage({viewport:{width,height}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let fixture='week';
   await page.route('**/*',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')));return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
    if(p==='/kitchen/orders')return route.fulfill({contentType:'text/html',body:read(fixture)});
    return route.fulfill({json:{}});
   });
   const cards=()=>page.locator('.or-ord').count();
   await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25');
   await page.locator('.or-ord').first().waitFor();
   const annotated = page.locator('.or-ord').filter({hasText:'Sac papier <b>test</b>'});
   assert.equal(await annotated.count(),1);
   assert.ok((await annotated.innerText()).includes('Sans <i>sucre</i>'));
   assert.ok((await annotated.innerText()).includes('12 Thon & 8 <b>Club</b>'));checks++;
   // La remarque de la commande se lit sous l'heure et le client, jamais dans la liste des articles.
   const remark=await annotated.evaluate(e=>{const box=s=>{const r=e.querySelector(s).getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom};};
    const ul=e.querySelector('ul');ul.insertAdjacentHTML('beforeend','<li>x</li>'.repeat(12));
    const out={text:e.querySelector('.or-com').textContent,inList:ul.textContent.includes('Sac papier'),com:box('.or-com'),t:box('.or-t'),who:box('.or-who'),ul:box('ul')};
    [...ul.children].slice(-12).forEach(li=>li.remove());return out;});
   assert.equal(remark.text.trim(),'Sac papier <b>test</b>');assert.equal(remark.inList,false);checks+=2;
   assert.ok(Math.abs(remark.com.l-remark.t.l)<=1,'Remark starts under the time');checks++;
   assert.ok(remark.com.t>=remark.who.b&&remark.com.t-remark.who.b<=12,'Remark right under the client, even with a long list: '+JSON.stringify(remark));checks++;
   assert.ok(mobile?remark.com.b<=remark.ul.t:remark.com.r<=remark.ul.l&&Math.abs(remark.ul.t-remark.t.t)<=1,'Remark never touches the items: '+JSON.stringify(remark));checks++;
   assert.equal(await page.locator('.or-com').count(),1,'No remark, no empty line');checks++;
   const tile=await annotated.locator('.or-com').evaluate(e=>{const c=getComputedStyle(e),s=e.querySelector('span'),old=s.textContent,w=()=>e.getBoundingClientRect().width,short=w();s.textContent='Bien cuit '.repeat(40);
    const long=w(),r=e.getBoundingClientRect(),card=e.parentElement.getBoundingClientRect(),ul=e.parentElement.querySelector('ul').getBoundingClientRect();s.textContent=old;
    return {bg:c.backgroundColor,radius:c.borderRadius,hugs:short<long,inside:r.right<=card.right&&(r.right<=ul.left||r.bottom<=ul.top)};});
   assert.deepEqual(tile,{bg:'rgb(251, 238, 223)',radius:'8px',hugs:true,inside:true},'Remark in an apricot tile, as wide as its text');checks++;
   const iconGap=await annotated.locator('.or-com').evaluate(e=>{const s=e.querySelector('span'),old=s.textContent;s.textContent='Bien cuit, merci de couper en tranches fines '.repeat(4);
    const i=e.querySelector('svg'),out=s.getBoundingClientRect().left-i.getBoundingClientRect().right;s.textContent=old;return out;});
   assert.ok(iconGap>=7,'Long remark: the icon keeps its distance, got '+iconGap);checks++;

   // Sans filtre : toutes les commandes, les 8 jours, le compte des commandes non lues.
   assert.equal(await cards(),5);assert.equal(await page.locator('.or-dt').count(),8);assert.equal(await page.locator('.or-day').count(),8);checks+=3;
   assert.equal(await page.locator('#orWithoutLines').isVisible(),true);checks++;
   assert.equal(await page.locator('#orSum').textContent(),'5 commandes · 70 pièces · 1,5 kg','One line under the title: orders, pieces, kilos');checks++;
   assert.equal(await page.locator('#orKpis,#orCaption,.or-when').count(),0);checks++;
   // Les mots et les couleurs du kit, sans icône ; « n° 4812 » ; « Particulier » ne s'écrit pas.
   assert.deepEqual(await page.locator('.or-ord .k-state').evaluateAll(els=>els.map(e=>[e.textContent,e.className.split(' is-')[1],e.parentElement.querySelectorAll('i,svg').length])),
    [['Retirée','idle',0],['Prête','ok',0],['Inconnu','idle',0],['En préparation','run',0],['Nouvelle','idle',0]]);checks++;
   assert.equal(await page.locator('.or-ord').first().locator('.or-t small').textContent(),'n° 4812');checks++;
   assert.deepEqual(await page.locator('.or-ord .or-who small').allTextContents(),['Professionnel · 01 00 00 00 00','06 00 00 00 00','06 00 00 00 00','06 00 00 00 00','06 00 00 00 00']);checks++;
   // La quantité a sa colonne, la note reste sous son produit ; la remarque, vérifiée plus haut, a sa bulle.
   const cols=await annotated.evaluate(e=>{const x=n=>Math.round(n.getBoundingClientRect().left),li=[...e.querySelectorAll('li')];return {names:li.map(l=>x(l.querySelector('span'))),qty:li.slice(0,2).map(l=>x(l.querySelector('b'))),note:x(li[1].querySelector('small')??li[0].querySelector('small')),bubble:e.querySelectorAll('.or-com svg').length,items:li.length,gap:x(li[0].querySelector('span'))-x(li[0].querySelector('b'))};});
   assert.equal(new Set(cols.names).size,1,JSON.stringify(cols));assert.equal(cols.note,cols.names[0]);assert.equal(cols.bubble,1);assert.equal(cols.items,2,'Only the items in the list');assert.equal(new Set(cols.qty).size,1);assert.ok(cols.gap>=52);checks+=6;
   assert.equal(await page.locator('.or-ord',{hasText:'Claire <script>alert(1)</script>'}).count(),1,'Client name shown as text');checks++;
   assert.equal(await page.locator('.or-ord',{hasText:'J. Martin'}).locator('.or-more').textContent(),'Articles non lus — ouvrir la commande');checks++;
   assert.match(await page.locator('.or-ord').first().getAttribute('href'),/\/orders\/4812$/);checks++;
   // D'où vient la commande : un mot discret sous le statut, un camion pour une livraison, rien si l'API ne le dit pas.
   const from=await page.locator('.or-ord').evaluateAll(els=>Object.fromEntries(els.map(e=>{
    const f=e.querySelector('.or-from'),id=e.getAttribute('href').split('/').pop();if(!f)return [id,null];
    const box=(n,text)=>{let r=n.getBoundingClientRect();if(text){const g=document.createRange();g.selectNodeContents(n);r=g.getBoundingClientRect();}return {l:r.left,r:r.right,t:r.top,b:r.bottom};};
    const cs=getComputedStyle(f),truck=getComputedStyle(f,'::before'),st=box(e.querySelector('.k-state')),who=box(e.querySelector('.or-who strong'),true),b=box(f),h=e.offsetHeight;
    const out={text:f.textContent,truck:truck.content!=='none'&&truck.backgroundImage.includes('%23675B51')?truck.width:'',size:parseFloat(cs.fontSize),plain:cs.backgroundColor==='rgba(0, 0, 0, 0)'&&cs.borderTopWidth==='0px',
     right:Math.abs(b.r-st.r)<=1,under:b.t>=st.b-1,clear:who.r<=b.l||who.b<=b.t||who.t>=b.b};
    f.style.display='none';e.classList.remove('or-ord-from');out.grows=h-e.offsetHeight;f.style.display='';e.classList.add('or-ord-from');return [id,out];})));
   assert.equal(from[4815],null,'No origin given: nothing shown');assert.equal(from[4817],null);checks+=2;
   assert.deepEqual([4812,4813,4814].map(id=>from[id]&&from[id].text),['Web','Livraison','Comptoir']);checks++;
   assert.deepEqual([4812,4813,4814].map(id=>from[id].truck),['','18px',''],'The truck of the kit, on deliveries only');checks++;
   for(const id of [4812,4813,4814]){const f=from[id];assert.ok(f.size>=13&&f.plain&&f.right&&f.under&&f.clear,'Origin of '+id+': '+JSON.stringify(f));checks++;}
   for(const id of mobile?[4812,4814]:[4812,4813,4814]){assert.equal(from[id].grows,0,'The row does not grow: '+id);checks++;}
   const label=id=>page.locator(`.or-ord[href$="/orders/${id}"]`).getAttribute('aria-label');
   assert.match(await label(4813),/, Livraison$/,'Origin read aloud too');assert.match(await label(4815),/16:00$/,'No origin: same label as before');checks+=2;
   // Texte agrandi sur le téléphone : la mention ne touche jamais le nom du client.
   const gap=await page.locator('.or-ord[href$="/orders/4813"]').evaluate(e=>{const f=e.querySelector('.or-from'),n=e.querySelector('.or-who strong'),old=n.textContent;
    f.style.fontSize='22px';n.style.fontSize='26px';n.textContent='Hôtel du Parc Vandenbroucke';const g=document.createRange();g.selectNodeContents(n);
    const out=Math.round(f.getBoundingClientRect().left-Math.max(...[...g.getClientRects()].map(r=>r.right)));f.style.fontSize=n.style.fontSize='';n.textContent=old;return out;});
   assert.ok(gap>=8,'Enlarged text: name and origin stay apart, got '+gap);checks++;
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow');checks++;

   // Catégories : rien n'est coché d'avance, et rien de coché veut dire tout ; toucher les bûches montre les bûches.
   await page.locator('#orLbCat .or-lb-btn').click();
   const pop=page.locator('#orLbCat .or-lb-pop');await pop.waitFor();
   assert.equal(await pop.evaluate(e=>getComputedStyle(e).position),mobile?'fixed':'absolute','Drawer on mobile, panel otherwise');checks++;
   assert.equal(await page.locator('#orLbCat .or-opt').count(),5);checks++;
   assert.equal(await page.locator('#orLbCat .or-opt input:checked').count(),0);assert.equal(await page.locator('#orLbCat .or-lb-ok').textContent(),'Voir 5 commandes');checks+=2;
   assert.equal(await page.locator('#orLbCat :is(input[type=search],[data-all])').count(),0,'Five categories need no tools');checks++;
   const seen=async sel=>page.locator(sel).evaluate(e=>{const r=e.getBoundingClientRect(),tabs=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-tabbar-h'))||0;return r.top>=0&&r.bottom<=innerHeight-(innerWidth<700?0:tabs)&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
   assert.equal(await seen('#orLbCat .or-lb-ok'),true,'« Voir » always in sight');checks++;
   await page.locator('#orLbCat .or-opt',{hasText:'Bûches de Noël'}).locator('input').check();
   assert.equal(await page.locator('#orLbCat .or-lb-ok').textContent(),'Voir 2 commandes');checks++;
   await page.locator('#orLbCat .or-lb-ok').click();
   assert.equal(await pop.isHidden(),true);checks++;
   assert.equal(await cards(),2);checks++;
   assert.equal(await page.locator('#orLbCat .or-v').textContent(),'Bûches de Noël');checks++;
   const petit=page.locator('.or-ord',{hasText:'Mme Petit'});
   assert.deepEqual(await petit.locator('li').allTextContents(),['6 Bûchette individuelle','+ 1 autre article']);checks++;
   assert.equal(await page.locator('#orSum').textContent(),'2 commandes · 7 pièces','The line follows the filters');checks++;
   assert.match(page.url(),/cat=c9/);checks++;
   assert.equal(await page.locator('#orActive').isVisible(),true);checks++;

   // Produits : la liste ne montre que les produits des catégories cochées.
   await page.locator('#orLbProd .or-lb-btn').click();
   assert.deepEqual(await page.locator('#orLbProd .or-opt span:nth-child(2)').allTextContents(),['Bûche chocolat-praliné 6 pers.','Bûchette individuelle']);checks++;
   await page.locator('#orLbProd .or-opt',{hasText:'Bûchette'}).locator('input').check();
   assert.equal(await seen('#orLbProd .or-lb-ok'),true);assert.equal(await page.locator('#orLbProd input[type=search]').count(),1,'The longer list keeps its search');checks+=2;
   await page.locator('#orLbProd .or-lb-ok').click();
   assert.equal(await cards(),1);assert.match(page.url(),/prod=p12/);checks+=2;

   // Le filtre survit à un rechargement (lien partagé).
   await page.reload();await page.locator('.or-ord').first().waitFor();
   assert.equal(await cards(),1);checks++;

   // Vue par produit, puis retour aux commandes d'un produit un jour donné.
   await page.locator('#orReset').click();assert.equal(await cards(),5);checks++;
   await page.locator('#orViews [data-view="products"]').click();
   assert.equal(await page.locator('#orVOrders').isHidden(),true);assert.equal(await page.locator('#orMatrix tbody tr').count(),11);checks+=2;
   assert.equal(await page.locator('#orMatrix tbody tr',{hasText:'Baguette tradition'}).locator('td.or-tot').textContent(),'31');checks++;
   assert.equal(await page.locator('#orMatrix tbody tr',{hasText:'Pâté en croûte'}).locator('th').textContent(),'Pâté en croûte (kg)');checks++;
   assert.match(page.url(),/view=products/);checks++;
   await page.locator('#orMatrix .or-q[data-p="p1"][data-d="2026-12-24"]').click();
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.id==='or-h-2026-12-24');
   assert.equal(await page.locator('#orVProducts').isHidden(),true);assert.equal(await page.locator('#or-d-2026-12-24 .or-ord').count(),2);checks+=2;
   assert.match(await page.locator('#orLbProd .or-v').textContent(),/Baguette tradition/);checks++;

   // Vue par heure, plusieurs jours : heure de retrait → catégorie → produit ; la barre donne les jours.
   await page.locator('#orReset').click();
   await page.locator('#orViews [data-view="hours"]').click();
   assert.equal(await page.locator('#orVOrders').isHidden(),true);assert.equal(await page.locator('#orVProducts').isHidden(),true);checks+=2;
   assert.match(page.url(),/view=hours/);checks++;
   const seg=await page.locator('#orViews button').evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().width)));
   assert.equal(seg.length,3);assert.ok(Math.max(...seg)-Math.min(...seg)<=1,'Three equal view buttons');checks+=2;
   assert.equal(await page.locator('#orHourbar .or-dt').count(),8);checks++;
   const eve=page.locator('#or-hd-2026-12-24');
   assert.deepEqual(await eve.locator('.or-hour-h').allTextContents(),['08 h','10 h']);checks++;
   const eight=page.locator('#or-hh-2026-12-24-08');
   assert.deepEqual(await eight.locator('.or-hcat-h').evaluateAll(els=>els.map(e=>e.firstChild.textContent)),['Boulangerie','Bûches de Noël']);checks++;
   assert.deepEqual(await eight.locator('.or-hp').evaluateAll(els=>els.map(e=>[...e.children].map(c=>c.textContent).join(' '))),['2 Baguette tradition','6 Bûchette individuelle']);checks++;
   assert.equal(await page.locator('#or-hh-2026-12-20-12 .or-hp',{hasText:'Pâté en croûte'}).locator('b').textContent(),'1,5 kg');checks++;
   // Une commande aux articles non lus reste visible à son heure.
   assert.equal(await page.locator('#or-hh-2026-12-23-16 .or-hmiss').textContent(),'n° 4815 · Articles non lus — ouvrir la commande');checks++;
   assert.match(await page.locator('#or-hh-2026-12-23-16 .or-hmiss').getAttribute('href'),/\/orders\/4815$/);checks++;
   assert.ok((await page.locator('.or-hp').evaluateAll(els=>Math.min(...els.map(e=>e.getBoundingClientRect().height))))>=44,'Touch target');checks++;
   assert.ok((await page.locator('.or-hp').evaluateAll(els=>Math.min(...els.map(e=>{const r=document.createRange();r.selectNodeContents(e.children[0]);return e.children[1].getBoundingClientRect().left-r.getBoundingClientRect().right;}))))>=8,'Quantity never touches the name');checks++;
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow by hour');checks++;
   await page.locator('#orHourbar .or-dt[data-d="2026-12-23"]').click();
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.closest('#or-hd-2026-12-23'));
   assert.equal(await page.locator('#orHourbar .or-dt.is-on').getAttribute('data-d'),'2026-12-23');checks++;
   await page.screenshot({path:path.join(dir,`hours-${width}.png`)});
   // Le lien rouvre la vue ; les filtres s'y appliquent.
   await page.reload();await page.locator('.or-hour').first().waitFor();
   await page.locator('#orLbCat .or-lb-btn').click();
   await page.locator('#orLbCat .or-opt',{hasText:'Bûches de Noël'}).locator('input').check();await page.locator('#orLbCat .or-lb-ok').click();
   assert.equal(await page.locator('.or-hour').count(),2);assert.equal(await page.locator('.or-hmiss').count(),0);checks+=2;
   // Décocher la dernière case remontre tout.
   await page.locator('#orLbCat .or-lb-btn').click();await page.locator('#orLbCat .or-opt input:checked').uncheck();
   assert.equal(await page.locator('#orActive').isHidden(),true);assert.doesNotMatch(page.url(),/cat=/);assert.equal(await page.locator('.or-hmiss').count(),1);checks+=3;
   await page.locator('#orLbCat .or-opt',{hasText:'Bûches de Noël'}).locator('input').check();await page.locator('#orLbCat .or-lb-ok').click();
   // Un appui sur un produit ouvre ses commandes de ce jour-là.
   await page.locator('#or-hh-2026-12-24-08 .or-hp').click();
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.id==='or-h-2026-12-24');
   assert.equal(await page.locator('#orVHours').isHidden(),true);assert.equal(await cards(),1);checks+=2;

   // Un seul jour : la barre donne les heures, « sans heure » en dernier.
   fixture='day';await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-24&to=2026-12-24&view=hours');
   await page.locator('.or-hour').first().waitFor();
   assert.deepEqual(await page.locator('#orHourbar .or-dt strong').allTextContents(),['08 h','10 h','Sans heure']);checks++;
   assert.deepEqual(await page.locator('#orHourbar .or-dt small').allTextContents(),['8 pièces','5 pièces','3 pièces']);checks++;
   assert.equal(await page.locator('#orSum').textContent(),'3 commandes · 16 pièces','Hours add up to the day');checks++;
   await page.locator('#orHourbar .or-dt').nth(1).click();
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.closest('#or-hh-2026-12-24-10'));
   await page.waitForTimeout(700);
   const hgeo=await page.evaluate(()=>({h:document.activeElement.getBoundingClientRect().top,bar:document.getElementById('orHourbar').parentElement.getBoundingClientRect().bottom}));
   assert.ok(hgeo.h>=hgeo.bar-1,`Hour not hidden under the bar (${hgeo.h} < ${hgeo.bar})`);checks++;
   assert.match(await page.locator('#orHourbar .or-dt.is-on strong').textContent(),/10/);checks++;
   await page.screenshot({path:path.join(dir,`hours-day-${width}.png`)});
   fixture='week';await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25');await page.locator('.or-ord').first().waitFor();

   // Barre des jours : un appui fait défiler jusqu'au jour et y met le focus.
   await page.locator('.or-dt[data-d="2026-12-23"]').click();
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.id==='or-h-2026-12-23');
   await page.waitForTimeout(700);
   const geo=await page.evaluate(()=>({h:document.getElementById('or-h-2026-12-23').getBoundingClientRect().top,bar:document.querySelector('.or-daybar').getBoundingClientRect().bottom}));
   assert.ok(geo.h>=geo.bar-1,`Heading not hidden under the day bar (${geo.h} < ${geo.bar})`);checks++;
   assert.equal(await page.locator('.or-dt.is-on').getAttribute('data-d'),'2026-12-23');checks++;
   await page.screenshot({path:path.join(dir,`orders-${width}.png`)});

   // Au clavier, le contour d'un jour se voit des quatre côtés : la bande défile et couperait ce qui dépasse.
   await page.locator('#orDaybar .or-dt').nth(1).focus();await page.keyboard.press('Shift+Tab');
   assert.deepEqual(await page.evaluate(()=>{const a=document.activeElement,s=getComputedStyle(a),o=parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset),r=a.getBoundingClientRect(),b=a.closest('.or-daybar-in').getBoundingClientRect();
    return [a.className.split(' ')[0],s.outlineStyle,s.outlineWidth,[r.left-o-b.left,r.top-o-b.top,b.right-r.right-o,b.bottom-r.bottom-o].every(d=>d>=-.5)];}),['or-dt','solid','2px',true],'Whole focus ring on a day');checks++;

   // Changer une date recharge la période et garde les filtres.
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.locator('#orLbCat .or-lb-btn').click();
   await page.locator('#orLbCat .or-opt',{hasText:'Viennoiserie'}).locator('input').check();await page.locator('#orLbCat .or-lb-ok').click();
   const nav=page.waitForRequest(r=>r.url().includes('/kitchen/orders?')&&r.url().includes('to=2026-12-27'));
   await page.locator('#orTo').fill('2026-12-27');await page.locator('#orTo').dispatchEvent('change');
   const req=new URL((await nav).url());
   assert.equal(req.searchParams.get('cat'),'c4');assert.equal(req.searchParams.get('from'),'2026-12-18');checks+=2;
   await page.locator('.or-ord').first().waitFor();

   assert.deepEqual(errors,[]);checks++;
   // En panne : le message porte son bouton, le seul bordeaux, et recharge la même adresse.
   // Une commande annulée reste dans la liste, avec son mot, mais ses pièces ne sont plus à préparer.
   fixture='cancelled';await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25');await page.locator('.or-ord').first().waitFor();
   assert.equal(await cards(),5,'Cancelled orders stay in the list');checks++;
   assert.deepEqual(await page.locator('.or-ord .k-state').allTextContents(),['Retirée','Prête','Annulée','En préparation','Annulée']);checks++;
   assert.equal(await page.locator('#orSum').textContent(),'3 commandes · 65 pièces · 1,5 kg · 2 annulées');checks++;
   assert.equal(await page.locator('#or-d-2026-12-24 .or-meta').textContent(),'1 commande · 8 pièces · 1 annulée');checks++;
   assert.equal(await page.locator('#or-d-2026-12-23 .or-meta').textContent(),'1 annulée','Nothing left to prepare that day');checks++;
   assert.deepEqual(await page.locator('#orDaybar .or-dt').evaluateAll(els=>['2026-12-23','2026-12-24'].map(d=>els.find(e=>e.dataset.d===d).lastElementChild.textContent)),['—','1 cmd']);checks++;
   assert.equal(await page.locator('#orWithoutLines').isVisible(),false,'No warning for an order nobody prepares');checks++;
   await page.locator('#orLbCat .or-lb-btn').click();
   assert.equal(await page.locator('#orLbCat .or-opt',{hasText:'Bûches de Noël'}).locator('.or-c').textContent(),'6 pièces','The filters do not count them either');checks++;
   await page.locator('#orLbCat .or-opt',{hasText:'Bûches de Noël'}).locator('input').check();
   assert.equal(await page.locator('#orLbCat .or-lb-ok').textContent(),'Voir 2 commandes','As many as the list shows');checks++;
   await page.locator('#orLbCat .or-lb-ok').click();await page.locator('#orReset').click();
   await page.locator('#orViews [data-view="products"]').click();
   assert.equal(await page.locator('#orMatrix tbody tr',{hasText:'Baguette tradition'}).locator('td.or-tot').textContent(),'27');checks++;
   assert.equal(await page.locator('#orMatrix tbody tr',{hasText:'Bûche chocolat'}).count(),0,'A product only in a cancelled order is not to be made');checks++;
   assert.equal(await page.locator('#orMatrix tfoot .or-tot').textContent(),'65');checks++;
   await page.locator('#orViews [data-view="hours"]').click();
   assert.deepEqual(await page.locator('#or-hd-2026-12-24 .or-hour-h').allTextContents(),['08 h'],'No hour for a cancelled order');checks++;
   assert.equal(await page.locator('.or-hmiss').count(),0);assert.equal(await page.locator('#or-hd-2026-12-23 .or-none').count(),1);checks+=2;
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow');checks++;

   // Les portions se lisent dans les trois vues, sans se mélanger au produit entier.
   fixture='portions';await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-18');await page.locator('.or-ord').waitFor();
   assert.deepEqual(await page.locator('.or-ord li').allTextContents(),['3 × 1/4 Tarte aux fraises','2 Tarte aux fraises','1 × 1/2 Tarte aux fraises']);checks++;
   await page.locator('#orViews [data-view="products"]').click();
   assert.deepEqual(await page.locator('#orMatrix tbody tr:not(.or-cat)').evaluateAll(l=>l.map(r=>[r.cells[0].textContent,r.cells[1].textContent])),[['Tarte aux fraises','2'],['Tarte aux fraises · 1/2','1'],['Tarte aux fraises · 1/4','3']]);checks++;
   await page.locator('#orViews [data-view="hours"]').click();
   assert.deepEqual(await page.locator('.or-hp').evaluateAll(l=>l.map(b=>[...b.children].map(e=>e.textContent))),[['2','Tarte aux fraises'],['1 × 1/2','Tarte aux fraises'],['3 × 1/4','Tarte aux fraises']]);checks++;
   assert.match(await page.locator('.or-hp').nth(2).getAttribute('aria-label'),/3 × 1\/4/);checks++;
   await page.locator('.or-hp').nth(2).click();
   assert.deepEqual(await page.locator('.or-ord li b').allTextContents(),['3 × 1/4'],'A portion opens its own orders');checks++;
   assert.match(await page.locator('#orLbProd .or-v').textContent(),/Tarte aux fraises · 1\/4/);checks++;
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow');checks++;

   fixture='unavailable';await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25&cat=c9&view=hours');
   const down=page.locator('.k-msg.is-error');
   assert.match(await down.textContent(),/Impossible d'afficher les commandes\.\s*Réessayer/);assert.equal(await page.locator('.or-ord').count(),0);checks+=2;
   assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#or a,#or button')].filter(e=>e.checkVisibility()&&getComputedStyle(e).backgroundColor==='rgb(141, 29, 44)').length),1,'One red button');checks++;
   const wide=await down.locator('a').evaluate(e=>e.getBoundingClientRect().width/e.parentElement.clientWidth);assert.ok(mobile?wide>.85:wide<.3,'Full width on a phone');checks++;
   fixture='week';await down.locator('a').click();await page.locator('.or-hour').first().waitFor();
   assert.equal(new URL(page.url()).search,'?from=2026-12-18&to=2026-12-25&cat=c9&view=hours');checks++;
   await page.close();

   // ── La relecture ──
   // La tablette reste ouverte sur cet écran toute la journée : une commande
   // prise à 17:44 doit s'y voir sans que personne ne recharge la page.
   {
    const base=JSON.parse(read('week').match(/id="orData">([\s\S]*?)<\/script>/)[1]);
    const late={id:9001,date:'2026-12-19',time:'17:44',client:'Natan',comment:null,phone:'06 00 00 00 00',
                b2b:false,status:'new',origin:'web',known:true,lines:[{p:base.products[0].id,q:2}]};
    const grown={...base,orders:[...base.orders,late]};
    const live=await browser.newPage({viewport:{width,height}});
    const errors=[];live.on('pageerror',e=>errors.push(e.message));
    let asked=[];
    await live.clock.install();
    await live.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.pathname.includes('/assets/')){const file=path.join(root,'public',u.pathname.slice(u.pathname.indexOf('/assets/')));return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
     if(u.pathname==='/kitchen/orders')return route.fulfill({contentType:'text/html',body:read('week')});
     if(u.pathname.endsWith('/ajax/orders/range')){asked.push(u.search);return route.fulfill({json:{available:true,catalog:true,without_lines:0,book:asked.length>1?grown:base}});}
     return route.fulfill({json:{}});
    });
    await live.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25');
    await live.locator('.or-ord').first().waitFor();
    assert.equal(await live.locator('.or-ord').count(),5);checks++;
    assert.deepEqual(asked,[],'Nothing is re-read before its time');checks++;

    // Rien de neuf : l'écran ne se redessine pas sous les doigts de qui le lit.
    await live.locator('.or-ord').first().evaluate(e=>e.dataset.drawn='1');
    await live.clock.runFor(60000);
    for(let i=0;i<100&&!asked.length;i++)await live.waitForTimeout(20);
    await live.waitForTimeout(100);
    assert.deepEqual(asked,['?from=2026-12-18&to=2026-12-25'],'Re-read asks for the period on screen');checks++;
    assert.equal(await live.locator('.or-ord').first().getAttribute('data-drawn'),'1','Same orders, same screen');checks++;

    // Une commande arrivée depuis : elle apparaît toute seule, filtre gardé.
    await live.locator('#orLbCat .or-lb-btn').click();
    await live.locator('#orLbCat input[type=checkbox]').first().check();
    await live.locator('#orLbCat .or-lb-ok').click();
    const filtered=await live.locator('.or-ord').count();
    const chosen=await live.locator('#orLbCat .or-v').textContent();
    await live.clock.runFor(60000);
    await live.locator('.or-ord',{hasText:'Natan'}).waitFor();
    assert.equal(asked.length,2);checks++;
    assert.equal(await live.locator('.or-ord').count(),filtered+1,'The late order joins the list');checks++;
    assert.equal(await live.locator('#orLbCat .or-v').textContent(),chosen,'The filter survives the re-read');checks++;
    assert.match(await live.locator('.or-ord',{hasText:'Natan'}).locator('.or-t').textContent(),/17:44/);checks++;
    assert.match(await live.locator('.or-ord',{hasText:'Natan'}).getAttribute('href'),/\/orders\/9001$/);checks++;
    assert.deepEqual(errors,[]);checks++;
    await live.close();
   }
  }
  console.log(`Kitchen orders range browser: ${checks} checks PASS (4 layouts, categories, products, URL, product view, hour view, day bar, period change)`);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
