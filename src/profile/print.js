import {labelFor} from './clipboard.js';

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
      if(item.matches('tr')){
        const table=item.closest('table');
        const category=table.id==='competitionTable'?'学科竞赛':table.id==='researchTable'?'科研训练':'';
        add('h3',category+' 第 '+item.rowIndex+' 项')
      }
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
