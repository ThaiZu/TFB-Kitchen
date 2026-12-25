(()=>{'use strict';const root=document.getElementById('knowledgeProducts');if(!root)return;
const byId=id=>document.getElementById(id),text=JSON.parse(root.dataset.text),drawer=byId('kpFilters'),opener=byId('kpFilter'),clear=byId('kpFilterClear'),see=byId('kpFilterSee');
const DRAWER=['sector','group','category'],state={life:'',sector:root.dataset.selectedSector||'',group:'',category:''},search=byId('productSearch');
const rows=[...root.querySelectorAll('.product-item')].map(node=>({node,name:node.dataset.productName,life:node.dataset.life,sector:node.dataset.sectorId,sectorName:node.dataset.sectorName||text.unassigned,category:node.dataset.categoryId,categoryName:node.dataset.categoryName||text.no_category,groups:JSON.parse(node.dataset.groups||'[]')}));
const term=()=>search.value.trim().toLocaleLowerCase(),inGroup=row=>!state.group||row.groups.some(g=>String(g.id)===state.group);
// « 0 produit », « 1 produit », « 12 produits » : la règle de chaque langue (few sert au polonais, de 2 à 4).
const plural=new Intl.PluralRules(document.documentElement.lang||'fr'),counted=n=>text[{one:'one',few:'few'}[plural.select(n)]||'many'].replace('%d',Kit.number(n));
/* Les choix d'une rangée suivent ceux des rangées du dessus : une catégorie sans produit dans l'atelier choisi ne s'affiche pas. */
function choices(key,includeSearch=true){
 const map=new Map(),wanted=includeSearch?term():'';
 for(const row of rows){
  if(wanted&&!row.name.toLocaleLowerCase().includes(wanted))continue;
  if(state.life&&row.life!==state.life)continue;
  if(key!=='sector'&&state.sector&&row.sector!==state.sector)continue;
  if(key==='sector')map.set(row.sector,row.sectorName);
  if(key==='group')for(const group of row.groups)map.set(String(group.id),group.name||group.base_name||String(group.id));
  if(key==='category'&&inGroup(row))map.set(row.category,row.categoryName);
 }
 return [...map].sort((a,b)=>a[1].localeCompare(b[1]));
}
function normalize(){
 const lives=new Set(rows.filter(row=>!state.sector||row.sector===state.sector).map(row=>row.life));
 if(state.life&&!lives.has(state.life))state.life='';
 for(const key of ['group','category'])if(state[key]&&!choices(key,false).some(([id])=>id===state[key]))state[key]='';
}
// Le choix en place reste visible même quand la recherche n'en laisse plus aucun produit.
function chosenName(key){
 for(const row of rows){
  if(key==='sector'&&row.sector===state[key])return row.sectorName;
  if(key==='category'&&row.category===state[key])return row.categoryName;
  const group=key==='group'&&row.groups.find(g=>String(g.id)===state[key]);if(group)return group.name||group.base_name||String(group.id);
 }
 return '';
}
function controls(){
 normalize();
 for(const key of DRAWER){
  const box=drawer.querySelector(`[data-card-options="${key}"]`),items=choices(key),focused=box.contains(document.activeElement);
  if(state[key]&&!items.some(([value])=>value===state[key])){const name=chosenName(key);if(name)items.push([state[key],name]);}
  box.replaceChildren(...[['',key==='sector'?text.all:text.all_categories],...items].map(([value,label])=>{
   const button=document.createElement('button');button.type='button';button.className='k-tile';button.textContent=label;
   button.dataset.cardFilter=key;button.dataset.filterValue=value;button.setAttribute('aria-pressed',String(state[key]===value));return button;
  }));
  if(focused)box.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 }
}
function filter(){
 const wanted=term(),lives=new Map([['',0]]);let visible=0;
 for(const row of rows){
  const others=(!state.sector||row.sector===state.sector)&&inGroup(row)&&(!state.category||row.category===state.category)&&(!wanted||row.name.toLocaleLowerCase().includes(wanted));
  if(others){lives.set('',lives.get('')+1);lives.set(row.life,(lives.get(row.life)||0)+1);}
  row.node.hidden=!others||Boolean(state.life&&row.life!==state.life);if(!row.node.hidden)visible++;
 }
 for(const button of root.querySelectorAll('[data-card-filter="life"]')){
  const value=button.dataset.filterValue,count=lives.get(value)||0;
  button.querySelector('small').textContent=Kit.number(count);button.setAttribute('aria-pressed',String(value===state.life));button.disabled=!count&&value!==''&&value!==state.life;
 }
 // « Filtrer » devient rose et compte les choix faits dans le tiroir : une liste raccourcie se voit sans l'ouvrir.
 const used=DRAWER.filter(key=>state[key]).length,label=text.filter+(used?' · '+used:'');
 opener.querySelector('span').textContent=label;opener.classList.toggle('is-on',used>0);clear.disabled=!used;
 see.textContent=text.see.replace('%s',counted(visible));byId('productCount').textContent=counted(visible);
 byId('noResults').hidden=visible!==0;byId('kpShowAll').hidden=!rows.length;
}
function choose(event){
 const button=event.target.closest('[data-card-filter]');if(!button)return;
 const key=button.dataset.cardFilter;state[key]=button.dataset.filterValue;
 if(key==='sector')state.group=state.category='';
 if(key==='group')state.category='';
 controls();filter();
}
root.addEventListener('click',choose);drawer.addEventListener('click',choose);
search.addEventListener('input',()=>{controls();filter();});
clear.addEventListener('click',()=>{state.sector=state.group=state.category='';controls();filter();see.focus();});
byId('kpShowAll').addEventListener('click',()=>{Object.assign(state,{life:'',sector:'',group:'',category:''});search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));search.focus();});
root.querySelectorAll('.kp-photo img').forEach(img=>{img.addEventListener('error',()=>img.hidden=true);if(img.complete&&img.naturalWidth===0)img.hidden=true;});
rows.sort((a,b)=>a.sectorName.localeCompare(b.sectorName)||a.name.localeCompare(b.name));byId('productsGrid').append(...rows.map(row=>row.node));
controls();filter();})();
