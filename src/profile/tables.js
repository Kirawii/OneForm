import {dynamicTableConfigs,dynamicData,rowsFromLegacy,esc,escAttr} from './fields.js';
import {initTableCopyButtons} from './clipboard.js';
import {clearSearch,filterProfile} from './search.js';

let save;
export function renderDynamicTable(id,rows,table=document.getElementById(id)){
  const config=dynamicTableConfigs[id];
  if(!config||!table)return;
  const safeRows=rows?.length?rows:[{}];
  table.querySelector('tbody').innerHTML=safeRows.map((row,index)=>`<tr>${config.fields.map(field=>
    `<td>${field.multiline
      ? `<textarea rows="3" data-key="${config.prefix}${index+1}${field.suffix}" data-row-field="${field.suffix}" placeholder="${escAttr(field.placeholder||'')}">${esc(row[field.suffix]??'')}</textarea>`
      : `<input data-key="${config.prefix}${index+1}${field.suffix}" data-row-field="${field.suffix}" value="${escAttr(row[field.suffix]??'')}" placeholder="${escAttr(field.placeholder||'')}">`}</td>`
  ).join('')}<td class="row-action"><button type="button" class="icon row-remove" data-remove-row="${index}" title="删除这一项" aria-label="删除这一项">−</button></td></tr>`).join('');
  initTableCopyButtons(table)
}
export function restoreDynamicTables(profile={}){
  Object.entries(dynamicTableConfigs).forEach(([id,config])=>{
    const stored=profile.dynamicTables?.[config.storageKey];
    renderDynamicTable(id,Array.isArray(stored)?stored:rowsFromLegacy(profile,config))
  })
}
export function addTableRow(id){
  const config=dynamicTableConfigs[id];if(!config)return;
  clearSearch();
  const rows=dynamicData()[config.storageKey]||[];rows.push({});renderDynamicTable(id,rows);save(false);
  document.querySelector(`#${id} tbody tr:last-child input`)?.focus()
}
export function initTables(onSave){
  save=onSave;
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-remove-row]');if(!button)return;
    const table=button.closest('table'),config=dynamicTableConfigs[table.id],rows=dynamicData()[config.storageKey]||[];
    const index=Number(button.dataset.removeRow),hasContent=Object.values(rows[index]||{}).some(Boolean);
    if(hasContent&&!confirm('确定删除这一项吗？'))return;
    rows.splice(index,1);renderDynamicTable(table.id,rows);save(false);filterProfile()
  });
}
