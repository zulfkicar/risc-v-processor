'use strict';

const Machine = (() => {
  const example = `addi x1, x0, 3
sum: add x2, x2, x1
addi x1, x1, -1
bne x1, x0, sum
sw x2, 64(x0)
lw x3, 64(x0)
addi x0, x3, -1`;

  const examples = [
    {title:'Sum a countdown', source:example,
      lesson:'Break at PC 12. Why does the third branch fall through?'},
    {title:'Follow a negative offset',
      lesson:'Compare the addresses of the store and load. Why does x3 become −7?',
      source:`addi x1, x0, 68
addi x2, x0, -7
sw x2, -4(x1)
lw x3, 64(x0)
add x4, x2, x3`},
    {title:'Repair a blocked load',
      lesson:'Run to the fault. Change 2(x1) to 0(x1) and check x3.',
      source:`addi x1, x0, 252
addi x2, x0, 9
sw x2, 0(x1)
lw x3, 2(x1)`},
    {title:'Find the endless loop',
      lesson:'Run to the limit. Which register should the loop decrement?',
      source:`addi x1, x0, 3
loop: addi x2, x2, -1
bne x1, x0, loop`},
    {title:'Load-use hazard',lesson:'Follow x2 from memory to the dependent ADD.',source:'li x1, -1\nsb x1, 3(zero)\nlbu x2, 3(zero)\nadd x3, x2, x1\nsh x3, 6(zero)\nfence rw, rw\nlh x4, 6(zero)'}
  ];
  const runLimit = 256;

  function initial() {
    return {pc: 0, steps: 0, regs: new Int32Array(32), mem: new Int32Array(64)};
  }

  class StepFault extends Error {}

  function branchTest(op,a,b) {
    switch (op) {
      case 'beq': return [a,'=',b,a === b];
      case 'bne': return [a,'≠',b,a !== b];
      case 'blt': return [a,'<',b,a < b];
      case 'bge': return [a,'≥',b,a >= b];
      case 'bltu': return [a>>>0,'<',b>>>0,(a>>>0) < (b>>>0)];
      case 'bgeu': return [a>>>0,'≥',b>>>0,(a>>>0) >= (b>>>0)];
      default: throw new StepFault('Unsupported branch.');
    }
  }

  function calculate(op,a,b) {
    switch (op) {
      case 'add': case 'addi': return [a,'+',b,a+b];
      case 'sub': return [a,'−',b,a-b];
      case 'slt': case 'slti': return [a,'<',b,Number(a<b)];
      case 'sltu': case 'sltiu': return [a>>>0,'<',b>>>0,Number((a>>>0)<(b>>>0))];
      case 'xor': case 'xori': return [a,'XOR',b,a^b];
      case 'or': case 'ori': return [a,'OR',b,a|b];
      case 'and': case 'andi': return [a,'AND',b,a&b];
      case 'sll': case 'slli': return [a,'<<',b&31,a<<b];
      case 'srl': case 'srli': return [a>>>0,'>>>',b&31,a>>>b|0];
      case 'sra': case 'srai': return [a,'>>',b&31,a>>b];
      default: throw new StepFault('Unsupported instruction.');
    }
  }

  const widths = {lb:1,lbu:1,sb:1,lh:2,lhu:2,sh:2,lw:4,sw:4};
  function access(mem,op,address,data) {
    const size = widths[op], name = ['','Byte','Halfword','','Word'][size];
    if (address % size) throw new StepFault(name + ' address ' + address + ' must be aligned to ' + size + ' bytes.');
    if (address + size > mem.byteLength) throw new StepFault(name + ' address ' + address + ' is outside data memory (0–255).');
    const view = new DataView(mem.buffer,mem.byteOffset,mem.byteLength);
    const type = (op.endsWith('u') ? 'Uint' : 'Int') + size*8;
    if (op.startsWith('s')) view['set'+type](address,data,true);
    return view['get'+type](address,true);
  }

  // A preview is a complete new state. Only Step commits it.
  function preview(program, before) {
    const {pc, regs, mem, steps} = before;
    if (pc === program.length * 4) return null;
    const inst = program[pc / 4];
    if (!inst) throw new StepFault('Program counter outside the loaded program.');
    const {op, rs1, rs2, rd, imm} = inst;
    const a = regs[rs1], b = regs[rs2];
    const after = {pc: pc + 4, steps: steps + 1, regs: regs.slice(), mem: mem.slice()};
    let address, note, value, taken;
    if (inst.format === 'B') {
      const [left,relation,right,result] = branchTest(op,a,b);
      taken = result;
      if (taken) after.pc = (pc + imm) >>> 0;
      if (after.pc % 4) throw new StepFault(`Taken branch target ${after.pc} must be aligned to 4 bytes.`);
      if (after.pc > program.length * 4) throw new StepFault(`Branch target ${after.pc} falls outside this program.`);
      const delta = imm < 0 ? '− ' + Math.abs(imm) : '+ ' + imm;
      const condition = `${left} ${relation} ${right}`;
      note = taken ? `${condition} · Branch taken. PC ${pc} ${delta} = ${after.pc}.`
        : `False (${condition}) · Branch not taken. PC ${pc} + 4 = ${after.pc}.`;
    } else if (op === 'jal' || op === 'jalr') {
      value = pc + 4;
      after.pc = op === 'jal' ? (pc + imm) >>> 0 : ((a + imm) & ~1) >>> 0;
      if (after.pc % 4) throw new StepFault(`Jump target ${after.pc} must be aligned to 4 bytes.`);
      if (after.pc > program.length * 4) throw new StepFault(`Jump target ${after.pc} falls outside this program.`);
      note = `Jump to PC ${after.pc}. Return address ${value}.`;
    } else if (op === 'lui' || op === 'auipc') {
      value = ((imm << 12) + (op === 'auipc' ? pc : 0)) | 0;
      note = (op === 'auipc' ? 'PC ' + pc + ' + ' : '') + '(' + imm + ' << 12) → ' + value;
    } else if (widths[op]) {
      address = (a + imm) >>> 0;
      value = access(after.mem,op,address,b);
      note = inst.format === 'S' ? `Store ${value} at byte address ${address}.` :
        `Load ${value} from byte address ${address}.`;
    } else if (op === 'fence') {
      note = 'Fence · all earlier accesses are ordered before later accesses.';
    } else if (op === 'ecall' || op === 'ebreak') {
      throw new StepFault(op === 'ecall' ? 'ECALL · Environment call trap.' : 'EBREAK · Breakpoint trap.');
    } else {
      const [left,symbol,right,result] = calculate(op,a,imm ?? b);
      value = result | 0;
      note = `${left} ${symbol} ${right < 0 ? '(' + right + ')' : right} → ${value}`;
      if (value !== result) note += ' (32-bit wrap)';
    }
    if (rd === 0) note += ' · x0 ignores the write.';
    else if (rd !== undefined) after.regs[rd] = value;
    return {before, after, inst, note, address, taken, value};
  }

  // Each committed transition owns its before/after states. Replaying an
  // undone step uses that same transition, including stores and taken jumps.
  function timeline(program) {
    const start = initial();
    const log = [];
    let cursor = 0;
    function inspect() {
      const current = cursor ? log[cursor - 1].after : start;
      if (current.pc === program.length * 4) {
        return {current, transition: log[cursor - 1], done: true};
      }
      if (cursor < log.length) return {current, transition: log[cursor], redo: true};
      try {
        return {current, transition: preview(program, current)};
      } catch (error) {
        if (!(error instanceof StepFault)) throw error;
        return {current, fault: error.message};
      }
    }
    let frame = inspect();
    function step() {
      if (frame.done || frame.fault) return false;
      if (!frame.redo) log.push(frame.transition);
      cursor++;
      frame = inspect();
      return true;
    }
    function seek(index) {
      if (!Number.isInteger(index) || index < 0 || index > log.length) return false;
      cursor = index;
      frame = inspect();
      return true;
    }
    return {
      get frame() { return frame; },
      get length() { return log.length; },
      at(index) { return log[index]; },
      step, seek,
      back() { return seek(cursor - 1); },
      runUntil(breakpoints = new Set()) {
        // Continue past a breakpoint under the cursor, then stop BEFORE the next hit.
        for (let n = 0; n < runLimit; n++) {
          step();
          if (frame.done) return 'finished';
          if (frame.fault) return 'fault';
          if (breakpoints.has(frame.current.pc)) return 'breakpoint';
        }
        return 'limit';
      },
      exportTrace() {
        // No draft, labels, comments, or undone steps. Every run starts at zero.
        const words = program.map(i => '0x' + i.word.toString(16).padStart(8,'0').toUpperCase());
        const steps = log.slice(0,cursor).map(({before,after,inst,address,taken}) => {
          const row = {step:after.steps, pc:before.pc, instruction:inst.text, nextPC:after.pc};
          if (taken !== undefined) row.taken = taken;
          if (inst.rd !== undefined) {
            row.register = {index:inst.rd, before:before.regs[inst.rd], after:after.regs[inst.rd]};
            if (!inst.rd) row.register.discarded = true;
          }
          if (address !== undefined) {
            row.memory = {address, before:before.mem[address >>> 2], after:after.mem[address >>> 2]};
          }
          return row;
        });
        const {current, done, fault} = frame;
        return {version:1, words, steps, pc:current.pc, status:fault ? 'fault' : done ? 'finished' : 'paused',
          fault:fault ?? null};
      }
    };
  }

  return {access, widths, StepFault, initial, preview, timeline, example, examples, runLimit};
})();
if (typeof module !== 'undefined') module.exports = Machine;
