import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const script=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
const profileKey='tuimian-real-form-profile-v2';
const checkKey='tuimian-real-form-check-v2';
function setup(){
  const store=new Map([[profileKey,'{"nameCn":"原记录"}']]);
  const localStorage={
    getItem:key=>store.get(key)??null,
    setItem:(key,value)=>store.set(key,value),
    removeItem:key=>store.delete(key)
  };
  const document={getElementById:()=>({querySelector:()=>({})}),querySelectorAll:()=>[{dataset:{key:'nameCn'}}]};
  const context=vm.createContext({localStorage,document,window:{addEventListener(){}}});
  const run=code=>vm.runInContext(code,context);
  run(script.slice(0,script.indexOf("document.addEventListener('click',event=>")));
  run('original=readStore()');
  return {store,run,localStorage,parse:obj=>context.parseBackup(JSON.stringify(obj))};
}
test('拒绝未知版本、无关 JSON 和损坏的表格，兼容旧版与平铺备份',()=>{
  const {parse}=setup();
  for(const data of [null,[],{note:'test'},{version:7,profile:{nameCn:'a'}},{profile:{nameCn:'b',dynamicTables:{language:[null]}}},{comp999999999Name:'c'}]){
    assert.throws(()=>parse(data))
  }
  assert.equal(parse({version:2,profile:{comp4Name:'第四项'}}).profile.comp4Name,'第四项');
  assert.equal(parse({researchTraining:'两行\n内容'}).profile.researchTraining,'两行\n内容');
  assert.equal(parse({version:3,profile:{dynamicTables:{awards:[{Name:'测试'}]}}}).profile.dynamicTables.awards[0].Name,'测试');
});
test('第二个存储键写入失败时回滚，保留原有资料',()=>{
  const {store,run,localStorage}=setup();
  const previous=localStorage.setItem;
  localStorage.setItem=(key,value)=>{if(key===checkKey)throw Error('quota');previous(key,value)};
  assert.throws(()=>run("writeStore(['{}','{}','{}'])"),/quota/);
  assert.equal(store.get(profileKey),'{"nameCn":"原记录"}');
  assert.equal(run('isCurrent()'),true);
});
test('旧标签页的任何保存不得覆盖其他页面写入或删除的记录',()=>{
  const {store,run}=setup();
  for(const next of ['{}',null]){
    if(next===null)store.delete(profileKey);else store.set(profileKey,next);
    assert.equal(run('commitProfile({profile:{},materials:{},submit:{}})'),false);
    assert.equal(store.get(profileKey)??null,next)
  }
});
