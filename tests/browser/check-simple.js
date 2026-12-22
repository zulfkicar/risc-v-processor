'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');

(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {
    for(const width of [1280,390,320]) {
      const page = await browser.newPage({viewport:{width,height:800}});
      page.setDefaultTimeout(3000);
      const errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(path.join(root,'index.html')).href);
      const layout = async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await layout();
      assert.equal(await page.innerText('header'),'RISC-V Processor');
      assert.equal(await page.locator('footer').count(),0);
      assert.equal(await page.isVisible('#processor'),false);
      assert.equal(await page.locator('#registers div').count(),32);
      assert.equal(await page.locator('#ram div').count(),64);
      if(width===1280 && process.argv.includes('--capture')) await page.screenshot({path:path.join(root,'docs/screenshots/simple.png')});
      await page.click('#step');
      assert.equal(await page.innerText('#registers .selected b'),'0x00000003');
      await page.click('#run');
      assert.match(await page.innerText('#feedback'),/Finished/);
      await page.selectOption('#base','dec');
      assert.equal(await page.innerText('#ram div:nth-child(17) b'),'6');
      await page.fill('#draft','nop\nbad');
      assert.ok(await page.isDisabled('#run'));
      await page.click('#assembleNow');
      assert.match(await page.innerText('#feedback'),/Line 2/);
      await page.fill('#draft','li a0,42\nsw a0,252(zero)');
      await page.click('#assembleNow');
      await page.keyboard.press('Shift+t');
      assert.ok(await page.isVisible('#processor'));
      const lit = ()=>page.locator('#drawing .lit').allTextContents();
      await page.click('#step');
      assert.deepEqual(await lit(),['Instruction memory','Control unit','Registers','ALU','Register write']);
      await page.click('#step');
      assert.deepEqual(await lit(),['Instruction memory','Control unit','Registers','ALU','Data memory']);
      if(width===1280 && process.argv.includes('--capture')) {
        await page.waitForTimeout(350);
        await page.screenshot({path:path.join(root,'docs/screenshots/blocks.png')});
      }
      await page.click('#pipe');
      await page.click('#run');
      assert.equal(await page.innerText('#ram div:last-child b'),'42');
      await layout();
      await page.click('#blocks');
      assert.equal(await page.inputValue('#draft'),'li a0,42\nsw a0,252(zero)');
      await page.click('#reset');
      assert.equal(await page.innerText('#ram div:last-child b'),'0');
      assert.deepEqual(errors,[]);
      console.log(width,'simple view passed');
      await page.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
