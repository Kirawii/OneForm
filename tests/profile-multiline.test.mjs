import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDynamicTable} from '../src/profile/tables.js';

test('科研和自定义长文本渲染保留换行并转义 HTML',async()=>{
  let markup='';
  const table={querySelector:()=>({set innerHTML(value){markup=value}}),querySelectorAll:()=>[]};
  const sample='第一行\n第二行 <script> & 内容';
  for(const [id,key] of [['researchTable','Detail'],['customTable','Value']]){
    renderDynamicTable(id,[{[key]:sample}],table);
    assert.match(markup,/<textarea[^>]*>第一行\n第二行 &lt;script&gt; &amp; 内容<\/textarea>/);
    assert.doesNotMatch(markup,/<script>/);
  }
});
