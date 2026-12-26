const PROFILE_KEY='tuimian-real-form-profile-v2';
const CHECK_KEY='tuimian-real-form-check-v2';
const SUBMIT_KEY='tuimian-real-form-submit-v2';
const fields=()=>[...document.querySelectorAll('[data-key]')];
const dynamicTableConfigs={
  languageTable:{storageKey:'language',prefix:'lang',fields:[
    {suffix:'Type',placeholder:'CET-4 / CET-6 / IELTS / TOEFL'},
    {suffix:'Score',placeholder:'成绩'},
    {suffix:'Date',placeholder:'YYYY-MM'},
    {suffix:'Note',placeholder:'可选'}
  ]},
  researchTable:{storageKey:'research',prefix:'research',legacyTextKey:'researchTraining',fields:[
    {suffix:'Period',placeholder:'YYYY-MM 至 YYYY-MM'},
    {suffix:'Project',placeholder:'项目名称'},
    {suffix:'Level',placeholder:'国家级 / 省级 / 校级'},
    {suffix:'Role',placeholder:'排名或主要职责'},
    {suffix:'Detail',placeholder:'主要工作内容',multiline:true}
  ]},
  competitionTable:{storageKey:'competitions',prefix:'comp',fields:[
    {suffix:'Person',placeholder:'姓名及排名'},
    {suffix:'Project',placeholder:'获奖项目名称'},
    {suffix:'Name',placeholder:'竞赛名称'},
    {suffix:'Level',placeholder:'获奖等级'},
    {suffix:'Date',placeholder:'YYYY-MM'}
  ]},
  awardTable:{storageKey:'awards',prefix:'award',fields:[
    {suffix:'Name',placeholder:'按证书填写'},
    {suffix:'Level',placeholder:'校级 / 省级 / 国家级'},
    {suffix:'Date',placeholder:'YYYY-MM'},
    {suffix:'Note',placeholder:'可选'}
  ]},
  customTable:{storageKey:'customFields',prefix:'custom',fields:[
    {suffix:'Label',placeholder:'例如：本科专业方向'},
    {suffix:'Value',placeholder:'填写内容',multiline:true},
    {suffix:'Note',placeholder:'可选'}
  ]}
};

function data(){return Object.fromEntries(fields().map(e=>[e.dataset.key,e.value.trim()]))}
function dynamicData(){
  return Object.fromEntries(Object.entries(dynamicTableConfigs).map(([id,config])=>[
    config.storageKey,
    [...document.querySelectorAll(`#${id} tbody tr`)].map(row=>Object.fromEntries(
      [...row.querySelectorAll('[data-row-field]')].map(input=>[input.dataset.rowField,input.value.trim()])
    ))
  ]))
}
function profileData(){
  // Keep unrendered legacy fields, but do not resurrect deleted rows.
  const extra=Object.fromEntries(Object.entries(retained.profile||{}).filter(([key])=>key!=='researchTraining'&&!rowKey(key)));
  return {...extra,...data(),dynamicTables:dynamicData(),schoolBook:schools}
}
function setData(obj){
  fields().forEach(e=>{if(!e.dataset.rowField)e.value=obj[e.dataset.key]??''})
}
// The active school lives in the original form keys. Only inactive records need copies.
const schoolSelect=document.getElementById('schoolSelect');
let schools={active:'默认档案',others:[]};
function validSchoolBook(book){
  const allowed=new Set([...document.querySelectorAll('#application [data-key]')].map(e=>e.dataset.key));
  const nameOK=name=>typeof name==='string'&&name.trim().length&&name.length<=80;
  const checks=obj=>isObject(obj)&&Object.values(obj).every(x=>typeof x==='boolean');
  if(!isObject(book)||!nameOK(book.active)||!Array.isArray(book.others))return false;
  const names=new Set([book.active]);
  for(const item of book.others){
    if(!isObject(item)||!nameOK(item.name)||names.has(item.name)||!checks(item.materials)||!checks(item.submit)
       ||!isObject(item.values)||Object.entries(item.values).some(([key,x])=>!allowed.has(key)||typeof x!=='string'))return false;
    names.add(item.name)
  }
  return true
}
function renderSchools(){
  const names=[schools.active,...schools.others.map(item=>item.name)];
  schoolSelect.replaceChildren(...names.map(name=>new Option(name,name)));
  document.getElementById('removeSchool').disabled=!schools.others.length;
}
function activateSchool(next,discard=false){
  const inputs=[...document.querySelectorAll('#application [data-key]')];
  const current={
    name:schools.active,
    values:Object.fromEntries(inputs.map(el=>[el.dataset.key,el.value])),
    materials:checkData('[data-check]'),submit:checkData('[data-submit-check]')
  };
  schools.others=schools.others.filter(item=>item.name!==next.name);
  if(!discard)schools.others.push(current);
  schools.active=next.name;
  for(const el of inputs)el.value=next.values[el.dataset.key]??'';
  loadChecks('[data-check]',next.materials);
  loadChecks('[data-submit-check]',next.submit);
  renderSchools();
  save();
  filterProfile()
}
function editSchool(create){
  const name=prompt('院校档案名称（最多 80 字）',create?'':schools.active)?.trim();
  if(!name||(!create&&name===schools.active))return;
  if(name.length>80||name===schools.active||schools.others.some(x=>x.name===name))return toast('名称过长或已存在');
  if(create)activateSchool({name,values:{},materials:{},submit:{}});
  else{schools.active=name;renderSchools();save();filterProfile()}
}
function initSchools(){
  schoolSelect.onchange=()=>{
    const next=schools.others.find(item=>item.name===schoolSelect.value);
    if(next)activateSchool(next)
  };
  document.getElementById('newSchool').onclick=()=>editSchool(true);
  document.getElementById('renameSchool').onclick=()=>editSchool(false);
  document.getElementById('removeSchool').onclick=()=>{
    if(schools.others.length&&confirm('删除“'+schools.active+'”及该档案的申请信息和勾选？'))activateSchool(schools.others[0],true)
  }
}

