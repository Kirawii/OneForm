import {fields} from './fields.js';

export const searchBox=globalThis.document?.getElementById('search');
export const copyModeButton=globalThis.document?.getElementById('copyMode');
const searchStatus=globalThis.document?.getElementById('searchStatus');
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
export function filterProfile(){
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
export function clearSearch(){
  searchBox.value='';
  filterProfile()
}
export function initSearch(){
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
}
