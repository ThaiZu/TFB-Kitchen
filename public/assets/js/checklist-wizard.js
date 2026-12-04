(() => {
 'use strict';
 const root=document.getElementById('checklist-wizard');if(!root)return;
 const cards=[...root.querySelectorAll('[data-cw-task-id]')];if(!cards.length)return;
 const navigation=document.getElementById('cw-navigation'),previous=document.getElementById('cw-previous'),next=document.getElementById('cw-next'),exit=document.getElementById('cw-exit'),progress=document.getElementById('cw-progress'),bar=document.getElementById('cw-progress-bar'),text=document.getElementById('cw-progress-text'),summary=document.getElementById('cw-summary');
 const tasks=document.getElementById('cw-task-list'),layout=document.createElement('div'),sidebar=document.createElement('details'),list=document.createElement('div'),label=document.createElement('summary');
 layout.className='kux-check-execution';sidebar.className='kux-check-sidebar';
 label.textContent=root.dataset.taskList;const wide=matchMedia('(min-width:760px)');sidebar.open=wide.matches;wide.addEventListener('change',()=>{sidebar.open=wide.matches;});
 sidebar.append(label,list);tasks.before(layout);layout.append(sidebar,tasks);
 const answered=card=>['DONE','FAILED','SKIPPED'].includes(card.dataset.cwStatus),done=cards.filter(answered).length;
 let busy=false,index=cards.findIndex(card=>!answered(card));
 if(index<0&&new URL(location.href).searchParams.get('wizard')!=='1')index=cards.findIndex(card=>card.dataset.cwStatus==='FAILED');
 if(index<0)index=cards.length;
 const url=new URL(location.href);url.searchParams.set('wizard','1');url.searchParams.set('checklist_id',root.dataset.checklistId);url.searchParams.set('date',root.dataset.date);history.replaceState(null,'',url);
 // Bring an element into the band left free by the sticky top bar, the sticky
 // action bar and the fixed tab bar, then move focus to it (or to focusEl).
 // Fits: minimal scroll. Taller than the band: its top is aligned, so the first
 // step of a task (the photo, when one is required) is always on screen.
 const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
 function reveal(el,focusEl,smooth){
  if(!el)return;
  const topBar=document.querySelector('.app-topbar'),tabBar=document.querySelector('.app-tabbar-bar');
  const top=(topBar?Math.max(0,topBar.getBoundingClientRect().bottom):0)+12;
  let bottom=innerHeight;
  if(!navigation.hidden)bottom=Math.min(bottom,navigation.getBoundingClientRect().top);
  if(tabBar&&tabBar.getClientRects().length)bottom=Math.min(bottom,tabBar.getBoundingClientRect().top);
  bottom-=12;
  const r=el.getBoundingClientRect();let dy=0;
  if(r.top<top||r.height>bottom-top)dy=r.top-top;else if(r.bottom>bottom)dy=r.bottom-bottom;
  if(Math.abs(dy)>1)window.scrollBy({top:dy,behavior:smooth&&!reduceMotion.matches?'smooth':'instant'});
  (focusEl||el).focus({preventScroll:true});
 }
 function focusCurrent(){const target=index===cards.length?summary:cards[index];target.tabIndex=-1;reveal(target);}
 // Status is coloured text with an icon, copied from the task card.
 function statusOf(card){
  const source=card.querySelector('.tk-status'),status=document.createElement('span');
  status.className='cw-summary-status';status.dataset.status=card.dataset.cwStatus.toLowerCase();
  const icon=source?.querySelector('i');if(icon)status.append(icon.cloneNode(true));
  status.append(document.createTextNode(source?.textContent.trim()||root.dataset.pending));
  return status;
 }
 function taskButton(card,separator){
  const button=document.createElement('button'),name=document.createElement('span');
  button.type='button';button.className='cw-summary-task is-'+card.dataset.cwStatus.toLowerCase();button.disabled=busy;
  name.className='cw-summary-name';name.textContent=card.querySelector('.tk-title')?.textContent.trim()||'';
  // The separator stays in the accessible text, hidden on screen by the layout.
  const sep=document.createElement('span');sep.className='visually-hidden';sep.textContent=separator;
  button.append(name,sep,statusOf(card));
  return button;
 }
 function render(){
  navigation.hidden=false;progress.hidden=false;summary.hidden=index!==cards.length;
  cards.forEach((card,i)=>card.hidden=i!==index);tasks.hidden=false;
  sidebar.hidden=index===cards.length;list.replaceChildren();
  for(const [position,card] of cards.entries()){
   const button=taskButton(card,' · ');
   if(position===index)button.setAttribute('aria-current','step');
   button.onclick=()=>{if(!busy){index=position;render();focusCurrent();}};
   list.append(button);
  }
  root.dispatchEvent(new CustomEvent('checklist:task',{detail:{card:cards[index]||null}}));
  previous.hidden=index===0;previous.disabled=busy;next.hidden=index===cards.length;next.disabled=busy||!answered(cards[index]||document.createElement('div'));exit.disabled=busy;
  const completed=cards.filter(card=>card.dataset.cwStatus==='DONE').length,failed=cards.filter(card=>card.dataset.cwStatus==='FAILED').length;
  text.textContent=root.dataset.progress.replace('{done}',String(done)).replace('{total}',String(cards.length));
  if(failed&&root.dataset.workFailed)text.textContent+=' · '+root.dataset.workDone+': '+completed+' · '+root.dataset.workFailed+': '+failed;bar.max=cards.length;bar.value=done;
  if(index===cards.length){summary.replaceChildren();const heading=document.createElement('h3');heading.textContent=root.dataset.summary;summary.append(heading);for(const [i,card]of cards.entries()){const button=taskButton(card,' — ');button.dataset.cwReview=card.dataset.cwTaskId;button.onclick=()=>{if(busy)return;index=i;render();focusCurrent();};summary.append(button);}}
 }
 previous.onclick=()=>{if(!busy&&index>0){index--;render();focusCurrent();}};
 next.onclick=()=>{if(!busy&&index<cards.length&&answered(cards[index])){index++;render();focusCurrent();}};
 exit.onclick=()=>{if(!busy)location.assign(root.dataset.backUrl);};
 const originals=new Map();window.ChecklistWizard={reveal,focusCurrent,setBusy(value){busy=value;root.setAttribute('aria-busy',String(value));for(const button of root.querySelectorAll('.btn-complete-task,.btn-fail-task')){if(value){originals.set(button,button.disabled);button.disabled=true;}else button.disabled=originals.get(button)||false;}if(!value)originals.clear();render();}};
 render();focusCurrent();
})();
