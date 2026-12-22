'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {assemble,decode,abi} = require('../src/rv32');
const {timeline} = require('../src/machine');
const {replay} = require('../tools/replay');

function finish(source) {
  const p = assemble(source);
  for (const inst of p) assert.equal(assemble(inst.text)[0].word,inst.word);
  const run = timeline(p);
  assert.equal(run.runUntil(),'finished');
  replay(run.exportTrace());
  return run.frame.current;
}

test('Student source scenarios from the original paste audit', () => {
  const gcd = finish(readFileSync(join(__dirname,'../examples/gcd.s'),'utf8'));
  assert.equal(gcd.mem[0],6);
  assert.equal(gcd.regs[10],6);
  assert.equal(gcd.regs[11],6);
  assert.equal(finish('addi x1,x0,8\naddi x2,x0,22\nadd x3,x1,x2\nsrai x3,x3,1').regs[3],15);
  assert.equal(finish('addi x2,x0,3\n1: addi x2,x2,-1\nbnez x2,1b').steps,7);
  assert.equal(finish('li a0,5\njal double\nj done\ndouble: slli a0,a0,1\nret\ndone:').regs[10],10);
});

test('Repeated numeric labels, forward/back references and source mapping across LI expansion', () => {
  const source = '.global main\nmain:\nstart: j 1f\nli t0,0x12345678\n1: li t1,2\n1: addi t1,t1,-1\nbnez t1,1b\nbeqz t1,2f\nneg t0,t1\n2:';
  const p = assemble(source);
  assert.equal(p[0].imm,12);
  assert.match(p[0].original,/main: start:/);
  assert.deepEqual(p.map(i=>i.line),[3,4,4,5,6,7,8,9]);
  assert.equal(p[5].imm,-4);
  assert.equal(p[6].imm,8);
  assert.equal(finish(source).regs[5],0);
  assert.equal(assemble('1: j 1b')[0].imm,0);
});

test('ABI names, large literals and signed low-part carry', () => {
  const names = 'zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');
  assert.deepEqual(abi,names);
  names.forEach((name,index)=>assert.equal(assemble('mv '+name+',fp')[0].rd,index));
  for (const value of [-2147483648,-2049,-2048,0,2047,2048,4095,0x12345800,0x7fffffff,0x80000000,0xfffff800,0xffffffff]) {
    assert.equal(finish('li fp,' + value).regs[8],value|0);
  }
  const state = finish('li sp, 0x100\nli a0,-0b101\nsw a0,-4(sp)\nlw a1,-0x4(sp)\nnot t1,a1\nneg t2,t1\nmv a2,t2');
  assert.equal(state.regs[12],-4);
});

test('Signed and unsigned comparisons, call and return, JALR aliasing and alignment', () => {
  const code = 'li t0,-1\nli t1,1\nbgtu t0,t1,1f\nli a0,7\n1: ble t0,t1,2f\nli a0,9\n2: jal ra,leaf\nj end\nleaf: addi a0,a0,3\njr ra\nend:';
  assert.equal(finish(code).regs[10],3);
  assert.equal(finish('li a0,13\njalr a0,a0,0\nli a0,1\nnop').regs[10],8);
  const run = timeline(assemble('li ra,3\njalr ra,0(ra)'));
  assert.equal(run.runUntil(),'fault');
  assert.equal(run.frame.current.regs[1],3);
  assert.equal(run.frame.current.pc,4);
  replay(run.exportTrace());
  for (const n of [-1048576,-524286,-2050,-2,0,2,2048,8190,1048574]) {
    const inst = assemble('jal x31,'+n)[0];
    assert.equal(decode(inst.word).imm,n);
  }
});

test('Refuse unsupported features and malformed programs, including reserved shift encodings', () => {
  for (const invalid of ['.data','.word 1','.section .text','ecall x1','mul a0,a1,a2','la t0,buffer','call f','ret a0','j',
    'li a0,4294967296','li a0,-2147483649','slli a0,a0,32','srli a0,a0,-1','jal 3','jal x1,1048576','jalr x1,foo',
    'j 1f','j 1b','beqz x1,Loop','add t7,a0,a1','addi x1,x1,0xfff','lui x1,0x100000','0x02001013',
    '0x42005013','0xFFFFFFFF','nop; nop','add a0 a1 a2','subi a0,a1,1','xor a1,a2,','mv x1,x2,x3']) {
    assert.throws(()=>assemble('loop:\n'+invalid),/Line 2/,invalid);
  }
  assert.throws(()=>assemble('li a0,0x12345678\n'.repeat(33)), /Line 33/);
});

// Transfer checks written after the original audit. The expected outputs
// come from each algorithm, independent of the trace replay implementation.
test('Bit count with a set sign bit and Fibonacci recurrence', () => {
  const count = finish(`li a0, 0xf0008001
li a1,0
1: andi t0,a0,1
add a1,a1,t0
srli a0,a0,1
bnez a0,1b
mv a0,a1`);
  assert.equal(count.regs[10],6);
  const fib = finish(`li a0,0
li a1,1
li t1,12
1: add t0,a0,a1
mv a0,a1
mv a1,t0
addi t1,t1,-1
bnez t1,1b`);
  assert.equal(fib.regs[10],144);
});

test('All-negative array maximum with a forward numeric skip', () => {
  const result = finish(`li t0,-9
sw t0,0(zero)
li t0,-5
sw t0,4(zero)
li t0,-12
sw t0,8(zero)
lw a0,(zero)
li t1,4
li t2,12
.Lread: lw t0,(t1)
bge a0,t0,1f
mv a0,t0
1: addi t1,t1,4
blt t1,t2,.Lread`);
  assert.equal(result.regs[10],-5);
});

test('Recursive sum saves return addresses and restores the stack pointer', () => {
  const result = finish(`li sp,256
li a0,5
jal sum
j end
sum: beqz a0,base
addi sp,sp,-8
sw ra,4(sp)
sw a0,0(sp)
addi a0,a0,-1
jal sum
lw t0,0(sp)
lw ra,4(sp)
addi sp,sp,8
add a0,a0,t0
base: ret
end:`);
  assert.equal(result.regs[10],15);
  assert.equal(result.regs[1],12);
  assert.equal(result.regs[2],256);
});
