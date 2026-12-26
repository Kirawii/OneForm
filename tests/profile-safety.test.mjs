import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBackup} from '../src/profile/migration.js';
import {readStore,writeStore,isCurrent} from '../src/profile/storage.js';

const profileKey='tuimian-real-form-profile-v2';
const checkKey='tuimian-real-form-check-v2';
function setup(){
  const store=new Map([[profileKey,'{"nameCn":"原记录"}']]);
  const localStorage={
    getItem:key=>store.get(key)??null,
    setItem:(key,value)=>store.set(key,value),
    removeItem:key=>store.delete(key)
  };
  const original=readStore(localStorage);
  return {store,original,localStorage,parse:obj=>parseBackup(JSON.stringify(obj),new Set(['nameCn']))};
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
  const {store,original,localStorage}=setup();
  const previous=localStorage.setItem;
  localStorage.setItem=(key,value)=>{if(key===checkKey)throw Error('quota');previous(key,value)};
  assert.throws(()=>writeStore(['{}','{}','{}'],localStorage),/quota/);
  assert.equal(store.get(profileKey),'{"nameCn":"原记录"}');
  assert.equal(isCurrent(original,localStorage),true);
});
test('旧标签页的任何保存不得覆盖其他页面写入或删除的记录',()=>{
  const {store,original,localStorage}=setup();
  for(const next of ['{}',null]){
    if(next===null)store.delete(profileKey);else store.set(profileKey,next);
    assert.equal(isCurrent(original,localStorage),false);
    assert.equal(store.get(profileKey)??null,next)
  }
});
