import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';

async function fixture(name,widths){
  const doc=await PDFDocument.create();
  for(const width of widths)doc.addPage([width,400]);
  return {name,mimeType:'application/pdf',buffer:Buffer.from(await doc.save())}
}
test.beforeEach(async({page})=>{
  page.on('pageerror',error=>{throw error});
  await page.goto('materials.html')
});
test('导出锁定页面、显示坏文件、复用缩略图、核对实际页数',async({page})=>{
  await page.setInputFiles('#pdf-input',[
    await fixture('a.pdf',[100,110]),await fixture('b.pdf',[120]),
    {name:'empty.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(0)}
  ]);
  await expect(page.locator('#pdf-failures')).toContainText('empty.pdf');
  await expect(page.locator('#pdf-download')).toBeDisabled();
  await page.click('#pdf-failures button');
  await page.locator('.page-thumb').first().scrollIntoViewIfNeeded();
  await expect(page.locator('.page-thumb canvas')).toHaveCount(3);
  await page.evaluate(()=>window.oldThumbs=[...document.querySelectorAll('.page-thumb canvas')]);
  await page.uncheck('#pdf-include-toc');
  await page.check('#pdf-include-toc');
  expect(await page.evaluate(()=>window.oldThumbs.every(node=>node.isConnected))).toBe(true);
  await page.fill('#pdf-limit','0.01');
  await page.evaluate(()=>{
    const original=File.prototype.arrayBuffer;
    const gate=new Promise(resolve=>{window.release=resolve});
    File.prototype.arrayBuffer=async function(){await gate;return original.call(this)};
  });
  const download=page.waitForEvent('download');
  await page.click('#pdf-download');
  await expect(page.locator('[data-page-action=remove]').first()).toBeDisabled();
  await expect(page.locator('#pdf-download')).toBeDisabled();
  await page.evaluate(()=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File(['not a PDF'],'during-export.pdf',{type:'application/pdf'}));
    document.querySelector('#pdf-drop').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer}));
  });
  await page.evaluate(()=>window.release());
  const pdf=await PDFDocument.load(await readFile(await (await download).path()));
  expect(pdf.getPages().map(p=>p.getWidth())).toEqual([595.28,100,110,120]);
  await expect(page.locator('#pdf-status')).toContainText('共 4 页');
  await expect(page.locator('#pdf-failures')).toBeHidden();
  await expect(page.locator('#pdf-size-result')).toContainText('超过上限');
  await page.check('#pdf-scan');
  await page.locator('[data-page-action=right]').first().click();
  const scan=page.waitForEvent('download');
  await page.click('#pdf-download');
  const result=await PDFDocument.load(await readFile(await (await scan).path()));
  expect(result.getPages().map(p=>p.getWidth())).toEqual([595.28,400,110,120]);
});
test('证件照逐字输入尺寸、下载解码、换图失败后保留可用原图',async({page})=>{
  const encoded=await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=200;c.height=320;
    c.getContext('2d').fillRect(30,50,90,100);
    return c.toDataURL().split(',')[1]
  });
  const choose=buffer=>page.setInputFiles('#photo-input',{name:'sample.png',mimeType:'image/png',buffer});
  await choose(Buffer.from(encoded,'base64'));
  await expect(page.locator('#photo-empty')).toBeHidden();
  await page.selectOption('#photo-preset','custom');
  await page.fill('#photo-width','');
  await page.locator('#photo-width').pressSequentially('300');
  const download=page.waitForEvent('download');
  await page.click('#photo-download');
  const data=await readFile(await (await download).path());
  expect(await page.evaluate(async b=>{
    const img=await createImageBitmap(new Blob([Uint8Array.from(atob(b),c=>c.charCodeAt(0))]));
    return [img.width,img.height]
  },data.toString('base64'))).toEqual([300,413]);
  await choose(Buffer.from('broken'));
  await expect(page.locator('#photo-status')).toContainText('无法读取');
  await page.click('#photo-right');
  await expect(page.locator('#photo-info')).toContainText('320 × 200')
});
