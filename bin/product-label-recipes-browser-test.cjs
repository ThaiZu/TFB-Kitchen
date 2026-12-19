// Onglet « Recettes » de /product-labels : étiquette AFSCA d'un bac qui part au froid.
// Prérequis : php bin/product-labels-render-test.php "$LABEL_FIXTURE_DIR" (écrit product-labels-fr.html).
// Routes simulées : catalog, jobs, operators, create (contrat docs/recipe-label-printing.md).
const {chromium}=require('playwright'),fs=require('fs'),nodePath=require('path'),assert=require('node:assert/strict');
const fixtureDir=process.env.LABEL_FIXTURE_DIR||'/tmp';
const recipes=[
 {id:412,name:'Crème pâtissière vanille',code:'CP',printable:true,fridge_shelf_life_minutes:2880,freezer_shelf_life_minutes:null,
  ingredients:[{name:'lait entier',allergen:true},{name:'sucre',allergen:false},{name:"jaunes d'œufs",allergen:true},{name:'amidon de maïs',allergen:false},{name:'beurre',allergen:true},{name:'vanille',allergen:false}],
  allergens:['lait','œufs'],allergens_known:true,missing:[]},
 {id:413,name:'Pâte sucrée <img src=x onerror="window.rlXss=1">',code:'PS',printable:true,fridge_shelf_life_minutes:7200,freezer_shelf_life_minutes:43200,
  ingredients:[{name:'farine de blé',allergen:true},{name:'beurre',allergen:true}],allergens:['gluten','lait'],allergens_known:true,missing:[]},
 {id:414,name:'Compotée framboise',code:'CF',printable:false,fridge_shelf_life_minutes:null,freezer_shelf_life_minutes:null,ingredients:[],allergens:[],allergens_known:false,missing:['shelf_life']},
];
const operators=[{id:'41',name:'Ana K.',responsibility:'Pâtisserie'},{id:'57',name:'Marek W.',responsibility:''}];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,headless:true,args:['--no-sandbox']});let checks=0;
 try{
  for(const width of [1366,768,390]){
   const page=await browser.newPage({viewport:{width,height:width===1366?900:1024}}),errors=[],posts=[],operatorDays=[];
   let catalog={printer_configured:true,products:[],recipes},jobs=[],lose=true,reject=null,jobReads=0;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://labels.test/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path.endsWith('/product-labels.js')||path.endsWith('/product-label-recipes.js'))return route.fulfill({contentType:'application/javascript',body:fs.readFileSync('public/assets/js/'+nodePath.basename(path),'utf8')});
    if(path.endsWith('/catalog'))return route.fulfill({json:{success:true,data:catalog}});
    if(path.endsWith('/jobs')){jobReads++;return route.fulfill({json:{success:true,data:{jobs}}});}
    if(path.endsWith('/operators')){operatorDays.push(url.searchParams.get('date'));return route.fulfill({json:{success:true,data:{date:url.searchParams.get('date'),operators}}});}
    if(path.endsWith('/create')){
     const body=route.request().postDataJSON();posts.push(body);
     if(reject)return route.fulfill({status:422,json:{success:false,data:{description:reject}}});
     const line=body.lines[0];
     jobs=[{id:'77',status:'submitted',created_at:'2026-12-18 17:32:00',payload_json:JSON.stringify({version:2,kind:'recipe',recipe:{id:line.recipe_id,name:'Crème pâtissière vanille'},lot:'L261218-CP-03',container_index:1,container_count:line.count,expires_at:'2026-12-20T09:40:00+01:00',operator:{id:57,name:'Marek W.'}})}];
     // Première réponse perdue : le même envoi doit être rejoué tel quel.
     if(lose){lose=false;return route.abort('failed');}
     return route.fulfill({json:{success:true,data:{request_id:body.request_id,jobs:[{id:'77',status:'pending'}],lines:[{kind:'recipe',recipe_id:line.recipe_id,lot:'L261218-CP-03',expires_at:'2026-12-20T09:40:00+01:00',job_ids:['77']}]}}});
    }
    if(path.endsWith('.css'))return route.fulfill({contentType:'text/css',body:fs.readFileSync('public/assets/css/'+nodePath.basename(path),'utf8')});
    // La mise en page réelle porte lang et les feuilles de style de l'application.
    const shell=['bootstrap.css','app-shell.css','atelier-theme.css','kitchen-ux.css'].map(f=>`<link rel="stylesheet" href="/kitchen/assets/css/${f}">`).join('');
    return route.fulfill({contentType:'text/html',body:fs.readFileSync(nodePath.join(fixtureDir,'product-labels-fr.html'),'utf8').replace('<html>','<html lang="fr">').replace('</head>',shell+'</head>')});
   });
   await page.goto('https://labels.test/kitchen/product-labels#kux-section-recipes');
   await page.addScriptTag({content:fs.readFileSync('public/assets/js/kitchen-ux.js','utf8')});
   // Trois onglets, une page par onglet.
   assert.equal(await page.locator('[data-kux-tabs] a').count(),3);
   assert.equal(await page.locator('#kux-section-labels').isHidden(),true);
   assert.equal(await page.locator('#kux-section-recipes').isVisible(),true);checks+=3;
   await page.locator('[data-rl-recipes] button').first().waitFor();
   assert.equal(await page.locator('[data-rl-recipes] button').count(),3);
   assert.equal(await page.locator('[data-rl-recipes] button').nth(2).isDisabled(),true);
   assert.match(await page.locator('[data-rl-recipes] button').nth(2).textContent(),/durée de conservation manquante/);checks+=3;
   // Recette → l'origine prend le focus ; une seule conservation possible, elle est choisie.
   await page.click('[data-rl-recipes] button >> nth=0');
   await page.waitForFunction(()=>document.activeElement?.dataset?.rlOrigin==='leftover');
   assert.equal(await page.getAttribute('[data-rl-storage="fridge"]','aria-pressed'),'true');
   assert.equal(await page.locator('[data-rl-storage="freezer"]').isDisabled(),true);
   assert.match(await page.textContent('[data-rl-storage-sub="freezer"]'),/Non autorisé/);checks+=4;
   await page.click('[data-rl-origin="leftover"]');
   await page.waitForFunction(()=>document.activeElement?.matches('[data-rl-weight]'));
   assert.equal(await page.locator('[data-rl-leftover-hint]').isVisible(),true);checks+=2;
   await page.fill('[data-rl-weight]','2,4');await page.click('[data-rl-count="1"]');
   assert.equal(await page.textContent('[data-rl-count-value]'),'2');assert.equal(await page.textContent('[data-rl-print-text]'),'Imprimer 2 étiquettes');checks+=2;
   // Reste fabriqué il y a trois heures : la DLC part de la fabrication, pas de maintenant.
   const made=await page.evaluate(()=>{const d=new Date(Date.now()-3*3600000);d.setSeconds(0,0);const local=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString();return {date:local.slice(0,10),time:local.slice(11,16),until:d.getTime()+2880*60000};});
   await page.fill('[data-rl-date]',made.date);await page.fill('[data-rl-time]',made.time);
   const expected=await page.evaluate(until=>{const d=new Date(until),lang=document.documentElement.lang||undefined;return d.toLocaleDateString(lang,{weekday:'short',day:'2-digit',month:'2-digit',year:'numeric'})+' '+new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit'}).format(d);},made.until);
   assert.equal(await page.textContent('[data-rl-expiry-value]'),expected);assert.equal(await page.textContent('[data-rl-label-expiry]'),expected);checks+=2;
   assert.deepEqual(await page.locator('[data-rl-label-ingredients] strong').allTextContents(),['LAIT ENTIER',"JAUNES D'ŒUFS",'BEURRE']);
   assert.equal(await page.textContent('[data-rl-label-allergens]'),'LAIT, ŒUFS');
   assert.match(await page.textContent('[data-rl-label-qty]'),/^2,4 kg · bac 1\/2$/);checks+=3;
   // Imprimer sans opérateur : on le dit et on y ramène.
   await page.click('[data-rl-print]');
   assert.match(await page.textContent('[data-rl-notice]'),/À compléter : Préparée par/);
   await page.waitForFunction(()=>document.activeElement?.matches('[data-rl-operator-open]'));
   assert.equal(posts.length,0);checks+=3;
   // Tiroir en un toucher : le planning du jour de fabrication.
   await page.click('[data-rl-operator-open]');
   await page.locator('[data-rl-operators] button').first().waitFor();
   assert.equal(operatorDays.at(-1),made.date);
   await page.click('[data-rl-operators] button >> text=Marek W.');
   assert.equal(await page.locator('[data-rl-drawer]').evaluate(d=>d.open),false);
   await page.waitForFunction(()=>document.activeElement?.matches('[data-rl-print]'));
   assert.equal(await page.textContent('[data-rl-label-operator]'),'Marek W.');checks+=4;
   // Réponse perdue puis rejouée : même demande, même request_id.
   await page.click('[data-rl-print]');await page.waitForFunction(()=>document.querySelector('[data-rl-notice]').dataset.tone==='error');
   await page.click('[data-rl-print]');await page.waitForFunction(()=>document.querySelector('[data-rl-notice]').dataset.tone==='ok');
   assert.equal(posts.length,2);assert.equal(posts[0].request_id,posts[1].request_id);
   const line=posts[1].lines[0];
   assert.deepEqual({...line,prepared_at:undefined},{kind:'recipe',recipe_id:412,count:2,weight_g:2400,storage:'fridge',origin:'leftover',prepared_at:undefined,operator_employee_id:57});
   assert.equal(new Date(line.prepared_at).getTime(),made.until-2880*60000);
   assert.equal(posts[1].employee_id,undefined);
   assert.match(await page.textContent('[data-rl-notice]'),/Lot L261218-CP-03\./);checks+=6;
   // Bac suivant : recette à rechoisir, origine, date et personne gardées ; l'historique montre le lot.
   assert.equal(await page.locator('[data-rl-recipes] [aria-pressed="true"]').count(),0);
   assert.equal(await page.getAttribute('[data-rl-origin="leftover"]','aria-pressed'),'true');
   assert.equal(await page.textContent('[data-rl-operator-name]'),'Marek W.');checks+=3;
   await page.waitForFunction(()=>/L261218-CP-03/.test(document.querySelector('[data-jobs]')?.textContent??''));
   const history=await page.textContent('[data-jobs]');assert.match(history,/Crème pâtissière vanille · Lot L261218-CP-03 · 1\/2/);assert.match(history,/Préparé par Marek W\./);checks+=2;
   // Refus de l'API traduit : bac déjà périmé.
   await page.click('[data-rl-recipes] button >> nth=0');reject='already_expired';
   await page.click('[data-rl-print]');await page.waitForFunction(()=>document.querySelector('[data-rl-notice]').dataset.tone==='error');
   assert.equal(await page.textContent('[data-rl-notice]'),'Cette DLC est déjà dépassée : le bac ne peut pas être étiqueté.');checks++;
   reject=null;
   // Trois jours plus tôt : DLC 48 h dépassée, signalée avant tout envoi.
   const old=await page.evaluate(()=>{const d=new Date(Date.now()-72*3600000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);});
   const before=posts.length;await page.fill('[data-rl-date]',old);
   assert.equal(await page.locator('[data-rl-date-problem]').isVisible(),true);
   await page.click('[data-rl-print]');assert.equal(posts.length,before);checks+=2;
   // Texte venant de l'API jamais interprété comme HTML ; aucune largeur qui déborde.
   assert.equal(await page.evaluate(()=>window.rlXss),undefined);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);checks+=3;
   if(width===1366||width===390)await page.screenshot({path:nodePath.join(fixtureDir,`product-label-recipes-${width}.png`),fullPage:true});
   // Nouvelle production : fabriquée maintenant, la date reprend l'horloge et l'opérateur reste s'il est au planning du jour.
   await page.click('[data-rl-origin="production"]');
   const today=await page.evaluate(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);});
   assert.equal(await page.inputValue('[data-rl-date]'),today);
   assert.equal(await page.locator('[data-rl-date-problem]').isHidden(),true);
   for(let i=0;i<50&&!operatorDays.includes(today);i++)await page.waitForTimeout(20);
   assert.ok(operatorDays.includes(today));
   assert.equal(await page.textContent('[data-rl-operator-name]'),'Marek W.');checks+=4;
   // Serveur sans liste « recipes » : l'écran le dit au lieu d'une liste vide.
   catalog={printer_configured:true,products:[]};await page.reload();await page.addScriptTag({content:fs.readFileSync('public/assets/js/kitchen-ux.js','utf8')});
   await page.locator('[data-rl-empty]').waitFor();assert.match(await page.textContent('[data-rl-empty]'),/GET catalog/);assert.equal(await page.locator('[data-rl-search]').isDisabled(),true);checks+=2;
   await page.close();
  }
  console.log(`PASS: ${checks} recipe label browser checks at 1366/768/390px`);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
