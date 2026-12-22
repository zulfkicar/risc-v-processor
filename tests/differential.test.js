'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {model,referenceWord} = require('./reference');
const {assemble} = require('../src/rv32');
const {timeline} = require('../src/machine');
const {replay} = require('../tools/replay');

const r = 'add sub sll slt sltu xor srl sra or and'.split(' ');
const i = 'addi slti sltiu xori ori andi slli srli srai'.split(' ');
const b = 'beq bne blt bge bltu bgeu'.split(' ');
const ops = [...r,...i,...b,'lui','auipc','lw','sw','jal','jalr'];

function render([op,d,a,k]) {
  const prefix = op + ' x' + d + ', ';
  if (op === 'lw' || op === 'sw' || op === 'jalr') return prefix + k + '(x' + a + ')';
  if (k === undefined) return prefix + a;
  return prefix + 'x' + a + ', ' + (r.includes(op) ? 'x' : '') + k;
}

function generate(seed) {
  // Deterministic independent inputs. Keep x29–31 for return, loop and data base.
  let state = seed;
  function random(n) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return Math.floor(n * state / 4294967296);
  }
  const pick = xs => xs[random(xs.length)];
  const reg = () => random(29);
  const imm = () => pick([-2048,-1,0,1,2047,random(4096)-2048]);
  const p = [['addi',31,0,128],['addi',30,0,random(5)+1]];
  for (let d=1; d<=6; d++) {
    p.push(['lui',d,random(1<<20)],['addi',d,d,imm()]);
  }
  const offset = () => random(64)*4-128;
  const src = () => random(2) ? reg() : 1+random(6);
  for (let j=0;j<22;j++) {
    const op = pick([...r,...i,...b,'lui','auipc','lw','sw']);
    const d = reg(), a = src();
    if (b.includes(op)) p.push([op,src(),a,8]);
    else if (op === 'lui' || op === 'auipc') p.push([op,d,random(1<<20)]);
    else if (op === 'lw' || op === 'sw') p.push([op,d,31,offset()]);
    else if (r.includes(op)) p.push([op,d,a,src()]);
    else p.push([op,d,a,['slli','srli','srai'].includes(op) ? random(32) : imm()]);
  }
  const n = offset();
  p.push(['sw',1,31,n],['lw',2,31,n],
    ['add',3,3,2],['addi',30,30,-1],['bne',30,0,-8],
    ['jal',29,8],['jal',0,12],['xor',4,3,4],['jalr',0,29,1]);
  return p;
}

test('512 bounded programs match a separate field encoder and BigInt execution model', t => {
  const seen = new Set(), outcomes = new Set();
  let total = 0, checked = 0;
  for (let seed=1;seed<=512;seed++) {
    const tuples = generate(seed);
    const program = assemble(tuples.map(render).join('\n'));
    const expected = model(tuples);
    const pipeline = require('../src/pipeline').create(program);
    const actual = timeline(program);
    const context = 'seed ' + seed;
    tuples.forEach((tuple,index) => {
      assert.equal(program[index].word.toString(2).padStart(32,'0'), referenceWord(tuple), context + ' ' + tuple);
      checked++;
    });
    while (!actual.frame.done) {
      const {current,transition,fault} = actual.frame;
      const detail = context + ' step ' + (current.steps + 1);
      assert.ok(current.steps < 64,detail);
      assert.equal(fault,undefined,detail);
      const op = tuples[current.pc/4][0];
      seen.add(op);
      const taken = expected.advance();
      if (taken !== undefined) outcomes.add(op + ':' + taken);
      assert.equal(transition.taken,taken,detail);
      assert.ok(actual.step(),detail);
      const after = actual.frame.current;
      assert.deepEqual({pc:after.pc,regs:[...after.regs],mem:[...after.mem]},expected.snapshot(),detail);
      while(pipeline.state.steps < after.steps) {
        assert.ok(pipeline.step() && pipeline.state.cycle < 300,detail);
      }
      assert.equal(pipeline.state.pc,after.pc,detail);
      assert.deepEqual(pipeline.state.regs,after.regs,detail);
      total++;
    }
    assert.equal(expected.snapshot().pc,tuples.length*4,context);
    assert.ok(pipeline.stopped,context);
    assert.deepEqual(pipeline.state.mem,actual.frame.current.mem,context);
    const exported = actual.exportTrace();
    assert.equal(replay(exported).steps.length,actual.length);
    const pivot = seed % actual.length;
    actual.seek(pivot);
    assert.equal(actual.runUntil(),'finished');
    assert.deepEqual(actual.exportTrace(),exported,context);
  }
  assert.deepEqual(seen,new Set(ops));
  assert.equal(outcomes.size,12);
  t.diagnostic(checked + ' encodings, ' + total + ' transitions, ' + seen.size + ' operations, ' + outcomes.size + ' branch outcomes');
});