const SNAPSHOT_KEY='oneform-previous-v1';
const STORAGE_KEYS=[PROFILE_KEY,CHECK_KEY,SUBMIT_KEY];
let original=null, retained={}, sessionSaved=false, dirty=false;
const warning=document.getElementById('saveWarning');
const saveState=document.getElementById('saveState');
const snapshotButton=document.getElementById('restoreSnapshot');
const refreshButton=document.getElementById('refreshProfile');
const conflictNotice='其他页面已修改资料。本页已暂停保存，请先下载当前资料，再重新载入。';
const failureNotice='未能保存。请先下载当前资料，再检查浏览器的存储权限和剩余空间。';

function readStore(){return STORAGE_KEYS.map(key=>localStorage.getItem(key))}
function isCurrent(){return original && readStore().every((value,i)=>value===original[i])}
function showWarning(message,canReload=false){
  saveState.textContent='未保存';
  warning.querySelector('span').textContent=message;
  refreshButton.hidden=!canReload;
  warning.hidden=false;
  return false
}
// Coordinate simultaneous writers where supported; compare all three legacy keys even offline.
function withWriteLock(work){
  try{
    if(navigator.locks?.request)return navigator.locks.request('oneform-profile',work).catch(()=>showWarning(failureNotice));
    return work()
  }catch{return showWarning(failureNotice)}
}
function writeStore(values){
  const before=readStore();
  const written=[];
  try{
    values.forEach((value,i)=>{
      if(value===before[i])return;
      if(value===null)localStorage.removeItem(STORAGE_KEYS[i]);
      else localStorage.setItem(STORAGE_KEYS[i],value);
      written.push(i)
    });
    original=values;
  }catch(error){
    for(const i of written.reverse()){
      if(before[i]===null)localStorage.removeItem(STORAGE_KEYS[i]);
      else localStorage.setItem(STORAGE_KEYS[i],before[i])
    }
    throw error
  }
}
function snapshotPrevious(){
  if(!original.some(Boolean))return;
  const [profile,materials,submit]=original.map(value=>JSON.parse(value||'{}'));
  localStorage.setItem(SNAPSHOT_KEY,JSON.stringify({version:3,profile:{nameCn:'',...profile},materials,submit,exportedAt:new Date().toISOString()}));
  snapshotButton.hidden=false
}
function commitProfile(record,replace=false){
  if(!original)return showWarning('原记录尚未读取，已暂停写入。请先下载当前资料。',true);
  if(!isCurrent())return showWarning(conflictNotice,true);
  const values=[record.profile,record.materials,record.submit].map(value=>JSON.stringify(value));
  if(values.some((value,i)=>value!==original[i])){
    if(replace||!sessionSaved)snapshotPrevious();
    writeStore(values);
    sessionSaved=true
  }
  dirty=false;
  warning.hidden=true;
  saveState.textContent='已保存 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
  return true
}
function save(show=false){
  dirty=true;
  render();
  if(!original)return false;
  saveState.textContent='正在保存';
  return withWriteLock(()=>{
    if(commitProfile(exportObject())&&show)toast('已保存在当前浏览器')
  })
}
function displayProfile(record){
  retained=record;
  schools=record.profile.schoolBook??{active:'默认档案',others:[]};
  renderSchools();
  restoreDynamicTables(record.profile);
  setData(record.profile);
  loadChecks('[data-check]',record.materials);
  loadChecks('[data-submit-check]',record.submit);
  render()
}
function load(){
  try{
    const values=readStore();
    const [profile,materials,submit]=values.map(value=>JSON.parse(value??'{}'));
    validateRecord({profile,materials,submit},false);
    displayProfile({profile,materials,submit});
    snapshotButton.hidden=!localStorage.getItem(SNAPSHOT_KEY);
    original=values;
    saveState.textContent=values.some(Boolean)?'已载入本机资料':'自动保存到本机'
  }catch{
    showWarning('本机资料无法读取。为保护原记录，已暂停写入。请勿清除浏览器数据。',true);
    render()
  }
}
function checkChanges(){
  try{if(original&&!isCurrent())showWarning(conflictNotice,true)}catch{showWarning(failureNotice)}
}
window.addEventListener('storage',e=>{
  if(!e.key||STORAGE_KEYS.includes(e.key))checkChanges()
});
window.addEventListener('pageshow',checkChanges);
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
refreshButton.onclick=()=>{
  if(dirty&&!confirm('重新载入将放弃本页未保存的更改。已下载备份？'))return;
  dirty=false;
  location.reload()
};
function checkData(sel){
  return Object.fromEntries([...document.querySelectorAll(sel)].map(e=>[e.dataset.check||e.dataset.submitCheck,e.checked]))
}
function loadChecks(sel,obj){
  document.querySelectorAll(sel).forEach(e=>e.checked=!!obj[e.dataset.check||e.dataset.submitCheck]);updateCheckStyles()
}
function updateCheckStyles(){
  document.querySelectorAll('.check').forEach(x=>x.classList.toggle('done',x.querySelector('input')?.checked))
}
async function copyText(text){
  if(!text){toast('该项还没有内容');return}
  try{await navigator.clipboard.writeText(text)}
  catch{
    const ta=document.createElement('textarea');
    ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);
    let copied=false;
    try{ta.select();copied=document.execCommand('copy')}catch{}finally{ta.remove()}
    if(!copied){
      const dialog=document.getElementById('manualCopy');
      const input=dialog.querySelector('textarea');
      input.value=text;
      dialog.showModal();
      input.select();
      return
    }
  }
  toast('已复制')
}
function copyKey(key){copyText(data()[key]||'')}
function labelFor(e){
  const cell=e.closest('td');
  if(cell){
    const column=[...cell.parentElement.children].indexOf(cell);
    return cell.closest('table')?.querySelectorAll('thead th')[column]?.innerText.trim()||e.dataset.key
  }
  return e.closest('.field')?.querySelector('label')?.innerText||e.dataset.key
}
function copySection(id){
  const s=document.getElementById(id);
  const lines=[...s.querySelectorAll('[data-key]')].filter(e=>!e.closest('.hidden')&&e.value.trim()).map(e=>`${labelFor(e)}：${e.value.trim()}`);
  copyText(lines.join('\n\n'))
}
function copyTable(id,title){
  const table=document.getElementById(id),headers=[...table.querySelectorAll('thead th:not(.action-column)')].map(x=>x.innerText.trim());
  const rows=tableRows(id,true).map(vals=>{
    if(!vals.some(Boolean))return '';
    return headers.map((h,i)=>`${h}：${vals[i]||''}`).join('；')
  }).filter(Boolean);
  if(!rows.length)return toast('该表还没有内容');
  copyText(`【${title}】\n${rows.join('\n')}`)
}
function renderFilenames(){
  const n=data().nameCn||'姓名';
  const box=document.getElementById('filenameList');
  if(box.dataset.name===n)return;
  box.dataset.name=n;
  const files=[
    `${n}_推免申请表.pdf`,`${n}_身份证.pdf`,`${n}_学籍在线验证报告.pdf`,
    `${n}_本科成绩单.pdf`,`${n}_成绩排名证明.pdf`,`${n}_外语成绩证明.pdf`,
    `${n}_学术成果及竞赛证明.pdf`,`${n}_荣誉奖励证明.pdf`,
    `${n}_实践经历证明.pdf`,`${n}_个人简历.pdf`
  ];
  box.innerHTML=files.map(f=>`<div class="filename"><span>${esc(f)}</span><button class="btn small" data-file="${escAttr(f)}">复制</button></div>`).join('');
  box.querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>copyText(b.dataset.file))
}
function copyFilenames(){
  copyText([...document.querySelectorAll('#filenameList .filename:not(.hidden) span')].map(x=>x.innerText).join('\n'))
}
function updateProgress(){
  const important=new Set(['nameCn','namePinyin','idNumber','ethnicity','gender','politicalStatus',
  'birthplace','nativePlace','mailingAddress','postalCode','phone','email','universityCodeName','college','majorCodeName',
  'enrollmentMonth','graduationMonth','studentId','averageScore','rankNumber','rankTotal']);
  let total=0,filled=0;
  fields().forEach(e=>{
    if(e.dataset.rowField&&![...e.closest('tr').querySelectorAll('[data-row-field]')].some(input=>input.value.trim()))return;
    const w=important.has(e.dataset.key)?2:1;total+=w;if(e.value.trim())filled+=w
  });
  const pct=Math.round(filled/total*100);document.getElementById('progressBar').style.width=pct+'%';
  document.getElementById('progressText').innerText=pct+'%'
}
function render(){
  renderFilenames();updateProgress();updateCheckStyles();
  if(searchBox.value)filterProfile()
}
function copyCore(){
  const d=data();
  copyText([
    `姓名：${d.nameCn||''}`,`姓名拼音：${d.namePinyin||''}`,`民族：${d.ethnicity||''}`,`性别：${d.gender||''}`,
    `政治面貌：${d.politicalStatus||''}`,`本科学校：${d.universityCodeName||''}`,
    `本科院系：${d.college||''}`,`本科专业：${d.majorCodeName||''}`,
    `入学年月：${d.enrollmentMonth||''}`,`预计毕业年月：${d.graduationMonth||''}`,
    `平均成绩：${d.averageScore||''}`,`排名：${d.rankNumber||''}/${d.rankTotal||''}`,
    d.phone?`移动电话：${d.phone}`:'',d.email?`电子邮箱：${d.email}`:''
  ].filter(Boolean).join('\n'))
}
function copyAll(){
  const chunks=[...document.querySelectorAll('main section')].map(s=>{
    const lines=[...s.querySelectorAll('[data-key]')].filter(e=>e.value.trim()).map(e=>`${labelFor(e)}：${e.value.trim()}`);
    return lines.length?`【${s.querySelector('h3')?.innerText||s.id}】\n${lines.join('\n')}`:''
  }).filter(Boolean);copyText(chunks.join('\n\n'))
}
function sanitize(s){return s.replace(/[,，、#]/g,m=>m==='，'?';':'').replace(/\s*;\s*/g,'；').replace(/；+/g,'；')}
function tableRows(id,visibleOnly=false){
  return [...document.querySelectorAll(`#${id} tbody tr`)].filter(row=>!visibleOnly||!row.classList.contains("hidden")).map(row=>
    [...row.querySelectorAll('input,textarea,select')].map(input=>input.value.trim())
  )
}
function copySanitizedPractice(){
  const d=data(),research=tableRows('researchTable').filter(row=>row.some(Boolean)).map(row=>sanitize(row.join('；'))).join('\n');
  copyText([
    `科研训练：${research}`,
    `实习实践：${sanitize(d.internshipExperience||'')}`,
    `社会工作：${sanitize(d.socialExperience||'')}`
  ].join('\n\n'))
}
function exportObject(){return{version:3,exportedAt:new Date().toISOString(),profile:profileData(),materials:{...retained.materials,...checkData('[data-check]')},submit:{...retained.submit,...checkData('[data-submit-check]')}}}
function exportData(){
  const blob=new Blob([JSON.stringify(exportObject(),null,2)],{type:'application/json'});
  const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;
  a.download=`推免报名信息-${data().nameCn||'姓名'}-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url)
}
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const isFieldValue=value=>value==null||['string','number','boolean'].includes(typeof value);
function rowKey(key){
  return Object.values(dynamicTableConfigs).some(c=>new RegExp('^'+c.prefix+'([1-9][0-9]*)('+c.fields.map(f=>f.suffix).join('|')+')$').test(key))
}
function validateRecord({profile,materials,submit},importing=true){
  if(!isObject(profile)||![materials,submit].every(map=>isObject(map)&&Object.values(map).every(x=>typeof x==='boolean')))throw Error('备份结构不正确');
  const keys=new Set(fields().map(e=>e.dataset.key));
  let known=false;
  for(const [key,value] of Object.entries(profile)){
    if(key==='schoolBook'){
      if(!validSchoolBook(value))throw Error('院校档案格式错误');
      continue
    }
    if(key==='dynamicTables')continue;
    if(!isFieldValue(value))throw Error('字段内容不正确');
    if(rowKey(key)&&Number(key.match(/[0-9]+/)[0])>10000)throw Error('表格行号异常');
    if(keys.has(key)||rowKey(key)||key==='researchTraining')known=true
  }
  if(Object.hasOwn(profile,'dynamicTables')){
    if(!isObject(profile.dynamicTables))throw Error('表格结构不正确');
    for(const [name,rows] of Object.entries(profile.dynamicTables)){
      const config=Object.values(dynamicTableConfigs).find(c=>c.storageKey===name);
      if(!config||!Array.isArray(rows)||rows.length>10000)throw Error('无法识别的表格');
      for(const row of rows){
        if(!isObject(row)||Object.entries(row).some(([key,x])=>!config.fields.some(f=>f.suffix===key)||!isFieldValue(x)))throw Error('表格内容不正确');
        if(Object.keys(row).length)known=true
      }
    }
  }
  if(importing&&!known)throw Error('未找到 OneForm 资料')
}
function parseBackup(text){
  const obj=JSON.parse(text);
  if(!isObject(obj)||('version' in obj&&![2,3].includes(obj.version)))throw Error('不支持此备份');
  if('version' in obj&&!isObject(obj.profile))throw Error('缺少资料');
  const record='profile' in obj?{profile:obj.profile,materials:'materials' in obj?obj.materials:{},submit:'submit' in obj?obj.submit:{}}:{profile:obj,materials:{},submit:{}};
  validateRecord(record);
  return record
}
function openImport(){
  document.getElementById('jsonArea').value='';
  document.getElementById('importError').textContent='';
  document.getElementById('dialogHint').innerHTML='<button class="btn small" onclick="fileInput.click()">选择备份文件</button> 选择文件或粘贴备份内容，确认后再导入。';
  jsonDialog.showModal()
}
function applyImport(){
  let record;
  const error=document.getElementById('importError');
  try{record=parseBackup(document.getElementById('jsonArea').value)}
  catch{error.textContent='不是有效的 OneForm 备份，或版本不受支持。原资料未改动。';return}
  if(!confirm('用备份替换当前资料和勾选？现有记录会保留为上次快照。'))return;
  jsonDialog.close();
  withWriteLock(()=>{
    if(dirty)return showWarning('请先保存当前更改，再导入备份。',true);
    if(!commitProfile(record,true))return;
    displayProfile(record);
    if(document.body.classList.contains('compact'))copyModeButton.click();
    clearSearch();
    toast('备份已导入')
  })
}
snapshotButton.onclick=()=>{
  try{
    const previous=localStorage.getItem(SNAPSHOT_KEY);
    if(!previous)return toast('没有可恢复的快照');
    openImport();
    document.getElementById('jsonArea').value=previous;
    document.getElementById('dialogHint').textContent='这是本机上一次快照。请核对内容，再点“应用导入”。'
  }catch{toast('无法读取快照')}
};
function resetAll(){
  if(!confirm('清空所有资料、勾选记录和本机快照？如需保留，请先下载备份。'))return;
  withWriteLock(()=>{
    if(!isCurrent())return showWarning(conflictNotice,true);
    localStorage.removeItem(SNAPSHOT_KEY);
    writeStore([null,null,null]);
    dirty=false;
    location.reload()
  })
}
function clearSubmitChecks(){
  document.querySelectorAll('[data-submit-check]').forEach(e=>e.checked=false);save();toast('提交检查已清空')
}
function toast(msg){
  const t=document.getElementById('toast');t.innerText=msg;t.classList.add('show');
  clearTimeout(window.__tt);window.__tt=setTimeout(()=>t.classList.remove('show'),1500)
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function escAttr(s){return esc(s).replace(/\n/g,'&#10;')}

function initTableCopyButtons(root=document){
  root.querySelectorAll('.tablewrap td > [data-key], td > [data-key]').forEach(input=>{
    if(input.parentElement.classList.contains('table-input-wrap'))return;
    const cell=input.closest('td'),row=cell.closest('tr'),table=cell.closest('table');
    const column=[...row.children].indexOf(cell);
    const heading=table.querySelectorAll('thead th')[column]?.innerText.trim()||'该字段';
    input.setAttribute('aria-label',heading);
    cell.dataset.label=heading;
    const wrap=document.createElement('div'),button=document.createElement('button');
    wrap.className='table-input-wrap';
    button.type='button';
    button.className='icon table-copy';
    decorateCopyButton(button);
    button.title=`复制${heading}`;
    button.setAttribute('aria-label',`复制${heading}`);
    button.addEventListener('click',()=>copyKey(input.dataset.key));
    input.before(wrap);wrap.append(input,button)
  })
}

function decorateCopyButton(button){
  button.classList.add('copy-icon');
  button.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="9" height="10" rx="2"/><path d="M12 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h2"/></svg>'
}

function rowsFromLegacy(profile,config){
  const indexed=new Map();
  Object.entries(profile||{}).forEach(([key,value])=>{
    const match=key.match(new RegExp(`^${config.prefix}(\\d+)(${config.fields.map(field=>field.suffix).join('|')})$`));
    if(!match)return;
    const index=Number(match[1])-1;
    if(!indexed.has(index))indexed.set(index,{});
    indexed.get(index)[match[2]]=String(value??'')
  });
  const lastFilled=Math.max(-1,...[...indexed].filter(([,row])=>Object.values(row).some(Boolean)).map(([index])=>index));
  if(lastFilled>=0)return Array.from({length:lastFilled+1},(_,index)=>indexed.get(index)||{});
  if(config.legacyTextKey&&profile?.[config.legacyTextKey])return[{Detail:String(profile[config.legacyTextKey])}];
  return[{}]
}
function renderDynamicTable(id,rows){
  const config=dynamicTableConfigs[id],table=document.getElementById(id);
  if(!config||!table)return;
  const safeRows=rows?.length?rows:[{}];
  table.querySelector('tbody').innerHTML=safeRows.map((row,index)=>`<tr>${config.fields.map(field=>
    `<td>${field.multiline
      ? `<textarea rows="3" data-key="${config.prefix}${index+1}${field.suffix}" data-row-field="${field.suffix}" placeholder="${escAttr(field.placeholder||'')}">${esc(row[field.suffix]??'')}</textarea>`
      : `<input data-key="${config.prefix}${index+1}${field.suffix}" data-row-field="${field.suffix}" value="${escAttr(row[field.suffix]??'')}" placeholder="${escAttr(field.placeholder||'')}">`}</td>`
  ).join('')}<td class="row-action"><button type="button" class="icon row-remove" data-remove-row="${index}" title="删除这一项" aria-label="删除这一项">−</button></td></tr>`).join('');
  initTableCopyButtons(table)
}
function restoreDynamicTables(profile={}){
  Object.entries(dynamicTableConfigs).forEach(([id,config])=>{
    const stored=profile.dynamicTables?.[config.storageKey];
    renderDynamicTable(id,Array.isArray(stored)?stored:rowsFromLegacy(profile,config))
  })
}
function addTableRow(id){
  const config=dynamicTableConfigs[id];if(!config)return;
  clearSearch();
  const rows=dynamicData()[config.storageKey]||[];rows.push({});renderDynamicTable(id,rows);save(false);
  document.querySelector(`#${id} tbody tr:last-child input`)?.focus()
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-remove-row]');if(!button)return;
  const table=button.closest('table'),config=dynamicTableConfigs[table.id],rows=dynamicData()[config.storageKey]||[];
  const index=Number(button.dataset.removeRow),hasContent=Object.values(rows[index]||{}).some(Boolean);
  if(hasContent&&!confirm('确定删除这一项吗？'))return;
  rows.splice(index,1);renderDynamicTable(table.id,rows);save(false);filterProfile()
});
restoreDynamicTables();
initTableCopyButtons();
document.querySelectorAll('.field').forEach(field=>{
  const input=field.querySelector('[data-key]'),label=field.querySelector('label'),button=field.querySelector('.fieldtools button');
  if(input&&label){input.id=input.id||input.dataset.key;label.htmlFor=input.id}
  if(button){decorateCopyButton(button);button.type='button';button.title=button.ariaLabel=`复制${label?.textContent||'内容'}`}
});
const toolsMenu=document.querySelector('.tools-menu');
document.addEventListener('click',event=>{
  if(toolsMenu&&(!toolsMenu.contains(event.target)||event.target.closest('.tools-popover button')))toolsMenu.open=false
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toolsMenu?.open){toolsMenu.open=false;toolsMenu.querySelector('summary').focus()}});
document.addEventListener('input',event=>{if(event.target.matches('[data-key]'))save(false)});
document.querySelectorAll('[data-check],[data-submit-check]').forEach(e=>e.addEventListener('change',()=>save(false)));
document.getElementById('fileInput').addEventListener('change',async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const content=await f.text();
    if(!jsonDialog.open)return;
    document.getElementById('jsonArea').value=content;
    document.getElementById('importError').textContent=''
  }catch{document.getElementById('importError').textContent='无法读取该文件'}
  e.target.value=''
});
const searchBox=document.getElementById('search');
const copyModeButton=document.getElementById('copyMode');
const searchStatus=document.getElementById('searchStatus');
const aliases={
  phone:'手机 手机号 手机号码',email:'邮箱 邮件 email',idNumber:'身份证 身份证号',
  namePinyin:'拼音 pinyin',rankNumber:'名次 专业排名',averageScore:'均分 加权平均分',gpa:'绩点',
  universityCodeName:'学校 大学 院校',college:'学院',targetSupervisor:'导师 导师姓名',
  personalStatement:'自述 自我介绍',postalCode:'邮编',studentId:'学号',
  languageTable:'外语 英语 英语水平 四级 六级 雅思 托福',competitionTable:'学科竞赛 比赛',
  researchTable:'科研 科研训练 项目经历',awardTable:'奖励 荣誉 获奖 奖学金'
};
function matchesItem(item,q){
  const section=item.closest('section');
  const table=item.closest('table');
  const key=item.querySelector('[data-key]')?.dataset.key;
  return [
    section.querySelector('h3').textContent,table?.querySelector('thead').textContent,
    aliases[table?.id],aliases[key],item.dataset.search,item.textContent,
    ...[...item.querySelectorAll('[data-key]')].map(el=>el.value)
  ].join(' ').toLowerCase().includes(q)
}
function filterProfile(){
  const q=searchBox.value.trim().toLowerCase();
  const compact=copyModeButton.getAttribute('aria-pressed')==='true';
  let count=0;
  for(const section of document.querySelectorAll('main section')){
    let hits=0;
    for(const item of section.querySelectorAll('.field,tbody tr,.check,.filename')){
      const values=[...item.querySelectorAll('[data-key]')];
      for(const el of values)el.closest('.field,td').classList.toggle('blank-cell',compact&&!el.value.trim());
      const editing=item.contains(document.activeElement);
      const visible=(!compact||values.some(e=>e.value.trim()))&&(!q||editing||matchesItem(item,q));
      item.classList.toggle('hidden',!visible);
      if(visible)hits++;
    }
    for(const wrap of section.querySelectorAll('.tablewrap')){
      const hidden=!wrap.querySelector('tbody tr:not(.hidden)');
      wrap.hidden=hidden;
      const heading=wrap.previousElementSibling;
      if(heading?.classList.contains('subhead')||wrap.querySelector('#competitionTable'))heading.hidden=hidden
    }
    for(const button of section.querySelectorAll('.actions button')){
      const originalLabel=button.dataset.label||button.textContent;
      button.dataset.label=originalLabel;
      if(['复制本节','复制表格','复制文件名清单'].includes(originalLabel))button.textContent=q?'复制显示项':originalLabel;
      if(originalLabel==='复制去标点版')button.hidden=Boolean(q);
    }
    count+=hits;
    section.hidden=!hits;
    const link=document.querySelector('#nav a[href="#'+section.id+'"]');
    link.hidden=compact&&!hits&&!q;
  }
  searchStatus.hidden=!q&&count>0;
  searchStatus.textContent=count?'找到 '+count+' 项':q?'没有找到匹配项，请换个关键词或清空搜索。':'暂无已填资料，点击“返回编辑”开始填写。'
}
function clearSearch(){
  searchBox.value='';
  filterProfile()
}
searchBox.addEventListener('input',filterProfile);
document.addEventListener('focusout',event=>{
  if(searchBox.value&&event.target.matches('[data-key]'))requestAnimationFrame(filterProfile)
});
searchBox.addEventListener('keydown',e=>{if(e.key==='Escape')clearSearch()});
copyModeButton.addEventListener('click',()=>{
  const enabled=copyModeButton.getAttribute('aria-pressed')!=='true';
  copyModeButton.setAttribute('aria-pressed',String(enabled));
  copyModeButton.textContent=enabled?'返回编辑':'分屏复制';
  document.body.classList.toggle('compact',enabled);
  for(const el of fields())el.readOnly=enabled;
  filterProfile()
});
document.getElementById('nav').addEventListener('click',e=>{
  const link=e.target.closest('a');
  if(!link)return;
  if(searchBox.value)clearSearch();
  if(document.getElementById(link.hash.slice(1)).hidden)copyModeButton.click()
});
const obs=new IntersectionObserver(es=>es.forEach(e=>{
  if(e.isIntersecting)document.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+e.target.id))
}),{rootMargin:'-20% 0px -70% 0px'});
document.querySelectorAll('main section').forEach(s=>obs.observe(s));
// Print full values, independent of current textarea scroll positions and filters.
function preparePrint(){
  document.getElementById('printProfile')?.remove();
  const output=document.createElement('article');
  output.id='printProfile';
  const add=(tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    output.append(el);
    return el
  };
  for(const section of document.querySelectorAll('main section')){
    const title=add('h2',section.querySelector('h3').textContent);
    for(const item of section.querySelectorAll('.field,tbody tr,.check')){
      if(item.classList.contains('check')){
        add('p',(item.querySelector('input').checked?'[✓] ':'[ ] ')+item.innerText.trim());
        continue
      }
      const values=[...item.querySelectorAll('[data-key]')].filter(e=>e.value.trim());
      if(!values.length)continue;
      if(item.matches('tr'))add('h3',item.closest('table').querySelector('thead th').textContent+' · 第 '+item.rowIndex+' 项');
      for(const e of values){
        add('strong',labelFor(e));
        add('p',e.value)
      }
    }
    if(output.lastChild===title)title.remove()
  }
  document.body.append(output)
}
window.addEventListener('beforeprint',preparePrint);
window.addEventListener('afterprint',()=>document.getElementById('printProfile')?.remove());
initSchools();
load();
filterProfile();
