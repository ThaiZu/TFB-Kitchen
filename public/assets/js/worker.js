/* Le tiroir « Qui utilise la tablette ? » (components/worker_drawer.twig).
   Toucher un nom, taper quatre chiffres : le service commence, sans autre bouton.
   data-shift-action="login|change|logout" sur un bouton ; data-shift-first sur un lien : le code d'abord, la page ensuite. */
(()=>{
'use strict';
const modal=document.getElementById('tabletWorkerModal');if(!modal)return;
const $=id=>document.getElementById(id),T=JSON.parse(modal.dataset.texts),root=modal.dataset.root;
let duty=JSON.parse(modal.dataset.duty||'null');
const list=$('tabletWorkerList'),error=$('tabletWorkerError'),group=$('tabletWorkerPinGroup'),pad=$('tabletWorkerKeypad'),boxes=[...$('tabletWorkerPinBoxes').children];
const drawer=new bootstrap.Modal(modal);
let people=[],chosen=null,busy=false,resume=false,then='',opener=null,request=0;

const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
const say=text=>Kit.message('error',text,{into:error});
const quiet=()=>{error.replaceChildren();error.hidden=true;};
/* Le serveur répond par un code : on affiche une phrase, jamais le code. Une panne de réseau est une TypeError. */
const phrase=(e,other)=>e instanceof TypeError||e.name==='TimeoutError'?T.network:T.codes[e.message]||other;
async function ask(path,body){
 const r=await fetch(root+'/ajax/tablet-worker/'+path,{credentials:'same-origin',signal:AbortSignal.timeout(20000),headers:{'Accept':'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
 let j=null;try{j=await r.json();}catch(_){/* une page à la place du JSON : la phrase générale suffit */}
 if(!r.ok||!j?.success)throw Error(j?.message||'');
 return j;
}

/* ---- La liste, puis la personne seule ---- */
const nameOf=p=>p.name||`${T.someone} #${p.id}`;
const initialsOf=p=>p.initials||nameOf(p).split(/\s+/).map(w=>w[0]).join('').slice(0,2);
const onDuty=p=>!resume&&duty&&(duty.id==null?p.name===duty.name:String(p.id)===String(duty.id));
function row(p){
 const here=onDuty(p),n=el(here?'div':'button','app-choice'+(here?' is-on':'')),name=nameOf(p),text=el('span','app-choice-name',name);
 n.append(el('span','app-initials',initialsOf(p)),text);
 n.firstChild.setAttribute('aria-hidden','true');
 if(here){
  text.append(el('small','',T.duty));
  const end=el('button','k-btn',T.end);end.type='button';end.dataset.shiftAction='logout';n.append(end);return n;
 }
 n.type='button';n.dataset.tabletWorkerId=p.id;n.setAttribute('aria-pressed',String(p===chosen));
 if(p===chosen){n.append(Kit.icon('swap',20));n.title=T.change;}else if(p.responsibility)text.append(el('small','',p.responsibility));
 n.onclick=()=>{if(busy)return;const back=p===chosen;quiet();chosen=back?null:p;draw();if(back)list.querySelector(`[data-tablet-worker-id="${CSS.escape(String(p.id))}"]`)?.focus();};
 return n;
}
function draw(){
 const shown=chosen?[chosen]:people;
 list.replaceChildren(...(shown.length?shown.map(row):[el('p','k-empty',T.empty)]));
 modal.classList.toggle('is-pin',!!chosen);group.hidden=!chosen;empty();
 if(chosen)boxes[0].focus();
}

/* ---- Le code ---- */
function empty(){for(const b of boxes)b.value='';paint();}
function paint(){for(const b of boxes)b.classList.toggle('is-filled',b.value!=='');}
function typed(){
 paint();(boxes.find(b=>!b.value)||boxes[3]).focus();
 if(boxes.some(b=>b.value))quiet();
 const pin=boxes.map(b=>b.value).join('');
 if(pin.length===4)start(pin);
}
async function start(pin){
 if(busy||!chosen)return;busy=true;const again=resume,who=chosen;// fermer le tiroir pendant l'envoi ne doit pas recharger une page à moitié remplie
 pad.setAttribute('aria-busy','true');
 try{
  await ask('start',{employee_id:who.id,pin});
  if(again){duty=who;shownAs(who);resume=false;busy=false;drawer.hide();dispatchEvent(new CustomEvent('kitchen:worker-session-restored'));}
  else if(then)location.assign(then);
  else location.reload();
 }catch(e){busy=false;empty();say(phrase(e,T.start));boxes[0].focus();}
 pad.removeAttribute('aria-busy');
}
pad.addEventListener('click',e=>{
 const key=e.target.closest('[data-pin-key]')?.dataset.pinKey;if(!key||busy)return;
 if(key==='clear')empty();
 else if(key==='back'){const last=boxes.filter(b=>b.value).pop();if(last)last.value='';}
 else{const next=boxes.find(b=>!b.value);if(next)next.value=key;}
 typed();
});
boxes.forEach((box,i)=>{
 box.addEventListener('input',()=>{box.value=box.value.replace(/\D/g,'').slice(0,1);typed();});
 box.addEventListener('keydown',e=>{if(e.key==='Backspace'&&!box.value&&i&&!busy){e.preventDefault();boxes[i-1].value='';typed();}});
 box.addEventListener('paste',e=>{e.preventDefault();const digits=e.clipboardData.getData('text').replace(/\D/g,'').slice(0,4);if(!digits||busy)return;boxes.forEach((b,n)=>b.value=digits[n]||'');typed();});
});

/* La page n'est pas rechargée : le bouton du haut prend le nom de la personne qui vient de taper son code. */
function shownAs(p){
 const b=document.querySelector('#tabletWorkerStatus .app-shift-status'),name=nameOf(p);if(!b)return;
 const swap=el('i','bi bi-arrow-left-right app-shift-status-swap');swap.setAttribute('aria-hidden','true');
 b.replaceChildren(el('span','app-worker-initials',initialsOf(p)),el('span','app-worker-full-name',name),swap);
 b.classList.replace('app-shift-status--anonymous','app-shift-status--active');
 b.dataset.shiftAction='change';delete b.dataset.shiftStart;b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','tabletWorkerModal');
 b.title=`${name} · ${T.change}`;b.setAttribute('aria-label',b.title);
}

/* ---- Ouvrir, fermer ---- */
async function open({message='',again=false,href='',preselect=''}={}){
 const mine=++request;
 resume=again;then=href;chosen=null;people=[];
 list.replaceChildren(el('p','k-empty',T.loading));modal.classList.remove('is-pin');group.hidden=true;
 message?say(message):quiet();
 if(!modal.classList.contains('show'))opener=document.activeElement;
 drawer.show();
 try{
  const answer=await ask('roster');if(mine!==request)return;
  people=answer.employees||[];
  // La page date peut-être : le service est fini (la personne redevient un nom à toucher) ou commencé depuis (droit à la page demandée).
  if(answer.on_duty===null)duty=null;
  else if(then&&answer.on_duty){location.assign(then);return;}
  const at=people.findIndex(onDuty),first=at<0?(resume||!duty?null:duty):people.splice(at,1)[0];
  if(first)people.unshift(first);
  chosen=people.find(p=>preselect&&String(p.id)===String(preselect)&&!onDuty(p))||null;
  draw();if(!chosen)list.querySelector('button')?.focus();
 }catch(e){if(mine===request){list.replaceChildren();Kit.message('error',phrase(e,T.roster),{into:error,action:{onClick:()=>open({again,href,preselect})}});}}
}
// Dès le début de la fermeture : « hidden » arrive après, et effacerait la demande d'un tiroir rouvert aussitôt.
modal.addEventListener('hide.bs.modal',()=>{++request;resume=false;then='';});
modal.addEventListener('hidden.bs.modal',()=>{if(!modal.classList.contains('show'))opener?.focus?.();});
document.addEventListener('click',async e=>{
 const link=e.target.closest('a[data-shift-first]');
 if(link){if(!duty){e.preventDefault();open({href:link.href});}return;}
 const b=e.target.closest('[data-shift-action]');if(!b)return;
 if(b.dataset.shiftAction!=='logout')return open({preselect:b.dataset.preselectWorker});
 b.disabled=true;
 try{await ask('stop',{});location.reload();}
 catch(err){b.disabled=false;const text=phrase(err,T.codes.verification_unavailable);modal.classList.contains('show')?say(text):showSnack(false,text);}
});
/* Après 30 minutes sans rien, le serveur refuse d'enregistrer : la personne revient ici sans perdre ce qu'elle a rempli. */
addEventListener('kitchen:worker-session-expired',()=>open({again:true,message:T.expired}));
})();
