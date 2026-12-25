/* Le kit dans la page : window.Kit, le jumeau de components/kit.twig et de core/Twig/KitExtension.
   Chargé par layouts/base.twig avant les scripts d'écran. Textes et jour du magasin : <script id="kitData">.
   Tout texte passe par textContent : une donnée de l'API ne devient jamais du HTML. */
(() => {
'use strict';
const data=JSON.parse(document.getElementById('kitData')?.textContent||'null')||{},T=data.text||{};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const button=(cls,label)=>{const b=el('button',cls);b.type='button';if(label)b.setAttribute('aria-label',label);return b;};

/* Mêmes tracés que components/_icons.twig (bin/kit-test.php compare). */
const ICONS={
'alert-triangle':'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
'circle-alert':'<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/>',
'check':'<path d="M20 6 9 17l-5-5"/>',
'check-circle':'<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
'x':'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
'plus':'<path d="M5 12h14"/><path d="M12 5v14"/>',
'minus':'<path d="M5 12h14"/>',
'trash':'<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
'search':'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
'pencil':'<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.500 2 22l1.500-5.500z"/><path d="m15 5 4 4"/>',
'sliders':'<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h2"/><path d="M10 17h10"/><circle cx="8" cy="17" r="2"/>',
'note':'<path d="M21 15V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10z"/><path d="M15 21v-4a2 2 0 0 1 2-2h4"/>',
'calendar':'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18"/><path d="M8 2v4"/><path d="M16 2v4"/>',
'clock':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
'chevron-up':'<path d="m6 15 6-6 6 6"/>',
'chevron-down':'<path d="m6 9 6 6 6-6"/>',
'chevron-left':'<path d="m15 6-6 6 6 6"/>',
'chevron-right':'<path d="m9 6 6 6-6 6"/>',
'arrow-left':'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
'arrow-right':'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
'arrow-down':'<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
'swap':'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
'refresh-cw':'<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
'eye':'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
'eye-off':'<path d="M10.700 5.100A10.700 10.700 0 0 1 12 5c7 0 10 7 10 7a17 17 0 0 1-2.200 3.200"/><path d="M6.600 6.600A16 16 0 0 0 2 12s3 7 10 7a9.700 9.700 0 0 0 5.400-1.600"/><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200"/><path d="m2 2 20 20"/>',
'phone':'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
'mail':'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
'send':'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
'printer':'<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
'camera':'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
'image':'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
'paperclip':'<path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
'file-text':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6"/><path d="M9 17h6"/>',
'package':'<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/>',
'receipt':'<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/>',
'tag':'<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.41l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".7"/>',
'scan':'<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
'lock':'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
'user':'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="8" r="4"/>',
};

/* ---- Dates, nombres, états ---- */
function read(value){
 if(value instanceof Date)value=Number.isNaN(value.getTime())?'':value.toISOString();
 const m=/^(\d{4})-(\d\d)-(\d\d)(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(Z|[+-](?:0\d|1[0-4]):?[0-5]\d)?)?$/.exec(String(value??'').trim());
 if(!m)return null;
 let [,y,mo,d,h='00',i='00',zone]=m;
 const day=new Date(`${y}-${mo}-${d}T12:00:00Z`);
 if(Number.isNaN(day.getTime())||day.getUTCDate()!==+d)return null;
 if(zone){ // une heure avec fuseau passe à l'heure du magasin
  const at=new Date(m[0].replace(' ','T').replace(/([+-]\d\d)(\d\d)$/,'$1:$2'));
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at).map(x=>[x.type,x.value]));
  [y,mo,d,h,i]=[p.year,p.month,p.day,p.hour,p.minute];
 }
 return {y,mo:+mo-1,d:+d,w:new Date(`${y}-${mo}-${d}T12:00:00Z`).getUTCDay(),h:m[4]?`${h}:${i}`:''};
}
const dayOf=t=>t.d===1?T.first:String(t.d);
const tail=(t,time)=>(t.y===String(data.today||'').slice(0,4)?'':' '+t.y)+(time&&t.h?', '+t.h:'');
function dateShort(value,{time=false}={}){
 const t=read(value);return t?`${T.days_short[t.w]} ${dayOf(t)} ${T.months_short[t.mo]}${tail(t,time)}`:'';
}
function dateTitle(value,{time=false}={}){
 const t=read(value);if(!t)return '';
 const s=T.date_title.replace('{day}',T.days[t.w]).replace('{d}',dayOf(t)).replace('{month}',T.months[t.mo]);
 return s[0].toUpperCase()+s.slice(1)+tail(t,time);
}
function number(value,{decimals=3,signed=false}={}){
 if(value==null||typeof value==='boolean'||String(value).trim()===''||!Number.isFinite(Number(value)))return '';
 const scale=10**decimals,size=Math.floor(Math.abs(Number(value))*scale+.5+1e-7)/scale;
 const [whole,rest='']=size.toFixed(decimals).split('.'),end=rest.replace(/0+$/,'');
 return (size===0?'':Number(value)<0?'\u2212':signed?'+':'')+whole.replace(/\B(?=(\d{3})+$)/g,T.group)+(end?T.decimal+end:'');
}
/* Le même nombre dans un champ : sans séparateur de milliers et avec un moins du clavier, pour être relu tel quel. */
const typed=value=>number(value).replaceAll(T.group,'').replace('\u2212','-');
const stateOf=(tones,texts,code)=>{const k=String(code??'').toLowerCase();return {label:texts?.[k]??T.state_unknown,tone:tones?.[k]??'idle'};};
const orderState=code=>stateOf(data.order,T.order_states,code);
const claimState=code=>stateOf(data.claim,T.claim_states,code);
const state=({label,tone})=>el('span','k-state is-'+tone,label);

