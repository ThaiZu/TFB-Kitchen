/* La coque sur la page d'accueil rendue par navigation-test.php : cases égales, un nom sur une ligne, rien ne déborde, le menu tient sans défiler ;
   puis le tiroir « Qui utilise la tablette ? » dans ses cas difficiles : personne en service, planning vide, en panne, noms longs, réseau coupé. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.env.KITCHEN_DAY_FIXTURE_DIR||require('node:os').tmpdir(),root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(dir,'kitchen-runtime-navigation.html'),'utf8');
const long='Maximiliane Oostvogels-Van den Bergh de Montignies';
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});let checks=0;const ok=(v,m)=>{checks++;assert.ok(v,m);},same=(a,b,m)=>{checks++;assert.deepEqual(a,b,m);};
try{for(const [width,height] of [[1180,820],[768,1024],[390,844],[360,740]]){
 const page=await browser.newPage({viewport:{width,height}}),errors=[],posts=[];page.on('pageerror',e=>errors.push(e.message));
 let roster={json:{success:true,employees:[{id:24,name:long,initials:'MO'},{id:9,name:'Test Employee',initials:'TE'}]}},stop={json:{success:true}},start=()=>({json:{success:true}}),duty=null;
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;
  if(p.includes('/assets/')){const f=path.join(root,'public',p.slice(p.indexOf('/assets/')+1));return route.fulfill(fs.existsSync(f)?{body:fs.readFileSync(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream'}:{body:''});}
  if(req.method()==='POST')posts.push(p.split('/').pop());
  if(p.endsWith('/roster'))return roster?route.fulfill(roster):route.abort();
  if(p.endsWith('/tablet-worker/start')){const r=start();return r?route.fulfill(r):route.abort();}
  if(p.endsWith('/tablet-worker/stop'))return route.fulfill(stop);
  if(p.endsWith('/pending-count'))return route.fulfill({json:{success:true,count:128,total:128}});
  if(p.includes('/ajax/'))return route.fulfill({json:{success:true,items:[]}});
  return route.fulfill({contentType:'text/html',body:duty?html.replace(/(id="tabletWorkerModal"[^>]*)>/,(_,a)=>a+` data-duty='${JSON.stringify(duty)}'>`):html});});
 await page.goto('http://localhost/kitchen/dashboard');
 const boxes=q=>page.locator(q).evaluateAll(l=>l.filter(e=>e.offsetParent||getComputedStyle(e).position==='fixed').map(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom};}));
 const spread=(l,k)=>Math.max(...l.map(x=>x[k]))-Math.min(...l.map(x=>x[k]));
 const wide=async m=>ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&![...document.querySelectorAll('.app-tab,.app-menu a,.home a,.app-choice,.app-nav-foot *')].some(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline')),`${width}: ${m} déborde`);
 const phone=width<=600;
 // La barre du bas : des cases égales, un nom sur une ligne, le nombre écrit en texte.
 await page.locator('#ordersCount:not([hidden])').waitFor({state:'attached'});
 const tabs=await boxes('.app-tabbar-bar .app-tab');same(tabs.length,phone?5:6);ok(spread(tabs,'w')<1&&spread(tabs,'h')<1&&tabs.every(t=>t.h>=44),width+': onglets inégaux '+JSON.stringify(tabs));
 ok((await page.locator('.app-tab>span').evaluateAll(l=>l.filter(e=>e.offsetParent).map(e=>e.getBoundingClientRect().height))).every(h=>h<24),width+': un nom d’onglet passe à la ligne');
 // Les noms les plus longs des cinq langues gardent un bord de chaque côté, mot entier.
 for(const name of ['Commandes','Bestellingen','Zamówienia']){const free=await page.locator('.app-tab--orders').evaluate((tab,name)=>{const text=tab.querySelector('span').firstChild,old=text.data,range=document.createRange();text.data=name;range.selectNode(text);const w=range.getBoundingClientRect(),t=tab.getBoundingClientRect(),r=Math.min(w.left-t.left,t.right-w.right);text.data=old;return r;},name);ok(free>=2,`${width}: « ${name} » touche le bord de son onglet (${free})`);}
 const count=await page.locator('#ordersCount').evaluate(n=>({bg:getComputedStyle(n).backgroundColor,text:n.textContent,...n.getBoundingClientRect().toJSON()})),tab=await page.locator('.app-tab--orders').boundingBox();
 same(count.bg,'rgba(0, 0, 0, 0)');ok(count.x>=tab.x&&count.right<=tab.x+tab.width+.5,width+': le compteur sort de sa case');await wide('la barre');
 // Neuf cases : la première ligne d'un téléphone est « Cuisson », les autres sont égales et tout tient au-dessus des onglets.
 const tiles=await boxes(phone?'.home a:not(.is-main)':'.home a');same(tiles.length,phone?8:9);ok(spread(tiles,'w')<1&&spread(tiles,'h')<1,width+': cases inégales');
 if(height>800)ok(Math.max(...tiles.map(t=>t.b))<=tabs[0].y,width+': une case passe sous les onglets');await wide('l’accueil');
 // Le menu : douze cases égales et la treizième sur toute la ligne, sans défiler sur une tablette ni sur un téléphone courant.
 await page.locator(phone?'#appTabMore':'#appHamburger').click();await page.waitForTimeout(250);
 const menu=await boxes('.app-menu a');same(menu.length,13);const last=menu.pop();ok(last.w>menu[0].w*2&&Math.abs(last.h-menu[0].h)<1&&spread(menu,'w')<1&&spread(menu,'h')<1&&menu.every(m=>m.h>=44));
 ok(await page.locator('.app-nav-body').evaluate(n=>n.scrollHeight<=n.clientHeight+1),width+': le menu défile');same(await page.evaluate(()=>document.activeElement.id),'appNavClose');await wide('le menu');
 await page.keyboard.press('Escape');ok(await page.evaluate(()=>document.getElementById('appNavSheet').inert));
 same(await page.evaluate(()=>document.activeElement.id),phone?'appTabMore':'appHamburger','la touche Échap rend la main au bouton');
 // Des noms longs restent dans leur ligne ; le code tient à l'écran, sans défiler.
 const open=()=>page.locator('[data-shift-start]').click(),shut=async()=>{await page.locator('#tabletWorkerModal .btn-close').click();await page.locator('#tabletWorkerModal').waitFor({state:'hidden'});};
 await open();await page.locator('[data-tablet-worker-id="24"]').waitFor();await page.waitForTimeout(350);await wide('la liste');
 await page.locator('[data-tablet-worker-id="24"]').click();ok(await page.locator('#tabletWorkerModal .modal-body').evaluate(n=>n.scrollHeight<=n.clientHeight+1),width+': le code défile');
 const keys=await boxes('.app-keys button');ok(spread(keys,'w')<1&&spread(keys,'h')<1&&keys.every(k=>k.h>=48&&k.b<=height));await wide('le code');
 // Le réseau coupé pendant le code : une phrase, des cases vides, et on peut retaper.
 start=()=>null;for(const k of '1234')await page.locator(`[data-pin-key="${k}"]`).click();await page.locator('#tabletWorkerError .k-msg').waitFor();
 ok(!/fetch|error/i.test(await page.locator('#tabletWorkerError').innerText()));same(await page.locator('.app-pin .is-filled').count(),0);await shut();
 // Le planning ne répond pas : « Réessayer » recharge la liste. Personne au planning : on le dit.
 roster=null;await open();await page.locator('#tabletWorkerError .k-msg button').waitFor();roster={json:{success:true,employees:[]}};
 await page.locator('#tabletWorkerError .k-msg button').click();await page.locator('#tabletWorkerList .k-empty').waitFor();same(await page.locator('#tabletWorkerError').isVisible(),false);await shut();
 // Quelqu'un est en service : première ligne, avec « Terminer » ; la toucher ailleurs ne fait rien.
 duty={id:9,name:'Test Employee',initials:'TE'};roster={json:{success:true,employees:[{id:24,name:long},{id:9,name:'Test Employee'}]}};await page.goto('http://localhost/kitchen/dashboard');
 await page.evaluate(()=>{const b=document.createElement('button');b.dataset.shiftAction='change';b.id='x';document.body.append(b);b.click();});await page.locator('.app-choice.is-on').waitFor();
 same(await page.locator('.app-choice').first().getAttribute('class'),'app-choice is-on');same(await page.locator('.app-choice.is-on button').count(),1);await page.waitForTimeout(350);await wide('la personne en service');
 stop={status:500,json:{success:false,message:'boom'}};await page.locator('.app-choice.is-on button').click();await page.locator('#tabletWorkerError .k-msg').waitFor();ok(!(await page.locator('#tabletWorkerError').innerText()).includes('boom'));
 stop={json:{success:true}};await Promise.all([page.waitForEvent('load'),page.locator('.app-choice.is-on button').click()]);same(posts.filter(p=>p==='stop').length,2);
 // La page est ouverte depuis plus de 30 minutes, le service s'est terminé seul : la même personne se touche de nouveau pour taper son code.
 roster.json.on_duty=null;await page.evaluate(()=>{const b=document.createElement('button');b.dataset.shiftAction='change';document.body.append(b);b.click();});await page.locator('button[data-tablet-worker-id="9"]').waitFor();
 same(await page.locator('.app-choice.is-on').count(),0,width+': un service fini n’est plus « En service »');await page.waitForTimeout(350);await shut();
 // L’inverse : la page croit que personne n’est en service, le serveur sait que si. « Cuisson » s’ouvre sans redemander le code.
 duty=null;await page.goto('http://localhost/kitchen/dashboard');roster.json.on_duty=9;await page.locator('.home a[data-shift-first]').click();await page.waitForURL('**/production-day?view=stock&add=1');checks++;
 roster.json.on_duty=null;await page.goto('http://localhost/kitchen/dashboard');
 // Le service a expiré pendant une saisie : même tiroir, la page reste, puis on reprend.
 await page.evaluate(()=>{window.kept=1;addEventListener('kitchen:worker-session-restored',()=>window.kept=2);dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));});
 await page.locator('[data-tablet-worker-id="9"]').click();start=()=>({json:{success:true}});for(const k of '1234')await page.locator(`[data-pin-key="${k}"]`).click();
 await page.waitForFunction(()=>window.kept===2);await page.locator('#tabletWorkerModal').waitFor({state:'hidden'});checks++;
 // Le haut de l'écran prend le nom de la personne sans recharger, et le bouton ouvre sa ligne « En service ».
 const top=page.locator('#tabletWorkerStatus .app-shift-status');same(await top.evaluate(b=>[b.textContent,b.dataset.shiftAction,'shiftStart' in b.dataset,b.className.includes('--active'),b.getAttribute('aria-label').startsWith('Test Employee')]),['TETest Employee','change',false,true,true]);
 if(!phone)ok(await top.locator('.app-worker-full-name').isVisible());ok(await top.evaluate(b=>b.offsetHeight>=44&&b.offsetHeight<=48),width+': le bouton change de hauteur');
 roster.json.on_duty=9;await top.click();await page.locator('.app-choice.is-on').waitFor();ok((await page.locator('.app-choice.is-on').innerText()).includes('Test Employee'));await page.waitForTimeout(350);await shut();roster.json.on_duty=null;
 // Fermer le tiroir pendant que le code part : la saisie reste, la page ne se recharge pas.
 let go;const wait=new Promise(r=>go=r);await page.route('**/tablet-worker/start',async r=>{await wait;await r.fulfill({json:{success:true}});});
 await page.evaluate(()=>{window.kept=3;dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));});await page.locator('[data-tablet-worker-id="9"]').click();await page.waitForTimeout(350);for(const k of '1234')await page.locator(`[data-pin-key="${k}"]`).click();
 await shut();go();await page.waitForFunction(()=>window.kept===2);checks++;
 same(errors,[]);await page.close();}
console.log('Coque : '+checks+' vérifications OK (1180, 768, 390, 360 px)');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
