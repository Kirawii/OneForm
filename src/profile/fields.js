export const fields=()=>[...document.querySelectorAll('[data-key]')];
export const dynamicTableConfigs={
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

export function data(){return Object.fromEntries(fields().map(e=>[e.dataset.key,e.value.trim()]))}
export function dynamicData(){
  return Object.fromEntries(Object.entries(dynamicTableConfigs).map(([id,config])=>[
    config.storageKey,
    [...document.querySelectorAll(`#${id} tbody tr`)].map(row=>Object.fromEntries(
      [...row.querySelectorAll('[data-row-field]')].map(input=>[input.dataset.rowField,input.value.trim()])
    ))
  ]))
}
export function setData(obj){
  fields().forEach(e=>{if(!e.dataset.rowField)e.value=obj[e.dataset.key]??''})
}
export function checkData(sel){
  return Object.fromEntries([...document.querySelectorAll(sel)].map(e=>[e.dataset.check||e.dataset.submitCheck,e.checked]))
}
export function loadChecks(sel,obj){
  document.querySelectorAll(sel).forEach(e=>e.checked=!!obj[e.dataset.check||e.dataset.submitCheck]);updateCheckStyles()
}
export function updateCheckStyles(){
  document.querySelectorAll('.check').forEach(x=>x.classList.toggle('done',x.querySelector('input')?.checked))
}
export function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
export function escAttr(s){return esc(s).replace(/\n/g,'&#10;')}
export function rowsFromLegacy(profile,config){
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
