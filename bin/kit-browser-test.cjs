/* Le kit dans un vrai navigateur : mêmes réponses qu'en PHP, titre 28/400, fond uni, choix rose, contour au clavier seulement,
   compteur, recherche, tiroir, et aucun débordement de 360 à 1180 px. La page vient de bin/kit-test.php --page. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),php=(...a)=>execFileSync('php',[path.join(__dirname,'kit-test.php'),...a],{encoding:'utf8'});
const TYPES={css:'text/css',js:'application/javascript',ttf:'font/ttf',otf:'font/otf',woff2:'font/woff2'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined}),context=await browser.newContext({timezoneId:'America/New_York',reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 let html='';
 await page.route('https://kit.test/**',route=>{
  const p=new URL(route.request().url()).pathname;
  if(p==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  const f=path.join(root,'public',p);
  return p.startsWith('/assets/')&&fs.existsSync(f)?route.fulfill({contentType:TYPES[path.extname(f).slice(1)]||'application/octet-stream',body:fs.readFileSync(f)}):route.fulfill({status:404,body:''});
 });
 const css=(sel,...props)=>page.locator(sel).first().evaluate((n,ps)=>{const s=getComputedStyle(n);return ps.map(p=>s[p]);},props);
 const PINK='rgb(246, 230, 232)',RUBY='rgb(141, 29, 44)';

 for(const lang of ['fr','nl','en','it','pl']){
  html=php('--page',lang);await page.setViewportSize({width:1180,height:820});await page.goto('https://kit.test/');
  const cases=JSON.parse(php('--cases',lang));
  const got=await page.evaluate(c=>({
   dates:c.dates.map(([v])=>[v,Kit.dateShort(v),Kit.dateShort(v,{time:true}),Kit.dateTitle(v),Kit.dateTitle(v,{time:true})]),
   numbers:c.numbers.map(([v])=>[v,Kit.number(v),Kit.number(v,{decimals:1}),Kit.number(v,{decimals:2,signed:true})]),
   orders:c.orders.map(([v])=>[v,Kit.orderState(v)]),claims:c.claims.map(([v])=>[v,Kit.claimState(v)])}),cases);
  assert.deepEqual(got,cases,`${lang} : kit.js répond comme KitExtension`);
  // Un nombre qu'on écrit ne porte pas de séparateur de milliers : « 1.250 » se relirait 1,25
  await page.evaluate(()=>{window.sums=[];document.addEventListener('k-change',e=>sums.push(e.detail));document.querySelector('.k-list').before(Object.assign(Kit.stepper({value:1250,input:true,step:50}),{id:'js3'}));});
  for(const id of ['s3','js3']){const n=page.locator(`#${id} input`);assert.equal(await n.inputValue(),'1250',`${lang} ${id}`);await page.locator(`#${id} [data-k-more]`).click();assert.equal(await n.inputValue(),'1300',`${lang} ${id}`);}
  await page.fill('#grammes',lang==='en'?'2000.5':'2000,5');await page.locator('#q').focus();
  assert.deepEqual(await page.evaluate(()=>sums),[1300,1300,2000.5],`${lang} : plus de mille dans un champ`);
  for(const width of [360,390,768,1180]){
   await page.setViewportSize({width,height:820});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,`${lang} ${width} : pas de débordement`);
   const small=await page.evaluate(()=>[...document.querySelectorAll('.k-ib,.k-btn,.k-btn-p,.k-seg>*,.k-tile,.k-step>button,.k-in,.k-search,.k-search>button,a.k-row')].filter(e=>e.checkVisibility({visibilityProperty:true})).filter(e=>{const r=e.getBoundingClientRect();return r.width<44||r.height<44;}).map(e=>e.className||e.parentNode.className));
   assert.deepEqual(small,[],`${lang} ${width} : rien sous 44 px`);
   const widths=await page.$$eval('#tiles>*,#seg>*',n=>n.map(e=>Math.round(e.getBoundingClientRect().width)));
   assert.equal(new Set(widths.slice(0,3)).size,1,'cases égales');assert.equal(new Set(widths.slice(3)).size,1,'tuiles égales');
  }
  const [size,weight,synth]=await css('.k-title','fontSize','fontWeight','fontSynthesisWeight');
  assert.deepEqual([size,weight,synth],lang==='pl'?['24px','600','none']:['28px','400','none'],`${lang} : un seul titre`);
 }

 html=php('--page','fr');await page.setViewportSize({width:1180,height:820});await page.goto('https://kit.test/');
 // Fond uni, choix rose, action en bordeaux, bouton éteint beige, aucune ombre posée
 assert.deepEqual(await css('body','backgroundImage','backgroundColor'),['none','rgb(234, 228, 220)']);
 for(const sel of ['#seg [aria-pressed=true]','#tiles [aria-pressed=true]'])assert.deepEqual(await css(sel,'backgroundColor','color'),[PINK,RUBY],sel);
 await page.locator('#seg label').click();assert.deepEqual(await css('#seg label','backgroundColor','color'),[PINK,RUBY],'un bouton radio choisi');
 for(const sel of ['.k-btn-p','#plain'])assert.deepEqual(await css(sel,'backgroundColor','color','boxShadow'),[RUBY,'rgb(255, 255, 255)','none'],sel);
 for(const sel of ['#save','#off'])assert.deepEqual(await css(sel,'backgroundColor','color','opacity'),['rgb(228, 220, 210)','rgb(103, 91, 81)','1'],sel);
 assert.deepEqual(await css('#err','backgroundColor','color'),[PINK,RUBY]);assert.deepEqual(await css('#ok','backgroundColor','color'),['rgb(229, 239, 230)','rgb(37, 102, 51)']);
 // Dans la Journée, dont les règles générales sont fortes, les pièces du kit gardent leur dessin
 const looks=()=>page.evaluate(()=>[...document.querySelectorAll('[class^="k-"],.k-seg>*,.k-search>*,.k-step>*')].filter(e=>e.checkVisibility()).map(e=>{const s=getComputedStyle(e);return [e.tagName+'.'+e.className,s.display,s.flexDirection,s.fontSize,s.fontWeight,s.height,s.padding,s.borderTopWidth,s.borderTopColor,s.borderRadius,s.backgroundColor,s.color,s.opacity,s.gap].join('|');}));
 await page.evaluate(()=>{const m=document.createElement('main');m.append(...document.body.childNodes);document.body.append(m);});const plain=await looks();assert.ok(plain.length>60);
 await page.evaluate(async()=>{for(const f of ['production-day','production-day-forms']){const l=Object.assign(document.createElement('link'),{rel:'stylesheet',href:'/assets/css/'+f+'.css'});await new Promise(r=>{l.onload=r;document.head.append(l);});}Object.assign(document.querySelector('main').style,{maxWidth:'none',margin:0});document.querySelector('main').id='production-day';});
 assert.deepEqual(await looks(),plain,'le kit dans la Journée');
 // … et l'action principale éteinte de la Journée est beige, dans la page comme dans ses fenêtres
 await page.evaluate(()=>document.querySelector('main').insertAdjacentHTML('beforeend','<button class="pd-primary" id="pdOff" disabled>x</button><button class="pd-primary" id="pdAria" aria-disabled="true">x</button><div class="pd-adjust-dialog"><button id="pd-dialog-save" disabled>x</button></div>'));
 for(const sel of ['#pdOff','#pdAria','#pd-dialog-save'])assert.deepEqual(await css(sel,'backgroundColor','color','opacity'),['rgb(228, 220, 210)','rgb(103, 91, 81)','1'],sel);
 await page.locator('#q').focus();assert.equal((await css('#q','outlineStyle'))[0],'none','la recherche garde un seul cadre');await page.goto('https://kit.test/');
 // Contour : rien après un appui, visible au clavier
 for(const sel of ['#plain','#seg button','.k-tile','.k-bar .k-ib','#row']){
  await page.locator(sel).first().click();assert.equal((await css(sel,'outlineStyle'))[0],'none',sel+' : pas de contour après un appui');
  assert.equal((await css(sel,'boxShadow'))[0],'none',sel+' : pas de halo');
 }
 await page.locator('#q').focus();await page.keyboard.press('Shift+Tab');
 const ring=await page.evaluate(()=>{const s=getComputedStyle(document.activeElement);return [s.outlineStyle,s.outlineWidth];});assert.deepEqual(ring,['solid','2px'],'contour au clavier');
 // Icônes au milieu de leur bouton
 const off=await page.$$eval('.k-ib,.k-step>button,.k-search>button',n=>n.filter(b=>b.checkVisibility()).map(b=>{const r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return Math.max(Math.abs(r.x+r.width/2-s.x-s.width/2),Math.abs(r.y+r.height/2-s.y-s.height/2));}));
 assert.ok(Math.max(...off)<=.5,'icônes centrées : '+off);
 // Recherche
 const clear=page.locator('.k-search [data-k-clear]');assert.equal(await clear.isVisible(),false);
 await page.fill('#q','pain');assert.equal(await clear.isVisible(),true);
 await page.evaluate(()=>{window.seen=[];document.getElementById('q').addEventListener('input',e=>seen.push(e.target.value));});
 await clear.click();assert.deepEqual(await page.evaluate(()=>[seen,document.activeElement.id]),[[''],'q']);assert.equal(await clear.isVisible(),false);
 // Compteur
 await page.evaluate(()=>{window.log=[];for(const t of ['k-change','k-remove'])document.addEventListener(t,e=>log.push([t,e.target.id,e.detail]));});
 const s1=page.locator('#s1'),less=s1.locator('[data-k-less]'),more=s1.locator('[data-k-more]');
 assert.equal(await less.getAttribute('aria-label'),'Retirer : Croissant');
 await more.click();assert.equal(await less.getAttribute('aria-label'),'Diminuer : Croissant');await more.click();assert.equal(await more.isDisabled(),true,'au plus');
 await less.click();await less.click();assert.equal(await s1.locator('output').textContent(),'1');await less.click();
 assert.deepEqual(await page.evaluate(()=>log),[['k-change','s1',2],['k-change','s1',3],['k-change','s1',2],['k-change','s1',1],['k-remove','s1',null]]);
 await page.evaluate(()=>{log.length=0;});
 await page.locator('#s2 [data-k-more]').click();assert.equal(await page.inputValue('#poids'),'3');await page.locator('#s2 [data-k-less]').click();assert.equal(await page.inputValue('#poids'),'2,5');
 await page.fill('#poids','-4');await page.locator('#q').focus();assert.equal(await page.inputValue('#poids'),'0','ramené dans les bornes');
 assert.deepEqual(await page.evaluate(()=>log.map(l=>l[2])),[3,2.5,0],'un seul k-change par geste');
 // La barre reste collée au-dessus des onglets et ne couvre pas la fin de page
 await page.evaluate(()=>scrollTo(0,0));const bar=await page.locator('.k-bar').boundingBox();assert.equal(Math.round(bar.y+bar.height),820-80,'8 px au-dessus des onglets');
 // Tiroir : titre long, croix, à côté, Échap, retenue, retour du focus
 await page.locator('#open1').click();const d=page.locator('#d1');assert.equal(await d.evaluate(n=>n.open),true);
 assert.deepEqual(await css('#d1','backgroundColor'),['rgb(255, 255, 255)']);assert.deepEqual(await css('#d1 .k-h2','fontSize','fontWeight'),['20px','400']);
 const box=await d.boundingBox(),foot=await d.locator('footer').boundingBox();assert.equal(Math.round(box.x+box.width),1180);assert.equal(Math.round(foot.y+foot.height),820,'le pied reste visible');
 await page.mouse.click(20,400);assert.equal(await d.evaluate(n=>n.open),false,'un appui à côté ferme');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'open1','le focus revient');
 await page.evaluate(()=>Kit.open('d1'));await page.evaluate(()=>{window.hold=e=>e.preventDefault();document.getElementById('d1').addEventListener('k-close',hold);});
 // Chromium finit par fermer un <dialog> dont on annule « cancel » : quatre Échap de suite, tous retenus
 await page.evaluate(()=>{window.asked=0;document.getElementById('d1').addEventListener('k-close',()=>asked++);});
 for(let i=0;i<4;i++)await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>asked),4,'k-close à chaque Échap');
 await d.locator('header [data-k-close]').click();assert.equal(await d.evaluate(n=>n.open),true,'retenu pendant un envoi');
 await page.evaluate(()=>document.getElementById('d1').removeEventListener('k-close',hold));await page.keyboard.press('Escape');assert.equal(await d.evaluate(n=>n.open),false,'Échap');
 await page.setViewportSize({width:360,height:740});
 await page.evaluate(()=>Kit.open('d2'));const low=await page.locator('#d2').boundingBox();assert.deepEqual([low.x,low.width,Math.round(low.y+low.height)],[0,360,740],'tiroir du bas');await page.evaluate(()=>Kit.close('d2'));
 // Construit par script : rien ne devient du HTML
 await page.evaluate(()=>{const x='<img src=x onerror="window.kitEvil=1">';window.back=0;
  Kit.drawer({id:'js',title:x,sub:x,body:[Kit.message('error',x,{action:{onClick(){window.back++;}}}),Kit.stepper({value:2,name:x,onChange:v=>window.stepped=v})],foot:[{label:'Fermer',close:true},{label:x,primary:true,onClick:()=>window.back++}],onClose:()=>window.gone=true});});
 const js=page.locator('#js');await js.locator('.k-msg .k-btn').click();await js.locator('.k-btn-p').click();await js.locator('[data-k-more]').click();
 assert.deepEqual(await page.evaluate(()=>[back,stepped,document.querySelectorAll('img').length,window.kitEvil??null]),[2,3,0,null]);
 // Du texte sélectionné dans un champ et relâché à côté du tiroir ne le ferme pas
 await page.setViewportSize({width:1180,height:820});await page.evaluate(()=>{const i=Object.assign(document.createElement('input'),{className:'k-in',id:'saisie',value:'à garder'});document.querySelector('#js .k-drawer-b').append(i);});
 const f=await page.locator('#saisie').boundingBox();await page.mouse.move(f.x+60,f.y+20);await page.mouse.down();await page.mouse.move(40,f.y+20,{steps:4});await page.mouse.up();
 assert.equal(await page.inputValue('#saisie'),'à garder','la saisie reste');
 await page.mouse.move(40,400);await page.mouse.down();await page.mouse.move(f.x+60,f.y+20,{steps:4});await page.mouse.up();assert.equal(await js.evaluate(n=>n.open),true,"commencé à côté, relâché dedans : il reste ouvert");
 await js.locator('footer .k-btn').click();await js.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>gone),true,'fermé et retiré de la page');
 await page.evaluate(()=>{const n=document.createElement('div');n.id='msg';document.body.append(n);Kit.message('ok','Fait',{into:'#msg'});});assert.equal(await page.locator('#msg').textContent(),'Fait');
 await page.evaluate(()=>Kit.message('ok','',{into:'#msg'}));assert.deepEqual(await page.$eval('#msg',n=>[n.hidden,n.childElementCount]),[true,0],'un texte vide efface');
 assert.deepEqual(errors,[]);
 if(process.env.KIT_SHOT){for(const [w,n] of [[1180,'t'],[360,'m']]){await page.setViewportSize({width:w,height:820});await page.goto('https://kit.test/');await page.screenshot({path:process.env.KIT_SHOT+'-'+n+'.png',fullPage:true});await page.evaluate(()=>Kit.open('d1'));await page.screenshot({path:process.env.KIT_SHOT+'-d'+n+'.png'});}}
 await browser.close();console.log('kit-browser-test : ok');
})().catch(e=>{console.error(e);process.exit(1);});
