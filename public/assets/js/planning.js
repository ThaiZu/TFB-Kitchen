/* Le planning : sept jours, les personnes du jour, leurs heures. Un appui sur les heures les change, « + Service » ajoute quelqu'un.
   Tout nom passe par textContent. Les heures vues à l'écran partent avec chaque changement : le serveur refuse si elles ont bougé. */
(() => {
'use strict';
const seed=document.getElementById('pnData');if(!seed)return;
const root=document.getElementById('planning').dataset.root,T=JSON.parse(document.getElementById('pnText').textContent),K=JSON.parse(document.getElementById('kitData').textContent).text;
const $=id=>document.getElementById(id),fill=(key,values)=>Object.entries(values).reduce((text,[k,v])=>text.replaceAll('{'+k+'}',v),T['pn_'+key]);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const btn=(cls,text,onClick)=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',onClick);return b;};
const DAY=1440,QUARTER=15,min=t=>Number(t.slice(0,2))*60+Number(t.slice(3)),clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const parts=date=>{const [,m,d]=date.split('-').map(Number);return {m:m-1,d,w:new Date(date+'T12:00:00Z').getUTCDay()};};
const first=d=>d===1?K.first:String(d),upper=s=>s[0].toUpperCase()+s.slice(1);
const longDay=date=>{const p=parts(date);return K.date_title.replace('{day}',K.days[p.w]).replace('{d}',first(p.d)).replace('{month}',K.months[p.m]);};
const shortDay=date=>{const p=parts(date);return first(p.d)+' '+K.months_short[p.m];};

let data=JSON.parse(seed.textContent),day=null,turn=0,drawer=null;
const today=()=>data.days.find(x=>x.date===day);
const person=id=>data.people?.find(p=>p.id===id);
const say=(kind,text,action)=>{const box=$('pnMessage');if(!text){box.replaceChildren();box.hidden=true;return;}Kit.message(kind,text,{into:box,action});};
function choose(date){
 day=data.days.some(x=>x.date===date)?date:data.days.some(x=>x.date===data.today)?data.today:data.days[0].date;
 history.replaceState(null,'',location.pathname+(day===data.today?'':'?week='+day)); // recharger la page garde le jour
}

/* ---- La semaine ---- */
function draw(){
 const days=data.days,ends=[days[0].date,days[6].date];
 $('pnWeek').textContent=(ends[0].slice(0,7)===ends[1].slice(0,7)?first(parts(ends[0]).d):shortDay(ends[0]))+' – '+shortDay(ends[1]);
 for(const b of document.querySelectorAll('[data-pn-go]'))b.disabled=!data[b.dataset.pnGo];
 $('pnDays').replaceChildren(...days.map(x=>{
  const p=parts(x.date),n=x.shifts&&new Set(x.shifts.map(s=>s.employee)).size,b=btn('',null,()=>{choose(x.date);say();draw();$('pnDays').querySelector('[aria-pressed=true]').focus({preventScroll:true});});
  const name=el('strong');name.append(el('span','',upper(K.days_short[p.w])),' ',el('span','',String(p.d)));
  const count=el('small');count.append(el('span','pn-wide',n===null?'–':n?fill('shift_n',{n}):T.pn_nobody),el('span','pn-narrow',n?String(n):'–'));
  b.dataset.pnDay=x.date;b.setAttribute('aria-pressed',String(x.date===day));if(x.date===data.today)b.setAttribute('aria-current','date');
  b.append(name,count);return b;
 }));
 const {shifts,open}=today(),list=$('pnList');
 if($('pnAdd'))$('pnAdd').disabled=!open||shifts===null;
 if(shifts===null){list.replaceChildren(Kit.message('error',T.pn_day_failed,{action:{label:T.pn_retry,onClick:()=>load(day)}}));return;}
 if(!shifts.length){list.replaceChildren(el('p','k-empty',T.pn_empty));return;}
 const last=s=>s.night?DAY:min(s.end),from=Math.min(5,...shifts.map(s=>Math.floor(min(s.start)/60))),to=Math.max(20,...shifts.map(s=>Math.ceil(last(s)/60)));
 const at=m=>(m/60-from)/(to-from)*100+'%',axis=el('div','pn-row pn-axis'),scale=el('div','pn-scale');
 for(let h=from+1;h<to;h+=2){const mark=el('span','',h+' h');mark.style.left=at(h*60);scale.append(mark);}
 axis.setAttribute('aria-hidden','true');axis.append(el('i'),scale,el('i'));
 list.replaceChildren(axis,...shifts.map(s=>{
  const row=el('div','pn-row'),who=el('div','pn-who'),bar=el('div','pn-bar'),line=el('i'),hours=s.start+' – '+s.end,role=s.night?T.pn_night:person(s.employee)?.role;
  who.append(el('h2','',s.name));if(role)who.append(el('small','',role));
  line.style.left=at(min(s.start));line.style.width=(last(s)-min(s.start))/60/(to-from)*100+'%';bar.append(line);
  const edit=data.has_shift&&open&&!s.night,time=edit?btn('pn-hours',hours,()=>start({mode:'change',shift:s,start:min(s.start),end:min(s.end)})):el('span','pn-hours',hours);
  if(edit){time.setAttribute('aria-haspopup','dialog');time.setAttribute('aria-label',s.name+', '+hours);time.dataset.pnShift=s.id;}
  row.append(who,bar,time);return row;
 }));
}
async function load(date){
 const mine=++turn;$('pnList').setAttribute('aria-busy','true');
 try{
  const r=await fetch(root+'/planning/week?week='+date+(data.people?'':'&team=1'),{credentials:'same-origin',headers:{'X-Requested-With':'XMLHttpRequest'}}),j=await r.json();
  if(mine!==turn)return true;
  if(!r.ok||!j.success)throw Error();
  data=j.data.people?j.data:{...j.data,people:data.people,recent:data.recent};if(drawer?.isConnected&&!data.has_shift)over();choose(date);say();draw();return true;
 }catch{if(mine===turn)say('error',T.pn_week_failed,{label:T.pn_retry,onClick:()=>load(date)});return false;}
 finally{if(mine===turn)$('pnList').removeAttribute('aria-busy');}
}

/* ---- Le tiroir : un état, redessiné à chaque choix ---- */
let form=null,behind=false;
const over=()=>{behind=true;Kit.close(drawer,true);dispatchEvent(new CustomEvent('kitchen:worker-session-expired'));}; // le code se demande par-dessus : le tiroir se rouvre ensuite tel quel
function start(state){
 say();
 form={date:day,busy:false,confirm:false,search:null,error:'',...state};
 const own=form,d=Kit.drawer({title:own.mode==='add'?T.pn_add_title+', '+longDay(day):own.shift.name+', '+longDay(day),side:'bottom',id:'pnDrawer'});
 drawer=d;d.addEventListener('k-close',e=>{if(own.busy)e.preventDefault();});
 paint(true);
}
/* Qui travaille déjà cette semaine d'abord, et avant tout qui est libre ce jour-là. */
function team(){
 const on=id=>today().shifts.some(s=>s.employee===id),week=id=>data.days.some(x=>x.shifts?.some(s=>s.employee===id));
 return data.people.filter(p=>p.active).sort((a,b)=>on(a.id)-on(b.id)||week(b.id)-week(a.id)||a.name.localeCompare(b.name));
}
const hint=p=>{const s=today().shifts.filter(x=>x.employee===p.id);return s.length?s.map(x=>x.start+' – '+x.end).join(', '):p.role;};
/* Ses heures de la semaine, sinon les plus courantes du magasin. */
function usual(id){
 const all=data.days.flatMap(x=>x.shifts||[]).filter(s=>!s.night),own=all.filter(s=>s.employee===id),count=new Map();
 for(const s of own.length?own:all)count.set(s.start+s.end,(count.get(s.start+s.end)||0)+1);
 const best=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0];
 return best?{start:min(best.slice(0,5)),end:min(best.slice(5))}:{start:480,end:960};
}
function tile(name,sub,on,onClick){const b=btn('pn-tile',null,onClick);b.append(el('strong','',name));if(sub)b.append(el('small','',sub));b.setAttribute('aria-pressed',String(on));return b;}
const pick=p=>{if(form.who?.id!==p.id)Object.assign(form,{who:p,...usual(p.id)});form.search=null;form.error='';paint(true);};
const step=title=>{const s=el('section','pn-step'),h=el('h3','',title);h.tabIndex=-1;s.append(h);return s;};
const clash=()=>{const id=form.who?.id??form.shift?.employee;return today().shifts.find(s=>s.employee===id&&s.id!==form.shift?.id&&form.start<(s.night?DAY:min(s.end))&&form.end>min(s.start));};
function paint(focus=false){
 const body=drawer.querySelector('.k-drawer-b'),foot=drawer.querySelector('.k-drawer-f');
 if(form.search!==null){picker(body,foot);return;}
 const nodes=[];let target=null;
 if(form.mode==='add'){
  const s=step(T.pn_who),tiles=el('div','pn-tiles'),all=team(),head=all.slice(0,3),shown=form.who&&!head.some(p=>p.id===form.who.id)?[form.who,...head.slice(0,2)]:head;
  tiles.append(...shown.map(p=>tile(p.name,hint(p),p.id===form.who?.id,()=>pick(p))));
  if(all.length>3)tiles.append(tile(T.pn_other,T.pn_search,false,()=>{form.search='';paint();}));
  if(!all.length)tiles.append(el('p','k-empty',T.pn_team_failed));
  s.append(tiles);nodes.push(s);target=tiles.querySelector('button');
 }
 const ready=form.mode==='change'||form.who;
 if(ready){
  const pair=el('div','pn-pair');
  pair.append(hour(T.pn_start,'start'),hour(T.pn_end,'end'));nodes.push(pair,el('p','pn-result'));
  if(form.mode==='add')target=pair.querySelector('h3');
 }
 const error=el('div','pn-error');nodes.push(error);body.replaceChildren(...nodes);
 if(form.confirm){
  foot.replaceChildren(el('p','pn-ask',fill('remove_sure',{name:form.shift.name})),btn('k-btn',T.pn_keep,()=>{form.confirm=false;paint(true);}),Object.assign(btn('k-btn-p',T.pn_remove,()=>send('remove')),{id:'pnRemoveYes'}));
  target=foot.querySelector('button');
 }else{
  const save=btn('k-btn-p',T.pn_save,()=>send(form.mode));save.id='pnSave';foot.replaceChildren(save);
  if(form.mode==='change'){const remove=btn('k-btn',null,()=>{form.confirm=true;form.error='';paint(true);});remove.id='pnRemove';remove.append(Kit.icon('trash'),T.pn_remove);foot.prepend(remove);}
 }
 result();
 if(focus)queueMicrotask(()=>{(target??drawer.querySelector('[data-pn-step]'))?.focus({preventScroll:true});if(form.mode==='add'&&form.who)drawer.querySelector('.pn-pair')?.scrollIntoView({block:'nearest'});});
}
/* « 7 », « 730 », « 7h30 » ou « 07:30 » : le pavé de chiffres d'une tablette n'a pas de deux-points. Toujours sur 24 heures. */
function typed(text){
 const m=/^(\d{1,2})(?:\D(\d{2})|(\d{2}))?$/.exec(text.trim())??/^(\d)(\d{2})$/.exec(text.trim());
 const value=m?Number(m[1])*60+Number(m[2]??m[3]??0):NaN;
 return m&&Number(m[2]??m[3]??0)<60&&value<=DAY?value:NaN;
}
/* Une heure : − 15 min, l'heure (elle se tape aussi), + 15 min. Les boutons tombent sur les quarts d'heure. */
function hour(title,key){
 const s=step(title),box=el('div','pn-time'),input=el('input');input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=5;input.setAttribute('aria-label',title);input.dataset.pnTime=key;
 const move=way=>{form[key]=way<0?Math.ceil(form[key]/QUARTER-1)*QUARTER:Math.floor(form[key]/QUARTER+1)*QUARTER;form.error='';result();};
 const less=btn('',T.pn_earlier,()=>move(-1)),more=btn('',T.pn_later,()=>move(1));
 less.dataset.pnStep=key+'-';more.dataset.pnStep=key+'+';less.setAttribute('aria-label',title+' '+T.pn_earlier);more.setAttribute('aria-label',title+' '+T.pn_later);
 input.addEventListener('focus',()=>input.select());
 input.addEventListener('input',()=>{const at=typed(input.value);form[key]=key==='end'&&at===0?DAY:at;form.error='';result(input);});
 input.addEventListener('change',()=>result());
 box.append(less,input,more);s.append(box);return s;
}
/* Ce qui sera enregistré, et si le bouton peut l'être. */
function result(typing=null){
 const line=drawer.querySelector('.pn-result'),save=$('pnSave'),{start:a,end:b,shift}=form;
 Kit.message('error',form.error,{into:drawer.querySelector('.pn-error')});
 if(!line){if(save)save.disabled=true;return;}
 for(const input of drawer.querySelectorAll('[data-pn-time]'))if(input!==typing&&!Number.isNaN(form[input.dataset.pnTime]))input.value=clock(form[input.dataset.pnTime]);
 const ok=b>a&&a%5===0&&b%5===0,busy=ok&&clash(),n=b-a;
 line.classList.toggle('is-short',!ok||!!busy);
 line.replaceChildren(el('strong','',!ok?T.pn_invalid:busy?fill('overlap',{name:form.who?.name??shift.name,from:busy.start,to:busy.end}):fill(n%60?'work_h':'work',{h:Math.floor(n/60),m:String(n%60).padStart(2,'0')})));
 const same=shift&&a===min(shift.start)&&b===min(shift.end);
 if(shift&&!same)line.append(el('span','',fill('was',{from:shift.start,to:shift.end})));
 for(const [key,off] of [['start-',a<=0],['start+',b-a<=QUARTER],['end-',b-a<=QUARTER],['end+',b>=DAY]])drawer.querySelector(`[data-pn-step="${key}"]`).disabled=off||form.busy;
 if(save)save.disabled=!ok||!!busy||same||form.busy;
 for(const b of drawer.querySelectorAll('.k-drawer-f button:not(#pnSave)'))b.disabled=form.busy;
}
function picker(body,foot){
 const box=el('div','k-search'),input=el('input'),list=el('div','pn-found');input.type='search';input.placeholder=T.pn_search;input.setAttribute('aria-label',T.pn_search);box.append(Kit.icon('search'),input);
 const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase();
 const show=()=>{const found=team().filter(p=>plain(p.name).includes(plain(input.value.trim())));list.replaceChildren(...(found.length?found.map(p=>tile(p.name,hint(p),p.id===form.who?.id,()=>pick(p))):[el('p','k-empty',T.pn_no_match)]));};
 input.addEventListener('input',show);show();body.replaceChildren(box,...(data.recent?[el('p','pn-recent',T.pn_recent)]:[]),list);body.scrollTop=0;
 foot.replaceChildren(btn('k-btn',T.pn_back,()=>{form.search=null;paint(true);}));
}

/* ---- L'envoi ---- */
async function send(operation){
 const own=form;if(own.busy)return;
 own.busy=true;own.error='';result();drawer.setAttribute('aria-busy','true');
 const body={date:own.date};
 if(operation==='add')body.employee=own.who.id;else Object.assign(body,{id:own.shift.id,was_start:own.shift.start,was_end:own.shift.end});
 if(operation!=='remove')Object.assign(body,{start:clock(own.start),end:clock(own.end)});
 let answer;
 try{
  const r=await fetch(root+'/planning/'+operation,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},body:JSON.stringify(body)});
  answer=await r.json();
 }catch{answer={reason:'network'};}
 own.busy=false;drawer.removeAttribute('aria-busy');
 if(answer.success){Kit.close(drawer,true);form=null;if(await load(own.date))say('ok',operation==='remove'?T.pn_removed:T.pn_saved);return;}
 if(answer.reason==='shift_required'){over();return;}
 if(['changed','overlap'].includes(answer.reason)){
  // Le planning a bougé : on relit, et ce qui était choisi reste, face aux heures du moment.
  await load(own.date);
  if(form!==own)return;
  own.confirm=false;
  if(own.shift){const now=today().shifts?.find(s=>s.id===own.shift.id);if(!now||now.night){Kit.close(drawer,true);form=null;say('warn',T.pn_changed);return;}own.shift=now;}
  if(own.who&&data.people)own.who=data.people.find(p=>p.id===own.who.id&&p.active)??null;
 }
 own.error=answer.reason==='overlap'?fill('overlap',{name:own.who?.name??own.shift.name,from:answer.from,to:answer.to}):T['pn_'+(['changed','refused','invalid'].includes(answer.reason)?answer.reason:'network')];
 if(today().shifts===null){Kit.close(drawer,true);say('error',own.error);return;}
 paint();drawer.querySelector('.pn-error').scrollIntoView({block:'nearest'});
}
addEventListener('kitchen:worker-session-restored',()=>{data.has_shift=true;});
$('tabletWorkerModal')?.addEventListener('hidden.bs.modal',()=>{if(behind)start(form);behind=false;});

for(const b of document.querySelectorAll('[data-pn-go]'))b.addEventListener('click',()=>{if(data[b.dataset.pnGo])load(data[b.dataset.pnGo]);});
$('pnAdd')?.addEventListener('click',()=>{if(data.people)start({mode:'add',who:null});else say('error',T.pn_team_failed,{label:T.pn_retry,onClick:()=>load(day)});});
choose(new URLSearchParams(location.search).get('week'));draw();
})();
