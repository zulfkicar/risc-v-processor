const test = require('node:test');
const assert = require('node:assert/strict');
const { assemble, decode } = require('./rv32.js');

// Numerical fixtures from LLVM 18.1.8 MC, rv32i-valid.s (see README).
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
