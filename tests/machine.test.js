const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assemble, decode} = require('../src/rv32');
const {initial, preview, example} = require('../src/machine');

test('All signed I/S and even B offsets round trip', () => {
  for (let n = -2048; n < 2048; ++n) {
    for (const line of [`addi x31, x22, ${n}`,`sw x2, ${n}(x7)`,`lw x19, ${n}(x1)`,`bne x1, x7, ${2*n}`]) {
      assert.equal(assemble(line)[0].text, line);
    }
  }
});

test('Invalid inputs and unknown encodings fail with context', () => {
  for (const line of ['mul x1, x2, x3','add x32, x2, x3','addi x1,x2,2048','sw x5,-2049(x0)',
    'bne x1,x2,3','bne x1,x2,4096','bne x1,x2,-4098','bne x1,x2,missing','lw x1,2',
    '0xFFFFFFFF','0x123','add x1,x2,x3,','0x02000033','0x00002063','addi x1, x1, 1.2']) {
    assert.throws(() => assemble('# test\n' + line),/Line 2/);
  }
  assert.throws(() => assemble('a:\na: add x1,x2,x3'), /Duplicate/);
  assert.throws(() => assemble('  # empty'), /at least/);
  assert.throws(() => decode(-1), /32-bit/);
});

test('Formerly unsupported words now decode as SUB and BEQ', () => {
  assert.equal(decode(0x40000033).text,'sub x0, x0, x0');
  assert.equal(decode(0x00000063).text,'beq x0, x0, 0');
});

test('Forward label uses current PC, equality falls through, alignment applies only when taken', () => {
  const p = assemble('addi x1,x0,1\nbne x1,x0,skip\naddi x3,x0,1\nskip:\nadd x2,x1,x1');
  assert.equal(p[1].imm, 8);
  assert.equal(preview(p,preview(p,initial()).after).after.pc,12);
  assert.equal(preview(assemble('bne x0,x0,2'),initial()).after.pc,4);
  const state = initial();
  state.regs[1] = 1;
  assert.throws(()=>preview(assemble('bne x1,x0,2'),state), /aligned/);
  assert.throws(()=>preview(assemble('bne x1,x0,-4'),state), /outside/);
});

test('Signed wrap, negative memory offset, x0 and invalid loads', () => {
  const p = assemble('addi x3,x1,1\nsw x3,-4(x2)\nlw x4,-4(x2)\nadd x0,x4,x1');
  let state = initial();
  state.regs[1] = 2147483647;
  state.regs[2] = 256;
  for (const inst of p) state = preview(p,state).after;
  assert.equal(state.regs[4],-2147483648);
  assert.equal(state.regs[0],0);
  assert.throws(()=>preview(assemble('lw x0,2(x0)'),initial()), /aligned/);
  assert.throws(()=>preview(assemble('sw x1,-4(x0)'),initial()), /outside/);
});

test('Example reaches 6 after 13 steps, snapshots preserve memory and PC', () => {
  const p = assemble(example);
  const states = [initial()];
  assert.equal(p[3].imm, -8);
  for (let i = 0; i < 13; ++i) states.push(preview(p,states.at(-1)).after);
  assert.deepEqual(states.map(s => s.pc), [0,4,8,12,4,8,12,4,8,12,16,20,24,28]);
  assert.equal(states[10].mem[16],0);
  assert.equal(states[11].mem[16],6);
  assert.deepEqual([...states[13].regs.slice(0,4)], [0,0,6,6]);
  assert.equal(preview(p,states[13]),null);
});
