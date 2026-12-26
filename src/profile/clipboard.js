import {data} from './fields.js';
import {toast} from '../shared/feedback.js';

export async function copyText(text){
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
export function copyKey(key){copyText(data()[key]||'')}
export function labelFor(e){
  const cell=e.closest('td');
  if(cell){
    const column=[...cell.parentElement.children].indexOf(cell);
    return cell.closest('table')?.querySelectorAll('thead th')[column]?.innerText.trim()||e.dataset.key
  }
  return e.closest('.field')?.querySelector('label')?.innerText||e.dataset.key
}
export function copySection(id){
  const s=document.getElementById(id);
  const lines=[...s.querySelectorAll('[data-key]')].filter(e=>!e.closest('.hidden')&&e.value.trim()).map(e=>`${labelFor(e)}：${e.value.trim()}`);
  copyText(lines.join('\n\n'))
}
export function copyTable(id,title){
  const table=document.getElementById(id),headers=[...table.querySelectorAll('thead th:not(.action-column)')].map(x=>x.innerText.trim());
  const rows=tableRows(id,true).map(vals=>{
    if(!vals.some(Boolean))return '';
    return headers.map((h,i)=>`${h}：${vals[i]||''}`).join('；')
  }).filter(Boolean);
  if(!rows.length)return toast('该表还没有内容');
  copyText(`【${title}】\n${rows.join('\n')}`)
}
export function copyFilenames(){
  copyText([...document.querySelectorAll('#filenameList .filename:not(.hidden) span')].map(x=>x.innerText).join('\n'))
}
export function copyCore(){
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
export function copyAll(){
  const chunks=[...document.querySelectorAll('main section')].map(s=>{
    const lines=[...s.querySelectorAll('[data-key]')].filter(e=>e.value.trim()).map(e=>`${labelFor(e)}：${e.value.trim()}`);
    return lines.length?`【${s.querySelector('h3')?.innerText||s.id}】\n${lines.join('\n')}`:''
  }).filter(Boolean);copyText(chunks.join('\n\n'))
}
export function sanitize(s){return s.replace(/[,，、#]/g,m=>m==='，'?';':'').replace(/\s*;\s*/g,'；').replace(/；+/g,'；')}
export function tableRows(id,visibleOnly=false){
  return [...document.querySelectorAll(`#${id} tbody tr`)].filter(row=>!visibleOnly||!row.classList.contains("hidden")).map(row=>
    [...row.querySelectorAll('input,textarea,select')].map(input=>input.value.trim())
  )
}
export function copySanitizedPractice(){
  const d=data(),research=tableRows('researchTable').filter(row=>row.some(Boolean)).map(row=>sanitize(row.join('；'))).join('\n');
  copyText([
    `科研训练：${research}`,
    `实习实践：${sanitize(d.internshipExperience||'')}`,
    `社会工作：${sanitize(d.socialExperience||'')}`
  ].join('\n\n'))
}
export function initTableCopyButtons(root=document){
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

export function decorateCopyButton(button){
  button.classList.add('copy-icon');
  button.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="9" height="10" rx="2"/><path d="M12 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h2"/></svg>'
}
