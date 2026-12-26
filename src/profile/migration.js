import {fields,dynamicTableConfigs} from './fields.js';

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
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const isFieldValue=value=>value==null||['string','number','boolean'].includes(typeof value);
const rowPatterns=Object.values(dynamicTableConfigs).map(config=>
  new RegExp('^'+config.prefix+'([1-9][0-9]*)('+config.fields.map(f=>f.suffix).join('|')+')$')
);
export function rowKey(key){return rowPatterns.some(pattern=>pattern.test(key))}
export function validateRecord({profile,materials,submit},importing=true,keys=new Set(fields().map(e=>e.dataset.key))){
  if(!isObject(profile)||![materials,submit].every(map=>isObject(map)&&Object.values(map).every(x=>typeof x==='boolean')))throw Error('备份结构不正确');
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
export function parseBackup(text,keys){
  const obj=JSON.parse(text);
  if(!isObject(obj)||('version' in obj&&![2,3].includes(obj.version)))throw Error('不支持此备份');
  if('version' in obj&&!isObject(obj.profile))throw Error('缺少资料');
  const record='profile' in obj?{profile:obj.profile,materials:'materials' in obj?obj.materials:{},submit:'submit' in obj?obj.submit:{}}:{profile:obj,materials:{},submit:{}};
  validateRecord(record,true,keys);
  return record
}
