'use strict';

const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');

(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith('file:')) errors.push(r.url())});
    await page.context().setOffline(true);
    page.setDefaultTimeout(3500);
    await page.goto(pathToFileURL(path.join(root,'index.html')).href+'?detail');
    assert.equal(await page.locator('#advanced,#detailsToggle').count(),0);
    const load = async source=>{
      await page.fill('#draft',source);
      await page.click('#assembleNow');
    };
    await page.selectOption('#base','dec');
    await load(readFileSync(path.join(root,'examples/gcd.s'),'utf8'));
    await page.click('#run');
    assert.equal(await page.innerText('#ram div:first-child b'),'6');
    if(process.argv.includes('--capture')) await page.screenshot({path:path.join(root,'docs/screenshots/gcd.png')});
    const full = ('li x1,42\n'+'nop\n'.repeat(62)+'sw x1,252(zero) #').padEnd(8192,'a');
    await load(full);
    await page.click('#run');
    assert.equal(await page.innerText('#ram div:last-child b'),'42');
    assert.equal(await page.innerText('#pc'),'PC 256');
    for(const draft of [full+'a','nop\n'.repeat(65),'j missing','.data','mul x1,x1,x2']) {
      await load(draft);
      assert.ok(await page.isVisible('#feedback.invalid'));
      assert.equal(await page.inputValue('#draft'),draft);
      assert.equal(await page.innerText('#ram div:last-child b'),'42');
      assert.ok(await page.isDisabled('#run'));
    }
    await load('li x1,4\nlw x2,2(x1)');
    await page.click('#run');
    assert.match(await page.innerText('#feedback'),/address 6/);
    await load('j 0');
    await page.click('#run');
    assert.match(await page.innerText('#stop'),/256/);
    await page.selectOption('#presets','0');
    await page.click('#run');
    assert.equal(await page.innerText('#pc'),'PC 28');
    assert.deepEqual(errors,[]);
    console.log('Offline assembly, input boundaries, faults and execution limits passed.');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