/* ---- Icône, message ---- */
function icon(name,size=20){
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round',class:'lc-icon','aria-hidden':'true'}))s.setAttribute(k,v);
 s.innerHTML=ICONS[name]??ICONS['circle-alert'];return s;
}
const SIGN={error:'alert-triangle',warn:'alert-triangle',ok:'check',info:'circle-alert'};
function message(kind,text,{into=null,action=null}={}){
 const n=el('div','k-msg'+(kind==='info'?'':' is-'+kind));
 n.setAttribute('role',kind==='error'?'alert':'status');
 n.append(icon(SIGN[kind]??SIGN.info),el('span','',text));
 if(action){const b=button('k-btn');b.textContent=action.label??T.retry;b.addEventListener('click',action.onClick);n.append(b);}
 const box=typeof into==='string'?document.querySelector(into):into;
 if(box){box.replaceChildren(...(text?[n]:[]));box.hidden=!text;}
 return n;
}

/* ---- Compteur : data-k-step sur la boîte, data-k-less et data-k-more sur les boutons ---- */
const stepOf=box=>{
 const field=box.querySelector('input,output,b'),input=field?.matches('input'),raw=input?field.value:(field?.dataset.value??field?.textContent);
 const lim=(k,d)=>box.dataset[k]===undefined||box.dataset[k]===''?d:Number(box.dataset[k]);
 return {field,input,value:Number(String(raw??'').replace(/[\s\u00a0]/g,'').replace('\u2212','-').replace(',','.'))||0,min:lim('min',0),max:lim('max',Infinity),step:lim('step',1)};
};
/* À relancer après avoir changé le nombre ou les bornes par script. */
function step(box,value){
 const s=stepOf(box);
 if(value!==undefined){s.value=Math.min(s.max,Math.max(s.min,Number(value)||0));
  if(s.input)s.field.value=s.field.type==='number'?String(s.value):typed(s.value);
  else{s.field.dataset.value=s.value;s.field.textContent=number(s.value);}}
 const less=box.querySelector('[data-k-less]'),more=box.querySelector('[data-k-more]'),off='disabled' in box.dataset,last=s.value<=s.min,trash='remove' in box.dataset&&last;
 if(less){less.disabled=off||(last&&!trash);
  if('remove' in box.dataset&&less.dataset.kFace!==String(trash)){less.dataset.kFace=String(trash);less.replaceChildren(icon(trash?'trash':'minus'));less.setAttribute('aria-label',(trash?T.remove:T.less)+(box.dataset.name?' : '+box.dataset.name:''));}}
 if(more)more.disabled=off||s.value>=s.max;
 return box;
}
function stepper({value=0,min=0,max='',step:by=1,name='',remove=false,input=false,onChange,onRemove}={}){
 const box=el('div','k-step'),less=button('',T.less+(name?' : '+name:'')),more=button('',T.more+(name?' : '+name:'')),field=el(input?'input':'output');
 Object.assign(box.dataset,{kStep:'',min,max,step:by,name});if(remove)box.dataset.remove='';
 less.dataset.kLess='';more.dataset.kMore='';less.append(icon('minus'));more.append(icon('plus'));
 if(input){field.type='text';field.inputMode='decimal';field.autocomplete='off';if(name)field.setAttribute('aria-label',name);}
 box.append(less,field,more);
 if(onChange)box.addEventListener('k-change',e=>onChange(e.detail,box));
 if(onRemove)box.addEventListener('k-remove',()=>onRemove(box));
 return step(box,value);
}
const changed=box=>box.dispatchEvent(new CustomEvent('k-change',{bubbles:true,detail:stepOf(box).value}));
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-k-less],[data-k-more]'),box=b?.closest('[data-k-step]');if(!box)return;
 const s=stepOf(box),less='kLess' in b.dataset;
 if(less&&s.value<=s.min){if('remove' in box.dataset)box.dispatchEvent(new CustomEvent('k-remove',{bubbles:true}));return;}
 step(box,Math.round((s.value+(less?-s.step:s.step))*1e6)/1e6);
 if(s.input)for(const type of ['input','change'])s.field.dispatchEvent(new Event(type,{bubbles:true}));
 else changed(box);
});
document.addEventListener('change',e=>{const box=e.target.closest?.('[data-k-step]');if(box&&e.target.matches('input')){step(box,stepOf(box).value);changed(box);}});

