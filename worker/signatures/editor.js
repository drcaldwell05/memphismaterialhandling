'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
Object.assign(symbols,{
  Lock:'<rect width="16" height="11" x="4" y="10" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3"/>',
  Save:'<path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M7 3v6h9V3M7 21v-8h10v8"/>',
  Expand:'<path d="M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5"/>'
});
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[name]}</svg>`;
$$('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
const form=$('#fields'), modal=$('#modal'), stage=$('.stage'), preview=$('#preview');
const inputs=Object.fromEntries([...form.querySelectorAll('input,textarea')].map(input=>[input.name,input]));
const templates={river:'Riverfront',classic:'Classic',letter:'Letterhead'};
const widths={river:550,classic:528,letter:500,short:405};
const endpoint='/dashboard/api/signatures';
const ui=$('#editorUI'), loading=$('#loading');
const fields=[...Object.keys(inputs),'design','reply'];
const baseId='primary';
let drafts=new Map(), active, profile, baseline, kind='new', device='desktop';
const firstDraft=()=>drafts.has(baseId)?baseId:drafts.keys().next().value;
let operation='', issue=null, noticeTimer, fitFrame, expanded=false;
const initials=name=>name.split(/\s+/).filter(Boolean).map(s=>s[0]).filter((_,i,a)=>!i||i===a.length-1).join('').toUpperCase()||'–';
const differs=(a,b)=>fields.some(key=>a[key]!==b[key]);
function changed(){return !!profile&&(!drafts.has(active)||differs(profile,baseline))}
function preventLoss(event){
  if(!changed()&&!operation)return;
  event.preventDefault();
  event.returnValue=true;
}

function checkDraft(row){
  const valid=p=>p&&fields.every(key=>typeof p[key]==='string')&&
    Object.hasOwn(templates,p.design)&&['short','full'].includes(p.reply);
  if(!row||typeof row.id!=='string'||!row.id||!Number.isSafeInteger(row.version)||row.version<1||
     !valid(row.profile)||!valid(row.original))throw new Error('Invalid draft response');
  return row;
}
async function request(method,body,path=''){
  const headers={Accept:'application/json'};
  if(body){
    headers['Content-Type']='application/json';
    headers['X-MMH-Action']='signatures';
  }
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),25000);
  try{
    const res=await fetch(endpoint+path,{
      method, headers, body:body?JSON.stringify(body):undefined,
      mode:'same-origin', referrerPolicy:'same-origin', credentials:'same-origin', cache:'no-store',
      redirect:'manual', signal:controller.signal,
    });
    // Access can return a sign-in redirect or an HTML sign-in challenge.
    if(res.type==='opaqueredirect'||res.redirected||[401,403].includes(res.status)||
       (res.status>=300&&res.status<400)||/^text\/html/i.test(res.headers.get('Content-Type')||'')){
      throw {code:'session',message:'Your session may have expired. Sign in again in a new tab, then retry here.'};
    }
    const data=await res.json();
    if(!res.ok){
      const code=data?.code||([404,409].includes(res.status)?'conflict':'error');
      const message=typeof data?.error==='string'&&data.error.trim()?data.error:'The dashboard couldn’t complete this request. Please try again.';
      throw {code,message};
    }
    return data;
  }finally{clearTimeout(timeout)}
}
function feedback(error,read=false){
  // Never render a response as HTML or expose raw network diagnostics.
  if(error?.code==='conflict'||(!read&&error?.code==='not_found')){
    return {code:'conflict',message:'This draft changed or was deleted in another session. Reload the saved drafts to see the latest version.'};
  }
  if(!(error instanceof Error)&&typeof error?.message==='string')return error;
  return {code:'network',message:read?'Unable to load drafts. Check your connection and try again.':'We couldn’t confirm your change. Check your connection and reload the saved drafts before trying again.'};
}
function actionButton(label,handler){
  const button=document.createElement('button');
  button.type='button';button.className='link';button.textContent=label;button.onclick=handler;
  return button;
}
function recovery(container,problem,initial){
  container.textContent=problem.message;
  if(problem.code==='session'||problem.code==='network'){
    const login=document.createElement('a');
    login.href='/dashboard';login.target='_blank';login.rel='noopener noreferrer';
    login.className='link';login.textContent='Sign in again';
    container.append(' ',login);
  }
  if(initial)container.append(' ',actionButton('Retry',()=>readDrafts()));
  else if(['conflict','network','duplicate'].includes(problem.code)){
    container.append(' ',actionButton('Reload drafts',confirmReload));
  }
}
function lock(label){
  operation=label;
  const pending=!!label;
  if(pending)closeMenus();
  $('#help').disabled=pending;
  $('#fields').setAttribute('aria-busy',String(pending));
  for(const el of ui.querySelectorAll('button,input,textarea'))el.disabled=pending;
  if(profile)status();
}
async function readDrafts(){
  if(operation)return;
  const initial=!profile;
  if(initial){loading.hidden=false;loading.textContent='Loading signature drafts…';ui.hidden=true}
  lock('Loading signature drafts…');
  try{
    const data=await request('GET');
    const rows=data.drafts.map(checkDraft);
    const next=new Map(rows.map(row=>[row.id,row]));
    if(next.size!==rows.length)throw new Error('Duplicate draft IDs');
    drafts=next; // All employee records belong to this dashboard session.
    ui.hidden=false;loading.hidden=true;
    const selected=drafts.has(active)?active:firstDraft();
    if(selected)loadPerson(selected);
    else startNew();
    if(!initial)toast('Saved drafts reloaded.');
  }catch(error){
    const problem=feedback(error,true);
    if(initial){ui.hidden=true;loading.hidden=false;recovery(loading,problem,true)}
    else showProblem(problem);
  }finally{lock('')}
}
function confirmReload(){
  if(operation)return;
  if(!changed()){readDrafts();return}
  dialog('Reload saved drafts?','<p>Reloading replaces your unsaved changes with the latest saved drafts. You can cancel to copy or export your edits first.</p>',[
    ['Cancel',''],['Reload drafts','primary',readDrafts]
  ]);
}
function showProblem(problem){
  issue=problem;
  toast(problem.message,'CircleAlert');
}
function toast(message,sym='CircleCheck'){
  const bar=$('#toast');
  (modal.open?modal:document.body).append(bar);
  bar.innerHTML=icon(sym);bar.append(document.createTextNode(message));bar.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>bar.hidden=true,3700);
}
function setPersonValues(){
  $('#employeeName').textContent=profile.name||'New employee';
  $('#employeeTitle').textContent=profile.title||'New draft';
  $('#initials').textContent=initials(profile.name);
}
function status(){
  const row=drafts.get(active),dirty=changed(),state=$('#state');
  if(dirty||operation)window.addEventListener('beforeunload',preventLoss);
  else window.removeEventListener('beforeunload',preventLoss);
  if(operation)state.textContent=operation;
  else if(issue)recovery(state,issue,false);
  else if(dirty)state.textContent='Unsaved changes. Save this draft to keep it in the dashboard.';
  else {
    const saved=new Date(row.updatedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    state.textContent='Draft saved · '+saved+' · Version '+row.version;
  }
  $('#reset').innerHTML=icon('RotateCcw')+(dirty?'Reset changes':'Restore original'); // Original stays available separately from history.
  $('#reset').disabled=!!operation||(!dirty&&(!row||!differs(baseline,row.original)));
  $('#delete').hidden=active===baseId||!row;
  updateDelivery(row,dirty);
}
function isDomain(host){
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host);
}
function website(value){
  let s=value.trim();
  if(!s||/\s|[\\<>"]/.test(s))return '';
  if(!/^https?:\/\//i.test(s))s='https://'+s;
  try{
    const url=new URL(s);
    if(!isDomain(url.hostname)||url.username||url.password||url.port||!/^https?:$/.test(url.protocol))return '';
    url.protocol='https:';
    return url.href.length<=inputs.web.maxLength?url.href:'';
  }catch{return ''}
}
function emailValid(value){
  const [local,host,extra]=value.split('@');
  return !!host&&extra===undefined&&isDomain(host)&&local.length<=64&&
    /^[a-z0-9.!$%'+_~-]+$/i.test(local)&&!/^\.|\.\.|\.$/.test(local);
}
function ready(){
  for(const [name,input] of Object.entries(inputs)){
    input.setCustomValidity('');
    if(input.required&&!profile[name])input.setCustomValidity('Enter a value for this field.');
    if(/[<>\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(profile[name]))
      input.setCustomValidity('Remove angle brackets and special formatting characters.');
  }
  for(const name of ['direct','office']){
    const value=profile[name];
    if(!value&&name==='office')continue;
    const digits=value.replace(/\D/g,'');
    if(!/^\+?[\d .()–-]+$/.test(value)||!(digits.length===10||(digits.length===11&&digits[0]==='1')||(value[0]==='+'&&digits.length>=7&&digits.length<=15)))
      inputs[name].setCustomValidity('Enter a phone number with area code.');
  }
  if(profile.email&&!emailValid(profile.email))inputs.email.setCustomValidity('Enter a complete email address.');
  if(!website(profile.web))inputs.web.setCustomValidity('Enter a company website, such as memphismaterialhandling.com.');
  return form.reportValidity();
}
function renderPiece(design,fullText=false){
  const safe={...profile,web:website(profile.web)};
  if(!fullText){
    safe.name ||= 'Full name';safe.title ||= 'Job title';safe.company ||= 'Company';
    safe.direct ||= 'Direct phone';safe.email ||= 'Email address';
  }
  const s=signature(safe,design,design==='short');
  if(!fullText){
    if(!safe.web)s.html=s.html.replaceAll('href=""','');
    if(!emailValid(profile.email))s.html=s.html.replace(/href="mailto:[^"]*"/g,'');
    if(!profile.direct)s.html=s.html.replaceAll('href="tel:+"','');
  }
  return s;
}
function currentDesign(){return kind==='reply'&&profile.reply==='short'?'short':profile.design}
function fit(){
  cancelAnimationFrame(fitFrame);
  fitFrame=requestAnimationFrame(()=>{
    for(const sheet of $$('.signature')){
      const box=sheet.parentElement, style=getComputedStyle(box);
      const width=box.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      if(width<=0)continue;
      if(sheet.id==='sig'&&device==='phone'){
        sheet.style.width='100%';sheet.style.zoom='1';continue;
      }
      const natural=+sheet.dataset.width;
      sheet.style.width=natural+'px';
      let factor=Math.min(1.28,width/natural);
      if(sheet.closest('.mini'))factor=Math.min(factor,82/Math.max(1,sheet.offsetHeight));
      sheet.style.zoom=String(factor);
    }
  });
}
function renderPreview(){
  const design=currentDesign();
  stage.classList.toggle("short",design==="short");
  const sig=$('#sig');sig.dataset.width=widths[design];sig.innerHTML=renderPiece(design).html;
  for(const a of sig.querySelectorAll('a[href^="https:"]')){a.target='_blank';a.rel='noopener noreferrer'}
  stage.classList.toggle('phone',device==='phone');
  $$('[data-device]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.device===device)));
  $$('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
  $('#exportTitle').textContent=kind==='new'?'New email':'Replies & forwards';
  fit();
}
function renderTemplates(){
  const isReply=kind==='reply',choices=isReply?{short:'Condensed',full:'Same as new email'}:templates;
  const selected=isReply?profile.reply:profile.design;
  const container=$('#templates');container.classList.toggle('for-reply',isReply);
  $('#designHeading').textContent=isReply?'Replies and forwards':'Signature template';
  $('#choice').textContent=isReply?'':templates[profile.design];
  if(container.dataset.mode!==kind){
    container.dataset.mode=kind;
    container.innerHTML=Object.entries(choices).map(([id,label])=>`<button class="template" data-template="${id}" aria-label="${label}"><span class="mini" aria-hidden="true" inert><span class="signature"></span></span><span class="t-label">${label}<i class="radio">${icon('Check')}</i></span></button>`).join('');
  }
  for(const button of container.children){
    const id=button.dataset.template;
    const choice=id==='full'?profile.design:id;
    button.setAttribute('aria-pressed',String(selected===id));
    const mini=button.querySelector('.signature');
    mini.dataset.width=widths[choice];
    mini.innerHTML=renderPiece(choice).html;
    mini.querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
  }
  fit();
}
function refresh(){
  setPersonValues();renderPreview();renderTemplates();status();
}
function displayWebsite(url){return url.replace(/^https:\/\/(?:www\.)?/,'').replace(/\/$/,'')}
function showFields(){
  for(const [name,input] of Object.entries(inputs)){
    input.setCustomValidity('');
    input.value=name==='web'?displayWebsite(profile.web):profile[name];
  }
}
function loadPerson(id,newEntry){
  active=id;
  const row=drafts.get(id);
  profile={...(newEntry||row.profile)};
  baseline={...(row?.profile||profile)};
  employeeTabs();
  issue=null;kind='new';
  showFields();refresh();
}
async function save(){
  if(operation||!profile||!ready())return false;
  const row=drafts.get(active);
  const payload={id:active,version:row?.version??0,profile:{...profile,web:website(profile.web)}};
  lock('Saving draft…');
  try{
    const data=await request('PUT',payload);
    const updated=checkDraft(data.draft);
    if(updated.id!==active||updated.version<=payload.version)throw new Error('Unexpected draft version');
    drafts.set(active,updated);
    employeeTabs();
    profile={...updated.profile};baseline={...profile};issue=null;
    showFields();refresh();
    toast('Draft saved in the dashboard.');
    return true;
  }catch(error){
    showProblem(feedback(error));
    return false;
  }finally{
    lock('');
    if(issue?.code==='duplicate')inputs.email.focus();
  }
}
form.onsubmit=e=>{e.preventDefault();save()};
form.oninput=e=>{
  if(!profile||operation)return;
  const input=e.target;input.setCustomValidity('');
  if(input.name==='email'&&/[\r\n]/.test(input.value))input.value=input.value.replace(/[\r\n]+/g,'');
  const value=input.value.trim();
  profile[input.name]=input.name==='web'&&value===displayWebsite(baseline.web)?baseline.web:value;
  if(issue&&!['conflict','network','session'].includes(issue.code))issue=null;
  refresh();
};
function closeMenus(){
  for(const [trigger,panel] of [['#export','#exportMenu'],['#employee','#people']]){
    $(panel).hidden=true;$(trigger).setAttribute('aria-expanded','false');
  }
}
function toggleMenu(trigger,panel){
  const opening=$(panel).hidden;closeMenus();
  if(opening){$(panel).hidden=false;$(trigger).setAttribute('aria-expanded','true')}
}
$('#employee').onclick=()=>{
  const menu=$('#people');menu.replaceChildren();
  for(const [id,{profile:p}] of drafts){
    const button=document.createElement('button');
    button.innerHTML=`<span class="avatar"></span><span class="person"><b></b><span></span></span>${id===active?icon('Check'):''}`;
    button.querySelector('.avatar').textContent=initials(p.name);
    button.querySelector('b').textContent=p.name;
    button.querySelector('.person span').textContent=p.title;
    button.onclick=()=>{closeMenus();if(id!==active)beforeSwitch(()=>{loadPerson(id);toast('Employee selected.')})};
    menu.append(button);
  }
  const add=document.createElement('button');add.className='add-more';add.innerHTML=icon('UserPlus')+'Add employee';add.onclick=newPerson;menu.append(add);
  toggleMenu('#employee','#people');
};
$('#export').onclick=()=>toggleMenu('#export','#exportMenu');
document.addEventListener('click',e=>{if(!e.target.closest('.pop'))closeMenus();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!modal.open){
    if(!$('#people').hidden)$('#employee').focus();
    if(!$('#exportMenu').hidden)$('#export').focus();
    if(document.body.classList.contains('nav-open'))closeNav();
    closeMenus();
  }
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&!modal.open){
    e.preventDefault();save();
  }
});
for(const trigger of ['#employee','#export']){
  $(trigger).parentElement.addEventListener('focusout',event=>{
    if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))closeMenus();
  });
}
function dialog(title,html,actions){
  closeMenus();
  $('#modalTitle').textContent=title;
  if(typeof html==='string')$('#modalBody').innerHTML=html;
  else $('#modalBody').replaceChildren(html);
  const group=$('#modalActions');group.replaceChildren();
  for(const [text,style,fn] of actions){
    const b=document.createElement('button');b.className='btn '+style;b.textContent=text;
    b.onclick=()=>{modal.close();if(fn)fn()};
    group.append(b);
  }
  modal.showModal();
}
function beforeSwitch(next){
  if(operation||!profile)return;
  if(!changed()){next();return}
  dialog('Unsaved changes','<p>Save your changes before switching employees?</p>',[
    ['Cancel',''],['Discard','',next],['Save draft','primary',async()=>{if(await save())next()}]
  ]);
}
function startNew(){
  const defaults=drafts.get(baseId)?.original||drafts.values().next().value?.original;
  loadPerson('p-'+crypto.randomUUID(),{
    name:'',title:'',email:'',direct:'',
    company:defaults?.company||'',office:defaults?.office||'',web:defaults?.web||'',
    design:profile?.design||'river',reply:profile?.reply||'short',
  });
}
function newPerson(){
  closeMenus();
  beforeSwitch(()=>{
    startNew();
    inputs.name.focus();inputs.name.scrollIntoView({block:'center'});
  });
}
$('#add').onclick=newPerson;
async function deleteDraft(){
  if(operation||active===baseId||!drafts.has(active))return;
  lock('Deleting draft…');
  try{
    const result=await request('DELETE',{id:active,version:drafts.get(active).version});
    if(result.deleted!==true)throw new Error('Deletion was not confirmed');
    drafts.delete(active);
    const next=firstDraft();
    if(next)loadPerson(next);
    else startNew();
    toast('Draft deleted from the dashboard.');
  }catch(error){showProblem(feedback(error))}
  finally{lock('')}
}
$('#delete').onclick=()=>{
  if(operation||active===baseId||!drafts.has(active))return;
  dialog('Delete employee draft?','<p>This permanently deletes the selected draft, its saved versions, test previews and any unsaved edits from the dashboard. The employee’s Microsoft account and Outlook signature will stay unchanged.</p>',[
    ['Cancel',''],['Delete draft','danger',deleteDraft]
  ]);
};
$('#reset').onclick=()=>{
  if(operation)return;
  const row=drafts.get(active),restore=!changed()&&row;
  const message=restore?'Restore the original contact details and template? Save the draft to keep the restored version.':row?'Discard unsaved changes for this employee?':'Discard this new employee draft?';
  dialog(restore?'Restore original draft?':'Reset changes?','<p>'+message+'</p>',[
    ['Cancel',''],[restore?'Restore':'Discard changes','primary',()=>{
      const next=row?active:firstDraft();
      if(restore)loadPerson(active,row.original);
      else if(next)loadPerson(next);
      else startNew();
    }]
  ]);
};
$('#help').onclick=()=>dialog('Email signatures','<p>Edit an employee’s contact details and select a template for new messages. Choose <strong>Replies &amp; forwards</strong> to use a condensed signature or the same design.</p><p><strong>Save draft</strong> keeps a private version in the dashboard. Select <strong>Version history</strong> to restore an earlier version for review.</p><p><strong>Test preview</strong> uses the selected employee’s saved version to compare new mail, replies and forwards. Outlook is disconnected. Nothing will be sent or queued for delivery.</p><p>Use <strong>Export</strong> to copy the current signature, download it as HTML, or check the layout in an Outlook sample email.</p>',[['Got it','primary']]);
$('#close').onclick=()=>modal.close();
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
function expandPreview(){
  closeMenus();expanded=true;modal.classList.add('large');
  $('#modalTitle').textContent='Signature preview';$('#modalActions').replaceChildren();
  $('#modalBody').replaceChildren(preview);$('#expand').hidden=true;
  modal.showModal();fit();
}
modal.addEventListener('close',()=>{
  if(expanded){
    $('.right').prepend(preview);expanded=false;modal.classList.remove('large');$('#expand').hidden=false;
    fit();
  }
  if(modal.contains($('#toast'))){$('#toast').hidden=true;document.body.append($('#toast'))}
});
$('#expand').onclick=expandPreview;
$('#phoneJump').onclick=expandPreview;
document.addEventListener('scroll',()=>$('#phoneJump').classList.toggle('visible',window.scrollY>360),{passive:true});
$$('[data-kind]').forEach(button=>button.onclick=()=>{kind=button.dataset.kind;renderPreview();renderTemplates()});
$$('[data-device]').forEach(button=>button.onclick=()=>{device=button.dataset.device;renderPreview()});
$('#templates').onclick=e=>{
  const b=e.target.closest('[data-template]');if(!b)return;
  profile[kind==='reply'?'reply':'design']=b.dataset.template;
  refresh();
};
function closeNav(){
  $('#shade').hidden=true;document.body.classList.remove('nav-open');$('#openNav').setAttribute('aria-expanded','false');
  $('#main').inert=false;$('.topbar').inert=false;
}
$('#openNav').onclick=()=>{
  document.body.classList.add('nav-open');$('#shade').hidden=false;$('#openNav').setAttribute('aria-expanded','true');
  $('#main').inert=true;$('.topbar').inert=true;$('#closeNav').focus();
};
$('#shade').onclick=closeNav;$('#closeNav').onclick=()=>{closeNav();$('#openNav').focus()};
$('nav').addEventListener('click',closeNav);
matchMedia('(min-width:1136px)').addEventListener('change',closeNav);
function exportData(){
  return renderPiece(currentDesign(),true);
}
async function copyCurrent(){
  if(!ready()){if(expanded){modal.close();setTimeout(ready,100)}return}
  const {html,plain}=exportData();
  try{
    await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);
    toast('Signature copied with formatting.');
  }catch{
    const sel=getSelection(), range=document.createRange();
    range.selectNodeContents($('#sig'));sel.removeAllRanges();sel.addRange(range);
    let ok=false;
    try{ok=document.execCommand('copy')}catch{}
    if(ok)sel.removeAllRanges();
    toast(ok?'Signature copied.':'Signature selected. Use your device’s Copy command.',ok?'CircleCheck':'Info');
  }
}
function exportFile(ext){
  if(!ready())return;
  const {html,plain}=exportData();const eml=ext==='eml';
  const text=eml?makeSample(html,plain):'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MMH email signature</title></head><body>'+html+'</body></html>';
  const a=document.createElement('a'),objectUrl=URL.createObjectURL(new Blob([text],{type:eml?'message/rfc822':'text/html'}));
  a.download=profile.name.replace(/[^a-z0-9]+/gi,'-')+'-'+(templates[currentDesign()]||'Reply')+'.'+ext;
  a.href=objectUrl;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
  toast(eml?'Open the sample email in Outlook to check the layout.':'Signature exported as HTML.');
}
$('#copy').onclick=copyCurrent;
$$('[data-do]').forEach(b=>b.onclick=()=>{closeMenus();if(b.dataset.do==='copy')copyCurrent();else exportFile(b.dataset.do)});
setupVersions();
readDrafts();
const observer=new ResizeObserver(fit);
observer.observe(stage);observer.observe($('#templates'));
window.addEventListener('resize',fit);document.fonts.ready.then(fit);
