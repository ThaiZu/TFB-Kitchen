const {chromium}=require('playwright'),fs=require('fs'),nodePath=require('path'),assert=require('node:assert/strict');
const fixtureDir=process.env.LABEL_FIXTURE_DIR||'/tmp',panelRoot=process.env.LABEL_PANEL_ROOT||nodePath.resolve(__dirname,'../../TFB-Panel');
const root=nodePath.join(__dirname,'..'),TYPES={css:'text/css',js:'application/javascript',ttf:'font/ttf',otf:'font/otf',woff2:'font/woff2',woff:'font/woff'};
(async()=>{const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),headless:true,args:['--no-sandbox']});let checks=0;
const same=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
try{
 for(const width of [1366,768,390,360]){
  const phone=width<=820,at=n=>`${width} : ${n}`;
  const context=await browser.newContext({viewport:{width,height:width===1366?768:844},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],posts=[];let fail=true,invalid=false,empty=false,broken=false,shift=false,stored=new Map(),jobs=[],lang='fr';
  if(width===390)await page.addInitScript(()=>Object.defineProperty(crypto,'randomUUID',{value:undefined}));
  await page.addInitScript(()=>{window.asked=0;window.confirm=()=>{window.asked++;return true;};});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://labels.test/**',async route=>{const url=new URL(route.request().url()),path=url.pathname;
   if(path.includes('/assets/')){const f=nodePath.join(root,'public',path.replace(/^\/kitchen(?=\/)/,''));return fs.existsSync(f)?route.fulfill({contentType:TYPES[nodePath.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)}):route.fulfill({status:404,body:''});}
   if(path.endsWith('/catalog')){if(broken)return route.abort('failed');return route.fulfill({json:{success:true,data:{printer_configured:!empty,products:empty?[]:[{id:100,name:'Bread <script>window.labelXss=1</script>',portions:[{id:20,name:'1/2'}]},{id:101,name:'Tarte',portions:[]},...Array.from({length:8},(_,i)=>({id:200+i,name:'Biscuit '+i,portions:[]}))]}}});}
   if(path.endsWith('/jobs'))return broken?route.abort('failed'):route.fulfill({json:{success:true,data:{jobs}}});
   if(path.endsWith('/create')){const body=route.request().postDataJSON();posts.push(body);if(shift)return route.fulfill({status:403,json:{success:false,reason:'shift'}});if(invalid)return route.fulfill({status:422,json:{success:false,data:{description:'Renseignez la durée de conservation dans Admin.'}}});stored.set(body.request_id,1);if(fail){fail=false;return route.abort('failed');}return route.fulfill({json:{success:true,data:{request_id:'1'}}});}
   if(path.endsWith('/reprint')){posts.push(route.request().postDataJSON());return broken?route.abort('failed'):route.fulfill({json:{success:true,data:{request_id:'2'}}});}
   return route.fulfill({contentType:'text/html',body:fs.readFileSync(nodePath.join(fixtureDir,`product-labels-${lang}.html`),'utf8')});
  });
  const open=async()=>{await page.goto('https://labels.test/kitchen/product-labels');await page.locator('[data-products] button').first().waitFor({state:'visible'});};
  const product=page.locator('[data-products] .lp-product').first(),count=page.locator('[data-lines] input').first(),focus=()=>page.evaluate(()=>document.activeElement?.dataset.focus),lines=n=>page.waitForFunction(n=>document.querySelectorAll('[data-lines] li').length===n,n);
  const send=page.locator('[data-send]:visible,[data-sendbar-send]:visible').last(),result=page.locator((phone?'[data-bar-message]':'[data-form-message]')+' .k-msg'),wide=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await open();
  ok(await page.locator('.lp-sendbar').isHidden(),at('rien à envoyer, pas de barre'));ok(await page.locator('[data-queue-empty]').isVisible());ok(await page.locator('[data-send]').isDisabled());
  // Un appui sur le nom ajoute une étiquette, un deuxième complète la même ligne ; +5 en ajoute cinq.
  await product.click();await product.click();
  same(await page.locator('[data-lines] li').count(),1);same(await count.inputValue(),'2');
  await page.locator('[data-products] [data-quick="5"]').first().click();same(await count.inputValue(),'7');
  // − nombre + : le doigt garde sa place, le nombre s'écrit aussi, 300 au plus par produit
  await page.click('[data-focus="more-0"]');same(await count.inputValue(),'8');same(await focus(),'more-0');
  await page.click('[data-focus="less-0"]');same(await count.inputValue(),'7');same(await focus(),'less-0');
  same(await page.locator('.lp-product-count').first().textContent(),'× 7');same((await page.locator('[data-tab-total]').textContent()).trim(),'· 7');
  await count.fill('900');await count.press('Tab');same(await count.inputValue(),'300',at('300 au plus'));ok(await page.locator('[data-focus="more-0"]').isDisabled());ok(await page.locator('[data-quick="5"]').first().isDisabled());
  // Une ligne par produit, sans carte dans la carte ; la portion se choisit seulement quand il y en a
  await page.locator('.lp-product').nth(1).click();same(await page.locator('[data-lines] select').count(),1,at('portion'));
  same(await page.locator('[data-lines] li').evaluateAll(n=>n.map(e=>getComputedStyle(e).backgroundColor)),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)']);
  same(await page.locator('.lp-line .k-step>*').evaluateAll(n=>n.map(e=>e.getBoundingClientRect()).filter(r=>r.width<44||r.height<44).length),0,at('44 px'));
  // Un nom de produit ou de portion très long passe à la ligne : il ne pousse ni le compteur ni la page
  ok(await page.evaluate(()=>{const line=document.querySelector('.lp-line'),name=line.querySelector('strong'),option=line.querySelector('select').options[0],was=[name.textContent,option.text];name.textContent='Couronne feuilletée Zwartewoudtaartgebakspecialiteit pour quatre personnes';option.text='Demi-couronne pour quatre personnes en boîte cadeau';
   const right=e=>e.getBoundingClientRect().right,left=line.querySelector('.k-step').getBoundingClientRect().left,fits=right(name)<=left&&right(line.querySelector('select'))<=left&&document.documentElement.scrollWidth<=innerWidth;[name.textContent,option.text]=was;return fits;}),at('noms très longs'));
  // À 1, la poubelle retire la ligne et le doigt va à la ligne restante
  await page.click('[data-focus="less-1"]');same(await page.locator('[data-lines] li').count(),1);same(await focus(),'less-0');
  await count.fill('1');await count.press('Tab');await page.click('[data-focus="less-0"]');same(await page.locator('[data-lines] li').count(),0);
  await page.fill('[data-search]','zzz');ok(await page.locator('[data-no-match]').isVisible());await page.click('[data-k-clear]');ok(await product.isVisible());
  await page.fill('[data-search]','tart');await page.press('[data-search]','Enter');same(await page.locator('.lp-line strong').textContent(),'Tarte',at('Entrée ajoute le seul résultat'));await page.fill('[data-search]','');await page.click('[data-focus="less-0"]');
  // La date tient sur une ligne ; le crayon ouvre les deux champs
  assert.match(await page.locator('[data-prepared-text]').textContent(),/^Préparé aujourd’hui, \d\d:\d\d$/);ok(await page.locator('[data-prepared]').isHidden());
  await page.click('[data-when]');same(await page.getAttribute('[data-when]','aria-expanded'),'true');await page.fill('[data-prepared-time]','05:15');same(await page.locator('[data-prepared-text]').textContent(),'Préparé aujourd’hui, 05:15');
  await page.fill('[data-prepared]','2026-01-05');same(await page.locator('[data-prepared-text]').textContent(),new Date().getFullYear()===2026?'Préparé lun. 5 janv., 05:15':'Préparé lun. 5 janv. 2026, 05:15');
  // Coupure : l'erreur le dit, la file reste, et renvoyer garde le même numéro
  await product.click();await page.selectOption('[data-lines] select','20');await count.fill('2');await count.press('Tab');
  // Un seul bouton d'envoi sous la main : celui de la file, ou celui de la barre quand la file est plus bas (téléphone)
  if(phone)await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(150);
  ok(await send.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight),at('envoi sous la main'));if(width<=390)ok(await page.locator('[data-sendbar-send]').isVisible(),at('barre'));await send.click();await result.waitFor();
  ok(await result.evaluate(e=>e.matches('.is-error[role=alert]')),at('erreur'));same(await page.locator('[data-lines] li').count(),1);ok(await send.isEnabled());
  if(width===390)await page.screenshot({path:nodePath.join(fixtureDir,'product-labels-kitchen-390.png')});
  await send.click();await lines(0);
  same(posts[0].request_id,posts[1].request_id);same(stored.size,1);same(posts[1].lines,[{product_id:100,portion_id:20,count:2}]);same(posts[1].prepared_at,posts[0].prepared_at);
  // Réussite : « Envoyé · 2 étiquettes » à la place du bouton ; elle part dès qu'on ajoute un produit
  same((await result.textContent()).trim(),'Envoyé · 2 étiquettes');ok(await result.evaluate(e=>e.matches('.is-ok[role=status]')));
  if(phone)ok(await page.locator('[data-bar-row]').isHidden());else ok(await page.locator('[data-send]').isHidden());
  assert.match(await page.locator('[data-prepared-text]').textContent(),/aujourd’hui/);ok(await page.locator('[data-prepared]').isHidden());
  await product.click();same(await page.locator('.k-msg.is-ok').count(),0,at('le message part'));ok(await page.locator('[data-send]').isVisible());
  await send.click();await result.waitFor();same((await result.textContent()).trim(),'Envoyé · 1 étiquette',at('singulier'));
  shift=true;await product.click();await send.click();await page.locator('.k-msg.is-error').waitFor();assert.match(await result.textContent(),/service/);shift=false;await page.click('[data-focus="less-0"]');
  // Impressions récentes : le premier jour sert de titre, une ligne par impression, un état lisible
  const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);};
  const job=(id,status,at,names,extra={})=>({id,status,created_at:at,payload_json:JSON.stringify({version:1,products:names.map(ProductName=>({ProductName})),...extra})});
  const X='Bread <script>window.labelXss=1</script>';
  jobs=[job('5','pending',day(0)+' 08:20:00',['Tarte'],{version:0,requested_count:'4'}),job('4','failed',day(0)+' 08:10:00',['Tarte']),job('3','submitted',day(-1)+' 08:00:00',[X,X,'Tarte']),job('2','blocked',day(-1)+' 07:00:00',['Tarte']),job('1','uncertain','2026-01-05 08:00:00',['Tarte']),job('0','new_code','2026-01-05 07:00:00',[]),{id:'x',status:'cancelled',created_at:'2026-01-05 06:00:00',payload_json:'{'}];
  await page.click('.kux-section-nav a:nth-child(2)');await page.locator('.lp-job').first().waitFor();
  same(await page.locator('.lp-history h2').allTextContents(),['Aujourd’hui','Hier',new Date().getFullYear()===2026?'Lundi 5 janvier':'Lundi 5 janvier 2026']);
  same(await page.locator('.lp-job-name').evaluateAll(n=>n.map(e=>e.textContent.trim())),['4 × Tarte','1 × Tarte',`2 × ${X}, 1 × Tarte`,'1 × Tarte','1 × Tarte','—','—']);
  same(await page.locator('.lp-job .k-state').evaluateAll(n=>n.map(e=>e.textContent.trim())),['En attente','Non envoyé','Envoyé','Bloqué : vérifiez le produit','À vérifier','À vérifier','Annulé']);
  same(await page.locator('.lp-reprint').evaluateAll(n=>n.map(e=>[e.dataset.jobId,e.classList.contains('k-btn-p')])),[['4',true],['3',false],['1',false]],at('un seul bouton plein : la non envoyée'));
  assert.match(await page.locator('[data-updated]').textContent(),/^Mis à jour à \d\d:\d\d$/);
  same(await page.locator('.lp-reprint').first().evaluate(e=>[e.getBoundingClientRect().width>=48,e.getBoundingClientRect().height>=48,e.innerText.trim()||e.textContent.trim()]),[true,true,'Réimprimer']);
  ok(await page.evaluate(()=>scrollY===0&&document.querySelectorAll('.lp-job')[3].getBoundingClientRect().bottom<innerHeight),at('les lignes tiennent'));
  // Réimprimer demande d'abord, garde son numéro après une coupure, et dit le résultat
  await page.locator('.lp-reprint').first().click();await page.locator('dialog[open]').waitFor();ok(!posts.some(p=>p.job_id));await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'detached'}).catch(()=>{});ok(!posts.some(p=>p.job_id),at('fermer n’imprime pas'));
  const again=async()=>{await page.locator('.lp-reprint').first().click();await page.locator('dialog[open] .k-btn-p').click();await page.locator('[data-history-message] .k-msg').waitFor();return page.locator('[data-history-message] .k-msg').evaluate(e=>e.className);};
  broken=true;assert.match(await again(),/is-error/);broken=false;assert.match(await again(),/is-ok/);
  const asks=posts.filter(p=>p.job_id);same(asks.length,2);same(asks[0],asks[1],at('même numéro'));same(asks[0].job_id,'4');same(await page.evaluate(()=>window.asked),0,'pas de fenêtre du navigateur');
  broken=true;await page.click('[data-refresh]');await page.locator('[data-history-message] .is-error').waitFor();same(await page.locator('.lp-job').count(),7,at('la liste reste'));
  broken=false;jobs=[];await page.locator('[data-history-message] button').click();await page.waitForFunction(()=>!document.querySelector('.lp-job'));same(await page.locator('.lp-history h2').allTextContents(),['Aucune impression récente']);ok(await page.locator('[data-refresh]').isVisible());ok(await page.locator('[data-history-message]').isHidden());
  ok(await wide(),at('déborde'));same(await page.evaluate(()=>window.labelXss),undefined);
  // 422 : le message d'Admin, tel quel ; la demande suivante prend un nouveau numéro
  await page.click('.kux-section-nav a:nth-child(1)');invalid=true;await product.click();await send.click();await page.getByText('Renseignez la durée de conservation dans Admin.',{exact:true}).waitFor();
  same(await page.locator('[data-lines] li').count(),1);const rejected=posts.at(-1).request_id;invalid=false;await send.click();await lines(0);assert.notEqual(posts.at(-1).request_id,rejected);checks++;
  if(!phone){
   // Tablette : les deux cartes ont la même hauteur, la page ne défile pas et l'envoi reste visible
   for(let i=0;i<3;i++)await product.click();
   same(await page.evaluate(()=>{const [a,b]=['.lp-picker','.lp-queue'].map(s=>document.querySelector(s).getBoundingClientRect());return [Math.round(a.top-b.top),Math.round(a.bottom-b.bottom),document.querySelector('[data-send]').getBoundingClientRect().bottom<innerHeight-75];}),[0,0,true]);
   await page.screenshot({path:nodePath.join(fixtureDir,'product-labels-kitchen-1366.png'),fullPage:true});
  }
  broken=true;await page.goto('https://labels.test/kitchen/product-labels');await page.locator('[data-load-error] .is-error').waitFor();ok(await page.locator('[data-search]').isDisabled());broken=false;await page.locator('[data-load-error] button').click();await product.waitFor();ok(await page.locator('[data-load-error]').isHidden(),at('réessayer'));
  empty=true;await page.reload();await page.locator('[data-empty-catalog]').waitFor();ok(await page.locator('[data-printer-note]').isVisible());same(await page.locator('[data-products] button').count(),0);ok(await page.locator('[data-search]').isDisabled());empty=false;
  // Les autres langues : le compte s'accorde (trois formes en polonais) et rien ne déborde
  for(const [code,wanted] of [['nl',['1 etiket','3 etiketten']],['en',['1 label','3 labels']],['it',['1 etichetta','3 etichette']],['pl',['1 etykieta','3 etykiety','5 etykiet','22 etykiety','12 etykiet']]]){
   lang=code;await open();
   for(const text of wanted){const n=parseInt(text,10);await product.click();await count.fill(String(n));await count.press('Tab');await send.click();await result.waitFor();ok((await result.textContent()).trim().endsWith('· '+text),`${code} ${text}`);}
   await product.click();ok(await wide(),`${code} ${width}`);
  }
  same(errors,[]);await context.close();
 }
 // La page de l'imprimante vit dans le Panel : son contrôle demande son dossier (LABEL_PANEL_ROOT) et sa page (LABEL_FIXTURE_DIR).
 const panel=[nodePath.join(fixtureDir,'label-printer-fr.html'),nodePath.join(panelRoot,'public/assets/js/product-label-printer.js')].filter(f=>!fs.existsSync(f));
 if(panel.length){console.log(`PASS: ${checks} browser checks; Kitchen 1366/768/390/360px. Panel NON VÉRIFIÉ, fichiers absents : ${panel.join(', ')}`);return;}
 const page=await browser.newPage({viewport:{width:1366,height:768}});let device=10,auto=false,fail=false,writes=[];const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://panel.test/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.endsWith('/product-label-printer.js'))return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(nodePath.join(panelRoot,'public/assets/js/product-label-printer.js'),'utf8')});if(path.includes('/ajax/')){if(route.request().method()==='PUT'){const body=route.request().postDataJSON();writes.push(body);if(fail)return route.fulfill({status:503,json:{success:false}});device=body.device_id;auto=body.auto_receipts;}return route.fulfill({json:{success:true,data:{device_id:device,auto_receipts:auto,devices:[{id:10,name:'POS A',type:'pos'},{id:11,name:'POS B',type:'pos'}]}}});}return route.fulfill({contentType:'text/html',body:fs.readFileSync(nodePath.join(fixtureDir,'label-printer-fr.html'),'utf8')});});
 await page.goto('https://panel.test/panel/shops/product-label-printer');await page.waitForFunction(()=>!document.querySelector('[type=submit]').disabled);await page.selectOption('#lp-device','11');await page.check('#lp-auto');await page.click('[type=submit]');await page.waitForFunction(()=>!document.querySelector('[type=submit]').disabled);assert.equal(device,11);assert.equal(auto,true);assert.equal(writes[0]._csrf,'fixture-token');checks+=3;
 await page.selectOption('#lp-device','');await page.click('[type=submit]');await page.waitForFunction(()=>!document.querySelector('[type=submit]').disabled);assert.equal(device,null);checks++;
 await page.selectOption('#lp-device','11');fail=true;await page.click('[type=submit]');await page.waitForFunction(()=>document.querySelector('[data-notice]').textContent.includes('Impossible'));assert.equal(await page.inputValue('#lp-device'),'11');assert.equal(errors.length,0);checks+=2;
 await page.screenshot({path:nodePath.join(fixtureDir,'product-labels-panel-1366.png'),fullPage:true});await page.close();console.log(`PASS: ${checks} browser checks; Kitchen 1366/768/390/360px, ambiguous response retry, portions, safe text, reprint; Panel device selection, pause and errors`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
