'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {assemble} = require('../src/rv32');
const {create} = require('../src/pipeline');
const {replay} = require('../tools/replay');

function simulate(source) {
  const p = create(assemble(source));
  while (p.step()) assert.ok(p.state.cycle < 300);
  const {current,fault} = p.trace.frame;
  assert.deepEqual(p.state.regs,current.regs);
  assert.deepEqual(p.state.mem,current.mem);
  assert.equal(p.state.pending,fault);
  assert.equal(p.state.pc,current.pc);
  replay(p.trace.exportTrace());
  return p;
}

test('RV32I additions match fixed encodings',()=>{
  for (const [line,word] of [
    ['lb x1,0(x2)',0x10083],['lh x1,0(x2)',0x11083],
    ['lbu x1,0(x2)',0x14083],['lhu x1,0(x2)',0x15083],
    ['sb x1,0(x2)',0x110023],['sh x1,0(x2)',0x111023],
    ['fence',0x0ff0000f],['fence rw,w',0x0310000f],
    ['ecall',0x73],['ebreak',0x100073]]) {
    assert.equal(assemble(line)[0].word,word);
    assert.equal(assemble(assemble(line)[0].text)[0].word,word);
  }
  for(const line of ['fence wr,r','fence i','fence r,rw,w','ebreak 0','0x00200073','0x0000100f'])
    assert.throws(()=>assemble(line));
});

test('partial stores preserve adjacent bytes, signed and unsigned loads extend',()=>{
  const p = simulate(`li x1,-128
sb x1,255(x0)
lb x2,255(x0)
lbu x3,255(x0)
lh x4,254(x0)
lhu x5,254(x0)
sh x1,252(x0)
fence
lw x6,252(x0)`);
  assert.deepEqual([...p.state.regs.slice(1,7)],[-128,-128,128,-32768,32768,0x8000ff80|0]);
});

test('newest producer wins, WB feeds decode, load interlock holds front end once',()=>{
  const p = simulate(`li x1,1
addi x1,x1,1
add x2,x1,x1
sw x2,0(x0)
lw x3,0(x0)
add x4,x3,x1
lw x0,0(x0)
add x5,x0,x4`);
  assert.equal(p.state.regs[5],6);
  assert.equal(p.state.stalls,1);
  assert.equal(p.state.cycle,13);
  assert.equal(p.history[5].forwards[0].path,'MEM');
  assert.equal(p.history[8].slots[2],undefined);
  const end = p.state;
  p.seek(4);
  assert.equal(p.state.mem[0],0);
  while(p.step()) {}
  assert.equal(p.state,end);
});

test('squashed instructions have no effects and traps drain older writes',()=>{
  for(const op of ['ecall','ebreak','lh x3,1(x0)','sh x1,255(x0)','lb x2,256(x0)','jal x1,2']) {
    const p = simulate('li x1,7\nbeq x1,x1,12\nsw x1,0(x0)\nebreak\naddi x2,x1,1\n'+op+'\nsw x1,0(x0)');
    assert.equal(p.state.flushed,2);
    assert.equal(p.state.steps,3);
    assert.equal(p.state.pc,20);
    assert.equal(p.state.regs[2],8);
    assert.equal(p.state.mem[0],0);
    assert.ok(p.state.pending);
  }
});
