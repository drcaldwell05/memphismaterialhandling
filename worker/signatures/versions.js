// Private dashboard features. A test snapshot cannot turn into a live release.
function part(tag, className, text) {
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(text!==undefined)element.textContent=text;
  return element;
}
function whenSaved(date) {
  return new Date(date).toLocaleString(undefined,
    {year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}

function employeeTabs() {
  const list=$('#switcher');
  list.hidden=drafts.size<2 && drafts.has(active);
  list.replaceChildren();
  if(list.hidden)return;
  for(const [id,record] of drafts) {
    const button=part('button','person-tab');
    button.type='button';
    const person=record.profile;
    button.title=person.email;
    button.setAttribute('aria-pressed',String(active===id));
    const label=part('span','tab-person');
    label.append(part('b','',person.name),part('small','',person.email));
    button.append(part('span','avatar',initials(person.name)),label);
    button.onclick=()=>{
      if(active!==id)beforeSwitch(()=>loadPerson(id));
    };
    list.append(button);
  }
  const selected=list.querySelector('[aria-pressed="true"]');
  if(selected)list.scrollLeft=Math.max(0,selected.offsetLeft-list.offsetLeft-(list.clientWidth-selected.offsetWidth)/2);
}
function updateDelivery(row,dirty) {
  $('#history').disabled=!!operation||!row;
  $('#history').title=row?'Review and restore saved versions':'Save this employee to start a version history';
  $('#lastPublished').textContent=row?.publishedAt?whenSaved(row.publishedAt):'Never';
  const reopen=$('#reopenTest');
  reopen.hidden=!row?.preparedVersion;
  if(row?.preparedVersion)reopen.textContent='View test · v'+row.preparedVersion;
  $('#offlineDetail').textContent=dirty?'Save your edits before testing. Outlook stays unchanged.':
    row?.preparedVersion?'Tested version '+row.preparedVersion+' · '+whenSaved(row.preparedAt):
    'Testing stays in the dashboard. No mailbox changes.';
}

function restoreVersion(row,version) {
  const body=part('div','version-review');
  body.append(part('p','',changed()?
    'Restoring replaces your unsaved edits in the editor. Your saved draft stays intact until you select Save draft.':
    'Review this version in the editor, then select Save draft to keep it. Your current version will stay in history.'));
  const details=part('dl','version-details');
  const names={name:'Full name',title:'Job title',email:'Email',direct:'Direct phone',office:'Office phone',
    company:'Company',web:'Website',design:'Template',reply:'Replies'};
  for(const [field,label] of Object.entries(names)){
    const value=version.profile[field];
    const display=field==='design'?templates[value]:field==='reply'?(value==='short'?'Condensed':'Same as new email'):value;
    const item=part('dd','',display||'None');
    if(profile[field]!==value)item.classList.add('different');
    details.append(part('dt','',label),item);
  }
  body.append(details);
  dialog('Restore version '+version.version+'?',body,[['Cancel',''],['Restore to editor','primary',()=>{
    if(row!==drafts.get(active)||operation)return;
    loadPerson(row.id,version.profile);
    toast('Version '+version.version+' restored for review. Save draft to keep it.');
  }]]);
}

async function showHistory(){
  const row=drafts.get(active);
  if(!row||operation)return;
  lock('Loading version history…');
  try{
    const data=await request('GET',undefined,'/history?id='+encodeURIComponent(row.id));
    if(data.versions?.[0]?.version!==row.version)throw {code:'conflict'};
    const panel=part('div','version-list');
    panel.append(part('p','history-intro',row.profile.name+' · '+row.profile.email));
    for(const [i,version] of data.versions.entries()){
      const item=part('div','version-row');
      const details=part('div','version-copy');
      details.append(part('strong','', 'Version '+version.version+(i?'':' · Current draft')),
        part('span','',whenSaved(version.updatedAt)),
        part('span','',templates[version.profile.design]+' · '+
          (version.profile.reply==='short'?'Condensed replies':'Full replies')+
          (version.preparedAt?' · Tested':'')));
      item.append(details);
      if(i){
        const restore=part('button','btn','Restore');
        restore.setAttribute('aria-label',i===1?'Restore previous version':'Restore version '+version.version);
        restore.onclick=()=>restoreVersion(row,version);
        item.append(restore);
      }
      panel.append(item);
    }
    panel.append(part('p','history-note',data.versions.length===1?
      'This is the first saved version in history. Save another draft to restore a previous version.':
      'Restoring a saved version opens it for review. Outlook stays unchanged.'));
    issue=null;
    dialog('Version history',panel,[['Done','primary']]);
  }catch(error){showProblem(feedback(error))}
  finally{lock('')}
}

function showTest(snapshot,id){
  const messages={new:'New email',reply:'Reply',replyAll:'Reply all',forward:'Forward'};
  const outputs={};
  for(const type of Object.keys(messages))outputs[type]=outlookPayload(snapshot,id,type);
  const panel=part('div','test-panel');
  const heading=part('div','test-person');
  heading.append(part('strong','',snapshot.profile.name),part('span','',snapshot.profile.email));
  const menu=part('div','test-modes');
  menu.setAttribute('role','group');menu.setAttribute('aria-label','Outlook message type');
  const stage=part('div','review-stage'),sheet=part('div','signature');
  stage.append(sheet);
  const caption=part('p','test-caption');
  const select=type=>{
    const design=type!=='new'&&snapshot.profile.reply==='short'?'short':snapshot.profile.design;
    sheet.dataset.width=widths[design];sheet.innerHTML=outputs[type].html;
    sheet.querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
    for(const button of menu.children)button.setAttribute('aria-pressed',String(button.dataset.type===type));
    caption.textContent='Version '+snapshot.version+' · '+(templates[design]||'Condensed')+' · Dashboard simulation only';
    fit();
  };
  for(const [type,label] of Object.entries(messages)){
    const button=part('button','',label);
    button.dataset.type=type;button.onclick=()=>select(type);menu.append(button);
  }
  panel.append(heading,menu,stage,caption);
  dialog('Outlook test preview',panel,[['Done','primary']]);
  select('new');
}

async function testVersion(reopen=false){
  const row=drafts.get(active);
  if(operation||!row||(!reopen&&changed()))return;
  const version=reopen?row.preparedVersion:row.version;
  if(!version)return;
  lock('Loading Outlook test preview…');
  try{
    const id=row.id;
    if(!reopen){
      const result=await request('POST',{id,version},'/prepare');
      if(result.preparedVersion!==version||!result.preparedAt||result.publishedAt!==null)throw Error('Unexpected test result');
      row.preparedVersion=version;row.preparedAt=result.preparedAt;
    }
    const snapshot=await request('GET',undefined,'/preview?id='+encodeURIComponent(id)+'&version='+version);
    if(snapshot.id!==id||snapshot.version!==version||active!==id)throw Error('Unexpected version');
    showTest(snapshot,id);
    if(!reopen)issue=null;
  }catch(error){showProblem(feedback(error))}
  finally{lock('')}
}
function reviewOutlook(locked){
  if(operation)return;
  const dirty=changed();
  if(!locked&&!dirty)return testVersion();
  if(!locked&&!ready())return;
  const panel=part('div','review-delivery');
  panel.append(part('p','',locked?
    'Outlook isn’t connected. Publishing is locked for everyone. Testing a version won’t send email, change a mailbox or schedule a future update.':
    'Save your edits to the dashboard and test the new version? The preview runs here without contacting Outlook.'));
  const who=part('div','review-who');
  who.append(part('strong','',profile.name||'New employee'),part('span','',profile.email||'No email address yet'));
  panel.append(who);
  if(locked)panel.append(part('p','', 'Once the add-in is connected, publishing will require a separate confirmation for the selected employee.'));
  dialog(locked?'Publish to Outlook':'Save before testing?',panel,[
    ['Cancel',''],[dirty?'Save & test':'Test preview','primary',async()=>{
      if(!dirty||await save())await testVersion();
    }]
  ]);
}
function setupVersions(){
  $('#history').onclick=showHistory;
  $('#publish').onclick=()=>reviewOutlook(true);
  $('#testOutlook').onclick=()=>reviewOutlook(false);
  $('#reopenTest').onclick=()=>testVersion(true);
}