/* ---- Recherche : la croix vide le champ et y revient ---- */
const cross=input=>{const x=input.closest('.k-search')?.querySelector('[data-k-clear]');if(x)x.hidden=!input.value;};
document.addEventListener('input',e=>{if(e.target.closest?.('.k-search'))cross(e.target);});
document.addEventListener('click',e=>{
 const x=e.target.closest?.('.k-search [data-k-clear]');if(!x)return;
 const input=x.closest('.k-search').querySelector('input');input.value='';cross(input);input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));
});

/* ---- Tiroir : un <dialog class="k-drawer"> ; data-k-open="id" l'ouvre, data-k-close le ferme ---- */
const find=d=>typeof d==='string'?document.getElementById(d):d;
function open(drawer){const d=find(drawer);if(d&&!d.open)d.showModal();return d;}
/* L'écran peut retenir le tiroir (envoi en cours) : preventDefault() sur k-close. */
function close(drawer,force=false){
 const d=find(drawer);if(!d?.open)return true;
 if(!force&&!d.dispatchEvent(new CustomEvent('k-close',{bubbles:true,cancelable:true})))return false;
 d.close();return true;
}
function drawer({title,sub='',body='',foot=[],side='',id='',onClose}={}){
 const d=el('dialog','k-drawer'+(side?' is-'+side:'')),head=el('header','k-drawer-h'),text=el('div'),h=el('h2','k-h2',title),x=button('k-ib',T.close),main=el('div','k-drawer-b'),end=el('footer','k-drawer-f');
 h.id=(id||'kDrawer'+Math.random().toString(36).slice(2))+'Title';if(id)d.id=id;d.setAttribute('aria-labelledby',h.id);
 x.dataset.kClose='';x.append(icon('x'));text.append(h);if(sub)text.append(el('p','',sub));head.append(text,x);
 main.append(...[body].flat());
 end.append(...[foot].flat().map(f=>{if(f instanceof Node)return f;const b=button(f.primary?'k-btn-p':'k-btn');b.textContent=f.label;if(f.close)b.dataset.kClose='';if(f.onClick)b.addEventListener('click',()=>f.onClick(d,b));return b;}));
 d.append(head,main,end);
 d.addEventListener('close',()=>{onClose?.();d.remove();});
 document.body.append(d);d.showModal();return d;
}
/* Un geste commencé dans le tiroir et relâché à côté (texte sélectionné) ne le ferme pas. */
const beside=e=>{ // le fond d'un <dialog>, c'est lui-même, hors de son cadre
 if(!e.target.matches?.('dialog.k-drawer'))return null;
 const r=e.target.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom?e.target:null;
};
let pressed=null;
document.addEventListener('pointerdown',e=>{pressed=beside(e);},true);
document.addEventListener('click',e=>{
 const opener=e.target.closest?.('[data-k-open]');if(opener){e.preventDefault();open(opener.dataset.kOpen);return;}
 const closer=e.target.closest?.('[data-k-close]');if(closer){close(closer.closest('dialog.k-drawer'));return;}
 if(pressed&&pressed===beside(e))close(pressed); // un appui à côté du tiroir le ferme
});
/* Échap se prend au clavier : après deux « cancel » annulés, Chromium ferme sans demander. « cancel » reste pour le geste retour. */
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
 const d=e.target.closest?.('dialog[open]')??[...document.querySelectorAll('dialog.k-drawer[open]')].pop();
 if(d?.matches('.k-drawer')){e.preventDefault();close(d);}
});
document.addEventListener('cancel',e=>{if(e.target.matches?.('dialog.k-drawer')){e.preventDefault();close(e.target);}},true);

const ready=()=>{document.querySelectorAll('[data-k-step]').forEach(b=>step(b));document.querySelectorAll('.k-search input').forEach(cross);};
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',ready):ready();
window.Kit={dateShort,dateTitle,number,orderState,claimState,state,icon,message,step,stepper,open,close,drawer};
})();
