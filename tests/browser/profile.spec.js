import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

const key='tuimian-real-form-profile-v2';
const stored=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const saved=page=>expect(page.locator('#saveState')).toContainText('已保存');

test.beforeEach(async ({page})=>{
  page.on('pageerror',error=>{throw error});
  await page.goto('oneform.html');
});

test('升级只读加载旧版，保留旧字段、动态行、勾选和换行',async({page})=>{
  const seed={nameCn:'虚构',nameEn:'DEMO',idType:'测试',researchTraining:'第一行\n第二行',comp4Name:'四',award3Name:'三',lang3Score:'550'};
  await page.evaluate(([k,v])=>{
    localStorage.setItem(k,JSON.stringify(v));
    localStorage.setItem('tuimian-real-form-check-v2','{"other":true}');
    localStorage.setItem('tuimian-real-form-submit-v2','{"files":true}');
  },[key,seed]);
  await page.reload();
  expect(await stored(page)).toEqual(seed);
  await expect(page.locator('[data-key=research1Detail]')).toHaveValue(seed.researchTraining);
  await expect(page.locator('[data-key=comp4Name]')).toHaveValue('四');
  await expect(page.locator('[data-check=other]')).toBeChecked();
  await expect(page.locator('[data-submit-check=files]')).toBeChecked();
  await page.fill('#college','测试学院');
  await saved(page);
  expect(await stored(page)).toMatchObject({nameEn:'DEMO',idType:'测试',award3Name:'三',lang3Score:'550'});
  await page.reload();
  await expect(page.locator('[data-key=research1Detail]')).toHaveValue(seed.researchTraining);
});

test('旧标签页不能覆盖新内容，保存失败时提示下载',async({page,context})=>{
  const other=await context.newPage();
  await other.goto('oneform.html');
  await page.fill('#nameCn','新记录');
  await saved(page);
  await other.fill('#college','旧标签页编辑');
  await expect(other.locator('#saveWarning')).toContainText('暂停保存');
  expect((await stored(page)).nameCn).toBe('新记录');
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('quota','QuotaExceededError')}});
  await page.fill('#nameCn','未保存');
  await expect(page.locator('#saveWarning')).toContainText('下载当前资料');
  expect((await stored(page)).nameCn).toBe('新记录');
});

test('损坏的存储记录不会在首次编辑时被覆盖',async({page})=>{
  await page.evaluate(k=>localStorage.setItem(k,'{"unfinished":'),key);
  await page.reload();
  await expect(page.locator('#saveWarning')).toContainText('已暂停写入');
  await page.fill('#college','临时编辑');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe('{"unfinished":');
});

test('动态表格增删和刷新不会让旧行复活',async({page})=>{
  await page.fill('[data-key=comp1Name]','第一项');
  await page.getByRole('button',{name:'＋ 添加竞赛'}).click();
  await page.fill('[data-key=comp2Name]','保留此项');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#competitionTable [data-remove-row]').first().click();
  await saved(page);
  await page.reload();
  await expect(page.locator('[data-key=comp1Name]')).toHaveValue('保留此项');
  await expect(page.locator('#competitionTable tbody tr')).toHaveCount(1);
});

test('错误备份不改动原记录，选择文件需确认，覆盖后支持恢复',async({page})=>{
  await page.fill('[data-key=award1Name]','奖项');
  await saved(page);
  await page.click('.tools-menu summary');
  await page.getByRole('button',{name:'导入备份'}).click();
  await page.fill('#jsonArea','{"note":"无关 JSON"}');
  await page.click('#applyImportBtn');
  await expect(page.locator('#importError')).toContainText('未改动');
  const content=JSON.stringify({version:2,profile:{nameCn:'新档案'}});
  await page.setInputFiles('#fileInput',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(content)});
  await expect(page.locator('#jsonArea')).toHaveValue(content);
  expect((await stored(page)).award1Name).toBe('奖项');
  page.on('dialog',dialog=>dialog.accept());
  await page.click('#applyImportBtn');
  await expect(page.locator('#nameCn')).toHaveValue('新档案');
  await expect(page.locator('[data-key=award1Name]')).toHaveValue('');
  await page.click('.tools-menu summary');
  await page.click('#restoreSnapshot');
  await page.click('#applyImportBtn');
  await expect(page.locator('[data-key=award1Name]')).toHaveValue('奖项');
});

