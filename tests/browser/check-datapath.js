'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');

(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:900}});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    page.setDefaultTimeout(3500);
    const click = id=>page.click('#'+id);
    const read = id=>page.innerText('#'+id);
    const capture = async name=>{
      if(process.argv.includes('--capture')) await page.screenshot({path:path.join(root,'docs/screenshots/'+name+'.png')});
    };
    await click('blocks');
    await click('pipe');
    for(let n=1;n<=22;n++) {
      await click('step');
      assert.match(await read('metrics'),new RegExp('Cycle '+n+' '));
      if(n===5) await capture('pipeline');
      if(n===6) {
        assert.match(await read('signal'),/flush 2/);
        assert.deepEqual(await page.locator('#drawing .lit').allTextContents(),['Branch / jump','Register write']);
      }
      if(n===18) assert.match(await read('signal'),/Load-use stall/);
      if(n===20) assert.match(await read('signal'),/WB → EX/);
    }
    assert.match(await read('metrics'),/13 retired.*1.69/);
    assert.equal(await page.isDisabled('#step'),true);
    await click('single');
    await click('step');
    await capture('single-cycle');
    await page.selectOption('#speed','160');
    await click('play');
    await page.waitForFunction(()=>document.querySelector('#play').innerText.includes('Play'));
    assert.match(await read('feedback'),/Finished/);
    const count = await page.evaluate(()=>{
      const lines = [
        ...'add sub sll slt sltu xor srl sra or and'.split(' ').map(x=>x+' x3,x1,x2'),
        ...'addi slti sltiu xori ori andi slli srli srai'.split(' ').map(x=>x+' x3,x1,1'),
        ...'beq bne blt bge bltu bgeu'.split(' ').map(x=>x+' x1,x2,4'),
        ...'lb lbu lh lhu lw sb sh sw'.split(' ').map(x=>x+' x1,0(x0)'),
        'lui x1,3','auipc x1,2','jal x1,4','jalr x1,4(x0)','fence','ecall','ebreak'
      ];
      for(const line of lines) {
        $('draft').value = source = line;
        program = assemble(line);
        for (piped of [true,false]) {
          restart();
          for(let j=0;j<7;j++) {
            if(document.querySelector('#drawing').innerHTML.match(/NaN|undefined/)) throw Error(line);
            if($('step').disabled) break;
            $('step').click();
          }
          if(!$('step').disabled) throw Error('No stop: '+line);
        }
      }
      return lines.length;
    });
    assert.equal(count,40);
    assert.deepEqual(errors,[]);
    console.log('Both modes rendered 40 operations. Pipeline timing and playback passed.');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
