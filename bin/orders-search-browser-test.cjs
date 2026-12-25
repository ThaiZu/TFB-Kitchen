// Commandes (/orders) : bouton « Rechercher », dernières commandes, recherche par nom, numéro ou téléphone.
// Lit les pages écrites par bin/orders-range-test.php (lancer celui-ci d'abord).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dir=process.env.KITCHEN_ORDERS_FIXTURE_DIR||path.join(require('node:os').tmpdir(),'kitchen-orders');
const read=name=>fs.readFileSync(path.join(dir,name+'.html'),'utf8');
const row=(id,date,time,client,status='new',origin=null,phone=null)=>({id,date,time,client,status,origin,phone});
// Comme le serveur : la dernière commande passée en premier.
const ORDERS=[
 row(4821,'2026-12-24','16:00','Claire Dubois','new','web','+32 470 00 00 01'),
 row(4820,'2026-12-31','11:00','Marie Lambert','new','counter','0470/00.00.02'),
 row(4819,'2027-01-09','07:00',"Traiteur D'Hondt",'new','delivery','0032 2 000 48 21'),
 row(4818,'2026-12-26',null,'Hélène Martin','new','fax'),
 row(4817,'2026-12-24','12:00',null,'completed'),
 row(4816,'2026-12-23','12:00','Marc <img src=x onerror=alert(1)>','picked_up'),
 row(4790,'2026-12-02','09:00','Martin Leroy','cancelled'),
 row(4789,'2026-12-10','09:00','Cœur de Blé','picked_up'),
];
(async()=>{
 const launch=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{};
 const browser=await chromium.launch({headless:true,...launch});let checks=0;
 const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
 try{
  for(const [width,height] of [[1180,820],[1024,768],[768,1024],[390,844]]){
   const mobile=width<700;
   const page=await browser.newPage({viewport:{width,height}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let fixture='week',answer={json:{available:true,today:'2026-12-24',orders:ORDERS}},calls=0,gate=null;
   await page.route('**/*',async route=>{
    const p=new URL(route.request().url()).pathname;
    if(p.includes('/assets/')){const file=path.join(root,'public',p.slice(p.indexOf('/assets/')));return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
    if(p==='/kitchen/orders')return route.fulfill({contentType:'text/html',body:read(fixture)});
    if(p==='/kitchen/ajax/orders/search'){calls++;const a=answer;if(gate)await gate;return route.fulfill(a);}
    return route.fulfill({json:{}});
   });
   const btn=page.locator('#orFind'),panel=page.locator('#orFindPanel'),input=panel.locator('input'),list=page.locator('#orFindList');
   const names=()=>list.locator('.or-fr strong').allTextContents();
   const ids=async()=>(await list.locator('.or-fr').evaluateAll(els=>els.map(e=>+e.getAttribute('href').split('/').pop())));
   const focused=()=>page.evaluate(()=>document.activeElement&&(document.activeElement.id||document.activeElement.className));
   await page.goto('http://kitchen.test/kitchen/orders?from=2026-12-18&to=2026-12-25');
   await page.locator('.or-ord').first().waitFor();
   eq(calls,0,'Nothing is loaded before the button is used');
   const w=await page.locator('.or-acts>.or-btn').evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().width)));
   eq(w.length,2);ok(Math.abs(w[0]-w[1])<=1,'Two equal buttons');

   // Pendant le chargement, puis les 5 dernières commandes passées.
   let release;gate=new Promise(r=>{release=r;});
   await btn.click();
   eq(await panel.isVisible(),true);eq(await btn.getAttribute('aria-expanded'),'true');
   eq(await focused(),'orFindInput','Ready to type');
   eq(await list.textContent(),'Chargement…');
   release();gate=null;
   await list.locator('.or-fr').first().waitFor();
   eq(await page.locator('#orFindLabel').textContent(),'5 dernières commandes passées');
   eq(await ids(),[4821,4820,4819,4818,4817],'Last five placed, whatever the pickup day');
   const line=await page.evaluate(()=>{const mid=e=>{const r=e.getBoundingClientRect();return r.y+r.height/2;},text=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect().x;},p=document.getElementById('orFindPanel');
    return {icon:Math.abs(mid(p.querySelector('.or-search svg'))-mid(p.querySelector('.or-search'))),label:Math.abs(text(document.getElementById('orFindLabel'))-text(p.querySelector('.or-fr strong')))};});
   ok(line.icon<=1&&line.label<=1,'Icon centred in the field, label aligned with the names: '+JSON.stringify(line));
   eq(await names(),['Claire Dubois','Marie Lambert',"Traiteur D'Hondt",'Hélène Martin','Client non renseigné']);
   eq(await list.locator('.or-fr small').allTextContents(),["Aujourd'hui, 16:00 · n° 4821",'jeu. 31 déc., 11:00 · n° 4820','sam. 9 janv. 2027, 07:00 · n° 4819','sam. 26 déc. · n° 4818',"Aujourd'hui, 12:00 · n° 4817"]);
   eq(await list.locator('.or-fr .k-state').last().textContent(),'Prête');
   // Web, Comptoir ou Livraison sous le statut ; rien si l'origine manque ou n'est pas connue.
   const from=await list.locator('.or-fr').evaluateAll(els=>els.map(e=>{const f=e.querySelector('.or-from');if(!f)return null;
    const a=f.getBoundingClientRect(),s=e.querySelector('.k-state').getBoundingClientRect(),h=e.offsetHeight,truck=getComputedStyle(f,'::before').content!=='none';
    f.style.display='none';const grows=h-e.offsetHeight;f.style.display='';return [f.textContent,truck,a.top>=s.bottom-1&&Math.abs(a.right-s.right)<=1,grows];}));
   eq(from,[['Web',false,true,0],['Comptoir',false,true,0],['Livraison',true,true,0],null,null],'Origin under the status, rows unchanged');
   ok(/\/kitchen\/orders\/4821$/.test(await list.locator('.or-fr').first().getAttribute('href')),'A row opens the order');
   ok((await list.locator('.or-fr').evaluateAll(els=>Math.min(...els.map(e=>e.getBoundingClientRect().height))))>=44,'Touch target');

   // Le panneau tient dans l'écran et passe devant tout le reste.
   const box=await panel.boundingBox();
   ok(box.x>=0&&box.x+box.width<=width+1&&box.y>=0&&box.y+box.height<=height+1,'Panel inside the screen: '+JSON.stringify(box));
   eq(await panel.evaluate(e=>getComputedStyle(e).position),mobile?'fixed':'absolute');
   ok(await list.locator('.or-fr').last().evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'Fifth order not covered');
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow');
   if(!mobile){const b=await btn.boundingBox();ok(box.y>=b.y+b.height,'Panel under the button');}
   await page.screenshot({path:path.join(dir,`search-${width}.png`)});

   // La recherche : une partie du nom, sans accent, dans n'importe quel ordre.
   await input.fill('mar');
   eq(await ids(),[4818,4820,4816,4790],'Upcoming pickups first, then the past ones, latest first');
   eq(await list.locator('.or-fr .k-state').allTextContents(),['Nouvelle','Nouvelle','Retirée','Annulée'],'A cancelled order says « Annulée », as on its own page');
   eq(await page.locator('#orFindLabel').isHidden(),true);
   eq((await names())[2],'Marc <img src=x onerror=alert(1)>','Client name shown as text');
   eq(await list.locator('img').count(),0);
   eq(await page.locator('#orFindStatus').textContent(),'4 commandes');
   await page.screenshot({path:path.join(dir,`search-typed-${width}.png`)});
   for(const [q,want] of [['helene',[4818]],['HÉLÈNE',[4818]],['dubois claire',[4821]],['d’hondt',[4819]],["D'hondt",[4819]],['coeur',[4789]],['  lambert ',[4820]]]){
    await input.fill(q);eq(await ids(),want,'Search '+q);
   }
   // Le numéro de commande depuis son début ; le téléphone de toutes ses écritures, dès quatre chiffres.
   eq(await input.getAttribute('placeholder'),'Nom, numéro ou téléphone');
   for(const [q,want] of [['4821',[4821,4819]],['n° 482',[4821,4820]],['#4790',[4790]],['821',[]],['0470 00 00 01',[4821]],['+32470000002',[4820]],['nr 482',[4821,4820]],['0470',[4821,4820]],['047',[]],['02 000 48 21',[4819]],['0000 01',[4821]]]){
    await input.fill(q);eq(await ids(),want,'Search '+q);
   }
   await input.fill('0470 00 00 01');eq(await list.locator('small').allTextContents(),["Aujourd'hui, 16:00 · +32 470 00 00 01"],'The phone is shown when it was typed');
   await input.fill('4821');eq(await list.locator('small').allTextContents(),["Aujourd'hui, 16:00 · n° 4821",'sam. 9 janv. 2027, 07:00 · 0032 2 000 48 21']);
   await input.fill('zzz');eq(await list.textContent(),'Aucun résultat pour « zzz ».');
   await input.fill('   ');eq(await ids(),[4821,4820,4819,4818,4817],'Blank search: last orders again');

   // Entrée passe au premier résultat ; Échap ferme et rend le focus au bouton.
   await input.fill('lambert');await input.press('Enter');
   eq(await page.evaluate(()=>document.activeElement.getAttribute('href').split('/').pop()),'4820');
   eq(await page.evaluate(()=>{const a=document.activeElement,s=getComputedStyle(a),o=parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset),r=a.getBoundingClientRect(),b=a.closest('#orFindList').getBoundingClientRect();
    return [a.className.split(' ')[0],s.outlineStyle,s.outlineWidth,[r.left-o-b.left,r.top-o-b.top,b.right-r.right-o,b.bottom-r.bottom-o].every(d=>d>=-.5)];}),['or-fr','solid','2px',true],'Whole focus ring on a result');
   await page.keyboard.press('Escape');
   eq(await panel.isHidden(),true);eq(await focused(),'orFind');eq(await btn.getAttribute('aria-expanded'),'false');
   eq(await page.locator('.or-ord').count(),5,'The period list is untouched');

   // Rouvrir relit les commandes : celle qui vient d'être passée apparaît.
   answer={json:{available:true,today:'2026-12-24',orders:[row(4822,'2026-12-24','17:00','Nouvelle Cliente'),...ORDERS]}};
   await btn.click();eq(await input.inputValue(),'','Search cleared');
   await list.locator('.or-fr',{hasText:'Nouvelle Cliente'}).waitFor();
   eq((await ids())[0],4822);eq((await ids()).length,5);

   // Fermer : la croix sur téléphone, un appui à côté ailleurs.
   if(mobile)await panel.locator('.or-lb-x').click();else await page.locator('h1').click();
   eq(await panel.isHidden(),true);
   eq(await page.evaluate(()=>document.body.classList.contains('or-lb-open')||document.body.classList.contains('or-find-open')),false);
   // Un seul panneau ouvert à la fois.
   if(!mobile){
    await btn.click();await page.locator('#orLbCat .or-lb-btn').click();
    eq(await panel.isHidden(),true);eq(await page.locator('#orLbCat .or-lb-pop').isVisible(),true);
    await btn.click();
    eq(await page.locator('#orLbCat .or-lb-pop').isHidden(),true);eq(await panel.isVisible(),true);
    await page.keyboard.press('Escape');
   }

   // Beaucoup de résultats : la liste défile dans le panneau, le reste est compté.
   answer={json:{available:true,today:'2026-12-24',orders:Array.from({length:75},(_,i)=>row(5075-i,'2026-12-25','10:00','Client '+i))}};
   await btn.click();await list.locator('.or-fr',{hasText:'Client 0'}).waitFor();
   await input.fill('client');
   eq(await list.locator('.or-fr').count(),50);eq(await list.locator('.or-more').textContent(),'+ 25 commandes');
   const long=await panel.boundingBox();ok(long.y+long.height<=height+1,'Long list stays inside the screen');
   ok(await list.evaluate(e=>e.scrollHeight>e.clientHeight),'The list scrolls, not the page');
   await page.keyboard.press('Escape');

   // Aucune commande, puis une panne, puis une réponse illisible (session expirée).
   answer={json:{available:true,today:'2026-12-24',orders:[]}};
   await btn.click();await page.waitForFunction(()=>document.getElementById('orFindList').textContent==='—');checks++;
   await page.keyboard.press('Escape');
   for(const bad of [{status:502,json:{available:false}},{contentType:'text/html',body:'<html>login</html>'}]){
    answer=bad;await btn.click();
    await page.waitForFunction(()=>/Impossible d'afficher/.test(document.getElementById('orFindList').textContent));checks++;
    await input.fill('mar');ok(/Impossible d'afficher/.test(await list.textContent()),'A failure is never shown as « no result »');
    const before=calls;await list.locator('button').click();await page.waitForFunction(()=>/Impossible/.test(document.getElementById('orFindList').textContent));eq(calls,before+1,'Try again asks again');eq(await panel.isHidden(),false,'and the panel stays open');
    await page.keyboard.press('Escape');
   }

   // La période n'a pas pu être chargée : la recherche marche quand même.
   answer={json:{available:true,today:'2026-12-24',orders:ORDERS}};
   fixture='unavailable';await page.goto('http://kitchen.test/kitchen/orders');
   await btn.click();await list.locator('.or-fr').first().waitFor();eq((await ids()).length,5);
   eq(errors,[]);
   await page.close();
  }
  console.log(`Kitchen orders search browser: ${checks} checks PASS (4 layouts, last orders, client search, failures)`);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
