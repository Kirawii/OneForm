import {checkData,loadChecks} from './fields.js';
import {filterProfile} from './search.js';
import {toast} from '../shared/feedback.js';

// The active school lives in the original form keys. Only inactive records need copies.
const schoolSelect=document.getElementById('schoolSelect');
let save;
export function loadSchools(book){
  schools=book??{active:'默认档案',others:[]};
  renderSchools()
}
export let schools={active:'默认档案',others:[]};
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
export function initSchools(onSave){
  save=onSave;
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
