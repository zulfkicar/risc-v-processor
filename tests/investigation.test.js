'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assemble} = require('../src/rv32');
const {timeline, example, examples, runLimit} = require('../src/machine');
const {replay} = require('../tools/replay');
const start = source => timeline(assemble(source));

test('Portable sample replays exactly. Refuse changed steps, bad metadata and invalid words', () => {
  const sample = structuredClone(require('../examples/countdown.json'));
  assert.equal(replay(sample).pc,28);
  assert.throws(()=>replay({...sample,status:'paused'}),/metadata/);
  assert.throws(()=>replay({...sample,words:['addi x1,x0,1']}),/machine words/);
  assert.throws(()=>replay({...sample,steps:[...sample.steps,{}]}),/step 14/);
  sample.steps[10].memory.after = 7;
  assert.throws(()=>replay(sample),/step 11/);
});

test('Break before every countdown comparison, resume and replay across the same breakpoint', () => {
  const run = start(example);
  const stops = new Set([12,16]);
  for (const [steps, x1, x2, next] of [[3,2,3,4],[6,1,5,4],[9,0,6,16]]) {
    assert.equal(run.runUntil(stops), 'breakpoint');
    const {current, transition} = run.frame;
    assert.deepEqual([current.steps,current.pc,current.regs[1],current.regs[2],transition.after.pc],
      [steps,12,x1,x2,next]);
  }
  assert.equal(run.runUntil(stops),'breakpoint');
  assert.equal(run.frame.current.pc,16);
  assert.equal(run.frame.current.mem[16],0);
  assert.equal(run.runUntil(stops),'finished');
  assert.equal(run.length,13);
  assert.equal(run.runUntil(stops),'finished');
  assert.equal(run.length,13);
  assert.ok(run.seek(3));
  assert.equal(run.runUntil(stops),'breakpoint');
  assert.equal(run.frame.current.steps,6);
  assert.equal(run.length,13);
  assert.equal(run.runUntil(),'finished');
  assert.equal(run.length,13);
  for (const invalid of [-1, 1.5, 14, NaN]) assert.equal(run.seek(invalid),false);
  assert.equal(run.frame.current.steps,13);
});

test('Export follows the cursor, strips comments and labels and replays from words', () => {
  const run = start(example.replaceAll('sum','localLabel') + ' # draft comment');
  run.runUntil();
  const saved = JSON.stringify(run.exportTrace());
  assert.doesNotMatch(saved,/localLabel|draft comment/);
  const full = JSON.parse(saved);
  assert.deepEqual(full.steps.map(s=>s.nextPC),[4,8,12,4,8,12,4,8,12,16,20,24,28]);
  assert.deepEqual(full.steps.filter(s=>'taken' in s).map(s=>s.taken),[true,true,false]);
  assert.deepEqual(full.steps[10].memory,{address:64,before:0,after:6});
  assert.deepEqual(full.steps[11].memory,{address:64,before:6,after:6});
  assert.deepEqual(full.steps[12].register,{index:0,before:0,after:0,discarded:true});
  assert.equal(full.pc,28);
  assert.equal(full.status,'finished');
  run.seek(10);
  const partial = run.exportTrace();
  assert.equal(partial.status,'paused');
  assert.equal(partial.steps.length,10);
  assert.equal(partial.pc,16);
  assert.ok(!partial.steps.some(step => step.memory));
  assert.equal(run.frame.current.mem[16],0);
  const replay = start(full.words.join('\n'));
  replay.runUntil();
  assert.deepEqual(replay.exportTrace(),full);
  run.seek(13);
  assert.deepEqual(run.exportTrace(),full);
});

test('A taken branch to the fall-through PC is still taken', () => {
  const run = start('addi x1,x0,1\nbne x1,x0,4');
  assert.equal(run.runUntil(),'finished');
  assert.equal(run.exportTrace().steps[1].taken,true);
});

test('An endless loop is bounded per run, including replay. Self-branch hits on every visit', () => {
  const run = start(examples[3].source);
  assert.equal(runLimit,256);
  assert.equal(run.runUntil(),'limit');
  assert.equal(run.frame.current.pc,8);
  assert.equal(run.frame.current.regs[2],-128);
  assert.equal(run.runUntil(),'limit');
  assert.equal(run.length,512);
  run.seek(0);
  assert.equal(run.runUntil(),'limit');
  assert.equal(run.frame.current.steps,256);
  assert.equal(run.length,512);
  const self = start('addi x1,x0,1\nbne x1,x0,0');
  for (let i=1;i<=3;i++) {
    assert.equal(self.runUntil(new Set([4])),'breakpoint');
    assert.equal(self.length,i);
    assert.equal(self.frame.current.pc,4);
  }
});

test('Fault takes precedence over a breakpoint and never appears as a committed event', () => {
  const run = start(examples[2].source);
  for (let pass=0;pass<2;pass++) {
    assert.equal(run.runUntil(new Set([12])),'fault');
    assert.equal(run.runUntil(),'fault');
    const trace = run.exportTrace();
    assert.equal(trace.steps.length,3);
    assert.equal(trace.pc,12);
    assert.equal(trace.status,'fault');
    assert.match(trace.fault,/254 .*aligned/);
    assert.equal(run.frame.current.mem[63],9);
    assert.ok(run.back());
    assert.equal(run.frame.current.mem[63],0);
    assert.equal(run.exportTrace().fault,null);
  }
  const first = start('lw x0,256(x0)');
  assert.equal(first.runUntil(),'fault');
  assert.deepEqual(first.exportTrace().steps,[]);
});

test('Negative offset example and suggested repairs finish with predicted values', () => {
  const negative = start(examples[1].source);
  assert.equal(negative.runUntil(),'finished');
  assert.equal(negative.frame.current.mem[16],-7);
  assert.equal(negative.frame.current.regs[4],-14);
  const load = start(examples[2].source.replace('2(x1)','0(x1)'));
  assert.equal(load.runUntil(),'finished');
  assert.equal(load.frame.current.regs[3],9);
  const loop = start(examples[3].source.replace('x2, x2','x1, x1'));
  assert.equal(loop.runUntil(),'finished');
  assert.equal(loop.length,7);
});
