'use strict';

const RV = (() => {
  const hex = n => '0x' + (n >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const fail = message => { throw new Error(message); };
  const extend = (n, width) => (n << (32 - width)) >> (32 - width);
  const abi = 'zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6'.split(' ');
  const kinds = new Map();
  function define(format, opcode, names, high = 0) {
    names.split(' ').forEach((op,f) => {
      if (op !== '-') kinds.set(op,{format, fixed:(high << 25) | (f << 12) | opcode});
    });
  }
  define('R',0x33,'add sll slt sltu xor srl or and');
  define('R',0x33,'sub - - - - sra',32);
  define('I',0x13,'addi - slti sltiu xori - ori andi');
  define('shift',0x13,'- slli - - - srli');
  define('shift',0x13,'- - - - - srai',32);
  define('I',0x03,'lb lh lw - lbu lhu');
  define('S',0x23,'sb sh sw');
  define('B',0x63,'beq bne - - blt bge bltu bgeu');
  define('U',0x37,'lui');
  define('U',0x17,'auipc');
  define('J',0x6f,'jal');
  define('I',0x67,'jalr');
  const loads = new Set(['lb','lh','lw','lbu','lhu']);
  const order = 'iorw';
  function maskText(bits) {
    return [...order].filter((_,i)=>bits & (8>>i)).join('') || '0';
  }
  function fenceMask(arg) {
    if (arg === '0') return 0;
    if (!/^i?o?r?w?$/i.test(arg) || !arg) fail('Expected fence flags in iorw order or 0.');
    return [...arg.toLowerCase()].reduce((n,c)=>n | (8>>order.indexOf(c)),0);
  }
  const byBits = new Map([...kinds].map(([op,{fixed}]) => [fixed,op]));

  function decode(word) {
    if (!Number.isInteger(word) || word < 0 || word > 0xffffffff) fail('Expected an unsigned 32-bit word.');
    const rd = (word >>> 7) & 31, rs1 = (word >>> 15) & 31, rs2 = (word >>> 20) & 31;
    const opcode = word & 127, f = (word >>> 12) & 7;
    if (word === 0x73 || word === 0x100073) {
      const op = word === 0x73 ? 'ecall' : 'ebreak';
      return {word,op,text:op,format:'I'};
    }
    if (opcode === 15 && f === 0) {
      const pred = maskText(word >> 24), succ = maskText(word >> 20);
      return {word,op:'fence',format:'I',text:'fence ' + pred + ', ' + succ};
    }
    const mask = [0x37,0x17,0x6f].includes(opcode) ? 127 :
      opcode === 0x33 || (opcode === 0x13 && [1,5].includes(f)) ? 0xfe00707f : 0x707f;
    const op = byBits.get(word & mask);
    if (!op) fail('Unsupported instruction word ' + hex(word) + '.');
    const {format} = kinds.get(op);
    const info = {word, op, format};
    const inputs = 'x' + rs1 + ', x' + rs2;
    if (format === 'R') return {...info, rd, rs1, rs2, text:op + ' x' + rd + ', ' + inputs};
    if (format === 'U') {
      const imm = word >>> 12;
      return {...info, rd, imm, text:op + ' x' + rd + ', ' + imm};
    }
    if (format === 'J') {
      const imm = extend(((word >>> 31) << 20) | (word & 0xff000) |
        (((word >>> 20) & 1) << 11) | ((word >>> 20) & 0x7fe), 21);
      return {...info, rd, imm, text:'jal x' + rd + ', ' + imm};
    }
    if (format === 'B') {
      const imm = extend(((word >>> 31) << 12) | ((rd & 1) << 11) |
        (((word >>> 25) & 63) << 5) | (rd & 30), 13);
      return {...info, rs1, rs2, imm, text:op + ' ' + inputs + ', ' + imm};
    }
    if (format === 'S') {
      const imm = extend(((word >>> 25) << 5) | rd, 12);
      return {...info, rs1, rs2, imm, text:op + ' x' + rs2 + ', ' + imm + '(x' + rs1 + ')'};
    }
    const imm = format === 'shift' ? rs2 : word >> 20;
    const args = loads.has(op) || op === 'jalr' ? imm + '(x' + rs1 + ')' : 'x' + rs1 + ', ' + imm;
    return {...info, format:'I', rd, rs1, imm, text:op + ' x' + rd + ', ' + args};
  }

  function register(s) {
    const name = s.toLowerCase();
    if (name === 'fp') return 8;
    const index = abi.indexOf(name);
    if (index >= 0) return index;
    if (!/^x(?:[0-9]|[12][0-9]|3[01])$/.test(name)) fail('Unknown register “' + s + '”. Use x0–x31 or an ABI name.');
    return Number(name.slice(1));
  }

  const literal = /^[+-]?(?:0x[\da-f]+|0b[01]+|\d+)$/i;
  function number(s, min = -2048, max = 2047) {
    if (!literal.test(s)) fail('Expected an integer, got “' + s + '”.');
    const n = Number(s.replace(/^[+-]/,'')) * (s.startsWith('-') ? -1 : 1);
    if (n < min || n > max) fail('Value ' + s + ' must be from ' + min + ' to ' + max + '.');
    return n;
  }

  // Expand before assigning addresses. Only LI can emit two words.
  function expand(code) {
    if (/^0x/i.test(code)) {
      if (!/^0x[0-9a-f]{8}$/i.test(code)) fail('Use exactly eight hex digits after 0x.');
      return [[Number(code)]];
    }
    const [, name, rest] = code.match(/^(\S+)\s*(.*)$/);
    const op = name.toLowerCase();
    const args = rest ? rest.split(',').map(s => s.trim()) : [];
    const [a,b,c] = args;
    const need = count => {
      if (args.length !== count || args.includes('')) fail(name + ' expects ' + count + ' operand(s), separated by commas.');
    };
    switch (op) {
      case 'ecall': case 'ebreak':
        need(0);
        return [[op === 'ecall' ? 0x73 : 0x100073]];
      case 'fence':
        if (!args.length) return [[0x0ff0000f]];
        need(2);
        return [[(fenceMask(a)<<24) | (fenceMask(b)<<20) | 15]];
      case 'li': {
        need(2);
        const value = number(b, -2147483648, 4294967295) | 0;
        const lo = extend(value,12);
        if (value === lo) return [['addi',a,'zero',String(lo)]];
        const hi = (value - lo) >>> 12;
        const result = [['lui',a,String(hi)]];
        if (lo) result.push(['addi',a,a,String(lo)]);
        return result;
      }
      case 'mv': need(2); return [['addi',a,b,'0']];
      case 'neg': need(2); return [['sub',a,'zero',b]];
      case 'not': need(2); return [['xori',a,b,'-1']];
      case 'nop': need(0); return [['addi','zero','zero','0']];
      case 'ret': need(0); return [['jalr','zero','ra','0']];
      case 'jr': need(1); return [['jalr','zero',a,'0']];
      case 'j': need(1); return [['jal','zero',a]];
      case 'jal': if (args.length === 1) { need(1); return [['jal','ra',a]]; } break;
      case 'jalr': if (args.length === 1) { need(1); return [['jalr','ra',a,'0']]; } break;
      case 'beqz': case 'bnez': case 'bltz': case 'bgez':
        need(2); return [[op.slice(0,-1),a,'zero',b]];
      case 'bgtz': case 'blez':
        need(2); return [[op === 'bgtz' ? 'blt' : 'bge','zero',a,b]];
      case 'bgt': case 'ble': case 'bgtu': case 'bleu':
        need(3); return [[(op.startsWith('bgt') ? 'blt' : 'bge') + (op.endsWith('u') ? 'u' : ''),b,a,c]];
    }
    if (!kinds.has(op)) {
      if (op.startsWith('.')) fail('Unsupported directive “' + name + '”. Only .text and .globl/.global metadata are accepted.');
      fail('Unsupported instruction “' + name + '”. Check the supported operations in the editor.');
    }
    if (loads.has(op) || kinds.get(op).format === 'S' || (op === 'jalr' && args.length === 2)) {
      need(2);
      const address = b.match(/^([^\s()]*)\s*\(\s*(\w+)\s*\)$/);
      if (!address) fail('Expected register, offset(base), for example lw a0, 4(sp).');
      return [[op,a,address[2],address[1] || '0']];
    }
    need(['U','J'].includes(kinds.get(op).format) ? 2 : 3);
    return [[op,...args]];
  }

  function encode([op,a,b,c], pc, labels, locals) {
    if (typeof op === 'number') return op;
    const {fixed,format} = kinds.get(op);
    const first = register(a);
    if (format === 'U') return (number(b,0,1048575) << 12) | (first << 7) | fixed;
    if (format === 'B' || format === 'J') {
      const target = format === 'J' ? b : c;
      const local = target.match(/^(\d+)([fb])$/);
      let n;
      if (literal.test(target)) n = number(target,-1048576,1048574);
      else {
        let address = labels.get(target);
        if (local) {
          const candidates = locals.get(local[1]) || [];
          address = local[2] === 'b' ? candidates.findLast(x => x <= pc) : candidates.find(x => x > pc);
        }
        if (address === undefined) fail('Unknown label “' + target + '”. Check spelling and case.');
        n = address - pc;
      }
      if (n % 2) fail('Control offset must be an even byte count.');
      if (format === 'J') return ((n & 0x100000) << 11) | ((n & 0x7fe) << 20) |
        ((n & 0x800) << 9) | (n & 0xff000) | (first << 7) | fixed;
      if (n < -4096 || n > 4094) fail('Branch offset must be from −4096 to 4094 bytes.');
      return ((n & 0x1000) << 19) | ((n & 0x7e0) << 20) | (register(b) << 20) |
        (first << 15) | ((n & 30) << 7) | ((n & 0x800) >>> 4) | fixed;
    }
    const base = register(b) << 15;
    if (format === 'S') {
      const n = number(c);
      return ((n & 0xfe0) << 20) | (first << 20) | base | ((n & 31) << 7) | fixed;
    }
    const top = format === 'R' ? register(c) : format === 'shift' ? number(c,0,31) : number(c);
    return (top << 20) | base | (first << 7) | fixed;
  }

  function assemble(source) {
    if (source.length > 8192) fail('Source exceeds 8192 characters. Shorten the draft before assembling.');
    const labels = new Map(), locals = new Map(), rows = [];
    const pending = [];
    for (const [i,raw] of source.split(/\r\n|[\r\n\u2028\u2029]/).entries()) {
      const line = i + 1;
      let code = raw.split('#')[0].trim();
      const pc = rows.length * 4;
      let match;
      while ((match = code.match(/^([a-z_.$][\w.$]*|\d+)\s*:/i))) {
        const name = match[1];
        if (/^\d+$/.test(name)) {
          if (!locals.has(name)) locals.set(name,[]);
          locals.get(name).push(pc);
        } else {
          if (labels.has(name)) fail('Line ' + line + ' · Duplicate label “' + name + '”.');
          labels.set(name,pc);
        }
        pending.push(name + ':');
        code = code.slice(match[0].length).trim();
      }
      if (!code || /^\.text$/i.test(code) || /^\.glob(?:al|l)\s+[a-z_.$][\w.$]*$/i.test(code)) continue;
      const original = [...pending,code].join(' ');
      pending.length = 0;
      try {
        const expanded = expand(code);
        expanded.forEach((args,index) => {
          if (rows.length >= 64) fail('This simulator supports up to 64 machine instructions after expansion.');
          const suffix = expanded.length > 1 ? ' [' + (index + 1) + '/2]' : '';
          rows.push({pc:rows.length * 4,line,original:original + suffix,code,args});
        });
      } catch (e) { fail('Line ' + line + ' · ' + e.message); }
    }
    if (!rows.length) fail('Enter at least one instruction.');
    if (pending.length) rows.at(-1).endLabels = pending.join(' ');
    return rows.map(({args,...row}) => {
      try {
        return {...row,...decode(encode(args,row.pc,labels,locals) >>> 0)};
      } catch (e) { fail('Line ' + row.line + ' · ' + e.message); }
    });
  }

  return {assemble, decode, hex, abi};
})();
if (typeof module !== 'undefined') module.exports = RV;
