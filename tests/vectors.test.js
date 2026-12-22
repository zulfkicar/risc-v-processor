const test = require('node:test');
const assert = require('node:assert/strict');
const { assemble, decode } = require('../src/rv32.js');

// Numerical fixtures from LLVM MC 18.1.8, Apache-2.0 WITH LLVM-exception.
// https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/test/MC/RISCV/rv32i-valid.s
// https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/LICENSE.TXT
// Reversed byte order for display, converted ABI registers to numeric names.
for (const [word, asm] of [
  [0x00210093, 'addi x1, x2, 2'],
  [0x000000b3, 'add x1, x0, x0'],
  [0x06162503, 'lw x10, 97(x12)'],
  [0x3e1023a3, 'sw x1, 999(x0)'],
  [0x0884ae23, 'sw x8, 156(x9)'],
  [0x80f71063, 'bne x14, x15, -4096']
]) {
  test('LLVM · ' + asm, () => {
    assert.equal(assemble(asm)[0].word, word);
    assert.equal(decode(word).text, asm);
    assert.equal(assemble(decode(word).text)[0].word, word);
  });
}
