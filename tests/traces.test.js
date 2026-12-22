'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assemble} = require('../src/rv32');
const {initial, preview, timeline, example} = require('../src/machine');

// Hand-derived from RV32I semantics and this simulator's memory contract.
// Each row lists PC, all nonzero registers and all nonzero words (byte keys).
// Omitted cells MUST be zero. There is no encoder or execution logic here.
function expected(steps, [pc, registers = {}, words = {}]) {
  const regs = new Int32Array(32), mem = new Int32Array(64);
  for (const [index, value] of Object.entries(registers)) regs[index] = value;
  for (const [address, value] of Object.entries(words)) mem[address / 4] = value;
  return {pc, steps, regs, mem};
}

// Derivation: x1 counts down 3, 2, 1. Partial sums are 3, 5, 6.
// Byte 12 returns to 4 while x1 differs from zero. Only SW changes RAM.
const countdown = [
  [0],
  [4, {1:3}],
  [8, {1:3,2:3}],
  [12,{1:2,2:3}],
  [4, {1:2,2:3}],
  [8, {1:2,2:5}],
  [12,{1:1,2:5}],
  [4, {1:1,2:5}],
  [8, {1:1,2:6}],
  [12,{2:6}],
  [16,{2:6}],
  [20,{2:6},{64:6}],
  [24,{2:6,3:6},{64:6}],
  [28,{2:6,3:6},{64:6}]
];

function checkTimeline(source, rows, fault) {
  const run = timeline(assemble(source));
  const states = rows.map((row, index) => expected(index, row));
  function check(i) {
    const {current, transition, done} = run.frame;
    assert.deepEqual(current, states[i], 'committed step ' + i);
    if (i < states.length - 1) {
      assert.deepEqual(transition.before, states[i]);
      assert.deepEqual(transition.after, states[i + 1]);
    } else if (fault) {
      assert.match(run.frame.fault, fault);
      assert.equal(transition, undefined);
    } else {
      assert.ok(done);
      assert.deepEqual(transition.before, states[i - 1]);
      assert.deepEqual(transition.after, states[i]);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    assert.equal(run.back(), false);
    for (let i = 0; i < states.length; i++) {
      check(i);
      if (i < states.length - 1) assert.equal(Boolean(run.frame.redo), pass === 1);
      assert.equal(run.step(), i < states.length - 1);
    }
    for (let i = states.length - 1; i >= 0; --i) {
      check(i);
      assert.equal(run.back(), i > 0);
    }
  }
}

test('All 13 countdown transitions, undo and replay from assembly and fixed machine words', () => {
  checkTimeline(example, countdown);
  checkTimeline('0x00300093\n0x00110133\n0xFFF08093\n0xFE009CE3\n0x04202023\n0x04002183\n0xFFF18013', countdown);
});

test('Forward BNE skips a write, equality ignores an unaligned target, jump to end', () => {
  checkTimeline('addi x4,x0,-1\nbne x0,x4,8\naddi x3,x0,99\nbne x4,x4,2\nbne x4,x0,8\naddi x7,x0,9',
    [[0],[4,{4:-1}],[12,{4:-1}],[16,{4:-1}],[24,{4:-1}]]);
});

test('Repeated PC still advances the history cursor', () => {
  const run = timeline(assemble('addi x1,x0,1\nbne x1,x0,0'));
  for (let i = 1; i <= 5; i++) {
    run.step();
    assert.deepEqual(run.frame.current, expected(i,[4,{1:1}]));
  }
  for (let i = 0; i < 5; i++) run.back();
  assert.deepEqual(run.frame.current, expected(0,[0]));
});

test('Overwritten word, wrapped base address and discarded x0 writes', () => {
  // 0xfffffffc + 4 wraps to byte zero. LW x0 still reads the word.
  checkTimeline('addi x1,x0,-4\nsw x1,4(x1)\nlw x0,0(x0)\nadd x0,x1,x1\nsw x0,0(x0)\nlw x1,0(x0)',
    [[0],[4,{1:-4}],[8,{1:-4},{0:-4}],[12,{1:-4},{0:-4}],
     [16,{1:-4},{0:-4}],[20,{1:-4}],[24]]);
});

test('Signed extremes, same-register ADD, negative displacement and highest valid word', () => {
  // 2^31 modulo 2^32 is signed -2147483648. Doubling that is zero.
  // -2147483648 - 1 wraps to 2147483647. 256 - 4 is the last word.
  const p = assemble('addi x1,x1,1\nadd x2,x1,x1\naddi x1,x1,-1\nsw x1,-4(x3)\nlw x3,-4(x3)');
  const rows = [
    [0,{1:2147483647,2:9,3:256}],
    [4,{1:-2147483648,2:9,3:256}],
    [8,{1:-2147483648,3:256}],
    [12,{1:2147483647,3:256}],
    [16,{1:2147483647,3:256},{252:2147483647}],
    [20,{1:2147483647,3:2147483647},{252:2147483647}]
  ];
  let state = expected(0,rows[0]);
  for (let i=1; i<rows.length; i++) {
    const {after} = preview(p,state);
    assert.deepEqual(state,expected(i-1,rows[i-1]));
    assert.deepEqual(after,expected(i,rows[i]));
    state = after;
  }
});

for (const [instruction, fault] of [
  ['lw x0,2(x0)', /address 2 .*aligned/],
  ['sw x0,6(x0)', /address 6 .*aligned/],
  ['lw x1,256(x0)', /address 256 .*outside/],
  ['sw x1,-4(x0)', /address 4294967292 .*outside/],
  ['bne x1,x0,2', /target 10 .*aligned/],
  ['bne x1,x0,-12', /target 4294967292 .*outside/]
]) {
  test('No partial commit, including after undo and replay · ' + instruction, () => {
    checkTimeline('addi x1,x0,7\nsw x1,4(x0)\n' + instruction,
      [[0],[4,{1:7}],[8,{1:7},{4:7}]], fault);
  });
}

test('Rejected operations, first-step fault, source length, line endings and instruction limit', () => {
  const state = initial();
  assert.throws(()=>preview([{op:'mul'}],state),/Unsupported/);
  assert.deepEqual(state,expected(0,[0]));
  checkTimeline('sw x0,1(x0)', [[0]], /aligned/);
  const source = 'addi x1,x0,1\n#' + 'a'.repeat(8200) + '\naddi x2,x0,2';
  assert.throws(()=>assemble(source), /8192/);
  for (const separator of ['\r','\n','\r\n','\u2028','\u2029']) {
    assert.equal(assemble('add x1,x0,x0' + separator + 'add x2,x1,x1').length, 2);
  }
  assert.equal(assemble('addi x0,x0,0\n'.repeat(64)).length,64);
  assert.throws(()=>assemble('addi x0,x0,0\n'.repeat(65)),/64/);
});
