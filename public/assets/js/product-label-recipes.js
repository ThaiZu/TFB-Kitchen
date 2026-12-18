// Étiquettes de recette (AFSCA) : un bac qui reste et part au froid reçoit nom, DLC,
// ingrédients, allergènes, opérateur et lot. Contrat : docs/recipe-label-printing.md.
// La DLC affichée ici n'est qu'un aperçu : l'API la recalcule et attribue le lot.
(()=>{'use strict';
const page=document.getElementById('product-labels'),box=page?.querySelector('[data-recipe-labels]');if(!page||!box)return;
const t=JSON.parse(page.querySelector('[data-messages]').textContent),q=s=>box.querySelector(s),qa=s=>[...box.querySelectorAll(s)];
const lang=document.documentElement.lang||undefined,clock=new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit'});
const MAX_COUNT=50,MAX_WEIGHT_KG=500,FUTURE_SLACK_MS=5*60000;
const search=q('[data-rl-search]'),list=q('[data-rl-recipes]'),noMatch=q('[data-rl-no-match]'),empty=q('[data-rl-empty]'),emptyText=q('[data-rl-empty-text]');
const originTiles=qa('[data-rl-origin]'),storageTiles=qa('[data-rl-storage]'),weight=q('[data-rl-weight]'),countValue=q('[data-rl-count-value]'),countButtons=qa('[data-rl-count]');
const date=q('[data-rl-date]'),time=q('[data-rl-time]'),leftoverHint=q('[data-rl-leftover-hint]'),expiry=q('[data-rl-expiry]'),expiryLabel=q('[data-rl-expiry-label]'),expiryValue=q('[data-rl-expiry-value]'),dateProblem=q('[data-rl-date-problem]');
const operatorOpen=q('[data-rl-operator-open]'),operatorName=q('[data-rl-operator-name]'),operatorAction=q('[data-rl-operator-action]'),requestedBy=q('[data-rl-requested-by]');
const notice=q('[data-rl-notice]'),print=q('[data-rl-print]'),printText=q('[data-rl-print-text]');
const drawer=q('[data-rl-drawer]'),drawerClose=q('[data-rl-drawer-close]'),people=q('[data-rl-operators]'),peopleIntro=q('[data-rl-operators-intro]'),peopleProblem=q('[data-rl-operators-problem]'),peopleProblemText=q('[data-rl-operators-problem-text]');
const label={tag:q('[data-rl-label-tag]'),name:q('[data-rl-label-name]'),qty:q('[data-rl-label-qty]'),expiry:q('[data-rl-label-expiry]'),prepared:q('[data-rl-label-prepared]'),storage:q('[data-rl-label-storage]'),ingredients:q('[data-rl-label-ingredients]'),allergens:q('[data-rl-label-allergens]'),operator:q('[data-rl-label-operator]')};
const steps={recipe:search,origin:q('#rl-step-origin'),quantity:q('#rl-step-quantity'),storage:q('#rl-step-storage'),prepared:q('#rl-step-prepared'),operator:q('#rl-step-operator')};
const state={recipes:null,recipe:null,origin:null,count:1,storage:null,operator:null,operators:new Map(),busy:false,pending:null,touched:false};

const fmt=(text,...values)=>{let i=0;return String(text??'').replace(/%[sd]/g,()=>String(values[i++]??''));};
const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
const uuid=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const say=(text,tone='')=>{notice.textContent=text;notice.dataset.tone=tone;};
const localNow=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const setNow=()=>{const now=localNow();date.value=now.slice(0,10);time.value=now.slice(11,16);};
const prepared=()=>{if(!date.value||!time.value)return null;const value=new Date(date.value+'T'+time.value);return Number.isNaN(value.getTime())?null:value;};
const iso=value=>value.toISOString().replace(/\.\d{3}Z$/,'Z');
const when=(value,weekday)=>value.toLocaleDateString(lang,{...(weekday?{weekday:'short'}:{}),day:'2-digit',month:'2-digit',year:'numeric'})+' '+clock.format(value);
// Minutes écoulées → « 48 h », « 5 j ».
function duration(minutes){
 if(minutes>4320&&minutes%1440===0)return fmt(t.rl_days,minutes/1440);
 return fmt(t.rl_hours,(minutes/60).toLocaleString(lang,{maximumFractionDigits:1}));
}
const shelf=(recipe,storage)=>{const value=Number(recipe?.[storage==='freezer'?'freezer_shelf_life_minutes':'fridge_shelf_life_minutes']);return Number.isInteger(value)&&value>0?value:null;};
const printable=recipe=>recipe.printable!==false&&!(recipe.missing??[]).length&&(shelf(recipe,'fridge')||shelf(recipe,'freezer'));
// Poids facultatif, saisi en kg (virgule ou point), envoyé en grammes.
function grams(){
 const raw=weight.value.trim().replace(/\s/g,'').replace(',','.');if(raw==='')return null;
 if(!/^\d+(\.\d{1,3})?$/.test(raw))return NaN;
 const kg=Number(raw);return kg>0&&kg<=MAX_WEIGHT_KG?Math.round(kg*1000):NaN;
}
const operatorId=id=>/^[1-9]\d{0,18}$/.test(String(id))?Number(id):id;

// Après chaque choix, l'étape suivante passe à l'écran, sous la barre du haut et au-dessus des onglets.
function focusStep(target){
 const node=target?.matches?.('fieldset')?(target.querySelector('[aria-pressed="true"]:not(:disabled)')??target.querySelector('input:not(:disabled),button:not(:disabled)')??target):target;
 if(!node)return;
 requestAnimationFrame(()=>{
  const rect=node.getBoundingClientRect(),top=88,bottom=innerHeight-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-tabbar-h'))||0)-16;
  if(rect.top<top)scrollBy({top:rect.top-top});else if(rect.bottom>bottom)scrollBy({top:Math.min(rect.bottom-bottom,rect.top-top)});
  node.focus({preventScroll:true});
 });
}
function changed(){state.pending=null;if(notice.dataset.tone!=='wait')say('');paint();}

async function request(action,{body,query}={}){
 const opts={credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest',Accept:'application/json'}};
 if(body){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
 const response=await fetch(page.dataset.root+'/ajax/product-labels/'+action+(query?'?'+new URLSearchParams(query):''),opts);
 let result={};try{result=await response.json();}catch(_){}
 if(!response.ok||!result.success){
  if(response.status===422){const error=new Error('invalid');error.description=typeof result.data?.description==='string'?result.data.description:'';throw error;}
  throw new Error(result.reason==='shift'?'shift':'request');
 }
 return result.data;
}

function renderRecipes(){
 const term=search.value.trim().toLocaleLowerCase(lang),all=state.recipes??[];
 const matches=all.filter(recipe=>String(recipe.name??'').toLocaleLowerCase(lang).includes(term));
 list.replaceChildren();
 for(const recipe of matches){
  const button=el('button','rl-recipe');button.type='button';button.dataset.recipeId=String(recipe.id);
  button.append(el('strong','',String(recipe.name??'')));
  const fridge=shelf(recipe,'fridge'),freezer=shelf(recipe,'freezer');
  const keep=[fridge?t.rl_fridge+' '+duration(fridge):null,freezer?t.rl_freezer+' '+duration(freezer):null].filter(Boolean).join(' · ');
  if(keep)button.append(el('small','',keep));
  const allergens=(recipe.allergens??[]).map(String);
  button.append(el('small','',allergens.length?fmt(t.rl_allergens_list,allergens.join(', ')):t.rl_allergens_unknown));
  if(!printable(recipe)){
   const reasons=(recipe.missing??[]).map(code=>t['rl_missing_'+code]??code);
   if(!fridge&&!freezer&&!reasons.length)reasons.push(t.rl_missing_shelf_life);
   button.append(el('small','rl-recipe-problem',fmt(t.rl_not_printable,reasons.join(', '))));
   button.disabled=true;
  }
  button.onclick=()=>pick(recipe);
  list.append(button);
 }
 noMatch.hidden=!all.length||matches.length>0;
 paintRecipes();
}
function paintRecipes(){
 for(const button of list.children){
  const selected=String(state.recipe?.id)===button.dataset.recipeId;
  button.setAttribute('aria-pressed',String(selected));button.classList.toggle('is-selected',selected);
  if(state.busy)button.disabled=true;else button.disabled=!printable((state.recipes??[]).find(recipe=>String(recipe.id)===button.dataset.recipeId)??{});
 }
}
function pick(recipe){
 if(state.busy||!printable(recipe))return;
 state.recipe=recipe;
 // Une seule conservation possible : elle est choisie d'office. Une conservation interdite est retirée.
 const allowed=['fridge','freezer'].filter(storage=>shelf(recipe,storage));
 if(!allowed.includes(state.storage))state.storage=allowed.length===1?allowed[0]:null;
 changed();focusStep(steps.origin);
}

function paint(){
 const recipe=state.recipe,busy=state.busy;
 paintRecipes();search.disabled=busy||!(state.recipes??[]).length;
 for(const tile of originTiles){const on=tile.dataset.rlOrigin===state.origin;tile.setAttribute('aria-pressed',String(on));tile.disabled=busy;}
 for(const tile of storageTiles){
  const minutes=shelf(recipe,tile.dataset.rlStorage),on=tile.dataset.rlStorage===state.storage;
  tile.setAttribute('aria-pressed',String(on));tile.disabled=busy||!recipe||!minutes;
  q(`[data-rl-storage-sub="${tile.dataset.rlStorage}"]`).textContent=!recipe?'':minutes?fmt(t.rl_shelf,duration(minutes)):t.rl_storage_not_allowed;
 }
 countValue.textContent=String(state.count);
 for(const button of countButtons){const next=state.count+Number(button.dataset.rlCount);button.disabled=busy||next<1||next>MAX_COUNT;}
 weight.disabled=date.disabled=time.disabled=busy;
 const g=grams();weight.setAttribute('aria-invalid',String(Number.isNaN(g)));
 leftoverHint.hidden=state.origin!=='leftover';
 // DLC : fabrication + durée choisie, en minutes écoulées (changement d'heure compris).
 const made=prepared(),minutes=shelf(recipe,state.storage),until=made&&minutes?new Date(made.getTime()+minutes*60000):null,now=Date.now();
 expiry.hidden=!until;
 if(until){expiryLabel.textContent=fmt(t.rl_expiry_calc,(state.storage==='freezer'?t.rl_freezer:t.rl_fridge.toLocaleLowerCase(lang))+' '+duration(minutes));expiryValue.textContent=when(until,true);}
 const problem=made&&made.getTime()>now+FUTURE_SLACK_MS?t.rl_future:until&&until.getTime()<=now?t.rl_expired:'';
 dateProblem.textContent=problem;dateProblem.hidden=!problem;expiry.classList.toggle('is-expired',Boolean(until&&until.getTime()<=now));
 operatorName.textContent=state.operator?.name??t.rl_choose_operator;operatorAction.textContent=state.operator?t.rl_change:t.rl_choose;
 operatorOpen.classList.toggle('is-chosen',Boolean(state.operator));operatorOpen.disabled=busy;
 printText.textContent=state.count===1?t.rl_print_one:fmt(t.rl_print_many,state.count);
 print.disabled=busy||!(state.recipes??[]).length;
 // Aperçu : la même mise en page que l'étiquette imprimée, lot attribué par l'API.
 label.tag.textContent=state.origin?(state.origin==='leftover'?t.rl_tag_leftover:t.rl_tag_production)+(state.storage?' · '+(state.storage==='freezer'?t.rl_freezer:t.rl_fridge.toLocaleLowerCase(lang)):''):'';
 label.name.textContent=recipe?.name??'—';
 const kg=Number.isFinite(g)&&g!==null?(g/1000).toLocaleString(lang,{maximumFractionDigits:3})+' kg · ':'';
 label.qty.textContent=recipe?kg+fmt(t.rl_label_container,state.count):'';
 label.expiry.textContent=until?when(until,true):'—';
 label.prepared.textContent=made?when(made,false):'—';
 label.storage.textContent=state.storage==='freezer'?'−18\u00a0°C':state.storage==='fridge'?'0\u00a0/\u00a0+4\u00a0°C':'—';
 label.ingredients.replaceChildren();
 const ingredients=recipe?.ingredients??[];
 ingredients.forEach((item,index)=>{
  const name=String(item?.name??'');
  label.ingredients.append(item?.allergen?el('strong','',name.toLocaleUpperCase(lang)):document.createTextNode(name),index<ingredients.length-1?', ':'.');
 });
 if(!ingredients.length)label.ingredients.textContent='—';
 const allergens=(recipe?.allergens??[]).map(String);
 label.allergens.textContent=!recipe?'—':allergens.length?allergens.join(', ').toLocaleUpperCase(lang):t.rl_label_allergens_unknown;
 label.operator.textContent=state.operator?.name??'—';
}

// Ce qui manque, dans l'ordre des étapes : le bouton d'impression y ramène.
function missing(){
 const out=[],made=prepared(),minutes=shelf(state.recipe,state.storage),now=Date.now();
 if(!state.recipe)out.push([t.rl_step_recipe,steps.recipe]);
 if(!state.origin)out.push([t.rl_step_origin,steps.origin]);
 if(Number.isNaN(grams()))out.push([t.rl_weight_invalid,weight]);
 if(!state.storage||!minutes)out.push([t.rl_step_storage,steps.storage]);
 if(!made||made.getTime()>now+FUTURE_SLACK_MS||(minutes&&made.getTime()+minutes*60000<=now))out.push([t.rl_step_prepared,date]);
 if(!state.operator)out.push([t.rl_step_operator,operatorOpen]);
 return out;
}

async function loadOperators(day){
 if(state.operators.has(day))return state.operators.get(day);
 const data=await request('operators',{query:{date:day}}),found=(data?.operators??[]).filter(person=>person&&person.id!=null&&person.name);
 state.operators.set(day,found);return found;
}
async function openDrawer(){
 if(state.busy)return;
 const day=date.value;people.replaceChildren();peopleProblem.hidden=true;
 peopleIntro.textContent=day?fmt(t.rl_operators_intro,prepared()?prepared().toLocaleDateString(lang,{weekday:'long',day:'numeric',month:'long'}):day):t.rl_operators_loading;
 if(typeof drawer.showModal==='function')drawer.showModal();else drawer.setAttribute('open','');
 if(!day){peopleProblemText.textContent=fmt(t.rl_need,t.rl_step_prepared);peopleProblem.hidden=false;return;}
 const loading=el('p','rl-hint',t.rl_operators_loading);people.append(loading);
 try{
  const found=await loadOperators(day);people.replaceChildren();
  if(!found.length){peopleProblemText.textContent=t.rl_operators_empty;peopleProblem.hidden=false;drawerClose.focus();return;}
  for(const person of found){
   const selected=String(state.operator?.id)===String(person.id),button=el('button','rl-person');button.type='button';
   button.setAttribute('aria-pressed',String(selected));button.dataset.operatorId=String(person.id);
   const text=el('span','rl-person-text');text.append(el('strong','',String(person.name)));
   if(person.responsibility)text.append(el('small','',String(person.responsibility)));
   button.append(text);
   if(selected){const check=el('i','bi bi-check2');check.setAttribute('aria-hidden','true');button.append(check);}
   button.onclick=()=>{state.operator={id:person.id,name:String(person.name),day};closeDrawer(false);changed();focusStep(print);};
   people.append(button);
  }
  (people.querySelector('[aria-pressed="true"]')??people.querySelector('button'))?.focus();
 }catch(_){people.replaceChildren();peopleProblemText.textContent=t.rl_operators_failed;peopleProblem.hidden=false;state.operators.delete(day);drawerClose.focus();}
}
function closeDrawer(back=true){if(drawer.open){if(typeof drawer.close==='function')drawer.close();else drawer.removeAttribute('open');}if(back)operatorOpen.focus();}
// Une autre date de fabrication : la personne choisie doit être au planning de ce jour-là.
async function checkOperatorDay(){
 const day=date.value;if(!state.operator||!day||state.operator.day===day)return;
 try{const found=await loadOperators(day);if(found.some(person=>String(person.id)===String(state.operator?.id)))state.operator.day=day;else state.operator=null;}
 catch(_){state.operator=null;}
 changed();
}

async function submit(){
 if(state.busy)return;
 const gaps=missing();
 if(gaps.length){say(fmt(t.rl_need,gaps.map(([text])=>text).join(' · ')),'error');focusStep(gaps[0][1]);return;}
 if(!state.touched)setNow();
 const recipe=state.recipe,made=prepared(),g=grams(),minutes=shelf(recipe,state.storage);
 state.busy=true;say(t.rl_sending,'wait');paint();
 try{
  // Même demande rejouée après une réponse perdue : même request_id, donc même lot côté API.
  state.pending??={request_id:uuid(),prepared_at:iso(new Date()),lines:[{kind:'recipe',recipe_id:recipe.id,count:state.count,...(g?{weight_g:g}:{}),storage:state.storage,origin:state.origin,prepared_at:iso(made),operator_employee_id:operatorId(state.operator.id)}]};
  const data=await request('create',{body:state.pending});
  const line=(data?.lines??[]).find(item=>item?.kind==='recipe'),until=line?.expires_at?new Date(line.expires_at):new Date(made.getTime()+minutes*60000);
  say(fmt(t.rl_sent,recipe.name,when(Number.isNaN(until.getTime())?new Date(made.getTime()+minutes*60000):until,true))+(line?.lot?' '+fmt(t.rl_sent_lot,line.lot):''),'ok');
  // Bac suivant : on garde l'origine, la date et la personne, on repart d'une recette à choisir.
  state.pending=null;state.recipe=null;state.storage=null;state.count=1;weight.value='';
  page.dispatchEvent(new CustomEvent('lp:queued'));
  state.busy=false;paint();focusStep(search);
 }catch(error){
  if(error.message==='invalid'){state.pending=null;say(t['rl_err_'+error.description]??(error.description||t.lp_failed),'error');}
  else say(error.message==='shift'?t.lp_shift:t.lp_failed,'error');
 }finally{state.busy=false;paint();}
}

function useCatalog(data){
 if(!data){emptyText.textContent=t.rl_failed_catalog;empty.hidden=false;state.recipes=[];paint();return;}
 if(!Array.isArray(data.recipes)){emptyText.textContent=t.rl_api_missing;empty.hidden=false;state.recipes=[];paint();return;}
 state.recipes=data.recipes.filter(recipe=>recipe&&recipe.id!=null&&recipe.name);
 emptyText.textContent=t.rl_empty_catalog;empty.hidden=state.recipes.some(printable);
 renderRecipes();paint();
}

// Nouvelle production : fabriquée maintenant, l'heure repart de l'horloge.
for(const tile of originTiles)tile.addEventListener('click',()=>{state.origin=tile.dataset.rlOrigin;if(state.origin==='production'&&state.touched){state.touched=false;setNow();checkOperatorDay();}changed();focusStep(weight);});
for(const tile of storageTiles)tile.addEventListener('click',()=>{state.storage=tile.dataset.rlStorage;changed();focusStep(date);});
for(const button of countButtons)button.addEventListener('click',()=>{state.count=Math.min(MAX_COUNT,Math.max(1,state.count+Number(button.dataset.rlCount)));changed();});
weight.addEventListener('input',changed);
for(const input of [date,time])input.addEventListener('input',()=>{state.touched=true;changed();});
date.addEventListener('change',checkOperatorDay);
search.addEventListener('input',renderRecipes);
search.addEventListener('keydown',event=>{if(event.key!=='Enter')return;event.preventDefault();const enabled=[...list.querySelectorAll('button:not(:disabled)')];if(enabled.length===1)enabled[0].click();});
operatorOpen.addEventListener('click',openDrawer);
drawerClose.addEventListener('click',()=>closeDrawer());
drawer.addEventListener('click',event=>{if(event.target===drawer)closeDrawer();});
drawer.addEventListener('cancel',()=>requestAnimationFrame(()=>operatorOpen.focus()));
print.addEventListener('click',submit);
q('[data-rl-form]').addEventListener('submit',event=>{event.preventDefault();submit();});
// Tant que personne ne la touche, l'heure de fabrication suit l'horloge.
setInterval(()=>{if(!state.touched&&!state.busy&&!state.pending){setNow();paint();}},30000);
if(box.dataset.requestedBy){requestedBy.textContent=fmt(t.rl_requested_by,box.dataset.requestedBy);requestedBy.hidden=false;}
setNow();paint();
// Le catalogue est lu une fois par la page (product-labels.js) et partagé.
if(page.lpCatalog!==undefined)useCatalog(page.lpCatalog);
page.addEventListener('lp:catalog',event=>useCatalog(event.detail));
})();