test('栏目搜索、空结果、复制范围、分屏和拒绝剪贴板权限',async({page})=>{
  await page.setViewportSize({width:768,height:800});
  await expect(page.locator('#nav')).toBeVisible();
  await expect(page.locator('[href="materials.html"]')).toBeVisible();
  await page.fill('#nameCn','虚构');
  await page.fill('#idNumber','虚构证件');
  await page.fill('[data-key=comp1Name]','数学建模');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.last=text}},configurable:true}));
  for(const [q,id] of [['学科竞赛','academic'],['科研','practice'],['奖励','awards']]){
    await page.fill('#search',q);
    await expect(page.locator('#'+id)).toBeVisible();
  }
  await page.fill('#search','没有对应项');
  await expect(page.locator('main section:visible')).toHaveCount(0);
  await page.fill('#search','姓名');
  await page.click('#basic .actions button');
  expect(await page.evaluate(()=>window.last)).toBe('姓名：虚构');
  await page.fill('#search','');
  await page.click('#copyMode');
  await expect(page.locator('#nameCn')).not.toBeEditable();
  await expect(page.locator('td.row-action:visible')).toHaveCount(0);
  await page.evaluate(()=>{
    navigator.clipboard.writeText=async()=>{throw Error('denied')};
    document.execCommand=()=>false;
  });
  await page.locator('#basic .copy-icon').first().click();
  await expect(page.locator('#manualCopy textarea')).toHaveValue('虚构');
});

test('院校档案切换与备份往返不混用专业、勾选和公共资料',async({page})=>{
  await page.fill('#nameCn','虚构');
  await page.fill('#targetMajor','A');
  await page.check('[data-check=other]');
  page.once('dialog',dialog=>dialog.accept('院校 B'));
  await page.click('#newSchool');
  await expect(page.locator('#targetMajor')).toHaveValue('');
  await expect(page.locator('[data-check=other]')).not.toBeChecked();
  await page.fill('#targetMajor','B');
  await saved(page);
  await page.click('.tools-menu summary');
  const downloaded=page.waitForEvent('download');
  await page.getByRole('button',{name:'下载备份',exact:true}).click();
  const bytes=await readFile(await (await downloaded).path());
  await page.fill('#targetMajor','更改');
  await saved(page);
  await page.click('.tools-menu summary');
  await page.getByRole('button',{name:'导入备份'}).click();
  await page.setInputFiles('#fileInput',{name:'backup.json',mimeType:'application/json',buffer:bytes});
  await expect(page.locator('#jsonArea')).toHaveValue(/院校 B/);
  page.once('dialog',d=>d.accept());
  await page.click('#applyImportBtn');
  await expect(page.locator('#targetMajor')).toHaveValue('B');
  await page.reload();
  await page.selectOption('#schoolSelect','默认档案');
  await expect(page.locator('#targetMajor')).toHaveValue('A');
  await expect(page.locator('[data-check=other]')).toBeChecked();
  await expect(page.locator('#nameCn')).toHaveValue('虚构');
});

test('打印不受搜索与文本框滚动位置影响',async({page})=>{
  const lines=Array.from({length:25},(_,i)=>'PARAGRAPH'+String(i+1).padStart(2,'0'));
  await page.fill('#personalStatement',lines.join('\n'));
  await page.fill('#search','姓名');
  const pdf=await getDocument({data:new Uint8Array(await page.pdf({format:'A4'})),verbosity:0}).promise;
  let text='';
  for(let i=1;i<=pdf.numPages;i++)text+=(await (await pdf.getPage(i)).getTextContent()).items.map(x=>x.str).join('');
  await pdf.destroy();
  for(const line of lines)expect(text).toContain(line);
});
