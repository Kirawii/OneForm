import {fields, data, dynamicData, setData, checkData, loadChecks, updateCheckStyles, esc, escAttr} from './profile/fields.js';
import {STORAGE_KEYS,SNAPSHOT_KEY,readStore,isCurrent,writeStore} from './profile/storage.js';
import {parseBackup,validateRecord,rowKey} from './profile/migration.js';
import {initSchools,loadSchools,schools} from './profile/schools.js';
import {initSearch,searchBox,copyModeButton,filterProfile,clearSearch} from './profile/search.js';
import {copyText,copyKey,copyAll,copyTable,copyCore,copySection,copyFilenames,copySanitizedPractice,initTableCopyButtons,decorateCopyButton} from './profile/clipboard.js';
import {initTables,addTableRow,restoreDynamicTables} from './profile/tables.js';
import {toast} from './shared/feedback.js';
import './profile/print.js';

// Explicit bridge for the existing HTML button handlers in both distributions.
Object.assign(window,{save,exportData,openImport,applyImport,resetAll,clearSubmitChecks,
  copyKey,copyCore,copyAll,copySection,copyFilenames,copyTable,copySanitizedPractice,addTableRow});

function profileData(){
  // Keep unrendered legacy fields, but do not resurrect deleted rows.
  const extra=Object.fromEntries(Object.entries(retained.profile||{}).filter(([key])=>key!=='researchTraining'&&!rowKey(key)));
  return {...extra,...data(),dynamicTables:dynamicData(),schoolBook:schools}
}
let original=null, retained={}, sessionSaved=false, dirty=false;
const warning=document.getElementById('saveWarning');
const saveState=document.getElementById('saveState');
const snapshotButton=document.getElementById('restoreSnapshot');
const refreshButton=document.getElementById('refreshProfile');
const conflictNotice='其他页面已修改资料。本页已暂停保存，请先下载当前资料，再重新载入。';
const failureNotice='未能保存。请先下载当前资料，再检查浏览器的存储权限和剩余空间。';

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
function snapshotPrevious(){
  if(!original.some(Boolean))return;
  const [profile,materials,submit]=original.map(value=>JSON.parse(value||'{}'));
  localStorage.setItem(SNAPSHOT_KEY,JSON.stringify({version:3,profile:{nameCn:'',...profile},materials,submit,exportedAt:new Date().toISOString()}));
  snapshotButton.hidden=false
}
function commitProfile(record,replace=false){
  if(!original)return showWarning('原记录尚未读取，已暂停写入。请先下载当前资料。',true);
  if(!isCurrent(original))return showWarning(conflictNotice,true);
  const values=[record.profile,record.materials,record.submit].map(value=>JSON.stringify(value));
  if(values.some((value,i)=>value!==original[i])){
    if(replace||!sessionSaved)snapshotPrevious();
    original=writeStore(values);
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
  loadSchools(record.profile.schoolBook);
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
  try{if(original&&!isCurrent(original))showWarning(conflictNotice,true)}catch{showWarning(failureNotice)}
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
function renderFilenames(){
  const n=document.getElementById('nameCn').value.trim()||'姓名';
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
function exportObject(){return{version:3,exportedAt:new Date().toISOString(),profile:profileData(),materials:{...retained.materials,...checkData('[data-check]')},submit:{...retained.submit,...checkData('[data-submit-check]')}}}
function exportData(){
  const blob=new Blob([JSON.stringify(exportObject(),null,2)],{type:'application/json'});
  const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;
  a.download=`推免报名信息-${data().nameCn||'姓名'}-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url)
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
    if(!isCurrent(original))return showWarning(conflictNotice,true);
    localStorage.removeItem(SNAPSHOT_KEY);
    original=writeStore([null,null,null]);
    dirty=false;
    location.reload()
  })
}
function clearSubmitChecks(){
  document.querySelectorAll('[data-submit-check]').forEach(e=>e.checked=false);save();toast('提交检查已清空')
}
initTables(save);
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
initSearch();
initSchools(save);
load();
filterProfile();
